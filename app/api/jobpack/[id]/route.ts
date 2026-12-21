import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";

export const GET = withTenant(async (request, { companyId, params }) => {
  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "Invalid jobpack id" }, { status: 400 });
  }

  const supabase = createClient();
  const { data: jobpackData, error } = await (supabase as any)
    .from("jobpack")
    .select("*")
    .eq("company_id", companyId)
    .eq("id", numId)
    .maybeSingle();
  let data = jobpackData;

  // Fallback: If not found under current company_id, check if jobpack exists with NULL company_id (unassigned/legacy)
  if (!data) {
    const { data: legacyData } = await (supabase as any)
      .from("jobpack")
      .select("*")
      .is("company_id", null)
      .eq("id", numId)
      .maybeSingle();

    if (legacyData) {
      // Auto-assign to active tenant
      await (supabase as any)
        .from("jobpack")
        .update({ company_id: companyId })
        .eq("id", numId);
      legacyData.company_id = companyId;
      data = legacyData;
    }
  }

  if (!data) {
    return NextResponse.json({ error: "Jobpack not found" }, { status: 404 });
  }

  return NextResponse.json({ data });
});

export const PUT = withTenant(async (request, { companyId, params }) => {
  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "Invalid jobpack id" }, { status: 400 });
  }
  const body = await request.json();
  const { id: _id, company_id: _cid, created_at: _ca, created_by: _cb, ...safeBody } = body || {};
  const supabase = createClient();

  const updatePayload = {
    ...safeBody,
    company_id: companyId,
    updated_at: new Date().toISOString(),
  };

  let { data, error } = await (supabase as any)
    .from("jobpack")
    .update(updatePayload)
    .eq("company_id", companyId)
    .eq("id", numId)
    .select()
    .maybeSingle();

  // If not matched by company_id, check if the jobpack had NULL company_id
  if (!data) {
    const { data: retryData, error: retryError } = await (supabase as any)
      .from("jobpack")
      .update(updatePayload)
      .is("company_id", null)
      .eq("id", numId)
      .select()
      .maybeSingle();

    if (retryData) {
      data = retryData;
      error = null;
    }
  }

  if (error || !data) {
    if (error) console.error("[PUT /api/jobpack/[id]] Update error:", error.message);
    return NextResponse.json(
      {
        error: error
          ? process.env.NODE_ENV !== "production"
            ? error.message
            : "Failed to update jobpack"
          : "Jobpack not found",
      },
      { status: error ? 500 : 404 }
    );
  }

  return NextResponse.json({ data });
});

export const DELETE = withTenant(async (request, { companyId, params }) => {
  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: "Invalid jobpack id" }, { status: 400 });
  }
  const useAdmin = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabase = useAdmin ? createAdminClient() : createClient();

  // Fetch jobpack metadata before deletion to check for linked plans
  const { data: existingJp } = await (supabase as any)
    .from("jobpack")
    .select("id, metadata")
    .eq("company_id", companyId)
    .eq("id", numId)
    .maybeSingle();

  const linkedPlanIds: number[] = Array.isArray(existingJp?.metadata?.linked_plan_ids)
    ? existingJp.metadata.linked_plan_ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
    : [];

  // Block deletion if the jobpack has any recorded inspection data
  const [recRes, diveRes, rovRes] = await Promise.all([
    (supabase as any).from("insp_records").select("id").eq("jobpack_id", numId).limit(1),
    (supabase as any).from("insp_dive_jobs").select("id").eq("jobpack_id", numId).limit(1),
    (supabase as any).from("insp_rov_jobs").select("id").eq("jobpack_id", numId).limit(1),
  ]);
  const hasInspectionData = Boolean(
    (recRes?.data && recRes.data.length > 0) ||
      (diveRes?.data && diveRes.data.length > 0) ||
      (rovRes?.data && rovRes.data.length > 0)
  );

  if (hasInspectionData) {
    return NextResponse.json(
      {
        error: "Cannot delete Job Pack because inspection data already exists for it.",
        detail: "Existing records found in insp_records, insp_dive_jobs, or insp_rov_jobs.",
      },
      { status: 409 }
    );
  }

  const { error } = await (supabase as any)
    .from("jobpack")
    .delete()
    .eq("company_id", companyId)
    .eq("id", numId);

  if (error) {
    const isForeignKey =
      error.code === "23503" ||
      String(error.message || "").toLowerCase().includes("foreign key");
    if (isForeignKey) {
      console.error("[DELETE /api/jobpack/[id]] FK constraint blocked deletion:", error.message);
      return NextResponse.json(
        {
          error: "Cannot delete Job Pack because inspection data or job records are linked to it.",
          ...(process.env.NODE_ENV !== "production" ? { detail: error.message } : { detail: `Constraint code: ${error.code || "23503"}` }),
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Failed to delete Job Pack" }, { status: 500 });
  }

  // If deleted without any inspection data, revert linked plans back to PENDING
  // without changing their next inspection date.
  if (linkedPlanIds.length > 0 && !hasInspectionData) {
    for (const planId of linkedPlanIds) {
      const { data: planRow } = await (supabase as any)
        .from("inspection_planning")
        .select("id, company_id, metadata")
        .eq("id", planId)
        .or(`company_id.eq.${companyId},company_id.is.null`)
        .maybeSingle();

      if (planRow && planRow.metadata?.linkedJobpack?.id === numId) {
        const nextMeta = {
          ...planRow.metadata,
          status: "PENDING",
          linkedJobpack: null,
          lastSaved: new Date().toISOString(),
        };
        let planUpdate = (supabase as any)
          .from("inspection_planning")
          .update({
            metadata: nextMeta,
            updated_at: new Date().toISOString(),
          })
          .eq("id", planId);

        if (planRow.company_id) {
          planUpdate = planUpdate.eq("company_id", companyId);
        } else {
          planUpdate = planUpdate.is("company_id", null);
        }
        await planUpdate;
      }
    }
  }

  return NextResponse.json({ success: true });
});
