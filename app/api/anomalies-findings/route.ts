import { NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withAuth } from "@/utils/with-auth";
import {
  getPaginationParams,
  createPaginationMeta,
  applyPagination,
  getSearchParam,
} from "@/utils/pagination";
import { apiSuccess, apiBadRequest, apiPaginated } from "@/utils/api-response";
import { handleSupabaseError } from "@/utils/api-error-handler";
import inspectionTypesData from "@/utils/types/inspection-types.json";

const INSPECTION_TYPE_SEARCH_MAP: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  const list = (inspectionTypesData as any)?.inspectionTypes;
  if (Array.isArray(list)) {
    list.forEach((t: any) => {
      if (!t?.code) return;
      const mode = Array.isArray(t.methods) ? t.methods.join(" ") : "";
      map[String(t.code).toUpperCase()] = `${t.code} ${t.name || ""} ${mode}`.trim();
    });
  }
  return map;
})();

function matchesSmartSearch(row: any, queryStr: string): boolean {
  const tokens = queryStr
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const isRectified = row.status === "CLOSED" || row.is_rectified === true;
  const statusText = isRectified ? "rectified closed" : "open";
  const typeCode = String(row.inspection?.inspection_type_code || "");
  const typeInfoText = INSPECTION_TYPE_SEARCH_MAP[typeCode.toUpperCase()] || typeCode;

  const haystack = [
    row.anomaly_ref_no,
    row.inspection?.structure_components?.q_id,
    row.inspection?.structure_components?.code,
    row.inspection?.sow_report_no,
    typeCode,
    typeInfoText,
    row.defect_type_code,
    row.defect_category_code,
    row.defect_description,
    row.priority_code,
    row.status,
    statusText,
    row.follow_up_notes,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return tokens.every((tok) => haystack.includes(tok));
}

/**
 * Nested join shape used by the Anomalies & Findings view.
 * Copied from the client-side queries the view previously ran for the
 * full table so item rows keep the exact same shape.
 */
const ANOMALY_SELECT = `
  *,
  inspection:insp_records!inner(
    insp_id,
    structure_id,
    component_id,
    jobpack_id,
    sow_report_no,
    inspection_type_code,
    inspection_date,
    inspection_data,
    has_anomaly,
    tape_count_no,
    tape_id,
    dive_job_id,
    rov_job_id,
    structure_components:component_id!left(q_id, code),
    insp_rov_jobs:rov_job_id!left(job_no:deployment_no),
    insp_dive_jobs:dive_job_id!left(job_no:dive_no),
    insp_video_tapes:tape_id!left(tape_no)
  )
`;

const FINDING_SELECT = `
  *,
  structure_components:component_id!left(q_id, code),
  insp_rov_jobs:rov_job_id!left(job_no:deployment_no),
  insp_dive_jobs:dive_job_id!left(job_no:dive_no),
  insp_video_tapes:tape_id!left(tape_no)
`;

function isFindingRecord(row: {
  record_category?: string | null;
  anomaly_ref_no?: string | null;
}): boolean {
  const cat = (row.record_category || "").toUpperCase();
  if (cat === "FINDING") return true;
  if (cat === "ANOMALY") return false;
  const ref = (row.anomaly_ref_no || "").trim();
  return (
    /(?:^|\/\s*|-)F-\d+/i.test(ref) ||
    /\d+F(?:R)?$/i.test(ref) ||
    /-F\d*R?$/i.test(ref)
  );
}

/**
 * Determine whether an attachment or insp_media row is a video or photo.
 */
function classifyMediaKind(row: any): "photo" | "video" | "other" {
  const mime = String(row?.meta?.file_type || row?.media_type || "").toLowerCase();
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("image/")) return "photo";

  const nameOrPath = String(row?.name || row?.file_name || row?.path || row?.file_path || "").toLowerCase();
  if (/\.(mp4|webm|mov|avi|mkv|m4v|wmv)(\?|$)/.test(nameOrPath)) return "video";
  if (/\.(jpg|jpeg|png|gif|webp|bmp|svg|tif|tiff)(\?|$)/.test(nameOrPath)) return "photo";
  return "other";
}

/**
 * Attach photo/video/total evidence counts to anomaly/finding rows.
 */
