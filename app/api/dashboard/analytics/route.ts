import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";

export const dynamic = "force-dynamic";

function parseNumeric(val: any): number | null {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") return isNaN(val) ? null : val;
  const cleaned = String(val).replace(/[^0-9.\-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  const num = Number(cleaned);
  return isNaN(num) ? null : num;
}

function extractYear(dateVal: any): string | null {
  if (!dateVal) return null;
  const s = String(dateVal).trim();
  const match = s.match(/^(\d{4})/);
  if (match) return match[1];
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : String(d.getFullYear());
}

function extractDateParts(dateVal: any): { year: string; yearMonth: string; date: string } | null {
  if (!dateVal) return null;
  const s = String(dateVal).trim();
  const match = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return {
      year: match[1],
      yearMonth: `${match[1]}-${match[2]}`,
      date: `${match[1]}-${match[2]}-${match[3]}`,
    };
  }
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  const y = String(d.getFullYear());
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return { year: y, yearMonth: `${y}-${m}`, date: `${y}-${m}-${day}` };
}

function avgNumericList(vals: any[]): number | null {
  const nums = vals.map(parseNumeric).filter((n): n is number => n !== null);
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

function classifyElevationZone(elevVal: any): string {
  const num = parseNumeric(elevVal);
  if (num === null) return "Zone 1 (Splash)";
  const absElev = Math.abs(num);
  if (num > 0 || absElev <= 10) return "Zone 1 (0 to -10m)";
  if (absElev <= 30) return "Zone 2 (-10 to -30m)";
  if (absElev <= 60) return "Zone 3 (-30 to -60m)";
  return "Zone 4 (> -60m)";
}

export const GET = withTenant(async (request: NextRequest, { companyId }) => {
  try {
    const supabase = await createClient();
    const { searchParams } = new URL(request.url);
    const scopeType = (searchParams.get("scopeType") || "region").toLowerCase();
    const scopeValue = searchParams.get("scopeValue") || "ALL";

    // 1. Resolve tenant structure IDs
    let strIds: number[] = [];
    if (companyId) {
      const [{ data: structRes }, { data: platRes }, { data: pipeRes }] = await Promise.all([
        (supabase as any).from("structure").select("str_id").eq("company_id", companyId),
        (supabase as any).from("platform").select("plat_id").eq("company_id", companyId),
        (supabase as any).from("u_pipeline").select("pipe_id").eq("company_id", companyId),
      ]);
      strIds = Array.from(
        new Set([
          ...(structRes?.map((s: any) => Number(s.str_id)) || []),
          ...(platRes?.map((p: any) => Number(p.plat_id)) || []),
          ...(pipeRes?.map((pl: any) => Number(pl.pipe_id)) || []),
        ])
      ).filter((n) => !isNaN(n) && n > 0);
    }

    // 2. Fetch structures catalogue
    let structQuery = (supabase as any)
      .from("v_smart_query_structures")
      .select("id, str_type, title, pfield, ptype, depth, an_qty");
    if (strIds.length > 0) {
      structQuery = structQuery.in("id", strIds);
    }
    const { data: structuresData, error: structErr } = await structQuery;
    if (structErr) {
      console.error("[Analytics API] Structures error:", structErr);
    }

    const allStructures: any[] = structuresData || [];
    const structureMap = new Map<number, any>();
    allStructures.forEach((s) => structureMap.set(Number(s.id), s));

    const distinctFields = Array.from(
      new Set(allStructures.map((s) => (s.pfield ? String(s.pfield).trim() : "")).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));

    // 3. Determine filtered structure IDs based on scopeType
    let filteredStructures = allStructures;
    if (scopeType === "field" && scopeValue && scopeValue !== "ALL") {
      filteredStructures = allStructures.filter(
        (s) => String(s.pfield || "").trim().toLowerCase() === scopeValue.trim().toLowerCase()
      );
    } else if (scopeType === "structure" && scopeValue && scopeValue !== "ALL") {
      filteredStructures = allStructures.filter((s) => String(s.id) === String(scopeValue));
    }

    const targetIds = filteredStructures.map((s) => Number(s.id)).filter((n) => !isNaN(n));

    if (targetIds.length === 0) {
      return NextResponse.json({
        scopes: {
          fields: distinctFields,
          structures: allStructures.map((s) => ({
            id: s.id,
            title: s.title || `Structure ${s.id}`,
            pfield: s.pfield || "Unassigned",
            str_type: s.str_type || "platform",
          })),
        },
        kpis: {
          integrityIndex: 100,
          inspectedComponents: 0,
          totalComponents: 0,
          openAnomalies: 0,
          criticalAnomalies: 0,
          closedAnomalies: 0,
          sowCompletion: 0,
          activeCampaigns: 0,
          structureCount: 0,
        },
        charts: {
          anomalyTrend: [],
          anodeTrend: [],
          cpTrend: [],
          marineGrowthTrend: [],
          scourTrend: [],
        },
        drillDown: {
          anomalies: [],
          cpReadings: [],
          anodeReadings: [],
          marineGrowth: [],
          scour: [],
        },
      });
    }

    // 4. Query base tables directly for reliable, schema-safe live data
    const [compCountRes, inspRes, anomRes, jobpackCountRes] = await Promise.all([
      (supabase as any)
        .from("structure_components")
        .select("id", { count: "exact", head: true })
        .in("structure_id", targetIds),
      (supabase as any)
        .from("insp_records")
        .select(
          `
          insp_id, structure_id, component_id, component_type, has_anomaly, status,
          inspection_date, cr_date, inspection_type_code, elevation, inspection_data, jobpack_id,
          structure_components:component_id!left(q_id, code)
        `
        )
        .in("structure_id", targetIds)
        .order("inspection_date", { ascending: false })
        .limit(5000),
      (supabase as any)
        .from("insp_anomalies")
        .select(
          `
          anomaly_id, anomaly_ref_no, status, is_rectified, priority_code,
          defect_description, record_category, cr_date,
          inspection:insp_records!inner(
            structure_id, component_id, inspection_date,
            structure_components:component_id!left(q_id)
          )
        `
        )
        .in("inspection.structure_id", targetIds)
        .limit(3000),
      (supabase as any)
        .from("jobpack")
        .select("id", { count: "exact", head: true })
        .eq("company_id", companyId),
    ]);

    if (inspRes.error) console.error("[Analytics API] insp_records error:", inspRes.error);
    if (anomRes.error) console.error("[Analytics API] insp_anomalies error:", anomRes.error);

    const totalComponents = compCountRes.count ?? 0;
    const inspRecords: any[] = inspRes.data || [];
    const rawAnomalies: any[] = (anomRes.data || []).filter((a: any) => {
      const cat = String(a.record_category || "").toUpperCase();
      return !cat || cat === "ANOMALY";
    });
    const activeCampaigns = jobpackCountRes.count ?? 0;

    // 5. Compute KPIs
    const distinctInspectedComps = new Set(
      inspRecords
        .map((r) => r.component_id || r.structure_components?.q_id || r.inspection_data?.component_qid)
        .filter((v) => v != null && v !== "" && v !== "-")
    );
    const inspectedComponents = distinctInspectedComps.size;
    const completedRecords = inspRecords.filter(
      (r) => String(r.status || "").toUpperCase() === "COMPLETED"
    ).length;

    const openAnomList = rawAnomalies.filter(
      (a) => !a.is_rectified && String(a.status || "OPEN").toUpperCase() !== "CLOSED"
    );
    const closedAnomList = rawAnomalies.filter(
      (a) => a.is_rectified || String(a.status || "").toUpperCase() === "CLOSED"
    );
    const criticalAnomalies = openAnomList.filter((a) => {
      const p = String(a.priority_code || "").toUpperCase();
      return p === "P1" || p === "1" || p.includes("CRIT") || p.includes("HIGH");
    }).length;

    const sowCompletion =
      totalComponents > 0
        ? Math.min(100, Math.round((inspectedComponents / totalComponents) * 1000) / 10)
        : inspRecords.length > 0
          ? Math.round((completedRecords / inspRecords.length) * 1000) / 10
          : 0;

    // Asset Integrity Index: penalized by open anomalies and out-of-threshold CP readings
    let cpOutOfSpec = 0;
    let cpTotal = 0;
    inspRecords.forEach((r) => {
      const d = r.inspection_data || {};
      const cp = parseNumeric(
        d.cp_rdg ?? d.cp_reading_mv ?? d.cp_reading ?? d.cp ?? d.anode_cp ?? d.cp_rdg_additional
      );
      if (cp !== null) {
        cpTotal++;
        const normCp = cp > 0 ? -cp : cp;
        if (normCp > -800) cpOutOfSpec++;
      }
    });
    const baseHealth = 100;
    const anomPenalty =
      inspRecords.length > 0
        ? (openAnomList.length / Math.max(inspRecords.length, 1)) * 45 +
          (criticalAnomalies / Math.max(inspRecords.length, 1)) * 35
        : openAnomList.length * 1.5;
    const cpPenalty = cpTotal > 0 ? (cpOutOfSpec / cpTotal) * 20 : 0;
    const integrityIndex = Math.max(
      0,
      Math.min(100, Math.round((baseHealth - anomPenalty - cpPenalty) * 10) / 10)
    );

    // 6. Anomaly Trend by Year
    const anomalyByYear: Record<string, { year: string; closed: number; open: number; total: number }> = {};
    rawAnomalies.forEach((a) => {
      const yr = extractYear(a.inspection?.inspection_date || a.cr_date) || "Unknown";
      if (yr === "Unknown") return;
      if (!anomalyByYear[yr]) anomalyByYear[yr] = { year: yr, closed: 0, open: 0, total: 0 };
      anomalyByYear[yr].total++;
      if (a.is_rectified || String(a.status || "").toUpperCase() === "CLOSED") {
        anomalyByYear[yr].closed++;
      } else {
        anomalyByYear[yr].open++;
      }
    });
    const anomalyTrend = Object.values(anomalyByYear).sort((a, b) => a.year.localeCompare(b.year));

    // 7. Anode Depletion by Elevation Zone
    const anodeByZone: Record<
      string,
      { zone: string; totalDep: number; count: number; missingCount: number }
    > = {};
    const anodeDrillDown: any[] = [];
    inspRecords.forEach((r) => {
      const d = r.inspection_data || {};
      const st = structureMap.get(Number(r.structure_id));
      const qid = r.structure_components?.q_id || d.component_qid || d.q_id || "-";
      const dep = parseNumeric(
        d.anode_depletion_percent ?? d.anode_depletion ?? d.depletion ?? d.depletion_percent
      );
      if (dep === null) return;

      const zone = classifyElevationZone(r.elevation ?? d.elevation ?? d.water_depth);
      if (!anodeByZone[zone]) {
        anodeByZone[zone] = { zone, totalDep: 0, count: 0, missingCount: 0 };
      }
      anodeByZone[zone].totalDep += dep;
      anodeByZone[zone].count++;
      if (dep >= 100) anodeByZone[zone].missingCount++;
      anodeDrillDown.push({
        structure: st?.title || `Structure ${r.structure_id}`,
        field: st?.pfield || "-",
        componentQid: qid,
        metric: `Depletion: ${dep}% (${zone})`,
        priority: dep >= 75 ? "P1" : dep >= 50 ? "P2" : "P3",
        status: r.status || "COMPLETED",
        date: r.inspection_date || "-",
      });
    });
    const anodeTrend = Object.values(anodeByZone)
      .map((z) => ({
        zone: z.zone,
        avgDepletion: z.count > 0 ? Math.round((z.totalDep / z.count) * 10) / 10 : 0,
        missingCount: z.missingCount,
        sampleCount: z.count,
      }))
      .sort((a, b) => a.zone.localeCompare(b.zone));

    // 8. CP Potential Trending (auto-granularity: Year -> Year-Month -> Date if single period)
    const cpRawPoints: Array<{ year: string; yearMonth: string; date: string; cp: number }> = [];
    const cpDrillDown: any[] = [];
    inspRecords.forEach((r) => {
      const d = r.inspection_data || {};
      const st = structureMap.get(Number(r.structure_id));
      const qid = r.structure_components?.q_id || d.component_qid || d.q_id || "-";
      const rawCp = parseNumeric(
        d.cp_rdg ?? d.cp_reading_mv ?? d.cp_reading ?? d.cp ?? d.anode_cp ?? d.cp_rdg_additional
      );
      if (rawCp === null) return;
      const cp = rawCp > 0 ? -rawCp : rawCp;
      const dp = extractDateParts(r.inspection_date || r.cr_date);
      if (!dp) return;
      cpRawPoints.push({ ...dp, cp });

      if (cpDrillDown.length < 100) {
        cpDrillDown.push({
          structure: st?.title || `Structure ${r.structure_id}`,
          field: st?.pfield || "-",
          componentQid: qid,
          metric: `CP: ${cp} mV`,
          priority: cp > -800 ? "P1" : "Normal",
          status: cp > -800 ? "Under-Protected" : "Protected",
          date: r.inspection_date || "-",
        });
      }
    });
    const cpDistinctYears = new Set(cpRawPoints.map((p) => p.year)).size;
    const cpDistinctMonths = new Set(cpRawPoints.map((p) => p.yearMonth)).size;
    const cpKeyField = cpDistinctYears > 1 ? "year" : cpDistinctMonths > 1 ? "yearMonth" : "date";
    const cpGrouped: Record<string, { year: string; sum: number; count: number; outOfSpec: number }> = {};
    cpRawPoints.forEach((p) => {
      const k = p[cpKeyField];
      if (!cpGrouped[k]) cpGrouped[k] = { year: k, sum: 0, count: 0, outOfSpec: 0 };
      cpGrouped[k].sum += p.cp;
      cpGrouped[k].count++;
      if (p.cp > -800) cpGrouped[k].outOfSpec++;
    });
    const cpTrend = Object.values(cpGrouped)
      .map((y) => ({
        year: y.year,
        avgCp: Math.round(y.sum / y.count),
        threshold: -800,
        outOfSpec: y.outOfSpec,
        sampleCount: y.count,
      }))
      .sort((a, b) => a.year.localeCompare(b.year));

    // 9. Marine Growth Thickness by Elevation Zone
    const mgByZone: Record<
      string,
      { zone: string; softSum: number; softCount: number; hardSum: number; hardCount: number; maxVal: number }
    > = {};
    const mgDrillDown: any[] = [];
    inspRecords.forEach((r) => {
      const d = r.inspection_data || {};
      const st = structureMap.get(Number(r.structure_id));
      const qid = r.structure_components?.q_id || d.component_qid || d.q_id || "-";
      const soft =
        parseNumeric(d.marine_growth_soft ?? d.mg_soft ?? d.soft_marine_growth) ??
        avgNumericList([
          d.mgi_soft_thickness_at_12,
          d.mgi_soft_thickness_at_3,
          d.mgi_soft_thickness_at_6,
          d.mgi_soft_thickness_at_9,
        ]);
      const hard =
        parseNumeric(
          d.marine_growth_hard ?? d.mg_hard ?? d.hard_marine_growth ?? d.marine_growth_thickness ?? d.mg_thickness
        ) ??
        avgNumericList([
          d.mgi_hard_thickness_at_12,
          d.mgi_hard_thickness_at_3,
          d.mgi_hard_thickness_at_6,
          d.mgi_hard_thickness_at_9,
        ]);
      if (soft === null && hard === null) return;
      const zone = classifyElevationZone(r.elevation ?? d.elevation ?? d.water_depth);
      if (!mgByZone[zone]) {
        mgByZone[zone] = { zone, softSum: 0, softCount: 0, hardSum: 0, hardCount: 0, maxVal: 0 };
      }
      if (soft !== null) {
        mgByZone[zone].softSum += soft;
        mgByZone[zone].softCount++;
        mgByZone[zone].maxVal = Math.max(mgByZone[zone].maxVal, soft);
      }
      if (hard !== null) {
        mgByZone[zone].hardSum += hard;
        mgByZone[zone].hardCount++;
        mgByZone[zone].maxVal = Math.max(mgByZone[zone].maxVal, hard);
      }
      const totalMg = (soft || 0) + (hard || 0);
      if (mgDrillDown.length < 100) {
        mgDrillDown.push({
          structure: st?.title || `Structure ${r.structure_id}`,
          field: st?.pfield || "-",
          componentQid: qid,
          metric: `Soft: ${soft ?? "-"}mm / Hard: ${hard ?? "-"}mm`,
          priority: totalMg > 100 ? "P2" : "Normal",
          status: totalMg > 100 ? "Exceeds 100mm" : "Within Limit",
          date: r.inspection_date || "-",
        });
      }
    });
    const marineGrowthTrend = Object.values(mgByZone)
      .map((z) => ({
        zone: z.zone,
        avgSoft: z.softCount > 0 ? Math.round((z.softSum / z.softCount) * 10) / 10 : 0,
        avgHard: z.hardCount > 0 ? Math.round((z.hardSum / z.hardCount) * 10) / 10 : 0,
        maxThickness: Math.round(z.maxVal * 10) / 10,
        designLimit: 100,
      }))
      .sort((a, b) => a.zone.localeCompare(b.zone));

    // 10. Scour Depth Trend (auto-granularity: Year -> Year-Month -> Date if single period)
    const scourRawPoints: Array<{ year: string; yearMonth: string; date: string; depth: number }> = [];
    const scourDrillDown: any[] = [];
    inspRecords.forEach((r) => {
      const d = r.inspection_data || {};
      const st = structureMap.get(Number(r.structure_id));
      const qid = r.structure_components?.q_id || d.component_qid || d.q_id || "-";
      const depth = parseNumeric(d.scour_depth ?? d.scour);
      if (depth === null) return;
      const dp = extractDateParts(r.inspection_date || r.cr_date);
      if (!dp) return;
      scourRawPoints.push({ ...dp, depth });
      if (scourDrillDown.length < 100) {
        scourDrillDown.push({
          structure: st?.title || `Structure ${r.structure_id}`,
          field: st?.pfield || "-",
          componentQid: qid,
          metric: `Scour: ${depth} (${d.scour_location || "Mudline"})`,
          priority: depth > 1.5 ? "P2" : "Normal",
          status: r.status || "COMPLETED",
          date: r.inspection_date || "-",
        });
      }
    });
    const scourDistinctYears = new Set(scourRawPoints.map((p) => p.year)).size;
    const scourDistinctMonths = new Set(scourRawPoints.map((p) => p.yearMonth)).size;
    const scourKeyField = scourDistinctYears > 1 ? "year" : scourDistinctMonths > 1 ? "yearMonth" : "date";
    const scourGrouped: Record<string, { year: string; sum: number; count: number; maxDepth: number }> = {};
    scourRawPoints.forEach((p) => {
      const k = p[scourKeyField];
      if (!scourGrouped[k]) scourGrouped[k] = { year: k, sum: 0, count: 0, maxDepth: 0 };
      scourGrouped[k].sum += p.depth;
      scourGrouped[k].count++;
      scourGrouped[k].maxDepth = Math.max(scourGrouped[k].maxDepth, p.depth);
    });
    const scourTrend = Object.values(scourGrouped)
      .map((y) => ({
        year: y.year,
        avgScour: Math.round((y.sum / y.count) * 100) / 100,
        maxScour: Math.round(y.maxDepth * 100) / 100,
        sampleCount: y.count,
      }))
      .sort((a, b) => a.year.localeCompare(b.year));

    const anomalyDrillDown = rawAnomalies.slice(0, 100).map((a) => {
      const st = structureMap.get(Number(a.inspection?.structure_id));
      return {
        structure: st?.title || `Structure ${a.inspection?.structure_id || "-"}`,
        field: st?.pfield || "-",
        componentQid: a.inspection?.structure_components?.q_id || "-",
        metric: `${a.anomaly_ref_no || "ANOM"}: ${a.defect_description || "Defect recorded"}`,
        priority: a.priority_code || "P3",
        status: a.is_rectified ? "CLOSED" : a.status || "OPEN",
        date: a.inspection?.inspection_date || a.cr_date || "-",
      };
    });

    return NextResponse.json({
      scopes: {
        fields: distinctFields,
        structures: allStructures.map((s) => ({
          id: s.id,
          title: s.title || `Structure ${s.id}`,
          pfield: s.pfield || "Unassigned",
          str_type: s.str_type || "platform",
        })),
      },
      kpis: {
        integrityIndex,
        inspectedComponents,
        totalComponents,
        openAnomalies: openAnomList.length,
        criticalAnomalies,
        closedAnomalies: closedAnomList.length,
        sowCompletion,
        activeCampaigns,
        structureCount: filteredStructures.length,
      },
      charts: {
        anomalyTrend,
        anodeTrend,
        cpTrend,
        marineGrowthTrend,
        scourTrend,
      },
      drillDown: {
        anomalies: anomalyDrillDown,
        cpReadings: cpDrillDown,
        anodeReadings: anodeDrillDown.slice(0, 100),
        marineGrowth: mgDrillDown,
        scour: scourDrillDown,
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
