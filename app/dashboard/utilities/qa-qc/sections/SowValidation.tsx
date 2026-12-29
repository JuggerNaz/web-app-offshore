"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  ClipboardCheck,
  Search,
  RefreshCw,
  Plus,
  Trash2,
  Edit3,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  validateSowAndTasks,
  SowValidationIssue,
  SowIssueType,
} from "@/utils/qaqc-sow-validation";
import { QaqcSectionProps, stripRecordIds } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";
import {
  FilterClauseBanner,
  FilterClauseItem,
  FilterClauseToggleButton,
} from "../components/FilterClauseHelp";

const SOW_ISSUE_OPTIONS: SowIssueType[] = [
  "SOW Status Mismatch",
  "Missing from SOW",
  "Completed SOW Without Records",
  "Pending SOW Task (No Record)",
  "Missing QID / SOW Info",
];

const SOW_ISSUE_CLAUSES: FilterClauseItem[] = [
  {
    key: "SOW Status Mismatch",
    label: "SOW Status Mismatch",
    clause: "Inspection records exist, but u_sow_items status, count, or last_inspection_date does not match the actual records (completed / incomplete / anomaly).",
  },
  {
    key: "Missing from SOW",
    label: "Missing from SOW",
    clause: "Inspection record(s) exist for a component & task under this report, but no matching item exists in u_sow_items.",
  },
  {
    key: "Completed SOW Without Records",
    label: "Completed SOW Without Records",
    clause: "SOW item is marked completed / incomplete / anomaly (or count > 0), but 0 matching inspection records exist.",
  },
  {
    key: "Pending SOW Task (No Record)",
    label: "Pending SOW Task (No Record)",
    clause: "Task is assigned in u_sow_items with status 'pending' and has 0 inspection records recorded yet.",
  },
  {
    key: "Missing QID / SOW Info",
    label: "Missing QID / SOW Info",
    clause: "SOW item is missing component_qid or status in u_sow_items.",
  },
];

function getStatusBadgeStyle(status: string) {
  const s = String(status || "").toLowerCase();
  if (s === "completed") return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300";
  if (s === "anomaly") return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300";
  if (s === "incomplete") return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300";
  if (s === "not in sow") return "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300";
  return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300";
}

