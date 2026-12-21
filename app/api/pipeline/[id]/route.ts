import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { recordAssetChange } from "@/utils/asset-audit";
import { rejectViewerWrite } from "@/utils/tenant-auth";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const supabase = createClient();
  const { data, error } = await supabase.from("u_pipeline").select("*").eq("pipe_id", Number(id)).single();

  if (error) {
    if (error.code === "PGRST116") {
      return NextResponse.json({ error: error.message }, { status: 404 });
    } else if (error.code === "22P02") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    } else return NextResponse.json({ error: "Failed to fetch pipeline" }, { status: 500 });
  }

  return NextResponse.json({ data });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await rejectViewerWrite(request);
  if (denied) return denied;
  const { id } = await params;
  const rawBody = await request.json();
  const body: any = { ...rawBody };
  if (body.pipe_type === undefined) delete body.pipe_type;
  if (body.pipe_status === undefined) delete body.pipe_status;
  if (body.coord_system === undefined) delete body.coord_system;
  if (body.datum === undefined) delete body.datum;
  if (body.utm_zone === undefined) delete body.utm_zone;
  const supabase = createClient();

  const { data: beforeRow } = await supabase
    .from("u_pipeline")
    .select("*")
    .eq("pipe_id", Number(id))
    .maybeSingle();

  const { data: { user } } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  const { data, error } = await supabase.from("u_pipeline").update(body).eq("pipe_id", Number(id)).select().maybeSingle();

  if (error) {
    if (error.code === "PGRST116") {
      return NextResponse.json({ error: error.message }, { status: 404 });
    } else if (error.code === "22P02") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    } else return NextResponse.json({ error: error.message || "Failed to update pipeline" }, { status: 500 });
  }

  await recordAssetChange(supabase, {
    assetType: "pipeline",
    assetId: Number(id),
    action: "UPDATE",
    before: beforeRow,
    after: data || body,
    user,
    companyId: (data as any)?.company_id || (beforeRow as any)?.company_id || null,
  });

  return NextResponse.json({ data });
}
