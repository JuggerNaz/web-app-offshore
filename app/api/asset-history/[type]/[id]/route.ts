export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ type: string; id: string }> }
) {
  const { type, id } = await params;
  const assetType = type?.toLowerCase();
  const assetId = Number(id);

  if (!["platform", "pipeline"].includes(assetType) || Number.isNaN(assetId)) {
    return NextResponse.json({ error: "Invalid asset type or id" }, { status: 400 });
  }

  const supabase = createClient();
  const { data, error } = await (supabase as any)
    .from("asset_change_history")
    .select("*")
    .eq("asset_type", assetType)
    .eq("asset_id", assetId)
    .order("changed_at", { ascending: false })
    .limit(200);

  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") {
      return NextResponse.json({ data: [], tableMissing: true });
    }
    return NextResponse.json({ error: error.message || "Failed to fetch change history" }, { status: 500 });
  }

  return NextResponse.json({ data: data || [] });
}
