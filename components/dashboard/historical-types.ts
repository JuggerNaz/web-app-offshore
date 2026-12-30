export type HistoricalAssetType = "all" | "platform" | "pipeline";

export type DeteriorationStatus = "Deteriorating" | "Watch" | "Stable" | "Improving";

export interface HistoricalStructureOption {
  id: number;
  title: string;
  pfield: string;
  str_type: string;
  depth?: number | null;
}

export interface CampaignOption {
  key: string; // e.g. "jp:42" or "yr:2024"
  kind: "jobpack" | "year";
  jobpackId: number | null;
  name: string;
  year: string;
  label: string;
  status: string;
  vessel: string | null;
  recordCount: number;
  firstDate: string | null;
  lastDate: string | null;
}

export interface CampaignComparisonItem {
  key: string;
  label: string;
  jobpackId: number | null;
  jobpackName: string;
  year: string;
  status: string;
  vessel: string | null;
  firstDate: string | null;
  lastDate: string | null;
  progress: {
    totalQids: number;
    completedQids: number;
    incompleteQids: number;
    completionRate: number;
    totalRecords: number;
    completedRecords: number;
  };
  anomalies: {
    newCount: number;
    existingCount: number;
    recurringCount: number;
    rectifiedCount: number;
    closedCount: number;
    openTotal: number;
    p1: number;
    p2: number;
    p3: number;
    total: number;
  };
  metrics: {
    cp: { avg: number | null; worst: number | null; outOfSpec: number; count: number };
    anode: { avgDepletion: number | null; maxDepletion: number | null; count: number };
    mgi: { avgEffective: number | null; maxEffective: number | null; designLimit: number | null; count: number };
    scour: { avgDepth: number | null; maxDepth: number | null; count: number };
    fmd: { dry: number; flooded: number; total: number };
    utwt: {
      nominal: number | null;
      avgThickness: number | null;
      minThickness: number | null;
      lossPercent: number | null;
      count: number;
    };
  };
}

export interface DeteriorationIndicatorItem {
  id: string;
  task: string;
  criteria: string;
  baselineLabel: string;
  latestLabel: string;
  deltaLabel: string;
  status: DeteriorationStatus;
  note: string;
  appliesTo: "all" | "platform";
}

export interface HistoricalComparisonResponse {
  structures: HistoricalStructureOption[];
  selectedStructure: HistoricalStructureOption | null;
  availableCampaigns: CampaignOption[];
  selectedKeys: string[];
  campaigns: CampaignComparisonItem[];
  deterioration: DeteriorationIndicatorItem[];
  criteria: {
    cpMinMv: number;
    cpMaxMv: number;
    cpProcedureName: string | null;
    mgiProfileName: string | null;
    anodeDepletionLimit: number;
    scourLimitMeters: number;
    utwtMaxLossPercent: number;
  };
}
