import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";
import { getDetailedAttachmentCategory } from "@/utils/attachment-category";

export const dynamic = "force-dynamic";

function chunkArray<T>(arr: T[], size = 250): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

function extractComponentQidFromFilename(fileName: string): string | null {
  if (!fileName) return null;
  const base = fileName.split(/[/\\]/).pop() || fileName;
  const withoutExt = base.replace(/\.[^/.]+$/, "");

  const parts = withoutExt.split("_");
  for (const part of parts) {
    const m = part.match(/^([A-Za-z]{2,6}\d{1,5})(?:-[0-9]+[a-zA-Z]*|\b|$)/);
    if (m) {
      return m[1].toUpperCase();
    }
  }

  const tokenMatch = withoutExt.match(/\b([A-Za-z]{2,6}\d{2,5})\b/);
  if (tokenMatch) {
    return tokenMatch[1].toUpperCase();
  }

  return null;
}

function parseMeta(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function normalizeSourceGroup(sourceType: string): "platform" | "component" | "inspection" {
  const st = String(sourceType || "").toLowerCase();
  if (
    st === "platform" ||
    st === "pipeline" ||
    st === "structure" ||
    st.includes("structure_image") ||
    st.includes("platform_visual") ||
    st.includes("pipeline_visual")
  ) {
    return "platform";
  }
  if (st.includes("component") || st === "comp") {
    return "component";
  }
  return "inspection";
}

function sanitizeDesc(desc: string | null | undefined, qid?: string | null, code?: string | null): string | null {
  if (!desc) return null;
  const d = String(desc).trim();
  if (!d || d.toUpperCase() === "N/A") return null;
  if (qid && d.toUpperCase() === qid.trim().toUpperCase()) return null;
  if (code && d.toUpperCase() === code.trim().toUpperCase()) return null;
  return d;
}

export interface HubAttachmentItem {
  id: string | number;
  name: string;
  title: string;
  description: string;
  path: string;
  source_type: string;
  source_id: number | null;
  source_group: "inspection" | "platform" | "component";
  category: "REPORT" | "PHOTO" | "VIDEO" | "DRAWING" | "DOCUMENT";
  origin: "STORED" | "LIVE";
  is_live_report?: boolean;
  is_insp_media?: boolean;
  device_source: "Inspection" | "Anomaly" | "Reporting" | "Recording" | "Platform" | "Component" | "Upload";
  cr_date: string | null;
  created_at: string | null;
  meta: Record<string, any>;
  file_size: number;
  file_ext: string;
  mime_type: string;
  // Structure info
  structure_id: number | null;
  structure_name: string | null;
  structure_type: string | null;
  field_name: string | null;
  // Jobpack info
  jobpack_id: number | null;
  jobpack_name: string | null;
  // Inspection info
  inspection_id: number | null;
  inspection_date: string | null;
  inspection_time: string | null;
  inspection_type_code: string | null;
  inspection_type_name: string | null;
  inspection_status: string | null;
  discipline: "ROV Inspection" | "Diving Inspection" | "General Inspection" | null;
  sow_report_no: string | null;
  rov_job_id: number | null;
  dive_job_id: number | null;
  // Component info
  component_id: number | null;
  component_q_id: string | null;
  component_code: string | null;
  component_description: string | null;
  // Anomaly info
  anomaly_id: number | null;
  anomaly_ref_no: string | null;
  has_anomaly: boolean;
  anomaly_priority?: string | null;
  anomaly_status?: string | null;
  anomaly_count?: number;
}

export interface LiveJobpackReport {
  id: string;
  origin: "LIVE";
  report_type: "JOBPACK_ANOMALY" | "STRUCTURE_ANOMALY" | "SINGLE_ANOMALY";
  title: string;
  description: string;
  jobpack_id: number | null;
  jobpack_name: string;
  structure_id: number | null;
  structure_name: string;
  field_name: string | null;
  anomaly_count: number;
  open_count: number;
  rectified_count: number;
  anomaly_refs: string[];
  latest_date: string | null;
  sow_report_nos: string[];
  // For single anomaly quick print
  anomaly_id?: number | null;
  anomaly_ref_no?: string | null;
  component_q_id?: string | null;
  inspection_id?: number | null;
}

/**
 * GET /api/attachment/hub?structure_id=all|123&jobpack_id=all|456
 * Unified, non-duplicating reference feed for the Attachment Module makeover.
 * Aggregates original rows from `attachment` and `insp_media` plus live
 * jobpack-level anomaly report definitions from `insp_anomalies` + `insp_records`.
 */
export const GET = withTenant(async (request: NextRequest, { companyId }) => {
  const useAdmin = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabase = useAdmin ? createAdminClient() : createClient();

  try {
    const { searchParams } = new URL(request.url);
    const rawStructureId = searchParams.get("structure_id");
    const isAllStructures = !rawStructureId || rawStructureId === "all" || rawStructureId === "ALL";
    const filterStructureId = !isAllStructures ? Number(rawStructureId) : null;
    if (!isAllStructures && (filterStructureId === null || !Number.isInteger(filterStructureId) || filterStructureId <= 0)) {
      return NextResponse.json({ error: "Invalid structure_id parameter" }, { status: 400 });
    }

    // Validate companyId before using in PostgREST .or() filter strings
    const safeCompanyId =
      companyId && /^[a-zA-Z0-9_-]+$/.test(String(companyId))
        ? String(companyId)
        : null;

    // 1. Load platforms & field descriptions for fast enrichment
    let platQuery = (supabase as any)
      .from("platform")
      .select("plat_id, title, ptype, pfield, company_id")
      .limit(5000);
    if (safeCompanyId) {
      platQuery = platQuery.or(`company_id.eq.${safeCompanyId},company_id.is.null`);
    }
    const { data: platforms } = await platQuery;
    const platMap = new Map<number, any>();
    (platforms || []).forEach((p: any) => platMap.set(Number(p.plat_id), p));

    // Also load pipelines if referenced
    let pipeQuery = (supabase as any)
      .from("pipeline")
      .select("pipe_id, title, pfield, company_id")
      .limit(5000);
    if (safeCompanyId) {
      pipeQuery = pipeQuery.or(`company_id.eq.${safeCompanyId},company_id.is.null`);
    }
    const { data: pipelines } = await pipeQuery;
    (pipelines || []).forEach((p: any) => {
      if (!platMap.has(Number(p.pipe_id))) {
        platMap.set(Number(p.pipe_id), {
          plat_id: p.pipe_id,
          title: p.title,
          ptype: "Pipeline",
          pfield: p.pfield,
        });
      }
    });

    // Authorization check (IDOR protection): reject access to structures outside the caller's tenant
    if (filterStructureId !== null && safeCompanyId && !platMap.has(filterStructureId)) {
      return NextResponse.json({ error: "Structure not found or access denied" }, { status: 403 });
    }

    // Field descriptions lookup from u_lib_list (best effort)
    const fieldMap = new Map<string, string>();
    try {
      const { data: fields } = await (supabase as any)
        .from("u_lib_list")
        .select("lib_id, lib_desc")
        .eq("lib_code", "OILFIELD")
        .limit(1000);
      (fields || []).forEach((f: any) => {
        if (f.lib_id && f.lib_desc) {
          const id = String(f.lib_id).trim();
          const desc = String(f.lib_desc).trim().replace(/\.+$/, "").trim();
          fieldMap.set(id, desc);
          fieldMap.set(id.toLowerCase(), desc);
          fieldMap.set(id.replace(/\.+$/, "").toLowerCase(), desc);
        }
      });
    } catch {
      // ignore if library table inaccessible
    }

    const resolveFieldName = (plat: any): string => {
      if (!plat?.pfield) return "Unassigned Field";
      const raw = String(plat.pfield).trim();
      return (
        fieldMap.get(raw) ||
        fieldMap.get(raw.toLowerCase()) ||
        fieldMap.get(raw.replace(/\.+$/, "").toLowerCase()) ||
        raw.replace(/\.+$/, "").trim() ||
        "Unassigned Field"
      );
    };

    // 2. Load components (for selected structure or referenced later)
    const compMap = new Map<number, any>();
    const compByQidMap = new Map<string, any>();
    let targetCompIds: number[] = [];

    if (filterStructureId) {
      const { data: comps } = await (supabase as any)
        .from("structure_components")
        .select("id, q_id, code, id_no, metadata, structure_id")
        .eq("structure_id", filterStructureId)
        .limit(15000);
      (comps || []).forEach((c: any) => {
        const cid = Number(c.id);
        targetCompIds.push(cid);
        compMap.set(cid, c);
        if (c.q_id) compByQidMap.set(String(c.q_id).trim().toUpperCase(), c);
        if (c.code) compByQidMap.set(String(c.code).trim().toUpperCase(), c);
      });
    }

    // 3. Load inspection records
    const inspSelectCols = `
      insp_id,
      component_id,
      component_type,
      description,
      structure_id,
      inspection_date,
      inspection_time,
      inspection_type_code,
      status,
      has_anomaly,
      sow_report_no,
      jobpack_id,
      rov_job_id,
      dive_job_id,
      inspection_data,
      inspection_type!left(id, code, name),
      structure_components!left(id, q_id, code, id_no, metadata, structure_id)
    `;

    const inspMap = new Map<number, any>();

    if (filterStructureId) {
      const { data: directInsps } = await (supabase as any)
        .from("insp_records")
        .select(inspSelectCols)
        .eq("structure_id", filterStructureId)
        .order("inspection_date", { ascending: false })
        .limit(15000);
      (directInsps || []).forEach((r: any) => inspMap.set(Number(r.insp_id), r));

      if (targetCompIds.length > 0) {
        for (const chunk of chunkArray(targetCompIds, 250)) {
          const { data: compInsps } = await (supabase as any)
            .from("insp_records")
            .select(inspSelectCols)
            .in("component_id", chunk)
            .limit(10000);
          (compInsps || []).forEach((r: any) => {
            if (!inspMap.has(Number(r.insp_id))) inspMap.set(Number(r.insp_id), r);
          });
        }
      }
    }

    // 4. Fetch attachments (scoped to structure if selected, otherwise all company attachments)
    const rawAttachments: any[] = [];
    const seenAttIds = new Set<string>();
    const pushAtt = (a: any) => {
      const k = String(a.id);
      if (seenAttIds.has(k)) return;
      seenAttIds.add(k);
      rawAttachments.push(a);
    };

    const rawMedia: any[] = [];
    const seenMediaIds = new Set<number>();
    const pushMedia = (m: any) => {
      const mid = Number(m.media_id);
      if (!mid || seenMediaIds.has(mid)) return;
      seenMediaIds.add(mid);
      rawMedia.push(m);
    };

    // Anomalies map for both attachment enrichment AND live jobpack reports
    const anomalyMap = new Map<number, any>();
    const anomalyByInspMap = new Map<number, any[]>();

    if (filterStructureId) {
      // 4a. Direct platform/structure attachments
      let platAttQuery = (supabase as any)
        .from("attachment")
        .select("*")
        .eq("source_id", filterStructureId)
        .in("source_type", [
          "platform", "PLATFORM", "pipeline", "PIPELINE", "structure", "STRUCTURE",
          "platform_structure_image", "PLATFORM_STRUCTURE_IMAGE",
          "pipeline_structure_image", "PIPELINE_STRUCTURE_IMAGE",
          "structure_image", "STRUCTURE_IMAGE",
        ])
        .limit(5000);
      if (companyId) {
        platAttQuery = platAttQuery.or(`company_id.eq.${companyId},company_id.is.null`);
      }
      const { data: platAtts } = await platAttQuery;
      (platAtts || []).forEach(pushAtt);

      // 4b. Direct component attachments
      if (targetCompIds.length > 0) {
        for (const chunk of chunkArray(targetCompIds, 250)) {
          let compAttQuery = (supabase as any)
            .from("attachment")
            .select("*")
            .in("source_id", chunk)
            .in("source_type", [
              "component", "COMPONENT", "structure_component", "STRUCTURE_COMPONENT", "structure_components",
            ])
            .limit(10000);
          if (companyId) {
            compAttQuery = compAttQuery.or(`company_id.eq.${companyId},company_id.is.null`);
          }
          const { data: compAtts } = await compAttQuery;
          (compAtts || []).forEach(pushAtt);
        }
      }

      // 4c. Anomalies linked to this structure's inspections
      const inspIds = Array.from(inspMap.keys());
      if (inspIds.length > 0) {
        for (const chunk of chunkArray(inspIds, 250)) {
          const { data: anoms, error: anomErr } = await (supabase as any)
            .from("insp_anomalies")
            .select("*")
            .in("inspection_id", chunk)
            .limit(10000);
          if (anomErr) {
            console.error("[GET /api/attachment/hub] insp_anomalies chunk error:", anomErr);
          }
          (anoms || []).forEach((a: any) => {
            const aid = Number(a.anomaly_id);
            anomalyMap.set(aid, a);
            const iid = Number(a.inspection_id);
            if (!anomalyByInspMap.has(iid)) anomalyByInspMap.set(iid, []);
            anomalyByInspMap.get(iid)!.push(a);
          });
        }
      }

      const anomIds = Array.from(anomalyMap.keys());
      const inspAndAnomIds = Array.from(new Set([...inspIds, ...anomIds]));

      // 4d. Inspection & anomaly attachments
      if (inspAndAnomIds.length > 0) {
        for (const chunk of chunkArray(inspAndAnomIds, 250)) {
          let iaQuery = (supabase as any)
            .from("attachment")
            .select("*")
            .in("source_id", chunk)
            .in("source_type", [
              "inspection", "INSPECTION", "insp_record", "INSP_RECORD",
              "anomaly", "ANOMALY", "defect", "DEFECT",
            ])
            .limit(10000);
          if (companyId) {
            iaQuery = iaQuery.or(`company_id.eq.${companyId},company_id.is.null`);
          }
          const { data: iaAtts } = await iaQuery;
          (iaAtts || []).forEach(pushAtt);
        }
      }

      // 4e. insp_media for inspection & anomaly IDs
      if (inspIds.length > 0) {
        for (const chunk of chunkArray(inspIds, 250)) {
          const { data: mData } = await (supabase as any)
            .from("insp_media")
            .select("*")
            .in("inspection_id", chunk)
            .limit(10000);
          (mData || []).forEach(pushMedia);
        }
      }
      if (anomIds.length > 0) {
        for (const chunk of chunkArray(anomIds, 250)) {
          const { data: mData } = await (supabase as any)
            .from("insp_media")
            .select("*")
            .in("anomaly_id", chunk)
            .limit(10000);
          (mData || []).forEach(pushMedia);
        }
      }
    } else {
      // ALL STRUCTURES MODE: load all company attachments & media, then batch-enrich
      let allAttQuery = (supabase as any)
        .from("attachment")
        .select("*")
        .limit(10000);
      if (safeCompanyId) {
        allAttQuery = allAttQuery.or(`company_id.eq.${safeCompanyId},company_id.is.null`);
      }
      const { data: allAtts, error: allAttErr } = await allAttQuery;
      if (allAttErr) {
        console.error("[GET /api/attachment/hub] all attachment error:", allAttErr);
      }
      (allAtts || []).forEach(pushAtt);

      const { data: allMedia, error: allMediaErr } = await (supabase as any)
        .from("insp_media")
        .select("*")
        .limit(10000);
      if (allMediaErr) {
        console.error("[GET /api/attachment/hub] all insp_media error:", allMediaErr);
      }
      (allMedia || []).forEach(pushMedia);

      // Collect referenced component, inspection, and anomaly IDs
      const refCompIds = new Set<number>();
      const refInspIds = new Set<number>();
      const refAnomIds = new Set<number>();

      rawAttachments.forEach((a) => {
        const st = String(a.source_type || "").toLowerCase();
        const sid = Number(a.source_id);
        const meta = parseMeta(a.meta);
        if (sid) {
          if (st.includes("component") || st === "comp") refCompIds.add(sid);
          else if (st.includes("anomaly") || st.includes("defect")) refAnomIds.add(sid);
          else if (st.includes("insp")) refInspIds.add(sid);
        }
        if (meta.insp_id) refInspIds.add(Number(meta.insp_id));
        if (meta.inspection_id) refInspIds.add(Number(meta.inspection_id));
        if (meta.anomaly_id) refAnomIds.add(Number(meta.anomaly_id));
      });
      rawMedia.forEach((m) => {
        if (m.inspection_id) refInspIds.add(Number(m.inspection_id));
        if (m.anomaly_id) refAnomIds.add(Number(m.anomaly_id));
      });

      // Fetch referenced components
      if (refCompIds.size > 0) {
        for (const chunk of chunkArray(Array.from(refCompIds), 250)) {
          const { data: comps } = await (supabase as any)
            .from("structure_components")
            .select("id, q_id, code, id_no, metadata, structure_id")
            .in("id", chunk)
            .limit(10000);
          (comps || []).forEach((c: any) => {
            compMap.set(Number(c.id), c);
            if (c.q_id) compByQidMap.set(String(c.q_id).trim().toUpperCase(), c);
          });
        }
      }

      // Fetch all anomalies (for both enrichment and inline live anomaly reports!)
      const { data: allAnoms, error: allAnomErr } = await (supabase as any)
        .from("insp_anomalies")
        .select("*")
        .limit(10000);
      if (allAnomErr) {
        console.error("[GET /api/attachment/hub] all insp_anomalies error:", allAnomErr);
      }
      (allAnoms || []).forEach((a: any) => {
        const aid = Number(a.anomaly_id);
        anomalyMap.set(aid, a);
        const iid = Number(a.inspection_id);
        if (iid) {
          refInspIds.add(iid);
          if (!anomalyByInspMap.has(iid)) anomalyByInspMap.set(iid, []);
          anomalyByInspMap.get(iid)!.push(a);
        }
      });

      // Fetch referenced inspections
      if (refInspIds.size > 0) {
        for (const chunk of chunkArray(Array.from(refInspIds), 250)) {
          const { data: insps } = await (supabase as any)
            .from("insp_records")
            .select(inspSelectCols)
            .in("insp_id", chunk)
            .limit(10000);
          (insps || []).forEach((r: any) => inspMap.set(Number(r.insp_id), r));
        }
      }
    }

    // Ensure any component_id referenced by inspections is in compMap
    const missingCompIds = Array.from(
      new Set(
        Array.from(inspMap.values())
          .map((r: any) => Number(r.component_id))
          .filter((cid) => cid && !compMap.has(cid))
      )
    );
    if (missingCompIds.length > 0) {
      for (const chunk of chunkArray(missingCompIds, 250)) {
        const { data: comps } = await (supabase as any)
          .from("structure_components")
          .select("id, q_id, code, id_no, metadata, structure_id")
          .in("id", chunk);
        (comps || []).forEach((c: any) => {
          compMap.set(Number(c.id), c);
          if (c.q_id) compByQidMap.set(String(c.q_id).trim().toUpperCase(), c);
        });
      }
    }

    // 5. Fetch jobpack names
    const jobpackIds = new Set<number>();
    inspMap.forEach((r: any) => {
      if (r.jobpack_id) jobpackIds.add(Number(r.jobpack_id));
    });

    const jobpackMap = new Map<number, string>();
    if (jobpackIds.size > 0) {
      for (const chunk of chunkArray(Array.from(jobpackIds), 250)) {
        const { data: jps } = await (supabase as any)
          .from("jobpack")
          .select("id, name")
          .in("id", chunk);
        (jps || []).forEach((j: any) => jobpackMap.set(Number(j.id), j.name));
      }
    }

    // 6. Normalize insp_media rows into unified attachment shape (referencing originals!)
    const normalizedMedia = rawMedia.map((m: any) => ({
      id: `m-${m.media_id}`,
      name: m.file_name || m.name || `Snapshot ${m.media_id}`,
      path: m.file_path,
      source_id: m.anomaly_id || m.inspection_id,
      source_type: m.anomaly_id ? "ANOMALY" : "INSPECTION",
      user_id: m.cr_user || null,
      cr_date: m.captured_at || m.cr_date || null,
      created_at: m.captured_at || m.cr_date || null,
      meta: {
        ...parseMeta(m.meta),
        type: m.media_type,
        mime: m.media_type?.toLowerCase().includes("video") ? "video/mp4" : "image/jpeg",
        bucket: "inspection-media",
        is_insp_media: true,
        anomaly_id: m.anomaly_id,
        inspection_id: m.inspection_id,
        original_file_name: m.file_name || m.name,
      },
    }));

    // Deduplicate combined list by id or (path + source_type + source_id)
    const combinedRaw = [...rawAttachments, ...normalizedMedia];
    const items: HubAttachmentItem[] = [];
    const seenKeys = new Set<string>();

    for (const att of combinedRaw) {
      const idKey = String(att.id);
      if (seenKeys.has(idKey)) continue;
      seenKeys.add(idKey);

      const meta = parseMeta(att.meta);
      const sourceTypeRaw = String(att.source_type || "inspection");
      const sourceTypeLower = sourceTypeRaw.toLowerCase();
      const sourceId = att.source_id ? Number(att.source_id) : null;
      const sourceGroup = normalizeSourceGroup(sourceTypeRaw);
      const isAnom = sourceTypeLower.includes("anomaly") || sourceTypeLower.includes("defect");
      const isComp = sourceGroup === "component";
      const isPlat = sourceGroup === "platform";

      let insp: any = null;
      let anom: any = null;
      let comp: any = null;
      let structureId: number | null = null;

      if (isPlat) {
        structureId = sourceId;
      } else if (isComp) {
        comp = sourceId ? compMap.get(sourceId) : null;
        structureId = comp?.structure_id ? Number(comp.structure_id) : null;
      } else if (isAnom) {
        anom = sourceId ? anomalyMap.get(sourceId) : null;
        if (anom?.inspection_id) insp = inspMap.get(Number(anom.inspection_id));
        if (!insp && meta.inspection_id) insp = inspMap.get(Number(meta.inspection_id));
        if (!insp && sourceId) insp = inspMap.get(sourceId);
      } else {
        insp = sourceId ? inspMap.get(sourceId) : null;
        if (!insp && meta.inspection_id) insp = inspMap.get(Number(meta.inspection_id));
        if (!insp && meta.insp_id) insp = inspMap.get(Number(meta.insp_id));
        if (!insp && sourceId && anomalyMap.has(sourceId)) {
          anom = anomalyMap.get(sourceId);
          if (anom?.inspection_id) insp = inspMap.get(Number(anom.inspection_id));
        }
      }

      if (!anom && meta.anomaly_id) {
        anom = anomalyMap.get(Number(meta.anomaly_id)) || null;
      }
      if (!anom && insp && anomalyByInspMap.has(Number(insp.insp_id))) {
        const list = anomalyByInspMap.get(Number(insp.insp_id))!;
        if (list.length === 1) anom = list[0];
      }

      if (!comp && insp) {
        if (insp.component_id) comp = compMap.get(Number(insp.component_id)) || null;
        if (!comp && insp.structure_components) comp = insp.structure_components;
      }
      if (!comp && anom?.component_id) {
        comp = compMap.get(Number(anom.component_id)) || null;
      }

      if (!structureId) {
        structureId = insp?.structure_id
          ? Number(insp.structure_id)
          : comp?.structure_id
          ? Number(comp.structure_id)
          : null;
      }

      // Tenant isolation: in All Structures mode, skip rows not owned by the caller's tenant
      if (isAllStructures && safeCompanyId) {
        if (structureId !== null) {
          if (!platMap.has(structureId)) continue;
        } else if (meta.is_insp_media || !att.company_id || String(att.company_id) !== safeCompanyId) {
          continue;
        }
      }

      const plat = structureId ? platMap.get(structureId) : null;
      const fileNameRaw = String(meta.original_file_name || att.name || att.path || "File");
      // Never guess component QIDs from filenames of direct platform-level files (e.g. Site Memos like SM01/SM02)
      const parsedQid = isPlat ? null : extractComponentQidFromFilename(fileNameRaw);
      if (!comp && parsedQid) {
        comp = compByQidMap.get(parsedQid.toUpperCase()) || null;
      }

      const componentQid =
        comp?.q_id ||
        insp?.inspection_data?.component_qid ||
        insp?.inspection_data?.q_id ||
        parsedQid ||
        null;

      const componentCode = comp?.code || insp?.component_type || null;
      const componentDesc = sanitizeDesc(
        comp?.metadata?.description ||
          comp?.metadata?.comp_desc ||
          insp?.inspection_data?.component_description,
        componentQid,
        componentCode
      );

      const category = getDetailedAttachmentCategory({
        ...att,
        meta,
        anomaly_ref_no: anom?.anomaly_ref_no || meta.anomaly_ref_no,
        sow_report_no: insp?.sow_report_no,
      });

      const cleanPath = String(meta.original_file_name || att.name || att.path || "").split("?")[0].split("#")[0];
      const fileExt = cleanPath.includes(".") ? (cleanPath.split(".").pop() || "").toUpperCase() : "";
      const mimeType = String(meta.file_type || meta.mime || "");
      const fileSize = Number(meta.file_size || meta.size || 0);

      let deviceSource: HubAttachmentItem["device_source"] = "Upload";
      if (meta.is_insp_media) {
        deviceSource = category === "VIDEO" ? "Recording" : isAnom ? "Anomaly" : "Inspection";
      } else if (category === "REPORT") {
        deviceSource = "Reporting";
      } else if (isAnom) {
        deviceSource = "Anomaly";
      } else if (sourceGroup === "inspection") {
        deviceSource = "Inspection";
      } else if (sourceGroup === "component") {
        deviceSource = "Component";
      } else if (sourceGroup === "platform") {
        deviceSource = "Platform";
      }

      const discipline: HubAttachmentItem["discipline"] = insp
        ? insp.rov_job_id
          ? "ROV Inspection"
          : insp.dive_job_id
          ? "Diving Inspection"
          : "General Inspection"
        : null;

      items.push({
        id: att.id,
        name: att.name || fileNameRaw,
        title: String(meta.title || att.name || fileNameRaw),
        description: String(meta.description || ""),
        path: att.path || meta.file_url || meta.file_path || "",
        source_type: sourceTypeRaw,
        source_id: sourceId,
        source_group: sourceGroup,
        category,
        origin: "STORED",
        is_insp_media: Boolean(meta.is_insp_media),
        device_source: deviceSource,
        cr_date: att.cr_date || att.created_at || null,
        created_at: att.created_at || att.cr_date || null,
        meta,
        file_size: fileSize,
        file_ext: fileExt,
        mime_type: mimeType,
        structure_id: structureId,
        structure_name: plat?.title || (structureId ? `Structure #${structureId}` : "Unassigned"),
        structure_type: plat?.ptype || null,
        field_name: plat ? resolveFieldName(plat) : "Unassigned Field",
        jobpack_id: insp?.jobpack_id ? Number(insp.jobpack_id) : null,
        jobpack_name: insp?.jobpack_id ? jobpackMap.get(Number(insp.jobpack_id)) || `Jobpack #${insp.jobpack_id}` : null,
        inspection_id: insp?.insp_id ? Number(insp.insp_id) : null,
        inspection_date: insp?.inspection_date || null,
        inspection_time: insp?.inspection_time || null,
        inspection_type_code: insp?.inspection_type_code || insp?.inspection_type?.code || null,
        inspection_type_name: insp?.inspection_type?.name || insp?.inspection_type_code || null,
        inspection_status: insp?.status || null,
        discipline,
        sow_report_no: insp?.sow_report_no || null,
        rov_job_id: insp?.rov_job_id || null,
        dive_job_id: insp?.dive_job_id || null,
        component_id: comp?.id ? Number(comp.id) : null,
        component_q_id: componentQid,
        component_code: componentCode,
        component_description: componentDesc,
        anomaly_id: anom?.anomaly_id ? Number(anom.anomaly_id) : null,
        anomaly_ref_no: anom?.anomaly_ref_no || meta.anomaly_ref_no || null,
        has_anomaly: Boolean(insp?.has_anomaly || anom || isAnom),
        anomaly_priority: anom?.priority_code || null,
        anomaly_status: anom?.status || null,
      });
    }

    // 7. Emit each individual Anomaly as a LIVE REPORT attachment item (linked to its QID, Jobpack, Inspection & Ref No)
    // Clearly marked origin: "LIVE", is_live_report: true — counted under Reports & Total Files, never duplicated in storage!
    anomalyMap.forEach((anom: any) => {
      const insp = anom.inspection_id ? inspMap.get(Number(anom.inspection_id)) : null;
      const comp = anom.component_id
        ? compMap.get(Number(anom.component_id))
        : insp?.component_id
        ? compMap.get(Number(insp.component_id))
        : null;
      const sId = insp?.structure_id
        ? Number(insp.structure_id)
        : comp?.structure_id
        ? Number(comp.structure_id)
        : filterStructureId;
      if (filterStructureId && sId !== filterStructureId) return;
      if (isAllStructures && safeCompanyId && (sId === null || !platMap.has(sId))) return;

      const plat = sId ? platMap.get(sId) : null;
      const jpId = insp?.jobpack_id ? Number(insp.jobpack_id) : null;
      const jpName = jpId ? jobpackMap.get(jpId) || `Jobpack #${jpId}` : null;
      const refNo = String(anom.anomaly_ref_no || "").trim() || `Anomaly #${anom.anomaly_id}`;
      const componentQid =
        comp?.q_id ||
        insp?.inspection_data?.component_qid ||
        insp?.inspection_data?.q_id ||
        null;
      const componentCode = comp?.code || insp?.component_type || null;
      const componentDesc = sanitizeDesc(
        comp?.metadata?.description ||
          comp?.metadata?.comp_desc ||
          insp?.inspection_data?.component_description,
        componentQid,
        componentCode
      );
      const discipline: HubAttachmentItem["discipline"] = insp
        ? insp.rov_job_id
          ? "ROV Inspection"
          : insp.dive_job_id
          ? "Diving Inspection"
          : "General Inspection"
        : "General Inspection";

      items.push({
        id: `live-anom-${anom.anomaly_id}`,
        name: `${refNo}_Live_Anomaly_Report.pdf`,
        title: `Anomaly Report — ${refNo}`,
        description: String(
          anom.defect_description ||
            `Live anomaly report generated in real time from database${componentQid ? ` for ${componentQid}` : ""}.`
        ),
        path: "",
        source_type: "ANOMALY",
        source_id: Number(anom.anomaly_id),
        source_group: "inspection",
        category: "REPORT",
        origin: "LIVE",
        is_live_report: true,
        is_insp_media: false,
        device_source: "Reporting",
        cr_date: insp?.inspection_date || null,
        created_at: insp?.inspection_date || null,
        meta: {
          is_live_report: true,
          anomaly_id: Number(anom.anomaly_id),
          anomaly_ref_no: refNo,
          priority_code: anom.priority_code || null,
          status: anom.status || null,
          is_rectified: Boolean(anom.is_rectified),
        },
        file_size: 0,
        file_ext: "LIVE PDF",
        mime_type: "application/pdf",
        structure_id: sId,
        structure_name: plat?.title || (sId ? `Structure #${sId}` : "Unassigned"),
        structure_type: plat?.ptype || null,
        field_name: plat ? resolveFieldName(plat) : "Unassigned Field",
        jobpack_id: jpId,
        jobpack_name: jpName,
        inspection_id: insp?.insp_id ? Number(insp.insp_id) : null,
        inspection_date: insp?.inspection_date || null,
        inspection_time: insp?.inspection_time || null,
        inspection_type_code: insp?.inspection_type_code || insp?.inspection_type?.code || null,
        inspection_type_name: insp?.inspection_type?.name || insp?.inspection_type_code || null,
        inspection_status: insp?.status || null,
        discipline,
        sow_report_no: insp?.sow_report_no || null,
        rov_job_id: insp?.rov_job_id || null,
        dive_job_id: insp?.dive_job_id || null,
        component_id: comp?.id ? Number(comp.id) : null,
        component_q_id: componentQid,
        component_code: componentCode,
        component_description: componentDesc,
        anomaly_id: Number(anom.anomaly_id),
        anomaly_ref_no: refNo,
        has_anomaly: true,
        anomaly_priority: anom.priority_code || null,
        anomaly_status: anom.status || null,
      });
    });

    // Empty liveReports array (live anomaly reports are now inline items inside `items`)
    const liveReports: LiveJobpackReport[] = [];

    // 8. Build available jobpacks and inspection tasks for filters
    const jobpackListMap = new Map<string, { id: number | null; name: string; latestDate: string; count: number; anomalyCount: number }>();
    items.forEach((it) => {
      const jpName = it.jobpack_name || "Unassigned Jobpack";
      const d = it.inspection_date || it.cr_date || "";
      if (!jobpackListMap.has(jpName)) {
        jobpackListMap.set(jpName, {
          id: it.jobpack_id,
          name: jpName,
          latestDate: d,
          count: 0,
          anomalyCount: 0,
        });
      }
      const entry = jobpackListMap.get(jpName)!;
      entry.count += 1;
      if (d > entry.latestDate) entry.latestDate = d;
    });
    liveReports.forEach((lr) => {
      const jpName = lr.jobpack_name || "Unassigned Jobpack";
      if (!jobpackListMap.has(jpName)) {
        jobpackListMap.set(jpName, {
          id: lr.jobpack_id,
          name: jpName,
          latestDate: lr.latest_date || "",
          count: 0,
          anomalyCount: lr.anomaly_count,
        });
      } else {
        jobpackListMap.get(jpName)!.anomalyCount += lr.anomaly_count;
      }
    });

    const jobpacks = Array.from(jobpackListMap.values()).sort((a, b) =>
      b.latestDate.localeCompare(a.latestDate)
    );

    const inspectionTasksSet = new Set<string>();
    items.forEach((it) => {
      if (it.inspection_type_name) inspectionTasksSet.add(it.inspection_type_name);
      else if (it.inspection_type_code) inspectionTasksSet.add(it.inspection_type_code);
    });
    const inspectionTasks = Array.from(inspectionTasksSet).sort((a, b) => a.localeCompare(b));

    return NextResponse.json({
      success: true,
      items,
      liveReports,
      jobpacks,
      inspectionTasks,
      syncedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error("[GET /api/attachment/hub] Error:", err);
    return NextResponse.json(
      { error: "Failed to load attachment hub" },
      { status: 500 }
    );
  }
});
