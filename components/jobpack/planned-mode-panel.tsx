"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { format } from "date-fns";
import {
  AlertCircle,
  Calendar,
  Check,
  ExternalLink,
  Layers,
  Package,
  Plus,
  RefreshCw,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  PlannedStructure,
  PlannedTask,
  PlanningRecord,
  formatFrequencyDays,
  parsePlanDate,
} from "@/utils/planning-types";
import { fetcher } from "@/utils/utils";
import { cn } from "@/lib/utils";

export interface SelectedPlanTaskSelection {
  planId: number;
  planName: string;
  tasks: PlannedTask[];
  structures: PlannedStructure[];
}

interface PlannedModePanelProps {
  isClosed?: boolean;
  tasktype: "STRUCTURE" | "COMPONENT";
  defaultStartDate?: string;
  selectedPlanIds: number[];
  /** Map of `${planId}:${taskCode}` -> boolean */
  selectedPlanTasks: Record<string, boolean>;
  onChangeSelection: (
    planIds: number[],
    planTasks: Record<string, boolean>,
    plans: PlanningRecord[]
  ) => void;
  onApplyPlansToScope: (
    plans: PlanningRecord[],
    planTasks: Record<string, boolean>
  ) => void;
  onSwitchToInstant: () => void;
}

export function PlannedModePanel({
  isClosed = false,
  tasktype,
  defaultStartDate,
  selectedPlanIds,
  selectedPlanTasks,
  onChangeSelection,
  onApplyPlansToScope,
  onSwitchToInstant,
}: PlannedModePanelProps) {
  const initialFrom = useMemo(() => {
    if (defaultStartDate) {
      const parsed = parsePlanDate(defaultStartDate);
      if (parsed) return format(parsed, "yyyy-MM-dd");
    }
    return format(new Date(), "yyyy-MM-dd");
  }, [defaultStartDate]);

  const [fromDate, setFromDate] = useState<string>(initialFrom);
  const [toDate, setToDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 90);
    return format(d, "yyyy-MM-dd");
  });

  const {
    data: plansRes,
    isLoading,
    mutate,
  } = useSWR("/api/inspection-planning?recordType=PLAN&pageSize=200", fetcher);

  const allPlans: PlanningRecord[] = useMemo(() => plansRes?.data || [], [plansRes]);

  // Filter PENDING plans whose inspectionDate falls within [fromDate, toDate] and match tasktype
  const matchingPlans = useMemo(() => {
    const from = parsePlanDate(fromDate);
    const to = parsePlanDate(toDate);

    return allPlans.filter((p) => {
      const meta = p.metadata;
      if (!meta) return false;
      // Only include PENDING plans (exclude DRAFT and already-ACTIVE plans)
      if (meta.status !== "PENDING" || meta.linkedJobpack?.id) return false;
      const planTaskType = meta.tasktype === "COMPONENT" ? "COMPONENT" : "STRUCTURE";
      if (planTaskType !== tasktype) return false;
      const d = parsePlanDate(meta.inspectionDate);
      if (!d) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    });
  }, [allPlans, fromDate, toDate, tasktype]);

  const selectedPlansInOrder = useMemo(() => {
    return selectedPlanIds
      .map((id) => allPlans.find((p) => p.id === id))
      .filter((p): p is PlanningRecord => Boolean(p));
  }, [selectedPlanIds, allPlans]);

  // Track which task codes are already claimed by an earlier selected plan
  const firstClaimByTaskCode = useMemo(() => {
    const map = new Map<string, number>();
    for (const plan of selectedPlansInOrder) {
      for (const t of plan.metadata?.tasks || []) {
        if (!map.has(t.code)) {
          map.set(t.code, plan.id);
        }
      }
    }
    return map;
  }, [selectedPlansInOrder]);

  const togglePlan = (plan: PlanningRecord) => {
    if (isClosed) return;
    const exists = selectedPlanIds.includes(plan.id);
    let nextIds: number[];
    const nextTasks = { ...selectedPlanTasks };

    if (exists) {
      nextIds = selectedPlanIds.filter((id) => id !== plan.id);
      // Clean up task toggles for this plan
      for (const key of Object.keys(nextTasks)) {
        if (key.startsWith(`${plan.id}:`)) {
          delete nextTasks[key];
        }
      }
      // If another selected plan had duplicate tasks unchecked, re-evaluate priority?
      // Leave user's remaining selections intact, or auto-enable newly-first duplicates
      const remainingPlans = nextIds
        .map((id) => allPlans.find((p) => p.id === id))
        .filter((p): p is PlanningRecord => Boolean(p));
      const claimed = new Set<string>();
      for (const p of remainingPlans) {
        for (const t of p.metadata?.tasks || []) {
          const k = `${p.id}:${t.code}`;
          if (nextTasks[k] === undefined && !claimed.has(t.code)) {
            nextTasks[k] = true;
          }
          if (nextTasks[k]) claimed.add(t.code);
        }
      }
    } else {
      nextIds = [...selectedPlanIds, plan.id];
      // Priority rule: tasks not already selected in an earlier plan default to true;
      // duplicate tasks already in an earlier plan default to false.
      const alreadyClaimed = new Set<string>();
      for (const earlierPlan of selectedPlansInOrder) {
        for (const t of earlierPlan.metadata?.tasks || []) {
          if (nextTasks[`${earlierPlan.id}:${t.code}`]) {
            alreadyClaimed.add(t.code);
          }
        }
      }
      for (const t of plan.metadata?.tasks || []) {
        nextTasks[`${plan.id}:${t.code}`] = !alreadyClaimed.has(t.code);
      }
    }

    const nextPlans = nextIds
      .map((id) => allPlans.find((p) => p.id === id))
      .filter((p): p is PlanningRecord => Boolean(p));
    onChangeSelection(nextIds, nextTasks, nextPlans);
  };

  const togglePlanTask = (planId: number, taskCode: string) => {
    if (isClosed) return;
    const key = `${planId}:${taskCode}`;
    const nextTasks = {
      ...selectedPlanTasks,
      [key]: !selectedPlanTasks[key],
    };
    onChangeSelection(selectedPlanIds, nextTasks, selectedPlansInOrder);
  };

  return (
    <div className="rounded-2xl border border-blue-500/30 bg-blue-500/[0.04] dark:bg-blue-500/[0.07] p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <span className="text-xs font-black uppercase tracking-wider text-blue-700 dark:text-blue-300">
            Planned Range ({tasktype})
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => mutate()}
          title="Refresh plans"
          className="h-7 w-7 rounded-lg"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} />
        </Button>
      </div>

      {/* Date Range */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">
            From Date
          </Label>
          <Input
            type="date"
            disabled={isClosed}
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-9 rounded-xl text-xs bg-background"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">
            To Date
          </Label>
          <Input
            type="date"
            disabled={isClosed}
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-9 rounded-xl text-xs bg-background"
          />
        </div>
      </div>

      {/* Matching Plans List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-[10px] font-bold uppercase text-muted-foreground">
            Available Pending Plans ({matchingPlans.length})
          </Label>
          {selectedPlansInOrder.length > 0 && (
            <Badge variant="secondary" className="text-[10px] font-bold">
              {selectedPlansInOrder.length} selected
            </Badge>
          )}
        </div>

        {isLoading ? (
          <div className="py-4 text-center text-xs text-muted-foreground">
            Fetching plans in range...
          </div>
        ) : matchingPlans.length === 0 ? (
          <div className="p-3.5 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/10 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                No pending <strong>{tasktype}</strong> plans found between{" "}
                <strong>{fromDate}</strong> and <strong>{toDate}</strong>.
              </span>
            </div>
            {!isClosed && (
              <div className="flex flex-wrap gap-2">
                <Link href="/dashboard/planning/form" target="_blank">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 rounded-lg text-[11px] font-semibold gap-1 bg-background"
                  >
                    <Plus className="h-3 w-3" />
                    Create New Plan
                    <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                  </Button>
                </Link>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={onSwitchToInstant}
                  className="h-7 rounded-lg text-[11px] font-semibold"
                >
                  Switch to INSTANT
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="max-h-[240px] overflow-y-auto space-y-2 pr-1">
            {matchingPlans.map((plan) => {
              const isSelected = selectedPlanIds.includes(plan.id);
              const priorityIndex = selectedPlanIds.indexOf(plan.id);
              const meta = plan.metadata;
              const structs = meta?.selectedStructures || [];
              const tasks = meta?.tasks || [];

              return (
                <div
                  key={plan.id}
                  className={cn(
                    "rounded-xl border p-3 transition-all bg-background",
                    isSelected
                      ? "border-blue-500 ring-1 ring-blue-500/20"
                      : "border-border hover:border-blue-500/40"
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <Checkbox
                      checked={isSelected}
                      disabled={isClosed}
                      onCheckedChange={() => togglePlan(plan)}
                      className="mt-0.5"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold truncate">
                          {plan.name}
                        </span>
                        {isSelected && (
                          <Badge className="text-[9px] px-1.5 py-0 bg-blue-600 text-white shrink-0">
                            Priority #{priorityIndex + 1}
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                        <span>{meta?.inspectionDate}</span>
                        <span>•</span>
                        <span>{formatFrequencyDays(meta?.frequency)}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Package className="h-2.5 w-2.5" />
                          {structs.length} struct
                        </span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Layers className="h-2.5 w-2.5" />
                          {tasks.length} tasks
                        </span>
                      </div>

                      {/* Task Selection within selected plan (handles duplicates) */}
                      {isSelected && tasks.length > 0 && (
                        <div className="pt-2 mt-2 border-t border-border/60 space-y-1">
                          <div className="text-[10px] font-bold uppercase text-muted-foreground">
                            Tasks to include from this plan:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {tasks.map((t) => {
                              const key = `${plan.id}:${t.code}`;
                              const checked = Boolean(selectedPlanTasks[key]);
                              const firstOwnerId = firstClaimByTaskCode.get(t.code);
                              const isDuplicate =
                                firstOwnerId !== undefined && firstOwnerId !== plan.id;

                              return (
                                <button
                                  key={key}
                                  type="button"
                                  disabled={isClosed}
                                  onClick={() => togglePlanTask(plan.id, t.code)}
                                  title={
                                    isDuplicate
                                      ? "Duplicate task (prioritized in earlier plan). Click to manually toggle."
                                      : t.name
                                  }
                                  className={cn(
                                    "inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-semibold transition-all",
                                    checked
                                      ? "border-blue-500 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                                      : "border-border bg-muted/40 text-muted-foreground",
                                    isDuplicate && !checked && "opacity-60"
                                  )}
                                >
                                  <Check
                                    className={cn(
                                      "h-2.5 w-2.5",
                                      checked ? "opacity-100" : "opacity-20"
                                    )}
                                  />
                                  <span>{t.code}</span>
                                  {isDuplicate && (
                                    <span className="text-[8px] opacity-75">(dup)</span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Apply Button / Fallback when none selected */}
      {!isClosed && matchingPlans.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {selectedPlansInOrder.length === 0 ? (
            <div className="flex flex-wrap items-center gap-2 w-full justify-between">
              <span className="text-[11px] text-muted-foreground">
                Select plan(s) or switch to Instant.
              </span>
              <div className="flex items-center gap-1.5">
                <Link href="/dashboard/planning/form" target="_blank">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 rounded-lg text-[11px] gap-1"
                  >
                    <Plus className="h-3 w-3" />
                    New Plan
                  </Button>
                </Link>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={onSwitchToInstant}
                  className="h-7 rounded-lg text-[11px]"
                >
                  Use INSTANT
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => onApplyPlansToScope(selectedPlansInOrder, selectedPlanTasks)}
              className="w-full h-9 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Apply Selected Plans to Jobpack Scope
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
