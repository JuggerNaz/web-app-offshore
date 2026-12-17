import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import { apiSuccess, apiCreated, apiPaginated } from "@/utils/api-response";
import {
  getPaginationParams,
  createPaginationMeta,
  applyPagination,
  getSearchParam,
  buildSearchFilter,
} from "@/utils/pagination";
import { handleSupabaseError } from "@/utils/api-error-handler";
import { withTenant } from "@/utils/tenant-auth";
import {
  InspectionMode,
  PlannedStructure,
  PlannedTask,
  computeNextCycleDate,
  isFuturePlanDate,
} from "@/utils/planning-types";

function parsePositiveInt(raw: unknown): number | null {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function isPlanLocked(record: any): boolean {
  const meta = record?.metadata || {};
  return meta.status === "ACTIVE" || Boolean(meta.linkedJobpack?.id);
}

function isRecordOwnedByTenant(record: any, companyId: string): boolean {
  return !record?.company_id || record.company_id === companyId;
}

function sanitizeMode(mode: unknown): InspectionMode {
  if (mode === "ROV" || mode === "DIVING" || mode === "BOTH") return mode;
  return "ROV";
}

function sanitizeStructures(input: unknown): PlannedStructure[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 500)
    .filter((s: any) => s && typeof s.title === "string" && s.title.trim())
    .map((s: any) => ({
      ...(parsePositiveInt(s.id) ? { id: parsePositiveInt(s.id)! } : {}),
      title: String(s.title).trim().slice(0, 200),
      fieldName: s.fieldName ? String(s.fieldName).trim().slice(0, 200) : null,
      structureType: s.structureType === "PIPELINE" ? "PIPELINE" : "PLATFORM",
    }));
}

function sanitizeTasks(input: unknown): PlannedTask[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 500)
    .filter((t: any) => t && typeof t.code === "string" && t.code.trim())
    .map((t: any) => ({
      ...(parsePositiveInt(t.id) ? { id: parsePositiveInt(t.id)! } : {}),
      code: String(t.code).trim().slice(0, 50),
      name: String(t.name || t.code).trim().slice(0, 200),
      sname: t.sname ? String(t.sname).trim().slice(0, 100) : null,
      mode: sanitizeMode(t.mode),
    }));
}

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function sanitizeCompTypes(input: unknown): Record<string, string[]> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>).slice(0, 500)) {
    const cleanKey = typeof k === "string" ? k.trim().slice(0, 220) : "";
    if (!cleanKey || FORBIDDEN_KEYS.has(cleanKey) || !Array.isArray(v)) continue;
    const ids = v
      .map((item) => String(item).trim())
      .filter((s) => s.length > 0 && s.length <= 50)
      .slice(0, 100);
    if (ids.length > 0) {
      out[cleanKey] = ids;
    }
  }
  return out;
}

/**
 * GET /api/inspection-planning
 * Fetch planning records or task groups for the authenticated tenant.
 */
export const GET = withTenant(async (request: NextRequest, { companyId }) => {
  const supabase = createClient();
  const { searchParams } = new URL(request.url);
  const idParam = searchParams.get("id");
  const recordType = searchParams.get("recordType") === "TASK_GROUP" ? "TASK_GROUP" : "PLAN";

  if (idParam !== null) {
    const id = parsePositiveInt(idParam);
    if (!id) {
      return NextResponse.json({ error: "Invalid planning ID" }, { status: 400 });
    }

    const { data, error } = await (supabase as any)
      .from("inspection_planning")
      .select("*")
      .eq("id", id)
      .or(`company_id.eq.${companyId},company_id.is.null`)
      .maybeSingle();

    if (error) {
      return handleSupabaseError(error, "Failed to fetch planning data");
    }
    if (!data) {
      return NextResponse.json({ error: "Planning record not found" }, { status: 404 });
    }

    return apiSuccess(data);
  }

  const paginationParams = getPaginationParams(request);
  const q = getSearchParam(request);

  let query: any = (supabase as any)
    .from("inspection_planning")
    .select("*", { count: "exact" })
    .or(`company_id.eq.${companyId},company_id.is.null`)
    .order("created_at", { ascending: false });

  if (recordType === "TASK_GROUP") {
    query = query.eq("metadata->>recordType", "TASK_GROUP");
  } else {
    query = query.or("metadata->>recordType.is.null,metadata->>recordType.eq.PLAN");
  }

  const searchFilter = buildSearchFilter(q, ["name"]);
  if (searchFilter) {
    query = query.or(searchFilter);
  }

  query = applyPagination(query, paginationParams);

  const { data, error, count } = await query;

  if (error) {
    return handleSupabaseError(error, "Failed to fetch planning data");
  }

  const pagination = createPaginationMeta(paginationParams, count || 0);
  return apiPaginated(data || [], pagination);
});

