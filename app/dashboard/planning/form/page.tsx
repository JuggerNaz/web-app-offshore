"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { addDays, format, startOfToday } from "date-fns";
import { toast } from "sonner";
import {
  Activity,
  Anchor,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  FileText,
  Layers,
  Lock,
  Package,
  Plus,
  Repeat,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Waves,
  X,
  Zap,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DeleteConfirmDialog } from "@/components/dialogs/delete-confirm-dialog";
import { TaskGroupLibraryDialog } from "@/components/planning/task-group-library-dialog";
import { ScrollSentinel } from "@/components/data-table/scroll-sentinel";
import { useInfiniteList } from "@/hooks/use-infinite-list";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  FREQUENCY_PRESETS,
  InspectionMode,
  PlanLinkedJobpack,
  PlanStatus,
  PlanTaskType,
  PlannedStructure,
  PlannedTask,
  TaskGroupRecord,
  computeNextCycleDate,
  formatFrequencyDays,
  isDivingTask,
  isFuturePlanDate,
  isInspectionTaskActive,
  isInspectionTaskForStructureType,
  isInspectionTaskInScope,
  isRovTask,
  parsePlanDate,
} from "@/utils/planning-types";
import { fetcher } from "@/utils/utils";
import { cn } from "@/lib/utils";

