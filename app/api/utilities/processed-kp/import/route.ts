import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";

export const dynamic = "force-dynamic";

interface NormalizedImportRow {
  rowNumber: number;
  insp_id: number | null;
  structure_id: number | null;
  jobpack_id: number | null;
  sow_report_no: string;
  pipeline_title: string;
  fp_kp: string;
  northing: string;
  easting: string;
  rawInput: Record<string, any>;
}

interface RejectedRow {
  rowNumber: number;
  insp_id: any;
  structure_id: any;
  jobpack_id: any;
  sow_report_no: string;
  pipeline_title: string;
  fp_kp: string;
  northing: string;
  easting: string;
  reason: string;
}

interface MatchedPreviewRow {
  rowNumber: number;
  insp_id: number;
  structure_id: number;
  jobpack_id: number;
  sow_report_no: string;
  pipeline_title: string;
  current_fp_kp: string;
  current_northing: string;
  current_easting: string;
  existing_fp_kp_raw: string | null;
  existing_northing_raw: string | null;
  existing_easting_raw: string | null;
  new_fp_kp: string;
  new_northing: string;
  new_easting: string;
  willPreserveExistingRaw: boolean;
}

function getFieldCI(row: Record<string, any>, candidates: string[]): any {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const normCand = cand.toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const k of keys) {
      const normKey = k.replace(/^\uFEFF/, "").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (normKey === normCand) {
        return row[k];
      }
    }
  }
  return undefined;
}