/**
 * POST /api/inspection-planning
 * Create or Update a planning record or task group.
 */
export const POST = withTenant(async (request: NextRequest, { user, companyId }) => {
  const supabase = createClient();
  const body = await request.json();

  const rawName = typeof body?.name === "string" ? body.name.trim() : "";
  if (!rawName || rawName.length > 200) {
    return NextResponse.json(
      { error: "Name is required and must be under 200 characters" },
      { status: 400 }
    );
  }

  const rawMeta = body?.metadata && typeof body.metadata === "object" ? body.metadata : {};
  const recordType = rawMeta.recordType === "TASK_GROUP" ? "TASK_GROUP" : "PLAN";
  const id = body?.id !== undefined && body?.id !== null ? parsePositiveInt(body.id) : null;

  if (body?.id !== undefined && body?.id !== null && !id) {
    return NextResponse.json({ error: "Invalid planning ID" }, { status: 400 });
  }

  const baseSanitizedMeta =
    recordType === "TASK_GROUP"
      ? {
          recordType: "TASK_GROUP" as const,
          description: typeof rawMeta.description === "string" ? rawMeta.description.trim().slice(0, 500) : "",
          inspectionMode: sanitizeMode(rawMeta.inspectionMode),
          scope: {
            topside: Boolean(rawMeta.scope?.topside),
            subsea: Boolean(rawMeta.scope?.subsea),
          },
          tasks: sanitizeTasks(rawMeta.tasks),
          lastSaved: new Date().toISOString(),
        }
      : {
          recordType: "PLAN" as const,
          // Never allow client POST to forge ACTIVE status or linkedJobpack
          status: rawMeta.status === "PENDING" ? ("PENDING" as const) : ("DRAFT" as const),
          description: typeof rawMeta.description === "string" ? rawMeta.description.trim().slice(0, 500) : "",
          tasktype: rawMeta.tasktype === "COMPONENT" ? ("COMPONENT" as const) : ("STRUCTURE" as const),
          inspectionMode: sanitizeMode(rawMeta.inspectionMode),
          scope: {
            topside: Boolean(rawMeta.scope?.topside),
            subsea: Boolean(rawMeta.scope?.subsea),
          },
          frequency: Math.min(36500, Math.max(1, Number(rawMeta.frequency) || 365)),
          inspectionDate:
            typeof rawMeta.inspectionDate === "string" ? rawMeta.inspectionDate.slice(0, 32) : "",
          selectedStructures: sanitizeStructures(rawMeta.selectedStructures),
          compTypes:
            rawMeta.tasktype === "COMPONENT"
              ? sanitizeCompTypes(rawMeta.compTypes)
              : {},
          tasks: sanitizeTasks(rawMeta.tasks),
          taskGroupIds: Array.isArray(rawMeta.taskGroupIds)
            ? rawMeta.taskGroupIds.slice(0, 100).map(parsePositiveInt).filter((n: number | null): n is number => n !== null)
            : [],
          taskGroupNames: Array.isArray(rawMeta.taskGroupNames)
            ? rawMeta.taskGroupNames.slice(0, 100).filter((s: unknown) => typeof s === "string").map((s: string) => s.slice(0, 200))
            : [],
          linkedJobpack: null,
          lastSaved: new Date().toISOString(),
        };

  if (id) {
    const { data: existing, error: fetchErr } = await (supabase as any)
      .from("inspection_planning")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) {
      return handleSupabaseError(fetchErr, "Failed to load planning record");
    }
    if (!existing || !isRecordOwnedByTenant(existing, companyId)) {
      return NextResponse.json({ error: "Planning record not found" }, { status: 404 });
    }

    if (recordType === "PLAN" && isPlanLocked(existing)) {
      return NextResponse.json(
        { error: "This plan is active in a Jobpack and cannot be edited." },
        { status: 403 }
      );
    }

    if (recordType === "PLAN" && (baseSanitizedMeta as any).status === "PENDING") {
      const prevDate = existing.metadata?.inspectionDate;
      const newDate = (baseSanitizedMeta as any).inspectionDate;
      if (newDate && newDate !== prevDate && !isFuturePlanDate(newDate)) {
        return NextResponse.json(
          { error: "Next inspection planned date must be a future date." },
          { status: 400 }
        );
      }
    }

    const finalMeta =
      recordType === "PLAN" && Array.isArray(existing.metadata?.history)
        ? { ...baseSanitizedMeta, history: existing.metadata.history }
        : baseSanitizedMeta;

    const { data, error } = await (supabase as any)
      .from("inspection_planning")
      .update({
        name: rawName,
        metadata: finalMeta,
        modified_by: user.id,
        updated_at: new Date().toISOString(),
        ...(!existing.company_id ? { company_id: companyId } : {}),
      })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return handleSupabaseError(error, "Failed to update planning record");
    }
    return apiSuccess(data);
  } else {
    if (recordType === "PLAN" && (baseSanitizedMeta as any).status === "PENDING") {
      const newDate = (baseSanitizedMeta as any).inspectionDate;
      if (!newDate || !isFuturePlanDate(newDate)) {
        return NextResponse.json(
          { error: "Next inspection planned date must be a future date." },
          { status: 400 }
        );
      }
    }

    const { data, error } = await (supabase as any)
      .from("inspection_planning")
      .insert({
        name: rawName,
        metadata: baseSanitizedMeta,
        created_by: user.id,
        modified_by: user.id,
        company_id: companyId,
      })
      .select()
      .single();

    if (error) {
      return handleSupabaseError(error, "Failed to create planning record");
    }
    return apiCreated(data);
  }
});

