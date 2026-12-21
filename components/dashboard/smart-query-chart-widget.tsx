"use client";

import * as React from "react";
import { X } from "lucide-react";
import { AnalyticsChartCard } from "./analytics-chart-card";
import type { DrillDownItem, PinnedSmartQueryWidget } from "./types";

interface SmartQueryChartWidgetProps {
  widget: PinnedSmartQueryWidget;
  onRemove: (id: string) => void;
  onDrillDown: (title: string, rows: DrillDownItem[]) => void;
}

export function SmartQueryChartWidget({
  widget,
  onRemove,
  onDrillDown,
}: SmartQueryChartWidgetProps) {
  const [chartData, setChartData] = React.useState<any[]>([]);
  const [rawRows, setRawRows] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const savedRes = await fetch("/api/smart-query/saved");
        const savedJson = await savedRes.json();
        const saved = (savedJson?.data || []).find((q: any) => q.id === widget.queryId);
        if (!saved || !active) {
          setLoading(false);
          return;
        }

        const execRes = await fetch("/api/smart-query/execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: saved.config.category,
            selectedFields: Array.from(
              new Set([...(saved.config.selectedFields || []), widget.groupByField, widget.metricField])
            ),
            computedFields: saved.config.computedFields || [],
            sorting: saved.config.sorting || [],
            conditions: saved.config.conditions || [],
            limit: 1000,
          }),
        });
        const execJson = await execRes.json();
        const rows: any[] = execJson?.data || [];
        if (!active) return;
        setRawRows(rows);

        const groups: Record<string, { label: string; sum: number; count: number; max: number }> = {};
        rows.forEach((r) => {
          const key = String(r[widget.groupByField] ?? "N/A").trim() || "N/A";
          if (!groups[key]) groups[key] = { label: key, sum: 0, count: 0, max: -Infinity };
          groups[key].count++;
          const num = Number(String(r[widget.metricField] ?? "").replace(/[^0-9.\-]/g, ""));
          if (!isNaN(num)) {
            groups[key].sum += num;
            if (num > groups[key].max) groups[key].max = num;
          }
        });

        const aggregated = Object.values(groups)
          .map((g) => {
            let value = g.count;
            if (widget.aggregation === "sum") value = Math.round(g.sum * 100) / 100;
            else if (widget.aggregation === "avg") value = g.count > 0 ? Math.round((g.sum / g.count) * 100) / 100 : 0;
            else if (widget.aggregation === "max") value = g.max === -Infinity ? 0 : g.max;
            return { name: g.label, value };
          })
          .slice(0, 20);

        setChartData(aggregated);
      } catch {
        // ignore
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [widget]);

  const handleDrill = () => {
    const mapped: DrillDownItem[] = rawRows.slice(0, 100).map((r) => ({
      structure: r.structure_name || r.title || "-",
      field: r.structure_field || r.pfield || "-",
      componentQid: r.component_qid || r.component_id_str || "-",
      metric: `${widget.groupByField}: ${r[widget.groupByField] ?? "-"} | ${widget.metricField}: ${r[widget.metricField] ?? "-"}`,
      priority: r.priority_code || "Normal",
      status: r.status || "-",
      date: r.inspection_date || r.disc_date || r.cr_date || "-",
    }));
    onDrillDown(`Smart Query: ${widget.title}`, mapped);
  };

  return (
    <AnalyticsChartCard
      title={widget.title}
      subtitle={loading ? "Executing live Smart Query..." : `${widget.aggregation.toUpperCase()} by ${widget.groupByField}`}
      data={chartData}
      xKey="name"
      defaultStyle={widget.chartStyle}
      allowedStyles={["bar", "line", "area"]}
      series={[{ key: "value", label: widget.aggregation.toUpperCase(), color: "#3b82f6" }]}
      sourceLabel={`Smart Query • ${widget.category}`}
      onDrillDown={handleDrill}
      headerExtra={
        <div className="flex items-center gap-1">
          <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[10px] font-bold uppercase">
            Smart Query
          </span>
          <button
            type="button"
            onClick={() => onRemove(widget.id)}
            title="Remove widget"
            className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-red-500 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      }
    />
  );
}
