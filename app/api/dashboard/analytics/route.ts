import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";
import { aggregateSeries, loadNormalizedAnalytics } from "@/utils/analytics-aggregator";
import type { GroupByDimension } from "@/components/dashboard/types";

export const dynamic = "force-dynamic";

export const GET = withTenant(async (request: NextRequest, { companyId }) => {
  try {
    const supabase = await createClient();
    const { searchParams } = new URL(request.url);
    const scopeType = (searchParams.get("scopeType") || "region").toLowerCase();
    const scopeValue = searchParams.get("scopeValue") || "ALL";
    const jobpackStructureId = searchParams.get("jobpackStructureId") || "ALL";
    const latestOnly = searchParams.get("latestOnly") !== "false";

    const ctx = await loadNormalizedAnalytics(
      supabase,
      companyId,
      scopeType,
      scopeValue,
      jobpackStructureId
    );

    const openAnomList = ctx.datasets.anomalies.filter((a) => !a.isClosed);
    const closedAnomList = ctx.datasets.anomalies.filter((a) => a.isClosed);
    const criticalAnomalies = openAnomList.filter((a) => a.isCritical).length;

    const sowCompletion =
      ctx.totalComponents > 0
        ? Math.min(100, Math.round((ctx.inspectedComponents / ctx.totalComponents) * 1000) / 10)
        : ctx.totalInspRecords > 0
          ? Math.round((ctx.completedRecords / ctx.totalInspRecords) * 1000) / 10
          : 0;

    const cpOutOfSpec = ctx.datasets.cp.filter(
      (c) => c.cp > (ctx.cpCriteria?.maxMv ?? -800) || c.cp < (ctx.cpCriteria?.minMv ?? -1150)
    ).length;
    const cpTotal = ctx.datasets.cp.length;
    const anomPenalty =
      ctx.totalInspRecords > 0
        ? (openAnomList.length / Math.max(ctx.totalInspRecords, 1)) * 45 +
          (criticalAnomalies / Math.max(ctx.totalInspRecords, 1)) * 35
        : openAnomList.length * 1.5;
    const cpPenalty = cpTotal > 0 ? (cpOutOfSpec / cpTotal) * 20 : 0;
    const integrityIndex = Math.max(
      0,
      Math.min(100, Math.round((100 - anomPenalty - cpPenalty) * 10) / 10)
    );

    // Default initial X-axis grouping adapts to selected scope:
    // Region -> by Oil Field; Oil Field -> by Structure; Jobpack (multi-struct) -> by Structure; Structure -> by Zone/Year
    const isMultiStructJobpack =
      scopeType === "jobpack" &&
      jobpackStructureId === "ALL" &&
      (ctx.jobpackStructures?.length || 0) > 1;
    const defaultConditionGroup: GroupByDimension =
      scopeType === "region"
        ? "field"
        : scopeType === "field" || isMultiStructJobpack
          ? "structure"
          : "zone";
    const defaultTrendGroup: GroupByDimension =
      scopeType === "region"
        ? "field"
        : scopeType === "field" || isMultiStructJobpack
          ? "structure"
          : "year";

    const effectiveLatestOnly = scopeType === "jobpack" ? false : latestOnly;
    const anomalyRes = aggregateSeries("anomaly", defaultTrendGroup, ctx.datasets, { latestOnly: false });
    const anomalyPriorityRes = aggregateSeries("anomalyPriority", defaultConditionGroup, ctx.datasets, { latestOnly: false });
    const cpRes = aggregateSeries("cp", defaultTrendGroup, ctx.datasets, {
      latestOnly: effectiveLatestOnly,
      cpMinMv: ctx.cpCriteria?.minMv,
      cpMaxMv: ctx.cpCriteria?.maxMv,
    });
    const anodeRes = aggregateSeries("anode", defaultConditionGroup, ctx.datasets, { latestOnly: effectiveLatestOnly });
    const mgiRes = aggregateSeries("mgi", defaultConditionGroup, ctx.datasets, { latestOnly: effectiveLatestOnly });
    const scourRes = aggregateSeries("scour", defaultTrendGroup, ctx.datasets, { latestOnly: effectiveLatestOnly });
    const fmdRes = aggregateSeries("fmd", defaultConditionGroup, ctx.datasets, { latestOnly: effectiveLatestOnly });
    const utwtRes = aggregateSeries("utwt", defaultConditionGroup, ctx.datasets, { latestOnly: effectiveLatestOnly });

    const selectedStructureType =
      (scopeType === "structure" || (scopeType === "jobpack" && (jobpackStructureId !== "ALL" || ctx.filteredStructures.length === 1))) &&
      ctx.filteredStructures.length === 1
        ? String(ctx.filteredStructures[0].str_type || "platform").toLowerCase()
        : null;

    return NextResponse.json({
      scopes: {
        fields: [...ctx.distinctFields].sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
        ),
        structures: ctx.allStructures
          .map((s) => ({
            id: s.id,
            title: s.title || `Structure ${s.id}`,
            pfield: s.pfield || "Unassigned",
            str_type: s.str_type || "platform",
          }))
          .sort((a, b) =>
            a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
          ),
        jobpacks: (ctx.allJobpacks || [])
          .map((j) => ({
            id: j.id,
            name: j.name || `Jobpack ${j.id}`,
            status: j.status || "OPEN",
          }))
          .sort((a, b) =>
            a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
          ),
        jobpackStructures: (ctx.jobpackStructures || [])
          .map((s) => ({
            id: s.id,
            title: s.title || `Structure ${s.id}`,
            pfield: s.pfield || "Unassigned",
            str_type: s.str_type || "platform",
          }))
          .sort((a, b) =>
            a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
          ),
      },
      mgiProfileName: ctx.defaultActiveMgiProfile?.name || null,
      cpCriteria: ctx.cpCriteria || { minMv: -1150, maxMv: -800, procedureName: null },
      selectedStructureType,
      kpis: {
        integrityIndex,
        inspectedComponents: ctx.inspectedComponents,
        totalComponents: ctx.totalComponents,
        openAnomalies: openAnomList.length,
        criticalAnomalies,
        closedAnomalies: closedAnomList.length,
        sowCompletion,
        activeCampaigns: ctx.activeCampaigns,
        structureCount: ctx.filteredStructures.length,
      },
      charts: {
        anomalyTrend: anomalyRes.data,
        anomalyPriority: anomalyPriorityRes.data,
        anodeTrend: anodeRes.data,
        cpTrend: cpRes.data,
        marineGrowthTrend: mgiRes.data,
        scourTrend: scourRes.data,
        fmdTrend: fmdRes.data,
        utwtTrend: utwtRes.data,
      },
      drillDown: {
        anomalies: anomalyRes.records,
        cpReadings: cpRes.records,
        anodeReadings: anodeRes.records,
        marineGrowth: mgiRes.records,
        scour: scourRes.records,
        fmdReadings: fmdRes.records,
        utwtReadings: utwtRes.records,
      },
    });
  } catch (error: any) {
    console.error("[Analytics API] Critical error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to load asset analytics" },
      { status: 500 }
    );
  }
});
