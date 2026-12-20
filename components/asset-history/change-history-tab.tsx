"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/utils/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { History, RefreshCw, Search, User, Calendar, ArrowRight, FileDiff } from "lucide-react";

interface ChangeItem {
  field: string;
  label: string;
  oldValue: string | number | boolean | null;
  newValue: string | number | boolean | null;
}

interface HistoryEntry {
  id: number;
  asset_type: string;
  asset_id: number;
  action: "CREATE" | "UPDATE" | string;
  changed_by: string | null;
  changed_by_name: string | null;
  changed_at: string;
  changes: ChangeItem[];
  summary: string | null;
}

function formatDisplayValue(val: any): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  return String(val);
}

function formatDateTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function ChangeHistoryTab({
  assetType,
  assetId,
}: {
  assetType: "platform" | "pipeline";
  assetId: number | string;
}) {
  const numericId = Number(assetId);
  const [search, setSearch] = useState("");

  const { data, error, isLoading, mutate, isValidating } = useSWR(
    numericId > 0 ? `/api/asset-history/${assetType}/${numericId}` : null,
    fetcher,
    { revalidateOnFocus: true }
  );

  const entries: HistoryEntry[] = Array.isArray(data?.data) ? data.data : [];
  const tableMissing = Boolean(data?.tableMissing);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) => {
      if ((entry.changed_by_name || "").toLowerCase().includes(q)) return true;
      if ((entry.summary || "").toLowerCase().includes(q)) return true;
      if ((entry.action || "").toLowerCase().includes(q)) return true;
      return (entry.changes || []).some(
        (c) =>
          (c.label || "").toLowerCase().includes(q) ||
          (c.field || "").toLowerCase().includes(q) ||
          formatDisplayValue(c.oldValue).toLowerCase().includes(q) ||
          formatDisplayValue(c.newValue).toLowerCase().includes(q)
      );
    });
  }, [entries, search]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 sm:p-6">
      <Card className="shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4 border-b">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-blue-500" />
            <div>
              <CardTitle className="text-lg">Change History / Audit Log</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Tracks all modifications made to this {assetType}&apos;s details, including user, timestamp, and field-level diffs.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by user or field..."
                className="pl-8 h-9 text-xs"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => mutate()}
              disabled={isValidating}
              className="h-9 gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isValidating ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="w-8 h-8 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin" />
            </div>
          ) : error ? (
            <div className="text-center py-12 text-sm text-red-500">
              Failed to load change history.
            </div>
          ) : tableMissing ? (
            <div className="text-center py-12 space-y-2">
              <FileDiff className="h-8 w-8 text-amber-500 mx-auto" />
              <p className="text-sm font-semibold">Audit Log Table Not Initialized</p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Run migration <code className="px-1 py-0.5 rounded bg-muted">20261216_add_asset_change_history.sql</code> in Supabase to enable recording and viewing change history.
              </p>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="text-center py-16 space-y-2">
              <History className="h-9 w-9 text-muted-foreground/40 mx-auto" />
              <p className="text-sm font-semibold text-muted-foreground">
                {search ? "No matching change records found" : "No changes recorded yet"}
              </p>
              <p className="text-xs text-muted-foreground">
                {search
                  ? "Try clearing or adjusting your search filter."
                  : `Future edits saved to this ${assetType} will appear here automatically.`}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredEntries.map((entry) => {
                const changes = Array.isArray(entry.changes) ? entry.changes : [];
                const isCreate = entry.action === "CREATE";
                return (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200/70 dark:border-slate-800/70">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                            isCreate
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                          }`}
                        >
                          {isCreate ? "Created" : "Updated"}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <User className="h-3.5 w-3.5 text-muted-foreground" />
                          {entry.changed_by_name || "System"}
                        </span>
                        {entry.summary && (
                          <span className="text-xs text-muted-foreground hidden md:inline">
                            • {entry.summary}
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDateTime(entry.changed_at)}
                      </span>
                    </div>

                    {changes.length > 0 && (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                        {changes.map((change, idx) => (
                          <div
                            key={`${entry.id}-${change.field}-${idx}`}
                            className="grid grid-cols-1 md:grid-cols-12 gap-2 px-4 py-2.5 text-xs items-center"
                          >
                            <div className="md:col-span-4 font-semibold text-foreground">
                              {change.label || change.field}
                            </div>
                            <div className="md:col-span-8 flex items-center gap-2 flex-wrap">
                              {!isCreate && (
                                <>
                                  <span className="px-2 py-0.5 rounded bg-red-500/10 text-red-600 dark:text-red-400 line-through">
                                    {formatDisplayValue(change.oldValue)}
                                  </span>
                                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                </>
                              )}
                              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-medium">
                                {formatDisplayValue(change.newValue)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
