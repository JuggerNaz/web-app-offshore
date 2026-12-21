"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Activity,
  AlertTriangle,
  Anchor,
  BookOpen,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit2,
  Eye,
  Layers,
  Lock,
  Package,
  Plus,
  Repeat,
  Search,
  Trash2,
  Waves,
  X,
  Zap,
} from "lucide-react";

import { useInfiniteList } from "@/hooks/use-infinite-list";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { ScrollSentinel } from "@/components/data-table/scroll-sentinel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DeleteConfirmDialog } from "@/components/dialogs/delete-confirm-dialog";
import { TaskGroupLibraryDialog } from "@/components/planning/task-group-library-dialog";
import { QuickScheduleDialog } from "@/components/planning/quick-schedule-dialog";
import {
  ComputedScheduleState,
  InspectionMode,
  PlanningRecord,
  computeNextCycleDate,
  formatFrequencyDays,
  getPlanScheduleState,
  parsePlanDate,
} from "@/utils/planning-types";
import { fetcher } from "@/utils/utils";
import { cn } from "@/lib/utils";

type FilterState = "ALL" | ComputedScheduleState;
type ModeFilter = "ALL" | InspectionMode;

const STATE_STYLES: Record<
  ComputedScheduleState,
  {
    accent: string;
    rowBg: string;
    badge: string;
    dot: string;
  }
> = {
  OVERDUE: {
    accent: "border-l-rose-500",
    rowBg: "bg-rose-500/[0.03] dark:bg-rose-500/[0.06]",
    badge:
      "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    dot: "bg-rose-500",
  },
  DUE_SOON: {
    accent: "border-l-amber-500",
    rowBg: "bg-amber-500/[0.03] dark:bg-amber-500/[0.05]",
    badge:
      "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    dot: "bg-amber-500",
  },
  SCHEDULED: {
    accent: "border-l-emerald-500",
    rowBg: "",
    badge:
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    dot: "bg-emerald-500",
  },
  ACTIVE: {
    accent: "border-l-indigo-500",
    rowBg: "bg-indigo-500/[0.03] dark:bg-indigo-500/[0.06]",
    badge:
      "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
    dot: "bg-indigo-500",
  },
  DRAFT: {
    accent: "border-l-slate-400",
    rowBg: "",
    badge: "bg-muted text-muted-foreground border-border",
    dot: "bg-slate-400",
  },
};

