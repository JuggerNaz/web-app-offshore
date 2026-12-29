"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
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
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Loader2,
  Filter,
  Clock,
  AlertTriangle,
  Wand2,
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

const getJobpackStructures = (jp: any): any[] => {
  const meta = jp?.metadata || {};
  const list = meta.structures || meta.structure_list || [];
  return Array.isArray(list) ? list : [];
};

const getStructureLabel = (s: any): string =>
  String(s?.title || s?.name || s?.code || s?.str_title || (s?.id ? `#${s.id}` : "Structure"));

const getPlanType = (jp: any): string => {
  const m = jp?.metadata || {};
  return String(m.plantype || m.plan_type || m.planType || "").toUpperCase();
};

const getTaskType = (jp: any): string => {
  const m = jp?.metadata || {};
  return String(m.tasktype || m.task_type || m.taskType || "").toUpperCase();
};

type StatusFilter = "ALL" | "OPEN" | "CLOSED";
type PlanTypeFilter = "ALL" | "PLANNED" | "INSTANT";
type TaskTypeFilter = "ALL" | "STRUCTURE" | "COMPONENT";
type StructurePresenceFilter = "ALL" | "WITH" | "WITHOUT";
type NameMatchMode = "CONTAINS" | "EXACT";
type KeywordMatchMode = "ALL" | "ANY";
type SmartPreset =
  | "NONE"
  | "ACTIVE"
  | "THIS_YEAR"
  | "PLANNED"
  | "INSTANT"
  | "NO_STRUCTURES"
  | "RECENT_30D"
  | "CLOSED";
type SortField =
  | "id"
  | "name"
  | "plantype"
  | "tasktype"
  | "status"
  | "structures"
  | "start_date";
type SortDirection = "asc" | "desc";

const DEFAULT_SORT_DIR: Record<SortField, SortDirection> = {
  id: "desc",
  name: "asc",
  plantype: "asc",
  tasktype: "asc",
  status: "asc",
  structures: "desc",
  start_date: "desc",
};

const SORT_LABELS: Record<SortField, string> = {
  id: "ID",
  name: "Name",
  plantype: "Plan Type",
  tasktype: "Task Type",
  status: "Status",
  structures: "Structures",
  start_date: "Start Date",
};

