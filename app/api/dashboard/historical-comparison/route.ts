import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";
import {
  computeMgiEffectiveThickness,
  extractDateParts,
  fetchAllPaginated,
  parseNumeric,
} from "@/utils/analytics-aggregator";
import { calculateInterpolatedMgiThreshold, type MGIProfile } from "@/utils/mgi-profile-helper";
import type {
  CampaignComparisonItem,
  CampaignOption,
  DeteriorationIndicatorItem,
  HistoricalComparisonResponse,
  HistoricalStructureOption,
} from "@/components/dashboard/historical-types";

export const dynamic = "force-dynamic";

// ─── Security / input-validation constants ─────────────────────────────────────
// Tenant data must never be cached by shared proxies/CDNs or the browser back-forward cache.
const NO_STORE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;
// companyId is interpolated into a PostgREST `.or()` filter string, so it must be a strict
// UUID / numeric id to prevent filter-injection (e.g. "x,company_id.neq.null").
const SAFE_COMPANY_ID_RE = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{1,18})$/i;
const STRUCTURE_ID_RE = /^\d{1,12}$/;
const CAMPAIGN_KEY_RE = /^(?:jp:\d{1,12}|yr:(?:\d{4}|Unknown))$/;
const MAX_KEYS_PARAM_LENGTH = 1000;
const MAX_SELECTED_CAMPAIGNS = 20;
const MAX_TEXT_FIELD_LENGTH = 120;

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function safeText(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val !== "string" && typeof val !== "number") return null;
  const s = String(val).trim();
  return s ? s.slice(0, MAX_TEXT_FIELD_LENGTH) : null;
}