async function attachEvidenceCounts(supabase: any, rows: any[]): Promise<any[]> {
  if (rows.length === 0) return rows;

  const anomIds = Array.from(
    new Set(rows.map((r: any) => Number(r.anomaly_id)).filter(Boolean))
  );
  const inspIds = Array.from(
    new Set(
      rows
        .map((r: any) => Number(r.inspection?.insp_id || r.inspection_id))
        .filter(Boolean)
    )
  );
  const allSourceIds = Array.from(new Set([...anomIds, ...inspIds]));

  const [attRes, mediaByInspRes, mediaByAnomRes] = await Promise.all([
    allSourceIds.length > 0
      ? (supabase as any)
          .from("attachment")
          .select("id, source_id, source_type, name, path, meta")
          .in("source_id", allSourceIds)
          .in("source_type", [
            "inspection",
            "INSPECTION",
            "anomaly",
            "ANOMALY",
            "defect",
            "DEFECT",
            "insp_record",
            "INSP_RECORD",
          ])
      : Promise.resolve({ data: [] }),
    inspIds.length > 0
      ? (supabase as any)
          .from("insp_media")
          .select("media_id, inspection_id, anomaly_id, file_name, file_path, media_type, meta")
          .in("inspection_id", inspIds)
      : Promise.resolve({ data: [] }),
    anomIds.length > 0
      ? (supabase as any)
          .from("insp_media")
          .select("media_id, inspection_id, anomaly_id, file_name, file_path, media_type, meta")
          .in("anomaly_id", anomIds)
      : Promise.resolve({ data: [] }),
  ]);

  const attList: any[] = attRes.data || [];
  const mediaList: any[] = [
    ...(mediaByInspRes.data || []),
    ...(mediaByAnomRes.data || []),
  ];

  return rows.map((row: any) => {
    const rAnomId = Number(row.anomaly_id) || null;
    const rInspId = Number(row.inspection?.insp_id || row.inspection_id);

    const seenPaths = new Set<string>();
    let photos = 0;
    let videos = 0;
    let total = 0;

    const countItem = (item: any, pathKey: string) => {
      if (pathKey && seenPaths.has(pathKey)) return;
      if (pathKey) seenPaths.add(pathKey);
      total += 1;
      const kind = classifyMediaKind(item);
      if (kind === "video") videos += 1;
      else if (kind === "photo") photos += 1;
    };

    attList.forEach((att: any) => {
      const sid = Number(att.source_id);
      const st = String(att.source_type || "").toLowerCase();
      const matchesAnom = rAnomId && sid === rAnomId && (st === "anomaly" || st === "defect");
      const matchesInsp =
        rInspId &&
        sid === rInspId &&
        (st === "inspection" || st === "insp_record");
      if (matchesAnom || matchesInsp) {
        countItem(att, att.path || `att-${att.id}`);
      }
    });

    mediaList.forEach((m: any) => {
      const matchesAnom = rAnomId && Number(m.anomaly_id) === rAnomId;
      const matchesInsp = rInspId && Number(m.inspection_id) === rInspId;
      if (matchesAnom || matchesInsp) {
        countItem(m, m.file_path || `media-${m.media_id}`);
      }
    });

    return {
      ...row,
      evidence_counts: { photos, videos, total },
    };
  });
}

/**
 * GET /api/anomalies-findings
 *
 * ?mode=counts
 *   Slim per-structure aggregation for the sidebar:
 *   [{ structure_id, anomalies, findings }]
 *
 * ?mode=summary
 *   Split counts (total, open, rectified) per structure AND per (structure_id, jobpack_id)
 *   for both anomalies and findings.
 *
 * ?mode=history&structure_id=&q_id=&component_id=&include_findings=1&include_evidence=1
 *   Cross-campaign / cross-jobpack history for a component QID (all statuses, newest first).
 *
 * ?view=anomalies|findings&structure_id=&jobpack_id=&status=&priority=&inspection_type=&defect_code=&page=&pageSize=&q=&id=
 *   Paged items for one structure with optional filters and evidence_counts ({ photos, videos, total }).
 */
