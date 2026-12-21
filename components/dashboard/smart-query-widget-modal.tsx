"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Sparkles } from "lucide-react";
import { getCategoryById } from "@/utils/smart-query-schema";
import type { PinnedSmartQueryWidget } from "./types";

interface SavedSmartQueryRow {
  id: string;
  name: string;
  description?: string;
  config: {
    category: string;
    selectedFields: string[];
    computedFields?: any[];
    sorting?: any[];
    conditions?: any[];
  };
}

interface SmartQueryWidgetModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPinWidget: (widget: PinnedSmartQueryWidget) => void;
}

export function SmartQueryWidgetModal({
  open,
  onOpenChange,
  onPinWidget,
}: SmartQueryWidgetModalProps) {
  const [loading, setLoading] = React.useState(false);
  const [savedQueries, setSavedQueries] = React.useState<SavedSmartQueryRow[]>([]);
  const [selectedQueryId, setSelectedQueryId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [groupByField, setGroupByField] = React.useState("");
  const [aggregation, setAggregation] = React.useState<"count" | "avg" | "sum" | "max">("count");
  const [metricField, setMetricField] = React.useState("");
  const [chartStyle, setChartStyle] = React.useState<"bar" | "line" | "area">("bar");

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    fetch("/api/smart-query/saved")
      .then((r) => r.json())
      .then((res) => {
        if (!active) return;
        const list: SavedSmartQueryRow[] = res?.data || [];
        setSavedQueries(list);
        if (list.length > 0 && !selectedQueryId) {
          const first = list[0];
          setSelectedQueryId(first.id);
          setTitle(first.name);
          const fields = first.config?.selectedFields || [];
          if (fields.length > 0) setGroupByField(fields[0]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, selectedQueryId]);

  const selectedQuery = React.useMemo(
    () => savedQueries.find((q) => q.id === selectedQueryId) || null,
    [savedQueries, selectedQueryId]
  );

  const availableFields = React.useMemo(() => {
    if (!selectedQuery) return [];
    const cat = getCategoryById(selectedQuery.config?.category);
    const keys = selectedQuery.config?.selectedFields || [];
    return keys.map((k) => ({
      key: k,
      label: cat?.fields.find((f) => f.key === k)?.label || k,
      dataType: cat?.fields.find((f) => f.key === k)?.dataType || "text",
    }));
  }, [selectedQuery]);

  const handleQueryChange = (id: string) => {
    setSelectedQueryId(id);
    const q = savedQueries.find((x) => x.id === id);
    if (q) {
      setTitle(q.name);
      const fields = q.config?.selectedFields || [];
      setGroupByField(fields[0] || "");
      setMetricField(fields[1] || fields[0] || "");
    }
  };

  const handleSubmit = () => {
    if (!selectedQuery || !groupByField) return;
    onPinWidget({
      id: `sq_${Date.now()}`,
      queryId: selectedQuery.id,
      title: title.trim() || selectedQuery.name,
      category: selectedQuery.config?.category || "inspection_records",
      groupByField,
      metricField: aggregation === "count" ? groupByField : metricField || groupByField,
      aggregation,
      chartStyle,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Sparkles className="w-4 h-4 text-blue-500" />
            Plot New Chart from Smart Query
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading saved Smart Queries...
          </div>
        ) : savedQueries.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No saved Smart Queries found
            </p>
            <p className="text-xs text-slate-500">
              Create and save a query in Utilities → Smart Query first, then pin it as a chart here.
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Saved Smart Query</Label>
              <select
                value={selectedQueryId}
                onChange={(e) => handleQueryChange(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                {savedQueries.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name} ({q.config?.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Chart Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Riser Clamp Anomalies by Structure"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Group By (X-Axis)</Label>
                <select
                  value={groupByField}
                  onChange={(e) => setGroupByField(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  {availableFields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Aggregation</Label>
                <select
                  value={aggregation}
                  onChange={(e) => setAggregation(e.target.value as any)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="count">Count of Records</option>
                  <option value="avg">Average (Numeric Field)</option>
                  <option value="sum">Sum (Numeric Field)</option>
                  <option value="max">Maximum (Numeric Field)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {aggregation !== "count" && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Metric Field (Y-Axis)</Label>
                  <select
                    value={metricField}
                    onChange={(e) => setMetricField(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    {availableFields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Chart Style</Label>
                <select
                  value={chartStyle}
                  onChange={(e) => setChartStyle(e.target.value as any)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="bar">Bar Chart</option>
                  <option value="line">Line Chart</option>
                  <option value="area">Area Chart</option>
                </select>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleSubmit}
            disabled={!selectedQuery || !groupByField}
          >
            Pin Chart to Dashboard
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
