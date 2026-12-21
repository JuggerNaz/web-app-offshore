"use client";

import * as React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { exportQueryResults } from "@/utils/smart-query-export";
import type { ChartStyle, DrillBreadcrumb, DrillDownItem, GroupByDimension } from "./types";

export interface SeriesConfig {
  key: string;
  label: string;
  color: string;
  stackId?: string;
}

type ViewLimit = "10" | "25" | "fit" | "scroll";

interface AnalyticsChartCardProps {
  title: string;
  subtitle: string;
  data: any[];
  xKey: string;
  series: SeriesConfig[];
  defaultStyle?: ChartStyle;
  allowedStyles?: ChartStyle[];
  referenceLine?: { y: number; label: string; color?: string };
  referenceLines?: Array<{ y: number; label: string; color?: string }>;
  yDomain?: [number | "auto", number | "auto"];
  yAxisUnit?: string;
  sourceLabel: string;
  onDrillDown?: () => void;
  headerExtra?: React.ReactNode;
  groupBy?: GroupByDimension;
  allowedGroupBy?: GroupByDimension[];
  onGroupByChange?: (dim: GroupByDimension) => void;
  breadcrumbs?: DrillBreadcrumb[];
  onBreadcrumbReset?: () => void;
  onBreadcrumbBack?: () => void;
  onItemClick?: (label: string) => void;
  records?: DrillDownItem[];
  loading?: boolean;
  isSelected?: boolean;
  onToggleSelect?: () => void;
  onRemove?: () => void;
}

const STYLE_LABELS: Record<ChartStyle, string> = {
  stacked: "Stacked Bar",
  bar: "Grouped Bar",
  line: "Line Chart",
  area: "Area Chart",
};

const GROUP_BY_LABELS: Record<GroupByDimension, string> = {
  field: "By Oil Field",
  structure: "By Structure",
  zone: "By Elevation Zone",
  component: "By Component",
  year: "By Year",
};