export const GET = withAuth(async (request: NextRequest) => {
  const supabase = createClient();
  const searchParams = request.nextUrl.searchParams;
  const mode = searchParams.get("mode");
  const view = searchParams.get("view") === "findings" ? "findings" : "anomalies";

  // ------------------------------------------------------------------
  // Summary mode: split total / open / rectified by structure & jobpack
  // ------------------------------------------------------------------
  if (mode === "summary") {
    const anomsRes = await supabase
      .from("insp_anomalies")
      .select(
        "anomaly_id, status, is_rectified, record_category, anomaly_ref_no, insp_records!inner(structure_id, jobpack_id)"
      )
      .limit(100000);

    if (anomsRes.error) {
      return handleSupabaseError(anomsRes.error, "Failed to summarize anomalies & findings");
    }

    type SplitCount = { total: number; open: number; rectified: number };
    type SummaryBucket = {
      structure_id: number | string;
      jobpack_id: number | string | null;
      anomalies: SplitCount;
      findings: SplitCount;
    };

    const buckets = new Map<string, SummaryBucket>();
    const addRow = (
      structureId: any,
      jobpackId: any,
      kind: "anomalies" | "findings",
      isRectified: boolean
    ) => {
      if (structureId === null || structureId === undefined) return;
      const jpKey = jobpackId !== null && jobpackId !== undefined ? String(jobpackId) : "unassigned";
      const key = `${structureId}::${jpKey}`;
      const existing = buckets.get(key) || {
        structure_id: structureId,
        jobpack_id: jobpackId ?? null,
        anomalies: { total: 0, open: 0, rectified: 0 },
        findings: { total: 0, open: 0, rectified: 0 },
      };
      existing[kind].total += 1;
      if (isRectified) {
        existing[kind].rectified += 1;
      } else {
        existing[kind].open += 1;
      }
      buckets.set(key, existing);
    };

    (anomsRes.data || []).forEach((a: any) => {
      const rec = a.insp_records;
      const isRect = a.status === "CLOSED" || a.is_rectified === true;
      const kind = isFindingRecord(a) ? "findings" : "anomalies";
      addRow(rec?.structure_id, rec?.jobpack_id, kind, isRect);
    });

    return apiSuccess(Array.from(buckets.values()));
  }

  // ------------------------------------------------------------------
  // Counts mode: slim selects, aggregate in-route
  // ------------------------------------------------------------------
  if (mode === "counts") {
    const anomsRes = await supabase
      .from("insp_anomalies")
      .select("record_category, anomaly_ref_no, insp_records!inner(structure_id)")
      .limit(100000);

    if (anomsRes.error) {
      return handleSupabaseError(anomsRes.error, "Failed to count anomalies & findings");
    }

    const counts = new Map<string, { structure_id: any; anomalies: number; findings: number }>();
    const bump = (structureId: any, key: "anomalies" | "findings") => {
      if (structureId === null || structureId === undefined) return;
      const sid = String(structureId);
      const entry = counts.get(sid) || { structure_id: structureId, anomalies: 0, findings: 0 };
      entry[key] += 1;
      counts.set(sid, entry);
    };

    (anomsRes.data || []).forEach((a: any) => {
      const kind = isFindingRecord(a) ? "findings" : "anomalies";
      bump(a.insp_records?.structure_id, kind);
    });

    return apiSuccess(Array.from(counts.values()));
  }

  // ------------------------------------------------------------------
  // History mode: cross-campaign / cross-jobpack tracking by component QID
  // ------------------------------------------------------------------
  if (mode === "history") {
    const structureIdRaw = searchParams.get("structure_id");
    const structureId = structureIdRaw ? Number(structureIdRaw) : null;
    const qIdParam = (searchParams.get("q_id") || "").trim();
    const componentIdRaw = searchParams.get("component_id");
    const componentId = componentIdRaw ? Number(componentIdRaw) : null;
    const includeFindings = searchParams.get("include_findings") !== "0";
    const includeEvidence = searchParams.get("include_evidence") !== "0";

    if (structureId === null || isNaN(structureId)) {
      return apiBadRequest("structure_id query parameter is required");
    }
    if (!qIdParam && (componentId === null || isNaN(componentId))) {
      return apiBadRequest("q_id or component_id query parameter is required");
    }

    // Resolve all component_ids sharing this QID within the structure
    // (catches components re-imported or recreated across campaigns).
    const matchingComponentIds = new Set<number>();
    if (componentId !== null && !isNaN(componentId)) {
      matchingComponentIds.add(componentId);
    }

    if (qIdParam) {
      const compRes = await supabase
        .from("structure_components")
        .select("id, q_id")
        .eq("structure_id", structureId)
        .ilike("q_id", qIdParam);

      if (!compRes.error && Array.isArray(compRes.data)) {
        const targetNorm = qIdParam.toLowerCase();
        compRes.data.forEach((c: any) => {
          if (String(c.q_id || "").trim().toLowerCase() === targetNorm && c.id) {
            matchingComponentIds.add(Number(c.id));
          }
        });
      }
    }

    if (matchingComponentIds.size === 0) {
      return apiSuccess([]);
    }

    const { data, error } = await supabase
      .from("insp_anomalies")
      .select(ANOMALY_SELECT)
      .eq("inspection.structure_id", structureId)
      .in("inspection.component_id", Array.from(matchingComponentIds))
      .order("anomaly_id", { ascending: false })
      .limit(1000);

    if (error) {
      return handleSupabaseError(error, "Failed to fetch historical anomalies & findings");
    }

    let historyRows = (data || []).map((row: any) => ({
      ...row,
      normalized_category: isFindingRecord(row) ? "FINDING" : "ANOMALY",
    }));

    if (!includeFindings) {
      historyRows = historyRows.filter((r: any) => r.normalized_category !== "FINDING");
    }

    // Sort newest first by inspection_date, tie-breaking by anomaly_id descending
    historyRows.sort((a: any, b: any) => {
      const dateA = a.inspection?.inspection_date
        ? new Date(a.inspection.inspection_date).getTime()
        : 0;
      const dateB = b.inspection?.inspection_date
        ? new Date(b.inspection.inspection_date).getTime()
        : 0;
      const validA = Number.isFinite(dateA) ? dateA : 0;
      const validB = Number.isFinite(dateB) ? dateB : 0;
      if (validB !== validA) return validB - validA;
      return Number(b.anomaly_id || 0) - Number(a.anomaly_id || 0);
    });

    if (includeEvidence && historyRows.length > 0) {
      historyRows = await attachEvidenceCounts(supabase, historyRows);
    }

    return apiSuccess(historyRows);
  }

  // ------------------------------------------------------------------
  // Items mode
  // ------------------------------------------------------------------
  const idParam = searchParams.get("id");
  const structureIdRaw = searchParams.get("structure_id");
  const structureId = structureIdRaw ? Number(structureIdRaw) : null;
  const jobpackIdRaw = searchParams.get("jobpack_id");
  const statusFilter = searchParams.get("status"); // "open" | "rectified"
  const priorityFilter = searchParams.get("priority");
  const inspTypeFilter = searchParams.get("inspection_type");
  const defectCodeFilter = searchParams.get("defect_code");
  const includeEvidence = searchParams.get("include_evidence") === "1";
  const paginationParams = getPaginationParams(request);
  const q = getSearchParam(request);

  const isFindings = view === "findings";
  const select = ANOMALY_SELECT;
  const pk = "anomaly_id";

  let query: any = supabase
    .from("insp_anomalies")
    .select(select, { count: "exact" });

  if (isFindings) {
    query = query.or(
      "record_category.eq.FINDING,anomaly_ref_no.ilike.%/ F-%,anomaly_ref_no.ilike.%/F-%,anomaly_ref_no.ilike.F-%"
    );
  } else {
    query = query.or("record_category.is.null,record_category.neq.FINDING");
  }

  if (structureId !== null && !isNaN(structureId)) {
    query = query.eq("inspection.structure_id", structureId);
  }
  if (jobpackIdRaw === "unassigned") {
    query = query.is("inspection.jobpack_id", null);
  } else if (jobpackIdRaw && jobpackIdRaw !== "all" && !isNaN(Number(jobpackIdRaw))) {
    query = query.eq("inspection.jobpack_id", Number(jobpackIdRaw));
  }
  if (statusFilter === "rectified") {
    query = query.or("status.eq.CLOSED,is_rectified.eq.true");
  } else if (statusFilter === "open") {
    query = query.neq("status", "CLOSED").or("is_rectified.is.null,is_rectified.eq.false");
  }
  if (priorityFilter && priorityFilter !== "all") {
    query = query.eq("priority_code", priorityFilter);
  }
  if (inspTypeFilter && inspTypeFilter !== "all") {
    query = query.eq("inspection.inspection_type_code", inspTypeFilter);
  }
  if (defectCodeFilter && defectCodeFilter !== "all") {
    query = query.eq("defect_type_code", defectCodeFilter);
  }

  // Deep-link support: return a single record by primary key.
  if (idParam) {
    const idNum = Number(idParam);
    if (isNaN(idNum)) {
      return apiBadRequest("Invalid id parameter");
    }
    const { data, error } = await query.eq(pk, idNum).limit(1);
    if (error) {
      return handleSupabaseError(error, `Failed to fetch ${isFindings ? "finding" : "anomaly"}`);
    }
    return apiSuccess(data?.[0] ?? null);
  }

  if (structureId === null || isNaN(structureId)) {
    return apiBadRequest("structure_id query parameter is required");
  }

  // Deterministic ordering keeps the paged windows stable.
  query = query.order(pk, { ascending: false });

  let rows: any[] = [];
  let totalCount = 0;

  if (q && q.trim() !== "") {
    // Smart multi-column search: fetch structure window and match across all columns
    // (including joined QID, component code, SOW report no., inspection type, status, etc.)
    const { data, error } = await query.limit(5000);
    if (error) {
      return handleSupabaseError(error, "Failed to fetch anomalies / findings");
    }
    const matched = (data || []).filter((row: any) => matchesSmartSearch(row, q));
    totalCount = matched.length;
    const offset = (paginationParams.page - 1) * paginationParams.pageSize;
    rows = matched.slice(offset, offset + paginationParams.pageSize);
  } else {
    query = applyPagination(query, paginationParams);
    const { data, error, count } = await query;
    if (error) {
      return handleSupabaseError(error, "Failed to fetch anomalies / findings");
    }
    rows = data || [];
    totalCount = count || 0;
  }

  if (includeEvidence && rows.length > 0) {
    rows = await attachEvidenceCounts(supabase, rows);
  }

  const pagination = createPaginationMeta(paginationParams, totalCount);

  return apiPaginated(rows, pagination);
});
