import { calculateInterpolatedMgiThreshold, type MGIProfile } from "@/utils/mgi-profile-helper";
import type { ChartType, DrillDownItem, GroupByDimension } from "@/components/dashboard/types";

export function parseNumeric(val: any): number | null {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") return isNaN(val) ? null : val;
  const cleaned = String(val).replace(/[^0-9.\-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  const num = Number(cleaned);
  return isNaN(num) ? null : num;
}

export function extractDateParts(dateVal: any): { year: string; yearMonth: string; date: string } | null {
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

export function classifyElevationZone(elevVal: any): string {
  const num = parseNumeric(elevVal);
  if (num === null) return "Zone 1 (Splash)";
  const absElev = Math.abs(num);
  if (num > 0 || absElev <= 10) return "Zone 1 (0 to -10m)";
  if (absElev <= 30) return "Zone 2 (-10 to -30m)";
  if (absElev <= 60) return "Zone 3 (-30 to -60m)";
  return "Zone 4 (> -60m)";
}

export async function fetchAllPaginated(
  buildQuery: (from: number, to: number) => any,
  pageSize = 1000,
  maxPages = 50
): Promise<{ data: any[]; error: any }> {
  const all: any[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) {
      return { data: all, error };
    }
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
  }
  return { data: all, error: null };
}

function extractAllCpReadings(d: any): Array<{ cp: number; label: string }> {
  if (!d || typeof d !== "object") return [];
  const results: Array<{ cp: number; label: string }> = [];

  const pushVal = (raw: any, label: string) => {
    const n = parseNumeric(raw);
    if (n === null || n === 0) return;
    results.push({ cp: n > 0 ? -n : n, label });
  };

  // Scalar CP fields across all inspection types (excluding pre/post dive calibration checks)
  const scalarKeys: Array<[string, string]> = [
    ["cp_rdg", "CP"],
    ["cp_reading_mv", "CP"],
    ["cp_reading", "CP"],
    ["cp", "CP"],
    ["anode_cp", "Anode CP"],
    ["cp_fg_rdg", "FG CP"],
    ["member_cp_2", "Member CP 2"],
    ["cp_at_12clk", "CP 12h"],
    ["cp_at_3clk", "CP 3h"],
    ["cp_at_6clk", "CP 6h"],
    ["cp_at_9clk", "CP 9h"],
  ];
  scalarKeys.forEach(([key, lbl]) => {
    if (d[key] !== undefined && d[key] !== null && d[key] !== "") {
      pushVal(d[key], lbl);
    }
  });

  // Additional CP repeater: cp_rdg_additional (array of { reading, location } or JSON string or scalar)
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
        const loc = item.location ? `Add (${item.location})` : "Add CP";
        pushVal(item.reading ?? item.cp_rdg ?? item.value ?? item.cp, loc);
      } else {
        pushVal(item, "Add CP");
      }
    });
  } else if (
    d.cp_rdg_additional !== undefined &&
    d.cp_rdg_additional !== null &&
    !Array.isArray(d.cp_rdg_additional)
  ) {
    pushVal(d.cp_rdg_additional, "Add CP");
  }

  // Nested repeaters in other inspection types (e.g., measurements / sub-items containing cp_rdg or cp_rdg_additional)
  Object.entries(d).forEach(([k, val]) => {
    if (k === "cp_rdg_additional" || !Array.isArray(val)) return;
    val.forEach((row: any) => {
      if (!row || typeof row !== "object") return;
      if (row.cp_rdg !== undefined) pushVal(row.cp_rdg, `${k} CP`);
      if (row.cp_rdg_additional !== undefined) {
        const nestedAdd = parseRepeater(row.cp_rdg_additional);
        if (nestedAdd.length > 0) {
          nestedAdd.forEach((sub: any) => {
            if (sub && typeof sub === "object") {
              pushVal(sub.reading ?? sub.cp_rdg, sub.location ? `Add (${sub.location})` : "Add CP");
            }
          });
        } else {
          pushVal(row.cp_rdg_additional, "Add CP");
        }
      }
    });
  });

  return results;
}

