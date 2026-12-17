"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import moment from "moment";
import {
  Package,
  Activity,
  Plus,
  ChevronDown,
  ChevronRight,
  Search,
  Calendar,
  Building2,
  CheckCircle,
  FileSpreadsheet,
  AlertCircle,
  RefreshCw,
  Layers,
  Sparkles,
  Zap,
  X,
  SlidersHorizontal,
  ChevronsUpDown,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { JobpackActions } from "@/components/data-table/columns";
import { useInfiniteList } from "@/hooks/use-infinite-list";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { ScrollSentinel } from "@/components/data-table/scroll-sentinel";
import { cn } from "@/lib/utils";

const getJobpackDate = (jp: any): string | null => {
  const meta = jp?.metadata || {};
  return meta.istart || meta.date_start || meta.start_date || meta.startDate || null;
};

const JOBPACK_DATE_FORMATS = ["DD-MMM-YY", "DD-MMM-YYYY", moment.ISO_8601];
const parseJobpackDate = (value: string) => {
  const parsed = moment(value, JOBPACK_DATE_FORMATS);
  return parsed.isValid() ? parsed : moment(new Date(value));
};

const getJobpackYear = (jp: any): string => {
  const meta = jp?.metadata || {};
  const dateVal = meta.istart || meta.date_start || meta.start_date || meta.startDate;
  if (dateVal) {
    const parsed = parseJobpackDate(dateVal);
    if (parsed.isValid()) return parsed.year().toString();
  }
  if (meta.year) return String(meta.year);
  const match = String(jp?.name || "").match(/[\/\-_](\d{4})(?:[\/\-_]|$)/);
  if (match) {
    const y = parseInt(match[1], 10);
    if (y >= 1970 && y <= 2100) return match[1];
  }
  if (jp?.created_at) {
    const parsed = new Date(jp.created_at).getFullYear();
    if (!isNaN(parsed)) return parsed.toString();
  }
  return "Unknown";
};

type StatusFilter = "ALL" | "OPEN" | "CLOSED";
type PlanTypeFilter = "ALL" | "PLANNED" | "INSTANT";
type TaskTypeFilter = "ALL" | "STRUCTURE" | "COMPONENT";

export default function JobpackPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 300);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [planTypeFilter, setPlanTypeFilter] = useState<PlanTypeFilter>("ALL");
  const [taskTypeFilter, setTaskTypeFilter] = useState<TaskTypeFilter>("ALL");
  const [yearFilter, setYearFilter] = useState<string>("ALL");
  const [expandedYears, setExpandedYears] = useState<Record<string, boolean>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);

  const {
    items: jobpacks,
    totalItems,
    isLoading,
    error,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteList<any>({
    queryKey: ["jobpack", "list", debouncedSearch],
    getPageUrl: (page) =>
      `/api/jobpack?page=${page}&pageSize=50${
        debouncedSearch ? `&q=${encodeURIComponent(debouncedSearch)}` : ""
      }`,
  });

  const [statusCounts, setStatusCounts] = useState<{
    open: number | null;
    closed: number | null;
  }>({
    open: null,
    closed: null,
  });

  const loadCounts = useCallback(async () => {
    const qParam = debouncedSearch ? `&q=${encodeURIComponent(debouncedSearch)}` : "";
    try {
      const [openRes, closedRes] = await Promise.all([
        fetch(`/api/jobpack?status=OPEN&pageSize=1${qParam}`),
        fetch(`/api/jobpack?status=CLOSED&pageSize=1${qParam}`),
      ]);
      const [openJson, closedJson] = await Promise.all([
        openRes.json(),
        closedRes.json(),
      ]);
      setStatusCounts({
        open: openJson?.pagination?.totalItems ?? null,
        closed: closedJson?.pagination?.totalItems ?? null,
      });
    } catch {
      setStatusCounts({ open: null, closed: null });
    }
  }, [debouncedSearch]);

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([refetch(), loadCounts()]);
    } finally {
      setIsRefreshing(false);
    }
  };

  // Auto-expand all years by default as pages load
  useEffect(() => {
    if (jobpacks.length === 0) return;
    const years = new Set<string>();
    jobpacks.forEach((jp: any) => {
      years.add(getJobpackYear(jp));
    });
    setExpandedYears((prev) => {
      const next = { ...prev };
      years.forEach((y) => {
        if (!(y in next)) next[y] = true;
      });
      return next;
    });
  }, [jobpacks]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    jobpacks.forEach((jp: any) => set.add(getJobpackYear(jp)));
    return Array.from(set).sort((a, b) => {
      if (a === "Unknown") return 1;
      if (b === "Unknown") return -1;
      return b.localeCompare(a);
    });
  }, [jobpacks]);

  const filteredJobpacks = useMemo(() => {
    return jobpacks.filter((jp: any) => {
      const meta = jp.metadata || {};
      const st = String(jp.status || "").toUpperCase();
      const pt = String(
        meta.plantype || meta.plan_type || meta.planType || ""
      ).toUpperCase();
      const tt = String(
        meta.tasktype || meta.task_type || meta.taskType || ""
      ).toUpperCase();
      const yr = getJobpackYear(jp);

      if (statusFilter !== "ALL" && st !== statusFilter) return false;
      if (planTypeFilter !== "ALL" && pt !== planTypeFilter) return false;
      if (taskTypeFilter !== "ALL" && tt !== taskTypeFilter) return false;
      if (yearFilter !== "ALL" && yr !== yearFilter) return false;
      return true;
    });
  }, [jobpacks, statusFilter, planTypeFilter, taskTypeFilter, yearFilter]);

  const groupedByYear = useMemo(() => {
    const grouped: Record<string, any[]> = {};
    filteredJobpacks.forEach((jp: any) => {
      const year = getJobpackYear(jp);
      if (!grouped[year]) grouped[year] = [];
      grouped[year].push(jp);
    });

    Object.keys(grouped).forEach((year) => {
      grouped[year].sort((a, b) => {
        const nameA = (a.name || "").toLowerCase();
        const nameB = (b.name || "").toLowerCase();
        if (nameA < nameB) return -1;
        if (nameA > nameB) return 1;
        const dateA = getJobpackDate(a) || "";
        const dateB = getJobpackDate(b) || "";
        return dateA.localeCompare(dateB);
      });
    });

    return grouped;
  }, [filteredJobpacks]);

  const sortedYears = useMemo(() => {
    return Object.keys(groupedByYear).sort((a, b) => {
      if (a === "Unknown") return 1;
      if (b === "Unknown") return -1;
      return b.localeCompare(a);
    });
  }, [groupedByYear]);

  const hasActiveFilters =
    Boolean(searchQuery) ||
    statusFilter !== "ALL" ||
    planTypeFilter !== "ALL" ||
    taskTypeFilter !== "ALL" ||
    yearFilter !== "ALL";

  const clearAllFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setPlanTypeFilter("ALL");
    setTaskTypeFilter("ALL");
    setYearFilter("ALL");
  };

  const toggleYear = (year: string) => {
    setExpandedYears((prev) => ({
      ...prev,
      [year]: !prev[year],
    }));
  };

  const allExpanded =
    sortedYears.length > 0 && sortedYears.every((y) => Boolean(expandedYears[y]));

  const toggleExpandAll = () => {
    const nextState = !allExpanded;
    const next: Record<string, boolean> = {};
    sortedYears.forEach((y) => {
      next[y] = nextState;
    });
    setExpandedYears((prev) => ({ ...prev, ...next }));
  };

  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-background text-foreground">
        <div className="bg-rose-500/10 p-4 rounded-2xl mb-4 text-rose-500">
          <Activity className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-black tracking-tight mb-2">Sync Error</h2>
        <p className="text-muted-foreground text-sm max-w-xs mx-auto mb-6">
          Failed to retrieve jobpack inventory. Please check your connection.
        </p>
        <Button onClick={handleRefresh} variant="outline" className="rounded-xl px-8 font-bold">
          Retry
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-20 space-y-4 bg-background text-foreground">
        <div className="w-14 h-14 border-4 border-muted border-t-blue-600 rounded-full animate-spin" />
        <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">
          Loading Work Packages...
        </p>
      </div>
    );
  }

  const totalCount = totalItems ?? jobpacks.length;
  const openCount =
    statusCounts.open ?? jobpacks.filter((jp: any) => jp.status === "OPEN").length;
  const closedCount =
    statusCounts.closed ?? jobpacks.filter((jp: any) => jp.status === "CLOSED").length;
  const plannedCount = jobpacks.filter((jp: any) => {
    const m = jp.metadata || {};
    return String(m.plantype || m.plan_type || m.planType || "").toUpperCase() === "PLANNED";
  }).length;

  return (
    <div className="flex-1 w-full flex flex-col overflow-y-auto overflow-x-hidden custom-scrollbar bg-background text-foreground animate-in fade-in duration-500">
      <div className="max-w-[1600px] mx-auto w-full p-4 sm:p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-4">
            <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20 shrink-0">
              <Package className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                <span>Operational</span>
                <span className="h-1 w-1 rounded-full bg-blue-500" />
                <span className="text-blue-600 dark:text-blue-400">
                  Fleet Execution
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight">
                Jobpacks &amp; Work Units
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="rounded-xl h-10 px-4 font-semibold text-xs gap-2 border-border"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
              />
              Refresh
            </Button>
            <Link href="/dashboard/jobpack/new">
              <Button className="rounded-xl h-10 px-5 font-bold text-xs bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/20 gap-2">
                <Plus className="h-4 w-4" />
                Register New Job Pack
              </Button>
            </Link>
          </div>
        </div>

        {/* KPI Dashboard Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => {
              setStatusFilter("ALL");
              setPlanTypeFilter("ALL");
            }}
            className={cn(
              "text-left p-4 rounded-2xl border bg-card transition-all hover:shadow-md",
              statusFilter === "ALL" && planTypeFilter === "ALL"
                ? "border-blue-500 ring-1 ring-blue-500/30"
                : "border-border"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Total Jobpacks
              </span>
              <div className="h-8 w-8 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Layers className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-black">{totalCount}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              All work packages
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === "OPEN" ? "ALL" : "OPEN")
            }
            className={cn(
              "text-left p-4 rounded-2xl border bg-card transition-all hover:shadow-md",
              statusFilter === "OPEN"
                ? "border-emerald-500 ring-1 ring-emerald-500/30"
                : "border-border"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Open / Active
              </span>
              <div className="h-8 w-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Activity className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {openCount}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              In execution
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === "CLOSED" ? "ALL" : "CLOSED")
            }
            className={cn(
              "text-left p-4 rounded-2xl border bg-card transition-all hover:shadow-md",
              statusFilter === "CLOSED"
                ? "border-slate-500 ring-1 ring-slate-500/30"
                : "border-border"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Closed
              </span>
              <div className="h-8 w-8 rounded-xl bg-muted text-muted-foreground flex items-center justify-center">
                <CheckCircle className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-black">{closedCount}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Completed &amp; archived
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              setPlanTypeFilter(planTypeFilter === "PLANNED" ? "ALL" : "PLANNED")
            }
            className={cn(
              "text-left p-4 rounded-2xl border bg-card transition-all hover:shadow-md",
              planTypeFilter === "PLANNED"
                ? "border-indigo-500 ring-1 ring-indigo-500/30"
                : "border-border"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Planned Mode
              </span>
              <div className="h-8 w-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Sparkles className="h-4 w-4" />
              </div>
            </div>
            <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
              {plannedCount}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              From scheduled plans
            </p>
          </button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 space-y-3 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1 lg:max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search jobpack, type, structure, year..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 pr-9 h-10 rounded-xl text-xs bg-background"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Year Filter + Expand/Collapse + Reset */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500"
                aria-label="Filter by year"
              >
                <option value="ALL">All Years ({availableYears.length})</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y === "Unknown" ? "Unknown Year" : `${y} Operations`}
                  </option>
                ))}
              </select>

              {sortedYears.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={toggleExpandAll}
                  className="h-9 rounded-xl text-xs font-semibold gap-1.5"
                >
                  <ChevronsUpDown className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {allExpanded ? "Collapse All" : "Expand All"}
                  </span>
                </Button>
              )}

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearAllFilters}
                  className="h-9 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 gap-1"
                >
                  <X className="h-3.5 w-3.5" />
                  Reset
                </Button>
              )}
            </div>
          </div>

          {/* Filter Pills Row */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
              <SlidersHorizontal className="h-3 w-3" />
              Filters:
            </span>

            {/* Status Filter */}
            <div className="flex items-center gap-1 bg-muted p-1 rounded-xl">
              {(["ALL", "OPEN", "CLOSED"] as StatusFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all",
                    statusFilter === st
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {st === "ALL" ? "All Status" : st}
                </button>
              ))}
            </div>

            {/* Plan Type Filter */}
            <div className="flex items-center gap-1 bg-muted p-1 rounded-xl">
              {(["ALL", "PLANNED", "INSTANT"] as PlanTypeFilter[]).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => setPlanTypeFilter(pt)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all",
                    planTypeFilter === pt
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {pt === "ALL" ? "All Plans" : pt}
                </button>
              ))}
            </div>

            {/* Task Type Filter */}
            <div className="flex items-center gap-1 bg-muted p-1 rounded-xl">
              {(["ALL", "STRUCTURE", "COMPONENT"] as TaskTypeFilter[]).map((tt) => (
                <button
                  key={tt}
                  type="button"
                  onClick={() => setTaskTypeFilter(tt)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all",
                    taskTypeFilter === tt
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tt === "ALL" ? "All Tasks" : tt}
                </button>
              ))}
            </div>

            <span className="ml-auto text-[11px] text-muted-foreground font-medium">
              Showing <strong className="text-foreground">{filteredJobpacks.length}</strong>{" "}
              of {jobpacks.length} loaded
            </span>
          </div>
        </div>

        {/* Collapsible Year Groups */}
        <div className="space-y-5">
          {sortedYears.length > 0 ? (
            sortedYears.map((year) => {
              const yearJobpacks = groupedByYear[year];
              const isExpanded = !!expandedYears[year];

              const uniqueStructures = new Set<string>();
              yearJobpacks.forEach((jp: any) => {
                const structures =
                  jp.metadata?.structures || jp.metadata?.structure_list || [];
                structures.forEach((s: any) => {
                  if (s.id) uniqueStructures.add(`${s.type || "str"}-${s.id}`);
                });
              });
              const structuresCount = uniqueStructures.size;
              const yearOpen = yearJobpacks.filter((jp: any) => jp.status === "OPEN").length;
              const yearClosed = yearJobpacks.filter((jp: any) => jp.status === "CLOSED").length;

              return (
                <div
                  key={year}
                  className="bg-card border border-border rounded-3xl overflow-hidden shadow-sm transition-all"
                >
                  {/* Year Header */}
                  <div
                    onClick={() => toggleYear(year)}
                    className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer hover:bg-muted/40 select-none transition-colors border-b border-border/60"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-lg bg-muted text-muted-foreground flex items-center justify-center">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-xl sm:text-2xl font-black tracking-tight">
                          {year === "Unknown" ? "Unknown Year" : year}
                        </span>
                        <span className="text-[11px] uppercase font-extrabold tracking-widest text-muted-foreground">
                          Operations
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5 px-3 py-1 bg-blue-500/10 border border-blue-500/20 text-blue-700 dark:text-blue-300 text-xs font-bold rounded-full">
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>{yearJobpacks.length} Jobpacks</span>
                      </div>
                      <div className="flex items-center gap-1.5 px-3 py-1 bg-indigo-500/10 border border-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold rounded-full">
                        <Building2 className="h-3.5 w-3.5" />
                        <span>
                          {structuresCount}{" "}
                          {structuresCount === 1 ? "Structure" : "Structures"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 px-3 py-1 bg-muted border border-border text-xs font-bold rounded-full">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          <span>{yearOpen} Open</span>
                        </span>
                        <span className="text-muted-foreground/40">|</span>
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <span className="h-2 w-2 rounded-full bg-slate-400" />
                          <span>{yearClosed} Closed</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Content */}
                  {isExpanded && (
                    <div>
                      {/* Desktop Table View */}
                      <div className="hidden md:block overflow-x-auto">
                        <Table>
                          <TableHeader className="bg-muted/40">
                            <TableRow className="hover:bg-transparent">
                              <TableHead className="w-20">ID</TableHead>
                              <TableHead className="min-w-[200px]">Name</TableHead>
                              <TableHead className="w-28">Plan Type</TableHead>
                              <TableHead className="w-32">Task Type</TableHead>
                              <TableHead className="w-28">Status</TableHead>
                              <TableHead>Structures Involved</TableHead>
                              <TableHead className="w-36">Start Date</TableHead>
                              <TableHead className="w-20 text-center">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {yearJobpacks.map((jp: any) => {
                              const metadata = jp.metadata || {};
                              const structures =
                                metadata.structures || metadata.structure_list || [];
                              const stStatus = metadata.structure_status || {};
                              const plantype = String(
                                metadata.plantype || metadata.plan_type || metadata.planType || ""
                              ).toUpperCase();
                              const tasktype = String(
                                metadata.tasktype || metadata.task_type || metadata.taskType || ""
                              ).toUpperCase();
                              const start = getJobpackDate(jp);
                              const isOpen = jp.status === "OPEN";
                              const isClosed = jp.status === "CLOSED";

                              return (
                                <TableRow
                                  key={jp.id}
                                  className={cn(
                                    "group transition-colors border-l-4",
                                    isOpen
                                      ? "border-l-emerald-500 hover:bg-emerald-500/[0.03]"
                                      : isClosed
                                      ? "border-l-slate-400 hover:bg-muted/40 opacity-85"
                                      : "border-l-transparent hover:bg-muted/40"
                                  )}
                                >
                                  <TableCell className="font-mono text-xs text-muted-foreground">
                                    #{jp.id}
                                  </TableCell>
                                  <TableCell className="font-bold">
                                    <Link
                                      href={`/dashboard/jobpack/${jp.id}`}
                                      className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                    >
                                      {jp.name || (
                                        <span className="text-muted-foreground italic">
                                          No Name
                                        </span>
                                      )}
                                    </Link>
                                  </TableCell>
                                  <TableCell>
                                    {plantype ? (
                                      <Badge
                                        variant="secondary"
                                        className={cn(
                                          "text-[10px] font-bold uppercase gap-1",
                                          plantype === "PLANNED"
                                            ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30"
                                            : "bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20"
                                        )}
                                      >
                                        {plantype === "PLANNED" ? (
                                          <Sparkles className="h-2.5 w-2.5" />
                                        ) : (
                                          <Zap className="h-2.5 w-2.5" />
                                        )}
                                        {plantype}
                                      </Badge>
                                    ) : (
                                      <span className="text-muted-foreground text-xs">-</span>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {tasktype ? (
                                      <Badge
                                        variant="outline"
                                        className={cn(
                                          "text-[10px] font-bold uppercase",
                                          tasktype === "COMPONENT"
                                            ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                            : "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/30"
                                        )}
                                      >
                                        {tasktype}
                                      </Badge>
                                    ) : (
                                      <span className="text-muted-foreground text-xs">-</span>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[10px] font-bold uppercase gap-1.5",
                                        isOpen
                                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                          : isClosed
                                          ? "bg-muted text-muted-foreground border-border line-through"
                                          : "bg-muted text-foreground border-border"
                                      )}
                                    >
                                      <span
                                        className={cn(
                                          "h-1.5 w-1.5 rounded-full",
                                          isOpen ? "bg-emerald-500" : "bg-slate-400"
                                        )}
                                      />
                                      {jp.status}
                                    </Badge>
                                  </TableCell>
                                  <TableCell>
                                    {structures.length === 0 ? (
                                      <span className="text-muted-foreground text-xs italic">
                                        No structures assigned
                                      </span>
                                    ) : (
                                      <div className="flex flex-wrap gap-1.5">
                                        {structures.map((s: any, i: number) => {
                                          const key = `${s.type}-${s.id}`;
                                          const isStructClosed =
                                            stStatus[key]?.status === "CLOSED";
                                          return (
                                            <Badge
                                              key={i}
                                              variant="outline"
                                              className={cn(
                                                "text-[10px] font-semibold px-2 py-0.5 rounded-md flex items-center gap-1",
                                                isStructClosed
                                                  ? "bg-muted text-muted-foreground border-border"
                                                  : "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20"
                                              )}
                                            >
                                              {s.title ||
                                                s.name ||
                                                s.code ||
                                                s.str_title ||
                                                (s.id ? `#${s.id}` : "Structure")}
                                              {isStructClosed && (
                                                <CheckCircle className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                              )}
                                            </Badge>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-xs text-muted-foreground font-medium">
                                    {start ? (
                                      <div className="flex items-center gap-1.5">
                                        <Calendar className="h-3.5 w-3.5 opacity-70" />
                                        <span>
                                          {parseJobpackDate(start).format("DD MMM YYYY")}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-xs opacity-60">N/A</span>
                                    )}
                                  </TableCell>
                                  <TableCell onClick={(e) => e.stopPropagation()}>
                                    <div className="flex justify-center">
                                      <JobpackActions row={{ original: jp }} />
                                    </div>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>

                      {/* Mobile & Tablet Card View */}
                      <div className="md:hidden divide-y divide-border">
                        {yearJobpacks.map((jp: any) => {
                          const metadata = jp.metadata || {};
                          const structures =
                            metadata.structures || metadata.structure_list || [];
                          const stStatus = metadata.structure_status || {};
                          const plantype = String(
                            metadata.plantype || metadata.plan_type || metadata.planType || ""
                          ).toUpperCase();
                          const tasktype = String(
                            metadata.tasktype || metadata.task_type || metadata.taskType || ""
                          ).toUpperCase();
                          const start = getJobpackDate(jp);
                          const isOpen = jp.status === "OPEN";
                          const isClosed = jp.status === "CLOSED";

                          return (
                            <div
                              key={jp.id}
                              className={cn(
                                "p-4 space-y-3 border-l-4",
                                isOpen
                                  ? "border-l-emerald-500"
                                  : "border-l-slate-400"
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                      #{jp.id}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[10px] font-bold uppercase",
                                        isOpen
                                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                          : isClosed
                                          ? "bg-muted text-muted-foreground border-border line-through"
                                          : "bg-muted text-foreground border-border"
                                      )}
                                    >
                                      {jp.status}
                                    </Badge>
                                  </div>
                                  <Link
                                    href={`/dashboard/jobpack/${jp.id}`}
                                    className="block font-bold text-sm truncate hover:text-blue-600 dark:hover:text-blue-400"
                                  >
                                    {jp.name || "No Name"}
                                  </Link>
                                </div>
                                <JobpackActions row={{ original: jp }} />
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {plantype && (
                                  <Badge
                                    variant="secondary"
                                    className={cn(
                                      "text-[10px] font-bold uppercase",
                                      plantype === "PLANNED"
                                        ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                                        : "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                                    )}
                                  >
                                    {plantype}
                                  </Badge>
                                )}
                                {tasktype && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] font-bold uppercase"
                                  >
                                    {tasktype}
                                  </Badge>
                                )}
                                {start && (
                                  <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1 ml-auto">
                                    <Calendar className="h-3 w-3" />
                                    {parseJobpackDate(start).format("DD MMM YYYY")}
                                  </span>
                                )}
                              </div>

                              {structures.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {structures.map((s: any, i: number) => {
                                    const key = `${s.type}-${s.id}`;
                                    const isStructClosed =
                                      stStatus[key]?.status === "CLOSED";
                                    return (
                                      <Badge
                                        key={i}
                                        variant="outline"
                                        className="text-[10px] font-semibold px-2 py-0.5 rounded-md flex items-center gap-1"
                                      >
                                        {s.title || s.name || s.code || `#${s.id}`}
                                        {isStructClosed && (
                                          <CheckCircle className="h-3 w-3 text-emerald-500" />
                                        )}
                                      </Badge>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="flex flex-col items-center justify-center p-12 sm:p-16 text-center border-2 border-dashed border-border rounded-3xl bg-card">
              <AlertCircle className="h-10 w-10 text-muted-foreground/40 mb-3" />
              <h3 className="text-base font-bold">No Jobpacks Found</h3>
              <p className="text-xs text-muted-foreground max-w-sm mt-1">
                No jobpacks match your current search or filter criteria.
              </p>
              {hasActiveFilters && (
                <Button
                  onClick={clearAllFilters}
                  variant="outline"
                  className="mt-4 rounded-xl text-xs font-bold"
                >
                  Clear All Filters
                </Button>
              )}
            </div>
          )}

          <ScrollSentinel
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            onLoadMore={fetchNextPage}
            loadedCount={jobpacks.length}
            totalItems={totalItems}
            hideWhenDone={false}
          />
        </div>
      </div>
    </div>
  );
}
