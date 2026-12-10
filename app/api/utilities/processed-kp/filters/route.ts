import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";

export const dynamic = "force-dynamic";

export const GET = withTenant(async (request: NextRequest, { companyId }) => {
  try {
    const supabase = await createClient();
    const { searchParams } = new URL(request.url);

    const structureIdRaw = searchParams.get("structure_id");
    const jobpackIdRaw = searchParams.get("jobpack_id");

    const structureId = structureIdRaw ? Number(structureIdRaw) : null;
    const jobpackId = jobpackIdRaw ? Number(jobpackIdRaw) : null;

    if (!structureId || isNaN(structureId)) {
      return NextResponse.json({ error: "Valid structure_id is required" }, { status: 400 });
    }

    // 1. If jobpack_id is also provided, return SOW Report Nos. for (structure_id, jobpack_id)
    if (jobpackId && !isNaN(jobpackId)) {
      const sowSet = new Set<string>();

      const [recRes, sowRes, jpRes] = await Promise.all([
        (supabase as any)
          .from("insp_records")
          .select("sow_report_no")
          .eq("structure_id", structureId)
          .eq("jobpack_id", jobpackId)
          .not("sow_report_no", "is", null)
          .limit(5000),
        (supabase as any)
          .from("u_sow")
          .select("report_no, sow_report_no")
          .eq("structure_id", structureId)
          .eq("jobpack_id", jobpackId),
        (supabase as any)
          .from("jobpack")
          .select("id, metadata")
          .eq("id", jobpackId)
          .maybeSingle(),
      ]);

      for (const r of recRes?.data || []) {
        const val = String(r.sow_report_no || "").trim();
        if (val && val !== "N/A") sowSet.add(val);
      }

      for (const s of sowRes?.data || []) {
        const val1 = String(s.sow_report_no || "").trim();
        const val2 = String(s.report_no || "").trim();
        if (val1 && val1 !== "N/A") sowSet.add(val1);
        if (val2 && val2 !== "N/A") sowSet.add(val2);
      }

      // Fallback: if u_sow had no structure_id match, check u_sow by jobpack_id alone
      if (sowSet.size === 0) {
        const { data: fbSows } = await (supabase as any)
          .from("u_sow")
          .select("report_no, sow_report_no")
          .eq("jobpack_id", jobpackId);
        for (const s of fbSows || []) {
          const val1 = String(s.sow_report_no || "").trim();
          const val2 = String(s.report_no || "").trim();
          if (val1 && val1 !== "N/A") sowSet.add(val1);
          if (val2 && val2 !== "N/A") sowSet.add(val2);
        }
      }

      const meta = jpRes?.data?.metadata;
      if (meta) {
        const candidates = [
          meta.sow_report_no,
          meta.report_no,
          ...(Array.isArray(meta.sow_reports) ? meta.sow_reports : []),
        ];
        for (const c of candidates) {
          if (!c) continue;
          const str =
            typeof c === "object"
              ? String(c.sow_report_no || c.report_no || c.name || "").trim()
              : String(c).trim();
          if (str && str !== "N/A") sowSet.add(str);
        }
      }

      const sowReportNos = Array.from(sowSet).sort((a, b) => a.localeCompare(b));
      return NextResponse.json({ sowReportNos });
    }

    // 2. Otherwise, return Jobpacks associated with this Pipeline (structure_id)
    const { data: strRow } = await (supabase as any)
      .from("structure")
      .select("str_id, str_name")
      .eq("str_id", structureId)
      .maybeSingle();

    const strTitle = String(strRow?.str_name || "").trim();

    let sowQ = (supabase as any)
      .from("u_sow")
      .select("jobpack_id")
      .not("jobpack_id", "is", null);

    if (strTitle) {
      sowQ = sowQ.or(`structure_id.eq.${structureId},structure_title.ilike."${strTitle}"`);
    } else {
      sowQ = sowQ.eq("structure_id", structureId);
    }

    const [sowRes, recRes, diveRes, rovRes, allJpRes] = await Promise.all([
      sowQ.limit(2000),
      (supabase as any)
        .from("insp_records")
        .select("jobpack_id")
        .eq("structure_id", structureId)
        .not("jobpack_id", "is", null)
        .limit(5000),
      (supabase as any)
        .from("insp_dive_jobs")
        .select("jobpack_id")
        .eq("structure_id", structureId)
        .not("jobpack_id", "is", null)
        .limit(1000),
      (supabase as any)
        .from("insp_rov_jobs")
        .select("jobpack_id")
        .eq("structure_id", structureId)
        .not("jobpack_id", "is", null)
        .limit(1000),
      companyId
        ? (supabase as any)
            .from("jobpack")
            .select("id, name, status, metadata")
            .eq("company_id", companyId)
            .order("id", { ascending: false })
        : (supabase as any)
            .from("jobpack")
            .select("id, name, status, metadata")
            .order("id", { ascending: false }),
    ]);

    const matchedJpIds = new Set<number>();
    for (const row of [
      ...(sowRes?.data || []),
      ...(recRes?.data || []),
      ...(diveRes?.data || []),
      ...(rovRes?.data || []),
    ]) {
      if (row.jobpack_id) matchedJpIds.add(Number(row.jobpack_id));
    }

    // Also check jobpack.metadata.structures / structure_id / structure_ids
    const allJobpacks = allJpRes?.data || [];
    const filteredJobpacks = allJobpacks.filter((jp: any) => {
      if (matchedJpIds.has(Number(jp.id))) return true;
      const meta = jp.metadata || {};
      if (Number(meta.structure_id) === structureId) return true;
      if (Array.isArray(meta.structure_ids) && meta.structure_ids.map(Number).includes(structureId)) {
        return true;
      }
      if (Array.isArray(meta.structures)) {
        return meta.structures.some(
          (s: any) =>
            Number(s?.id ?? s?.str_id ?? s?.structure_id) === structureId ||
            (strTitle && String(s?.name ?? s?.str_name ?? "").trim().toLowerCase() === strTitle.toLowerCase())
        );
      }
      return false;
    });

    return NextResponse.json({ jobpacks: filteredJobpacks });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load cascading filters" },
      { status: 500 }
    );
  }
});