/**
 * PATCH /api/inspection-planning
 * Granular updates on PENDING/DRAFT plans, or Jobpack lifecycle transitions.
 */
export const PATCH = withTenant(async (request: NextRequest, { user, companyId }) => {
  const supabase = createClient();
  const body = await request.json();
  const id = parsePositiveInt(body?.id);
  const action = typeof body?.action === "string" ? body.action : "";

  if (!id || !action) {
    return NextResponse.json({ error: "Valid Plan ID and action are required" }, { status: 400 });
  }

  const { data: existing, error: fetchErr } = await (supabase as any)
    .from("inspection_planning")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr) {
    return handleSupabaseError(fetchErr, "Failed to load planning record");
  }
  if (!existing || !isRecordOwnedByTenant(existing, companyId)) {
    return NextResponse.json({ error: "Planning record not found" }, { status: 404 });
  }

  const meta = { ...(existing.metadata || {}) };

  if (action === "ASSIGN_JOBPACK") {
    if (meta.recordType === "TASK_GROUP") {
      return NextResponse.json({ error: "Cannot assign a Task Group to a Jobpack" }, { status: 400 });
    }
    const jobpackId = parsePositiveInt(body?.jobpackId);
    if (!jobpackId) {
      return NextResponse.json({ error: "Valid jobpackId is required" }, { status: 400 });
    }
    if (isPlanLocked(existing) && existing.metadata?.linkedJobpack?.id !== jobpackId) {
      return NextResponse.json(
        { error: "This plan is already active in another Jobpack." },
        { status: 409 }
      );
    }
    // Verify the jobpack belongs to the same tenant
    const { data: jp, error: jpErr } = await (supabase as any)
      .from("jobpack")
      .select("id, name, company_id")
      .eq("id", jobpackId)
      .maybeSingle();

    if (jpErr || !jp || (jp.company_id && jp.company_id !== companyId)) {
      return NextResponse.json({ error: "Jobpack not found" }, { status: 404 });
    }

    meta.status = "ACTIVE";
    meta.linkedJobpack = {
      id: jp.id,
      name: typeof body.jobpackName === "string" ? body.jobpackName.slice(0, 200) : jp.name || `Jobpack #${jp.id}`,
      assignedAt: new Date().toISOString(),
      ...(Array.isArray(body.structureKeys)
        ? { structureKeys: body.structureKeys.filter((k: unknown) => typeof k === "string").slice(0, 200) }
        : {}),
    };
  } else if (action === "COMPLETE_AND_RESCHEDULE") {
    if (meta.recordType === "TASK_GROUP") {
      return NextResponse.json({ error: "Cannot reschedule a Task Group" }, { status: 400 });
    }
    const freq = Math.min(36500, Math.max(1, Number(meta.frequency) || 365));
    const prevDate = meta.inspectionDate || new Date().toISOString();
    const nextDate = computeNextCycleDate(prevDate, freq);

    const history = Array.isArray(meta.history) ? [...meta.history] : [];
    history.unshift({
      jobpackId: meta.linkedJobpack?.id,
      jobpackName: meta.linkedJobpack?.name,
      completedAt: new Date().toISOString(),
      previousDate: prevDate,
      nextDate,
    });

    meta.history = history.slice(0, 25);
    meta.inspectionDate = nextDate;
    meta.status = "PENDING";
    meta.linkedJobpack = null;
  } else if (action === "RELEASE_JOBPACK") {
    meta.status = "PENDING";
    meta.linkedJobpack = null;
  } else {
    if (isPlanLocked(existing)) {
      return NextResponse.json(
        { error: "This plan is active in a Jobpack and cannot be modified." },
        { status: 403 }
      );
    }

    if (action === "UPDATE_SCHEDULE") {
      if (body.frequency !== undefined) {
        const freq = Number(body.frequency);
        if (!Number.isFinite(freq) || freq < 1 || freq > 36500) {
          return NextResponse.json(
            { error: "Frequency must be between 1 and 36500 days." },
            { status: 400 }
          );
        }
        meta.frequency = Math.round(freq);
      }
      if (body.inspectionDate !== undefined) {
        if (typeof body.inspectionDate !== "string" || (meta.status === "PENDING" && !isFuturePlanDate(body.inspectionDate))) {
          return NextResponse.json(
            { error: "Next inspection planned date must be a future date." },
            { status: 400 }
          );
        }
        meta.inspectionDate = body.inspectionDate.slice(0, 32);
      }
    } else if (action === "REMOVE_STRUCTURE") {
      const title = typeof body.title === "string" ? body.title : "";
      meta.selectedStructures = (meta.selectedStructures || []).filter(
        (s: any) => s.title !== title
      );
    } else if (action === "REMOVE_TASK") {
      const code = typeof body.code === "string" ? body.code : "";
      meta.tasks = (meta.tasks || []).filter((t: any) => t.code !== code);
    } else {
      return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
    }
  }

  meta.lastSaved = new Date().toISOString();

  const { data, error } = await (supabase as any)
    .from("inspection_planning")
    .update({
      metadata: meta,
      modified_by: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return handleSupabaseError(error, "Failed to update planning record");
  }

  return apiSuccess(data);
});

