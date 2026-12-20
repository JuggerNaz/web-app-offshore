"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/utils/utils";
import {
  InspectionMode,
  PlannedTask,
  TaskGroupRecord,
  isDivingTask,
  isInspectionTaskActive,
  isInspectionTaskForStructureType,
  isInspectionTaskInScope,
  isRovTask,
} from "@/utils/planning-types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  BookOpen,
  Check,
  Edit2,
  Layers,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Waves,
  X,
  Zap,
  Anchor,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface TaskGroupLibraryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectGroup?: (group: TaskGroupRecord) => void;
  onLibraryChanged?: () => void;
}

export function TaskGroupLibraryDialog({
  open,
  onOpenChange,
  onSelectGroup,
  onLibraryChanged,
}: TaskGroupLibraryDialogProps) {
  const { data: groupsRes, mutate: mutateGroups, isLoading: groupsLoading } = useSWR(
    open ? "/api/inspection-planning?recordType=TASK_GROUP&pageSize=200" : null,
    fetcher
  );
  const { data: inspTypesRes, isLoading: typesLoading } = useSWR(
    open ? "/api/inspection-type?pageSize=1000&active_only=true" : null,
    fetcher
  );

  const taskGroups: TaskGroupRecord[] = useMemo(() => groupsRes?.data || [], [groupsRes]);
  const allInspectionTypes: any[] = useMemo(() => inspTypesRes?.data || [], [inspTypesRes]);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<InspectionMode>("ROV");
  const [topside, setTopside] = useState(false);
  const [subsea, setSubsea] = useState(true);
  const [selectedTasks, setSelectedTasks] = useState<PlannedTask[]>([]);

  const [groupSearch, setGroupSearch] = useState("");
  const [taskSearch, setTaskSearch] = useState("");
  const [taskTab, setTaskTab] = useState<"ALL" | "ROV" | "DIVING">("ROV");
  const [taskStructureFilter, setTaskStructureFilter] = useState<
    "ALL" | "PLATFORM" | "PIPELINE"
  >("ALL");
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setMode("ROV");
    setTaskTab("ROV");
    setTopside(false);
    setSubsea(true);
    setSelectedTasks([]);
  };

  const loadGroupIntoForm = (group: TaskGroupRecord) => {
    setEditingId(group.id);
    setName(group.name || "");
    setDescription(group.metadata?.description || "");
    const gMode: InspectionMode = group.metadata?.inspectionMode || "ROV";
    setMode(gMode);
    setTaskTab(gMode === "BOTH" ? "ALL" : gMode);
    setTopside(Boolean(group.metadata?.scope?.topside));
    setSubsea(group.metadata?.scope?.subsea !== false);
    setSelectedTasks(group.metadata?.tasks || []);
  };

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return taskGroups;
    return taskGroups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.metadata?.description || "").toLowerCase().includes(q)
    );
  }, [taskGroups, groupSearch]);

  const filteredInspectionTypes = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return allInspectionTypes.filter((insp) => {
      if (!isInspectionTaskActive(insp)) return false;
      if (!isInspectionTaskInScope(insp, topside, subsea)) return false;
      if (!isInspectionTaskForStructureType(insp, taskStructureFilter)) return false;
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
  }, [allInspectionTypes, taskSearch, taskTab, topside, subsea, taskStructureFilter]);

  const toggleTask = (insp: any) => {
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

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Please enter a Task Group name");
      return;
    }
    if (selectedTasks.length === 0) {
      toast.error("Please select at least one inspection task for this group");
      return;
    }

    setIsSaving(true);
    try {
      await fetcher("/api/inspection-planning", {
        method: "POST",
        body: JSON.stringify({
          id: editingId,
          name: name.trim(),
          metadata: {
            recordType: "TASK_GROUP",
            description: description.trim(),
            inspectionMode: mode,
            scope: { topside, subsea },
            tasks: selectedTasks,
          },
        }),
      });
      toast.success(editingId ? "Task group updated" : "Task group saved to library");
      await mutateGroups();
      onLibraryChanged?.();
      resetForm();
    } catch (err: any) {
      toast.error(err?.message || "Failed to save task group");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    try {
      await fetcher(`/api/inspection-planning?id=${id}`, { method: "DELETE" });
      toast.success("Task group removed from library");
      if (editingId === id) resetForm();
      await mutateGroups();
      onLibraryChanged?.();
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete task group");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[95vw] p-0 overflow-hidden rounded-3xl border-border bg-background text-foreground shadow-2xl">
        <DialogHeader className="px-6 py-5 border-b border-border bg-muted/40">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-teal-600/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                <BookOpen className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold tracking-tight">
                  Inspection Task Group Library
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Club ROV and Diving inspection tasks into reusable presets for fast planning.
                </DialogDescription>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={resetForm}
              className="rounded-xl gap-1.5 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              New Group
            </Button>
          </div>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-12 max-h-[76vh]">
          {/* Left Pane: Saved Task Groups */}
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-border flex flex-col bg-muted/20">
            <div className="p-4 border-b border-border">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search saved task groups..."
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                  className="pl-9 h-9 rounded-xl bg-background text-xs"
                />
              </div>
            </div>
            <ScrollArea className="flex-1 h-[280px] lg:h-[520px] p-3">
              <div className="space-y-2">
                {groupsLoading ? (
                  <div className="py-12 text-center text-xs text-muted-foreground">
                    Loading task groups...
                  </div>
                ) : filteredGroups.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-2">
                    <Layers className="h-8 w-8 mx-auto text-muted-foreground/40" />
                    <p className="text-xs font-medium text-muted-foreground">
                      No task groups in library yet.
                    </p>
                    <p className="text-[11px] text-muted-foreground/70">
                      Create one on the right to club inspection tasks together.
                    </p>
                  </div>
                ) : (
                  filteredGroups.map((group) => {
                    const isEditing = editingId === group.id;
                    const gMode = group.metadata?.inspectionMode || "ROV";
                    const tasks = group.metadata?.tasks || [];
                    return (
                      <div
                        key={group.id}
                        className={cn(
                          "p-3.5 rounded-2xl border transition-all bg-card",
                          isEditing
                            ? "border-teal-500 ring-1 ring-teal-500/30 shadow-sm"
                            : "border-border hover:border-teal-500/40"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-sm truncate">
                                {group.name}
                              </span>
                              <Badge
                                variant="secondary"
                                className={cn(
                                  "text-[10px] font-bold px-2 py-0",
                                  gMode === "ROV"
                                    ? "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                                    : gMode === "DIVING"
                                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                    : "bg-teal-500/10 text-teal-600 dark:text-teal-400"
                                )}
                              >
                                {gMode}
                              </Badge>
                            </div>
                            {group.metadata?.description && (
                              <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2">
                                {group.metadata.description}
                              </p>
                            )}
                            <div className="flex flex-wrap gap-1 mt-2">
                              {tasks.slice(0, 4).map((t) => (
                                <span
                                  key={t.code}
                                  className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground"
                                >
                                  {t.code}
                                </span>
                              ))}
                              {tasks.length > 4 && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                  +{tasks.length - 4} more
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 rounded-lg"
                              onClick={() => loadGroupIntoForm(group)}
                              title="Edit Task Group"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={deletingId === group.id}
                              className="h-7 w-7 rounded-lg text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                              onClick={() => handleDelete(group.id)}
                              title="Delete Task Group"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>

                        {onSelectGroup && (
                          <div className="mt-3 pt-2.5 border-t border-border/60 flex justify-end">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="h-7 rounded-lg text-[11px] font-semibold gap-1.5 bg-teal-600/10 text-teal-700 dark:text-teal-300 hover:bg-teal-600/20"
                              onClick={() => {
                                onSelectGroup(group);
                                onOpenChange(false);
                              }}
                            >
                              <Sparkles className="h-3 w-3" />
                              Use in Plan
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </ScrollArea>
          </div>

          {/* Right Pane: Create / Edit Task Group */}
          <div className="lg:col-span-7 flex flex-col p-5 overflow-y-auto max-h-[580px] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingId ? "Edit Task Group" : "Create New Task Group"}
              </h3>
              {editingId && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={resetForm}
                  className="h-7 text-xs"
                >
                  Cancel Edit
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Group Name *</Label>
                <Input
                  placeholder="e.g. Annual ROV Jacket Package"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Deployment Mode</Label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["ROV", "DIVING", "BOTH"] as InspectionMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setMode(m);
                        setTaskTab(m === "BOTH" ? "ALL" : m);
                      }}
                      className={cn(
                        "h-9 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition-all",
                        mode === m
                          ? "border-teal-500 bg-teal-500/10 text-teal-600 dark:text-teal-400"
                          : "border-border text-muted-foreground hover:bg-muted/50"
                      )}
                    >
                      {m === "ROV" && <Zap className="h-3 w-3" />}
                      {m === "DIVING" && <Anchor className="h-3 w-3" />}
                      {m === "BOTH" && <Layers className="h-3 w-3" />}
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Description</Label>
                <Input
                  placeholder="Optional scope notes..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Zone Scope</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTopside(!topside)}
                    className={cn(
                      "h-9 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all",
                      topside
                        ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                        : "border-border text-muted-foreground"
                    )}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Topside
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubsea(!subsea)}
                    className={cn(
                      "h-9 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all",
                      subsea
                        ? "border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                        : "border-border text-muted-foreground"
                    )}
                  >
                    <Waves className="h-3.5 w-3.5" />
                    Subsea
                  </button>
                </div>
              </div>
            </div>

            {/* Selected Tasks */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  Selected Tasks ({selectedTasks.length})
                </Label>
                {selectedTasks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTasks([])}
                    className="text-[11px] text-rose-500 hover:underline font-medium"
                  >
                    Clear all
                  </button>
                )}
              </div>
              <div className="min-h-[44px] max-h-[84px] overflow-y-auto p-2 rounded-xl border border-border bg-muted/30 flex flex-wrap gap-1.5">
                {selectedTasks.length === 0 ? (
                  <span className="text-[11px] text-muted-foreground self-center px-1">
                    Click inspection tasks below to club them into this group.
                  </span>
                ) : (
                  selectedTasks.map((t) => (
                    <Badge
                      key={t.code}
                      variant="secondary"
                      className="rounded-lg pl-2 pr-1 py-1 text-[11px] font-semibold gap-1 bg-background border border-border"
                    >
                      <span>{t.code}</span>
                      <span className="text-muted-foreground font-normal truncate max-w-[120px]">
                        {t.sname || t.name}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedTasks((prev) => prev.filter((x) => x.code !== t.code))
                        }
                        className="ml-0.5 rounded hover:bg-muted p-0.5"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))
                )}
              </div>
            </div>

            {/* Available Inspection Tasks */}
            <div className="space-y-2 flex-1 flex flex-col min-h-0">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center gap-1 bg-muted p-1 rounded-xl w-fit">
                    {(["ALL", "ROV", "DIVING"] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setTaskTab(tab)}
                        className={cn(
                          "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all",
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
                          "px-2 py-1 rounded-lg text-[11px] font-bold transition-all",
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
                <div className="relative flex-1 sm:max-w-[220px]">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Filter tasks..."
                    value={taskSearch}
                    onChange={(e) => setTaskSearch(e.target.value)}
                    className="pl-8 h-8 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="border border-border rounded-2xl overflow-y-auto h-[180px] p-2 space-y-1 bg-muted/10">
                {typesLoading ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    Loading inspection tasks...
                  </div>
                ) : filteredInspectionTypes.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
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
                          "w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-all text-xs",
                          checked
                            ? "bg-teal-500/10 border border-teal-500/40 text-foreground"
                            : "hover:bg-muted/60 border border-transparent"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={cn(
                              "h-4 w-4 rounded flex items-center justify-center border shrink-0",
                              checked
                                ? "bg-teal-600 border-teal-600 text-white"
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

            <div className="pt-2 flex justify-end gap-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="rounded-xl h-9 text-xs"
              >
                Close
              </Button>
              <Button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="rounded-xl h-9 px-5 text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white"
              >
                {isSaving
                  ? "Saving..."
                  : editingId
                  ? "Update Task Group"
                  : "Save to Library"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
