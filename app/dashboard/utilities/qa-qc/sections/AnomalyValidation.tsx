"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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
  AlertTriangle,
  Search,
  Edit3,
  Save,
  Loader2,
  Copy,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  AnomalyIssueType,
  validateAnomalies,
  deriveStatusFromRefNo,
  applyAmendmentPostfix,
  applyRectificationPostfix,
} from "@/utils/qaqc-anomaly-validation";
import { QaqcSectionProps } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";
import {
  FilterClauseBanner,
  FilterClauseItem,
  FilterClauseToggleButton,
} from "../components/FilterClauseHelp";

const ANOMALY_ISSUE_CLAUSES: FilterClauseItem[] = [
  {
    key: "Missing Ref No",
    label: "Missing Ref No",
    clause: "Anomaly or Finding record has an empty anomaly_ref_no.",
  },
  {
    key: "Duplicate Ref No",
    label: "Duplicate Ref No",
    clause: "Multiple anomaly/finding records share the exact same anomaly_ref_no.",
  },
  {
    key: "Missing Description",
    label: "Missing Description",
    clause: "defect_description is blank or missing.",
  },
  {
    key: "Missing Priority",
    label: "Missing Priority",
    clause: "priority_code / priority is not assigned.",
  },
  {
    key: "Missing Status",
    label: "Missing Status",
    clause: "status field is blank or not derived from reference number.",
  },
  {
    key: "Missing Rectification Remarks",
    label: "Missing Rectification Remarks",
    clause: "Record is marked rectified (or has rectification_date) without rectification_remarks.",
  },
];

const ISSUE_TYPE_OPTIONS: AnomalyIssueType[] = [
  "Missing Ref No",
  "Duplicate Ref No",
  "Missing Description",
  "Missing Priority",
  "Missing Status",
  "Missing Rectification Remarks",
];

const ANOMALY_STATUS_OPTIONS = ["OPEN", "IN PROGRESS", "PENDING", "RECTIFIED", "CLOSED"];