/**
 * DELETE /api/inspection-planning
 * Delete a planning record or task group (scoped to tenant and blocked if ACTIVE).
 */
export const DELETE = withTenant(async (request: NextRequest, { companyId }) => {
  const userClient = createClient();
  const { searchParams } = new URL(request.url);
  const id = parsePositiveInt(searchParams.get("id"));

  if (!id) {
    return NextResponse.json({ error: "Valid Plan ID is required for deletion" }, { status: 400 });
  }

  const { data: existing, error: fetchErr } = await (userClient as any)
    .from("inspection_planning")
    .select("id, company_id, metadata")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr) {
    return handleSupabaseError(fetchErr, "Failed to load planning record");
  }
  if (!existing || !isRecordOwnedByTenant(existing, companyId)) {
    return NextResponse.json({ error: "Planning record not found" }, { status: 404 });
  }

  if (existing.metadata?.recordType !== "TASK_GROUP" && isPlanLocked(existing)) {
    return NextResponse.json(
      { error: "Cannot delete a plan that is currently active in a Jobpack." },
      { status: 403 }
    );
  }

  const useAdmin = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const deleteClient = useAdmin ? createAdminClient() : userClient;

  let deleteQuery = (deleteClient as any)
    .from("inspection_planning")
    .delete()
    .eq("id", id);

  if (existing.company_id) {
    deleteQuery = deleteQuery.eq("company_id", companyId);
  } else {
    deleteQuery = deleteQuery.is("company_id", null);
  }

  const { error } = await deleteQuery;

  if (error) {
    return handleSupabaseError(error, "Failed to delete planning record");
  }

  return apiSuccess({ message: "Planning record deleted" });
});