export function computeMgiEffectiveThickness(r: any): {
  effectiveThickness: number;
  mode: "RMGI (ROV)" | "MGROW (Diving)";
} | null {
  const d = r.inspection_data || {};
  const code = String(r.inspection_type_code || "").toUpperCase();
  const isMgiCode =
    code === "RMGI" || code === "MGROW" || code === "MGI" || code === "DMGI" || code === "SZONE";

  const clockPositions = ["12", "3", "6", "9"];
  const hReadings: number[] = [];
  const sReadings: number[] = [];

  clockPositions.forEach((pos) => {
    const h = parseNumeric(
      d[`mgi_hard_thickness_at_${pos}`] ??
        d[`hard_thickness_at_${pos}`] ??
        d[`hard_thk${pos}`] ??
        d[`mgi_hard_thickness_${pos}`]
    );
    if (h !== null && h > 0) hReadings.push(h);

    const s = parseNumeric(
      d[`mgi_soft_thickness_at_${pos}`] ??
        d[`soft_thickness_at_${pos}`] ??
        d[`soft_thk${pos}`] ??
        d[`mgi_soft_thickness_${pos}`]
    );
    if (s !== null && s > 0) sReadings.push(s);
  });

  const singleHard = parseNumeric(d.mgi_hard_thickness ?? d.marine_growth_hard ?? d.mg_hard);
  if (singleHard !== null && singleHard > 0) hReadings.push(singleHard);
  const singleSoft = parseNumeric(d.mgi_soft_thickness ?? d.marine_growth_soft ?? d.mg_soft);
  if (singleSoft !== null && singleSoft > 0) sReadings.push(singleSoft);

  const isRov = code === "RMGI" || (code !== "MGROW" && code !== "DMGI" && code.startsWith("R"));
  let et: number | null = null;

  if (isRov) {
    const allClock = [...hReadings, ...sReadings];
    if (allClock.length > 0) {
      et = Math.max(...allClock);
    } else {
      et = parseNumeric(d.effective_thickness ?? d.max_thickness ?? d.avg_thickness ?? d.thickness);
    }
  } else {
    const directEt = parseNumeric(d.effective_thickness ?? d.effective_thk ?? d.eff_thickness);
    if (directEt !== null) {
      et = directEt;
    } else {
      const circs = [
        parseNumeric(d.circumferential_measurement_5m_above),
        parseNumeric(d.circumferential_measurement_0m),
        parseNumeric(d.circumferential_measurement_5m_below),
      ].filter((v): v is number => v !== null && v > 0);
      const nomDia = parseNumeric(d.nominal_diameter);

      if (circs.length > 0 && nomDia !== null && nomDia > 0) {
        const cAvg = circs.reduce((a, b) => a + b, 0) / circs.length;
        et = Math.max(0, 0.5 * (cAvg / Math.PI - nomDia));
      } else {
        const allClock = [...hReadings, ...sReadings];
        if (allClock.length > 0) {
          et = Math.max(...allClock);
        } else {
          et = parseNumeric(d.thickness ?? d.avg_thickness ?? d.marine_growth_thickness ?? d.mg_thickness);
        }
      }
    }
  }

  if (et === null && !isMgiCode) return null;
  if (et === null) return null;

  return {
    effectiveThickness: Math.round(et * 10) / 10,
    mode: isRov ? "RMGI (ROV)" : "MGROW (Diving)",
  };
}

export interface NormalizedMgiPoint {
  field: string;
  structureId: number;
  structure: string;
  zone: string;
  component: string;
  year: string;
  date: string;
  effectiveThickness: number;
  allowableLimit: number | null;
  mode: string;
}

export interface NormalizedCpPoint {
  field: string;
  structureId: number;
  structure: string;
  zone: string;
  component: string;
  year: string;
  yearMonth: string;
  date: string;
  cp: number;
  source?: string;
}

export interface NormalizedAnodePoint {
  field: string;
  structureId: number;
  structure: string;
  zone: string;
  component: string;
  year: string;
  date: string;
  depletion: number;
}

export interface NormalizedScourPoint {
  field: string;
  structureId: number;
  structure: string;
  zone: string;
  component: string;
  year: string;
  yearMonth: string;
  date: string;
  depth: number;
  location: string;
}

export interface NormalizedFmdPoint {
  field: string;
  structureId: number;
  structure: string;
  zone: string;
  component: string;
  year: string;
  date: string;
  isFlooded: boolean;
  statusText: string;
}

export interface NormalizedUtwtPoint {
  field: string;
  structureId: number;
  structure: string;
  zone: string;
  component: string;
  year: string;
  date: string;
  nominal: number | null;
  avgThickness: number;
  minThickness: number;
  lossPercent: number | null;
}

export interface NormalizedAnomalyPoint {
  field: string;
  structureId: number;
  structure: string;
  zone: string;
  component: string;
  year: string;
  date: string;
  isClosed: boolean;
  isCritical: boolean;
  refNo: string;
  description: string;
  priority: string;
  status: string;
}

function filterLatestPerStructure<T extends { structureId: number; date: string }>(items: T[]): T[] {
  const latestDateByStruct = new Map<number, string>();
  items.forEach((item) => {
    if (!item.date || item.date === "-") return;
    const yr = item.date.slice(0, 4); // Use latest inspection year/campaign per structure
    const cur = latestDateByStruct.get(item.structureId);
    if (!cur || yr > cur) {
      latestDateByStruct.set(item.structureId, yr);
    }
  });
  return items.filter((item) => {
    const latestYr = latestDateByStruct.get(item.structureId);
    if (!latestYr || !item.date || item.date === "-") return true;
    return item.date.slice(0, 4) === latestYr;
  });
}

function getGroupKey(
  item: { field: string; structure: string; zone: string; component: string; year: string },
  groupBy: GroupByDimension
): string {
  switch (groupBy) {
    case "field":
      return item.field || "Unassigned";
    case "structure":
      return item.structure || "Unknown";
    case "zone":
      return item.zone || "Zone 1";
    case "component":
      return item.component || "-";
    case "year":
    default:
      return item.year || "Unknown";
  }
}