export default function PlanningListPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const [stateFilter, setStateFilter] = useState<FilterState>("ALL");
  const [modeFilter, setModeFilter] = useState<ModeFilter>("ALL");
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  // Dialog states
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [schedulePlan, setSchedulePlan] = useState<PlanningRecord | null>(null);
  const [deletePlan, setDeletePlan] = useState<PlanningRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const {
    items: plans,
    totalItems,
    isLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteList<PlanningRecord>({
    queryKey: ["inspection-planning", "list"],
    getPageUrl: (page) =>
      `/api/inspection-planning?recordType=PLAN&page=${page}&pageSize=50`,
  });

  const { data: taskGroupsRes, mutate: mutateTaskGroups } = useSWR(
    "/api/inspection-planning?recordType=TASK_GROUP&pageSize=200",
    fetcher
  );
  const taskGroupCount = taskGroupsRes?.data?.length ?? 0;

  const enrichedPlans = useMemo(() => {
    return plans.map((plan) => ({
      plan,
      schedule: getPlanScheduleState(plan),
    }));
  }, [plans]);

  const counts = useMemo(() => {
    const c = {
      ALL: enrichedPlans.length,
      OVERDUE: 0,
      DUE_SOON: 0,
      SCHEDULED: 0,
      ACTIVE: 0,
      DRAFT: 0,
    };
    for (const item of enrichedPlans) {
      c[item.schedule.state] += 1;
    }
    return c;
  }, [enrichedPlans]);

  const filteredPlans = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return enrichedPlans.filter(({ plan, schedule }) => {
      if (stateFilter !== "ALL" && schedule.state !== stateFilter) return false;
      const mode = plan.metadata?.inspectionMode || "ROV";
      if (modeFilter !== "ALL" && mode !== modeFilter) return false;
      if (!q) return true;

      const nameMatch = (plan.name || "").toLowerCase().includes(q);
      const structMatch = (plan.metadata?.selectedStructures || []).some((s) =>
        (s.title || "").toLowerCase().includes(q)
      );
      const taskMatch = (plan.metadata?.tasks || []).some(
        (t) =>
          (t.code || "").toLowerCase().includes(q) ||
          (t.name || "").toLowerCase().includes(q)
      );
      const jobpackMatch = (plan.metadata?.linkedJobpack?.name || "")
        .toLowerCase()
        .includes(q);
      return nameMatch || structMatch || taskMatch || jobpackMatch;
    });
  }, [enrichedPlans, stateFilter, modeFilter, debouncedSearch]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleDeletePlan = async () => {
    if (!deletePlan) return;
    setIsDeleting(true);
    try {
      await fetcher(`/api/inspection-planning?id=${deletePlan.id}`, {
        method: "DELETE",
      });
      toast.success("Inspection plan deleted");
      setDeletePlan(null);
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete inspection plan");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRemoveStructure = async (plan: PlanningRecord, title: string) => {
    try {
      await fetcher("/api/inspection-planning", {
        method: "PATCH",
        body: JSON.stringify({
          id: plan.id,
          action: "REMOVE_STRUCTURE",
          title,
        }),
      });
      toast.success(`Removed ${title} from plan`);
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove structure");
    }
  };

  const handleRemoveTask = async (plan: PlanningRecord, code: string) => {
    try {
      await fetcher("/api/inspection-planning", {
        method: "PATCH",
        body: JSON.stringify({
          id: plan.id,
          action: "REMOVE_TASK",
          code,
        }),
      });
      toast.success(`Removed task ${code} from plan`);
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove task");
    }
  };

  return (
    <div className="flex-1 w-full flex flex-col overflow-y-auto overflow-x-hidden custom-scrollbar bg-background text-foreground animate-in fade-in duration-500">
      <div className="max-w-[1600px] mx-auto w-full p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20 shrink-0">
              <CalendarClock className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                <span>Pre-Jobpack</span>
                <span className="h-1 w-1 rounded-full bg-blue-500" />
                <span className="text-blue-600 dark:text-blue-400">
                  Inspection Planning
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
                Planning Dashboard
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLibraryOpen(true)}
              className="rounded-xl h-10 px-4 font-semibold text-xs gap-2 border-border"
            >
              <BookOpen className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              Task Group Library
              <Badge
                variant="secondary"
                className="ml-0.5 text-[10px] px-1.5 py-0 rounded-md"
              >
                {taskGroupCount}
              </Badge>
            </Button>
            <Link href="/dashboard/planning/form">
              <Button className="rounded-xl h-10 px-5 font-bold text-xs bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/20 gap-2">
                <Plus className="h-4 w-4" />
                New Inspection Plan
              </Button>
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <button
            type="button"
            onClick={() => setStateFilter("ALL")}
            className={cn(
              "text-left p-4 rounded-2xl border bg-card transition-all hover:shadow-md",
              stateFilter === "ALL" ? "border-blue-500 ring-1 ring-blue-500/30" : "border-border"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Total Plans
              </span>
              <div className="h-8 w-8 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Layers className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-black">{totalItems ?? counts.ALL}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {counts.SCHEDULED} on track · {counts.DRAFT} drafts
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStateFilter("OVERDUE")}
            className={cn(
              "text-left p-4 rounded-2xl border bg-card transition-all hover:shadow-md",
              stateFilter === "OVERDUE"
                ? "border-rose-500 ring-1 ring-rose-500/30"
                : counts.OVERDUE > 0
                ? "border-rose-500/40"
                : "border-border"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                Overdue Alerts
              </span>
              <div className="h-8 w-8 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <AlertTriangle className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-black text-rose-600 dark:text-rose-400">
              {counts.OVERDUE}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Past planned date
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStateFilter("DUE_SOON")}
            className={cn(
              "text-left p-4 rounded-2xl border bg-card transition-all hover:shadow-md",
              stateFilter === "DUE_SOON"
                ? "border-amber-500 ring-1 ring-amber-500/30"
                : "border-border"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Due ≤ 30 Days
              </span>
              <div className="h-8 w-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-black">{counts.DUE_SOON}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Upcoming window
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStateFilter("ACTIVE")}
            className={cn(
              "text-left p-4 rounded-2xl border bg-card transition-all hover:shadow-md",
              stateFilter === "ACTIVE"
                ? "border-indigo-500 ring-1 ring-indigo-500/30"
                : "border-border"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Active in Jobpack
              </span>
              <div className="h-8 w-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Lock className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-black">{counts.ACTIVE}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Locked while executing
            </p>
          </button>

          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            className="text-left p-4 rounded-2xl border border-border bg-card transition-all hover:shadow-md hover:border-teal-500/40 col-span-2 md:col-span-1"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400">
                Task Groups
              </span>
              <div className="h-8 w-8 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                <BookOpen className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-black">{taskGroupCount}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Reusable task clubs
            </p>
          </button>
        </div>

        {/* Overdue Alert Banner */}
        {counts.OVERDUE > 0 && stateFilter !== "OVERDUE" && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0" />
              <div className="text-xs">
                <span className="font-bold">
                  {counts.OVERDUE} scheduled{" "}
                  {counts.OVERDUE === 1 ? "plan is" : "plans are"} overdue.
                </span>{" "}
                <span className="opacity-90">
                  Review overdue plans to reschedule or assign them to a Jobpack.
                </span>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setStateFilter("OVERDUE")}
              className="rounded-xl h-8 text-xs font-bold border-rose-500/40 bg-background/80 hover:bg-background shrink-0"
            >
              Show Overdue ({counts.OVERDUE})
            </Button>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-2xl border border-border bg-card">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "All", count: counts.ALL },
                { id: "OVERDUE", label: "Overdue", count: counts.OVERDUE },
                { id: "DUE_SOON", label: "Due Soon", count: counts.DUE_SOON },
                { id: "SCHEDULED", label: "Scheduled", count: counts.SCHEDULED },
                { id: "ACTIVE", label: "Active", count: counts.ACTIVE },
                { id: "DRAFT", label: "Drafts", count: counts.DRAFT },
              ] as { id: FilterState; label: string; count: number }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStateFilter(tab.id)}
                className={cn(
                  "px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all",
                  stateFilter === tab.id
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "text-[10px] px-1.5 py-0 rounded-full",
                    stateFilter === tab.id
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-muted p-1 rounded-xl">
              {(["ALL", "ROV", "DIVING", "BOTH"] as ModeFilter[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModeFilter(m)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all",
                    modeFilter === m
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search plan, structure, task..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 rounded-xl text-xs bg-background"
              />
            </div>
          </div>
        </div>

        {/* Detail List */}
        <div className="space-y-3">
          {isLoading ? (
            <div className="p-16 text-center rounded-3xl border border-border bg-card text-sm text-muted-foreground">
              Loading inspection plans...
            </div>
          ) : filteredPlans.length === 0 ? (
            <div className="p-16 text-center rounded-3xl border border-dashed border-border bg-card space-y-3">
              <Calendar className="h-10 w-10 mx-auto text-muted-foreground/40" />
              <div className="space-y-1">
                <p className="text-sm font-bold">No inspection plans match your filter</p>
                <p className="text-xs text-muted-foreground">
                  Create a new plan or adjust your status/mode filters above.
                </p>
              </div>
              <Link href="/dashboard/planning/form" className="inline-block pt-2">
                <Button size="sm" className="rounded-xl gap-1.5 bg-blue-600 hover:bg-blue-700 text-white">
                  <Plus className="h-4 w-4" />
                  Create Inspection Plan
                </Button>
              </Link>
            </div>
          ) : (
            filteredPlans.map(({ plan, schedule }) => {
              const meta = plan.metadata || ({} as any);
              const style = STATE_STYLES[schedule.state];
              const isExpanded = Boolean(expandedIds[plan.id]);
              const structures = meta.selectedStructures || [];
              const tasks = meta.tasks || [];
              const mode: InspectionMode = meta.inspectionMode || "ROV";
              const targetDate = parsePlanDate(meta.inspectionDate);
              const nextCycleDate =
                targetDate && meta.frequency
                  ? computeNextCycleDate(targetDate, meta.frequency)
                  : null;

              return (
                <div
                  key={plan.id}
                  className={cn(
                    "rounded-2xl border border-border border-l-4 bg-card transition-all shadow-sm hover:shadow-md overflow-hidden",
                    style.accent,
                    style.rowBg
                  )}
                >
                  {/* Main Row */}
                  <div className="p-4 md:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                    {/* Left: Identity & Status */}
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className={cn(
                            "rounded-lg px-2.5 py-0.5 text-[11px] font-bold gap-1.5",
                            style.badge
                          )}
                        >
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              style.dot,
                              schedule.state === "OVERDUE" && "animate-pulse"
                            )}
                          />
                          {schedule.label}
                        </Badge>

                        <Badge
                          variant="secondary"
                          className={cn(
                            "rounded-lg text-[10px] font-bold gap-1",
                            mode === "ROV"
                              ? "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                              : mode === "DIVING"
                              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                              : "bg-teal-500/10 text-teal-600 dark:text-teal-400"
                          )}
                        >
                          {mode === "ROV" && <Zap className="h-3 w-3" />}
                          {mode === "DIVING" && <Anchor className="h-3 w-3" />}
                          {mode === "BOTH" && <Layers className="h-3 w-3" />}
                          {mode}
                        </Badge>

                        <Badge
                          variant="outline"
                          className={cn(
                            "rounded-lg text-[10px] font-bold",
                            meta.tasktype === "COMPONENT"
                              ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                              : "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/30"
                          )}
                        >
                          {meta.tasktype === "COMPONENT" ? "COMPONENT" : "STRUCTURE"}
                        </Badge>

                        {meta.scope?.topside && (
                          <Badge variant="outline" className="rounded-lg text-[10px] font-semibold">
                            Topside
                          </Badge>
                        )}
                        {meta.scope?.subsea && (
                          <Badge variant="outline" className="rounded-lg text-[10px] font-semibold gap-1">
                            <Waves className="h-2.5 w-2.5" />
                            Subsea
                          </Badge>
                        )}

                        {schedule.isLocked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                            <Lock className="h-3 w-3" />
                            Locked (In Jobpack)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <Link
                          href={`/dashboard/planning/form?id=${plan.id}`}
                          className="text-base md:text-lg font-bold tracking-tight hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate"
                        >
                          {plan.name || "Untitled Plan"}
                        </Link>
                      </div>

                      {/* Quick Chips: Structures & Tasks */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                        <span className="inline-flex items-center gap-1 text-muted-foreground font-medium">
                          <Package className="h-3.5 w-3.5" />
                          {structures.length}{" "}
                          {structures.length === 1 ? "Structure" : "Structures"}
                        </span>
                        <span className="text-muted-foreground/40">•</span>
                        <span className="inline-flex items-center gap-1 text-muted-foreground font-medium">
                          <Activity className="h-3.5 w-3.5" />
                          {tasks.length} {tasks.length === 1 ? "Task" : "Tasks"}
                        </span>
                        {(meta.taskGroupNames?.length ?? 0) > 0 && (
                          <>
                            <span className="text-muted-foreground/40">•</span>
                            <span className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400 font-medium">
                              <BookOpen className="h-3.5 w-3.5" />
                              {(meta.taskGroupNames ?? []).join(", ")}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Middle: Date & Frequency */}
                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-4 xl:gap-6 shrink-0">
                      <div className="space-y-0.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Next Planned Date
                        </div>
                        <div className="text-sm font-bold flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-blue-500" />
                          {targetDate ? format(targetDate, "dd MMM yyyy") : "Not set"}
                        </div>
                        <div
                          className={cn(
                            "text-[11px] font-semibold",
                            schedule.state === "OVERDUE"
                              ? "text-rose-600 dark:text-rose-400"
                              : schedule.state === "DUE_SOON"
                              ? "text-amber-600 dark:text-amber-400"
                              : schedule.state === "ACTIVE"
                              ? "text-indigo-600 dark:text-indigo-400"
                              : "text-muted-foreground"
                          )}
                        >
                          {schedule.relativeText}
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Repeat Cycle
                        </div>
                        <div className="text-sm font-bold flex items-center gap-1.5">
                          <Repeat className="h-3.5 w-3.5 text-emerald-500" />
                          {formatFrequencyDays(meta.frequency)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {nextCycleDate
                            ? `Next: ${format(parsePlanDate(nextCycleDate)!, "dd MMM yyyy")}`
                            : "Auto-reschedules on close"}
                        </div>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 xl:pt-0 border-t xl:border-t-0 border-border/60">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleExpand(plan.id)}
                        className="rounded-xl h-8 px-2.5 text-xs font-semibold gap-1"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" />
                            Hide
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" />
                            Details
                          </>
                        )}
                      </Button>

                      {!schedule.isLocked && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSchedulePlan(plan)}
                          className="rounded-xl h-8 px-3 text-xs font-semibold gap-1.5"
                        >
                          <CalendarClock className="h-3.5 w-3.5 text-blue-500" />
                          Reschedule
                        </Button>
                      )}

                      <Link href={`/dashboard/planning/form?id=${plan.id}`}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="rounded-xl h-8 px-3 text-xs font-semibold gap-1.5"
                        >
                          {schedule.isLocked ? (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              View
                            </>
                          ) : (
                            <>
                              <Edit2 className="h-3.5 w-3.5" />
                              Edit
                            </>
                          )}
                        </Button>
                      </Link>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={schedule.isLocked}
                        onClick={() => setDeletePlan(plan)}
                        title={
                          schedule.isLocked
                            ? "Cannot delete: active in Jobpack"
                            : "Delete Plan"
                        }
                        className={cn(
                          "h-8 w-8 rounded-xl",
                          schedule.isLocked
                            ? "opacity-40 cursor-not-allowed"
                            : "text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                        )}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Expanded Detail Drawer */}
                  {isExpanded && (
                    <div className="px-4 md:px-5 pb-5 pt-3 border-t border-border/60 bg-muted/20 grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Structures List */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Structures Involved ({structures.length})
                          </span>
                        </div>
                        {structures.length === 0 ? (
                          <p className="text-xs text-muted-foreground italic">
                            No structures assigned.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {structures.map((s: any, idx: number) => (
                              <div
                                key={`${s.title}-${idx}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-background border border-border text-xs font-medium"
                              >
                                <span
                                  className={cn(
                                    "text-[9px] font-bold px-1.5 py-0.5 rounded",
                                    s.structureType === "PLATFORM"
                                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                      : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                                  )}
                                >
                                  {s.structureType}
                                </span>
                                <span>{s.title}</span>
                                {!schedule.isLocked && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveStructure(plan, s.title)}
                                    title="Remove structure from plan"
                                    className="ml-0.5 rounded p-0.5 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Tasks List */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Inspection Tasks ({tasks.length})
                          </span>
                        </div>
                        {tasks.length === 0 ? (
                          <p className="text-xs text-muted-foreground italic">
                            No individual tasks added yet.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {tasks.map((t: any) => (
                              <div
                                key={t.code}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-background border border-border text-xs"
                              >
                                <span className="font-mono font-bold text-[11px]">
                                  {t.code}
                                </span>
                                <span className="text-muted-foreground truncate max-w-[160px]">
                                  {t.sname || t.name}
                                </span>
                                {!schedule.isLocked && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveTask(plan, t.code)}
                                    title="Remove task from plan"
                                    className="ml-0.5 rounded p-0.5 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Cycle History if any */}
                      {Array.isArray(meta.history) && meta.history.length > 0 && (
                        <div className="md:col-span-2 pt-2 border-t border-border/50 space-y-1.5">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Recent Auto-Reschedule History
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {meta.history.slice(0, 3).map((h: any, idx: number) => (
                              <div
                                key={idx}
                                className="text-[11px] px-2.5 py-1 rounded-lg bg-background border border-border flex items-center gap-1.5"
                              >
                                <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                                <span className="font-semibold">
                                  {h.jobpackName || "Jobpack Closed"}
                                </span>
                                <span className="text-muted-foreground">
                                  → Rescheduled to {h.nextDate}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <ScrollSentinel
          hasNextPage={hasNextPage}
          isFetchingNextPage={isFetchingNextPage}
          onLoadMore={fetchNextPage}
          loadedCount={plans.length}
          totalItems={totalItems}
          hideWhenDone={false}
        />
      </div>

      {/* Task Group Library Modal */}
      <TaskGroupLibraryDialog
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        onLibraryChanged={() => mutateTaskGroups()}
      />

      {/* Quick Schedule Edit Modal */}
      <QuickScheduleDialog
        plan={schedulePlan}
        open={Boolean(schedulePlan)}
        onOpenChange={(open) => !open && setSchedulePlan(null)}
        onUpdated={() => refetch()}
      />

      {/* Delete Plan Confirmation */}
      <DeleteConfirmDialog
        open={Boolean(deletePlan)}
        onOpenChange={(open) => !open && setDeletePlan(null)}
        onConfirm={handleDeletePlan}
        loading={isDeleting}
        title="Delete Inspection Plan"
        description={`Are you sure you want to delete "${deletePlan?.name}"? This will remove the plan and its schedule permanently.`}
      />
    </div>
  );
}
