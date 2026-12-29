import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";

export const dynamic = "force-dynamic";

function chunkArray<T>(arr: T[], size = 250): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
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

/**
 * GET /api/attachment/counts
 * Returns exact deduplicated attachment counts grouped by structure_id (platform_id),
 * using the same resolution rules as GET /api/attachment/hub:
 *  1. Direct platform/pipeline/structure/structure_image attachments
 *  2. Component attachments (via structure_components.structure_id)
 *  3. Inspection attachments (via insp_records.structure_id or component_id -> structure_id)
 *  4. Anomaly/defect attachments (via insp_anomalies.inspection_id -> insp_records.structure_id or component_id)
 *  5. insp_media rows (via inspection_id OR anomaly_id)
 */
export const GET = withTenant(async (request: NextRequest, { companyId }) => {
  const useAdmin = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabase = useAdmin ? createAdminClient() : createClient();

  try {
    const safeCompanyId =
      companyId && /^[a-zA-Z0-9_-]+$/.test(String(companyId))
        ? String(companyId)
        : null;

    // 0. Resolve allowed platform/pipeline IDs for the caller's tenant (prevents cross-tenant count disclosure)
    const allowedPlatIds = new Set<number>();
    if (safeCompanyId) {
      const { data: plats } = await (supabase as any)
        .from("platform")
        .select("plat_id")
        .or(`company_id.eq.${safeCompanyId},company_id.is.null`)
        .limit(5000);
      (plats || []).forEach((p: any) => allowedPlatIds.add(Number(p.plat_id)));

      const { data: pipes } = await (supabase as any)
        .from("pipeline")
        .select("pipe_id")
        .or(`company_id.eq.${safeCompanyId},company_id.is.null`)
        .limit(5000);
      (pipes || []).forEach((p: any) => allowedPlatIds.add(Number(p.pipe_id)));
    }

    // 1. Load all company attachments
    let attQuery = (supabase as any)
      .from("attachment")
      .select("id, source_type, source_id, meta")
      .limit(100000);
    if (safeCompanyId) {
      attQuery = attQuery.or(`company_id.eq.${safeCompanyId},company_id.is.null`);
    }
    const { data: allAtts } = await attQuery;

    // 2. Load all insp_media rows
    const { data: allMedia } = await (supabase as any)
      .from("insp_media")
      .select("media_id, inspection_id, anomaly_id")
      .limit(100000);

    // 3. Collect all referenced IDs
    const refCompIds = new Set<number>();
    const refInspIds = new Set<number>();
    const refAnomIds = new Set<number>();

    (allAtts || []).forEach((a: any) => {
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

    (allMedia || []).forEach((m: any) => {
      if (m.inspection_id) refInspIds.add(Number(m.inspection_id));
      if (m.anomaly_id) refAnomIds.add(Number(m.anomaly_id));
    });

    // 4. Fetch anomalies to map anomaly_id -> { inspection_id, component_id }
    const anomMap = new Map<number, { inspection_id: number | null; component_id: number | null }>();
    if (refAnomIds.size > 0) {
      for (const chunk of chunkArray(Array.from(refAnomIds), 250)) {
        const { data: anoms, error: anomErr } = await (supabase as any)
          .from("insp_anomalies")
          .select("*")
          .in("anomaly_id", chunk)
          .limit(10000);
        if (anomErr) {
          console.error("[GET /api/attachment/counts] insp_anomalies error:", anomErr);
        }
        (anoms || []).forEach((an: any) => {
          const aid = Number(an.anomaly_id);
          const iid = an.inspection_id ? Number(an.inspection_id) : null;
          const cid = an.component_id ? Number(an.component_id) : null;
          anomMap.set(aid, { inspection_id: iid, component_id: cid });
          if (iid) refInspIds.add(iid);
          if (cid) refCompIds.add(cid);
        });
      }
    }

    // 5. Fetch inspection records to map insp_id -> { structure_id, component_id }
    const inspMap = new Map<number, { structure_id: number | null; component_id: number | null }>();
    if (refInspIds.size > 0) {
      for (const chunk of chunkArray(Array.from(refInspIds), 250)) {
        const { data: insps } = await (supabase as any)
          .from("insp_records")
          .select("insp_id, structure_id, component_id")
          .in("insp_id", chunk)
          .limit(10000);
        (insps || []).forEach((r: any) => {
          const iid = Number(r.insp_id);
          const sid = r.structure_id ? Number(r.structure_id) : null;
          const cid = r.component_id ? Number(r.component_id) : null;
          inspMap.set(iid, { structure_id: sid, component_id: cid });
          if (cid) refCompIds.add(cid);
        });
      }
    }

    // 6. Fetch components to map component_id -> structure_id
    const compToPlat = new Map<number, number>();
    if (refCompIds.size > 0) {
      for (const chunk of chunkArray(Array.from(refCompIds), 250)) {
        const { data: comps } = await (supabase as any)
          .from("structure_components")
          .select("id, structure_id")
          .in("id", chunk)
          .limit(10000);
        (comps || []).forEach((c: any) => {
          if (c.structure_id) compToPlat.set(Number(c.id), Number(c.structure_id));
        });
      }
    }

    const resolveStructureFromInsp = (inspId: number | null | undefined): number | null => {
      if (!inspId) return null;
      const r = inspMap.get(Number(inspId));
      if (!r) return null;
      if (r.structure_id) return r.structure_id;
      if (r.component_id) return compToPlat.get(r.component_id) || null;
      return null;
    };

    const resolveStructureFromAnom = (anomId: number | null | undefined): number | null => {
      if (!anomId) return null;
      const a = anomMap.get(Number(anomId));
      if (!a) return null;
      const fromInsp = resolveStructureFromInsp(a.inspection_id);
      if (fromInsp) return fromInsp;
      if (a.component_id) return compToPlat.get(a.component_id) || null;
      return null;
    };

    // 7. Count deduplicated keys per platform
    const perPlatSets = new Map<number, Set<string>>();
    const addCount = (platId: number | null, key: string) => {
      if (!platId || isNaN(platId)) return;
      if (safeCompanyId && !allowedPlatIds.has(platId)) return;
      if (!perPlatSets.has(platId)) perPlatSets.set(platId, new Set());
      perPlatSets.get(platId)!.add(key);
    };

    (allAtts || []).forEach((a: any) => {
      const key = `att-${a.id}`;
      const st = String(a.source_type || "").toLowerCase();
      const sid = a.source_id ? Number(a.source_id) : null;
      const meta = parseMeta(a.meta);
      let platId: number | null = null;

      if (
        st === "platform" ||
        st === "pipeline" ||
        st === "structure" ||
        st.includes("structure_image") ||
        st.includes("platform_visual") ||
        st.includes("pipeline_visual")
      ) {
        platId = sid;
      } else if (st.includes("component") || st === "comp") {
        platId = sid ? compToPlat.get(sid) || null : null;
      } else if (st.includes("anomaly") || st.includes("defect")) {
        platId =
          resolveStructureFromAnom(sid) ||
          resolveStructureFromInsp(meta.inspection_id) ||
          resolveStructureFromInsp(meta.insp_id) ||
          resolveStructureFromInsp(sid);
      } else {
        platId =
          resolveStructureFromInsp(sid) ||
          resolveStructureFromInsp(meta.inspection_id) ||
          resolveStructureFromInsp(meta.insp_id) ||
          resolveStructureFromAnom(meta.anomaly_id) ||
          resolveStructureFromAnom(sid);
      }

      if (platId) addCount(platId, key);
    });

    (allMedia || []).forEach((m: any) => {
      const key = `m-${m.media_id}`;
      const platId =
        resolveStructureFromInsp(m.inspection_id) ||
        resolveStructureFromAnom(m.anomaly_id);
      if (platId) addCount(platId, key);
    });

    const counts: Record<number, number> = {};
    perPlatSets.forEach((set, pid) => {
      counts[pid] = set.size;
    });

    return NextResponse.json({ success: true, counts });
  } catch (err: any) {
    console.error("[GET /api/attachment/counts] Error:", err);
    return NextResponse.json(
      { error: "Failed to calculate counts" },
      { status: 500 }
    );
  }
});
