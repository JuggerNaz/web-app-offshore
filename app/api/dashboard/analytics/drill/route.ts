import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";
import { aggregateSeries, loadNormalizedAnalytics } from "@/utils/analytics-aggregator";
import type { ChartType, GroupByDimension } from "@/components/dashboard/types";

export const dynamic = "force-dynamic";

export const GET = withTenant(async (request: NextRequest, { companyId }) => {
  try {
    const supabase = await createClient();
    const { searchParams } = new URL(request.url);
    const scopeType = (searchParams.get("scopeType") || "region").toLowerCase();
    const scopeValue = searchParams.get("scopeValue") || "ALL";
    const jobpackStructureId = searchParams.get("jobpackStructureId") || "ALL";
    const chartType = (searchParams.get("chartType") || "mgi") as ChartType;
    const groupBy = (searchParams.get("groupBy") || "field") as GroupByDimension;
    const latestOnly = searchParams.get("latestOnly") !== "false";

    const fieldFilter = searchParams.get("fieldFilter") || undefined;
    const structureFilter = searchParams.get("structureFilter") || undefined;
    const zoneFilter = searchParams.get("zoneFilter") || undefined;
    const componentFilter = searchParams.get("componentFilter") || undefined;
    const yearFilter = searchParams.get("yearFilter") || undefined;

    const ctx = await loadNormalizedAnalytics(
      supabase,
      companyId,
      scopeType,
      scopeValue,
      jobpackStructureId
    );
    const effectiveLatestOnly =
      chartType === "anomaly" || chartType === "anomalyPriority" || scopeType === "jobpack"
        ? false
        : latestOnly;
    const result = aggregateSeries(chartType, groupBy, ctx.datasets, {
      latestOnly: effectiveLatestOnly,
      fieldFilter,
      structureFilter,
      zoneFilter,
      componentFilter,
      yearFilter,
      cpMinMv: ctx.cpCriteria?.minMv,
      cpMaxMv: ctx.cpCriteria?.maxMv,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("[Analytics Drill API] Error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to drill down analytics" },
      { status: 500 }
    );
  }
});