export default function PlanningFormPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const planIdParam = searchParams.get("id");
  const [planId, setPlanId] = useState<number | null>(
    planIdParam ? parseInt(planIdParam, 10) : null
  );

  // Core plan fields
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<PlanStatus>("DRAFT");
  const [linkedJobpack, setLinkedJobpack] = useState<PlanLinkedJobpack | null>(null);
  const [tasktype, setTasktype] = useState<PlanTaskType>("STRUCTURE");
  const [compTypesByStruct, setCompTypesByStruct] = useState<Record<string, string[]>>({});
  const [inspectionMode, setInspectionMode] = useState<InspectionMode>("ROV");
  const [scope, setScope] = useState({ topside: false, subsea: true });
  const [frequency, setFrequency] = useState<number>(365);
  const [inspectionDate, setInspectionDate] = useState<Date>(() =>
    addDays(startOfToday(), 30)
  );
  const [selectedStructures, setSelectedStructures] = useState<PlannedStructure[]>([]);
  const [selectedTasks, setSelectedTasks] = useState<PlannedTask[]>([]);
  const [taskGroupIds, setTaskGroupIds] = useState<number[]>([]);
  const [taskGroupNames, setTaskGroupNames] = useState<string[]>([]);

  // UI states
  const [structureSearch, setStructureSearch] = useState("");
  const [structureTypeFilter, setStructureTypeFilter] = useState<
    "ALL" | "PLATFORM" | "PIPELINE"
  >("ALL");
  const [taskSearch, setTaskSearch] = useState("");
  const [taskTab, setTaskTab] = useState<"ALL" | "ROV" | "DIVING">("ROV");
  const [taskStructureFilter, setTaskStructureFilter] = useState<
    "AUTO" | "ALL" | "PLATFORM" | "PIPELINE"
  >("AUTO");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const isLocked = status === "ACTIVE" || Boolean(linkedJobpack?.id);

  // Fetch existing plan if editing
  const { data: existingRes } = useSWR(
    planId ? `/api/inspection-planning?id=${planId}` : null,
    fetcher
  );

  useEffect(() => {
    const plan = existingRes?.data;
    if (!plan) return;
    const meta = plan.metadata || {};
    setName(plan.name || "");
    setDescription(meta.description || "");
    setStatus(
      meta.status === "ACTIVE" || meta.linkedJobpack?.id
        ? "ACTIVE"
        : meta.status === "DRAFT"
        ? "DRAFT"
        : "PENDING"
    );
    setLinkedJobpack(meta.linkedJobpack || null);
    setTasktype(meta.tasktype === "COMPONENT" ? "COMPONENT" : "STRUCTURE");
    setCompTypesByStruct(meta.compTypes && typeof meta.compTypes === "object" ? meta.compTypes : {});
    const loadedMode: InspectionMode = meta.inspectionMode || "ROV";
    setInspectionMode(loadedMode);
    setTaskTab(loadedMode === "BOTH" ? "ALL" : loadedMode);
    setScope({
      topside: Boolean(meta.scope?.topside),
      subsea: meta.scope?.subsea !== false,
    });
    setFrequency(Number(meta.frequency) || 365);
    const parsedDate = parsePlanDate(meta.inspectionDate);
    if (parsedDate) setInspectionDate(parsedDate);
    setSelectedStructures(meta.selectedStructures || []);
    setSelectedTasks(meta.tasks || []);
    setTaskGroupIds(meta.taskGroupIds || []);
    setTaskGroupNames(meta.taskGroupNames || []);
  }, [existingRes]);

  // Fetch Task Groups & Inspection Types
  const { data: groupsRes, mutate: mutateGroups } = useSWR(
    "/api/inspection-planning?recordType=TASK_GROUP&pageSize=200",
    fetcher
  );
  const taskGroups: TaskGroupRecord[] = useMemo(
    () => groupsRes?.data || [],
    [groupsRes]
  );

  const { data: inspTypesRes, isLoading: typesLoading } = useSWR(
    "/api/inspection-type?pageSize=1000&active_only=true",
    fetcher
  );
  const { data: compTypesLib } = useSWR(
    tasktype === "COMPONENT" ? "/api/components" : null,
    fetcher
  );
  const allInspectionTypes: any[] = useMemo(
    () => inspTypesRes?.data || [],
    [inspTypesRes]
  );

  // Fleet Inventory (Platforms & Pipelines)
  const debouncedStructSearch = useDebouncedValue(structureSearch, 300);
  const {
    items: platformRows,
    isLoading: platLoading,
    hasNextPage: platHasNextPage,
    isFetchingNextPage: platFetchingNextPage,
    fetchNextPage: fetchNextPlatforms,
  } = useInfiniteList<any>({
    queryKey: ["planning-form", "platforms", debouncedStructSearch],
    getPageUrl: (page) =>
      `/api/platform?page=${page}&pageSize=50${
        debouncedStructSearch ? `&q=${encodeURIComponent(debouncedStructSearch)}` : ""
      }`,
  });

  const {
    items: pipelineRows,
    isLoading: pipeLoading,
    hasNextPage: pipeHasNextPage,
    isFetchingNextPage: pipeFetchingNextPage,
    fetchNextPage: fetchNextPipelines,
  } = useInfiniteList<any>({
    queryKey: ["planning-form", "pipelines", debouncedStructSearch],
    getPageUrl: (page) =>
      `/api/pipeline?page=${page}&pageSize=50${
        debouncedStructSearch ? `&q=${encodeURIComponent(debouncedStructSearch)}` : ""
      }`,
  });

  const availableStructures: PlannedStructure[] = useMemo(() => {
    const plats: PlannedStructure[] =
      structureTypeFilter === "PIPELINE"
        ? []
        : platformRows.map((p: any) => ({
            id: p.plat_id,
            title: p.title,
            fieldName: p.pfield,
            structureType: "PLATFORM",
          }));
    const pipes: PlannedStructure[] =
      structureTypeFilter === "PLATFORM"
        ? []
        : pipelineRows.map((p: any) => ({
            id: p.pipe_id,
            title: p.title,
            fieldName: p.pfield,
            structureType: "PIPELINE",
          }));
    return [...plats, ...pipes];
  }, [platformRows, pipelineRows, structureTypeFilter]);

  const effectiveTaskStructureType = useMemo<"ALL" | "PLATFORM" | "PIPELINE">(() => {
    if (taskStructureFilter !== "AUTO") return taskStructureFilter;
    const hasPlat = selectedStructures.some((s) => s.structureType === "PLATFORM");
    const hasPipe = selectedStructures.some((s) => s.structureType === "PIPELINE");
    if (hasPlat && !hasPipe) return "PLATFORM";
    if (hasPipe && !hasPlat) return "PIPELINE";
    return "ALL";
  }, [taskStructureFilter, selectedStructures]);

  const filteredInspectionTypes = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return allInspectionTypes.filter((insp) => {
      if (!isInspectionTaskActive(insp)) return false;
      if (!isInspectionTaskInScope(insp, scope.topside, scope.subsea)) return false;
      if (!isInspectionTaskForStructureType(insp, effectiveTaskStructureType)) return false;
      const isRov = isRovTask(insp);
      const isDiv = isDivingTask(insp);
      if (!isRov && !isDiv) return false;
      if (taskTab === "ROV" && !isRov) return false;
      if (taskTab === "DIVING" && !isDiv) return false;
      if (!q) return true;
      return (
        String(insp.code || "").toLowerCase().includes(q) ||
        String(insp.name || "").toLowerCase().includes(q) ||
        String(insp.sname || "").toLowerCase().includes(q)
      );
    });
  }, [allInspectionTypes, taskSearch, taskTab, scope.topside, scope.subsea, effectiveTaskStructureType]);

  // Structure actions
  const addStructure = (s: PlannedStructure) => {
    if (isLocked) return;
    if (selectedStructures.some((x) => x.title === s.title)) {
      toast.info(`${s.title} is already in this plan`);
      return;
    }
    setSelectedStructures((prev) => [...prev, s]);
  };

  const removeStructure = (title: string) => {
    if (isLocked) return;
    const removed = selectedStructures.find((s) => s.title === title);
    setSelectedStructures((prev) => prev.filter((s) => s.title !== title));
    if (removed) {
      const key = `${removed.structureType}-${removed.id || removed.title}`;
      setCompTypesByStruct((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const toggleCompType = (structKey: string, compId: string) => {
    if (isLocked) return;
    setCompTypesByStruct((prev) => {
      const current = prev[structKey] || [];
      const exists = current.includes(compId);
      return {
        ...prev,
        [structKey]: exists
          ? current.filter((id) => id !== compId)
          : [...current, compId],
      };
    });
  };

  // Task actions
  const toggleTask = (insp: any) => {
    if (isLocked) return;
    const exists = selectedTasks.some((t) => t.code === insp.code);
    if (exists) {
      setSelectedTasks((prev) => prev.filter((t) => t.code !== insp.code));
    } else {
      const taskMode: InspectionMode =
        isRovTask(insp) && isDivingTask(insp)
          ? "BOTH"
          : isRovTask(insp)
          ? "ROV"
          : "DIVING";
      setSelectedTasks((prev) => [
        ...prev,
        {
          id: insp.id,
          code: insp.code,
          name: insp.name,
          sname: insp.sname,
          mode: taskMode,
        },
      ]);
    }
  };

  const removeTask = (code: string) => {
    if (isLocked) return;
    setSelectedTasks((prev) => prev.filter((t) => t.code !== code));
  };

  const applyTaskGroup = (group: TaskGroupRecord) => {
    if (isLocked) return;
    const groupTasks = group.metadata?.tasks || [];
    setSelectedTasks((prev) => {
      const merged = [...prev];
      for (const t of groupTasks) {
        if (!merged.some((x) => x.code === t.code)) {
          merged.push(t);
        }
      }
      return merged;
    });
    setTaskGroupIds((prev) => (prev.includes(group.id) ? prev : [...prev, group.id]));
    setTaskGroupNames((prev) =>
      prev.includes(group.name) ? prev : [...prev, group.name]
    );
    if (group.metadata?.inspectionMode) {
      setInspectionMode(group.metadata.inspectionMode);
    }
    if (group.metadata?.scope) {
      setScope((prev) => ({
        topside: prev.topside || Boolean(group.metadata.scope.topside),
        subsea: prev.subsea || Boolean(group.metadata.scope.subsea),
      }));
    }
    toast.success(`Applied "${group.name}" (${groupTasks.length} tasks)`);
  };

  const handleSave = async (targetStatus: "DRAFT" | "PENDING") => {
    if (isLocked) {
      toast.error("This plan is active in a Jobpack and cannot be edited");
      return;
    }
    if (!name.trim()) {
      toast.error("Please provide a plan name");
      return;
    }
    if (!frequency || frequency < 1) {
      toast.error("Cycle frequency must be at least 1 day");
      return;
    }
    const isoDate = format(inspectionDate, "yyyy-MM-dd");

    if (targetStatus === "PENDING") {
      if (!isFuturePlanDate(isoDate)) {
        toast.error("Next inspection planned date must be a future date");
        return;
      }
      if (selectedStructures.length === 0) {
        toast.error("Please assign at least one structure before scheduling");
        return;
      }
      if (tasktype === "COMPONENT") {
        const missingComp = selectedStructures.some((s) => {
          const key = `${s.structureType}-${s.id || s.title}`;
          return !compTypesByStruct[key] || compTypesByStruct[key].length === 0;
        });
        if (missingComp) {
          toast.error("Please select at least one Component Type for each assigned structure");
          return;
        }
      }
      if (selectedTasks.length === 0) {
        toast.error("Please include at least one inspection task");
        return;
      }
    }

    setIsSaving(true);
    try {
      const res = await fetcher("/api/inspection-planning", {
        method: "POST",
        body: JSON.stringify({
          id: planId,
          name: name.trim(),
          metadata: {
            recordType: "PLAN",
            status: targetStatus,
            description: description.trim(),
            tasktype,
            compTypes: tasktype === "COMPONENT" ? compTypesByStruct : {},
            inspectionMode,
            scope,
            frequency,
            inspectionDate: isoDate,
            selectedStructures,
            tasks: selectedTasks,
            taskGroupIds,
            taskGroupNames,
            linkedJobpack: null,
          },
        }),
      });
      if (res?.data) {
        setPlanId(res.data.id);
        setStatus(targetStatus);
        toast.success(
          targetStatus === "DRAFT"
            ? "Plan saved as draft"
            : "Inspection plan scheduled (Pending Jobpack)"
        );
        if (targetStatus === "PENDING") {
          router.push("/dashboard/planning");
        }
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to save inspection plan");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!planId || isLocked) return;
    setIsDeleting(true);
    try {
      await fetcher(`/api/inspection-planning?id=${planId}`, { method: "DELETE" });
      toast.success("Inspection plan deleted");
      router.push("/dashboard/planning");
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete plan");
    } finally {
      setIsDeleting(false);
    }
  };

  const today = startOfToday();
  const projectedNextCycle =
    inspectionDate && frequency > 0
      ? computeNextCycleDate(inspectionDate, frequency)
      : null;

  return (
    <div className="flex-1 w-full flex flex-col overflow-y-auto overflow-x-hidden custom-scrollbar bg-background text-foreground animate-in fade-in duration-500">
      <div className="max-w-[1600px] mx-auto w-full p-6 md:p-8 space-y-6">
        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href="/dashboard/planning">
              <Button
                variant="outline"
                size="icon"
                className="h-10 w-10 rounded-xl border-border"
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                <span>Inspection Planning</span>
                <span className="h-1 w-1 rounded-full bg-blue-500" />
                <span className="text-blue-600 dark:text-blue-400">
                  {planId ? (isLocked ? "Read-Only View" : "Edit Plan") : "New Plan"}
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
                {planId ? name || "Inspection Plan" : "Register Inspection Plan"}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {planId && !isLocked && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteOpen(true)}
                className="rounded-xl h-10 px-4 text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-500/10 border-rose-500/30 gap-1.5"
              >
                <Trash2 className="h-4 w-4" />
                Delete Plan
              </Button>
            )}
            {!isLocked && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleSave("DRAFT")}
                  disabled={isSaving}
                  className="rounded-xl h-10 px-5 text-xs font-semibold"
                >
                  Save Draft
                </Button>
                <Button
                  type="button"
                  onClick={() => handleSave("PENDING")}
                  disabled={isSaving}
                  className="rounded-xl h-10 px-6 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/20 gap-2"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {isSaving ? "Saving..." : "Schedule Plan"}
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Locked Banner when Active in Jobpack */}
        {isLocked && (
          <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 text-indigo-800 dark:text-indigo-200">
            <div className="flex items-center gap-3">
              <Lock className="h-5 w-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <div className="text-xs">
                <span className="font-bold">Plan Locked — Active in Jobpack:</span>{" "}
                <span>
                  {linkedJobpack?.name || "Assigned Jobpack"}. Editing or deleting is
                  disabled while this plan is in use. Once the Jobpack is closed, this
                  plan will automatically reschedule to the next cycle.
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left Column: Plan Identity, Schedule & Mode */}
          <div className="xl:col-span-4 space-y-6">
            <Card className="rounded-3xl border-border shadow-sm">
              <CardHeader className="pb-4 border-b border-border">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <FileText className="h-4 w-4 text-blue-500" />
                  Plan Identity &amp; Mode
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-5">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Plan Name *</Label>
                  <Input
                    disabled={isLocked}
                    placeholder="e.g. 2027 Annual Jacket ROV Campaign"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-10 rounded-xl text-xs font-semibold"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Notes / Description</Label>
                  <Input
                    disabled={isLocked}
                    placeholder="Optional campaign notes..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="h-10 rounded-xl text-xs"
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Task Type</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "STRUCTURE", label: "Structure" },
                        { id: "COMPONENT", label: "Component Type" },
                      ] as const
                    ).map((tt) => (
                      <button
                        key={tt.id}
                        type="button"
                        disabled={isLocked}
                        onClick={() => setTasktype(tt.id)}
                        className={cn(
                          "h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all",
                          tasktype === tt.id
                            ? "border-teal-500 bg-teal-500/10 text-teal-700 dark:text-teal-300"
                            : "border-border text-muted-foreground hover:bg-muted/50",
                          isLocked && "opacity-60 cursor-not-allowed"
                        )}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        {tt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Deployment Mode</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {(["ROV", "DIVING", "BOTH"] as InspectionMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={isLocked}
                        onClick={() => {
                          setInspectionMode(m);
                          setTaskTab(m === "BOTH" ? "ALL" : m);
                        }}
                        className={cn(
                          "h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all",
                          inspectionMode === m
                            ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                            : "border-border text-muted-foreground hover:bg-muted/50",
                          isLocked && "opacity-60 cursor-not-allowed"
                        )}
                      >
                        {m === "ROV" && <Zap className="h-3.5 w-3.5" />}
                        {m === "DIVING" && <Anchor className="h-3.5 w-3.5" />}
                        {m === "BOTH" && <Layers className="h-3.5 w-3.5" />}
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Operational Scope</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        setScope((s) => ({ ...s, topside: !s.topside }))
                      }
                      className={cn(
                        "h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all",
                        scope.topside
                          ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                          : "border-border text-muted-foreground",
                        isLocked && "opacity-60 cursor-not-allowed"
                      )}
                    >
                      <Zap className="h-3.5 w-3.5" />
                      Topside
                    </button>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        setScope((s) => ({ ...s, subsea: !s.subsea }))
                      }
                      className={cn(
                        "h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all",
                        scope.subsea
                          ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                          : "border-border text-muted-foreground",
                        isLocked && "opacity-60 cursor-not-allowed"
                      )}
                    >
                      <Waves className="h-3.5 w-3.5" />
                      Subsea
                    </button>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Schedule & Cycle Card */}
            <Card className="rounded-3xl border-border shadow-sm">
              <CardHeader className="pb-4 border-b border-border">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <CalendarIcon className="h-4 w-4 text-emerald-500" />
                  Schedule &amp; Repeat Cycle
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-5">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">
                    Next Inspection Planned Date *
                  </Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        disabled={isLocked}
                        variant="outline"
                        className="w-full h-10 rounded-xl justify-start text-left font-semibold text-xs"
                      >
                        <CalendarIcon className="mr-2.5 h-4 w-4 text-blue-500" />
                        {inspectionDate
                          ? format(inspectionDate, "dd MMM yyyy")
                          : "Pick future date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      className="w-auto p-0 rounded-2xl border-border bg-popover"
                      align="start"
                    >
                      <Calendar
                        mode="single"
                        selected={inspectionDate}
                        onSelect={(d) => d && setInspectionDate(d)}
                        disabled={(d) => d <= today}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                  <p className="text-[11px] text-muted-foreground">
                    Must be a future date.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold">
                      Cycle Frequency (Days) *
                    </Label>
                    <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <Repeat className="h-3 w-3" />
                      {formatFrequencyDays(frequency)}
                    </span>
                  </div>
                  <Input
                    type="number"
                    min={1}
                    disabled={isLocked}
                    value={frequency}
                    onChange={(e) =>
                      setFrequency(Math.max(0, parseInt(e.target.value, 10) || 0))
                    }
                    className="h-10 rounded-xl text-xs font-bold"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {FREQUENCY_PRESETS.map((preset) => (
                      <button
                        key={preset.days}
                        type="button"
                        disabled={isLocked}
                        onClick={() => setFrequency(preset.days)}
                        className={cn(
                          "px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all",
                          frequency === preset.days
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-muted/50 border-border text-muted-foreground hover:text-foreground",
                          isLocked && "opacity-60 cursor-not-allowed"
                        )}
                      >
                        {preset.days}d ({preset.label})
                      </button>
                    ))}
                  </div>
                </div>

                {projectedNextCycle && (
                  <div className="p-3.5 rounded-2xl bg-muted/50 border border-border text-xs space-y-1">
                    <div className="text-muted-foreground font-medium">
                      Auto-reschedule after Jobpack close:
                    </div>
                    <div className="font-bold text-foreground">
                      {format(parsePlanDate(projectedNextCycle)!, "dd MMM yyyy")} (
                      +{frequency} days)
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Task Scope & Structures */}
          <div className="xl:col-span-8 space-y-6">
            {/* Task Scope Builder */}
            <Card className="rounded-3xl border-border shadow-sm">
              <CardHeader className="pb-4 border-b border-border">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <Activity className="h-4 w-4 text-teal-500" />
                      Inspection Tasks &amp; Task Groups ({selectedTasks.length})
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Apply a saved Task Group from the library or pick individual ROV / Diving tasks.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isLocked}
                    onClick={() => setLibraryOpen(true)}
                    className="rounded-xl h-8 px-3 text-xs font-semibold gap-1.5"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                    Manage Task Library
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                {/* Quick Apply Task Group */}
                {taskGroups.length > 0 && (
                  <div className="space-y-2">
                    <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Quick Apply from Task Group Library
                    </Label>
                    <div className="flex flex-wrap gap-2">
                      {taskGroups.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          disabled={isLocked}
                          onClick={() => applyTaskGroup(g)}
                          className={cn(
                            "px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all",
                            taskGroupIds.includes(g.id)
                              ? "border-teal-500 bg-teal-500/10 text-teal-700 dark:text-teal-300"
                              : "border-border bg-muted/40 hover:border-teal-500/40",
                            isLocked && "opacity-60 cursor-not-allowed"
                          )}
                        >
                          <Sparkles className="h-3 w-3 text-teal-500" />
                          <span>{g.name}</span>
                          <span className="text-[10px] opacity-70">
                            ({g.metadata?.tasks?.length || 0})
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Selected Tasks Chips */}
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Assigned Tasks ({selectedTasks.length})
                  </Label>
                  <div className="min-h-[52px] max-h-[120px] overflow-y-auto p-2.5 rounded-2xl border border-border bg-muted/20 flex flex-wrap gap-1.5">
                    {selectedTasks.length === 0 ? (
                      <span className="text-xs text-muted-foreground self-center px-1">
                        No tasks selected yet. Pick from a Task Group above or select tasks below.
                      </span>
                    ) : (
                      selectedTasks.map((t) => (
                        <Badge
                          key={t.code}
                          variant="secondary"
                          className="rounded-xl pl-2.5 pr-1.5 py-1 text-xs font-semibold gap-1.5 bg-background border border-border"
                        >
                          <span className="font-mono text-[11px]">{t.code}</span>
                          <span className="text-muted-foreground font-normal truncate max-w-[150px]">
                            {t.sname || t.name}
                          </span>
                          {!isLocked && (
                            <button
                              type="button"
                              onClick={() => removeTask(t.code)}
                              className="rounded p-0.5 hover:bg-rose-500/10 hover:text-rose-500"
                              title="Remove task from plan"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>

                {/* Individual Task Picker */}
                {!isLocked && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1 bg-muted p-1 rounded-xl w-fit">
                          {(["ALL", "ROV", "DIVING"] as const).map((tab) => (
                            <button
                              key={tab}
                              type="button"
                              onClick={() => setTaskTab(tab)}
                              className={cn(
                                "px-3 py-1 rounded-lg text-[11px] font-bold transition-all",
                                taskTab === tab
                                  ? "bg-background text-foreground shadow-sm"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              {tab}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1 bg-muted p-1 rounded-xl w-fit">
                          {(
                            [
                              { id: "AUTO", label: "Auto" },
                              { id: "ALL", label: "All Types" },
                              { id: "PLATFORM", label: "Platform" },
                              { id: "PIPELINE", label: "Pipeline" },
                            ] as const
                          ).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setTaskStructureFilter(st.id)}
                              className={cn(
                                "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all",
                                taskStructureFilter === st.id
                                  ? "bg-background text-foreground shadow-sm"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="relative w-full sm:w-64">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          placeholder="Search individual tasks..."
                          value={taskSearch}
                          onChange={(e) => setTaskSearch(e.target.value)}
                          className="pl-8 h-8 rounded-xl text-xs"
                        />
                      </div>
                    </div>

                    <div className="border border-border rounded-2xl overflow-y-auto h-[200px] p-2 grid grid-cols-1 md:grid-cols-2 gap-1.5 bg-muted/10">
                      {typesLoading ? (
                        <div className="col-span-2 py-8 text-center text-xs text-muted-foreground">
                          Loading inspection tasks...
                        </div>
                      ) : filteredInspectionTypes.length === 0 ? (
                        <div className="col-span-2 py-8 text-center text-xs text-muted-foreground">
                          No matching inspection tasks.
                        </div>
                      ) : (
                        filteredInspectionTypes.map((insp) => {
                          const checked = selectedTasks.some((t) => t.code === insp.code);
                          return (
                            <button
                              key={insp.id || insp.code}
                              type="button"
                              onClick={() => toggleTask(insp)}
                              className={cn(
                                "flex items-center justify-between px-3 py-2 rounded-xl text-left transition-all text-xs",
                                checked
                                  ? "bg-blue-500/10 border border-blue-500/40"
                                  : "hover:bg-muted/60 border border-transparent"
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <div
                                  className={cn(
                                    "h-4 w-4 rounded flex items-center justify-center border shrink-0",
                                    checked
                                      ? "bg-blue-600 border-blue-600 text-white"
                                      : "border-muted-foreground/40"
                                  )}
                                >
                                  {checked && <Check className="h-3 w-3" />}
                                </div>
                                <span className="font-mono font-bold text-[11px] shrink-0">
                                  {insp.code}
                                </span>
                                <span className="truncate text-muted-foreground">
                                  {insp.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0 ml-2">
                                {isRovTask(insp) && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
                                    ROV
                                  </span>
                                )}
                                {isDivingTask(insp) && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                    DIVING
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Structures Involved */}
            <Card className="rounded-3xl border-border shadow-sm">
              <CardHeader className="pb-4 border-b border-border">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                      <Package className="h-4 w-4 text-blue-500" />
                      Structures Involved ({selectedStructures.length})
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Assign platforms or pipelines covered by this inspection plan.
                    </p>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                {/* Selected Structures */}
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Assigned Structures ({selectedStructures.length})
                  </Label>
                  <div className="min-h-[52px] max-h-[120px] overflow-y-auto p-2.5 rounded-2xl border border-border bg-muted/20 flex flex-wrap gap-2">
                    {selectedStructures.length === 0 ? (
                      <span className="text-xs text-muted-foreground self-center px-1">
                        No structures assigned yet. Add structures from the fleet list below.
                      </span>
                    ) : (
                      selectedStructures.map((s, idx) => (
                        <div
                          key={`${s.title}-${idx}`}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-background border border-border text-xs font-semibold"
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
                          {!isLocked && (
                            <button
                              type="button"
                              onClick={() => removeStructure(s.title)}
                              className="rounded p-0.5 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10"
                              title="Remove structure from plan"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Component Types per Structure (when tasktype === "COMPONENT") */}
                {tasktype === "COMPONENT" && selectedStructures.length > 0 && (
                  <div className="space-y-3 pt-1">
                    <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Component Types by Structure
                    </Label>
                    <div className="space-y-2.5">
                      {selectedStructures.map((s) => {
                        const structKey = `${s.structureType}-${s.id || s.title}`;
                        const selectedIds = compTypesByStruct[structKey] || [];
                        const eligibleComps = (compTypesLib?.data || []).filter((c: any) => {
                          if (s.structureType === "PLATFORM") return c.plat === 1;
                          if (s.structureType === "PIPELINE") return c.pipe === 1;
                          return true;
                        });

                        return (
                          <div
                            key={structKey}
                            className="p-3 rounded-2xl border border-border bg-muted/20 space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2 text-xs font-bold">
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
                              </div>
                              <span className="text-[11px] text-muted-foreground font-semibold">
                                {selectedIds.length} selected
                              </span>
                            </div>

                            {eligibleComps.length === 0 ? (
                              <p className="text-[11px] text-muted-foreground italic">
                                No component types available for {s.structureType}.
                              </p>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {eligibleComps.map((c: any) => {
                                  const idVal = String(c.id);
                                  const isSelected = selectedIds.includes(idVal);
                                  return (
                                    <button
                                      key={idVal}
                                      type="button"
                                      disabled={isLocked}
                                      onClick={() => toggleCompType(structKey, idVal)}
                                      className={cn(
                                        "px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all",
                                        isSelected
                                          ? "bg-indigo-600 text-white border-indigo-600"
                                          : "bg-background border-border text-muted-foreground hover:text-foreground",
                                        isLocked && "opacity-60 cursor-not-allowed"
                                      )}
                                    >
                                      {c.name}
                                    </button>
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

                {/* Fleet Picker */}
                {!isLocked && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-1 bg-muted p-1 rounded-xl w-fit">
                        {(["ALL", "PLATFORM", "PIPELINE"] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setStructureTypeFilter(t)}
                            className={cn(
                              "px-3 py-1 rounded-lg text-[11px] font-bold transition-all",
                              structureTypeFilter === t
                                ? "bg-background text-foreground shadow-sm"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                      <div className="relative w-full sm:w-64">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          placeholder="Search platforms & pipelines..."
                          value={structureSearch}
                          onChange={(e) => setStructureSearch(e.target.value)}
                          className="pl-8 h-8 rounded-xl text-xs"
                        />
                      </div>
                    </div>

                    <div className="border border-border rounded-2xl overflow-y-auto max-h-[260px]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-muted/90 backdrop-blur text-muted-foreground font-bold text-[10px] uppercase tracking-wider border-b border-border z-10">
                          <tr>
                            <th className="px-4 py-2.5">Structure</th>
                            <th className="px-4 py-2.5">Field</th>
                            <th className="px-4 py-2.5">Type</th>
                            <th className="px-4 py-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {platLoading || pipeLoading ? (
                            <tr>
                              <td
                                colSpan={4}
                                className="px-4 py-8 text-center text-muted-foreground"
                              >
                                Loading fleet structures...
                              </td>
                            </tr>
                          ) : availableStructures.length === 0 ? (
                            <tr>
                              <td
                                colSpan={4}
                                className="px-4 py-8 text-center text-muted-foreground"
                              >
                                No matching structures found.
                              </td>
                            </tr>
                          ) : (
                            availableStructures.map((s, idx) => {
                              const alreadyAdded = selectedStructures.some(
                                (x) => x.title === s.title
                              );
                              return (
                                <tr
                                  key={`${s.structureType}-${s.title}-${idx}`}
                                  className="hover:bg-muted/40 transition-colors"
                                >
                                  <td className="px-4 py-2.5 font-semibold">
                                    {s.title}
                                  </td>
                                  <td className="px-4 py-2.5 text-muted-foreground">
                                    {s.fieldName || "—"}
                                  </td>
                                  <td className="px-4 py-2.5">
                                    <span
                                      className={cn(
                                        "px-2 py-0.5 rounded text-[10px] font-bold",
                                        s.structureType === "PLATFORM"
                                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                          : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                                      )}
                                    >
                                      {s.structureType}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2.5 text-right">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={alreadyAdded ? "secondary" : "ghost"}
                                      disabled={alreadyAdded}
                                      onClick={() => addStructure(s)}
                                      className="h-7 rounded-lg text-[11px] font-semibold gap-1"
                                    >
                                      {alreadyAdded ? (
                                        <>
                                          <Check className="h-3 w-3" />
                                          Added
                                        </>
                                      ) : (
                                        <>
                                          <Plus className="h-3 w-3" />
                                          Add
                                        </>
                                      )}
                                    </Button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                      {!platLoading && !pipeLoading && (
                        <div className="px-4">
                          <ScrollSentinel
                            hasNextPage={platHasNextPage || pipeHasNextPage}
                            isFetchingNextPage={platFetchingNextPage || pipeFetchingNextPage}
                            onLoadMore={() => {
                              if (platHasNextPage) fetchNextPlatforms();
                              if (pipeHasNextPage) fetchNextPipelines();
                            }}
                            loadedCount={availableStructures.length}
                            totalItems={null}
                            hideWhenDone={true}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <TaskGroupLibraryDialog
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        onSelectGroup={applyTaskGroup}
        onLibraryChanged={() => mutateGroups()}
      />

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        onConfirm={handleDelete}
        loading={isDeleting}
        title="Delete Inspection Plan"
        description={`Are you sure you want to permanently delete "${name}"?`}
      />
    </div>
  );
}
