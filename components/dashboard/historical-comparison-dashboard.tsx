"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";
import {
  History,
  BarChart3,
  TrendingUp,
  RefreshCw,
  Download,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Layers,
  Activity,
  Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { SearchableSelect } from "./searchable-select";
import { exportQueryResults } from "@/utils/smart-query-export";
import type {
  CampaignComparisonItem,
  DeteriorationStatus,
  HistoricalAssetType,
  HistoricalComparisonResponse,
} from "./historical-types";
import { cn } from "@/lib/utils";

type ChartMode = "bar" | "line";

function DeltaBadge({
  value,
  goodWhenPositive = true,
  suffix = "",
}: {
  value: number;
  goodWhenPositive?: boolean;
  suffix?: string;
}) {
  const isNeutral = value === 0;
  const isGood = isNeutral ? null : goodWhenPositive ? value > 0 : value < 0;
  const sign = value > 0 ? "+" : "";
  const arrow = value > 0 ? "↑" : value < 0 ? "↓" : "→";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums",
        isGood === null && "bg-muted text-muted-foreground",
        isGood === true &&
          "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
        isGood === false && "bg-rose-500/15 text-rose-700 dark:text-rose-400"
      )}
    >
      {arrow} {sign}
      {value}
      {suffix}
    </span>
  );
}

function StatusBadge({ status }: { status: DeteriorationStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap",
        status === "Deteriorating" &&
          "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30",
        status === "Watch" &&
          "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30",
        status === "Improving" &&
          "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
        status === "Stable" && "bg-muted text-muted-foreground border-border"
      )}
    >
      {status}
    </span>
  );
}

interface SeriesDef {
  key: string;
  label: string;
  color: string;
}

