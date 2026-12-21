export type ScopeType = "region" | "field" | "structure" | "jobpack";

export type ChartStyle = "bar" | "stacked" | "line" | "area";

export type ChartType =
  | "anomaly"
  | "anomalyPriority"
  | "cp"
  | "anode"
  | "mgi"
  | "scour"
  | "fmd"
  | "utwt";

export type GroupByDimension = "field" | "structure" | "zone" | "component" | "year";

export interface DrillBreadcrumb {
  dimension: GroupByDimension;
  value: string;
}

export interface StructureOption {
  id: number | string;
  title: string;
  pfield: string;
  str_type: string;
}

export interface JobpackOption {
  id: number | string;
  name: string;
  status?: string;
}

export interface DrillDownItem {
  structure: string;
  field: string;
  componentQid: string;
  metric: string;
  priority: string;
  status: string;
  date: string;
}

export interface AnalyticsResponse {
  scopes: {
    fields: string[];
    structures: StructureOption[];
    jobpacks?: JobpackOption[];
    jobpackStructures?: StructureOption[];
  };
  mgiProfileName?: string | null;
  cpCriteria?: {
    minMv: number;
    maxMv: number;
    procedureName?: string | null;
  };
  selectedStructureType?: string | null;
  kpis: {
    integrityIndex: number;
    inspectedComponents: number;
    totalComponents: number;
    openAnomalies: number;
    criticalAnomalies: number;
    closedAnomalies: number;
    sowCompletion: number;
    activeCampaigns: number;
    structureCount: number;
  };
  charts: {
    anomalyTrend: Array<{ label: string; closed: number; open: number; p1: number; total: number }>;
    anomalyPriority: Array<{ label: string; p1: number; p2: number; p3: number }>;
    anodeTrend: Array<{ label: string; avgDepletion: number; maxDepletion: number; missingCount: number }>;
    cpTrend: Array<{ label: string; avgCp: number; worstCp: number; outOfSpec: number }>;
    marineGrowthTrend: Array<{ label: string; avgEffective: number; maxEffective: number; minEffective: number; designLimit: number }>;
    scourTrend: Array<{ label: string; avgScour: number; maxScour: number }>;
    fmdTrend: Array<{ label: string; dry: number; flooded: number }>;
    utwtTrend: Array<{ label: string; nominal: number; avgThickness: number; minThickness: number; lossPercent: number }>;
  };
  drillDown: {
    anomalies: DrillDownItem[];
    cpReadings: DrillDownItem[];
    anodeReadings: DrillDownItem[];
    marineGrowth: DrillDownItem[];
    scour: DrillDownItem[];
    fmdReadings: DrillDownItem[];
    utwtReadings: DrillDownItem[];
  };
}

export interface PinnedSmartQueryWidget {
  id: string;
  queryId: string;
  title: string;
  category: string;
  groupByField: string;
  metricField: string;
  aggregation: "count" | "avg" | "sum" | "max";
  chartStyle: "bar" | "line" | "area";
}