export default function JobpackPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebouncedValue(searchQuery.trim(), 350);

  // Quick filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [planTypeFilter, setPlanTypeFilter] = useState<PlanTypeFilter>("ALL");
  const [taskTypeFilter, setTaskTypeFilter] = useState<TaskTypeFilter>("ALL");
  const [yearFilter, setYearFilter] = useState<string>("ALL");

  // Advanced search panel state
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);
  const [idFilter, setIdFilter] = useState("");
  const [nameFilter, setNameFilter] = useState("");
  const [nameMatchMode, setNameMatchMode] = useState<NameMatchMode>("CONTAINS");
  const [structureFilter, setStructureFilter] = useState("");
  const [structurePresence, setStructurePresence] =
    useState<StructurePresenceFilter>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [keywordMatchMode, setKeywordMatchMode] =
    useState<KeywordMatchMode>("ALL");

  // Smart preset
  const [smartPreset, setSmartPreset] = useState<SmartPreset>("NONE");

  // Sorting
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [yearSortOrder, setYearSortOrder] = useState<SortDirection>("desc");

  const [expandedYears, setExpandedYears] = useState<Record<string, boolean>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);

  const currentYearStr = useMemo(() => String(new Date().getFullYear()), []);

  const {
    items: jobpacks,
    totalItems,
    isLoading,
    isFetching,
    isPlaceholderData,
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
    keepPreviousData: true,
  });

  // Track whether we have ever completed an initial load so search never blanks the page
  const hasLoadedOnceRef = useRef(false);
  if (!isLoading) {
    hasLoadedOnceRef.current = true;
  }
  const isInitialLoading = isLoading && !hasLoadedOnceRef.current && jobpacks.length === 0;
  const isSearching = (isFetching && !isFetchingNextPage) || isPlaceholderData;

  const [statusCounts, setStatusCounts] = useState<{
    open: number | null;
    closed: number | null;
  }>({
    open: null,
    closed: null,
  });

  const countsAbortRef = useRef<AbortController | null>(null);

  const loadCounts = useCallback(async () => {
    countsAbortRef.current?.abort();
    const controller = new AbortController();
    countsAbortRef.current = controller;

    const qParam = debouncedSearch ? `&q=${encodeURIComponent(debouncedSearch)}` : "";
    try {
      const [openRes, closedRes] = await Promise.all([
        fetch(`/api/jobpack?status=OPEN&pageSize=1${qParam}`, {
          signal: controller.signal,
        }),
        fetch(`/api/jobpack?status=CLOSED&pageSize=1${qParam}`, {
          signal: controller.signal,
        }),
      ]);
      const [openJson, closedJson] = await Promise.all([
        openRes.json(),
        closedRes.json(),
      ]);
      if (!controller.signal.aborted) {
        setStatusCounts({
          open: openJson?.pagination?.totalItems ?? null,
          closed: closedJson?.pagination?.totalItems ?? null,
        });
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        // Keep previous counts on transient failure to avoid KPI flicker
      }
    }
  }, [debouncedSearch]);

  useEffect(() => {
    loadCounts();
    return () => {
      countsAbortRef.current?.abort();
    };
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
      let changed = false;
      const next = { ...prev };
      years.forEach((y) => {
        if (!(y in next)) {
          next[y] = true;
          changed = true;
        }
      });
      return changed ? next : prev;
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

  const availableStructures = useMemo(() => {
    const set = new Set<string>();
    jobpacks.forEach((jp: any) => {
      getJobpackStructures(jp).forEach((s) => {
        const label = getStructureLabel(s).trim();
        if (label) set.add(label);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [jobpacks]);

  // Helper to check if a jobpack was created or started in last 30 days
  const isRecent30Days = useCallback((jp: any) => {
    const threshold = moment().subtract(30, "days").startOf("day");
    const start = getJobpackDate(jp);
    if (start) {
      const parsed = parseJobpackDate(start);
      if (parsed.isValid() && parsed.isSameOrAfter(threshold)) return true;
    }
    if (jp?.created_at) {
      const created = moment(jp.created_at);
      if (created.isValid() && created.isSameOrAfter(threshold)) return true;
    }
    return false;
  }, []);

  // Smart preset counts based on currently loaded jobpacks
  const smartCounts = useMemo(() => {
    let active = 0;
    let closed = 0;
    let thisYear = 0;
    let planned = 0;
    let instant = 0;
    let noStructures = 0;
    let recent30d = 0;

    jobpacks.forEach((jp: any) => {
      const st = String(jp.status || "").toUpperCase();
      const pt = getPlanType(jp);
      const yr = getJobpackYear(jp);
      const structs = getJobpackStructures(jp);

      if (st === "OPEN") active++;
      if (st === "CLOSED") closed++;
      if (yr === currentYearStr) thisYear++;
      if (pt === "PLANNED") planned++;
      if (pt === "INSTANT") instant++;
      if (structs.length === 0) noStructures++;
      if (isRecent30Days(jp)) recent30d++;
    });

    return {
      all: jobpacks.length,
      active,
      closed,
      thisYear,
      planned,
      instant,
      noStructures,
      recent30d,
    };
  }, [jobpacks, currentYearStr, isRecent30Days]);

  const filteredJobpacks = useMemo(() => {
    const idNeedle = idFilter.trim().replace(/^#/, "").toLowerCase();
    const nameNeedle = nameFilter.trim().toLowerCase();
    const structNeedle = structureFilter.trim().toLowerCase();
    const fromMoment = dateFrom ? moment(dateFrom, "YYYY-MM-DD").startOf("day") : null;
    const toMoment = dateTo ? moment(dateTo, "YYYY-MM-DD").endOf("day") : null;

    // Client-side multi-keyword instant filtering when user types multiple words
    // (or structures/IDs not yet narrowed by server debounce)
    const rawKeywords = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return jobpacks.filter((jp: any) => {
      const st = String(jp.status || "").toUpperCase();
      const pt = getPlanType(jp);
      const tt = getTaskType(jp);
      const yr = getJobpackYear(jp);
      const structs = getJobpackStructures(jp);
      const start = getJobpackDate(jp);
      const nameStr = String(jp.name || "").toLowerCase();
      const idStr = String(jp.id ?? "").toLowerCase();

      // Quick filters
      if (statusFilter !== "ALL" && st !== statusFilter) return false;
      if (planTypeFilter !== "ALL" && pt !== planTypeFilter) return false;
      if (taskTypeFilter !== "ALL" && tt !== taskTypeFilter) return false;
      if (yearFilter !== "ALL" && yr !== yearFilter) return false;

      // Smart presets
      if (smartPreset === "ACTIVE" && st !== "OPEN") return false;
      if (smartPreset === "CLOSED" && st !== "CLOSED") return false;
      if (smartPreset === "THIS_YEAR" && yr !== currentYearStr) return false;
      if (smartPreset === "PLANNED" && pt !== "PLANNED") return false;
      if (smartPreset === "INSTANT" && pt !== "INSTANT") return false;
      if (smartPreset === "NO_STRUCTURES" && structs.length > 0) return false;
      if (smartPreset === "RECENT_30D" && !isRecent30Days(jp)) return false;

      // Advanced filters
      if (idNeedle && !idStr.includes(idNeedle)) return false;
      if (nameNeedle) {
        if (nameMatchMode === "EXACT") {
          if (nameStr !== nameNeedle) return false;
        } else {
          if (!nameStr.includes(nameNeedle)) return false;
        }
      }
      if (structNeedle) {
        const matchedStruct = structs.some((s) =>
          getStructureLabel(s).toLowerCase().includes(structNeedle)
        );
        if (!matchedStruct) return false;
      }
      if (structurePresence === "WITH" && structs.length === 0) return false;
      if (structurePresence === "WITHOUT" && structs.length > 0) return false;

      if (fromMoment || toMoment) {
        if (!start) return false;
        const parsed = parseJobpackDate(start);
        if (!parsed.isValid()) return false;
        if (fromMoment && parsed.isBefore(fromMoment)) return false;
        if (toMoment && parsed.isAfter(toMoment)) return false;
      }

      // Multi-keyword match mode when more than 1 token is entered in main search
      // (only filter strictly if query already matches debouncedSearch so we don't hide stale server rows mid-type)
      if (rawKeywords.length > 1 && searchQuery.trim() === debouncedSearch) {
        const haystack = [
          idStr,
          nameStr,
          pt.toLowerCase(),
          tt.toLowerCase(),
          st.toLowerCase(),
          yr.toLowerCase(),
          ...structs.map((s) => getStructureLabel(s).toLowerCase()),
        ].join(" ");

        const matched =
          keywordMatchMode === "ANY"
            ? rawKeywords.some((kw) => haystack.includes(kw))
            : rawKeywords.every((kw) => haystack.includes(kw));
        if (!matched) return false;
      }

      return true;
    });
  }, [
    jobpacks,
    searchQuery,
    debouncedSearch,
    keywordMatchMode,
    statusFilter,
    planTypeFilter,
    taskTypeFilter,
    yearFilter,
    smartPreset,
    currentYearStr,
    isRecent30Days,
    idFilter,
    nameFilter,
    nameMatchMode,
    structureFilter,
    structurePresence,
    dateFrom,
    dateTo,
  ]);

  const compareJobpacks = useCallback(
    (a: any, b: any) => {
      const dir = sortDirection === "asc" ? 1 : -1;
      let cmp = 0;

      switch (sortField) {
        case "id": {
          cmp = (Number(a.id) || 0) - (Number(b.id) || 0);
          break;
        }
        case "name": {
          cmp = String(a.name || "").localeCompare(String(b.name || ""), undefined, {
            numeric: true,
            sensitivity: "base",
          });
          break;
        }
        case "plantype": {
          cmp = getPlanType(a).localeCompare(getPlanType(b));
          break;
        }
        case "tasktype": {
          cmp = getTaskType(a).localeCompare(getTaskType(b));
          break;
        }
        case "status": {
          cmp = String(a.status || "").localeCompare(String(b.status || ""));
          break;
        }
        case "structures": {
          cmp = getJobpackStructures(a).length - getJobpackStructures(b).length;
          break;
        }
        case "start_date": {
          const da = getJobpackDate(a);
          const db = getJobpackDate(b);
          const ta = da && parseJobpackDate(da).isValid() ? parseJobpackDate(da).valueOf() : 0;
          const tb = db && parseJobpackDate(db).isValid() ? parseJobpackDate(db).valueOf() : 0;
          cmp = ta - tb;
          break;
        }
      }

      if (cmp !== 0) return cmp * dir;
      // Stable tie-breaker by ID descending
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    },
    [sortField, sortDirection]
  );

  const groupedByYear = useMemo(() => {
    const grouped: Record<string, any[]> = {};
    filteredJobpacks.forEach((jp: any) => {
      const year = getJobpackYear(jp);
      if (!grouped[year]) grouped[year] = [];
      grouped[year].push(jp);
    });

    Object.keys(grouped).forEach((year) => {
      grouped[year].sort(compareJobpacks);
    });

    return grouped;
  }, [filteredJobpacks, compareJobpacks]);

  const sortedYears = useMemo(() => {
    return Object.keys(groupedByYear).sort((a, b) => {
      if (a === "Unknown") return 1;
      if (b === "Unknown") return -1;
      return yearSortOrder === "desc" ? b.localeCompare(a) : a.localeCompare(b);
    });
  }, [groupedByYear, yearSortOrder]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection(DEFAULT_SORT_DIR[field]);
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3 w-3 opacity-40 group-hover/th:opacity-80" />;
    }
    return sortDirection === "asc" ? (
      <ArrowUp className="h-3 w-3 text-blue-600 dark:text-blue-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-blue-600 dark:text-blue-400" />
    );
  };

  const advancedFilterCount = [
    Boolean(idFilter.trim()),
    Boolean(nameFilter.trim()),
    Boolean(structureFilter.trim()),
    structurePresence !== "ALL",
    Boolean(dateFrom),
    Boolean(dateTo),
    keywordMatchMode !== "ALL",
  ].filter(Boolean).length;

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== "ALL" ||
    planTypeFilter !== "ALL" ||
    taskTypeFilter !== "ALL" ||
    yearFilter !== "ALL" ||
    smartPreset !== "NONE" ||
    advancedFilterCount > 0;

  const clearAdvancedFilters = () => {
    setIdFilter("");
    setNameFilter("");
    setNameMatchMode("CONTAINS");
    setStructureFilter("");
    setStructurePresence("ALL");
    setDateFrom("");
    setDateTo("");
    setKeywordMatchMode("ALL");
  };

  const clearAllFilters = () => {
    setSearchQuery("");
    setStatusFilter("ALL");
    setPlanTypeFilter("ALL");
    setTaskTypeFilter("ALL");
    setYearFilter("ALL");
    setSmartPreset("NONE");
    clearAdvancedFilters();
  };

  const toggleSmartPreset = (preset: SmartPreset) => {
    setSmartPreset((prev) => (prev === preset ? "NONE" : preset));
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

  // Active filter chips for clear visibility & one-click removal
  const activeChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (searchQuery.trim()) {
      chips.push({
        key: "search",
        label: `Search: "${searchQuery.trim()}"`,
        onRemove: () => setSearchQuery(""),
      });
    }
    if (smartPreset !== "NONE") {
      const presetLabels: Record<SmartPreset, string> = {
        NONE: "",
        ACTIVE: "Smart: Active / Open",
        THIS_YEAR: `Smart: ${currentYearStr}`,
        PLANNED: "Smart: Planned",
        INSTANT: "Smart: Instant",
        NO_STRUCTURES: "Smart: No Structures",
        RECENT_30D: "Smart: Recent (30d)",
        CLOSED: "Smart: Closed",
      };
      chips.push({
        key: "smart",
        label: presetLabels[smartPreset],
        onRemove: () => setSmartPreset("NONE"),
      });
    }
    if (statusFilter !== "ALL") {
      chips.push({
        key: "status",
        label: `Status: ${statusFilter}`,
        onRemove: () => setStatusFilter("ALL"),
      });
    }
    if (planTypeFilter !== "ALL") {
      chips.push({
        key: "plan",
        label: `Plan: ${planTypeFilter}`,
        onRemove: () => setPlanTypeFilter("ALL"),
      });
    }
    if (taskTypeFilter !== "ALL") {
      chips.push({
        key: "task",
        label: `Task: ${taskTypeFilter}`,
        onRemove: () => setTaskTypeFilter("ALL"),
      });
    }
    if (yearFilter !== "ALL") {
      chips.push({
        key: "year",
        label: `Year: ${yearFilter}`,
        onRemove: () => setYearFilter("ALL"),
      });
    }
    if (idFilter.trim()) {
      chips.push({
        key: "id",
        label: `ID: #${idFilter.trim().replace(/^#/, "")}`,
        onRemove: () => setIdFilter(""),
      });
    }
    if (nameFilter.trim()) {
      chips.push({
        key: "name",
        label: `Name ${nameMatchMode === "EXACT" ? "=" : "~"} "${nameFilter.trim()}"`,
        onRemove: () => setNameFilter(""),
      });
    }
    if (structureFilter.trim()) {
      chips.push({
        key: "structure",
        label: `Structure: ${structureFilter.trim()}`,
        onRemove: () => setStructureFilter(""),
      });
    }
    if (structurePresence !== "ALL") {
      chips.push({
        key: "structurePresence",
        label:
          structurePresence === "WITH" ? "With Structures" : "Without Structures",
        onRemove: () => setStructurePresence("ALL"),
      });
    }
    if (dateFrom) {
      chips.push({
        key: "dateFrom",
        label: `From: ${dateFrom}`,
        onRemove: () => setDateFrom(""),
      });
    }
    if (dateTo) {
      chips.push({
        key: "dateTo",
        label: `To: ${dateTo}`,
        onRemove: () => setDateTo(""),
      });
    }
    if (keywordMatchMode === "ANY") {
      chips.push({
        key: "kwMode",
        label: "Match: ANY keyword",
        onRemove: () => setKeywordMatchMode("ALL"),
      });
    }
    return chips;
  }, [
    searchQuery,
    smartPreset,
    currentYearStr,
    statusFilter,
    planTypeFilter,
    taskTypeFilter,
    yearFilter,
    idFilter,
    nameFilter,
    nameMatchMode,
    structureFilter,
    structurePresence,
    dateFrom,
    dateTo,
    keywordMatchMode,
  ]);

  const totalCount = totalItems ?? jobpacks.length;
  const openCount =
    statusCounts.open ?? jobpacks.filter((jp: any) => jp.status === "OPEN").length;
  const closedCount =
    statusCounts.closed ?? jobpacks.filter((jp: any) => jp.status === "CLOSED").length;
  const plannedCount = jobpacks.filter((jp: any) => getPlanType(jp) === "PLANNED").length;

  return (
    <div className="flex-1 w-full flex flex-col overflow-y-auto overflow-x-hidden custom-scrollbar bg-background text-foreground">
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
              setSmartPreset("NONE");
            }}
            className={cn(
              "text-left p-4 rounded-2xl border bg-card transition-all hover:shadow-md",
              statusFilter === "ALL" && planTypeFilter === "ALL" && smartPreset === "NONE"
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
            <p className="text-2xl font-black tabular-nums">
              {isInitialLoading ? "—" : totalCount}
            </p>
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
            <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
              {isInitialLoading ? "—" : openCount}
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
            <p className="text-2xl font-black tabular-nums">
              {isInitialLoading ? "—" : closedCount}
            </p>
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
            <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
              {isInitialLoading ? "—" : plannedCount}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              From scheduled plans
            </p>
          </button>
        </div>

        {/* Search, Smart Filter & Sort Toolbar (Always mounted so search never loses focus) */}
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 space-y-3 shadow-sm">
          {/* Top Row: Search Input + Advanced Search Toggle + Year + Sort + Expand/Collapse */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
              {/* Main Search Input */}
              <div className="relative flex-1 sm:max-w-md">
                {isSearching ? (
                  <Loader2 className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin" />
                ) : (
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                )}
                <Input
                  type="text"
                  placeholder="Search jobpack, type, structure, year..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10 pr-9 h-10 rounded-xl text-xs bg-background"
                  autoComplete="off"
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

              {/* Advanced Search Toggle Button */}
              <Button
                type="button"
                variant={showAdvancedSearch || advancedFilterCount > 0 ? "default" : "outline"}
                size="sm"
                onClick={() => setShowAdvancedSearch((prev) => !prev)}
                className={cn(
                  "h-10 rounded-xl text-xs font-semibold gap-2 shrink-0",
                  showAdvancedSearch || advancedFilterCount > 0
                    ? "bg-blue-600 hover:bg-blue-700 text-white"
                    : "border-border"
                )}
              >
                <Filter className="h-3.5 w-3.5" />
                <span>Advanced Search</span>
                {advancedFilterCount > 0 && (
                  <span className="ml-0.5 inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded-full bg-white text-blue-700 text-[10px] font-black">
                    {advancedFilterCount}
                  </span>
                )}
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform",
                    showAdvancedSearch && "rotate-180"
                  )}
                />
              </Button>
            </div>

            {/* Right Controls: Sort + Year + Expand/Collapse */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Sort Controls */}
              <div className="inline-flex items-center rounded-xl border border-border bg-background overflow-hidden">
                <span className="pl-2.5 pr-1 text-[11px] font-bold text-muted-foreground select-none">
                  Sort:
                </span>
                <select
                  value={sortField}
                  onChange={(e) => {
                    const nextField = e.target.value as SortField;
                    setSortField(nextField);
                    setSortDirection(DEFAULT_SORT_DIR[nextField]);
                  }}
                  className="h-9 bg-transparent pr-2 text-xs font-semibold text-foreground focus:outline-none"
                  aria-label="Sort jobpacks by"
                >
                  {(Object.keys(SORT_LABELS) as SortField[]).map((f) => (
                    <option key={f} value={f}>
                      {SORT_LABELS[f]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
                  }
                  className="h-9 px-2.5 border-l border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 text-[11px] font-bold"
                  title={sortDirection === "asc" ? "Ascending" : "Descending"}
                  aria-label="Toggle sort direction"
                >
                  {sortDirection === "asc" ? (
                    <ArrowUp className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <ArrowDown className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  )}
                  <span className="hidden sm:inline uppercase">{sortDirection}</span>
                </button>
              </div>

              {/* Year Filter */}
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

              {/* Year Order Toggle */}
              {availableYears.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setYearSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))
                  }
                  className="h-9 rounded-xl text-xs font-semibold gap-1.5"
                  title="Toggle year group order"
                >
                  {yearSortOrder === "desc" ? (
                    <ArrowDown className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowUp className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden md:inline">
                    {yearSortOrder === "desc" ? "Newest Yr" : "Oldest Yr"}
                  </span>
                </Button>
              )}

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

          {/* Collapsible Advanced Search Panel */}
          {showAdvancedSearch && (
            <div className="rounded-xl border border-blue-500/20 bg-muted/30 p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                  <Filter className="h-3.5 w-3.5" />
                  <span>Advanced Search Criteria</span>
                </div>
                <div className="flex items-center gap-2">
                  {advancedFilterCount > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={clearAdvancedFilters}
                      className="h-7 rounded-lg text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                    >
                      Clear Advanced
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowAdvancedSearch(false)}
                    className="h-7 rounded-lg text-[11px] font-bold"
                  >
                    Done
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Jobpack ID */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
                    Jobpack ID
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. 599"
                    value={idFilter}
                    onChange={(e) => setIdFilter(e.target.value)}
                    className="h-9 rounded-lg text-xs bg-background"
                  />
                </div>

                {/* Jobpack Name + Match Mode */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
                      Name
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setNameMatchMode((prev) =>
                          prev === "CONTAINS" ? "EXACT" : "CONTAINS"
                        )
                      }
                      className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline uppercase"
                    >
                      {nameMatchMode === "CONTAINS" ? "Contains" : "Exact"}
                    </button>
                  </div>
                  <Input
                    type="text"
                    placeholder="e.g. UIMC2026/NQ/Plat03"
                    value={nameFilter}
                    onChange={(e) => setNameFilter(e.target.value)}
                    className="h-9 rounded-lg text-xs bg-background"
                  />
                </div>

                {/* Structure / Platform */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
                    Structure / Platform
                  </label>
                  <Input
                    type="text"
                    list="jobpack-structure-suggestions"
                    placeholder="e.g. PLAT-A"
                    value={structureFilter}
                    onChange={(e) => setStructureFilter(e.target.value)}
                    className="h-9 rounded-lg text-xs bg-background"
                  />
                  <datalist id="jobpack-structure-suggestions">
                    {availableStructures.map((st) => (
                      <option key={st} value={st} />
                    ))}
                  </datalist>
                </div>

                {/* Structure Assignment */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
                    Structures Assigned
                  </label>
                  <select
                    value={structurePresence}
                    onChange={(e) =>
                      setStructurePresence(e.target.value as StructurePresenceFilter)
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="ALL">All Jobpacks</option>
                    <option value="WITH">With Structures Only</option>
                    <option value="WITHOUT">Without Structures Only</option>
                  </select>
                </div>

                {/* Start Date From */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
                    Start Date From
                  </label>
                  <Input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="h-9 rounded-lg text-xs bg-background"
                  />
                </div>

                {/* Start Date To */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
                    Start Date To
                  </label>
                  <Input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="h-9 rounded-lg text-xs bg-background"
                  />
                </div>

                {/* Multi-word Search Mode */}
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
                    Multi-Keyword Search Mode
                  </label>
                  <div className="flex items-center gap-1.5 bg-background border border-border p-1 rounded-lg h-9">
                    <button
                      type="button"
                      onClick={() => setKeywordMatchMode("ALL")}
                      className={cn(
                        "flex-1 h-7 rounded-md text-[11px] font-bold transition-all",
                        keywordMatchMode === "ALL"
                          ? "bg-blue-600 text-white shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Match ALL Words
                    </button>
                    <button
                      type="button"
                      onClick={() => setKeywordMatchMode("ANY")}
                      className={cn(
                        "flex-1 h-7 rounded-md text-[11px] font-bold transition-all",
                        keywordMatchMode === "ANY"
                          ? "bg-blue-600 text-white shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Match ANY Word
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Smart Filters Row */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mr-0.5">
              <Wand2 className="h-3.5 w-3.5" />
              Smart Filters:
            </span>

            {[
              {
                key: "NONE" as SmartPreset,
                label: "All",
                count: smartCounts.all,
                icon: null,
              },
              {
                key: "ACTIVE" as SmartPreset,
                label: "Active / Open",
                count: smartCounts.active,
                icon: Activity,
              },
              {
                key: "THIS_YEAR" as SmartPreset,
                label: `${currentYearStr} Only`,
                count: smartCounts.thisYear,
                icon: Calendar,
              },
              {
                key: "PLANNED" as SmartPreset,
                label: "Planned",
                count: smartCounts.planned,
                icon: Sparkles,
              },
              {
                key: "INSTANT" as SmartPreset,
                label: "Instant",
                count: smartCounts.instant,
                icon: Zap,
              },
              {
                key: "RECENT_30D" as SmartPreset,
                label: "Recent (30d)",
                count: smartCounts.recent30d,
                icon: Clock,
              },
              {
                key: "NO_STRUCTURES" as SmartPreset,
                label: "No Structures",
                count: smartCounts.noStructures,
                icon: AlertTriangle,
              },
              {
                key: "CLOSED" as SmartPreset,
                label: "Closed",
                count: smartCounts.closed,
                icon: CheckCircle,
              },
            ].map((preset) => {
              const Icon = preset.icon;
              const isSelected = smartPreset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() =>
                    preset.key === "NONE"
                      ? setSmartPreset("NONE")
                      : toggleSmartPreset(preset.key)
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold transition-all",
                    isSelected
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : "bg-background text-muted-foreground border-border hover:border-indigo-400/60 hover:text-foreground"
                  )}
                >
                  {Icon && <Icon className="h-3 w-3" />}
                  <span>{preset.label}</span>
                  <span
                    className={cn(
                      "px-1.5 py-0.2 rounded-full text-[10px] tabular-nums",
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {preset.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Standard Filter Pills Row */}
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

            <span className="ml-auto inline-flex items-center gap-2 text-[11px] text-muted-foreground font-medium">
              {isSearching && (
                <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-semibold">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Updating...
                </span>
              )}
              <span>
                Showing <strong className="text-foreground">{filteredJobpacks.length}</strong>{" "}
                of {jobpacks.length} loaded
              </span>
            </span>
          </div>

          {/* Active Filter Chips */}
          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
                Active:
              </span>
              {activeChips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-700 dark:text-blue-300 text-[11px] font-semibold"
                >
                  <span>{chip.label}</span>
                  <button
                    type="button"
                    onClick={chip.onRemove}
                    className="p-0.5 rounded-full hover:bg-blue-500/20 transition-colors"
                    aria-label={`Remove ${chip.label}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline ml-1"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* Results Container — stays mounted smoothly during searches */}
        <div
          className={cn(
            "space-y-5 transition-opacity duration-200 relative",
            isSearching && !isInitialLoading && "opacity-70"
          )}
        >
          {/* Thin top shimmer indicator while fetching search results */}
          {isSearching && !isInitialLoading && (
            <div className="sticky top-0 z-10 h-0.5 w-full overflow-hidden rounded-full bg-blue-500/15">
              <div className="h-full w-1/3 bg-blue-600 rounded-full animate-pulse" />
            </div>
          )}

          {error ? (
            <div className="flex flex-col items-center justify-center p-10 text-center border border-rose-500/20 rounded-3xl bg-card">
              <div className="bg-rose-500/10 p-4 rounded-2xl mb-4 text-rose-500">
                <Activity className="h-8 w-8" />
              </div>
              <h2 className="text-lg font-black tracking-tight mb-2">Sync Error</h2>
              <p className="text-muted-foreground text-sm max-w-xs mx-auto mb-5">
                Failed to retrieve jobpack inventory. Please check your connection.
              </p>
              <Button onClick={handleRefresh} variant="outline" className="rounded-xl px-8 font-bold">
                Retry
              </Button>
            </div>
          ) : isInitialLoading ? (
            <div className="flex flex-col items-center justify-center p-16 space-y-4 rounded-3xl border border-border bg-card">
              <div className="w-12 h-12 border-4 border-muted border-t-blue-600 rounded-full animate-spin" />
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                Loading Work Packages...
              </p>
            </div>
          ) : sortedYears.length > 0 ? (
            sortedYears.map((year) => {
              const yearJobpacks = groupedByYear[year];
              const isExpanded = !!expandedYears[year];

              const uniqueStructures = new Set<string>();
              yearJobpacks.forEach((jp: any) => {
                const structures = getJobpackStructures(jp);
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
                      {/* Desktop Table View with Sortable Headers */}
                      <div className="hidden md:block overflow-x-auto">
                        <Table>
                          <TableHeader className="bg-muted/40">
                            <TableRow className="hover:bg-transparent">
                              <TableHead className="w-20">
                                <button
                                  type="button"
                                  onClick={() => handleSort("id")}
                                  className="group/th inline-flex items-center gap-1 font-bold hover:text-foreground transition-colors"
                                >
                                  ID {renderSortIcon("id")}
                                </button>
                              </TableHead>
                              <TableHead className="min-w-[200px]">
                                <button
                                  type="button"
                                  onClick={() => handleSort("name")}
                                  className="group/th inline-flex items-center gap-1 font-bold hover:text-foreground transition-colors"
                                >
                                  Name {renderSortIcon("name")}
                                </button>
                              </TableHead>
                              <TableHead className="w-32">
                                <button
                                  type="button"
                                  onClick={() => handleSort("plantype")}
                                  className="group/th inline-flex items-center gap-1 font-bold hover:text-foreground transition-colors"
                                >
                                  Plan Type {renderSortIcon("plantype")}
                                </button>
                              </TableHead>
                              <TableHead className="w-32">
                                <button
                                  type="button"
                                  onClick={() => handleSort("tasktype")}
                                  className="group/th inline-flex items-center gap-1 font-bold hover:text-foreground transition-colors"
                                >
                                  Task Type {renderSortIcon("tasktype")}
                                </button>
                              </TableHead>
                              <TableHead className="w-28">
                                <button
                                  type="button"
                                  onClick={() => handleSort("status")}
                                  className="group/th inline-flex items-center gap-1 font-bold hover:text-foreground transition-colors"
                                >
                                  Status {renderSortIcon("status")}
                                </button>
                              </TableHead>
                              <TableHead>
                                <button
                                  type="button"
                                  onClick={() => handleSort("structures")}
                                  className="group/th inline-flex items-center gap-1 font-bold hover:text-foreground transition-colors"
                                >
                                  Structures Involved {renderSortIcon("structures")}
                                </button>
                              </TableHead>
                              <TableHead className="w-36">
                                <button
                                  type="button"
                                  onClick={() => handleSort("start_date")}
                                  className="group/th inline-flex items-center gap-1 font-bold hover:text-foreground transition-colors"
                                >
                                  Start Date {renderSortIcon("start_date")}
                                </button>
                              </TableHead>
                              <TableHead className="w-20 text-center">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {yearJobpacks.map((jp: any) => {
                              const metadata = jp.metadata || {};
                              const structures = getJobpackStructures(jp);
                              const stStatus = metadata.structure_status || {};
                              const plantype = getPlanType(jp);
                              const tasktype = getTaskType(jp);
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
                                                "text-[10px] font-semibold px-2 py-0.5 rounded-md flex items-center gap-1 cursor-pointer hover:ring-1 hover:ring-blue-400/50 transition-all",
                                                isStructClosed
                                                  ? "bg-muted text-muted-foreground border-border"
                                                  : "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20"
                                              )}
                                              title="Click to filter by this structure"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setStructureFilter(getStructureLabel(s));
                                              }}
                                            >
                                              {getStructureLabel(s)}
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
                          const structures = getJobpackStructures(jp);
                          const stStatus = metadata.structure_status || {};
                          const plantype = getPlanType(jp);
                          const tasktype = getTaskType(jp);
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
                                        className="text-[10px] font-semibold px-2 py-0.5 rounded-md flex items-center gap-1 cursor-pointer"
                                        onClick={() =>
                                          setStructureFilter(getStructureLabel(s))
                                        }
                                      >
                                        {getStructureLabel(s)}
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

          {!isInitialLoading && !error && (
            <ScrollSentinel
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              onLoadMore={fetchNextPage}
              loadedCount={jobpacks.length}
              totalItems={totalItems}
              hideWhenDone={false}
            />
          )}
        </div>
      </div>
    </div>
  );
}
