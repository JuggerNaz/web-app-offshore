import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import { syncWebapp3D } from "@/utils/platform-3d-math";
import { recordAssetChange } from "@/utils/asset-audit";
import { rejectViewerWrite } from "@/utils/tenant-auth";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const supabase = createClient();
  const { data, error } = await supabase.from("platform").select("*").eq("plat_id", Number(id)).single();

  if (error) {
    if (error.code === "PGRST116") {
      return NextResponse.json({ error: error.message }, { status: 404 });
    } else if (error.code === "22P02") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    } else return NextResponse.json({ error: "Failed to fetch platform" }, { status: 500 });
  }

  return NextResponse.json({ data });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await rejectViewerWrite(request);
  if (denied) return denied;
  const { id } = await params;
  const rawBody = await request.json();
  const supabase = createClient();
  const useAdmin = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const adminSupabase = useAdmin ? createAdminClient() : supabase;

  // Handle aliases and clean up non-column fields
  const body: any = { ...rawBody };
  if (body.cslota !== undefined) {
    if (body.cslot === undefined) {
      body.cslot = body.cslota;
    }
    delete body.cslota;
  }
  if (body.slots !== undefined && body.cslot === undefined) {
    body.cslot = body.slots;
    delete body.slots;
  }
  delete body.id;
  delete body.metadata;
  delete body.oilfield;
  delete body.oil_field;
  if (body.plat_status === undefined) {
    delete body.plat_status;
  }

  const { data: beforeRow } = await supabase
    .from("platform")
    .select("*")
    .eq("plat_id", Number(id))
    .maybeSingle();

  const { data: { user } } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  const { data, error } = await supabase.from("platform").update(body).eq("plat_id", Number(id)).select().maybeSingle();

  if (error) {
    console.error("[Platform PUT Error]", error);
    if (error.code === "PGRST116") {
      return NextResponse.json({ error: error.message }, { status: 404 });
    } else if (error.code === "22P02") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    } else return NextResponse.json({ error: error.message || "Failed to update platform" }, { status: 500 });
  }

  await recordAssetChange(supabase, {
    assetType: "platform",
    assetId: Number(id),
    action: "UPDATE",
    before: beforeRow,
    after: data || body,
    user,
    companyId: (data as any)?.company_id || (beforeRow as any)?.company_id || null,
  });

  // Trigger 3D recalculation in background without blocking response
  (async () => {
    try {
      await syncWebapp3D(adminSupabase, Number(id)).catch((err) => {
        console.error("[3D Background Sync Error on platform PUT]", err);
      });
    } catch (err) {
      console.warn("[3D Background Sync Error on platform PUT]", err);
    }
  })().catch(() => {});

  return NextResponse.json({ data });
}