export function aggregateSeries(
  chartType: ChartType,
  groupBy: GroupByDimension,
  datasets: {
    anomalies: NormalizedAnomalyPoint[];
    cp: NormalizedCpPoint[];
    anode: NormalizedAnodePoint[];
    mgi: NormalizedMgiPoint[];
    scour: NormalizedScourPoint[];
    fmd: NormalizedFmdPoint[];
    utwt: NormalizedUtwtPoint[];
  },
  options: {
    latestOnly?: boolean;
    fieldFilter?: string;
    structureFilter?: string;
    zoneFilter?: string;
    componentFilter?: string;
    yearFilter?: string;
    cpMinMv?: number;
    cpMaxMv?: number;
  } = {}
): { data: any[]; records: DrillDownItem[] } {
  const applyFilters = <
    T extends { field: string; structure: string; zone: string; component: string; year: string }
  >(
    list: T[]
  ) =>
    list.filter((item) => {
      if (options.fieldFilter && item.field !== options.fieldFilter) return false;
      if (options.structureFilter && item.structure !== options.structureFilter) return false;
      if (options.zoneFilter && item.zone !== options.zoneFilter) return false;
      if (options.componentFilter && item.component !== options.componentFilter) return false;
      if (options.yearFilter && item.year !== options.yearFilter) return false;
      return true;
    });

  if (chartType === "anomaly") {
    const rows = applyFilters(datasets.anomalies);
    const groups: Record<string, { label: string; closed: number; open: number; p1: number; total: number }> = {};
    rows.forEach((r) => {
      const k = getGroupKey(r, groupBy);
      if (!groups[k]) groups[k] = { label: k, closed: 0, open: 0, p1: 0, total: 0 };
      groups[k].total++;
      if (r.isClosed) groups[k].closed++;
      else {
        groups[k].open++;
        if (r.isCritical) groups[k].p1++;
      }
    });
    const data = Object.values(groups).sort((a, b) => a.label.localeCompare(b.label));
    const records: DrillDownItem[] = rows.map((r) => ({
      structure: r.structure,
      field: r.field,
      componentQid: r.component,
      metric: `${r.refNo}: ${r.description}`,
      priority: r.priority,
      status: r.status,
      date: r.date,
    }));
    return { data, records };
  }

  if (chartType === "anomalyPriority") {
    const rows = applyFilters(datasets.anomalies).filter((r) => !r.isClosed);
    const groups: Record<string, { label: string; p1: number; p2: number; p3: number }> = {};
    rows.forEach((r) => {
      const k = getGroupKey(r, groupBy);
      if (!groups[k]) groups[k] = { label: k, p1: 0, p2: 0, p3: 0 };
      const p = String(r.priority || "").toUpperCase();
      if (p === "P1" || p === "1" || p.includes("CRIT") || p.includes("HIGH")) groups[k].p1++;
      else if (p === "P2" || p === "2" || p.includes("MAJ") || p.includes("MED")) groups[k].p2++;
      else groups[k].p3++;
    });
    const data = Object.values(groups).sort((a, b) => a.label.localeCompare(b.label));
    const records: DrillDownItem[] = rows.map((r) => ({
      structure: r.structure,
      field: r.field,
      componentQid: r.component,
      metric: `${r.refNo}: ${r.description}`,
      priority: r.priority,
      status: r.status,
      date: r.date,
    }));
    return { data, records };
  }

  if (chartType === "fmd") {
    const filtered = applyFilters(datasets.fmd);
    const rows = options.latestOnly ? filterLatestPerStructure(filtered) : filtered;
    const groups: Record<string, { label: string; dry: number; flooded: number }> = {};
    rows.forEach((r) => {
      const k = getGroupKey(r, groupBy);
      if (!groups[k]) groups[k] = { label: k, dry: 0, flooded: 0 };
      if (r.isFlooded) groups[k].flooded++;
      else groups[k].dry++;
    });
    const data = Object.values(groups).sort((a, b) => a.label.localeCompare(b.label));
    const records: DrillDownItem[] = rows.map((r) => ({
      structure: r.structure,
      field: r.field,
      componentQid: r.component,
      metric: `FMD Status: ${r.statusText} (${r.zone})`,
      priority: r.isFlooded ? "P1" : "Normal",
      status: r.isFlooded ? "Flooded" : "Dry",
      date: r.date,
    }));
    return { data, records };
  }

  if (chartType === "utwt") {
    const filtered = applyFilters(datasets.utwt);
    const rows = options.latestOnly ? filterLatestPerStructure(filtered) : filtered;
    const groups: Record<
      string,
      { label: string; nomSum: number; nomCount: number; avgSum: number; count: number; minThk: number; lossSum: number; lossCount: number }
    > = {};
    rows.forEach((r) => {
      const k = getGroupKey(r, groupBy);
      if (!groups[k]) {
        groups[k] = { label: k, nomSum: 0, nomCount: 0, avgSum: 0, count: 0, minThk: Infinity, lossSum: 0, lossCount: 0 };
      }
      groups[k].avgSum += r.avgThickness;
      groups[k].count++;
      if (r.minThickness < groups[k].minThk) groups[k].minThk = r.minThickness;
      if (r.nominal !== null) {
        groups[k].nomSum += r.nominal;
        groups[k].nomCount++;
      }
      if (r.lossPercent !== null) {
        groups[k].lossSum += r.lossPercent;
        groups[k].lossCount++;
      }
    });
    const data = Object.values(groups)
      .map((g) => ({
        label: g.label,
        nominal: g.nomCount > 0 ? Math.round((g.nomSum / g.nomCount) * 10) / 10 : 0,
        avgThickness: Math.round((g.avgSum / g.count) * 10) / 10,
        minThickness: g.minThk === Infinity ? 0 : Math.round(g.minThk * 10) / 10,
        lossPercent: g.lossCount > 0 ? Math.round((g.lossSum / g.lossCount) * 10) / 10 : 0,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const records: DrillDownItem[] = rows.map((r) => ({
      structure: r.structure,
      field: r.field,
      componentQid: r.component,
      metric: `Min: ${r.minThickness}mm / Avg: ${r.avgThickness}mm${r.nominal !== null ? ` (Nom: ${r.nominal}mm)` : ""}`,
      priority: r.lossPercent !== null && r.lossPercent >= 20 ? "P1" : "Normal",
      status: r.lossPercent !== null ? `${r.lossPercent}% Loss` : "Recorded",
      date: r.date,
    }));
    return { data, records };
  }

  if (chartType === "cp") {
    const cpMinLimit = options.cpMinMv ?? -1150;
    const cpMaxLimit = options.cpMaxMv ?? -800;
    const filtered = applyFilters(datasets.cp);
    const rows = options.latestOnly ? filterLatestPerStructure(filtered) : filtered;
    const groups: Record<
      string,
      { label: string; sum: number; count: number; worstCp: number; outOfSpec: number }
    > = {};
    rows.forEach((r) => {
      const k = getGroupKey(r, groupBy);
      if (!groups[k]) groups[k] = { label: k, sum: 0, count: 0, worstCp: -Infinity, outOfSpec: 0 };
      groups[k].sum += r.cp;
      groups[k].count++;
      if (r.cp > groups[k].worstCp) groups[k].worstCp = r.cp;
      if (r.cp > cpMaxLimit || r.cp < cpMinLimit) groups[k].outOfSpec++;
    });
    const data = Object.values(groups)
      .map((g) => ({
        label: g.label,
        avgCp: Math.round(g.sum / g.count),
        worstCp: g.worstCp === -Infinity ? 0 : Math.round(g.worstCp),
        outOfSpec: g.outOfSpec,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const records: DrillDownItem[] = rows.map((r) => {
      const isUnder = r.cp > cpMaxLimit;
      const isOver = r.cp < cpMinLimit;
      return {
        structure: r.structure,
        field: r.field,
        componentQid: r.component,
        metric: `CP: ${r.cp} mV (${r.source && r.source !== "CP" ? `${r.source}, ` : ""}${r.zone})`,
        priority: isUnder || isOver ? "P1" : "Normal",
        status: isUnder
          ? `Under-Protected (> ${cpMaxLimit} mV)`
          : isOver
            ? `Over-Protected (< ${cpMinLimit} mV)`
            : "Protected",
        date: r.date,
      };
    });
    return { data, records };
  }

  if (chartType === "anode") {
    const filtered = applyFilters(datasets.anode);
    const rows = options.latestOnly ? filterLatestPerStructure(filtered) : filtered;
    const groups: Record<
      string,
      { label: string; sum: number; count: number; maxDep: number; missingCount: number }
    > = {};
    rows.forEach((r) => {
      const k = getGroupKey(r, groupBy);
      if (!groups[k]) groups[k] = { label: k, sum: 0, count: 0, maxDep: 0, missingCount: 0 };
      groups[k].sum += r.depletion;
      groups[k].count++;
      if (r.depletion > groups[k].maxDep) groups[k].maxDep = r.depletion;
      if (r.depletion >= 100) groups[k].missingCount++;
    });
    const data = Object.values(groups)
      .map((g) => ({
        label: g.label,
        avgDepletion: Math.round((g.sum / g.count) * 10) / 10,
        maxDepletion: Math.round(g.maxDep * 10) / 10,
        missingCount: g.missingCount,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const records: DrillDownItem[] = rows.map((r) => ({
      structure: r.structure,
      field: r.field,
      componentQid: r.component,
      metric: `Depletion: ${r.depletion}% (${r.zone})`,
      priority: r.depletion >= 75 ? "P1" : r.depletion >= 50 ? "P2" : "P3",
      status: r.depletion >= 100 ? "Missing" : "Active",
      date: r.date,
    }));
    return { data, records };
  }

  if (chartType === "mgi") {
    const filtered = applyFilters(datasets.mgi);
    const rows = options.latestOnly ? filterLatestPerStructure(filtered) : filtered;
    const groups: Record<
      string,
      { label: string; sumEt: number; count: number; maxEt: number; minEt: number; sumLim: number; limCount: number }
    > = {};
    rows.forEach((r) => {
      const k = getGroupKey(r, groupBy);
      if (!groups[k]) {
        groups[k] = { label: k, sumEt: 0, count: 0, maxEt: 0, minEt: Infinity, sumLim: 0, limCount: 0 };
      }
      groups[k].sumEt += r.effectiveThickness;
      groups[k].count++;
      if (r.effectiveThickness > groups[k].maxEt) groups[k].maxEt = r.effectiveThickness;
      if (r.effectiveThickness < groups[k].minEt) groups[k].minEt = r.effectiveThickness;
      if (r.allowableLimit !== null) {
        groups[k].sumLim += r.allowableLimit;
        groups[k].limCount++;
      }
    });
    const data = Object.values(groups)
      .map((g) => ({
        label: g.label,
        avgEffective: Math.round((g.sumEt / g.count) * 10) / 10,
        maxEffective: Math.round(g.maxEt * 10) / 10,
        minEffective: g.minEt === Infinity ? 0 : Math.round(g.minEt * 10) / 10,
        designLimit: g.limCount > 0 ? Math.round((g.sumLim / g.limCount) * 10) / 10 : 0,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const records: DrillDownItem[] = rows.map((r) => {
      const lim = r.allowableLimit;
      const exceeds = lim !== null && r.effectiveThickness > lim;
      return {
        structure: r.structure,
        field: r.field,
        componentQid: r.component,
        metric: `Effective: ${r.effectiveThickness} mm${lim !== null ? ` / Limit: ${lim} mm` : ""} (${r.mode}, ${r.zone})`,
        priority: exceeds ? "P2" : "Normal",
        status: lim !== null ? (exceeds ? `Exceeds ${lim}mm` : "Within Limit") : "Recorded",
        date: r.date,
      };
    });
    return { data, records };
  }

  // scour
  const filtered = applyFilters(datasets.scour);
  const rows = options.latestOnly ? filterLatestPerStructure(filtered) : filtered;
  const groups: Record<string, { label: string; sum: number; count: number; maxDepth: number }> = {};
  rows.forEach((r) => {
    const k = getGroupKey(r, groupBy);
    if (!groups[k]) groups[k] = { label: k, sum: 0, count: 0, maxDepth: 0 };
    groups[k].sum += r.depth;
    groups[k].count++;
    if (r.depth > groups[k].maxDepth) groups[k].maxDepth = r.depth;
  });
  const data = Object.values(groups)
    .map((g) => ({
      label: g.label,
      avgScour: Math.round((g.sum / g.count) * 100) / 100,
      maxScour: Math.round(g.maxDepth * 100) / 100,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const records: DrillDownItem[] = rows.map((r) => ({
    structure: r.structure,
    field: r.field,
    componentQid: r.component,
    metric: `Scour: ${r.depth} (${r.location})`,
    priority: r.depth > 1.5 ? "P2" : "Normal",
    status: "Recorded",
    date: r.date,
  }));
  return { data, records };
}

export async function loadNormalizedAnalytics(
  supabase: any,
  companyId: string,
  scopeType: string,
  scopeValue: string,
  jobpackStructureId?: string
) {
  let strIds: number[] = [];
  if (companyId) {
    const [{ data: structRes }, { data: platRes }, { data: pipeRes }] = await Promise.all([
      supabase.from("structure").select("str_id").eq("company_id", companyId),
      supabase.from("platform").select("plat_id").eq("company_id", companyId),
      supabase.from("u_pipeline").select("pipe_id").eq("company_id", companyId),
    ]);
    strIds = Array.from(
      new Set([
        ...(structRes?.map((s: any) => Number(s.str_id)) || []),
        ...(platRes?.map((p: any) => Number(p.plat_id)) || []),
        ...(pipeRes?.map((pl: any) => Number(pl.pipe_id)) || []),
      ])
    ).filter((n) => !isNaN(n) && n > 0);
  }

  let allStructures: any[] = [];
  if (!companyId || strIds.length > 0) {
    let structQuery = supabase
      .from("v_smart_query_structures")
      .select("id, str_type, title, pfield, ptype, depth, an_qty");
    if (strIds.length > 0) {
      structQuery = structQuery.in("id", strIds);
    }
    const { data: structuresData } = await structQuery;
    allStructures = structuresData || [];
  }

  const { data: allJobpacksData, count: jobpackCount } = await supabase
    .from("jobpack")
    .select("id, name, status, mgi_profile_id, metadata", { count: "exact" })
    .eq("company_id", companyId)
    .order("id", { ascending: false })
    .limit(1000);

  const allJobpacks: any[] = allJobpacksData || [];
  const structureMap = new Map<number, any>();
  allStructures.forEach((s) => structureMap.set(Number(s.id), s));

  const distinctFields = Array.from(
    new Set(allStructures.map((s) => (s.pfield ? String(s.pfield).trim() : "")).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  let filteredStructures = allStructures;
  let jobpackStructures: any[] = [];
  const requestedJobpackId =
    scopeType === "jobpack" && scopeValue && scopeValue !== "ALL" ? Number(scopeValue) : null;
  const selectedJp = requestedJobpackId
    ? allJobpacks.find((jp: any) => Number(jp.id) === requestedJobpackId) || null
    : null;
  // Enforce tenant ownership: only allow querying a jobpack that belongs to this companyId
  const selectedJobpackId = selectedJp ? Number(selectedJp.id) : null;

  if (scopeType === "field" && scopeValue && scopeValue !== "ALL") {
    filteredStructures = allStructures.filter(
      (s) => String(s.pfield || "").trim().toLowerCase() === scopeValue.trim().toLowerCase()
    );
  } else if (scopeType === "structure" && scopeValue && scopeValue !== "ALL") {
    filteredStructures = allStructures.filter((s) => String(s.id) === String(scopeValue));
  } else if (scopeType === "jobpack" && selectedJobpackId && selectedJp) {
    const metaStructIds: number[] = [];
    const rawMetaStructs = selectedJp?.metadata?.structures || selectedJp?.metadata?.structure_list || [];
    if (Array.isArray(rawMetaStructs)) {
      rawMetaStructs.forEach((s: any) => {
        const rawId = s?.id || s?.structure_id || s?.platform_id || s?.pipe_id || s?.str_id || s?.plat_id;
        if (rawId != null) {
          const num = Number(String(rawId).replace(/^(platform|pipeline)-/i, ""));
          if (!isNaN(num) && num > 0) metaStructIds.push(num);
        }
      });
    }
    const directMetaId =
      selectedJp?.metadata?.structure_id ||
      selectedJp?.metadata?.platform_id ||
      selectedJp?.metadata?.pipe_id ||
      selectedJp?.metadata?.plat_id ||
      selectedJp?.metadata?.str_id;
    if (directMetaId != null) {
      const num = Number(String(directMetaId).replace(/^(platform|pipeline)-/i, ""));
      if (!isNaN(num) && num > 0) metaStructIds.push(num);
    }

    const [{ data: sowRows }, { data: jpRecStructs }, { data: diveStructs }, { data: rovStructs }] =
      await Promise.all([
        supabase.from("u_sow").select("structure_id").eq("jobpack_id", selectedJobpackId),
        supabase
          .from("insp_records")
          .select("structure_id")
          .eq("jobpack_id", selectedJobpackId)
          .limit(1000),
        supabase
          .from("insp_dive_jobs")
          .select("structure_id")
          .eq("jobpack_id", selectedJobpackId)
          .limit(500),
        supabase
          .from("insp_rov_jobs")
          .select("structure_id")
          .eq("jobpack_id", selectedJobpackId)
          .limit(500),
      ]);
    const jpStructIds = new Set<number>([
      ...metaStructIds,
      ...(sowRows?.map((r: any) => Number(r.structure_id)) || []),
      ...(jpRecStructs?.map((r: any) => Number(r.structure_id)) || []),
      ...(diveStructs?.map((r: any) => Number(r.structure_id)) || []),
      ...(rovStructs?.map((r: any) => Number(r.structure_id)) || []),
    ]);
    jobpackStructures = allStructures.filter((s) => jpStructIds.has(Number(s.id)));
    if (jobpackStructureId && jobpackStructureId !== "ALL") {
      filteredStructures = jobpackStructures.filter((s) => String(s.id) === String(jobpackStructureId));
    } else {
      filteredStructures = jobpackStructures;
    }
  } else if (scopeType === "jobpack") {
    // Requested jobpack not found or not owned by tenant
    filteredStructures = [];
  }

  const targetIds = filteredStructures.map((s) => Number(s.id)).filter((n) => !isNaN(n));

  if (targetIds.length === 0 && !selectedJobpackId) {
    return {
      allStructures,
      allJobpacks,
      jobpackStructures,
      distinctFields,
      filteredStructures,
      totalComponents: 0,
      activeCampaigns: jobpackCount ?? allJobpacks.length,
      inspectedComponents: 0,
      completedRecords: 0,
      totalInspRecords: 0,
      defaultActiveMgiProfile: null as MGIProfile | null,
      cpCriteria: { minMv: -1150, maxMv: -800, procedureName: null as string | null },
      datasets: {
        anomalies: [] as NormalizedAnomalyPoint[],
        cp: [] as NormalizedCpPoint[],
        anode: [] as NormalizedAnodePoint[],
        mgi: [] as NormalizedMgiPoint[],
        scour: [] as NormalizedScourPoint[],
        fmd: [] as NormalizedFmdPoint[],
        utwt: [] as NormalizedUtwtPoint[],
      },
    };
  }

  const [compCountRes, inspRes, anomRes, mgiProfilesRes, dcProcsRes, dcRulesRes] = await Promise.all([
    targetIds.length > 0
      ? supabase
          .from("structure_components")
          .select("id", { count: "exact", head: true })
          .in("structure_id", targetIds)
      : Promise.resolve({ count: 0 }),
    fetchAllPaginated((from, to) => {
      let q = supabase
        .from("insp_records")
        .select(
          `
          insp_id, structure_id, component_id, component_type, has_anomaly, status,
          inspection_date, cr_date, inspection_type_code, elevation, inspection_data, jobpack_id,
          structure_components:component_id!left(q_id, code)
        `
        );
      if (selectedJobpackId) q = q.eq("jobpack_id", selectedJobpackId);
      if (targetIds.length > 0) q = q.in("structure_id", targetIds);
      return q.order("insp_id", { ascending: true }).range(from, to);
    }),
    fetchAllPaginated((from, to) => {
      let q = supabase
        .from("insp_anomalies")
        .select(
          `
          anomaly_id, anomaly_ref_no, status, is_rectified, priority_code,
          defect_description, record_category, cr_date,
          inspection:insp_records!inner(
            structure_id, component_id, elevation, inspection_date, jobpack_id,
            structure_components:component_id!left(q_id)
          )
        `
        );
      if (selectedJobpackId) q = q.eq("inspection.jobpack_id", selectedJobpackId);
      if (targetIds.length > 0) q = q.in("inspection.structure_id", targetIds);
      return q.order("anomaly_id", { ascending: true }).range(from, to);
    }),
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

  // Resolve active CP Defect Criteria (min / over-protection & max / under-protection)
  let cpMinAllowableMv = -1150;
  let cpMaxAllowableMv = -800;
  let cpProcedureName: string | null = null;
  try {
    const procs = dcProcsRes.data || [];
    const activeProcs = procs.filter((p: any) => p.status === "active");
    const targetProcIds =
      activeProcs.length > 0
        ? new Set(activeProcs.map((p: any) => p.id))
        : new Set(procs.map((p: any) => p.id));
    cpProcedureName = activeProcs[0]?.procedure_name || procs[0]?.procedure_name || null;

    const rules = (dcRulesRes.data || []).filter(
      (r: any) => targetProcIds.size === 0 || targetProcIds.has(r.procedure_id)
    );
    const cpRules = rules.filter(
      (r: any) =>
        String(r.defect_code_id || "").toUpperCase() === "CP" ||
        String(r.field_name || "").toLowerCase().includes("cp")
    );
    const overRule =
      cpRules.find(
        (r: any) =>
          (r.threshold_operator === "<" ||
            String(r.defect_type_id || "").toUpperCase().includes("CPOP")) &&
          r.threshold_value != null &&
          Number(r.threshold_value) <= -900
      ) || cpRules.find((r: any) => r.threshold_value != null && Number(r.threshold_value) <= -1000);
    if (overRule && !isNaN(Number(overRule.threshold_value))) {
      cpMinAllowableMv = Number(overRule.threshold_value);
    }

    const nominalRule = cpRules.find(
      (r: any) =>
        (r.threshold_operator === ">" ||
          String(r.defect_type_id || "").toUpperCase().includes("CPUP")) &&
        r.threshold_value != null &&
        Number(r.threshold_value) >= -900 &&
        Number(r.threshold_value) <= -750
    );
    if (nominalRule && !isNaN(Number(nominalRule.threshold_value))) {
      const tv = Number(nominalRule.threshold_value);
      cpMaxAllowableMv = tv === -799 ? -800 : tv;
    }
  } catch {
    // fallback to ISO defaults (-1150 to -800 mV)
  }

  const totalComponents = compCountRes.count ?? 0;
  const inspRecords: any[] = inspRes.data || [];
  const rawAnomalies: any[] = (anomRes.data || []).filter((a: any) => {
    const cat = String(a.record_category || "").toUpperCase();
    return !cat || cat === "ANOMALY";
  });
  const activeCampaigns = selectedJobpackId ? 1 : jobpackCount ?? allJobpacks.length;

  const allMgiProfiles: MGIProfile[] = (mgiProfilesRes.data || []).filter(
    (p: any) => p.is_archived !== true
  );
  const mgiProfileById = new Map<number, MGIProfile>();
  allMgiProfiles.forEach((p) => mgiProfileById.set(Number(p.id), p));
  const jobpackMgiMap = new Map<number, number>();
  allJobpacks.forEach((jp: any) => {
    if (jp.mgi_profile_id) jobpackMgiMap.set(Number(jp.id), Number(jp.mgi_profile_id));
  });
  const activeMgiProfiles = allMgiProfiles.filter((p) => p.is_active);
  const defaultActiveMgiProfile =
    activeMgiProfiles.find((p) => !p.is_job_specific) || activeMgiProfiles[0] || allMgiProfiles[0] || null;

  const distinctInspectedComps = new Set(
    inspRecords
      .map((r) => r.component_id || r.structure_components?.q_id || r.inspection_data?.component_qid)
      .filter((v) => v != null && v !== "" && v !== "-")
  );

  const completedRecords = inspRecords.filter(
    (r) => String(r.status || "").toUpperCase() === "COMPLETED"
  ).length;

  const cp: NormalizedCpPoint[] = [];
  const anode: NormalizedAnodePoint[] = [];
  const scour: NormalizedScourPoint[] = [];
  const fmd: NormalizedFmdPoint[] = [];
  const utwt: NormalizedUtwtPoint[] = [];
  const mgiConsolidated = new Map<string, NormalizedMgiPoint>();

  inspRecords.forEach((r) => {
    const d = r.inspection_data || {};
    const st = structureMap.get(Number(r.structure_id));
    const field = st?.pfield ? String(st.pfield).trim() : "Unassigned";
    const structure = st?.title || `Structure ${r.structure_id}`;
    const component = r.structure_components?.q_id || d.component_qid || d.q_id || "-";
    const rawElev = r.elevation ?? d.elevation ?? d.water_depth;
    const zone = classifyElevationZone(rawElev);
    const dp = extractDateParts(r.inspection_date || r.cr_date);
    const year = dp?.year || "Unknown";
    const yearMonth = dp?.yearMonth || "Unknown";
    const date = dp?.date || "-";

    // CP (includes main CP, clock-position CP, anode CP, FG CP, and additional CP repeater readings)
    const cpReadings = extractAllCpReadings(d);
    if (cpReadings.length > 0 && dp) {
      cpReadings.forEach((cItem) => {
        cp.push({
          field,
          structureId: Number(r.structure_id),
          structure,
          zone,
          component,
          year,
          yearMonth,
          date,
          cp: cItem.cp,
          source: cItem.label,
        });
      });
    }

    // Anode
    const dep = parseNumeric(
      d.anode_depletion_percent ?? d.anode_depletion ?? d.depletion ?? d.depletion_percent
    );
    if (dep !== null) {
      anode.push({
        field,
        structureId: Number(r.structure_id),
        structure,
        zone,
        component,
        year,
        date,
        depletion: dep,
      });
    }

    // Scour
    const scourDepth = parseNumeric(d.scour_depth ?? d.scour);
    if (scourDepth !== null && dp) {
      scour.push({
        field,
        structureId: Number(r.structure_id),
        structure,
        zone,
        component,
        year,
        yearMonth,
        date,
        depth: scourDepth,
        location: d.scour_location || "Mudline",
      });
    }

    // FMD (Flooded Member Detection)
    const inspCode = String(r.inspection_type_code || "").toUpperCase();
    const rawFmd = d.fmd_status ?? d.flooded_status ?? d.member_status ?? d.fmd_result ?? d.flooded ?? d.fmd;
    if (inspCode === "FMD" || inspCode === "RFMD" || inspCode === "DFMD" || rawFmd != null) {
      if (rawFmd != null && String(rawFmd).trim() !== "") {
        const s = String(rawFmd).trim().toUpperCase();
        const isFlooded = s === "FLOODED" || s === "WET" || s === "YES" || s === "TRUE" || s === "1";
        fmd.push({
          field,
          structureId: Number(r.structure_id),
          structure,
          zone,
          component,
          year,
          date,
          isFlooded,
          statusText: String(rawFmd).trim(),
        });
      }
    }

    // UT Wall Thickness (UTWT / RUTWT / SZONE)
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
          ? Math.round((utReadings.reduce((a, b) => a + b, 0) / utReadings.length) * 10) / 10
          : directMinUt!);
      const minThickness =
        directMinUt ??
        (utReadings.length > 0 ? Math.min(...utReadings) : avgThickness);
      const nominal = parseNumeric(d.nominal_thickness ?? d.wall_thk);
      const rawLoss = parseNumeric(d["%_wall_thickness_loss"] ?? d.wall_thickness_loss_percent);
      const lossPercent =
        rawLoss !== null
          ? rawLoss
          : nominal && nominal > 0
            ? Math.max(0, Math.round(((nominal - minThickness) / nominal) * 1000) / 10)
            : null;
      utwt.push({
        field,
        structureId: Number(r.structure_id),
        structure,
        zone,
        component,
        year,
        date,
        nominal,
        avgThickness: Math.round(avgThickness * 10) / 10,
        minThickness: Math.round(minThickness * 10) / 10,
        lossPercent,
      });
    }

    // MGI (RMGI & MGROW)
    const mgiRes = computeMgiEffectiveThickness(r);
    if (mgiRes) {
      const elevNum = parseNumeric(rawElev);
      const roundedElev = elevNum !== null ? Math.round(elevNum * 10) / 10 : null;
      const recProfId = Number(d._mgi_profile_id || d.mgi_profile_id || d.profile_id) || null;
      const jpProfId = r.jobpack_id ? jobpackMgiMap.get(Number(r.jobpack_id)) || null : null;
      const resolvedProf =
        (recProfId && mgiProfileById.get(recProfId)) ||
        (jpProfId && mgiProfileById.get(jpProfId)) ||
        defaultActiveMgiProfile;

      const waterDepth = parseNumeric(st?.depth ?? d.water_depth) ?? 100;
      let allowableLimit: number | null = null;
      if (resolvedProf?.thresholds && resolvedProf.thresholds.length > 0) {
        const interp = calculateInterpolatedMgiThreshold(
          elevNum !== null ? Math.abs(elevNum) : 0,
          waterDepth,
          resolvedProf.thresholds
        );
        if (interp !== null) allowableLimit = Math.round(interp * 10) / 10;
      }
      if (allowableLimit === null) {
        const rawLim = parseNumeric(
          d.max_allowable_thickness ?? d.max_allow ?? d.mgi_max_allowable_thickness ?? d.allowable_thickness
        );
        if (rawLim !== null) allowableLimit = Math.round(rawLim * 10) / 10;
      }

      const dedupeKey =
        mgiRes.mode === "RMGI (ROV)" && roundedElev !== null
          ? `${r.structure_id}_${component}_${roundedElev}_${year}`
          : `${r.insp_id}`;

      const existing = mgiConsolidated.get(dedupeKey);
      if (existing) {
        existing.effectiveThickness = Math.max(existing.effectiveThickness, mgiRes.effectiveThickness);
        if (existing.allowableLimit === null && allowableLimit !== null) {
          existing.allowableLimit = allowableLimit;
        }
      } else {
        mgiConsolidated.set(dedupeKey, {
          field,
          structureId: Number(r.structure_id),
          structure,
          zone,
          component,
          year,
          date,
          effectiveThickness: mgiRes.effectiveThickness,
          allowableLimit,
          mode: mgiRes.mode,
        });
      }
    }
  });

  const anomalies: NormalizedAnomalyPoint[] = rawAnomalies.map((a) => {
    const sId = Number(a.inspection?.structure_id || 0);
    const st = structureMap.get(sId);
    const field = st?.pfield ? String(st.pfield).trim() : "Unassigned";
    const structure = st?.title || `Structure ${sId || "-"}`;
    const component = a.inspection?.structure_components?.q_id || "-";
    const zone = classifyElevationZone(a.inspection?.elevation);
    const dp = extractDateParts(a.inspection?.inspection_date || a.cr_date);
    const isClosed = Boolean(a.is_rectified || String(a.status || "").toUpperCase() === "CLOSED");
    const p = String(a.priority_code || "P3").toUpperCase();
    const isCritical = !isClosed && (p === "P1" || p === "1" || p.includes("CRIT") || p.includes("HIGH"));

    return {
      field,
      structureId: sId,
      structure,
      zone,
      component,
      year: dp?.year || "Unknown",
      date: dp?.date || "-",
      isClosed,
      isCritical,
      refNo: a.anomaly_ref_no || "ANOM",
      description: a.defect_description || "Defect recorded",
      priority: a.priority_code || "P3",
      status: isClosed ? "CLOSED" : a.status || "OPEN",
    };
  });

  return {
    allStructures,
    allJobpacks,
    jobpackStructures,
    distinctFields,
    filteredStructures,
    totalComponents,
    activeCampaigns,
    inspectedComponents: distinctInspectedComps.size,
    completedRecords,
    totalInspRecords: inspRecords.length,
    defaultActiveMgiProfile,
    cpCriteria: {
      minMv: cpMinAllowableMv,
      maxMv: cpMaxAllowableMv,
      procedureName: cpProcedureName,
    },
    datasets: {
      anomalies,
      cp,
      anode,
      mgi: Array.from(mgiConsolidated.values()),
      scour,
      fmd,
      utwt,
    },
  };
}