export default function AnomalyValidationSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [issueFilter, setIssueFilter] = useState<"ALL" | AnomalyIssueType>("ALL");
  const [showRules, setShowRules] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | "ANOMALY" | "FINDING">("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<"ref" | "qid" | "priority" | "status" | "issues"> | null>({
    key: "ref",
    direction: "asc",
  });

  // Library lists from u_lib_list
  const [defectCategories, setDefectCategories] = useState<any[]>([]);
  const [defectTypes, setDefectTypes] = useState<any[]>([]);
  const [priorities, setPriorities] = useState<any[]>([]);

  // Fix dialog state
  const [editingRec, setEditingRec] = useState<any>(null);
  const [formState, setFormState] = useState<Record<string, any>>({});
  const [manualRefEdited, setManualRefEdited] = useState(false);
  const [syncHasAnomaly, setSyncHasAnomaly] = useState(true);
  const [syncFindingToDesc, setSyncFindingToDesc] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const supabase = createClient();

  useEffect(() => {
    fetchAnomalyLibraries();
  }, []);

  useEffect(() => {
    if (sowId) {
      fetchAnomalies();
    }
  }, [sowId, reportNo, jobpackId, structureId]);

  const fetchAnomalyLibraries = async () => {
    try {
      const [codRes, typRes, fndRes] = await Promise.all([
        supabase.from("u_lib_list").select("lib_id, lib_desc").eq("lib_code", "AMLY_COD").order("lib_desc"),
        supabase.from("u_lib_list").select("lib_id, lib_desc").eq("lib_code", "AMLY_TYP").order("lib_desc"),
        supabase.from("u_lib_list").select("lib_id, lib_desc").eq("lib_code", "AMLY_FND").order("lib_desc"),
      ]);
      if (codRes.data) setDefectCategories(codRes.data);
      if (typRes.data) setPriorities(typRes.data);
      if (fndRes.data) setDefectTypes(fndRes.data);
    } catch (err) {
      console.warn("Failed to load anomaly library items:", err);
    }
  };

  const fetchAnomalies = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("insp_anomalies")
        .select(`
          *,
          insp_records!inner (
            insp_id,
            jobpack_id,
            structure_id,
            sow_report_no,
            description,
            has_anomaly,
            rov_job_id,
            dive_job_id,
            inspection_data,
            inspection_type:inspection_type_id (name, code),
            component:component_id (q_id, code)
          )
        `)
        .eq("insp_records.jobpack_id", jobpackId)
        .eq("insp_records.structure_id", structureId)
        .eq("insp_records.sow_report_no", reportNo);

      if (error) throw error;

      const allAnoms = data || [];
      const validationMap = validateAnomalies(allAnoms);

      const flagged = allAnoms
        .map((a: any) => {
          const res = validationMap.get(a.anomaly_id);
          if (!res || !res.hasIssues) return null;
          const parentRec = Array.isArray(a.insp_records) ? a.insp_records[0] : a.insp_records;
          const comp = parentRec?.component;
          const iData = parentRec?.inspection_data || {};
          const parentFinding =
            parentRec?.description ||
            iData.findings ||
            iData.finding ||
            iData.observation ||
            iData.remarks ||
            iData.component_condition ||
            "";
          const typeObj = Array.isArray(parentRec?.inspection_type)
            ? parentRec.inspection_type[0]
            : parentRec?.inspection_type;

          return {
            ...a,
            parentRec,
            parentFinding,
            componentQid: comp?.q_id || `REC #${a.inspection_id}`,
            inspectionTypeName: typeObj?.name || typeObj?.code || "Unknown",
            issueTypes: res.issueTypes,
            issueDetails: res.details,
          };
        })
        .filter(Boolean);

      setRecords(flagged);
      onCountChange?.("anomalies", flagged.length);
    } catch (err) {
      console.error("Anomaly Validation Error:", err);
      toast.error("Failed to validate anomaly records");
    } finally {
      setLoading(false);
    }
  };

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = records.filter((rec) => {
      const matchesSearch =
        !q ||
        (rec.anomaly_ref_no || "").toLowerCase().includes(q) ||
        rec.componentQid.toLowerCase().includes(q) ||
        (rec.defect_description || "").toLowerCase().includes(q) ||
        (rec.parentFinding || "").toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (issueFilter !== "ALL" && !rec.issueTypes.includes(issueFilter)) return false;

      const cat = String(rec.record_category || "ANOMALY").toUpperCase();
      if (categoryFilter !== "ALL" && cat !== categoryFilter) return false;

      return true;
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "ref") return compareValues(a.anomaly_ref_no || "", b.anomaly_ref_no || "", sortConfig.direction);
      if (sortConfig.key === "qid") return compareValues(a.componentQid, b.componentQid, sortConfig.direction);
      if (sortConfig.key === "priority") return compareValues(a.priority_code || a.priority || "", b.priority_code || b.priority || "", sortConfig.direction);
      if (sortConfig.key === "status") return compareValues(a.status || a.rectification_status || "", b.status || b.rectification_status || "", sortConfig.direction);
      return compareValues(a.issueTypes.length, b.issueTypes.length, sortConfig.direction);
    });
  }, [records, searchTerm, issueFilter, categoryFilter, sortConfig]);

  const openFixDialog = (rec: any) => {
    setEditingRec(rec);
    setManualRefEdited(false);
    setFormState({
      anomaly_ref_no: rec.anomaly_ref_no || "",
      record_category: rec.record_category || "ANOMALY",
      defect_category_code: rec.defect_category_code || "",
      defect_type_code: rec.defect_type_code || "",
      priority_code: rec.priority_code ?? rec.priority ?? "",
      defect_description: rec.defect_description || "",
      recommended_action: rec.recommended_action || "",
      is_rectified: Boolean(rec.is_rectified),
      rectified_date: rec.rectified_date ? String(rec.rectified_date).slice(0, 10) : "",
      rectified_remarks: rec.rectified_remarks || "",
    });
    setSyncHasAnomaly(
      rec.parentRec?.has_anomaly === false &&
        String(rec.record_category || "ANOMALY").toUpperCase() === "ANOMALY"
    );
    setSyncFindingToDesc(false);
  };

  const setField = (key: string, value: any) => {
    setFormState((prev) => {
      const next = { ...prev, [key]: value };

      // Auto-handle Amendment ('A') postfix when data fields change (only once, unless user manually edited refNo)
      const amendableFields = new Set([
        "defect_category_code",
        "defect_type_code",
        "priority_code",
        "defect_description",
        "recommended_action",
        "record_category",
      ]);

      if (amendableFields.has(key) && !manualRefEdited && next.anomaly_ref_no) {
        next.anomaly_ref_no = applyAmendmentPostfix(next.anomaly_ref_no);
      }

      // Auto-handle Rectification ('R') postfix
      if (key === "is_rectified") {
        if (value === true) {
          // Only auto-append R if date & remarks exist, or when toggled on with existing date/remarks
          if (next.rectified_date && next.rectified_remarks?.trim()) {
            next.anomaly_ref_no = applyRectificationPostfix(next.anomaly_ref_no, true);
          }
        } else {
          // Unticked / rolled back: auto-remove R postfix
          next.anomaly_ref_no = applyRectificationPostfix(next.anomaly_ref_no, false);
        }
      }

      if ((key === "rectified_date" || key === "rectified_remarks") && next.is_rectified) {
        if (next.rectified_date && next.rectified_remarks?.trim()) {
          next.anomaly_ref_no = applyRectificationPostfix(next.anomaly_ref_no, true);
        }
      }

      return next;
    });
  };

  const derivedStatus = useMemo(
    () => deriveStatusFromRefNo(formState.anomaly_ref_no, formState.is_rectified && Boolean(formState.rectified_date && formState.rectified_remarks?.trim())),
    [formState.anomaly_ref_no, formState.is_rectified, formState.rectified_date, formState.rectified_remarks]
  );

  const handleSave = async () => {
    if (!editingRec) return;
    setIsSaving(true);
    try {
      let finalRefNo = String(formState.anomaly_ref_no || "").trim();
      const hasRectDetails = Boolean(formState.is_rectified && formState.rectified_date && formState.rectified_remarks?.trim());
      if (hasRectDetails && finalRefNo && !finalRefNo.toUpperCase().endsWith("R")) {
        finalRefNo = applyRectificationPostfix(finalRefNo, true);
      }
      const autoStatus = deriveStatusFromRefNo(finalRefNo, hasRectDetails);

      const payload: Record<string, any> = {
        anomaly_ref_no: finalRefNo || null,
        record_category: formState.record_category || "ANOMALY",
        defect_category_code: formState.defect_category_code?.trim() || null,
        defect_type_code: formState.defect_type_code?.trim() || null,
        priority_code: formState.priority_code?.trim() || null,
        status: autoStatus,
        is_amended: /A(R)?$/i.test(finalRefNo),
        defect_description: formState.defect_description?.trim() || null,
        recommended_action: formState.recommended_action?.trim() || null,
        is_rectified: Boolean(formState.is_rectified),
        rectified_date: formState.rectified_date || null,
        rectified_remarks: formState.rectified_remarks?.trim() || null,
      };

      const { error: anomErr } = await supabase
        .from("insp_anomalies")
        .update(payload)
        .eq("anomaly_id", editingRec.anomaly_id);

      if (anomErr) throw anomErr;

      if (editingRec.parentRec && (syncHasAnomaly || syncFindingToDesc)) {
        const parentUpdate: Record<string, any> = {};
        if (syncHasAnomaly) {
          parentUpdate.has_anomaly = true;
        }
        if (syncFindingToDesc && formState.defect_description?.trim()) {
          parentUpdate.inspection_data = {
            ...(editingRec.parentRec.inspection_data || {}),
            findings: formState.defect_description.trim(),
            component_condition: formState.defect_description.trim(),
          };
        }
        if (Object.keys(parentUpdate).length > 0) {
          await supabase
            .from("insp_records")
            .update(parentUpdate)
            .eq("insp_id", editingRec.parentRec.insp_id);
        }
      }

      toast.success(`Updated anomaly record ${formState.anomaly_ref_no?.trim() || `#${editingRec.anomaly_id}`}`);
      setEditingRec(null);
      fetchAnomalies();
    } catch (err: any) {
      console.error("Error updating anomaly:", err);
      toast.error(err?.message || "Failed to update anomaly record");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <QaqcSectionShell
        title="Anomaly & Finding Data Validation"
        description="Detects missing or duplicate anomaly reference numbers, missing descriptions, priorities, statuses, and mismatches with corresponding inspection findings."
        icon={<AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />}
        badgeText={`${records.length} Issues`}
        badgeTone="rose"
        filteredCount={filteredRecords.length}
        totalCount={records.length}
        loading={loading}
        loadingText="Validating anomaly and finding records..."
        isEmpty={records.length === 0}
        emptyTitle="All Anomalies Validated"
        emptyDescription="All anomaly reference numbers, descriptions, priorities, statuses, and parent findings are consistent."
        toolbar={
          records.length > 0 ? (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-sm">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    placeholder="Search Ref No, QID, description, or finding..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Select value={issueFilter} onValueChange={(v) => setIssueFilter(v as any)}>
                    <SelectTrigger className="h-8 w-[180px] text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                      <SelectValue placeholder="All Issue Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Issue Types</SelectItem>
                      {ISSUE_TYPE_OPTIONS.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <FilterClauseToggleButton showAll={showRules} onToggle={() => setShowRules((v) => !v)} />

                  <div className="flex items-center gap-1">
                    {(["ALL", "ANOMALY", "FINDING"] as const).map((cat) => (
                      <Button
                        key={cat}
                        variant={categoryFilter === cat ? "default" : "outline"}
                        size="sm"
                        onClick={() => setCategoryFilter(cat)}
                        className={cn(
                          "h-8 px-2.5 rounded-lg text-xs font-semibold",
                          categoryFilter === cat
                            ? "bg-rose-600 hover:bg-rose-700 text-white"
                            : "bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                        )}
                      >
                        {cat === "ALL" ? "All" : cat === "ANOMALY" ? "Anomalies" : "Findings"}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
              <FilterClauseBanner activeKey={issueFilter} clauses={ANOMALY_ISSUE_CLAUSES} showAll={showRules} />
            </div>
          ) : undefined
        }
      >
        <ScrollArea className="h-[520px]">
          <Table>
            <TableHeader className="bg-slate-50/90 dark:bg-slate-800/60 sticky top-0 z-10">
              <TableRow>
                <SortableTableHead
                  label="Reference No"
                  sortKey="ref"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Component QID"
                  sortKey="qid"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Category / Priority"
                  sortKey="priority"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Status"
                  sortKey="status"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <SortableTableHead
                  label="Detected Issues"
                  sortKey="issues"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <TableHead className="text-xs font-bold text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-xs text-slate-400">
                    No anomaly records match your search or filter criteria.
                  </TableCell>
                </TableRow>
              ) : (
                filteredRecords.map((rec) => {
                  const prioVal = rec.priority_code ?? rec.priority;
                  const statVal = rec.status ?? rec.rectification_status;
                  return (
                    <TableRow key={rec.anomaly_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-mono text-xs font-bold text-rose-600 dark:text-rose-400">
                            {rec.anomaly_ref_no || "MISSING REF"}
                          </span>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] text-slate-400">{rec.inspectionTypeName}</span>
                            <InspectionModeBadge
                              rovJobId={rec.parentRec?.rov_job_id}
                              diveJobId={rec.parentRec?.dive_job_id}
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                          {rec.componentQid}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant="outline" className="text-[10px] font-bold uppercase">
                            {rec.record_category || "ANOMALY"}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] font-bold",
                              prioVal
                                ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                : "bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300"
                            )}
                          >
                            {prioVal || "No Priority"}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-bold uppercase",
                            statVal
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : "bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300"
                          )}
                        >
                          {statVal || "Missing Status"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1 max-w-[280px]">
                          {rec.issueTypes.map((t: AnomalyIssueType) => (
                            <Badge
                              key={t}
                              variant="outline"
                              title={rec.issueDetails.join(" ")}
                              className="bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 text-[10px] font-semibold"
                            >
                              {t}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7.5 px-3 gap-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          onClick={() => openFixDialog(rec)}
                        >
                          <Edit3 className="h-3 w-3" /> Fix
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      {/* Full Anomaly & Rectification Edit Dialog */}
      <Dialog open={!!editingRec} onOpenChange={(open) => !open && setEditingRec(null)}>
        <DialogContent className="sm:max-w-[840px] max-h-[90vh] flex flex-col p-0 rounded-2xl overflow-hidden">
          <DialogHeader className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              <span>Fix Anomaly, Rectification & Finding Data</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Complete anomaly classification, description, rectification details, and verify alignment with{" "}
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{editingRec?.componentQid}</span>.
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 px-6 py-4 overflow-y-auto">
            <div className="space-y-5">
              {/* Issue Details Summary */}
              {editingRec?.issueDetails?.length > 0 && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 space-y-1">
                  {editingRec.issueDetails.map((d: string, i: number) => (
                    <p key={i} className="text-xs text-amber-900 dark:text-amber-200">
                      • {d}
                    </p>
                  ))}
                </div>
              )}

              {/* Section 1: Core Anomaly Fields (with Library Dropdowns) */}
              <div className="space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Anomaly Classification & Details
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Reference No. (Auto Postfix: A / R)</Label>
                    <Input
                      value={formState.anomaly_ref_no || ""}
                      onChange={(e) => {
                        setManualRefEdited(true);
                        setField("anomaly_ref_no", e.target.value);
                      }}
                      placeholder="e.g. 2026 / PLAT-C / A-001"
                      className="h-9 text-xs font-mono rounded-xl"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Record Category</Label>
                    <Select
                      value={formState.record_category || "ANOMALY"}
                      onValueChange={(v) => setField("record_category", v)}
                    >
                      <SelectTrigger className="h-9 text-xs rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ANOMALY">ANOMALY</SelectItem>
                        <SelectItem value="FINDING">FINDING</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Status (Auto)</Label>
                    <div className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[11px] font-bold uppercase",
                          derivedStatus === "RECTIFIED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : derivedStatus === "AMENDED"
                            ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300"
                            : "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300"
                        )}
                      >
                        {derivedStatus}
                      </Badge>
                      <span className="text-[10px] text-slate-400">
                        {derivedStatus === "RECTIFIED"
                          ? "Postfix R"
                          : derivedStatus === "AMENDED"
                          ? "Postfix A"
                          : "No Postfix"}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Defect Category (AMLY_COD)</Label>
                    <Select
                      value={formState.defect_category_code || ""}
                      onValueChange={(v) => setField("defect_category_code", v)}
                    >
                      <SelectTrigger className="h-9 text-xs rounded-xl">
                        <SelectValue placeholder="Select defect category..." />
                      </SelectTrigger>
                      <SelectContent>
                        {defectCategories.map((item) => (
                          <SelectItem key={item.lib_id} value={item.lib_desc}>
                            {item.lib_desc}
                          </SelectItem>
                        ))}
                        {formState.defect_category_code &&
                          !defectCategories.some((d) => d.lib_desc === formState.defect_category_code) && (
                            <SelectItem value={formState.defect_category_code}>
                              {formState.defect_category_code}
                            </SelectItem>
                          )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Defect Type (AMLY_FND)</Label>
                    <Select
                      value={formState.defect_type_code || ""}
                      onValueChange={(v) => setField("defect_type_code", v)}
                    >
                      <SelectTrigger className="h-9 text-xs rounded-xl">
                        <SelectValue placeholder="Select defect type..." />
                      </SelectTrigger>
                      <SelectContent>
                        {defectTypes.map((item) => (
                          <SelectItem key={item.lib_id} value={item.lib_desc}>
                            {item.lib_desc}
                          </SelectItem>
                        ))}
                        {formState.defect_type_code &&
                          !defectTypes.some((d) => d.lib_desc === formState.defect_type_code) && (
                            <SelectItem value={formState.defect_type_code}>
                              {formState.defect_type_code}
                            </SelectItem>
                          )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Priority (AMLY_TYP)</Label>
                    <Select
                      value={formState.priority_code || ""}
                      onValueChange={(v) => setField("priority_code", v)}
                    >
                      <SelectTrigger className="h-9 text-xs rounded-xl">
                        <SelectValue placeholder="Select priority..." />
                      </SelectTrigger>
                      <SelectContent>
                        {priorities.map((item) => (
                          <SelectItem key={item.lib_id} value={item.lib_desc}>
                            {item.lib_desc}
                          </SelectItem>
                        ))}
                        {formState.priority_code &&
                          !priorities.some((p) => p.lib_desc === formState.priority_code) && (
                            <SelectItem value={formState.priority_code}>
                              {formState.priority_code}
                            </SelectItem>
                          )}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Anomaly / Defect Description</Label>
                    {editingRec?.parentFinding && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setField("defect_description", editingRec.parentFinding)}
                        className="h-6 px-2 text-[11px] font-semibold text-blue-600 dark:text-blue-400 gap-1"
                      >
                        <Copy className="h-3 w-3" /> Copy from Finding
                      </Button>
                    )}
                  </div>
                  <Textarea
                    value={formState.defect_description || ""}
                    onChange={(e) => setField("defect_description", e.target.value)}
                    rows={3}
                    placeholder="Enter detailed anomaly description..."
                    className="text-xs rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Recommended Action</Label>
                  <Textarea
                    value={formState.recommended_action || ""}
                    onChange={(e) => setField("recommended_action", e.target.value)}
                    rows={2}
                    placeholder="Recommended corrective / remedial action..."
                    className="text-xs rounded-xl"
                  />
                </div>
              </div>

              {/* Section 2: Rectification */}
              <div className="space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Wrench className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Rectification
                  </h4>
                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <Checkbox
                      checked={Boolean(formState.is_rectified)}
                      onCheckedChange={(c) => setField("is_rectified", Boolean(c))}
                    />
                    Rectified
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Rectified Date</Label>
                    <Input
                      type="date"
                      value={formState.rectified_date || ""}
                      onChange={(e) => setField("rectified_date", e.target.value)}
                      className="h-9 text-xs rounded-xl bg-white dark:bg-slate-900"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs font-bold">Rectification Remarks</Label>
                    <Textarea
                      value={formState.rectified_remarks || ""}
                      onChange={(e) => setField("rectified_remarks", e.target.value)}
                      rows={2}
                      placeholder="Enter rectification remarks..."
                      className="text-xs rounded-xl bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Parent Inspection Finding Reference */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Corresponding Inspection Finding (#{editingRec?.inspection_id})
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    has_anomaly: {editingRec?.parentRec?.has_anomaly ? "true" : "false"}
                  </Badge>
                </div>
                <p className="text-xs italic text-slate-700 dark:text-slate-300">
                  {editingRec?.parentFinding ? `"${editingRec.parentFinding}"` : "No finding text recorded on parent inspection."}
                </p>
                <div className="flex flex-wrap gap-3 pt-1">
                  {editingRec?.parentRec?.has_anomaly === false && (
                    <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncHasAnomaly}
                        onChange={(e) => setSyncHasAnomaly(e.target.checked)}
                        className="rounded"
                      />
                      Sync parent record <code className="font-mono">has_anomaly = true</code>
                    </label>
                  )}
                  {!editingRec?.parentFinding && (
                    <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncFindingToDesc}
                        onChange={(e) => setSyncFindingToDesc(e.target.checked)}
                        className="rounded"
                      />
                      Copy anomaly description to parent inspection finding
                    </label>
                  )}
                </div>
              </div>
            </div>
          </ScrollArea>

          <DialogFooter className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
            <Button variant="outline" onClick={() => setEditingRec(null)} disabled={isSaving} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={isSaving}
              className="bg-rose-600 hover:bg-rose-700 text-white gap-1.5 rounded-xl text-xs font-bold"
            >
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
