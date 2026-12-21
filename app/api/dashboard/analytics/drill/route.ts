import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";
import { aggregateSeries, loadNormalizedAnalytics } from "@/utils/analytics-aggregator";
import type { ChartType, GroupByDimension } from "@/components/dashboard/types";

export const dynamic = "force-dynamic";

const VALID_CHART_TYPES = new Set<ChartType>([
  "anomaly",
  "anomalyPriority",
  "cp",
  "anode",
  "mgi",
  "scour",
  "fmd",
  "utwt",
]);
const VALID_GROUP_BY = new Set<GroupByDimension>([
  "field",
  "structure",
  "zone",
  "component",
  "year",
]);

export const GET = withTenant(async (request: NextRequest, { companyId }) => {
  try {
    const supabase = await createClient();
    const { searchParams } = new URL(request.url);
    const scopeType = (searchParams.get("scopeType") || "region").toLowerCase();
    const scopeValue = searchParams.get("scopeValue") || "ALL";
    const jobpackStructureId = searchParams.get("jobpackStructureId") || "ALL";
    const chartType = (searchParams.get("chartType") || "mgi") as ChartType;
    const groupBy = (searchParams.get("groupBy") || "field") as GroupByDimension;

    if (!VALID_CHART_TYPES.has(chartType) || !VALID_GROUP_BY.has(groupBy)) {
      return NextResponse.json({ error: "Invalid chartType or groupBy parameter" }, { status: 400 });
    }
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
      { error: "Failed to drill down analytics" },
      { status: 500 }
    );
  }
});