function HistoricalTrendChart({
  data,
  mode,
  series,
  unit = "",
  yDomain,
  referenceLine,
  height = 260,
}: {
  data: Array<Record<string, any>>;
  mode: ChartMode;
  series: SeriesDef[];
  unit?: string;
  yDomain?: [number | "auto", number | "auto"];
  referenceLine?: { y: number; label: string; color?: string };
  height?: number;
}) {
  const hasValues = data.some((row) =>
    series.some((s) => row[s.key] !== null && row[s.key] !== undefined)
  );

  if (!hasValues) {
    return (
      <div className="flex flex-col items-center justify-center h-[200px] text-center text-xs text-muted-foreground border border-dashed rounded-xl bg-muted/20 p-4">
        <Info className="h-5 w-5 mb-1.5 opacity-60" />
        No readings recorded for this inspection task across the selected campaigns.
      </div>
    );
  }

  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {mode === "bar" ? (
          <BarChart data={data} margin={{ top: 14, right: 16, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" opacity={0.6} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 12 }}
              className="fill-muted-foreground"
              tickLine={false}
              axisLine={{ className: "stroke-border" }}
            />
            <YAxis
              domain={yDomain}
              tick={{ fontSize: 12 }}
              className="fill-muted-foreground"
              tickLine={false}
              axisLine={false}
              unit={unit}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "hsl(var(--card))",
                borderColor: "hsl(var(--border))",
                borderRadius: "0.75rem",
                fontSize: "12px",
                color: "hsl(var(--foreground))",
              }}
              formatter={(value: any) => (value !== null && value !== undefined ? `${value}${unit}` : "N/A")}
            />
            <Legend wrapperStyle={{ fontSize: "12px" }} />
            {referenceLine && (
              <ReferenceLine
                y={referenceLine.y}
                stroke={referenceLine.color || "#ef4444"}
                strokeDasharray="5 4"
                strokeWidth={1.5}
                label={{
                  value: referenceLine.label,
                  position: "insideTopRight",
                  fill: referenceLine.color || "#ef4444",
                  fontSize: 11,
                  fontWeight: 600,
                }}
              />
            )}
            {series.map((s) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={s.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={36}
              />
            ))}
          </BarChart>
        ) : (
          <LineChart data={data} margin={{ top: 14, right: 16, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" opacity={0.6} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 12 }}
              className="fill-muted-foreground"
              tickLine={false}
              axisLine={{ className: "stroke-border" }}
            />
            <YAxis
              domain={yDomain}
              tick={{ fontSize: 12 }}
              className="fill-muted-foreground"
              tickLine={false}
              axisLine={false}
              unit={unit}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "hsl(var(--card))",
                borderColor: "hsl(var(--border))",
                borderRadius: "0.75rem",
                fontSize: "12px",
                color: "hsl(var(--foreground))",
              }}
              formatter={(value: any) => (value !== null && value !== undefined ? `${value}${unit}` : "N/A")}
            />
            <Legend wrapperStyle={{ fontSize: "12px" }} />
            {referenceLine && (
              <ReferenceLine
                y={referenceLine.y}
                stroke={referenceLine.color || "#ef4444"}
                strokeDasharray="5 4"
                strokeWidth={1.5}
                label={{
                  value: referenceLine.label,
                  position: "insideTopRight",
                  fill: referenceLine.color || "#ef4444",
                  fontSize: 11,
                  fontWeight: 600,
                }}
              />
            )}
            {series.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                strokeWidth={2.5}
                dot={{ r: 4, strokeWidth: 2 }}
                activeDot={{ r: 6 }}
                connectNulls
              />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

export function HistoricalComparisonDashboard() {
  const searchParams = useSearchParams();
  // Only accept a numeric structure id from the URL (deep-link); ignore anything else.
  const rawStructureParam = searchParams.get("structureId") || "";
  const initialStructureParam = /^\d{1,12}$/.test(rawStructureParam) ? rawStructureParam : "";

  const [assetType, setAssetType] = React.useState<HistoricalAssetType>("all");
  const [selectedStructureId, setSelectedStructureId] = React.useState<string>(initialStructureParam);
  const [selectedKeys, setSelectedKeys] = React.useState<string[]>([]);
  const [chartMode, setChartMode] = React.useState<ChartMode>("bar");
  const [activeTab, setActiveTab] = React.useState<string>("overview");
  const [data, setData] = React.useState<HistoricalComparisonResponse | null>(null);
  const [loading, setLoading] = React.useState<boolean>(true);
  const abortRef = React.useRef<AbortController | null>(null);
  const fetchComparisonRef = React.useRef<((id: string, keys?: string[]) => Promise<void>) | null>(null);

  React.useEffect(() => () => abortRef.current?.abort(), []);

  const fetchComparison = React.useCallback(
    async (structureId: string, keys?: string[]) => {
      // Cancel any in-flight request so an older response can't overwrite a newer selection.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (structureId) params.set("structureId", structureId);
        if (keys && keys.length > 0) params.set("keys", keys.join(","));

        const res = await fetch(`/api/dashboard/historical-comparison?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
          credentials: "same-origin",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          // A stale/foreign deep-link id is rejected by the API; fall back to the default asset
          // so the user still gets the asset list instead of an empty page.
          if (structureId && (res.status === 404 || res.status === 400)) {
            toast.info("Requested asset is not available. Showing the default asset instead.");
            abortRef.current = null;
            setSelectedStructureId("");
            void fetchComparisonRef.current?.("");
            return;
          }
          throw new Error(body?.error || "Failed to load historical comparison data");
        }
        const json: HistoricalComparisonResponse = await res.json();
        setData(json);
        if (!structureId && json.selectedStructure) {
          setSelectedStructureId(String(json.selectedStructure.id));
        }
        setSelectedKeys(json.selectedKeys || []);
      } catch (err: any) {
        if (err?.name === "AbortError") return;
        toast.error(err.message || "Could not load historical comparison");
      } finally {
        if (abortRef.current === controller) setLoading(false);
      }
    },
    []
  );

  React.useEffect(() => {
    fetchComparisonRef.current = fetchComparison;
  }, [fetchComparison]);

  React.useEffect(() => {
    fetchComparison(initialStructureParam);
  }, [initialStructureParam, fetchComparison]);

  const filteredStructures = React.useMemo(() => {
    const all = data?.structures || [];
    if (assetType === "all") return all;
    return all.filter((s) =>
      assetType === "pipeline" ? s.str_type === "pipeline" : s.str_type !== "pipeline"
    );
  }, [data?.structures, assetType]);

  const structureOptions = React.useMemo(
    () =>
      filteredStructures.map((s) => ({
        value: String(s.id),
        label: `${s.title} (${s.pfield} · ${s.str_type.toUpperCase()})`,
      })),
    [filteredStructures]
  );

  const handleAssetTypeChange = (nextType: HistoricalAssetType) => {
    setAssetType(nextType);
    const matching = (data?.structures || []).filter((s) =>
      nextType === "all"
        ? true
        : nextType === "pipeline"
          ? s.str_type === "pipeline"
          : s.str_type !== "pipeline"
    );
    if (matching.length > 0 && !matching.some((s) => String(s.id) === selectedStructureId)) {
      const nextId = String(matching[0].id);
      setSelectedStructureId(nextId);
      fetchComparison(nextId);
    }
  };

  const handleStructureChange = (nextId: string) => {
    setSelectedStructureId(nextId);
    fetchComparison(nextId);
  };

  const toggleCampaignKey = (key: string) => {
    const exists = selectedKeys.includes(key);
    const minRequired = Math.min(2, data?.availableCampaigns.length || 0);
    if (exists && selectedKeys.length <= minRequired) {
      toast.info(`Select at least ${minRequired} campaign(s) to compare.`);
      return;
    }
    const next = exists ? selectedKeys.filter((k) => k !== key) : [...selectedKeys, key];
    setSelectedKeys(next);
    fetchComparison(selectedStructureId, next);
  };

  const handleExport = () => {
    if (!data || data.campaigns.length === 0) return;
    const rows = data.campaigns.map((c) => ({
      Campaign: c.label,
      Year: c.year,
      Vessel: c.vessel || "N/A",
      "Total QIDs": c.progress.totalQids,
      "Completed QIDs": c.progress.completedQids,
      "Incomplete QIDs": c.progress.incompleteQids,
      "Completion Rate (%)": c.progress.completionRate,
      "New Anomalies": c.anomalies.newCount,
      "Existing Anomalies": c.anomalies.existingCount,
      "Recurring Anomalies": c.anomalies.recurringCount,
      "Rectified Anomalies": c.anomalies.rectifiedCount,
      "Closed Anomalies": c.anomalies.closedCount,
      "Open Backlog": c.anomalies.openTotal,
      "Avg CP (mV)": c.metrics.cp.avg ?? "",
      "Worst CP (mV)": c.metrics.cp.worst ?? "",
      "Avg Anode Depletion (%)": c.metrics.anode.avgDepletion ?? "",
      "Avg MGI (mm)": c.metrics.mgi.avgEffective ?? "",
      "Max Scour (m)": c.metrics.scour.maxDepth ?? "",
      "FMD Flooded": c.metrics.fmd.flooded,
      "UTWT Avg (mm)": c.metrics.utwt.avgThickness ?? "",
    }));
    const slug = (data.selectedStructure?.title || "asset").replace(/[^a-z0-9]/gi, "_");
    const columns = Object.keys(rows[0] || {}).map((key) => ({ key, label: key }));
    exportQueryResults({
      filename: `historical_comparison_${slug}`,
      format: "xlsx",
      columns,
      data: rows,
    });
    toast.success("Exported historical comparison to Excel");
  };

  const campaigns: CampaignComparisonItem[] = data?.campaigns || [];
  const firstCamp = campaigns[0] || null;
  const lastCamp = campaigns.length > 0 ? campaigns[campaigns.length - 1] : null;
  const isPlatform = (data?.selectedStructure?.str_type || "platform") !== "pipeline";

  const progressChartData = React.useMemo(
    () =>
      campaigns.map((c) => ({
        label: c.label,
        totalQids: c.progress.totalQids,
        completedQids: c.progress.completedQids,
        incompleteQids: c.progress.incompleteQids,
      })),
    [campaigns]
  );

  const anomalyChartData = React.useMemo(
    () =>
      campaigns.map((c) => ({
        label: c.label,
        newCount: c.anomalies.newCount,
        existingCount: c.anomalies.existingCount,
        recurringCount: c.anomalies.recurringCount,
        rectifiedCount: c.anomalies.rectifiedCount,
        closedCount: c.anomalies.closedCount,
      })),
    [campaigns]
  );

  const cpChartData = React.useMemo(
    () =>
      campaigns.map((c) => ({
        label: c.label,
        avg: c.metrics.cp.avg,
        worst: c.metrics.cp.worst,
      })),
    [campaigns]
  );

  const anodeChartData = React.useMemo(
    () =>
      campaigns.map((c) => ({
        label: c.label,
        avgDepletion: c.metrics.anode.avgDepletion,
        maxDepletion: c.metrics.anode.maxDepletion,
      })),
    [campaigns]
  );

  const scourChartData = React.useMemo(
    () =>
      campaigns.map((c) => ({
        label: c.label,
        avgDepth: c.metrics.scour.avgDepth,
        maxDepth: c.metrics.scour.maxDepth,
      })),
    [campaigns]
  );

  const utwtChartData = React.useMemo(
    () =>
      campaigns.map((c) => ({
        label: c.label,
        nominal: c.metrics.utwt.nominal,
        avgThickness: c.metrics.utwt.avgThickness,
        minThickness: c.metrics.utwt.minThickness,
      })),
    [campaigns]
  );

  const mgiChartData = React.useMemo(
    () =>
      campaigns.map((c) => ({
        label: c.label,
        avgEffective: c.metrics.mgi.avgEffective,
        maxEffective: c.metrics.mgi.maxEffective,
      })),
    [campaigns]
  );

  const fmdChartData = React.useMemo(
    () =>
      campaigns.map((c) => ({
        label: c.label,
        dry: c.metrics.fmd.dry,
        flooded: c.metrics.fmd.flooded,
      })),
    [campaigns]
  );

  const deterioratingCount = (data?.deterioration || []).filter(
    (d) => d.status === "Deteriorating"
  ).length;
  const improvingCount = (data?.deterioration || []).filter(
    (d) => d.status === "Improving"
  ).length;

  const avgMgiLimit = React.useMemo(() => {
    const limits = campaigns
      .map((c) => c.metrics.mgi.designLimit)
      .filter((v): v is number => v !== null);
    return limits.length > 0 ? Math.round((limits.reduce((a, b) => a + b, 0) / limits.length) * 10) / 10 : null;
  }, [campaigns]);

  return (
    <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-5 min-w-0">
      <div className="max-w-[1600px] mx-auto space-y-5 min-w-0">
        {/* Header & Global Controls */}
        <Card className="rounded-2xl border-border shadow-sm">
          <CardHeader className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="shrink-0 p-2.5 rounded-xl bg-primary text-primary-foreground shadow-sm">
                  <History className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-lg sm:text-xl font-bold tracking-tight">
                      Historical Comparison Dashboard
                    </CardTitle>
                    {data?.selectedStructure && (
                      <Badge variant="secondary" className="uppercase text-[10px] font-bold">
                        {data.selectedStructure.str_type}
                      </Badge>
                    )}
                  </div>
                  <CardDescription className="text-xs mt-0.5">
                    Compare inspection campaigns, QID progress, anomaly lifecycle, and integrity trends across years or jobpacks.
                  </CardDescription>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Chart Mode Toggle */}
                <div className="inline-flex rounded-xl border border-border bg-muted/40 p-0.5">
                  <button
                    type="button"
                    onClick={() => setChartMode("bar")}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors",
                      chartMode === "bar"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    Grouped Bar
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode("line")}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors",
                      chartMode === "line"
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <TrendingUp className="h-3.5 w-3.5" />
                    Line Trend
                  </button>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fetchComparison(selectedStructureId, selectedKeys)}
                  disabled={loading}
                  className="rounded-xl gap-1.5 text-xs"
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                  Refresh
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExport}
                  disabled={!data || campaigns.length === 0}
                  className="rounded-xl gap-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export
                </Button>
              </div>
            </div>

            {/* Filters: Asset Type + Structure Select + Campaign Chips */}
            <div className="pt-3 border-t border-border grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-5 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                <div className="inline-flex rounded-xl border border-border bg-muted/40 p-0.5 shrink-0">
                  {(["all", "platform", "pipeline"] as HistoricalAssetType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleAssetTypeChange(t)}
                      className={cn(
                        "px-2.5 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors",
                        assetType === t
                          ? "bg-background text-foreground shadow-sm border border-border"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div className="flex-1 min-w-0">
                  <SearchableSelect
                    value={selectedStructureId}
                    onValueChange={handleStructureChange}
                    options={structureOptions}
                    placeholder="Select platform or pipeline..."
                  />
                </div>
              </div>

              <div className="lg:col-span-7 flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground mr-1">Campaigns:</span>
                {data && data.availableCampaigns.length > 0 ? (
                  data.availableCampaigns.map((camp) => {
                    const active = selectedKeys.includes(camp.key);
                    return (
                      <button
                        key={camp.key}
                        type="button"
                        onClick={() => toggleCampaignKey(camp.key)}
                        className={cn(
                          "px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors tabular-nums",
                          active
                            ? "bg-primary/10 text-primary border-primary"
                            : "bg-muted/30 text-muted-foreground border-border hover:text-foreground"
                        )}
                      >
                        {active ? "✓ " : ""}
                        {camp.label}
                      </button>
                    );
                  })
                ) : (
                  <span className="text-xs text-muted-foreground italic">
                    {loading ? "Loading campaigns..." : "No inspection campaigns found for this asset."}
                  </span>
                )}
              </div>
            </div>
          </CardHeader>
        </Card>

        {/* Loading / Empty States */}
        {loading && !data ? (
          <Card className="rounded-2xl p-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span className="text-sm font-medium">Loading historical campaign data...</span>
          </Card>
        ) : !data || campaigns.length === 0 ? (
          <Card className="rounded-2xl p-12 flex flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <Layers className="h-8 w-8 opacity-50" />
            <p className="text-sm font-semibold text-foreground">No historical campaigns available</p>
            <p className="text-xs max-w-md">
              Select another platform or pipeline with inspection records across one or more years/jobpacks to compare trends.
            </p>
          </Card>
        ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
            <div className="overflow-x-auto pb-1">
              <TabsList className="inline-flex h-10 bg-muted/50 p-1 rounded-xl whitespace-nowrap">
                <TabsTrigger value="overview" className="rounded-lg text-xs font-semibold px-3.5">
                  Overview &amp; Progress
                </TabsTrigger>
                <TabsTrigger value="trends" className="rounded-lg text-xs font-semibold px-3.5">
                  Major Inspection Trends
                </TabsTrigger>
                <TabsTrigger value="anomalies" className="rounded-lg text-xs font-semibold px-3.5">
                  Anomaly Lifecycle Matrix
                </TabsTrigger>
                <TabsTrigger value="deterioration" className="rounded-lg text-xs font-semibold px-3.5">
                  Deterioration Indicators
                  {deterioratingCount > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500 text-white">
                      {deterioratingCount}
                    </span>
                  )}
                </TabsTrigger>
              </TabsList>
            </div>

            {campaigns.length === 1 && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Only 1 campaign is available for this asset. Baseline-vs-latest deltas will appear once a second inspection campaign/year is recorded.
              </div>
            )}

            {/* TAB 1: OVERVIEW & PROGRESS */}
            <TabsContent value="overview" className="space-y-4 m-0">
              {firstCamp && lastCamp && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <Card className="rounded-2xl">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                        <span>Completion Rate</span>
                        {campaigns.length > 1 && (
                          <DeltaBadge
                            value={Number((lastCamp.progress.completionRate - firstCamp.progress.completionRate).toFixed(1))}
                            goodWhenPositive
                            suffix="%"
                          />
                        )}
                      </div>
                      <div className="text-2xl font-bold tabular-nums">
                        {lastCamp.progress.completionRate.toFixed(1)}%
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {firstCamp.year}: {firstCamp.progress.completionRate.toFixed(1)}% → {lastCamp.year}:{" "}
                        {lastCamp.progress.completionRate.toFixed(1)}%
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="rounded-2xl">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                        <span>Completed / Total QIDs</span>
                        {campaigns.length > 1 && (
                          <DeltaBadge
                            value={lastCamp.progress.totalQids - firstCamp.progress.totalQids}
                            goodWhenPositive
                            suffix=" QIDs"
                          />
                        )}
                      </div>
                      <div className="text-2xl font-bold tabular-nums">
                        {lastCamp.progress.completedQids}{" "}
                        <span className="text-sm font-medium text-muted-foreground">
                          / {lastCamp.progress.totalQids}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        Incomplete: {firstCamp.progress.incompleteQids} ({firstCamp.year}) →{" "}
                        {lastCamp.progress.incompleteQids} ({lastCamp.year})
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="rounded-2xl">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                        <span>Open Anomalies</span>
                        {campaigns.length > 1 && (
                          <DeltaBadge
                            value={lastCamp.anomalies.openTotal - firstCamp.anomalies.openTotal}
                            goodWhenPositive={false}
                          />
                        )}
                      </div>
                      <div className="text-2xl font-bold tabular-nums">
                        {lastCamp.anomalies.openTotal}{" "}
                        <span className="text-sm font-medium text-rose-600 dark:text-rose-400">
                          ({lastCamp.anomalies.p1} P1)
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums">
                        Closed: {firstCamp.anomalies.closedCount} ({firstCamp.year}) →{" "}
                        {lastCamp.anomalies.closedCount} ({lastCamp.year})
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="rounded-2xl">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                        <span>Trend Health</span>
                        {deterioratingCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400">
                            {deterioratingCount} Alert{deterioratingCount === 1 ? "" : "s"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" /> Healthy
                          </span>
                        )}
                      </div>
                      <div className="text-2xl font-bold tabular-nums">
                        {deterioratingCount}{" "}
                        <span className="text-sm font-medium text-muted-foreground">deteriorating</span>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {improvingCount} improving ·{" "}
                        {Math.max(0, data.deterioration.length - deterioratingCount - improvingCount)} watch/stable
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <Card className="rounded-2xl min-w-0">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-bold">Inspection Progress Comparison</CardTitle>
                    <CardDescription className="text-xs">
                      Total, Completed &amp; Incomplete QIDs across selected campaigns
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <HistoricalTrendChart
                      data={progressChartData}
                      mode={chartMode}
                      series={[
                        { key: "totalQids", label: "Total QIDs", color: "#3b82f6" },
                        { key: "completedQids", label: "Completed", color: "#10b981" },
                        { key: "incompleteQids", label: "Incomplete", color: "#f59e0b" },
                      ]}
                    />
                  </CardContent>
                </Card>

                <Card className="rounded-2xl min-w-0">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-bold">Anomaly Lifecycle Comparison</CardTitle>
                    <CardDescription className="text-xs">
                      New, Existing, Recurring, Rectified &amp; Closed anomalies
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <HistoricalTrendChart
                      data={anomalyChartData}
                      mode={chartMode}
                      series={[
                        { key: "newCount", label: "New", color: "#ef4444" },
                        { key: "existingCount", label: "Existing", color: "#f59e0b" },
                        { key: "recurringCount", label: "Recurring", color: "#8b5cf6" },
                        { key: "rectifiedCount", label: "Rectified", color: "#06b6d4" },
                        { key: "closedCount", label: "Closed", color: "#10b981" },
                      ]}
                    />
                  </CardContent>
                </Card>
              </div>

              {data.deterioration.length > 0 && (
                <Card className="rounded-2xl">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-sm font-bold">
                        Key Deterioration &amp; Improvement Highlights
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Comparing {firstCamp?.label} (baseline) vs {lastCamp?.label} (latest)
                      </CardDescription>
                    </div>
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => setActiveTab("deterioration")}
                      className="text-xs px-0"
                    >
                      View full scorecard →
                    </Button>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {data.deterioration.slice(0, 6).map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-border bg-muted/20 p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold truncate">{item.task}</span>
                            <StatusBadge status={item.status} />
                          </div>
                          <div className="text-xs text-muted-foreground tabular-nums">
                            {item.baselineLabel} →{" "}
                            <strong className="text-foreground">{item.latestLabel}</strong>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Delta: <span className="font-mono font-semibold text-foreground">{item.deltaLabel}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* TAB 2: MAJOR INSPECTION TRENDS */}
            <TabsContent value="trends" className="space-y-4 m-0">
              <div className="flex items-center justify-between px-1">
                <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-primary" />
                  Showing major inspection task trends for{" "}
                  <strong className="text-foreground">{data.selectedStructure?.title}</strong>
                  {!isPlatform && " (MGI & FMD hidden for pipelines)"}
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <Card className="rounded-2xl min-w-0">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-sm font-bold">CP Potential Trend (mV)</CardTitle>
                        <CardDescription className="text-xs">
                          Avg &amp; Worst-case potential vs {data.criteria.cpMaxMv} mV protection limit
                        </CardDescription>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">CP</Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <HistoricalTrendChart
                      data={cpChartData}
                      mode={chartMode}
                      unit=" mV"
                      referenceLine={{
                        y: data.criteria.cpMaxMv,
                        label: `${data.criteria.cpMaxMv} mV limit`,
                        color: "#ef4444",
                      }}
                      series={[
                        { key: "avg", label: "Avg CP", color: "#3b82f6" },
                        { key: "worst", label: "Worst CP", color: "#ef4444" },
                      ]}
                    />
                  </CardContent>
                </Card>

                <Card className="rounded-2xl min-w-0">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-sm font-bold">Anode Depletion (%)</CardTitle>
                        <CardDescription className="text-xs">
                          Average &amp; Maximum depletion vs {data.criteria.anodeDepletionLimit}% threshold
                        </CardDescription>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">ANODE</Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <HistoricalTrendChart
                      data={anodeChartData}
                      mode={chartMode}
                      unit="%"
                      yDomain={[0, 100]}
                      referenceLine={{
                        y: data.criteria.anodeDepletionLimit,
                        label: `${data.criteria.anodeDepletionLimit}% limit`,
                        color: "#f59e0b",
                      }}
                      series={[
                        { key: "avgDepletion", label: "Avg Depletion", color: "#3b82f6" },
                        { key: "maxDepletion", label: "Max Depletion", color: "#ef4444" },
                      ]}
                    />
                  </CardContent>
                </Card>

                <Card className="rounded-2xl min-w-0">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-sm font-bold">Seabed Scour Depth (m)</CardTitle>
                        <CardDescription className="text-xs">
                          Average &amp; Maximum seabed scour vs {data.criteria.scourLimitMeters} m allowance
                        </CardDescription>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">SCOUR</Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <HistoricalTrendChart
                      data={scourChartData}
                      mode={chartMode}
                      unit=" m"
                      referenceLine={{
                        y: data.criteria.scourLimitMeters,
                        label: `${data.criteria.scourLimitMeters} m limit`,
                        color: "#ef4444",
                      }}
                      series={[
                        { key: "avgDepth", label: "Avg Scour", color: "#06b6d4" },
                        { key: "maxDepth", label: "Max Scour", color: "#f97316" },
                      ]}
                    />
                  </CardContent>
                </Card>

                <Card className="rounded-2xl min-w-0">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-sm font-bold">UT Wall Thickness (mm)</CardTitle>
                        <CardDescription className="text-xs">
                          Nominal vs Avg &amp; Min measured wall thickness across campaigns
                        </CardDescription>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">UTWT</Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <HistoricalTrendChart
                      data={utwtChartData}
                      mode={chartMode}
                      unit=" mm"
                      series={[
                        { key: "nominal", label: "Nominal", color: "#94a3b8" },
                        { key: "avgThickness", label: "Avg Thickness", color: "#10b981" },
                        { key: "minThickness", label: "Min Thickness", color: "#ef4444" },
                      ]}
                    />
                  </CardContent>
                </Card>

                {isPlatform && (
                  <>
                    <Card className="rounded-2xl min-w-0">
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-sm font-bold">
                              Marine Growth Thickness — MGI (mm)
                            </CardTitle>
                            <CardDescription className="text-xs">
                              Effective thickness{avgMgiLimit ? ` vs ${avgMgiLimit} mm design limit` : ""}
                            </CardDescription>
                          </div>
                          <Badge variant="outline" className="font-mono text-[10px]">MGI</Badge>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <HistoricalTrendChart
                          data={mgiChartData}
                          mode={chartMode}
                          unit=" mm"
                          referenceLine={
                            avgMgiLimit
                              ? { y: avgMgiLimit, label: `${avgMgiLimit} mm limit`, color: "#f59e0b" }
                              : undefined
                          }
                          series={[
                            { key: "avgEffective", label: "Avg MGI", color: "#10b981" },
                            { key: "maxEffective", label: "Max MGI", color: "#ef4444" },
                          ]}
                        />
                      </CardContent>
                    </Card>

                    <Card className="rounded-2xl min-w-0">
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <CardTitle className="text-sm font-bold">
                              Flooded Member Detection (FMD)
                            </CardTitle>
                            <CardDescription className="text-xs">
                              Dry vs Flooded structural members tested per campaign
                            </CardDescription>
                          </div>
                          <Badge variant="outline" className="font-mono text-[10px]">FMD</Badge>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <HistoricalTrendChart
                          data={fmdChartData}
                          mode={chartMode}
                          series={[
                            { key: "dry", label: "Dry Members", color: "#10b981" },
                            { key: "flooded", label: "Flooded Members", color: "#ef4444" },
                          ]}
                        />
                      </CardContent>
                    </Card>
                  </>
                )}
              </div>
            </TabsContent>

            {/* TAB 3: ANOMALY LIFECYCLE MATRIX */}
            <TabsContent value="anomalies" className="m-0">
              <Card className="rounded-2xl">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-bold">Anomaly Lifecycle Comparison Matrix</CardTitle>
                  <CardDescription className="text-xs">
                    Side-by-side counts and baseline-to-latest deltas across selected campaigns
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse min-w-[600px]">
                      <thead>
                        <tr className="border-b border-border text-left text-muted-foreground">
                          <th className="py-2.5 px-3 font-semibold">Anomaly Category</th>
                          {campaigns.map((c) => (
                            <th key={c.key} className="py-2.5 px-3 font-semibold text-right tabular-nums">
                              {c.label}
                              {c.vessel && <div className="font-normal text-[11px]">{c.vessel}</div>}
                            </th>
                          ))}
                          {campaigns.length > 1 && firstCamp && lastCamp && (
                            <th className="py-2.5 px-3 font-semibold text-right">
                              Δ ({firstCamp.year}→{lastCamp.year})
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          { label: "New Anomalies", getter: (c: CampaignComparisonItem) => c.anomalies.newCount, goodUp: false },
                          { label: "Existing (Carry-Over)", getter: (c: CampaignComparisonItem) => c.anomalies.existingCount, goodUp: false },
                          { label: "Recurring", getter: (c: CampaignComparisonItem) => c.anomalies.recurringCount, goodUp: false },
                          { label: "Rectified", getter: (c: CampaignComparisonItem) => c.anomalies.rectifiedCount, goodUp: true },
                          { label: "Closed", getter: (c: CampaignComparisonItem) => c.anomalies.closedCount, goodUp: true },
                          { label: "Net Open Backlog", getter: (c: CampaignComparisonItem) => c.anomalies.openTotal, goodUp: false, bold: true },
                          { label: "  ↳ Priority P1 (Critical)", getter: (c: CampaignComparisonItem) => c.anomalies.p1, goodUp: false },
                          { label: "  ↳ Priority P2 (High)", getter: (c: CampaignComparisonItem) => c.anomalies.p2, goodUp: false },
                          { label: "  ↳ Priority P3 (Moderate)", getter: (c: CampaignComparisonItem) => c.anomalies.p3, goodUp: false },
                        ].map((row) => {
                          const diff =
                            firstCamp && lastCamp ? row.getter(lastCamp) - row.getter(firstCamp) : 0;
                          return (
                            <tr
                              key={row.label}
                              className={cn(
                                "border-b border-border/60 hover:bg-muted/30 transition-colors",
                                row.bold && "bg-muted/30 font-bold"
                              )}
                            >
                              <td className="py-2.5 px-3 whitespace-pre">{row.label}</td>
                              {campaigns.map((c) => (
                                <td key={c.key} className="py-2.5 px-3 text-right tabular-nums">
                                  {row.getter(c)}
                                </td>
                              ))}
                              {campaigns.length > 1 && (
                                <td className="py-2.5 px-3 text-right">
                                  <DeltaBadge value={diff} goodWhenPositive={row.goodUp} />
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* TAB 4: DETERIORATION INDICATORS */}
            <TabsContent value="deterioration" className="m-0">
              <Card className="rounded-2xl">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-bold">Deterioration / Improvement Scorecard</CardTitle>
                  <CardDescription className="text-xs">
                    Criteria-based comparison from {firstCamp?.label} (baseline) to {lastCamp?.label} (latest)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {data.deterioration.length === 0 ? (
                    <div className="text-xs text-muted-foreground py-8 text-center">
                      Select at least 2 campaigns with inspection readings to calculate deterioration indicators.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse min-w-[720px]">
                        <thead>
                          <tr className="border-b border-border text-left text-muted-foreground">
                            <th className="py-2.5 px-3 font-semibold">Inspection Task</th>
                            <th className="py-2.5 px-3 font-semibold">Acceptance Criteria</th>
                            <th className="py-2.5 px-3 font-semibold">Baseline ({firstCamp?.year})</th>
                            <th className="py-2.5 px-3 font-semibold">Latest ({lastCamp?.year})</th>
                            <th className="py-2.5 px-3 font-semibold">Delta</th>
                            <th className="py-2.5 px-3 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.deterioration.map((it) => (
                            <tr
                              key={it.id}
                              className="border-b border-border/60 hover:bg-muted/30 transition-colors align-top"
                            >
                              <td className="py-3 px-3">
                                <div className="font-semibold text-foreground">{it.task}</div>
                                <div className="text-muted-foreground mt-0.5">{it.note}</div>
                              </td>
                              <td className="py-3 px-3 text-muted-foreground font-mono">{it.criteria}</td>
                              <td className="py-3 px-3 tabular-nums">{it.baselineLabel}</td>
                              <td className="py-3 px-3 tabular-nums font-semibold">{it.latestLabel}</td>
                              <td className="py-3 px-3 font-mono font-semibold">{it.deltaLabel}</td>
                              <td className="py-3 px-3">
                                <StatusBadge status={it.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
