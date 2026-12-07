import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { rejectViewerWrite } from "@/utils/tenant-auth";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const supabase = createClient();
  const { data, error } = await supabase.from("str_elv").select("*").eq("plat_id", Number(id));

  if (error) {
    console.error("[Elevation GET Error]", error);
    if (error.code === "PGRST116") {
      return NextResponse.json({ error: error.message }, { status: 404 });
    } else if (error.code === "22P02") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    } else return NextResponse.json({ error: error.message || "Failed to fetch platform" }, { status: 500 });
  }

  return NextResponse.json({ data });
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await rejectViewerWrite(request);
  if (denied) return denied;
  const { id } = await params;
  const body = await request.json();
  const supabase = createClient();

  console.log(id, body);

  const { data, error } = await supabase.from("platform").update(body).eq("plat_id", Number(id)).single();

  if (error) {
    if (error.code === "PGRST116") {
      return NextResponse.json({ error: error.message }, { status: 404 });
    } else if (error.code === "22P02") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    } else return NextResponse.json({ error: "Failed to update platform" }, { status: 500 });
  }

  return NextResponse.json({ data });
}