function extractCpValues(d: any): number[] {
  if (!d || typeof d !== "object") return [];
  const results: number[] = [];
  const pushVal = (raw: any) => {
    const n = parseNumeric(raw);
    if (n === null || n === 0) return;
    results.push(n > 0 ? -n : n);
  };
  [
    "cp_rdg",
    "cp_reading_mv",
    "cp_reading",
    "cp",
    "anode_cp",
    "cp_fg_rdg",
    "member_cp_2",
    "cp_at_12clk",
    "cp_at_3clk",
    "cp_at_6clk",
    "cp_at_9clk",
  ].forEach((key) => {
    if (d[key] !== undefined && d[key] !== null && d[key] !== "") pushVal(d[key]);
  });

  const parseRepeater = (val: any) => {
    if (!val) return [];
    if (Array.isArray(val)) return val;
    if (typeof val === "string" && val.trim().startsWith("[")) {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  const addArr = parseRepeater(d.cp_rdg_additional);
  if (addArr.length > 0) {
    addArr.forEach((item: any) => {
      if (item && typeof item === "object") {
        pushVal(item.reading ?? item.cp_rdg ?? item.value ?? item.cp);
      } else {
        pushVal(item);
      }
    });
  } else if (
    d.cp_rdg_additional !== undefined &&
    d.cp_rdg_additional !== null &&
    !Array.isArray(d.cp_rdg_additional)
  ) {
    pushVal(d.cp_rdg_additional);
  }
  return results;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function getPriorityBucket(priority: any): "p1" | "p2" | "p3" {
  const p = String(priority || "").toUpperCase();
  if (p === "P1" || p === "1" || p.includes("CRIT") || p.includes("HIGH")) return "p1";
  if (p === "P2" || p === "2" || p.includes("MAJ") || p.includes("MED")) return "p2";
  return "p3";
}

function buildDeteriorationScorecard(
  campaigns: CampaignComparisonItem[],
  isPlatform: boolean,
  criteria: HistoricalComparisonResponse["criteria"]
): DeteriorationIndicatorItem[] {
  if (campaigns.length < 2) return [];
  const first = campaigns[0];
  const last = campaigns[campaigns.length - 1];
  const items: DeteriorationIndicatorItem[] = [];

  // 1. CP Potential
  if (first.metrics.cp.worst !== null && last.metrics.cp.worst !== null) {
    const diff = round1(last.metrics.cp.worst - first.metrics.cp.worst);
    const breached = last.metrics.cp.worst > criteria.cpMaxMv;
    const nearLimit = last.metrics.cp.worst > criteria.cpMaxMv - 30;
    items.push({
      id: "cp",
      task: "CP Potential (Cathodic Protection)",
      criteria: `${criteria.cpMinMv} to ${criteria.cpMaxMv} mV`,
      baselineLabel: `${first.metrics.cp.worst} mV worst`,
      latestLabel: `${last.metrics.cp.worst} mV worst`,
      deltaLabel: `${diff >= 0 ? "+" : ""}${diff} mV`,
      status: breached ? "Deteriorating" : nearLimit ? "Watch" : diff < -10 ? "Improving" : "Stable",
      note: breached
        ? `${last.metrics.cp.outOfSpec} reading(s) outside protection limit (${criteria.cpMaxMv} mV); assess anode retrofit.`
        : nearLimit
          ? "Worst-case CP approaching under-protection threshold."
          : "CP readings remain within acceptable protection criteria.",
      appliesTo: "all",
    });
  }

  // 2. Anode Depletion
  if (first.metrics.anode.avgDepletion !== null && last.metrics.anode.avgDepletion !== null) {
    const diff = round1(last.metrics.anode.avgDepletion - first.metrics.anode.avgDepletion);
    const maxVal = last.metrics.anode.maxDepletion ?? last.metrics.anode.avgDepletion;
    items.push({
      id: "anode",
      task: "Anode Depletion",
      criteria: `< ${criteria.anodeDepletionLimit}% depletion`,
      baselineLabel: `${first.metrics.anode.avgDepletion}% avg`,
      latestLabel: `${last.metrics.anode.avgDepletion}% avg (${maxVal}% max)`,
      deltaLabel: `${diff >= 0 ? "+" : ""}${diff}%`,
      status:
        maxVal >= criteria.anodeDepletionLimit
          ? "Deteriorating"
          : diff >= 10 || last.metrics.anode.avgDepletion >= 45
            ? "Watch"
            : "Stable",
      note:
        maxVal >= criteria.anodeDepletionLimit
          ? `Max anode depletion reached ${maxVal}%, exceeding ${criteria.anodeDepletionLimit}% limit.`
          : "Anode consumption trending within expected service life envelope.",
      appliesTo: "all",
    });
  }

  // 3. Marine Growth (Platform only)
  if (isPlatform && first.metrics.mgi.avgEffective !== null && last.metrics.mgi.avgEffective !== null) {
    const limit = last.metrics.mgi.designLimit ?? first.metrics.mgi.designLimit;
    const maxVal = last.metrics.mgi.maxEffective ?? last.metrics.mgi.avgEffective;
    const diff = round1(last.metrics.mgi.avgEffective - first.metrics.mgi.avgEffective);
    const exceeded = limit !== null && maxVal > limit;
    items.push({
      id: "mgi",
      task: "Marine Growth (MGI)",
      criteria: limit !== null ? `≤ ${limit} mm design limit` : "Trend vs baseline",
      baselineLabel: `${first.metrics.mgi.avgEffective} mm avg`,
      latestLabel: `${last.metrics.mgi.avgEffective} mm avg (${maxVal} mm max)`,
      deltaLabel: `${diff >= 0 ? "+" : ""}${diff} mm`,
      status: exceeded ? "Deteriorating" : diff > 5 ? "Watch" : diff < -5 ? "Improving" : "Stable",
      note: exceeded
        ? `Max marine growth (${maxVal} mm) exceeds design limit (${limit} mm); consider cleaning SOW.`
        : diff < -5
          ? "Marine growth thickness reduced compared to baseline."
          : "Marine growth accumulation monitored across campaigns.",
      appliesTo: "platform",
    });
  }

  // 4. Seabed Scour
  if (first.metrics.scour.maxDepth !== null && last.metrics.scour.maxDepth !== null) {
    const diff = round2(last.metrics.scour.maxDepth - first.metrics.scour.maxDepth);
    items.push({
      id: "scour",
      task: "Seabed Scour Depth",
      criteria: `< ${criteria.scourLimitMeters.toFixed(2)} m allowance`,
      baselineLabel: `${first.metrics.scour.maxDepth.toFixed(2)} m max`,
      latestLabel: `${last.metrics.scour.maxDepth.toFixed(2)} m max`,
      deltaLabel: `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} m`,
      status:
        last.metrics.scour.maxDepth >= criteria.scourLimitMeters
          ? "Deteriorating"
          : diff >= 0.2 || last.metrics.scour.maxDepth >= criteria.scourLimitMeters * 0.8
            ? "Watch"
            : diff <= -0.1
              ? "Improving"
              : "Stable",
      note:
        last.metrics.scour.maxDepth >= criteria.scourLimitMeters
          ? "Maximum seabed scour exceeded design allowance; evaluate stabilization."
          : "Continue monitoring mudline erosion around legs/spans.",
      appliesTo: "all",
    });
  }

  // 5. FMD (Platform only)
  if (isPlatform && (first.metrics.fmd.total > 0 || last.metrics.fmd.total > 0)) {
    const diff = last.metrics.fmd.flooded - first.metrics.fmd.flooded;
    items.push({
      id: "fmd",
      task: "Flooded Member Detection (FMD)",
      criteria: "0 flooded members",
      baselineLabel: `${first.metrics.fmd.flooded} / ${first.metrics.fmd.total} flooded`,
      latestLabel: `${last.metrics.fmd.flooded} / ${last.metrics.fmd.total} flooded`,
      deltaLabel: `${diff >= 0 ? "+" : ""}${diff} flooded`,
      status: diff > 0 || last.metrics.fmd.flooded > 0 ? "Deteriorating" : "Stable",
      note:
        last.metrics.fmd.flooded > 0
          ? "Flooded member(s) detected; prioritize NDT / close visual confirmation."
          : "All tested structural members remain dry.",
      appliesTo: "platform",
    });
  }

  // 6. UT Wall Thickness
  if (first.metrics.utwt.avgThickness !== null && last.metrics.utwt.avgThickness !== null) {
    const diff = round1(last.metrics.utwt.avgThickness - first.metrics.utwt.avgThickness);
    const loss = last.metrics.utwt.lossPercent ?? 0;
    items.push({
      id: "utwt",
      task: "UT Wall Thickness",
      criteria: `Max ${criteria.utwtMaxLossPercent}% wall loss`,
      baselineLabel: `${first.metrics.utwt.avgThickness} mm avg`,
      latestLabel: `${last.metrics.utwt.avgThickness} mm avg`,
      deltaLabel: `${diff >= 0 ? "+" : ""}${diff} mm`,
      status:
        loss >= criteria.utwtMaxLossPercent
          ? "Deteriorating"
          : diff <= -0.5 || loss >= criteria.utwtMaxLossPercent * 0.75
            ? "Watch"
            : "Stable",
      note:
        loss >= criteria.utwtMaxLossPercent
          ? `Recorded wall thickness loss (${loss}%) exceeds threshold.`
          : "Wall thickness reduction tracked across selected campaigns.",
      appliesTo: "all",
    });
  }

  // 7. Open Anomaly Backlog
  {
    const diff = last.anomalies.openTotal - first.anomalies.openTotal;
    items.push({
      id: "anomalies",
      task: "Open Anomaly Backlog",
      criteria: "Year-on-year reduction",
      baselineLabel: `${first.anomalies.openTotal} open (${first.anomalies.p1} P1)`,
      latestLabel: `${last.anomalies.openTotal} open (${last.anomalies.p1} P1)`,
      deltaLabel: `${diff >= 0 ? "+" : ""}${diff} open`,
      status: diff < 0 ? "Improving" : diff > 0 ? "Deteriorating" : "Stable",
      note:
        diff < 0
          ? `Anomaly backlog reduced by ${Math.abs(diff)} compared to ${first.label}.`
          : diff > 0
            ? `Open anomalies increased by ${diff} compared to ${first.label}.`
            : "Open anomaly count unchanged between baseline and latest campaign.",
      appliesTo: "all",
    });
  }

  // 8. Inspection Progress
  {
    const diff = round1(last.progress.completionRate - first.progress.completionRate);
    items.push({
      id: "progress",
      task: "QID Completion Rate",
      criteria: "Target ≥ 95% completion",
      baselineLabel: `${first.progress.completionRate.toFixed(1)}%`,
      latestLabel: `${last.progress.completionRate.toFixed(1)}%`,
      deltaLabel: `${diff >= 0 ? "+" : ""}${diff.toFixed(1)}%`,
      status:
        diff > 0.5
          ? "Improving"
          : last.progress.completionRate < 85 || diff < -5
            ? "Deteriorating"
            : last.progress.completionRate < 95
              ? "Watch"
              : "Stable",
      note:
        diff >= 0
          ? `Completion improved by ${diff.toFixed(1)} percentage points from ${first.label}.`
          : `Completion dropped by ${Math.abs(diff).toFixed(1)} percentage points vs ${first.label}.`,
      appliesTo: "all",
    });
  }

  return items;
}

export const GET = withTenant(async (request: NextRequest, { companyId }) => {
  try {
    if (!companyId || !SAFE_COMPANY_ID_RE.test(String(companyId))) {
      return jsonNoStore({ error: "Invalid tenant context" }, 403);
    }

    const supabase: any = await createClient();
    const { searchParams } = new URL(request.url);
    const structureIdParam = searchParams.get("structureId");
    const keysParam = searchParams.get("keys"); // comma-separated "jp:12,jp:34" or "yr:2023,yr:2024"

    if (structureIdParam !== null && structureIdParam !== "" && !STRUCTURE_ID_RE.test(structureIdParam)) {
      return jsonNoStore({ error: "Invalid structureId" }, 400);
    }
    if (keysParam && keysParam.length > MAX_KEYS_PARAM_LENGTH) {
      return jsonNoStore({ error: "Too many campaign keys" }, 400);
    }

    // 1. Fetch tenant structures
    const [{ data: structRes }, { data: platRes }, { data: pipeRes }] = await Promise.all([
      supabase.from("structure").select("str_id").eq("company_id", companyId),
      supabase.from("platform").select("plat_id").eq("company_id", companyId),
      supabase.from("u_pipeline").select("pipe_id").eq("company_id", companyId),
    ]);
    const toIds = (rows: any[] | null | undefined, key: string) =>
      new Set<number>(
        (rows || []).map((r: any) => Number(r[key])).filter((n: number) => !isNaN(n) && n > 0)
      );
    const platformIds = new Set<number>([
      ...toIds(structRes, "str_id"),
      ...toIds(platRes, "plat_id"),
    ]);
    const pipelineIds = toIds(pipeRes, "pipe_id");
    const strIds = Array.from(new Set<number>([...platformIds, ...pipelineIds]));

    let structures: HistoricalStructureOption[] = [];
    if (strIds.length > 0) {
      const { data: structuresData } = await supabase
        .from("v_smart_query_structures")
        .select("id, str_type, title, pfield, depth")
        .in("id", strIds);
      structures = (structuresData || [])
        // Tenant isolation: platform and pipeline ids come from separate tables and may overlap
        // numerically across tenants. Only keep a view row when its type matches the table the
        // id was sourced from for THIS tenant.
        .filter((s: any) => {
          const id = Number(s.id);
          const isPipeline = String(s.str_type || "").toLowerCase() === "pipeline";
          return isPipeline ? pipelineIds.has(id) : platformIds.has(id);
        })
        .map((s: any) => ({
          id: Number(s.id),
          title: s.title || `Structure ${s.id}`,
          pfield: s.pfield || "Unassigned",
          str_type: String(s.str_type || "platform").toLowerCase(),
          depth: parseNumeric(s.depth),
        }))
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }));
    }

    const defaultCriteria: HistoricalComparisonResponse["criteria"] = {
      cpMinMv: -1150,
      cpMaxMv: -800,
      cpProcedureName: null,
      mgiProfileName: null,
      anodeDepletionLimit: 70,
      scourLimitMeters: 1.5,
      utwtMaxLossPercent: 20,
    };

    if (structures.length === 0) {
      return jsonNoStore({
        structures: [],
        selectedStructure: null,
        availableCampaigns: [],
        selectedKeys: [],
        campaigns: [],
        deterioration: [],
        criteria: defaultCriteria,
      } satisfies HistoricalComparisonResponse);
    }

    // Only structures owned by the caller's tenant are selectable. An explicit id that is not in
    // the tenant's list is rejected (no silent fallback) so foreign ids cannot be probed.
    const requestedStructureId = structureIdParam ? Number(structureIdParam) : structures[0].id;
    const selectedStructure = structures.find((s) => s.id === requestedStructureId);
    if (!selectedStructure) {
      return jsonNoStore({ error: "Structure not found" }, 404);
    }
    const isPlatform = selectedStructure.str_type !== "pipeline";

    // 2. Load structure jobpacks, inspection records, anomalies, MGI & CP criteria in parallel
    const [jobpacksRes, inspRes, anomRes, mgiProfilesRes, dcProcsRes, dcRulesRes] = await Promise.all([
      supabase
        .from("jobpack")
        .select("id, name, status, mgi_profile_id, metadata")
        .eq("company_id", companyId)
        .order("id", { ascending: true })
        .limit(1000),
      fetchAllPaginated((from, to) =>
        supabase
          .from("insp_records")
          .select(
            `
            insp_id, structure_id, component_id, component_type, has_anomaly, status,
            inspection_date, cr_date, inspection_type_code, elevation, inspection_data, jobpack_id,
            structure_components:component_id!left(q_id, code)
          `
          )
          .eq("structure_id", selectedStructure.id)
          .order("insp_id", { ascending: true })
          .range(from, to)
      ),
      fetchAllPaginated((from, to) =>
        supabase
          .from("insp_anomalies")
          .select(
            `
            anomaly_id, anomaly_ref_no, status, is_rectified, priority_code,
            defect_description, record_category, cr_date,
            inspection:insp_records!inner(
              insp_id, structure_id, component_id, elevation, inspection_date, jobpack_id,
              structure_components:component_id!left(q_id)
            )
          `
          )
          .eq("inspection.structure_id", selectedStructure.id)
          .order("anomaly_id", { ascending: true })
          .range(from, to)
      ),
      supabase
        .from("mgi_profiles")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false }),
      supabase
        .from("defect_criteria_procedures")
        .select("id, status, procedure_name")
        .or(`company_id.eq.${companyId},company_id.is.null`),
      supabase
        .from("defect_criteria_rules")
        .select("*")
        .or(`company_id.eq.${companyId},company_id.is.null`),
    ]);

    const jobpackById = new Map<number, any>();
    (jobpacksRes.data || []).forEach((jp: any) => jobpackById.set(Number(jp.id), jp));

    const inspRecords: any[] = inspRes.data || [];
    const rawAnomalies: any[] = (anomRes.data || []).filter((a: any) => {
      const cat = String(a.record_category || "").toUpperCase();
      return !cat || cat === "ANOMALY";
    });

    // Resolve CP Criteria
    let cpMinMv = -1150;
    let cpMaxMv = -800;
    let cpProcedureName: string | null = null;
    try {
      const procs = dcProcsRes.data || [];
      const activeProcs = procs.filter((p: any) => p.status === "active");
      const targetProcIds =
        activeProcs.length > 0
          ? new Set(activeProcs.map((p: any) => p.id))
          : new Set(procs.map((p: any) => p.id));
      cpProcedureName = activeProcs[0]?.procedure_name || procs[0]?.procedure_name || null;

      const cpRules = (dcRulesRes.data || []).filter(
        (r: any) =>
          (targetProcIds.size === 0 || targetProcIds.has(r.procedure_id)) &&
          (String(r.defect_code_id || "").toUpperCase() === "CP" ||
            String(r.field_name || "").toLowerCase().includes("cp"))
      );
      const overRule = cpRules.find(
        (r: any) =>
          (r.threshold_operator === "<" ||
            String(r.defect_type_id || "").toUpperCase().includes("CPOP")) &&
          r.threshold_value != null &&
          Number(r.threshold_value) <= -900
      );
      if (overRule) cpMinMv = Number(overRule.threshold_value);

      const underRule = cpRules.find(
        (r: any) =>
          (r.threshold_operator === ">" ||
            String(r.defect_type_id || "").toUpperCase().includes("CPUP")) &&
          r.threshold_value != null &&
          Number(r.threshold_value) >= -900 &&
          Number(r.threshold_value) <= -750
      );
      if (underRule) {
        const tv = Number(underRule.threshold_value);
        cpMaxMv = tv === -799 ? -800 : tv;
      }
    } catch {
      // keep defaults
    }

    // Resolve MGI profiles
    const allMgiProfiles: MGIProfile[] = (mgiProfilesRes.data || []).filter(
      (p: any) => p.is_archived !== true
    );
    const mgiProfileById = new Map<number, MGIProfile>();
    allMgiProfiles.forEach((p) => mgiProfileById.set(Number(p.id), p));
    const activeMgiProfiles = allMgiProfiles.filter((p) => p.is_active);
    const defaultActiveMgiProfile =
      activeMgiProfiles.find((p) => !p.is_job_specific) ||
      activeMgiProfiles[0] ||
      allMgiProfiles[0] ||
      null;

    // 3. Discover available campaigns (prefer jobpacks when present, otherwise group by year)
    const campaignRecordsMap = new Map<string, any[]>();
    const campaignMetaMap = new Map<string, CampaignOption>();

    inspRecords.forEach((r) => {
      const dp = extractDateParts(r.inspection_date || r.cr_date);
      const year = dp?.year || "Unknown";
      const jpId = r.jobpack_id ? Number(r.jobpack_id) : null;
      const jp = jpId ? jobpackById.get(jpId) : null;
      const key = jpId && jp ? `jp:${jpId}` : `yr:${year}`;

      if (!campaignRecordsMap.has(key)) campaignRecordsMap.set(key, []);
      campaignRecordsMap.get(key)!.push(r);

      const cur = campaignMetaMap.get(key);
      const dateStr = dp?.date || null;
      if (!cur) {
        const vessel = safeText(jp?.metadata?.vessel) || safeText(jp?.metadata?.vessel_name);
        campaignMetaMap.set(key, {
          key,
          kind: jpId && jp ? "jobpack" : "year",
          jobpackId: jpId && jp ? jpId : null,
          name: jp?.name || `Year ${year}`,
          year,
          label: jp?.name ? (year !== "Unknown" ? `${year} · ${jp.name}` : jp.name) : `Year ${year}`,
          status: jp?.status || "COMPLETED",
          vessel,
          recordCount: 1,
          firstDate: dateStr,
          lastDate: dateStr,
        });
      } else {
        cur.recordCount++;
        if (dateStr) {
          if (!cur.firstDate || dateStr < cur.firstDate) cur.firstDate = dateStr;
          if (!cur.lastDate || dateStr > cur.lastDate) cur.lastDate = dateStr;
        }
        if (cur.year === "Unknown" && year !== "Unknown") {
          cur.year = year;
          cur.label = cur.jobpackId ? `${year} · ${cur.name}` : `Year ${year}`;
        }
      }
    });

    const availableCampaigns = Array.from(campaignMetaMap.values()).sort((a, b) => {
      const yCmp = a.year.localeCompare(b.year);
      if (yCmp !== 0) return yCmp;
      return (a.firstDate || "").localeCompare(b.firstDate || "");
    });

    // Determine selected campaign keys
    const requestedKeys = keysParam
      ? Array.from(
          new Set(
            keysParam
              .split(",")
              .map((s) => s.trim())
              .filter((k) => CAMPAIGN_KEY_RE.test(k) && campaignMetaMap.has(k))
          )
        ).slice(0, MAX_SELECTED_CAMPAIGNS)
      : [];
    const selectedKeys =
      requestedKeys.length > 0
        ? requestedKeys
        : availableCampaigns.slice(-4).map((c) => c.key);

    const selectedCampaignMetas = availableCampaigns.filter((c) => selectedKeys.includes(c.key));

    // Group anomalies by campaign key
    const campaignAnomMap = new Map<string, any[]>();
    rawAnomalies.forEach((a) => {
      const dp = extractDateParts(a.inspection?.inspection_date || a.cr_date);
      const year = dp?.year || "Unknown";
      const jpId = a.inspection?.jobpack_id ? Number(a.inspection.jobpack_id) : null;
      const jp = jpId ? jobpackById.get(jpId) : null;
      const key = jpId && jp ? `jp:${jpId}` : `yr:${year}`;
      if (!campaignAnomMap.has(key)) campaignAnomMap.set(key, []);
      campaignAnomMap.get(key)!.push(a);
    });

    // Track component+defect signature across ALL campaigns chronologically to classify new / existing / recurring
    const seenAnomByComponent = new Set<string>();
    const openAnomByComponent = new Set<string>();
    const anomalyLifecycleByKey = new Map<
      string,
      CampaignComparisonItem["anomalies"]
    >();

    availableCampaigns.forEach((meta) => {
      const list = campaignAnomMap.get(meta.key) || [];
      let newCount = 0;
      let existingCount = 0;
      let recurringCount = 0;
      let rectifiedCount = 0;
      let closedCount = 0;
      let openTotal = 0;
      let p1 = 0;
      let p2 = 0;
      let p3 = 0;

      const compSeenInThisCamp = new Set<string>();
      const compOpenInThisCamp = new Set<string>();

      list.forEach((a) => {
        const compKey = String(
          a.inspection?.component_id || a.inspection?.structure_components?.q_id || a.anomaly_ref_no || a.anomaly_id
        );
        const statusUpper = String(a.status || "").toUpperCase();
        const isRectified = Boolean(a.is_rectified || statusUpper === "RECTIFIED");
        const isClosed = Boolean(statusUpper === "CLOSED" || isRectified);

        if (isRectified) rectifiedCount++;
        if (isClosed) closedCount++;
        else {
          openTotal++;
          const pb = getPriorityBucket(a.priority_code);
          if (pb === "p1") p1++;
          else if (pb === "p2") p2++;
          else p3++;
          compOpenInThisCamp.add(compKey);
        }

        if (openAnomByComponent.has(compKey)) {
          existingCount++;
        } else if (seenAnomByComponent.has(compKey)) {
          recurringCount++;
        } else {
          newCount++;
        }
        compSeenInThisCamp.add(compKey);
      });

      compSeenInThisCamp.forEach((ck) => seenAnomByComponent.add(ck));
      compOpenInThisCamp.forEach((ck) => openAnomByComponent.add(ck));

      anomalyLifecycleByKey.set(meta.key, {
        newCount,
        existingCount,
        recurringCount,
        rectifiedCount,
        closedCount,
        openTotal,
        p1,
        p2,
        p3,
        total: list.length,
      });
    });

    // 4. Build per-campaign metrics
    const waterDepth = selectedStructure.depth ?? 100;
    const campaigns: CampaignComparisonItem[] = selectedCampaignMetas.map((meta) => {
      const records = campaignRecordsMap.get(meta.key) || [];

      // Progress by distinct QID/component
      const qidStatusMap = new Map<string, boolean>();
      let completedRecords = 0;

      const cpVals: number[] = [];
      let cpOutOfSpec = 0;
      const anodeVals: number[] = [];
      const mgiVals: number[] = [];
      const mgiLimits: number[] = [];
      const scourVals: number[] = [];
      let fmdDry = 0;
      let fmdFlooded = 0;
      const utNominals: number[] = [];
      const utAvgs: number[] = [];
      const utMins: number[] = [];
      const utLosses: number[] = [];

      const jp = meta.jobpackId ? jobpackById.get(meta.jobpackId) : null;
      const jpMgiProfId = jp?.mgi_profile_id ? Number(jp.mgi_profile_id) : null;

      records.forEach((r) => {
        const d = r.inspection_data || {};
        const statusUpper = String(r.status || "").toUpperCase();
        const isDone = statusUpper === "COMPLETED" || statusUpper === "APPROVED" || statusUpper === "CLOSED";
        if (isDone) completedRecords++;

        const qidKey = String(
          r.component_id || r.structure_components?.q_id || d.component_qid || d.q_id || `rec-${r.insp_id}`
        );
        const prevDone = qidStatusMap.get(qidKey);
        if (prevDone === undefined) qidStatusMap.set(qidKey, isDone);
        else if (isDone) qidStatusMap.set(qidKey, true);

        // CP
        extractCpValues(d).forEach((val) => {
          cpVals.push(val);
          if (val > cpMaxMv || val < cpMinMv) cpOutOfSpec++;
        });

        // Anode
        const dep = parseNumeric(
          d.anode_depletion_percent ?? d.anode_depletion ?? d.depletion ?? d.depletion_percent
        );
        if (dep !== null) anodeVals.push(dep);

        // MGI
        const mgiRes = computeMgiEffectiveThickness(r);
        if (mgiRes) {
          mgiVals.push(mgiRes.effectiveThickness);
          const rawElev = r.elevation ?? d.elevation ?? d.water_depth;
          const elevNum = parseNumeric(rawElev);
          const recProfId = Number(d._mgi_profile_id || d.mgi_profile_id || d.profile_id) || null;
          const resolvedProf =
            (recProfId && mgiProfileById.get(recProfId)) ||
            (jpMgiProfId && mgiProfileById.get(jpMgiProfId)) ||
            defaultActiveMgiProfile;
          if (resolvedProf?.thresholds && resolvedProf.thresholds.length > 0) {
            const interp = calculateInterpolatedMgiThreshold(
              elevNum !== null ? Math.abs(elevNum) : 0,
              waterDepth,
              resolvedProf.thresholds
            );
            if (interp !== null) mgiLimits.push(interp);
          } else {
            const rawLim = parseNumeric(
              d.max_allowable_thickness ?? d.max_allow ?? d.mgi_max_allowable_thickness ?? d.allowable_thickness
            );
            if (rawLim !== null) mgiLimits.push(rawLim);
          }
        }

        // Scour
        const scourDepth = parseNumeric(d.scour_depth ?? d.scour);
        if (scourDepth !== null) scourVals.push(scourDepth);

        // FMD
        const inspCode = String(r.inspection_type_code || "").toUpperCase();
        const rawFmd = d.fmd_status ?? d.flooded_status ?? d.member_status ?? d.fmd_result ?? d.flooded ?? d.fmd;
        if (inspCode === "FMD" || inspCode === "RFMD" || inspCode === "DFMD" || rawFmd != null) {
          if (rawFmd != null && String(rawFmd).trim() !== "") {
            const s = String(rawFmd).trim().toUpperCase();
            if (s === "FLOODED" || s === "WET" || s === "YES" || s === "TRUE" || s === "1") fmdFlooded++;
            else fmdDry++;
          }
        }

        // UTWT
        const utReadings = [
          parseNumeric(d.ut_12_o_clock ?? d.ut_12),
          parseNumeric(d.ut_3_o_clock ?? d.ut_3),
          parseNumeric(d.ut_6_o_clock ?? d.ut_6),
          parseNumeric(d.ut_9_o_clock ?? d.ut_9),
        ].filter((v): v is number => v !== null && v > 0);
        const directAvgUt = parseNumeric(d.avg_thickness ?? d.ut_avg_thickness ?? d.wall_thickness);
        const directMinUt = parseNumeric(d.min_thickness ?? d.ut_min_thickness);
        if (utReadings.length > 0 || directAvgUt !== null || directMinUt !== null) {
          const avgThickness =
            directAvgUt ??
            (utReadings.length > 0
              ? utReadings.reduce((a, b) => a + b, 0) / utReadings.length
              : directMinUt!);
          const minThickness =
            directMinUt ?? (utReadings.length > 0 ? Math.min(...utReadings) : avgThickness);
          const nominal = parseNumeric(d.nominal_thickness ?? d.wall_thk);
          const rawLoss = parseNumeric(d["%_wall_thickness_loss"] ?? d.wall_thickness_loss_percent);
          const lossPercent =
            rawLoss !== null
              ? rawLoss
              : nominal && nominal > 0
                ? Math.max(0, ((nominal - minThickness) / nominal) * 100)
                : null;
          utAvgs.push(avgThickness);
          utMins.push(minThickness);
          if (nominal !== null) utNominals.push(nominal);
          if (lossPercent !== null) utLosses.push(lossPercent);
        }
      });

      const totalQids = qidStatusMap.size;
      const completedQids = Array.from(qidStatusMap.values()).filter(Boolean).length;
      const incompleteQids = Math.max(0, totalQids - completedQids);
      const completionRate = totalQids > 0 ? round1((completedQids / totalQids) * 100) : 0;

      const avg = (arr: number[]) => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

      return {
        key: meta.key,
        label: meta.label,
        jobpackId: meta.jobpackId,
        jobpackName: meta.name,
        year: meta.year,
        status: meta.status,
        vessel: meta.vessel,
        firstDate: meta.firstDate,
        lastDate: meta.lastDate,
        progress: {
          totalQids,
          completedQids,
          incompleteQids,
          completionRate,
          totalRecords: records.length,
          completedRecords,
        },
        anomalies: anomalyLifecycleByKey.get(meta.key) || {
          newCount: 0,
          existingCount: 0,
          recurringCount: 0,
          rectifiedCount: 0,
          closedCount: 0,
          openTotal: 0,
          p1: 0,
          p2: 0,
          p3: 0,
          total: 0,
        },
        metrics: {
          cp: {
            avg: avg(cpVals) !== null ? round1(avg(cpVals)!) : null,
            worst: cpVals.length > 0 ? round1(Math.max(...cpVals)) : null,
            outOfSpec: cpOutOfSpec,
            count: cpVals.length,
          },
          anode: {
            avgDepletion: avg(anodeVals) !== null ? round1(avg(anodeVals)!) : null,
            maxDepletion: anodeVals.length > 0 ? round1(Math.max(...anodeVals)) : null,
            count: anodeVals.length,
          },
          mgi: {
            avgEffective: avg(mgiVals) !== null ? round1(avg(mgiVals)!) : null,
            maxEffective: mgiVals.length > 0 ? round1(Math.max(...mgiVals)) : null,
            designLimit: avg(mgiLimits) !== null ? round1(avg(mgiLimits)!) : null,
            count: mgiVals.length,
          },
          scour: {
            avgDepth: avg(scourVals) !== null ? round2(avg(scourVals)!) : null,
            maxDepth: scourVals.length > 0 ? round2(Math.max(...scourVals)) : null,
            count: scourVals.length,
          },
          fmd: {
            dry: fmdDry,
            flooded: fmdFlooded,
            total: fmdDry + fmdFlooded,
          },
          utwt: {
            nominal: avg(utNominals) !== null ? round1(avg(utNominals)!) : null,
            avgThickness: avg(utAvgs) !== null ? round1(avg(utAvgs)!) : null,
            minThickness: utMins.length > 0 ? round1(Math.min(...utMins)) : null,
            lossPercent: avg(utLosses) !== null ? round1(avg(utLosses)!) : null,
            count: utAvgs.length,
          },
        },
      };
    });

    const criteria: HistoricalComparisonResponse["criteria"] = {
      cpMinMv,
      cpMaxMv,
      cpProcedureName,
      mgiProfileName: defaultActiveMgiProfile?.name || null,
      anodeDepletionLimit: 70,
      scourLimitMeters: 1.5,
      utwtMaxLossPercent: 20,
    };

    const deterioration = buildDeteriorationScorecard(campaigns, isPlatform, criteria);

    return jsonNoStore({
      structures,
      selectedStructure,
      availableCampaigns,
      selectedKeys,
      campaigns,
      deterioration,
      criteria,
    } satisfies HistoricalComparisonResponse);
  } catch (error: any) {
    // Log only the message server-side; never return internal error details to the client.
    console.error("[Historical Comparison API] Error:", error?.message || "unknown error");
    return jsonNoStore({ error: "Failed to load historical comparison data" }, 500);
  }
});
