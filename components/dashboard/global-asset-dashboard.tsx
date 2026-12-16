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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { SmartQueryWidgetModal } from "./smart-query-widget-modal";
import { SmartQueryChartWidget } from "./smart-query-chart-widget";
import type {
  AnalyticsResponse,
  DrillDownItem,
  PinnedSmartQueryWidget,
  ScopeType,
} from "./types";

export function GlobalAssetDashboard() {
  const { user, activeCompanyId } = useUserProfile();
  const storageSuffix = `${user?.id || "anon"}_${activeCompanyId || "default"}`;
  const defaultScopeKey = `asset_analytics_default_${storageSuffix}`;
  const widgetsStorageKey = `asset_analytics_widgets_${storageSuffix}`;

  const [scopeType, setScopeType] = React.useState<ScopeType>("region");
  const [scopeValue, setScopeValue] = React.useState<string>("ALL");
  const [prefsLoaded, setPrefsLoaded] = React.useState(false);

  const [data, setData] = React.useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = React.useState(true);

  const [pinnedWidgets, setPinnedWidgets] = React.useState<PinnedSmartQueryWidget[]>([]);
  const [smartQueryModalOpen, setSmartQueryModalOpen] = React.useState(false);

  const [drillDownOpen, setDrillDownOpen] = React.useState(false);
  const [drillDownTitle, setDrillDownTitle] = React.useState("");
  const [drillDownRows, setDrillDownRows] = React.useState<DrillDownItem[]>([]);
  const [drillDownSearch, setDrillDownSearch] = React.useState("");

  // Load saved login default scope & pinned Smart Query widgets
  React.useEffect(() => {
    try {
      const savedScope = localStorage.getItem(defaultScopeKey);
      if (savedScope) {
        const parsed = JSON.parse(savedScope);
        if (parsed.scopeType) setScopeType(parsed.scopeType);
        if (parsed.scopeValue) setScopeValue(parsed.scopeValue);
      }
      const savedWidgets = localStorage.getItem(widgetsStorageKey);
      if (savedWidgets) {
        const parsedW = JSON.parse(savedWidgets);
        if (Array.isArray(parsedW)) setPinnedWidgets(parsedW);
      }
    } catch {
      // ignore storage errors
    } finally {
      setPrefsLoaded(true);
    }
  }, [defaultScopeKey, widgetsStorageKey]);

  const fetchAnalytics = React.useCallback(async (sType: ScopeType, sVal: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        scopeType: sType,
        scopeValue: sVal,
      });
      const res = await fetch(`/api/dashboard/analytics?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load analytics");
      const json: AnalyticsResponse = await res.json();
      setData(json);
    } catch (err: any) {
      toast.error(err.message || "Could not load asset analytics");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!prefsLoaded) return;
    fetchAnalytics(scopeType, scopeValue);
  }, [prefsLoaded, scopeType, scopeValue, fetchAnalytics]);

  const handleScopeTypeChange = (nextType: ScopeType) => {
    setScopeType(nextType);
    if (nextType === "region") {
      setScopeValue("ALL");
    } else if (nextType === "field") {
      const firstField = data?.scopes.fields[0] || "";
      setScopeValue(firstField);
    } else if (nextType === "structure") {
      const firstStruct = data?.scopes.structures[0]?.id;
      setScopeValue(firstStruct != null ? String(firstStruct) : "");
    }
  };

  const handleSaveDefaultScope = () => {
    try {
      localStorage.setItem(defaultScopeKey, JSON.stringify({ scopeType, scopeValue }));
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
      ...data.drillDown.anomalies.map((r) => ({ category: "Anomaly", ...r })),
      ...data.drillDown.cpReadings.map((r) => ({ category: "CP Reading", ...r })),
      ...data.drillDown.anodeReadings.map((r) => ({ category: "Anode Depletion", ...r })),
      ...data.drillDown.marineGrowth.map((r) => ({ category: "Marine Growth", ...r })),
      ...data.drillDown.scour.map((r) => ({ category: "Scour", ...r })),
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

  const kpis = data?.kpis;

  return (
    <div className="flex-1 w-full flex flex-col overflow-y-auto overflow-x-hidden custom-scrollbar bg-slate-50/30 dark:bg-transparent animate-in fade-in duration-500">
      <div className="max-w-7xl mx-auto w-full p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Top Command Header */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 dark:from-white dark:to-slate-300 text-white dark:text-slate-900 flex items-center justify-center shadow-md shrink-0">
                <LayoutDashboard className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.25em] text-slate-400">
                  <span>Offshore Asset Integrity</span>
                  <span className="h-1 w-1 rounded-full bg-blue-500" />
                  <span className="text-slate-700 dark:text-slate-200">Command Centre</span>
                </div>
                <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 dark:text-white uppercase leading-tight">
                  Global Asset Analytics
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => setSmartQueryModalOpen(true)}
                className="h-9 px-3 text-xs font-bold gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Add Chart (Smart Query)
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 px-3 text-xs font-bold gap-1.5">
                    <Download className="w-3.5 h-3.5" />
                    Export Data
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
                onClick={() => fetchAnalytics(scopeType, scopeValue)}
                disabled={loading}
                className="h-9 px-2.5 text-xs"
                title="Refresh live data"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>

          {/* Scope Selector Bar: Region / Oil Field / Structure + Login Default */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                View Scope:
              </span>
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                {(
                  [
                    { id: "region", label: "Region (All)" },
                    { id: "field", label: "Oil Field" },
                    { id: "structure", label: "Structure" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleScopeTypeChange(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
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
                <div className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Full Database ({kpis?.structureCount ?? data?.scopes.structures.length ?? 0} Structures)
                </div>
              ) : scopeType === "field" ? (
                <select
                  aria-label="Select Oil Field"
                  value={scopeValue}
                  onChange={(e) => setScopeValue(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {(data?.scopes.fields || []).length === 0 ? (
                    <option value="">No Oil Fields found</option>
                  ) : (
                    data?.scopes.fields.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))
                  )}
                </select>
              ) : (
                <select
                  aria-label="Select Structure"
                  value={scopeValue}
                  onChange={(e) => setScopeValue(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 max-w-xs"
                >
                  {(data?.scopes.structures || []).length === 0 ? (
                    <option value="">No Structures found</option>
                  ) : (
                    data?.scopes.structures.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.title} ({s.pfield})
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSaveDefaultScope}
              className="h-8 px-3 text-xs font-semibold gap-1.5 self-start md:self-auto"
            >
              <Star className="w-3.5 h-3.5 text-amber-500" />
              Set as Login Default
            </Button>
          </div>
        </div>

        {/* KPI Summary Row with Clear Definitions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between">
              <ShieldCheck className="h-5 w-5 text-emerald-500" />
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-widest bg-emerald-500/10 px-2 py-0.5 rounded-lg">
                Live
              </span>
            </div>
            <div className="text-2xl font-black tracking-tight text-slate-900 dark:text-white tabular-nums">
              {loading && !kpis ? "—" : `${kpis?.integrityIndex ?? 100}%`}
            </div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Asset Integrity Index
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              % of inspected components meeting CP (≤ -800 mV) and anomaly-free thresholds.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between">
              <Activity className="h-5 w-5 text-blue-500" />
              <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-widest bg-blue-500/10 px-2 py-0.5 rounded-lg">
                Catalogue
              </span>
            </div>
            <div className="text-2xl font-black tracking-tight text-slate-900 dark:text-white tabular-nums">
              {loading && !kpis
                ? "—"
                : `${(kpis?.inspectedComponents ?? 0).toLocaleString()} / ${(kpis?.totalComponents ?? 0).toLocaleString()}`}
            </div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Inspected Components
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Catalogue nodes/members with recorded underwater inspection data in scope.
            </p>
          </div>

          <div
            onClick={() => data && openDrillDown("Open & Closed Anomalies", data.drillDown.anomalies)}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 space-y-1.5 cursor-pointer hover:border-amber-500/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-widest bg-amber-500/10 px-2 py-0.5 rounded-lg">
                Action
              </span>
            </div>
            <div className="text-2xl font-black tracking-tight text-slate-900 dark:text-white tabular-nums">
              {loading && !kpis ? "—" : kpis?.openAnomalies ?? 0}{" "}
              <span className="text-xs font-bold text-red-500">
                ({kpis?.criticalAnomalies ?? 0} Critical)
              </span>
            </div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Open Anomalies (P1/P2)
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Unrectified anomalies awaiting engineering close-out (click to drill down).
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between">
              <ClipboardCheck className="h-5 w-5 text-purple-500" />
              <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 uppercase tracking-widest bg-purple-500/10 px-2 py-0.5 rounded-lg">
                Campaign
              </span>
            </div>
            <div className="text-2xl font-black tracking-tight text-slate-900 dark:text-white tabular-nums">
              {loading && !kpis ? "—" : `${kpis?.sowCompletion ?? 0}%`}
            </div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              SOW / Coverage ({kpis?.activeCampaigns ?? 0} Jobpacks)
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Inspection completion ratio across catalogue components and active jobpacks.
            </p>
          </div>
        </div>

        {/* Charts Grid */}
        {loading && !data ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 pb-10">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="h-[340px] rounded-2xl bg-slate-100 dark:bg-slate-900 animate-pulse border border-slate-200 dark:border-slate-800 flex items-center justify-center"
              >
                <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 pb-10">
            <AnalyticsChartCard
              title="Anomaly Closure Trend"
              subtitle="Rectified vs Open anomalies by discovery year"
              data={data?.charts.anomalyTrend || []}
              xKey="year"
              defaultStyle="stacked"
              allowedStyles={["stacked", "bar", "line", "area"]}
              series={[
                { key: "closed", label: "Rectified", color: "#10b981", stackId: "anom" },
                { key: "open", label: "Open", color: "#ef4444", stackId: "anom" },
              ]}
              sourceLabel="Source: v_smart_query_anomalies"
              onDrillDown={() => data && openDrillDown("Anomaly Records", data.drillDown.anomalies)}
            />

            <AnalyticsChartCard
              title="CP Potential Trend (mV)"
              subtitle="Average CP reading vs -800 mV Ag/AgCl threshold"
              data={data?.charts.cpTrend || []}
              xKey="year"
              defaultStyle="line"
              allowedStyles={["line", "area", "bar"]}
              yAxisUnit=" mV"
              referenceLine={{ y: -800, label: "-800 mV (ISO 19902)", color: "#f59e0b" }}
              series={[{ key: "avgCp", label: "Avg CP (mV)", color: "#0ea5e9" }]}
              sourceLabel="Source: v_smart_query_inspection_records"
              onDrillDown={() => data && openDrillDown("CP Potential Readings", data.drillDown.cpReadings)}
            />

            <AnalyticsChartCard
              title="Anode Depletion by Zone"
              subtitle="Average depletion % & missing anodes per elevation band"
              data={data?.charts.anodeTrend || []}
              xKey="zone"
              defaultStyle="bar"
              allowedStyles={["bar", "line", "area"]}
              series={[
                { key: "avgDepletion", label: "Avg Depletion %", color: "#f97316" },
                { key: "missingCount", label: "Missing (100%)", color: "#ef4444" },
              ]}
              sourceLabel="Elevation bands: Splash to Mudline"
              onDrillDown={() => data && openDrillDown("Anode Depletion Readings", data.drillDown.anodeReadings)}
            />

            <AnalyticsChartCard
              title="Marine Growth vs Design Limit"
              subtitle="Average soft & hard marine growth (mm) by zone"
              data={data?.charts.marineGrowthTrend || []}
              xKey="zone"
              defaultStyle="area"
              allowedStyles={["area", "bar", "line"]}
              yAxisUnit="mm"
              referenceLine={{ y: 100, label: "100 mm Design Limit", color: "#ef4444" }}
              series={[
                { key: "avgSoft", label: "Soft Growth (mm)", color: "#64748b" },
                { key: "avgHard", label: "Hard Growth (mm)", color: "#0f766e" },
              ]}
              sourceLabel="Source: v_smart_query_inspection_records"
              onDrillDown={() => data && openDrillDown("Marine Growth Measurements", data.drillDown.marineGrowth)}
            />

            <AnalyticsChartCard
              title="Scour Depth & Exposure"
              subtitle="Average & maximum recorded scour depth by year"
              data={data?.charts.scourTrend || []}
              xKey="year"
              defaultStyle="line"
              allowedStyles={["line", "area", "bar"]}
              series={[
                { key: "avgScour", label: "Avg Scour", color: "#d97706" },
                { key: "maxScour", label: "Max Scour", color: "#eab308" },
              ]}
              sourceLabel="Mudline Survey & Riser Base"
              onDrillDown={() => data && openDrillDown("Scour & Exposure Records", data.drillDown.scour)}
            />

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
            <DialogTitle className="text-base font-bold">{drillDownTitle}</DialogTitle>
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

          <div className="flex-1 overflow-auto border border-slate-200 dark:border-slate-800 rounded-xl">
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