export function AnalyticsChartCard({
  title,
  subtitle,
  data,
  xKey,
  series,
  defaultStyle = "bar",
  allowedStyles = ["bar", "line", "area"],
  referenceLine,
  referenceLines,
  yDomain,
  yAxisUnit = "",
  sourceLabel,
  onDrillDown,
  headerExtra,
  groupBy,
  allowedGroupBy = ["field", "structure", "zone", "year", "component"],
  onGroupByChange,
  breadcrumbs = [],
  onBreadcrumbReset,
  onBreadcrumbBack,
  onItemClick,
  records = [],
  loading = false,
  isSelected = false,
  onToggleSelect,
  onRemove,
}: AnalyticsChartCardProps) {
  const [style, setStyle] = React.useState<ChartStyle>(defaultStyle);
  const [isMaximized, setIsMaximized] = React.useState(false);
  const [viewLimit, setViewLimit] = React.useState<ViewLimit>("10");
  const [zoomRange, setZoomRange] = React.useState<{ startIndex: number; endIndex: number } | null>(null);
  const cardScrollRef = React.useRef<HTMLDivElement | null>(null);
  const modalScrollRef = React.useRef<HTMLDivElement | null>(null);

  // Reset to Top 10 and clear zoom whenever underlying dataset changes
  React.useEffect(() => {
    setViewLimit("10");
    setZoomRange(null);
  }, [data]);

  // Reset horizontal scroll position to 0 whenever view mode, zoom, style, groupBy, or data changes
  React.useEffect(() => {
    if (cardScrollRef.current) cardScrollRef.current.scrollLeft = 0;
    if (modalScrollRef.current) modalScrollRef.current.scrollLeft = 0;
  }, [viewLimit, zoomRange, style, groupBy, data]);

  const baseData = React.useMemo(() => {
    if (!data || data.length === 0) return [];
    if (data.length <= 10 || viewLimit === "fit" || viewLimit === "scroll") return data;

    const limit = viewLimit === "10" ? 10 : 25;
    const sortKey =
      series.find((s) => s.key === "open" || s.key === "maxEffective" || s.key === "worstCp" || s.key === "maxDepletion" || s.key === "maxScour")?.key ||
      series[0]?.key;

    if (!sortKey) return data.slice(0, limit);
    return [...data]
      .sort((a, b) => (Number(b?.[sortKey]) || 0) - (Number(a?.[sortKey]) || 0))
      .slice(0, limit);
  }, [data, viewLimit, series]);

  const visibleData = React.useMemo(() => {
    if (!zoomRange) return baseData;
    const start = Math.max(0, Math.min(zoomRange.startIndex, baseData.length - 1));
    const end = Math.max(start, Math.min(zoomRange.endIndex, baseData.length - 1));
    return baseData.slice(start, end + 1);
  }, [baseData, zoomRange]);

  const handleZoomIn = () => {
    if (baseData.length <= 4) return;
    const curStart = zoomRange ? zoomRange.startIndex : 0;
    const curEnd = zoomRange ? zoomRange.endIndex : baseData.length - 1;
    const span = curEnd - curStart + 1;
    if (span <= 4) return;
    const nextSpan = Math.max(4, Math.floor(span * 0.5));
    const mid = Math.floor((curStart + curEnd) / 2);
    const nextStart = Math.max(0, mid - Math.floor(nextSpan / 2));
    const nextEnd = Math.min(baseData.length - 1, nextStart + nextSpan - 1);
    setZoomRange({ startIndex: nextStart, endIndex: nextEnd });
  };

  const handleZoomOut = () => {
    if (!zoomRange) return;
    const span = zoomRange.endIndex - zoomRange.startIndex + 1;
    const nextSpan = Math.min(baseData.length, Math.ceil(span * 2));
    if (nextSpan >= baseData.length) {
      setZoomRange(null);
      return;
    }
    const mid = Math.floor((zoomRange.startIndex + zoomRange.endIndex) / 2);
    const nextStart = Math.max(0, mid - Math.floor(nextSpan / 2));
    const nextEnd = Math.min(baseData.length - 1, nextStart + nextSpan - 1);
    setZoomRange({ startIndex: nextStart, endIndex: nextEnd });
  };

  const handleChartClick = (state: any) => {
    if (!onItemClick) return;
    const label = state?.activeLabel ?? state?.activePayload?.[0]?.payload?.[xKey];
    if (label != null && String(label).trim() !== "") {
      onItemClick(String(label));
    }
  };

  const maxLabelLen = React.useMemo(() => {
    if (!visibleData || visibleData.length === 0) return 0;
    return visibleData.reduce((max, row) => Math.max(max, String(row?.[xKey] ?? "").length), 0);
  }, [visibleData, xKey]);

  const isScrollable = viewLimit === "scroll" && visibleData.length > 10;
  const isDenseFit = viewLimit === "fit" && visibleData.length > 12;

  const needsAngle = (maximized: boolean) => {
    if (isScrollable) return true;
    if (maximized) return visibleData.length > 10 || maxLabelLen > 18;
    return visibleData.length > 4 || maxLabelLen > 9;
  };

  const truncateTick = (val: any, maxLen: number) => {
    const s = String(val ?? "");
    return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
  };

  const handleExportChart = (mode: "summary" | "records", format: "xlsx" | "csv" | "json") => {
    const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    if (mode === "summary") {
      const cols = [
        { key: xKey, label: groupBy ? GROUP_BY_LABELS[groupBy].replace("By ", "") : "Category" },
        ...series.map((s) => ({ key: s.key, label: s.label })),
      ];
      exportQueryResults({
        filename: `${safeName}-summary`,
        format,
        columns: cols,
        data: visibleData || [],
      });
    } else {
      exportQueryResults({
        filename: `${safeName}-records`,
        format,
        columns: [
          { key: "structure", label: "Structure" },
          { key: "field", label: "Oil Field" },
          { key: "componentQid", label: "Component QID" },
          { key: "metric", label: "Metric / Finding" },
          { key: "priority", label: "Priority" },
          { key: "status", label: "Status" },
          { key: "date", label: "Date" },
        ],
        data: records || [],
      });
    }
  };

  const renderAxes = (maximized: boolean) => {
    const angled = needsAngle(maximized);
    return [
      <CartesianGrid key="grid" strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.2)" />,
      <XAxis
        key="xaxis"
        dataKey={xKey}
        tick={{ fontSize: maximized ? 11 : 10, fill: "#64748b" }}
        tickLine={false}
        axisLine={false}
        interval={isDenseFit ? "preserveStartEnd" : 0}
        minTickGap={isDenseFit ? 18 : 4}
        angle={angled ? -28 : 0}
        textAnchor={angled ? "end" : "middle"}
        height={angled ? (maximized ? 70 : 62) : 32}
        tickFormatter={(v) => truncateTick(v, maximized || isScrollable ? 22 : 16)}
      />,
      <YAxis
        key="yaxis"
        tick={{ fontSize: maximized ? 12 : 11, fill: "#64748b" }}
        tickLine={false}
        axisLine={false}
        unit={yAxisUnit}
        width={60}
        domain={yDomain || ["auto", "auto"]}
      />,
      <Tooltip
        key="tooltip"
        contentStyle={{
          borderRadius: "12px",
          border: "1px solid rgba(148, 163, 184, 0.25)",
          backgroundColor: "rgba(15, 23, 42, 0.94)",
          color: "#f8fafc",
          fontSize: "12px",
        }}
      />,
      <Legend key="legend" wrapperStyle={{ fontSize: "11px", paddingTop: "4px" }} />,
      ...[referenceLine, ...(referenceLines || [])]
        .filter((rl): rl is { y: number; label: string; color?: string } => Boolean(rl))
        .map((rl, idx) => (
          <ReferenceLine
            key={`refline-${idx}`}
            y={rl.y}
            stroke={rl.color || "#f59e0b"}
            strokeDasharray="4 4"
            label={{
              value: rl.label,
              position: "right",
              fill: rl.color || "#f59e0b",
              fontSize: 10,
              fontWeight: 700,
            }}
          />
        )),
    ];
  };

  const renderChart = (maximized: boolean) => {
    if (!visibleData || visibleData.length === 0) {
      return (
        <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-400 dark:text-slate-500">
          <BarChart3 className="h-8 w-8 mb-2 opacity-40" />
          <p className="text-xs font-semibold">No inspection data for this selection</p>
          <p className="text-[11px] opacity-75 mt-0.5">Try selecting Region or another Oil Field / Structure.</p>
        </div>
      );
    }

    const effectiveStyle: ChartStyle =
      visibleData.length === 1 && (style === "line" || style === "area") ? "bar" : style;

    const hasRefLines = Boolean(referenceLine || (referenceLines && referenceLines.length > 0));
    const margin = {
      top: 12,
      right: hasRefLines ? 86 : 16,
      left: 0,
      bottom: needsAngle(maximized) ? 8 : 0,
    };

    if (effectiveStyle === "line") {
      return (
        <LineChart data={visibleData} margin={margin} onClick={handleChartClick}>
          {renderAxes(maximized)}
          {series.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={2.5}
              dot={{ r: 3.5 }}
              activeDot={{ r: 5 }}
              className={onItemClick ? "cursor-pointer" : undefined}
            />
          ))}
        </LineChart>
      );
    }

    if (effectiveStyle === "area") {
      return (
        <AreaChart data={visibleData} margin={margin} onClick={handleChartClick}>
          {renderAxes(maximized)}
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              fill={s.color}
              fillOpacity={0.2}
              strokeWidth={2}
              className={onItemClick ? "cursor-pointer" : undefined}
            />
          ))}
        </AreaChart>
      );
    }

    return (
      <BarChart data={visibleData} margin={margin} onClick={handleChartClick}>
        {renderAxes(maximized)}
        {series.map((s) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.label}
            fill={s.color}
            stackId={effectiveStyle === "stacked" ? s.stackId || "stack" : undefined}
            radius={[4, 4, 0, 0]}
            maxBarSize={maximized ? 72 : 48}
            className={onItemClick ? "cursor-pointer" : undefined}
          />
        ))}
      </BarChart>
    );
  };

  const renderToolbar = () => (
    <div className="flex flex-wrap items-center justify-between gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {groupBy && onGroupByChange && (
          <select
            aria-label={`Group by for ${title}`}
            value={groupBy}
            onChange={(e) => onGroupByChange(e.target.value as GroupByDimension)}
            className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            {allowedGroupBy.map((dim) => (
              <option key={dim} value={dim}>
                {GROUP_BY_LABELS[dim]}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label={`Chart style for ${title}`}
          value={style}
          onChange={(e) => setStyle(e.target.value as ChartStyle)}
          className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
        >
          {allowedStyles.map((st) => (
            <option key={st} value={st}>
              {STYLE_LABELS[st]}
            </option>
          ))}
        </select>
      </div>

      {/* Top-N / Fit All / Scroll All + Zoom In/Out */}
      {data.length > 4 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {data.length > 10 && (
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-bold">
              {(
                [
                  { id: "10", label: "Top 10" },
                  ...(data.length > 25 ? [{ id: "25", label: "Top 25" }] : []),
                  { id: "fit", label: `All (${data.length})` },
                  { id: "scroll", label: "Scroll" },
                ] as Array<{ id: ViewLimit; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setViewLimit(opt.id);
                    setZoomRange(null);
                  }}
                  className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                    viewLimit === opt.id
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleZoomIn}
              title="Zoom in"
              className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={!zoomRange}
              title="Zoom out"
              className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            {zoomRange && (
              <button
                type="button"
                onClick={() => setZoomRange(null)}
                title="Reset zoom"
                className="h-7 px-2 inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const renderBreadcrumbs = () =>
    breadcrumbs.length > 0 && (
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-[11px]">
        <div className="flex items-center gap-1 flex-wrap min-w-0">
          <button
            type="button"
            onClick={onBreadcrumbBack}
            className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400 hover:underline mr-1 cursor-pointer"
            title="Go back one level"
          >
            <ArrowLeft className="w-3 h-3" /> Back
          </button>
          {breadcrumbs.map((b) => (
            <React.Fragment key={`${b.dimension}-${b.value}`}>
              <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[140px]">
                {b.value}
              </span>
            </React.Fragment>
          ))}
        </div>
        {onBreadcrumbReset && (
          <button
            type="button"
            onClick={onBreadcrumbReset}
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 shrink-0 cursor-pointer"
            title="Reset to top level"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        )}
      </div>
    );

  const renderChartBody = (maximized: boolean) => {
    const minCanvasWidth = isScrollable ? Math.max(visibleData.length * 56, 520) : undefined;
    return (
      <div
        ref={maximized ? modalScrollRef : cardScrollRef}
        className={`w-full ${
          maximized
            ? "h-[55vh] min-h-[340px]"
            : isSelected
              ? "h-[245px] sm:h-[265px]"
              : "h-[195px] sm:h-[210px]"
        } relative overflow-x-auto overflow-y-hidden custom-scrollbar transition-all`}
      >
        {loading && (
          <div className="absolute inset-0 z-10 bg-white/60 dark:bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center rounded-xl">
            <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
          </div>
        )}
        <div
          style={{
            width: minCanvasWidth ? `${minCanvasWidth}px` : "100%",
            height: "100%",
          }}
        >
          <ResponsiveContainer width="100%" height="100%">
            {renderChart(maximized)}
          </ResponsiveContainer>
        </div>
      </div>
    );
  };

  const renderFooter = () => (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
      <span className="text-slate-400 dark:text-slate-500 truncate">
        {onItemClick ? `${sourceLabel} • Click bar to drill down` : sourceLabel}
      </span>
      <div className="flex items-center gap-2.5 shrink-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <Download className="w-3 h-3" /> Export
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={() => handleExportChart("summary", "xlsx")}>
              Plotted Chart Summary (.xlsx)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleExportChart("summary", "csv")}>
              Plotted Chart Summary (.csv)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleExportChart("records", "xlsx")}>
              Underlying Records (.xlsx)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleExportChart("records", "csv")}>
              Underlying Records (.csv)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleExportChart("records", "json")}>
              Power BI Dataset (.json)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {onDrillDown && (
          <button
            type="button"
            onClick={onDrillDown}
            className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            View Records <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <div
        onClick={() => {
          if (!isSelected && onToggleSelect) onToggleSelect();
        }}
        className={`rounded-2xl bg-white dark:bg-slate-900 border shadow-sm p-3.5 sm:p-4 flex flex-col justify-between gap-2 transition-all relative ${
          isSelected
            ? "border-blue-500 ring-2 ring-blue-500/30 shadow-lg md:col-span-2"
            : "border-slate-200 dark:border-slate-800 hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer"
        }`}
      >
        <div className="space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                {title}
              </h3>
              {headerExtra}
            </div>
            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              {onToggleSelect && (
                <button
                  type="button"
                  onClick={onToggleSelect}
                  title={isSelected ? "Collapse options" : "Expand options & details"}
                  className={`h-6 px-1.5 inline-flex items-center gap-1 rounded-md border text-[10px] font-semibold cursor-pointer ${
                    isSelected
                      ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                      : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span className="hidden sm:inline">{isSelected ? "Done" : "Options"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMaximized(true)}
                title="Maximize chart"
                className="h-6 w-6 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
              {onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  title="Hide / remove chart from dashboard"
                  className="h-6 w-6 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-400 hover:text-red-500 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={subtitle}>
            {subtitle}
          </p>
        </div>

        {(isSelected || !onToggleSelect) && renderToolbar()}
        {renderBreadcrumbs()}
        {renderChartBody(false)}
        {renderFooter()}
      </div>

      {/* Maximized Full-Screen Chart Dialog */}
      <Dialog open={isMaximized} onOpenChange={setIsMaximized}>
        <DialogContent className="max-w-6xl w-[95vw] max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 p-5 gap-3">
          <DialogHeader className="space-y-2 pr-6">
            <div className="flex items-center justify-between gap-2">
              <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white truncate">
                {title}
              </DialogTitle>
              <button
                type="button"
                onClick={() => setIsMaximized(false)}
                title="Minimize chart"
                className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            {renderToolbar()}
          </DialogHeader>

          {renderBreadcrumbs()}
          {renderChartBody(true)}
          {renderFooter()}
        </DialogContent>
      </Dialog>
    </>
  );
}