function parseIntOrNull(val: any): number | null {
  if (val === undefined || val === null || String(val).trim() === "") return null;
  const n = Number(String(val).trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

function normalizeRow(raw: Record<string, any>, index: number): NormalizedImportRow {
  const inspId = parseIntOrNull(getFieldCI(raw, ["Inspection ID", "insp_id", "inspid"]));
  const structureId = parseIntOrNull(getFieldCI(raw, ["Structure ID", "structure_id", "structureid", "str_id"]));
  const jobpackId = parseIntOrNull(getFieldCI(raw, ["Jobpack ID", "jobpack_id", "jobpackid"]));
  const sowRaw = getFieldCI(raw, ["SOW Report No.", "SOW Report No", "sow_report_no", "sowreportno", "sow_no"]);
  const pipelineRaw = getFieldCI(raw, ["Pipeline Title", "pipeline_title", "pipelinetitle", "pipeline"]);
  const fpKpRaw = getFieldCI(raw, ["FP or KP", "fp_kp", "fpkp", "kp", "fp"]);
  const northingRaw = getFieldCI(raw, ["Northing", "northing", "location_northing"]);
  const eastingRaw = getFieldCI(raw, ["Easting", "easting", "location_easting"]);

  return {
    rowNumber: index + 1,
    insp_id: inspId,
    structure_id: structureId,
    jobpack_id: jobpackId,
    sow_report_no: sowRaw !== undefined && sowRaw !== null ? String(sowRaw).trim() : "",
    pipeline_title: pipelineRaw !== undefined && pipelineRaw !== null ? String(pipelineRaw).trim() : "",
    fp_kp: fpKpRaw !== undefined && fpKpRaw !== null ? String(fpKpRaw).trim() : "",
    northing: northingRaw !== undefined && northingRaw !== null ? String(northingRaw).trim() : "",
    easting: eastingRaw !== undefined && eastingRaw !== null ? String(eastingRaw).trim() : "",
    rawInput: raw,
  };
}

function isBlank(val: any): boolean {
  return val === null || val === undefined || String(val).trim() === "";
}

async function hasTopLevelRawColumns(supabase: any): Promise<boolean> {
  const { error } = await supabase
    .from("insp_records")
    .select("fp_kp_raw, northing_raw, easting_raw")
    .limit(1);
  return !error;
}

export const POST = withTenant(async (request: NextRequest, { user }) => {
  try {
    const supabase = await createClient();
    const body = await request.json();

    const mode: "preview" | "apply" = body.mode === "apply" ? "apply" : "preview";
    const strictCountCheck: boolean = body.strictCountCheck === true;
    const rawRows: Record<string, any>[] = Array.isArray(body.rows) ? body.rows : [];

    if (rawRows.length === 0) {
      return NextResponse.json({ error: "No rows provided in import payload." }, { status: 400 });
    }

    const normalized = rawRows.map((r, i) => normalizeRow(r, i));

    // Collect unique valid insp_ids to query from insp_records
    const candidateInspIds = Array.from(
      new Set(normalized.map((r) => r.insp_id).filter((id): id is number => id !== null))
    );

    const dbRecordMap = new Map<number, any>();
    const CHUNK = 500;
    for (let i = 0; i < candidateInspIds.length; i += CHUNK) {
      const slice = candidateInspIds.slice(i, i + CHUNK);
      const { data, error } = await (supabase as any)
        .from("insp_records")
        .select("*")
        .in("insp_id", slice);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      for (const rec of data || []) {
        dbRecordMap.set(Number(rec.insp_id), rec);
      }
    }

    const seenInspIds = new Set<number>();
    const matched: MatchedPreviewRow[] = [];
    const matchedPairs: { norm: NormalizedImportRow; dbRec: any }[] = [];
    const rejected: RejectedRow[] = [];

    for (const row of normalized) {
      const makeRejected = (reason: string): RejectedRow => ({
        rowNumber: row.rowNumber,
        insp_id: row.insp_id ?? getFieldCI(row.rawInput, ["Inspection ID", "insp_id"]) ?? "",
        structure_id: row.structure_id ?? getFieldCI(row.rawInput, ["Structure ID", "structure_id"]) ?? "",
        jobpack_id: row.jobpack_id ?? getFieldCI(row.rawInput, ["Jobpack ID", "jobpack_id"]) ?? "",
        sow_report_no: row.sow_report_no,
        pipeline_title: row.pipeline_title,
        fp_kp: row.fp_kp,
        northing: row.northing,
        easting: row.easting,
        reason,
      });

      // 1. Validate primary keys presence
      const missingKeys: string[] = [];
      if (row.insp_id === null) missingKeys.push("Inspection ID");
      if (row.structure_id === null) missingKeys.push("Structure ID");
      if (row.jobpack_id === null) missingKeys.push("Jobpack ID");
      if (!row.sow_report_no) missingKeys.push("SOW Report No.");

      if (missingKeys.length > 0) {
        rejected.push(makeRejected(`Missing or invalid primary key(s): ${missingKeys.join(", ")}`));
        continue;
      }

      // 2. Duplicate Inspection ID in file
      if (seenInspIds.has(row.insp_id!)) {
        rejected.push(makeRejected(`Duplicate Inspection ID (${row.insp_id}) in import file`));
        continue;
      }
      seenInspIds.add(row.insp_id!);

      // 3. Lookup in insp_records
      const dbRec = dbRecordMap.get(row.insp_id!);
      if (!dbRec) {
        rejected.push(makeRejected(`Inspection ID ${row.insp_id} does not exist in insp_records`));
        continue;
      }

      // 4. Composite 4-key match check
      const mismatches: string[] = [];
      if (Number(dbRec.structure_id) !== row.structure_id) {
        mismatches.push(`Structure ID mismatch (DB: ${dbRec.structure_id}, File: ${row.structure_id})`);
      }
      if (Number(dbRec.jobpack_id) !== row.jobpack_id) {
        mismatches.push(`Jobpack ID mismatch (DB: ${dbRec.jobpack_id}, File: ${row.jobpack_id})`);
      }
      const dbSow = String(dbRec.sow_report_no ?? "").trim();
      if (dbSow !== row.sow_report_no) {
        mismatches.push(`SOW Report No. mismatch (DB: "${dbSow}", File: "${row.sow_report_no}")`);
      }

      if (mismatches.length > 0) {
        rejected.push(makeRejected(mismatches.join("; ")));
        continue;
      }

      // 5. Validate at least one processed value is provided
      if (isBlank(row.fp_kp) && isBlank(row.northing) && isBlank(row.easting)) {
        rejected.push(makeRejected("All processed columns (FP or KP, Northing, Easting) are empty"));
        continue;
      }

      const d = dbRec.inspection_data || {};
      const currentFpKp = dbRec.fp_kp ?? d.fp_kp ?? d.kp ?? "";
      const currentNorthing = d.northing ?? d.location_northing ?? "";
      const currentEasting = d.easting ?? d.location_easting ?? "";

      const existingFpKpRaw = !isBlank(dbRec.fp_kp_raw)
        ? String(dbRec.fp_kp_raw)
        : !isBlank(d.fp_kp_raw)
        ? String(d.fp_kp_raw)
        : null;
      const existingNorthingRaw = !isBlank(dbRec.northing_raw)
        ? String(dbRec.northing_raw)
        : !isBlank(d.northing_raw)
        ? String(d.northing_raw)
        : null;
      const existingEastingRaw = !isBlank(dbRec.easting_raw)
        ? String(dbRec.easting_raw)
        : !isBlank(d.easting_raw)
        ? String(d.easting_raw)
        : null;

      matched.push({
        rowNumber: row.rowNumber,
        insp_id: row.insp_id!,
        structure_id: row.structure_id!,
        jobpack_id: row.jobpack_id!,
        sow_report_no: row.sow_report_no,
        pipeline_title: row.pipeline_title,
        current_fp_kp: String(currentFpKp ?? ""),
        current_northing: String(currentNorthing ?? ""),
        current_easting: String(currentEasting ?? ""),
        existing_fp_kp_raw: existingFpKpRaw,
        existing_northing_raw: existingNorthingRaw,
        existing_easting_raw: existingEastingRaw,
        new_fp_kp: !isBlank(row.fp_kp) ? row.fp_kp : String(currentFpKp ?? ""),
        new_northing: !isBlank(row.northing) ? row.northing : String(currentNorthing ?? ""),
        new_easting: !isBlank(row.easting) ? row.easting : String(currentEasting ?? ""),
        willPreserveExistingRaw: Boolean(existingFpKpRaw || existingNorthingRaw || existingEastingRaw),
      });
      matchedPairs.push({ norm: row, dbRec });
    }

    // 6. Record Count Verification (Requirement #7)
    // Determine primary scope from matched rows (or first valid row)
    let expectedCount: number | null = null;
    let countSource: "export_batch" | "scope_records" | "none" = "none";
    let missingInspIds: number[] = [];

    const scopeRef = matched[0] || normalized.find((r) => r.structure_id && r.jobpack_id);
    if (scopeRef && scopeRef.structure_id && scopeRef.jobpack_id) {
      // Check latest export batch first
      try {
        let batchQuery = (supabase as any)
          .from("insp_kp_export_batches")
          .select("*")
          .eq("structure_id", scopeRef.structure_id)
          .eq("jobpack_id", scopeRef.jobpack_id)
          .order("cr_date", { ascending: false })
          .limit(1);

        if (scopeRef.sow_report_no) {
          batchQuery = batchQuery.eq("sow_report_no", scopeRef.sow_report_no);
        }

        const { data: batchRow } = await batchQuery.maybeSingle();
        if (batchRow && typeof batchRow.exported_count === "number") {
          expectedCount = batchRow.exported_count;
          countSource = "export_batch";
          const exportedIds: number[] = Array.isArray(batchRow.exported_insp_ids)
            ? batchRow.exported_insp_ids.map(Number)
            : [];
          const importedIdSet = new Set(normalized.map((r) => r.insp_id).filter((id): id is number => id !== null));
          missingInspIds = exportedIds.filter((id) => !importedIdSet.has(id));
        }
      } catch {
        // Table may not exist yet; fall back to scope count
      }

      if (expectedCount === null) {
        let countQuery = (supabase as any)
          .from("insp_records")
          .select("insp_id", { count: "exact" })
          .eq("structure_id", scopeRef.structure_id)
          .eq("jobpack_id", scopeRef.jobpack_id);

        if (scopeRef.sow_report_no) {
          countQuery = countQuery.eq("sow_report_no", scopeRef.sow_report_no);
        }

        const { data: scopeRows, count } = await countQuery;
        if (typeof count === "number") {
          expectedCount = count;
          countSource = "scope_records";
          const importedIdSet = new Set(normalized.map((r) => r.insp_id).filter((id): id is number => id !== null));
          missingInspIds = (scopeRows || [])
            .map((r: any) => Number(r.insp_id))
            .filter((id: number) => !importedIdSet.has(id));
        }
      }
    }

    const isCountMatch =
      expectedCount !== null ? normalized.length === expectedCount && matched.length === expectedCount : true;

    const countCheck = {
      expectedCount,
      importedCount: normalized.length,
      matchedCount: matched.length,
      rejectedCount: rejected.length,
      isCountMatch,
      countSource,
      missingInspIds: missingInspIds.slice(0, 100),
      missingTotal: missingInspIds.length,
    };

    // Resolve Pipeline Name, Jobpack Name, and SOW Report No. from the import file data
    const uniqueStrIds = Array.from(
      new Set(normalized.map((r) => r.structure_id).filter((id): id is number => id !== null))
    );
    const uniqueJpIds = Array.from(
      new Set(normalized.map((r) => r.jobpack_id).filter((id): id is number => id !== null))
    );
    const uniqueSows = Array.from(
      new Set(normalized.map((r) => r.sow_report_no).filter(Boolean))
    );

    const fileTitleByStrId = new Map<number, string>();
    for (const r of normalized) {
      if (r.structure_id && r.pipeline_title && !fileTitleByStrId.has(r.structure_id)) {
        fileTitleByStrId.set(r.structure_id, r.pipeline_title);
      }
    }

    const [{ data: strRows }, { data: pipeRows }, { data: jpRows }] = await Promise.all([
      uniqueStrIds.length > 0
        ? (supabase as any).from("structure").select("*").in("str_id", uniqueStrIds)
        : Promise.resolve({ data: [] }),
      uniqueStrIds.length > 0
        ? (supabase as any).from("u_pipeline").select("*")
        : Promise.resolve({ data: [] }),
      uniqueJpIds.length > 0
        ? (supabase as any).from("jobpack").select("id, name").in("id", uniqueJpIds)
        : Promise.resolve({ data: [] }),
    ]);

    const pipelinesScope = uniqueStrIds.map((id) => {
      const strRow = (strRows || []).find((s: any) => Number(s.str_id) === id);
      const pipeRow = (pipeRows || []).find(
        (pl: any) => Number(pl.pipe_id) === id || Number(pl.str_id) === id || Number(pl.id) === id
      );
      const name =
        pipeRow?.title ||
        pipeRow?.str_name ||
        pipeRow?.name ||
        strRow?.str_name ||
        strRow?.title ||
        fileTitleByStrId.get(id) ||
        `Pipeline-${id}`;
      return { id, name: String(name).trim() };
    });

    const jobpacksScope = uniqueJpIds.map((id) => {
      const jp = (jpRows || []).find((j: any) => Number(j.id) === id);
      return { id, name: jp?.name ? String(jp.name).trim() : `Jobpack-${id}` };
    });

    const fileScope = {
      pipelines: pipelinesScope,
      jobpacks: jobpacksScope,
      sowReportNos: uniqueSows,
    };

    if (mode === "preview") {
      return NextResponse.json({
        mode: "preview",
        fileScope,
        summary: {
          totalRows: normalized.length,
          matchedCount: matched.length,
          rejectedCount: rejected.length,
        },
        countCheck,
        matched,
        rejected,
      });
    }

    // APPLY MODE
    if (strictCountCheck && !isCountMatch) {
      return NextResponse.json(
        {
          error: `Record count mismatch: expected ${expectedCount} records from export, but received ${normalized.length} (${matched.length} matched).`,
          countCheck,
          rejected,
        },
        { status: 400 }
      );
    }

    if (matchedPairs.length === 0) {
      return NextResponse.json(
        {
          error: "No matching records to update. All rows were rejected.",
          countCheck,
          rejected,
        },
        { status: 400 }
      );
    }

    const useTopLevelRaw = await hasTopLevelRawColumns(supabase);
    const nowIso = new Date().toISOString();
    const userLabel = user?.email || user?.id || "system";

    let updatedCount = 0;
    let rawPreservedCount = 0;
    const applyErrors: RejectedRow[] = [];

    for (const { norm, dbRec } of matchedPairs) {
      const d = { ...(dbRec.inspection_data || {}) };

      const currentFpKp = dbRec.fp_kp ?? d.fp_kp ?? d.kp ?? null;
      const currentNorthing = d.northing ?? d.location_northing ?? null;
      const currentEasting = d.easting ?? d.location_easting ?? null;

      const existingFpKpRaw = !isBlank(dbRec.fp_kp_raw)
        ? dbRec.fp_kp_raw
        : !isBlank(d.fp_kp_raw)
        ? d.fp_kp_raw
        : null;
      const existingNorthingRaw = !isBlank(dbRec.northing_raw)
        ? dbRec.northing_raw
        : !isBlank(d.northing_raw)
        ? d.northing_raw
        : null;
      const existingEastingRaw = !isBlank(dbRec.easting_raw)
        ? dbRec.easting_raw
        : !isBlank(d.easting_raw)
        ? d.easting_raw
        : null;

      // Only write raw data when it is currently NULL
      const nextFpKpRaw = existingFpKpRaw !== null ? existingFpKpRaw : currentFpKp;
      const nextNorthingRaw = existingNorthingRaw !== null ? existingNorthingRaw : currentNorthing;
      const nextEastingRaw = existingEastingRaw !== null ? existingEastingRaw : currentEasting;

      if (existingFpKpRaw !== null || existingNorthingRaw !== null || existingEastingRaw !== null) {
        rawPreservedCount++;
      }

      const nextFpKp = !isBlank(norm.fp_kp) ? norm.fp_kp : currentFpKp;
      const nextNorthing = !isBlank(norm.northing) ? norm.northing : currentNorthing;
      const nextEasting = !isBlank(norm.easting) ? norm.easting : currentEasting;

      d.fp_kp = nextFpKp;
      d.kp = nextFpKp;
      d.northing = nextNorthing;
      d.easting = nextEasting;
      d.fp_kp_raw = nextFpKpRaw;
      d.northing_raw = nextNorthingRaw;
      d.easting_raw = nextEastingRaw;

      const updatePayload: Record<string, any> = {
        fp_kp: nextFpKp,
        inspection_data: d,
        md_user: userLabel,
        md_date: nowIso,
      };

      if (useTopLevelRaw) {
        updatePayload.fp_kp_raw = nextFpKpRaw;
        updatePayload.northing_raw = nextNorthingRaw;
        updatePayload.easting_raw = nextEastingRaw;
      }

      const { error: updateErr } = await (supabase as any)
        .from("insp_records")
        .update(updatePayload)
        .eq("insp_id", dbRec.insp_id)
        .eq("structure_id", dbRec.structure_id)
        .eq("jobpack_id", dbRec.jobpack_id);

      if (updateErr) {
        applyErrors.push({
          rowNumber: norm.rowNumber,
          insp_id: norm.insp_id,
          structure_id: norm.structure_id,
          jobpack_id: norm.jobpack_id,
          sow_report_no: norm.sow_report_no,
          pipeline_title: norm.pipeline_title,
          fp_kp: norm.fp_kp,
          northing: norm.northing,
          easting: norm.easting,
          reason: `Database update failed: ${updateErr.message}`,
        });
      } else {
        updatedCount++;
      }
    }

    return NextResponse.json({
      mode: "apply",
      summary: {
        totalRows: normalized.length,
        updatedCount,
        rawPreservedCount,
        rejectedCount: rejected.length + applyErrors.length,
      },
      countCheck,
      rejected: [...rejected, ...applyErrors],
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to process KP import" },
      { status: 500 }
    );
  }
});
