import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";

export const dynamic = "force-dynamic";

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

async function fetchScopeRecords(
  supabase: any,
  structureId: number,
  jobpackId: number,
  sowReportNo: string | null
) {
  const allRows: any[] = [];
  const PAGE_SIZE = 1000;
  let from = 0;

  while (true) {
    let query = supabase
      .from("insp_records")
      .select("*")
      .eq("structure_id", structureId)
      .eq("jobpack_id", jobpackId)
      .order("insp_id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (sowReportNo && sowReportNo !== "ALL") {
      query = query.eq("sow_report_no", sowReportNo);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

function extractRawState(r: any) {
  const d = r.inspection_data || {};
  const fpKpRaw = !isBlank(r.fp_kp_raw) ? r.fp_kp_raw : !isBlank(d.fp_kp_raw) ? d.fp_kp_raw : null;
  const northingRaw = !isBlank(r.northing_raw) ? r.northing_raw : !isBlank(d.northing_raw) ? d.northing_raw : null;
  const eastingRaw = !isBlank(r.easting_raw) ? r.easting_raw : !isBlank(d.easting_raw) ? d.easting_raw : null;
  const hasRaw = fpKpRaw !== null || northingRaw !== null || eastingRaw !== null;

  return {
    hasRaw,
    fpKpRaw,
    northingRaw,
    eastingRaw,
    currentFpKp: r.fp_kp ?? d.fp_kp ?? d.kp ?? null,
    currentNorthing: d.northing ?? d.location_northing ?? null,
    currentEasting: d.easting ?? d.location_easting ?? null,
  };
}

export const GET = withTenant(async (request: NextRequest) => {
  try {
    const supabase = await createClient();
    const { searchParams } = new URL(request.url);

    const structureId = Number(searchParams.get("structure_id"));
    const jobpackId = Number(searchParams.get("jobpack_id"));
    const sowReportNo = searchParams.get("sow_report_no")?.trim() || null;

    if (!structureId || isNaN(structureId) || !jobpackId || isNaN(jobpackId)) {
      return NextResponse.json(
        { error: "structure_id and jobpack_id are required" },
        { status: 400 }
      );
    }

    const records = await fetchScopeRecords(supabase, structureId, jobpackId, sowReportNo);

    const rollbackCandidates = records
      .map((r) => {
        const state = extractRawState(r);
        if (!state.hasRaw) return null;
        return {
          insp_id: r.insp_id,
          structure_id: r.structure_id,
          jobpack_id: r.jobpack_id,
          sow_report_no: r.sow_report_no ?? "",
          inspection_date: r.inspection_date ?? "",
          inspection_time: r.inspection_time ?? "",
          event_name: r.inspection_data?.event_name ?? r.inspection_data?.eventName ?? "",
          current_fp_kp: state.currentFpKp ?? "",
          current_northing: state.currentNorthing ?? "",
          current_easting: state.currentEasting ?? "",
          fp_kp_raw: state.fpKpRaw ?? "",
          northing_raw: state.northingRaw ?? "",
          easting_raw: state.eastingRaw ?? "",
        };
      })
      .filter(Boolean);

    return NextResponse.json({
      totalInScope: records.length,
      rollbackCount: rollbackCandidates.length,
      data: rollbackCandidates,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load rollback preview" },
      { status: 500 }
    );
  }
});

export const POST = withTenant(async (request: NextRequest, { user }) => {
  try {
    const supabase = await createClient();
    const body = await request.json();

    const structureId = Number(body.structure_id);
    const jobpackId = Number(body.jobpack_id);
    const sowReportNo: string | null = body.sow_report_no ? String(body.sow_report_no).trim() : null;
    const inspIdsFilter: number[] | null = Array.isArray(body.insp_ids)
      ? body.insp_ids.map(Number).filter((n: number) => !isNaN(n) && n > 0)
      : null;

    if (!structureId || isNaN(structureId) || !jobpackId || isNaN(jobpackId)) {
      return NextResponse.json(
        { error: "structure_id and jobpack_id are required" },
        { status: 400 }
      );
    }

    const records = await fetchScopeRecords(supabase, structureId, jobpackId, sowReportNo);
    const useTopLevelRaw = await hasTopLevelRawColumns(supabase);
    const nowIso = new Date().toISOString();
    const userLabel = user?.email || user?.id || "system";

    let rolledBackCount = 0;
    const errors: { insp_id: number; error: string }[] = [];

    for (const r of records) {
      if (inspIdsFilter && inspIdsFilter.length > 0 && !inspIdsFilter.includes(Number(r.insp_id))) {
        continue;
      }

      const state = extractRawState(r);
      if (!state.hasRaw) continue;

      const d = { ...(r.inspection_data || {}) };

      const restoredFpKp = state.fpKpRaw !== null ? state.fpKpRaw : state.currentFpKp;
      const restoredNorthing = state.northingRaw !== null ? state.northingRaw : state.currentNorthing;
      const restoredEasting = state.eastingRaw !== null ? state.eastingRaw : state.currentEasting;

      d.fp_kp = restoredFpKp;
      d.kp = restoredFpKp;
      d.northing = restoredNorthing;
      d.easting = restoredEasting;
      d.fp_kp_raw = null;
      d.northing_raw = null;
      d.easting_raw = null;

      const updatePayload: Record<string, any> = {
        fp_kp: restoredFpKp,
        inspection_data: d,
        md_user: userLabel,
        md_date: nowIso,
      };

      if (useTopLevelRaw) {
        updatePayload.fp_kp_raw = null;
        updatePayload.northing_raw = null;
        updatePayload.easting_raw = null;
      }

      const { error: updateErr } = await (supabase as any)
        .from("insp_records")
        .update(updatePayload)
        .eq("insp_id", r.insp_id)
        .eq("structure_id", r.structure_id)
        .eq("jobpack_id", r.jobpack_id);

      if (updateErr) {
        errors.push({ insp_id: r.insp_id, error: updateErr.message });
      } else {
        rolledBackCount++;
      }
    }

    return NextResponse.json({
      rolledBackCount,
      errorCount: errors.length,
      errors,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to rollback Processed KP data" },
      { status: 500 }
    );
  }
});
