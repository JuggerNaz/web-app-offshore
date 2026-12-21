import { NextRequest } from "next/server";
import { createClient, createAdminClient, isServiceRoleConfigured } from "@/utils/supabase/server";
import { apiSuccess } from "@/utils/api-response";
import { handleSupabaseError } from "@/utils/api-error-handler";
import { withAuth } from "@/utils/with-auth";
import { syncPlatformInventory } from "@/utils/platform-inventory";
import type { Database } from "@/supabase/schema";

type StructureComponentUpdate =
  Database["public"]["Tables"]["structure_components"]["Update"];

/**
 * PATCH /api/structure-components/item/[id]
 * Soft delete or update flags for a single structure component by id.
 * Body: { is_deleted?: boolean }
 */
export const PATCH = withAuth(
  async (
    request: NextRequest,
    { params }: { params: Promise<{ id: string }>; user: any }
  ) => {
    const supabase = createClient();
    const useAdmin = isServiceRoleConfigured();
    const adminSupabase = useAdmin ? createAdminClient() : supabase;
    const { id } = await params;
    const body =
      (await request.json().catch(() => ({}))) as StructureComponentUpdate;

    const componentId = Number(id);
    if (Number.isNaN(componentId)) {
      return handleSupabaseError(
        { message: "Invalid component id", details: null, hint: null, code: "400" } as any,
        "Invalid component id"
      );
    }

    const updatePayload: any = { ...body };

    // Fetch existing component metadata to synchronize legacy del flags in metadata
    const { data: currentRec } = await supabase
      .from("structure_components")
      .select("structure_id, metadata, is_deleted")
      .eq("id", componentId)
      .maybeSingle();

    if (currentRec) {
      let md: Record<string, any> = {};
      if (typeof currentRec.metadata === "string") {
        try {
          md = JSON.parse(currentRec.metadata);
        } catch {
          md = {};
        }
      } else if (currentRec.metadata && typeof currentRec.metadata === "object" && !Array.isArray(currentRec.metadata)) {
        md = { ...(currentRec.metadata as Record<string, any>) };
      }

      if (body.is_deleted === false || (body as any).is_deleted === 0 || body.is_deleted === null) {
        delete md.del;
        delete md.is_deleted;
        delete md.deleted;
        if (md.status === "archived" || md.status === "deleted") {
          md.status = "active";
        }
        updatePayload.metadata = md;
        updatePayload.is_deleted = false;
      } else if (body.is_deleted === true || (body as any).is_deleted === 1) {
        md.del = 1;
        md.is_deleted = true;
        updatePayload.metadata = md;
        updatePayload.is_deleted = true;
      }
    }

    const { data, error } = await supabase
      .from("structure_components")
      .update(updatePayload)
      .eq("id", componentId)
      .select()
      .single();

    if (error) {
      return handleSupabaseError(error, "Failed to update structure component");
    }

    const syncClient = useAdmin ? adminSupabase : supabase;
    const targetStructureId = data?.structure_id ?? currentRec?.structure_id;
    if (targetStructureId) {
      await syncPlatformInventory(syncClient, targetStructureId);
    }
    if (currentRec?.structure_id && data?.structure_id && currentRec.structure_id !== data.structure_id) {
      await syncPlatformInventory(syncClient, currentRec.structure_id);
    }

    return apiSuccess(data);
  }
);

/**
 * DELETE /api/structure-components/item/[id]
 * Permanently delete a structure component by id.
 */
export const DELETE = withAuth(
  async (
    request: NextRequest,
    { params }: { params: Promise<{ id: string }>; user: any }
  ) => {
    const useAdmin = isServiceRoleConfigured();
    const supabase = useAdmin ? createAdminClient() : createClient();
    const { id } = await params;

    const componentId = Number(id);
    if (Number.isNaN(componentId)) {
      return handleSupabaseError(
        { message: "Invalid component id", details: null, hint: null, code: "400" } as any,
        "Invalid component id"
      );
    }

    const { data: existingComp } = await supabase
      .from("structure_components")
      .select("structure_id")
      .eq("id", componentId)
      .maybeSingle();

    const { error } = await supabase
      .from("structure_components")
      .delete()
      .eq("id", componentId);

    if (error) {
      return handleSupabaseError(error, "Failed to delete structure component");
    }

    if (existingComp?.structure_id) {
      await syncPlatformInventory(supabase, existingComp.structure_id);
    }

    return apiSuccess({ success: true });
  }
);
