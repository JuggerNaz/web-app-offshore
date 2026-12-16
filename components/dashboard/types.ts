export type ScopeType = "region" | "field" | "structure";

export type ChartStyle = "bar" | "stacked" | "line" | "area";

export interface StructureOption {
  id: number | string;
  title: string;
  pfield: string;
  str_type: string;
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
  };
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
    anomalyTrend: Array<{ year: string; closed: number; open: number; total: number }>;
    anodeTrend: Array<{ zone: string; avgDepletion: number; missingCount: number; sampleCount: number }>;
    cpTrend: Array<{ year: string; avgCp: number; threshold: number; outOfSpec: number; sampleCount: number }>;
    marineGrowthTrend: Array<{ zone: string; avgSoft: number; avgHard: number; maxThickness: number; designLimit: number }>;
    scourTrend: Array<{ year: string; avgScour: number; maxScour: number; sampleCount: number }>;
  };
  drillDown: {
    anomalies: DrillDownItem[];
    cpReadings: DrillDownItem[];
    anodeReadings: DrillDownItem[];
    marineGrowth: DrillDownItem[];
    scour: DrillDownItem[];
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
