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
import { ArrowUpRight, BarChart3 } from "lucide-react";
import type { ChartStyle } from "./types";

export interface SeriesConfig {
  key: string;
  label: string;
  color: string;
  stackId?: string;
}

interface AnalyticsChartCardProps {
  title: string;
  subtitle: string;
  data: any[];
  xKey: string;
  series: SeriesConfig[];
  defaultStyle?: ChartStyle;
  allowedStyles?: ChartStyle[];
  referenceLine?: { y: number; label: string; color?: string };
  yAxisUnit?: string;
  sourceLabel: string;
  onDrillDown?: () => void;
  headerExtra?: React.ReactNode;
}

const STYLE_LABELS: Record<ChartStyle, string> = {
  stacked: "Stacked Bar",
  bar: "Grouped Bar",
  line: "Line Chart",
  area: "Area Chart",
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
  yAxisUnit = "",
  sourceLabel,
  onDrillDown,
  headerExtra,
}: AnalyticsChartCardProps) {
  const [style, setStyle] = React.useState<ChartStyle>(defaultStyle);

  const renderChart = () => {
    if (!data || data.length === 0) {
      return (
        <div className="h-full flex flex-col items-center justify-center text-center px-4 text-slate-400 dark:text-slate-500">
          <BarChart3 className="h-8 w-8 mb-2 opacity-40" />
          <p className="text-xs font-semibold">No inspection data for this selection</p>
          <p className="text-[11px] opacity-75 mt-0.5">Try selecting Region or another Oil Field / Structure.</p>
        </div>
      );
    }

    const renderAxes = () => [
      <CartesianGrid key="grid" strokeDasharray="3 3" vertical={false} stroke="rgba(148, 163, 184, 0.2)" />,
      <XAxis
        key="xaxis"
        dataKey={xKey}
        tick={{ fontSize: 11, fill: "#64748b" }}
        tickLine={false}
        axisLine={false}
      />,
      <YAxis
        key="yaxis"
        tick={{ fontSize: 11, fill: "#64748b" }}
        tickLine={false}
        axisLine={false}
        unit={yAxisUnit}
        width={56}
        domain={["auto", "auto"]}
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
      <Legend key="legend" wrapperStyle={{ fontSize: "11px" }} />,
      referenceLine ? (
        <ReferenceLine
          key="refline"
          y={referenceLine.y}
          stroke={referenceLine.color || "#f59e0b"}
          strokeDasharray="4 4"
          label={{
            value: referenceLine.label,
            position: "insideTopRight",
            fill: referenceLine.color || "#f59e0b",
            fontSize: 10,
            fontWeight: 700,
          }}
        />
      ) : null,
    ];

    // If only 1 data point exists and style is line/area, render BarChart so it's clearly visible instead of a single dot
    const effectiveStyle: ChartStyle =
      data.length === 1 && (style === "line" || style === "area") ? "bar" : style;

    if (effectiveStyle === "line") {
      return (
        <LineChart data={data} margin={{ top: 12, right: 16, left: 0, bottom: 0 }} onClick={onDrillDown}>
          {renderAxes()}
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
            />
          ))}
        </LineChart>
      );
    }

    if (effectiveStyle === "area") {
      return (
        <AreaChart data={data} margin={{ top: 12, right: 16, left: 0, bottom: 0 }} onClick={onDrillDown}>
          {renderAxes()}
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
            />
          ))}
        </AreaChart>
      );
    }

    return (
      <BarChart data={data} margin={{ top: 12, right: 16, left: 0, bottom: 0 }} onClick={onDrillDown}>
        {renderAxes()}
        {series.map((s) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.label}
            fill={s.color}
            stackId={effectiveStyle === "stacked" ? s.stackId || "stack" : undefined}
            radius={[4, 4, 0, 0]}
            maxBarSize={56}
            className={onDrillDown ? "cursor-pointer" : undefined}
          />
        ))}
      </BarChart>
    );
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-4 sm:p-5 flex flex-col justify-between gap-3 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">{title}</h3>
            {headerExtra}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        </div>

        <select
          aria-label={`Chart style for ${title}`}
          value={style}
          onChange={(e) => setStyle(e.target.value as ChartStyle)}
          className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0 focus:outline-none focus:ring-1 focus:ring-blue-500"
        >
          {allowedStyles.map((st) => (
            <option key={st} value={st}>
              {STYLE_LABELS[st]}
            </option>
          ))}
        </select>
      </div>

      <div className="w-full h-[220px] sm:h-[240px]">
        <ResponsiveContainer width="100%" height="100%">
          {renderChart()}
        </ResponsiveContainer>
      </div>

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
        <span className="text-slate-400 dark:text-slate-500 truncate">{sourceLabel}</span>
        {onDrillDown && (
          <button
            type="button"
            onClick={onDrillDown}
            className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
          >
            Drill Down <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
