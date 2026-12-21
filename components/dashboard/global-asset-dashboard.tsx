"use client";

import * as React from "react";
import {
  LayoutDashboard,
  ShieldCheck,
  Activity,
  AlertTriangle,
  ClipboardCheck,
  Download,
  Sparkles,
  Star,
  Loader2,
  Search,
  RefreshCw,
  LayoutGrid,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { useUserProfile } from "@/components/user-profile-provider";
import { exportQueryResults } from "@/utils/smart-query-export";
import { AnalyticsChartCard } from "./analytics-chart-card";
import { SearchableSelect } from "./searchable-select";
import { SmartQueryWidgetModal } from "./smart-query-widget-modal";
import { SmartQueryChartWidget } from "./smart-query-chart-widget";
import type {
  AnalyticsResponse,
  ChartType,
  DrillBreadcrumb,
  DrillDownItem,
  GroupByDimension,
  PinnedSmartQueryWidget,
  ScopeType,
} from "./types";

interface ChartDrillState {
  groupBy: GroupByDimension;
  breadcrumbs: DrillBreadcrumb[];
  data: any[];
  records: DrillDownItem[];
  loading: boolean;
}

interface ChartCatalogItem {
  id: ChartType;
  label: string;
  description: string;
  appliesTo: "All" | "Platform" | "Pipeline";
}

const CHART_CATALOG: ChartCatalogItem[] = [
  { id: "anomaly", label: "Anomaly Closure Trend", description: "Rectified vs Open anomalies", appliesTo: "All" },
  { id: "anomalyPriority", label: "Anomaly Priority Breakdown", description: "Open anomalies by P1 / P2 / P3", appliesTo: "All" },
  { id: "cp", label: "CP Potential Trend (mV)", description: "Avg & Worst-Case CP vs -800 mV", appliesTo: "All" },
  { id: "anode", label: "Anode Depletion", description: "Depletion % & missing anodes", appliesTo: "All" },
  { id: "mgi", label: "Marine Growth (MGI)", description: "RMGI & MGROW effective thickness", appliesTo: "Platform" },
  { id: "scour", label: "Scour Depth & Exposure", description: "Avg & max seabed scour depth", appliesTo: "All" },
  { id: "fmd", label: "Flooded Member Detection (FMD)", description: "Dry vs Flooded structural members", appliesTo: "Platform" },
  { id: "utwt", label: "UT Wall Thickness & Loss", description: "Nominal vs Min/Avg wall thickness", appliesTo: "All" },
];

const DEFAULT_VISIBLE_CHARTS: ChartType[] = [
  "anomaly",
  "anomalyPriority",
  "cp",
  "anode",
  "mgi",
  "scour",
  "fmd",
  "utwt",
];

function getDefaultGroupBy(
  chartType: ChartType,
  scopeType: ScopeType,
  jobpackMultiStruct = false
): GroupByDimension {
  if (scopeType === "region") return "field";
  if (scopeType === "field" || (scopeType === "jobpack" && jobpackMultiStruct)) return "structure";
  if (chartType === "anomaly" || chartType === "cp" || chartType === "scour") return "year";
  return "zone";
}

function getNextDrillDimension(
  current: GroupByDimension,
  chartType: ChartType
): GroupByDimension | null {
  if (current === "field") return "structure";
  if (current === "structure") {
    return chartType === "anomaly" || chartType === "cp" || chartType === "scour"
      ? "year"
      : "zone";
  }
  if (current === "zone" || current === "year") return "component";
  return null;
}

function getAllowedGroupBy(
  scopeType: ScopeType,
  breadcrumbs: DrillBreadcrumb[],
  jobpackSingleStruct = false
): GroupByDimension[] {
  const hasStructure =
    scopeType === "structure" ||
    (scopeType === "jobpack" && jobpackSingleStruct) ||
    breadcrumbs.some((b) => b.dimension === "structure");
  const hasField =
    scopeType === "field" ||
    scopeType === "jobpack" ||
    breadcrumbs.some((b) => b.dimension === "field");
  if (hasStructure) return ["zone", "year", "component"];
  if (hasField) return ["structure", "zone", "year", "component"];
  return ["field", "structure", "zone", "year", "component"];
}

export function GlobalAssetDashboard() {
  const { profile: user, activeCompanyId } = useUserProfile();
  const storageSuffix = `${user?.id || "anon"}_${activeCompanyId || "default"}`;
  const defaultScopeKey = `asset_analytics_default_${storageSuffix}`;
  const widgetsStorageKey = `asset_analytics_widgets_${storageSuffix}`;
  const visibleChartsKey = `asset_analytics_visible_${storageSuffix}`;

  const [scopeType, setScopeType] = React.useState<ScopeType>("region");
  const [scopeValue, setScopeValue] = React.useState<string>("ALL");
  const [jobpackStructureId, setJobpackStructureId] = React.useState<string>("ALL");
  const [latestOnly, setLatestOnly] = React.useState<boolean>(true);
  const [prefsLoaded, setPrefsLoaded] = React.useState(false);

  const [data, setData] = React.useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  const [visibleCharts, setVisibleCharts] = React.useState<ChartType[]>(DEFAULT_VISIBLE_CHARTS);
  const [selectedChartId, setSelectedChartId] = React.useState<ChartType | null>(null);
  const [manageChartsOpen, setManageChartsOpen] = React.useState(false);

  const [chartStates, setChartStates] = React.useState<Record<ChartType, ChartDrillState>>({
    anomaly: { groupBy: "field", breadcrumbs: [], data: [], records: [], loading: false },
    anomalyPriority: { groupBy: "field", breadcrumbs: [], data: [], records: [], loading: false },
    cp: { groupBy: "field", breadcrumbs: [], data: [], records: [], loading: false },
    anode: { groupBy: "field", breadcrumbs: [], data: [], records: [], loading: false },
    mgi: { groupBy: "field", breadcrumbs: [], data: [], records: [], loading: false },
    scour: { groupBy: "field", breadcrumbs: [], data: [], records: [], loading: false },
    fmd: { groupBy: "field", breadcrumbs: [], data: [], records: [], loading: false },
    utwt: { groupBy: "field", breadcrumbs: [], data: [], records: [], loading: false },
  });

  const [pinnedWidgets, setPinnedWidgets] = React.useState<PinnedSmartQueryWidget[]>([]);
  const [smartQueryModalOpen, setSmartQueryModalOpen] = React.useState(false);

  const [drillDownOpen, setDrillDownOpen] = React.useState(false);
  const [drillDownTitle, setDrillDownTitle] = React.useState("");
  const [drillDownRows, setDrillDownRows] = React.useState<DrillDownItem[]>([]);
  const [drillDownSearch, setDrillDownSearch] = React.useState("");

  React.useEffect(() => {
    try {
      const savedScope = localStorage.getItem(defaultScopeKey);
      if (savedScope) {
        const parsed = JSON.parse(savedScope);
        if (parsed.scopeType) setScopeType(parsed.scopeType);
        if (parsed.scopeValue) setScopeValue(parsed.scopeValue);
        if (parsed.jobpackStructureId) setJobpackStructureId(parsed.jobpackStructureId);
      }
      const savedWidgets = localStorage.getItem(widgetsStorageKey);
      if (savedWidgets) {
        const parsedW = JSON.parse(savedWidgets);
        if (Array.isArray(parsedW)) setPinnedWidgets(parsedW);
      }
      const savedVis = localStorage.getItem(visibleChartsKey);
      if (savedVis) {
        const parsedV = JSON.parse(savedVis);
        if (Array.isArray(parsedV)) setVisibleCharts(parsedV);
      }
    } catch {
      // ignore storage errors
    } finally {
      setPrefsLoaded(true);
    }
  }, [defaultScopeKey, widgetsStorageKey, visibleChartsKey]);

  const toggleChartVisibility = (chartId: ChartType) => {
    setVisibleCharts((prev) => {
      const exists = prev.includes(chartId);
      const next = exists ? prev.filter((id) => id !== chartId) : [...prev, chartId];
      try {
        localStorage.setItem(visibleChartsKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const fetchAnalytics = React.useCallback(
    async (sType: ScopeType, sVal: string, jpStructId: string, latest: boolean) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          scopeType: sType,
          scopeValue: sVal,
          jobpackStructureId: jpStructId,
          latestOnly: String(latest),
        });
        const res = await fetch(`/api/dashboard/analytics?${params.toString()}`);
        if (!res.ok) throw new Error("Failed to load analytics");
        const json: AnalyticsResponse = await res.json();
        setData(json);

        const jpMulti =
          sType === "jobpack" &&
          jpStructId === "ALL" &&
          (json.scopes.jobpackStructures?.length || 0) > 1;

        setChartStates({
          anomaly: {
            groupBy: getDefaultGroupBy("anomaly", sType, jpMulti),
            breadcrumbs: [],
            data: json.charts.anomalyTrend || [],
            records: json.drillDown.anomalies || [],
            loading: false,
          },
          anomalyPriority: {
            groupBy: getDefaultGroupBy("anomalyPriority", sType, jpMulti),
            breadcrumbs: [],
            data: json.charts.anomalyPriority || [],
            records: json.drillDown.anomalies || [],
            loading: false,
          },
          cp: {
            groupBy: getDefaultGroupBy("cp", sType, jpMulti),
            breadcrumbs: [],
            data: json.charts.cpTrend || [],
            records: json.drillDown.cpReadings || [],
            loading: false,
          },
          anode: {
            groupBy: getDefaultGroupBy("anode", sType, jpMulti),
            breadcrumbs: [],
            data: json.charts.anodeTrend || [],
            records: json.drillDown.anodeReadings || [],
            loading: false,
          },
          mgi: {
            groupBy: getDefaultGroupBy("mgi", sType, jpMulti),
            breadcrumbs: [],
            data: json.charts.marineGrowthTrend || [],
            records: json.drillDown.marineGrowth || [],
            loading: false,
          },
          scour: {
            groupBy: getDefaultGroupBy("scour", sType, jpMulti),
            breadcrumbs: [],
            data: json.charts.scourTrend || [],
            records: json.drillDown.scour || [],
            loading: false,
          },
          fmd: {
            groupBy: getDefaultGroupBy("fmd", sType, jpMulti),
            breadcrumbs: [],
            data: json.charts.fmdTrend || [],
            records: json.drillDown.fmdReadings || [],
            loading: false,
          },
          utwt: {
            groupBy: getDefaultGroupBy("utwt", sType, jpMulti),
            breadcrumbs: [],
            data: json.charts.utwtTrend || [],
            records: json.drillDown.utwtReadings || [],
            loading: false,
          },
        });
      } catch (err: any) {
        toast.error(err.message || "Could not load asset analytics");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  React.useEffect(() => {
    if (!prefsLoaded) return;
    fetchAnalytics(scopeType, scopeValue, jobpackStructureId, latestOnly);
  }, [prefsLoaded, scopeType, scopeValue, jobpackStructureId, latestOnly, fetchAnalytics]);

  const fetchChartLevel = async (
    chartType: ChartType,
    groupBy: GroupByDimension,
    breadcrumbs: DrillBreadcrumb[]
  ) => {
    setChartStates((prev) => ({
      ...prev,
      [chartType]: { ...prev[chartType], groupBy, breadcrumbs, loading: true },
    }));

    try {
      const params = new URLSearchParams({
        scopeType,
        scopeValue,
        jobpackStructureId,
        chartType,
        groupBy,
        latestOnly: String(latestOnly),
      });
      breadcrumbs.forEach((b) => {
        if (b.dimension === "field") params.set("fieldFilter", b.value);
        if (b.dimension === "structure") params.set("structureFilter", b.value);
        if (b.dimension === "zone") params.set("zoneFilter", b.value);
        if (b.dimension === "component") params.set("componentFilter", b.value);
        if (b.dimension === "year") params.set("yearFilter", b.value);
      });

      const res = await fetch(`/api/dashboard/analytics/drill?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load chart level");
      const json = await res.json();

      setChartStates((prev) => ({
        ...prev,
        [chartType]: {
          groupBy,
          breadcrumbs,
          data: json.data || [],
          records: json.records || [],
          loading: false,
        },
      }));
    } catch (err: any) {
      toast.error(err.message || "Drill-down failed");
      setChartStates((prev) => ({
        ...prev,
        [chartType]: { ...prev[chartType], loading: false },
      }));
    }
  };

  const handleChartItemClick = (chartType: ChartType, label: string) => {
    const cur = chartStates[chartType];
    const nextDim = getNextDrillDimension(cur.groupBy, chartType);
    const nextBreadcrumbs = [...cur.breadcrumbs, { dimension: cur.groupBy, value: label }];

    if (!nextDim) {
      const filteredRecords = cur.records.filter((r) => r.componentQid === label);
      openDrillDown(`${chartType.toUpperCase()} — ${label}`, filteredRecords.length > 0 ? filteredRecords : cur.records);
      return;
    }

    fetchChartLevel(chartType, nextDim, nextBreadcrumbs);
  };

  const handleChartBack = (chartType: ChartType) => {
    const cur = chartStates[chartType];
    if (cur.breadcrumbs.length === 0) return;
    const last = cur.breadcrumbs[cur.breadcrumbs.length - 1];
    const nextBreadcrumbs = cur.breadcrumbs.slice(0, -1);
    fetchChartLevel(chartType, last.dimension, nextBreadcrumbs);
  };

  const handleChartReset = (chartType: ChartType) => {
    const jpMulti =
      scopeType === "jobpack" &&
      jobpackStructureId === "ALL" &&
      (data?.scopes.jobpackStructures?.length || 0) > 1;
    const defaultDim = getDefaultGroupBy(chartType, scopeType, jpMulti);
    fetchChartLevel(chartType, defaultDim, []);
  };

  const handleChartGroupByChange = (chartType: ChartType, nextDim: GroupByDimension) => {
    const cur = chartStates[chartType];
    fetchChartLevel(chartType, nextDim, cur.breadcrumbs);
  };

  const handleScopeTypeChange = (nextType: ScopeType) => {
    setScopeType(nextType);
    setSelectedChartId(null);
    setJobpackStructureId("ALL");
    if (nextType === "region") {
      setScopeValue("ALL");
    } else if (nextType === "field") {
      const firstField = data?.scopes.fields[0] || "";
      setScopeValue(firstField);
    } else if (nextType === "structure") {
      const firstStruct = data?.scopes.structures[0]?.id;
      setScopeValue(firstStruct != null ? String(firstStruct) : "");
    } else if (nextType === "jobpack") {
      const firstJp = data?.scopes.jobpacks?.[0]?.id;
      setScopeValue(firstJp != null ? String(firstJp) : "");
    }
  };

  const handleSaveDefaultScope = () => {
    try {
      localStorage.setItem(
        defaultScopeKey,
        JSON.stringify({ scopeType, scopeValue, jobpackStructureId })
      );
      toast.success("Default dashboard selection saved for your next login.");
    } catch {
      toast.error("Failed to save default selection.");
    }
  };

  const handlePinWidget = (widget: PinnedSmartQueryWidget) => {
    setPinnedWidgets((prev) => {
      const next = [...prev, widget];
      try {
        localStorage.setItem(widgetsStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    toast.success(`Pinned "${widget.title}" to dashboard.`);
  };

  const handleRemoveWidget = (id: string) => {
    setPinnedWidgets((prev) => {
      const next = prev.filter((w) => w.id !== id);
      try {
        localStorage.setItem(widgetsStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const openDrillDown = (title: string, rows: DrillDownItem[]) => {
    setDrillDownTitle(title);
    setDrillDownRows(rows || []);
    setDrillDownSearch("");
    setDrillDownOpen(true);
  };

  const handleExportDashboard = (format: "xlsx" | "csv" | "json") => {
    if (!data) return;
    const rows = [
      ...chartStates.anomaly.records.map((r) => ({ category: "Anomaly", ...r })),
      ...chartStates.cp.records.map((r) => ({ category: "CP Reading", ...r })),
      ...chartStates.anode.records.map((r) => ({ category: "Anode Depletion", ...r })),
      ...chartStates.mgi.records.map((r) => ({ category: "Marine Growth", ...r })),
      ...chartStates.scour.records.map((r) => ({ category: "Scour", ...r })),
      ...chartStates.fmd.records.map((r) => ({ category: "FMD", ...r })),
      ...chartStates.utwt.records.map((r) => ({ category: "UT Wall Thickness", ...r })),
    ];
    exportQueryResults({
      filename: `global-asset-analytics-${scopeType}-${scopeValue || "all"}`,
      format,
      columns: [
        { key: "category", label: "Category" },
        { key: "structure", label: "Structure" },
        { key: "field", label: "Oil Field" },
        { key: "componentQid", label: "Component QID" },
        { key: "metric", label: "Metric / Finding" },
        { key: "priority", label: "Priority" },
        { key: "status", label: "Status" },
        { key: "date", label: "Date" },
      ],
      data: rows,
    });
    toast.success(
      format === "json"
        ? "Exported Power BI-ready JSON dataset."
        : `Exported dashboard data as ${format.toUpperCase()}.`
    );
  };

  const filteredDrillDown = React.useMemo(() => {
    if (!drillDownSearch.trim()) return drillDownRows;
    const q = drillDownSearch.toLowerCase();
    return drillDownRows.filter(
      (r) =>
        r.structure.toLowerCase().includes(q) ||
        r.field.toLowerCase().includes(q) ||
        r.componentQid.toLowerCase().includes(q) ||
        r.metric.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
    );
  }, [drillDownRows, drillDownSearch]);

  // Determine whether a chart is relevant to the selected structure type (e.g., hide FMD/MGI for Pipeline unless data exists)
  const isPipeline = data?.selectedStructureType === "pipeline";
  const jobpackSingleStruct =
    scopeType === "jobpack" &&
    (jobpackStructureId !== "ALL" || (data?.scopes.jobpackStructures?.length || 0) <= 1);
  const shouldShowChart = (id: ChartType) => {
    if (!visibleCharts.includes(id)) return false;
    if (isPipeline && (id === "fmd" || id === "mgi") && chartStates[id].data.length === 0) {
      return false;
    }
    return true;
  };

  const kpis = data?.kpis;

  return (
    <div className="flex-1 w-full flex flex-col overflow-y-auto overflow-x-hidden custom-scrollbar bg-slate-50/30 dark:bg-transparent animate-in fade-in duration-500">
      <div className="max-w-[1600px] mx-auto w-full p-4 sm:p-5 lg:p-6 space-y-4">
        {/* Top Command Header */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 dark:from-white dark:to-slate-300 text-white dark:text-slate-900 flex items-center justify-center shadow-md shrink-0">
                <LayoutDashboard className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.25em] text-slate-400">
                  <span>Offshore Asset Integrity</span>
                  <span className="h-1 w-1 rounded-full bg-blue-500" />
                  <span className="text-slate-700 dark:text-slate-200">Command Centre</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white uppercase leading-tight">
                  Global Asset Analytics
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setManageChartsOpen(true)}
                className="h-8 px-3 text-xs font-bold gap-1.5"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Manage Charts ({visibleCharts.length + pinnedWidgets.length})
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={() => setSmartQueryModalOpen(true)}
                className="h-8 px-3 text-xs font-bold gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Add Chart (Smart Query)
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-8 px-3 text-xs font-bold gap-1.5">
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => handleExportDashboard("xlsx")}>
                    Excel Workbook (.xlsx)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleExportDashboard("csv")}>
                    CSV Table (.csv)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleExportDashboard("json")}>
                    Power BI Dataset (.json)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => fetchAnalytics(scopeType, scopeValue, jobpackStructureId, latestOnly)}
                disabled={loading}
                className="h-8 px-2 text-xs"
                title="Refresh live data"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>

          {/* Scope Selector Bar */}
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Scope:
              </span>
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                {(
                  [
                    { id: "region", label: "Region (All)" },
                    { id: "field", label: "Oil Field" },
                    { id: "structure", label: "Structure" },
                    { id: "jobpack", label: "Jobpack" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleScopeTypeChange(opt.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      scopeType === opt.id
                        ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {scopeType === "region" ? (
                <div className="px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Full Database ({kpis?.structureCount ?? data?.scopes.structures.length ?? 0} Structures)
                </div>
              ) : scopeType === "field" ? (
                <SearchableSelect
                  ariaLabel="Select Oil Field"
                  value={scopeValue}
                  onValueChange={setScopeValue}
                  placeholder="Select Oil Field..."
                  searchPlaceholder="Search oil field..."
                  options={(data?.scopes.fields || []).map((f) => ({ value: f, label: f }))}
                />
              ) : scopeType === "structure" ? (
                <SearchableSelect
                  ariaLabel="Select Structure"
                  value={scopeValue}
                  onValueChange={setScopeValue}
                  placeholder="Select Structure..."
                  searchPlaceholder="Search structure or field..."
                  options={(data?.scopes.structures || []).map((s) => ({
                    value: String(s.id),
                    label: `${s.title} (${s.pfield}) — ${s.str_type}`,
                  }))}
                />
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <SearchableSelect
                    ariaLabel="Select Jobpack"
                    value={scopeValue}
                    onValueChange={(val) => {
                      setScopeValue(val);
                      setJobpackStructureId("ALL");
                    }}
                    placeholder="Select Jobpack..."
                    searchPlaceholder="Search jobpack..."
                    options={(data?.scopes.jobpacks || []).map((jp) => ({
                      value: String(jp.id),
                      label: `${jp.name} (${jp.status || "OPEN"})`,
                    }))}
                  />

                  {(data?.scopes.jobpackStructures?.length || 0) > 1 && (
                    <SearchableSelect
                      ariaLabel="Select Structure in Jobpack"
                      value={jobpackStructureId}
                      onValueChange={setJobpackStructureId}
                      placeholder="All Structures"
                      searchPlaceholder="Search structure in jobpack..."
                      options={[
                        {
                          value: "ALL",
                          label: `All Structures (${data?.scopes.jobpackStructures?.length})`,
                        },
                        ...(data?.scopes.jobpackStructures || []).map((s) => ({
                          value: String(s.id),
                          label: `${s.title} (${s.str_type})`,
                        })),
                      ]}
                    />
                  )}
                </div>
              )}

              {scopeType !== "jobpack" && (
                <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => setLatestOnly(true)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      latestOnly ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    Latest Inspection
                  </button>
                  <button
                    type="button"
                    onClick={() => setLatestOnly(false)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      !latestOnly ? "bg-blue-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    All Years
                  </button>
                </div>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSaveDefaultScope}
              className="h-8 px-3 text-xs font-semibold gap-1.5 self-start lg:self-auto"
            >
              <Star className="w-3.5 h-3.5 text-amber-500" />
              Set as Login Default
            </Button>
          </div>
        </div>

        {/* Compact KPI Summary Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-center justify-between">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase bg-emerald-500/10 px-1.5 py-0.5 rounded">
                Live
              </span>
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
              {loading && !kpis ? "—" : `${kpis?.integrityIndex ?? 100}%`}
            </div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">Asset Integrity Index</div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title="Components meeting CP and anomaly thresholds">
              Components meeting CP &amp; anomaly thresholds
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-center justify-between">
              <Activity className="h-4 w-4 text-blue-500" />
              <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase bg-blue-500/10 px-1.5 py-0.5 rounded">
                Catalogue
              </span>
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
              {loading && !kpis
                ? "—"
                : `${(kpis?.inspectedComponents ?? 0).toLocaleString()} / ${(kpis?.totalComponents ?? 0).toLocaleString()}`}
            </div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">Inspected Components</div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Catalogue nodes with inspection records
            </p>
          </div>

          <div
            onClick={() => openDrillDown("Open & Closed Anomalies", chartStates.anomaly.records)}
            className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 space-y-1 cursor-pointer hover:border-amber-500/50"
          >
            <div className="flex items-center justify-between">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase bg-amber-500/10 px-1.5 py-0.5 rounded">
                Action
              </span>
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
              {loading && !kpis ? "—" : kpis?.openAnomalies ?? 0}{" "}
              <span className="text-xs font-bold text-red-500">({kpis?.criticalAnomalies ?? 0} Critical)</span>
            </div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">Open Anomalies (P1/P2)</div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Click to view unrectified anomalies</p>
          </div>

          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="flex items-center justify-between">
              <ClipboardCheck className="h-4 w-4 text-purple-500" />
              <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 uppercase bg-purple-500/10 px-1.5 py-0.5 rounded">
                Campaign
              </span>
            </div>
            <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
              {loading && !kpis ? "—" : `${kpis?.sowCompletion ?? 0}%`}
            </div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              SOW Coverage ({kpis?.activeCampaigns ?? 0} Jobpacks)
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Completion across active jobpacks
            </p>
          </div>
        </div>

        {/* All Charts Grid (Compact resting state -> Expand on select) */}
        {loading && !data ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pb-8">
            {[...Array(8)].map((_, i) => (
              <div
                key={i}
                className="h-[270px] rounded-2xl bg-slate-100 dark:bg-slate-900 animate-pulse border border-slate-200 dark:border-slate-800 flex items-center justify-center"
              >
                <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pb-8">
            {shouldShowChart("anomaly") && (
              <AnalyticsChartCard
                title="Anomaly Closure Trend"
                subtitle="Rectified vs Open anomalies"
                data={chartStates.anomaly.data}
                xKey="label"
                defaultStyle="stacked"
                allowedStyles={["stacked", "bar", "line", "area"]}
                series={[
                  { key: "closed", label: "Rectified", color: "#10b981", stackId: "anom" },
                  { key: "open", label: "Open", color: "#ef4444", stackId: "anom" },
                ]}
                sourceLabel="insp_anomalies"
                groupBy={chartStates.anomaly.groupBy}
                allowedGroupBy={getAllowedGroupBy(scopeType, chartStates.anomaly.breadcrumbs, jobpackSingleStruct)}
                onGroupByChange={(dim) => handleChartGroupByChange("anomaly", dim)}
                breadcrumbs={chartStates.anomaly.breadcrumbs}
                onBreadcrumbBack={() => handleChartBack("anomaly")}
                onBreadcrumbReset={() => handleChartReset("anomaly")}
                onItemClick={(label) => handleChartItemClick("anomaly", label)}
                records={chartStates.anomaly.records}
                loading={chartStates.anomaly.loading}
                isSelected={selectedChartId === "anomaly"}
                onToggleSelect={() => setSelectedChartId((cur) => (cur === "anomaly" ? null : "anomaly"))}
                onRemove={() => toggleChartVisibility("anomaly")}
                onDrillDown={() => openDrillDown("Anomaly Records", chartStates.anomaly.records)}
              />
            )}

            {shouldShowChart("anomalyPriority") && (
              <AnalyticsChartCard
                title="Anomaly Priority Breakdown"
                subtitle="Open anomalies by P1 / P2 / P3"
                data={chartStates.anomalyPriority.data}
                xKey="label"
                defaultStyle="stacked"
                allowedStyles={["stacked", "bar", "line"]}
                series={[
                  { key: "p1", label: "P1 Critical", color: "#dc2626", stackId: "prio" },
                  { key: "p2", label: "P2 Major", color: "#f59e0b", stackId: "prio" },
                  { key: "p3", label: "P3 Minor", color: "#3b82f6", stackId: "prio" },
                ]}
                sourceLabel="insp_anomalies"
                groupBy={chartStates.anomalyPriority.groupBy}
                allowedGroupBy={getAllowedGroupBy(scopeType, chartStates.anomalyPriority.breadcrumbs, jobpackSingleStruct)}
                onGroupByChange={(dim) => handleChartGroupByChange("anomalyPriority", dim)}
                breadcrumbs={chartStates.anomalyPriority.breadcrumbs}
                onBreadcrumbBack={() => handleChartBack("anomalyPriority")}
                onBreadcrumbReset={() => handleChartReset("anomalyPriority")}
                onItemClick={(label) => handleChartItemClick("anomalyPriority", label)}
                records={chartStates.anomalyPriority.records}
                loading={chartStates.anomalyPriority.loading}
                isSelected={selectedChartId === "anomalyPriority"}
                onToggleSelect={() =>
                  setSelectedChartId((cur) => (cur === "anomalyPriority" ? null : "anomalyPriority"))
                }
                onRemove={() => toggleChartVisibility("anomalyPriority")}
                onDrillDown={() => openDrillDown("Open Anomalies by Priority", chartStates.anomalyPriority.records)}
              />
            )}

            {shouldShowChart("cp") && (() => {
              const cpMin = data?.cpCriteria?.minMv ?? -1150;
              const cpMax = data?.cpCriteria?.maxMv ?? -800;
              return (
                <AnalyticsChartCard
                  title="CP Potential Trend (mV)"
                  subtitle={`Protected range: ${cpMin} to ${cpMax} mV`}
                  data={chartStates.cp.data}
                  xKey="label"
                  defaultStyle="line"
                  allowedStyles={["line", "area", "bar"]}
                  yAxisUnit=" mV"
                  yDomain={[
                    (dataMin: number) => Math.min(dataMin, cpMin - 100),
                    (dataMax: number) => Math.max(dataMax, cpMax + 100),
                  ] as any}
                  referenceLines={[
                    { y: cpMax, label: `Max ${cpMax} mV`, color: "#f59e0b" },
                    { y: cpMin, label: `Min ${cpMin} mV`, color: "#ef4444" },
                  ]}
                  series={[
                    { key: "avgCp", label: "Avg CP (mV)", color: "#0ea5e9" },
                    { key: "worstCp", label: "Worst CP (mV)", color: "#ef4444" },
                  ]}
                  sourceLabel={
                    data?.cpCriteria?.procedureName
                      ? `Criteria: ${data.cpCriteria.procedureName}`
                      : "Defect Criteria (CP)"
                  }
                  groupBy={chartStates.cp.groupBy}
                  allowedGroupBy={getAllowedGroupBy(scopeType, chartStates.cp.breadcrumbs, jobpackSingleStruct)}
                  onGroupByChange={(dim) => handleChartGroupByChange("cp", dim)}
                  breadcrumbs={chartStates.cp.breadcrumbs}
                  onBreadcrumbBack={() => handleChartBack("cp")}
                  onBreadcrumbReset={() => handleChartReset("cp")}
                  onItemClick={(label) => handleChartItemClick("cp", label)}
                  records={chartStates.cp.records}
                  loading={chartStates.cp.loading}
                  isSelected={selectedChartId === "cp"}
                  onToggleSelect={() => setSelectedChartId((cur) => (cur === "cp" ? null : "cp"))}
                  onRemove={() => toggleChartVisibility("cp")}
                  onDrillDown={() => openDrillDown("CP Potential Readings", chartStates.cp.records)}
                />
              );
            })()}

            {shouldShowChart("anode") && (
              <AnalyticsChartCard
                title="Anode Depletion"
                subtitle="Avg & Max depletion % & missing"
                data={chartStates.anode.data}
                xKey="label"
                defaultStyle="bar"
                allowedStyles={["bar", "line", "area"]}
                series={[
                  { key: "avgDepletion", label: "Avg Depletion %", color: "#f97316" },
                  { key: "maxDepletion", label: "Max Depletion %", color: "#dc2626" },
                  { key: "missingCount", label: "Missing (100%)", color: "#7f1d1d" },
                ]}
                sourceLabel="insp_records"
                groupBy={chartStates.anode.groupBy}
                allowedGroupBy={getAllowedGroupBy(scopeType, chartStates.anode.breadcrumbs, jobpackSingleStruct)}
                onGroupByChange={(dim) => handleChartGroupByChange("anode", dim)}
                breadcrumbs={chartStates.anode.breadcrumbs}
                onBreadcrumbBack={() => handleChartBack("anode")}
                onBreadcrumbReset={() => handleChartReset("anode")}
                onItemClick={(label) => handleChartItemClick("anode", label)}
                records={chartStates.anode.records}
                loading={chartStates.anode.loading}
                isSelected={selectedChartId === "anode"}
                onToggleSelect={() => setSelectedChartId((cur) => (cur === "anode" ? null : "anode"))}
                onRemove={() => toggleChartVisibility("anode")}
                onDrillDown={() => openDrillDown("Anode Depletion Readings", chartStates.anode.records)}
              />
            )}

            {shouldShowChart("mgi") && (
              <AnalyticsChartCard
                title="Marine Growth (MGI)"
                subtitle="RMGI & MGROW effective thickness"
                data={chartStates.mgi.data}
                xKey="label"
                defaultStyle="bar"
                allowedStyles={["bar", "area", "line"]}
                yAxisUnit="mm"
                series={[
                  { key: "avgEffective", label: "Avg Effective (mm)", color: "#0f766e" },
                  { key: "maxEffective", label: "Max Effective (mm)", color: "#f59e0b" },
                  { key: "minEffective", label: "Min Effective (mm)", color: "#64748b" },
                  { key: "designLimit", label: "Max Allowable (mm)", color: "#ef4444" },
                ]}
                sourceLabel={
                  data?.mgiProfileName ? `Profile: ${data.mgiProfileName}` : "RMGI & MGROW"
                }
                groupBy={chartStates.mgi.groupBy}
                allowedGroupBy={getAllowedGroupBy(scopeType, chartStates.mgi.breadcrumbs, jobpackSingleStruct)}
                onGroupByChange={(dim) => handleChartGroupByChange("mgi", dim)}
                breadcrumbs={chartStates.mgi.breadcrumbs}
                onBreadcrumbBack={() => handleChartBack("mgi")}
                onBreadcrumbReset={() => handleChartReset("mgi")}
                onItemClick={(label) => handleChartItemClick("mgi", label)}
                records={chartStates.mgi.records}
                loading={chartStates.mgi.loading}
                isSelected={selectedChartId === "mgi"}
                onToggleSelect={() => setSelectedChartId((cur) => (cur === "mgi" ? null : "mgi"))}
                onRemove={() => toggleChartVisibility("mgi")}
                onDrillDown={() => openDrillDown("Marine Growth Effective Thickness", chartStates.mgi.records)}
              />
            )}

            {shouldShowChart("scour") && (
              <AnalyticsChartCard
                title="Scour Depth & Exposure"
                subtitle="Average & max seabed scour"
                data={chartStates.scour.data}
                xKey="label"
                defaultStyle="line"
                allowedStyles={["line", "area", "bar"]}
                series={[
                  { key: "avgScour", label: "Avg Scour", color: "#d97706" },
                  { key: "maxScour", label: "Max Scour", color: "#eab308" },
                ]}
                sourceLabel="Mudline Survey"
                groupBy={chartStates.scour.groupBy}
                allowedGroupBy={getAllowedGroupBy(scopeType, chartStates.scour.breadcrumbs, jobpackSingleStruct)}
                onGroupByChange={(dim) => handleChartGroupByChange("scour", dim)}
                breadcrumbs={chartStates.scour.breadcrumbs}
                onBreadcrumbBack={() => handleChartBack("scour")}
                onBreadcrumbReset={() => handleChartReset("scour")}
                onItemClick={(label) => handleChartItemClick("scour", label)}
                records={chartStates.scour.records}
                loading={chartStates.scour.loading}
                isSelected={selectedChartId === "scour"}
                onToggleSelect={() => setSelectedChartId((cur) => (cur === "scour" ? null : "scour"))}
                onRemove={() => toggleChartVisibility("scour")}
                onDrillDown={() => openDrillDown("Scour & Exposure Records", chartStates.scour.records)}
              />
            )}

            {shouldShowChart("fmd") && (
              <AnalyticsChartCard
                title="Flooded Member Detection (FMD)"
                subtitle="Dry vs Flooded structural members"
                data={chartStates.fmd.data}
                xKey="label"
                defaultStyle="stacked"
                allowedStyles={["stacked", "bar", "line"]}
                series={[
                  { key: "dry", label: "Dry", color: "#10b981", stackId: "fmd" },
                  { key: "flooded", label: "Flooded", color: "#ef4444", stackId: "fmd" },
                ]}
                sourceLabel="FMD / RFMD"
                groupBy={chartStates.fmd.groupBy}
                allowedGroupBy={getAllowedGroupBy(scopeType, chartStates.fmd.breadcrumbs, jobpackSingleStruct)}
                onGroupByChange={(dim) => handleChartGroupByChange("fmd", dim)}
                breadcrumbs={chartStates.fmd.breadcrumbs}
                onBreadcrumbBack={() => handleChartBack("fmd")}
                onBreadcrumbReset={() => handleChartReset("fmd")}
                onItemClick={(label) => handleChartItemClick("fmd", label)}
                records={chartStates.fmd.records}
                loading={chartStates.fmd.loading}
                isSelected={selectedChartId === "fmd"}
                onToggleSelect={() => setSelectedChartId((cur) => (cur === "fmd" ? null : "fmd"))}
                onRemove={() => toggleChartVisibility("fmd")}
                onDrillDown={() => openDrillDown("FMD Inspection Records", chartStates.fmd.records)}
              />
            )}

            {shouldShowChart("utwt") && (
              <AnalyticsChartCard
                title="UT Wall Thickness & Loss"
                subtitle="Nominal vs Min/Avg measured (mm)"
                data={chartStates.utwt.data}
                xKey="label"
                defaultStyle="bar"
                allowedStyles={["bar", "line", "area"]}
                yAxisUnit="mm"
                series={[
                  { key: "nominal", label: "Nominal (mm)", color: "#64748b" },
                  { key: "avgThickness", label: "Avg (mm)", color: "#3b82f6" },
                  { key: "minThickness", label: "Min (mm)", color: "#ef4444" },
                ]}
                sourceLabel="UTWT / RUTWT"
                groupBy={chartStates.utwt.groupBy}
                allowedGroupBy={getAllowedGroupBy(scopeType, chartStates.utwt.breadcrumbs, jobpackSingleStruct)}
                onGroupByChange={(dim) => handleChartGroupByChange("utwt", dim)}
                breadcrumbs={chartStates.utwt.breadcrumbs}
                onBreadcrumbBack={() => handleChartBack("utwt")}
                onBreadcrumbReset={() => handleChartReset("utwt")}
                onItemClick={(label) => handleChartItemClick("utwt", label)}
                records={chartStates.utwt.records}
                loading={chartStates.utwt.loading}
                isSelected={selectedChartId === "utwt"}
                onToggleSelect={() => setSelectedChartId((cur) => (cur === "utwt" ? null : "utwt"))}
                onRemove={() => toggleChartVisibility("utwt")}
                onDrillDown={() => openDrillDown("UT Wall Thickness Records", chartStates.utwt.records)}
              />
            )}

            {pinnedWidgets.map((w) => (
              <SmartQueryChartWidget
                key={w.id}
                widget={w}
                onRemove={handleRemoveWidget}
                onDrillDown={openDrillDown}
              />
            ))}
          </div>
        )}
      </div>

      {/* Manage Charts Dialog (Add / Remove Chart Boxes + Smart Query) */}
      <Dialog open={manageChartsOpen} onOpenChange={setManageChartsOpen}>
        <DialogContent className="max-w-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <LayoutGrid className="w-4 h-4 text-blue-500" />
              Manage Dashboard Charts
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
            {CHART_CATALOG.map((item) => {
              const checked = visibleCharts.includes(item.id);
              return (
                <label
                  key={item.id}
                  className="flex items-start justify-between gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                >
                  <div className="flex items-start gap-2.5">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleChartVisibility(item.id)}
                      className="mt-0.5"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{item.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.description}</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                    {item.appliesTo}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={() => {
                setVisibleCharts(DEFAULT_VISIBLE_CHARTS);
                try {
                  localStorage.setItem(visibleChartsKey, JSON.stringify(DEFAULT_VISIBLE_CHARTS));
                } catch {}
              }}
            >
              Show All Built-in
            </Button>
            <Button
              type="button"
              size="sm"
              className="text-xs gap-1.5"
              onClick={() => {
                setManageChartsOpen(false);
                setSmartQueryModalOpen(true);
              }}
            >
              <Sparkles className="w-3.5 h-3.5" /> Add Custom (Smart Query)
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Smart Query Pin Modal */}
      <SmartQueryWidgetModal
        open={smartQueryModalOpen}
        onOpenChange={setSmartQueryModalOpen}
        onPinWidget={handlePinWidget}
      />

      {/* Drill-Down Records Dialog */}
      <Dialog open={drillDownOpen} onOpenChange={setDrillDownOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {drillDownTitle} ({filteredDrillDown.length.toLocaleString()} records)
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                value={drillDownSearch}
                onChange={(e) => setDrillDownSearch(e.target.value)}
                placeholder="Filter by structure, component QID, finding, or status..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5"
              onClick={() =>
                exportQueryResults({
                  filename: `drilldown-${drillDownTitle.toLowerCase().replace(/\s+/g, "-")}`,
                  format: "xlsx",
                  columns: [
                    { key: "structure", label: "Structure" },
                    { key: "field", label: "Oil Field" },
                    { key: "componentQid", label: "Component QID" },
                    { key: "metric", label: "Metric / Finding" },
                    { key: "priority", label: "Priority" },
                    { key: "status", label: "Status" },
                    { key: "date", label: "Date" },
                  ],
                  data: filteredDrillDown,
                })
              }
            >
              <Download className="w-3.5 h-3.5" /> Export Excel
            </Button>
          </div>

          <div className="flex-1 min-h-0 overflow-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0">
                <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300">
                  <th className="py-2.5 px-3">Structure</th>
                  <th className="py-2.5 px-3">Oil Field</th>
                  <th className="py-2.5 px-3">Component QID</th>
                  <th className="py-2.5 px-3">Metric / Finding</th>
                  <th className="py-2.5 px-3">Priority</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDrillDown.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      No matching records found.
                    </td>
                  </tr>
                ) : (
                  filteredDrillDown.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-semibold">{row.structure}</td>
                      <td className="py-2 px-3">{row.field}</td>
                      <td className="py-2 px-3 font-mono">{row.componentQid}</td>
                      <td className="py-2 px-3">{row.metric}</td>
                      <td className="py-2 px-3 font-bold">{row.priority}</td>
                      <td className="py-2 px-3">{row.status}</td>
                      <td className="py-2 px-3 text-slate-500">{row.date}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