export default function SowValidationSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [issues, setIssues] = useState<SowValidationIssue[]>([]);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [issueFilter, setIssueFilter] = useState<"ALL" | SowIssueType>("ALL");
  const [showRules, setShowRules] = useState(false);
  const [sortConfig, setSortConfig] = useState<SortState<"qid" | "task" | "sow" | "insp" | "type"> | null>({
    key: "qid",
    direction: "asc",
  });

  const [reviewIssue, setReviewIssue] = useState<SowValidationIssue | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const [isBulkSyncing, setIsBulkSyncing] = useState(false);

  const supabase = createClient();

  useEffect(() => {
    if (sowId) {
      fetchAndValidate();
    }
  }, [sowId, reportNo, jobpackId, structureId]);

  const fetchAndValidate = async () => {
    setLoading(true);
    const cleanStructId = String(structureId).replace(/^(platform|pipeline)-/, "").trim();
    try {
      const [sowItemsRes, inspRes, compRes] = await Promise.all([
        supabase
          .from("u_sow_items")
          .select("*")
          .eq("sow_id", Number(sowId)),

        supabase
          .from("insp_records")
          .select(`
            insp_id,
            component_id,
            inspection_type_id,
            inspection_type_code,
            status,
            has_anomaly,
            description,
            inspection_date,
            inspection_data,
            rov_job_id,
            dive_job_id,
            inspection_type:inspection_type_id (id, name, code),
            component:component_id (id, q_id, code)
          `)
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId)
          .eq("sow_report_no", reportNo),

        fetch(`/api/structure-components?structure_id=${cleanStructId}`)
          .then((r) => (r.ok ? r.json() : { data: [] }))
          .catch(() => ({ data: [] })),
      ]);

      if (sowItemsRes.error) throw sowItemsRes.error;
      if (inspRes.error) throw inspRes.error;

      const rawComps = Array.isArray(compRes?.data) ? compRes.data : [];
      const detected = validateSowAndTasks({
        sowItems: sowItemsRes.data || [],
        records: inspRes.data || [],
        components: rawComps,
        reportNo,
      });

      setIssues(detected);
      onCountChange?.("sow_validation", detected.length);
    } catch (err) {
      console.error("Error validating SOW & tasks:", err);
      toast.error("Failed to validate SOW data");
    } finally {
      setLoading(false);
    }
  };

  const recalculateParentSowTotals = async () => {
    const { data: items } = await supabase
      .from("u_sow_items")
      .select("status")
      .eq("sow_id", Number(sowId));

    const list = items || [];
    const total = list.length;
    const completed = list.filter((i: any) => String(i.status || "").toLowerCase() === "completed").length;
    const incomplete = list.filter((i: any) => {
      const st = String(i.status || "").toLowerCase();
      return st === "incomplete" || st === "anomaly";
    }).length;
    const pending = list.filter((i: any) => String(i.status || "pending").toLowerCase() === "pending").length;

    await supabase
      .from("u_sow")
      .update({
        total_items: total,
        completed_items: completed,
        incomplete_items: incomplete,
        pending_items: pending,
        updated_at: new Date().toISOString(),
      })
      .eq("id", Number(sowId));
  };

  const handleSyncSowItem = async (iss: SowValidationIssue) => {
    if (!iss.sowItemId) return;
    setIsMutating(true);
    try {
      const updatePayload: Record<string, any> = {
        status: iss.expectedStatus,
        inspection_count: iss.actualCount,
        last_inspection_date: iss.actualLastDate,
        updated_at: new Date().toISOString(),
      };
      if (iss.componentInfo?.q_id && (!iss.sowItem?.component_qid || iss.issueType === "Missing QID / SOW Info")) {
        updatePayload.component_qid = iss.componentInfo.q_id;
        updatePayload.component_type = iss.componentInfo.code || iss.sowItem?.component_type || null;
      }

      const { error } = await supabase
        .from("u_sow_items")
        .update(updatePayload)
        .eq("id", iss.sowItemId);
      if (error) throw error;

      await recalculateParentSowTotals();
      toast.success(`Synced SOW item for ${iss.componentQid} (${iss.inspectionCode}) → ${iss.expectedStatus}`);
      setReviewIssue(null);
      fetchAndValidate();
    } catch (err: any) {
      toast.error(err?.message || "Failed to sync SOW item");
    } finally {
      setIsMutating(false);
    }
  };

  const handleAddToSow = async (iss: SowValidationIssue) => {
    if (!iss.componentId || iss.matchedRecords.length === 0) return;
    setIsMutating(true);
    try {
      const sample = iss.matchedRecords[0];
      const inspTypeId = sample.inspection_type_id || sample.inspection_type?.id;
      if (!inspTypeId) {
        toast.error("Cannot add to SOW: missing inspection_type_id on record");
        return;
      }

      const { error } = await supabase.from("u_sow_items").insert({
        sow_id: Number(sowId),
        component_id: iss.componentId,
        component_qid: iss.componentQid,
        component_type: iss.componentInfo?.code || sample.component?.code || null,
        inspection_type_id: inspTypeId,
        inspection_code: iss.inspectionCode,
        inspection_name: iss.inspectionName || iss.inspectionCode,
        report_number: reportNo || null,
        status: iss.expectedStatus,
        inspection_count: iss.actualCount,
        last_inspection_date: iss.actualLastDate,
      });
      if (error) throw error;

      await recalculateParentSowTotals();
      toast.success(`Added ${iss.componentQid} (${iss.inspectionCode}) to SOW`);
      setReviewIssue(null);
      fetchAndValidate();
    } catch (err: any) {
      toast.error(err?.message || "Failed to add task to SOW");
    } finally {
      setIsMutating(false);
    }
  };

  const handleResetToPending = async (iss: SowValidationIssue) => {
    if (!iss.sowItemId) return;
    setIsMutating(true);
    try {
      const { error } = await supabase
        .from("u_sow_items")
        .update({
          status: "pending",
          inspection_count: 0,
          last_inspection_date: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", iss.sowItemId);
      if (error) throw error;

      await recalculateParentSowTotals();
      toast.success(`Reset ${iss.componentQid} (${iss.inspectionCode}) SOW status to pending`);
      setReviewIssue(null);
      fetchAndValidate();
    } catch (err: any) {
      toast.error(err?.message || "Failed to reset SOW item");
    } finally {
      setIsMutating(false);
    }
  };

  const handleRemoveFromSow = async (iss: SowValidationIssue) => {
    if (!iss.sowItemId) return;
    setIsMutating(true);
    try {
      const { error } = await supabase
        .from("u_sow_items")
        .delete()
        .eq("id", iss.sowItemId);
      if (error) throw error;

      await recalculateParentSowTotals();
      toast.success(`Removed ${iss.componentQid} (${iss.inspectionCode}) from SOW`);
      setReviewIssue(null);
      fetchAndValidate();
    } catch (err: any) {
      toast.error(err?.message || "Failed to remove SOW item");
    } finally {
      setIsMutating(false);
    }
  };

  const mismatchCount = useMemo(
    () => issues.filter((i) => i.issueType === "SOW Status Mismatch" || i.issueType === "Missing QID / SOW Info").length,
    [issues]
  );

  const handleBulkSyncMismatches = async () => {
    const targets = issues.filter(
      (i) => (i.issueType === "SOW Status Mismatch" || i.issueType === "Missing QID / SOW Info") && i.sowItemId
    );
    if (targets.length === 0) return;

    setIsBulkSyncing(true);
    try {
      for (const iss of targets) {
        const payload: Record<string, any> = {
          status: iss.expectedStatus,
          inspection_count: iss.actualCount,
          last_inspection_date: iss.actualLastDate,
          updated_at: new Date().toISOString(),
        };
        if (iss.componentInfo?.q_id && (!iss.sowItem?.component_qid || iss.issueType === "Missing QID / SOW Info")) {
          payload.component_qid = iss.componentInfo.q_id;
          payload.component_type = iss.componentInfo.code || iss.sowItem?.component_type || null;
        }
        const { error: updErr } = await supabase.from("u_sow_items").update(payload).eq("id", iss.sowItemId);
        if (updErr) throw updErr;
      }
      await recalculateParentSowTotals();
      toast.success(`Synced ${targets.length} SOW item(s) to match inspection records`);
      fetchAndValidate();
    } catch (err: any) {
      toast.error(err?.message || "Bulk SOW sync failed");
    } finally {
      setIsBulkSyncing(false);
    }
  };

  const filteredIssues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = issues.filter((iss) => {
      if (issueFilter !== "ALL" && iss.issueType !== issueFilter) return false;
      if (!q) return true;
      return (
        iss.componentQid.toLowerCase().includes(q) ||
        iss.inspectionCode.toLowerCase().includes(q) ||
        iss.inspectionName.toLowerCase().includes(q) ||
        iss.sowStatus.toLowerCase().includes(q) ||
        iss.expectedStatus.toLowerCase().includes(q) ||
        stripRecordIds(iss.details).toLowerCase().includes(q)
      );
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "qid") return compareValues(a.componentQid, b.componentQid, sortConfig.direction);
      if (sortConfig.key === "task") return compareValues(a.inspectionCode, b.inspectionCode, sortConfig.direction);
      if (sortConfig.key === "sow") return compareValues(a.sowStatus, b.sowStatus, sortConfig.direction);
      if (sortConfig.key === "insp") return compareValues(a.expectedStatus, b.expectedStatus, sortConfig.direction);
      return compareValues(a.issueType, b.issueType, sortConfig.direction);
    });
  }, [issues, searchTerm, issueFilter, sortConfig]);

  return (
    <>
      <QaqcSectionShell
        title="Inspection Task & SOW Validation"
        description="Cross-checks assigned QIDs and tasks in the Scope of Work (SOW) against actual inspection records to detect status mismatches, missing records, or unassigned tasks."
        icon={<ClipboardCheck className="h-4 w-4 text-rose-600 dark:text-rose-400" />}
        badgeText={`${issues.length} ${issues.length === 1 ? "Issue" : "Issues"}`}
        badgeTone="rose"
        filteredCount={filteredIssues.length}
        totalCount={issues.length}
        loading={loading}
        loadingText="Cross-checking SOW items against inspection records..."
        isEmpty={issues.length === 0}
        emptyTitle="SOW & Tasks Synchronized"
        emptyDescription="All SOW items, QIDs, task statuses, and inspection records match."
        headerActions={
          mismatchCount > 0 ? (
            <Button
              size="sm"
              variant="outline"
              disabled={isBulkSyncing}
              onClick={handleBulkSyncMismatches}
              className="h-8 rounded-lg text-xs font-bold gap-1.5 border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:border-emerald-800 dark:text-emerald-300 dark:bg-emerald-950/40"
            >
              {isBulkSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Sync {mismatchCount} Outdated SOW Status(es)
            </Button>
          ) : undefined
        }
        toolbar={
          issues.length > 0 ? (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    placeholder="Search QID, task code, status, or details..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Select value={issueFilter} onValueChange={(v) => setIssueFilter(v as any)}>
                    <SelectTrigger className="h-7.5 w-[240px] text-xs rounded-lg bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                      <SelectValue placeholder="All Issue Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Issue Types</SelectItem>
                      {SOW_ISSUE_OPTIONS.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <FilterClauseToggleButton showAll={showRules} onToggle={() => setShowRules((v) => !v)} />
                </div>
              </div>
              <FilterClauseBanner activeKey={issueFilter} clauses={SOW_ISSUE_CLAUSES} showAll={showRules} />
            </div>
          ) : undefined
        }
      >
        <ScrollArea className="h-[520px]">
          <Table>
            <TableHeader className="bg-slate-50/90 dark:bg-slate-800/60 sticky top-0 z-10">
              <TableRow>
                <SortableTableHead
                  label="Component QID"
                  sortKey="qid"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Task"
                  sortKey="task"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="SOW Status"
                  sortKey="sow"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Actual Records"
                  sortKey="insp"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Issue & Details"
                  sortKey="type"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <TableHead className="text-xs font-bold text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredIssues.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-xs text-slate-400">
                    No SOW validation issues match your filter.
                  </TableCell>
                </TableRow>
              ) : (
                filteredIssues.map((iss) => (
                  <TableRow key={iss.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <TableCell className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                      {iss.componentQid}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                          {iss.inspectionCode}
                        </span>
                        <span className="text-[10px] text-slate-400 truncate max-w-[160px]">
                          {iss.inspectionName}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <Badge variant="outline" className={cn("w-fit text-[10px] font-bold uppercase", getStatusBadgeStyle(iss.sowStatus))}>
                          {iss.sowStatus}
                        </Badge>
                        {iss.sowItemId && (
                          <span className="text-[10px] font-mono text-slate-400">
                            Cnt: {iss.sowCount} {iss.sowLastDate ? `• ${iss.sowLastDate}` : ""}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-0.5">
                        <Badge variant="outline" className={cn("w-fit text-[10px] font-bold uppercase", getStatusBadgeStyle(iss.expectedStatus))}>
                          {iss.actualCount > 0 ? iss.expectedStatus : "0 records"}
                        </Badge>
                        <span className="text-[10px] font-mono text-slate-400">
                          Cnt: {iss.actualCount} {iss.actualLastDate ? `• ${iss.actualLastDate}` : ""}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[330px]">
                      <Badge
                        variant="outline"
                        className={cn(
                          "mb-1 text-[10px] font-bold",
                          iss.issueType === "Pending SOW Task (No Record)"
                            ? "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300"
                            : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300"
                        )}
                      >
                        {iss.issueType}
                      </Badge>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{iss.details}</p>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setReviewIssue(iss)}
                        className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                      >
                        <Edit3 className="h-3 w-3" /> Inspect / Fix
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      {/* SOW vs Inspection Records Review & Sync Dialog */}
      <Dialog open={!!reviewIssue} onOpenChange={(open) => !open && setReviewIssue(null)}>
        <DialogContent className="sm:max-w-[760px] max-h-[90vh] flex flex-col p-0 rounded-2xl overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <ClipboardCheck className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              <span>
                SOW vs Inspection Records — {reviewIssue?.componentQid} ({reviewIssue?.inspectionCode})
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Compare the Scope of Work item against actual inspection records and apply the appropriate sync action.
            </DialogDescription>
          </DialogHeader>

          {reviewIssue && (
            <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
              <div className="space-y-4">
                {/* Issue Alert */}
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/25 p-3 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">{reviewIssue.issueType}</div>
                    <p className="mt-0.5">{reviewIssue.details}</p>
                  </div>
                </div>

                {/* Side-by-Side Comparison */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1.5 text-xs">
                    <div className="font-bold text-slate-800 dark:text-slate-200">Current SOW Item</div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Status:</span>
                      <Badge variant="outline" className={cn("text-[10px] uppercase", getStatusBadgeStyle(reviewIssue.sowStatus))}>
                        {reviewIssue.sowStatus}
                      </Badge>
                    </div>
                    <div className="flex justify-between font-mono">
                      <span className="text-slate-500">Recorded Count:</span>
                      <span>{reviewIssue.sowCount}</span>
                    </div>
                    <div className="flex justify-between font-mono">
                      <span className="text-slate-500">Last Insp Date:</span>
                      <span>{reviewIssue.sowLastDate || "—"}</span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1.5 text-xs">
                    <div className="font-bold text-slate-800 dark:text-slate-200">Actual Inspection Records</div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Expected Status:</span>
                      <Badge variant="outline" className={cn("text-[10px] uppercase", getStatusBadgeStyle(reviewIssue.expectedStatus))}>
                        {reviewIssue.expectedStatus}
                      </Badge>
                    </div>
                    <div className="flex justify-between font-mono">
                      <span className="text-slate-500">Actual Count:</span>
                      <span>{reviewIssue.actualCount}</span>
                    </div>
                    <div className="flex justify-between font-mono">
                      <span className="text-slate-500">Latest Date:</span>
                      <span>{reviewIssue.actualLastDate || "—"}</span>
                    </div>
                  </div>
                </div>

                {/* Matching Inspection Records List */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
                  <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-xs font-bold text-slate-700 dark:text-slate-200">
                    Matching Inspection Records ({reviewIssue.matchedRecords.length})
                  </div>
                  {reviewIssue.matchedRecords.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No inspection records found for {reviewIssue.componentQid} ({reviewIssue.inspectionCode}) in this report.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {reviewIssue.matchedRecords.map((rec: any) => {
                        const iData = rec.inspection_data || {};
                        const finding =
                          rec.description || iData.findings || iData.finding || iData.observation || iData.component_condition || "—";
                        return (
                          <div key={rec.insp_id} className="p-3 text-xs space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                                  Insp #{rec.insp_id}
                                </span>
                                <InspectionModeBadge rovJobId={rec.rov_job_id} diveJobId={rec.dive_job_id} />
                                <Badge variant="outline" className="text-[10px] font-bold uppercase">
                                  {rec.status || "UNKNOWN"}
                                </Badge>
                                {rec.has_anomaly && (
                                  <Badge className="bg-rose-600 text-white text-[10px]">Anomaly</Badge>
                                )}
                              </div>
                              <span className="font-mono text-[11px] text-slate-500">
                                {rec.inspection_date ? String(rec.inspection_date).slice(0, 10) : "—"}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">{finding}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </ScrollArea>
          )}

          <DialogFooter className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex-wrap gap-2 shrink-0">
            <Button variant="outline" onClick={() => setReviewIssue(null)} disabled={isMutating} className="rounded-xl text-xs">
              Close
            </Button>

            {reviewIssue?.issueType === "Missing from SOW" && (
              <Button
                onClick={() => handleAddToSow(reviewIssue)}
                disabled={isMutating}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 rounded-xl text-xs font-bold"
              >
                {isMutating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Add Task to SOW ({reviewIssue.expectedStatus})
              </Button>
            )}

            {(reviewIssue?.issueType === "SOW Status Mismatch" || reviewIssue?.issueType === "Missing QID / SOW Info") && (
              <Button
                onClick={() => handleSyncSowItem(reviewIssue)}
                disabled={isMutating}
                className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5 rounded-xl text-xs font-bold"
              >
                {isMutating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                Sync SOW to &quot;{reviewIssue.expectedStatus}&quot;
              </Button>
            )}

            {reviewIssue?.issueType === "Completed SOW Without Records" && (
              <Button
                onClick={() => handleResetToPending(reviewIssue)}
                disabled={isMutating}
                className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5 rounded-xl text-xs font-bold"
              >
                {isMutating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                Reset SOW to Pending
              </Button>
            )}

            {reviewIssue?.sowItemId && reviewIssue.matchedRecords.length === 0 && (
              <Button
                variant="outline"
                onClick={() => handleRemoveFromSow(reviewIssue)}
                disabled={isMutating}
                className="border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 gap-1.5 rounded-xl text-xs font-bold"
              >
                {isMutating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Remove from SOW
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
