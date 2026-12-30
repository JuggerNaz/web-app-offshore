"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { createClient } from "@/utils/supabase/client";

const ExecutiveSummaryEditor = dynamic(
  () =>
    import("@/app/dashboard/reports/executive-summary/ExecutiveSummaryEditor").then(
      (m) => m.ExecutiveSummaryEditor
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-full gap-2 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
        Loading Executive Summary Editor...
      </div>
    ),
  }
);
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  FileText,
  Search,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  Edit2,
  Save,
  CheckCircle2,
  Loader2,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  ExsumIssueType,
  ExsumSeverity,
  ExsumValidationIssue,
  normalizeExsumSections,
  validateExecutiveSummary,
} from "@/utils/qaqc-executive-summary";
import { QaqcSectionProps } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const SEVERITY_BADGE: Record<ExsumSeverity, string> = {
  Critical:
    "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80",
  Warning:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80",
};

const ISSUE_TYPES: ExsumIssueType[] = [
  "Missing Executive Summary",
  "Empty Key Section",
  "Empty Applicable Section",
  "Too Brief / Incomplete Text",
  "Unresolved Placeholder",
  "Outdated Summary",
  "Report / Year Mismatch",
];

function plainTextToHtml(text: string): string {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(
      (line) =>
        `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`
    )
    .join("");
}

export default function ExecutiveSummaryValidationSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [issues, setIssues] = useState<ExsumValidationIssue[]>([]);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");
  const [issueFilter, setIssueFilter] = useState<string>("ALL");
  const [severityFilter, setSeverityFilter] = useState<string>("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<"section" | "type" | "severity"> | null>({
    key: "severity",
    direction: "asc",
  });
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const exsumRecordRef = useRef<any>(null);

  // Inline edit state
  const [editingIssue, setEditingIssue] = useState<ExsumValidationIssue | null>(null);
  const [editText, setEditText] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);

  useEffect(() => {
    if (jobpackId && structureId && reportNo) {
      fetchAndValidate();
    }
  }, [jobpackId, structureId, sowId, reportNo]);

  const getEditorUrl = (sectionId?: string, embed = false) => {
    const params = new URLSearchParams();
    if (embed) params.set("embed", "1");
    if (structureId) params.set("structure_id", String(structureId).replace(/^(platform|pipeline)-/, "").trim());
    if (jobpackId) params.set("jobpack_id", String(jobpackId));
    if (reportNo) params.set("sow_report_no", String(reportNo));
    if (sectionId && sectionId !== "all") params.set("section", sectionId);
    const qs = params.toString();
    return qs ? `/dashboard/reports/executive-summary?${qs}` : "/dashboard/reports/executive-summary";
  };

  const fetchAndValidate = async () => {
    setLoading(true);
    const supabase = createClient();
    const cleanStructId = String(structureId).replace(/^(platform|pipeline)-/, "").trim();

    try {
      const [exsumRes, inspRes, anomRes, sowItemsRes] = await Promise.all([
        fetch(
          `/api/executive-summary?jobpack_id=${encodeURIComponent(jobpackId)}&structure_id=${encodeURIComponent(cleanStructId)}&sow_report_no=${encodeURIComponent(reportNo)}`
        )
          .then((r) => (r.ok ? r.json() : { data: null }))
          .catch(() => ({ data: null })),

        supabase
          .from("insp_records")
          .select(`
            insp_id,
            status,
            description,
            inspection_type_code,
            inspection_data,
            inspection_type:inspection_type_id (name, code),
            component:component_id (id, q_id, code, metadata)
          `)
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId)
          .eq("sow_report_no", reportNo),

        supabase
          .from("insp_anomalies")
          .select(`
            *,
            insp_records!inner (
              insp_id,
              jobpack_id,
              structure_id,
              sow_report_no,
              description,
              inspection_type_code,
              inspection_data,
              inspection_type:inspection_type_id (name, code),
              component:component_id (id, q_id, code, metadata)
            )
          `)
          .eq("insp_records.jobpack_id", jobpackId)
          .eq("insp_records.structure_id", structureId)
          .eq("insp_records.sow_report_no", reportNo),

        sowId
          ? supabase.from("u_sow_items").select("id, status").eq("sow_id", Number(sowId))
          : Promise.resolve({ data: [] }),
      ]);

      if (inspRes.error) {
        console.error("EXSUM insp_records query error:", inspRes.error);
        toast.error("Failed to load inspection records for EXSUM check");
      }
      if (anomRes.error) {
        console.error("EXSUM insp_anomalies query error:", anomRes.error);
        toast.error("Failed to load anomalies for EXSUM check");
      }

      const exsumRecord = exsumRes?.data || null;
      exsumRecordRef.current = exsumRecord;
      setLastSavedAt(exsumRecord?.updated_at || exsumRecord?.created_at || null);

      const detected = validateExecutiveSummary({
        exsumRecord,
        records: inspRes.data || [],
        anomalies: anomRes.data || [],
        sowItems: sowItemsRes.data || [],
        reportNo,
      });

      setIssues(detected);
      onCountChange?.("exsum", detected.length);
    } catch (err) {
      console.error("Executive Summary QA-QC Error:", err);
      toast.error("Failed to validate Executive Summary");
    } finally {
      setLoading(false);
    }
  };

  const openInlineEditor = (iss: ExsumValidationIssue) => {
    const existingSections = exsumRecordRef.current?.sections
      ? normalizeExsumSections(exsumRecordRef.current.sections)
      : [];
    const targetSecId = iss.sectionId === "all" ? "intro" : iss.sectionId;
    const found = existingSections.find((s) => s.id === targetSecId);
    setEditText(iss.currentText ?? found?.plainText ?? "");
    setEditingIssue(iss);
  };

  const handleSaveSection = async () => {
    if (!editingIssue) return;
    const trimmed = editText.trim();
    if (!trimmed) {
      toast.error("Section content cannot be empty");
      return;
    }

    setIsSaving(true);
    try {
      const targetSecId = editingIssue.sectionId === "all" ? "intro" : editingIssue.sectionId;
      const targetSecTitle = editingIssue.sectionId === "all" ? "Introduction" : editingIssue.sectionTitle;
      const htmlContent = plainTextToHtml(trimmed);
      const exsumRec = exsumRecordRef.current;

      const rawSections = Array.isArray(exsumRec?.sections) ? [...exsumRec.sections] : [];
      let updated = false;
      const nextSections = rawSections.map((s: any) => {
        if (s && (s.id === targetSecId || s.section_id === targetSecId)) {
          updated = true;
          return { ...s, content: htmlContent };
        }
        return s;
      });
      if (!updated) {
        nextSections.push({
          id: targetSecId,
          title: targetSecTitle,
          content: htmlContent,
        });
      }

      const res = await fetch("/api/executive-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobpack_id: jobpackId,
          structure_id: String(structureId).replace(/^(platform|pipeline)-/, "").trim(),
          sow_report_no: reportNo,
          sections: nextSections,
          metadata: exsumRec?.metadata || {},
        }),
      });
      if (!res.ok) throw new Error("Failed to save Executive Summary");

      toast.success(`Saved Executive Summary — ${targetSecTitle}`);
      setEditingIssue(null);
      setEditText("");
      await fetchAndValidate();
    } catch (err) {
      console.error("Error saving Executive Summary section:", err);
      toast.error("Failed to save changes");
    } finally {
      setIsSaving(false);
    }
  };

  const handleMarkReviewed = async () => {
    const exsumRec = exsumRecordRef.current;
    if (!exsumRec) return;

    setIsSaving(true);
    try {
      const res = await fetch("/api/executive-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobpack_id: jobpackId,
          structure_id: String(structureId).replace(/^(platform|pipeline)-/, "").trim(),
          sow_report_no: reportNo,
          sections: exsumRec.sections || [],
          metadata: exsumRec.metadata || {},
        }),
      });
      if (!res.ok) throw new Error("Failed to mark summary as reviewed");

      toast.success("Executive Summary marked as reviewed & up to date");
      await fetchAndValidate();
    } catch (err) {
      console.error("Error marking EXSUM reviewed:", err);
      toast.error("Failed to update review timestamp");
    } finally {
      setIsSaving(false);
    }
  };

  const filteredIssues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const severityOrder: Record<ExsumSeverity, number> = {
      Critical: 0,
      Warning: 1,
    };

    const list = issues.filter((iss) => {
      if (issueFilter !== "ALL" && iss.issueType !== issueFilter) return false;
      if (severityFilter !== "ALL" && iss.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        "exsum".includes(q) ||
        "executive summary".includes(q) ||
        iss.sectionId.toLowerCase().includes(q) ||
        iss.sectionTitle.toLowerCase().includes(q) ||
        iss.issueType.toLowerCase().includes(q) ||
        iss.details.toLowerCase().includes(q) ||
        (iss.snippet || "").toLowerCase().includes(q)
      );
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "severity") {
        return compareValues(severityOrder[a.severity], severityOrder[b.severity], sortConfig.direction);
      }
      if (sortConfig.key === "section") {
        return compareValues(a.sectionTitle, b.sectionTitle, sortConfig.direction);
      }
      return compareValues(a.issueType, b.issueType, sortConfig.direction);
    });
  }, [issues, searchTerm, issueFilter, severityFilter, sortConfig]);

  return (
    <>
      <QaqcSectionShell
        title="Executive Summary Validation (EXSUM)"
        description={
          lastSavedAt
            ? `Quality checks for missing summaries, empty key TOC sections, placeholders, outdated content, and report/year mismatches (last saved ${new Date(lastSavedAt).toLocaleString()}). Spelling & grammar is reviewed in the Spelling & Grammar tool.`
            : "Quality checks for missing summaries, empty key TOC sections, placeholders, outdated content, and report/year mismatches. Spelling & grammar is reviewed in the Spelling & Grammar tool."
        }
        icon={<FileText className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
        badgeText={`${issues.length} ${issues.length === 1 ? "Issue" : "Issues"}`}
        badgeTone="amber"
        filteredCount={filteredIssues.length}
        totalCount={issues.length}
        loading={loading}
        loadingText="Validating Executive Summary TOC sections and metadata..."
        isEmpty={issues.length === 0}
        emptyTitle="Executive Summary Ready!"
        emptyDescription="No missing key sections, placeholders, outdated timestamps, or report/year mismatches detected."
        headerActions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={fetchAndValidate}
              disabled={loading}
              className="h-8 rounded-lg text-xs font-semibold gap-1.5"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              Re-check
            </Button>
            <Button asChild variant="outline" size="sm" className="h-8 rounded-lg text-xs font-semibold gap-1.5">
              <Link href={getEditorUrl()} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-3.5 w-3.5" />
                Open Editor
              </Link>
            </Button>
          </div>
        }
        toolbar={
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 sm:max-w-[320px]">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
              <Input
                placeholder="Search TOC section, EXSUM, or details..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 h-8 text-xs rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={issueFilter} onValueChange={setIssueFilter}>
                <SelectTrigger className="h-8 w-[200px] text-xs rounded-lg bg-white dark:bg-slate-950">
                  <SelectValue placeholder="All Issue Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Issue Types</SelectItem>
                  {ISSUE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-950">
                {["ALL", "Critical", "Warning"].map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={cn(
                      "px-2 py-1 rounded-md text-[11px] font-semibold transition-colors",
                      severityFilter === sev
                        ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    )}
                  >
                    {sev === "ALL" ? "All" : sev}
                  </button>
                ))}
              </div>
            </div>
          </div>
        }
      >
        <ScrollArea className="h-[520px]">
          <Table>
            <TableHeader className="bg-slate-50/80 dark:bg-slate-900/80 sticky top-0 z-10">
              <TableRow>
                <SortableTableHead
                  label="Severity"
                  sortKey="severity"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                  className="w-[120px]"
                />
                <SortableTableHead
                  label="TOC Section"
                  sortKey="section"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                  className="w-[240px]"
                />
                <SortableTableHead
                  label="Issue & Details"
                  sortKey="type"
                  sortConfig={sortConfig}
                  onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                />
                <th className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500 w-[230px]">
                  Action
                </th>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredIssues.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-10 text-xs text-slate-500">
                    No Executive Summary issues match your search or filter criteria.
                  </TableCell>
                </TableRow>
              ) : (
                filteredIssues.map((iss) => (
                  <TableRow key={iss.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <TableCell className="align-top">
                      <Badge variant="outline" className={cn("text-[10px] font-bold gap-1", SEVERITY_BADGE[iss.severity])}>
                        {iss.severity === "Critical" && <AlertCircle className="h-3 w-3" />}
                        {iss.severity === "Warning" && <AlertTriangle className="h-3 w-3" />}
                        {iss.severity}
                      </Badge>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="font-bold text-xs text-slate-900 dark:text-slate-100">
                        {iss.sectionTitle}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        EXSUM • {iss.sectionId}
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <Badge variant="secondary" className="text-[10px] font-bold mb-1">
                        {iss.issueType}
                      </Badge>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{iss.details}</p>
                    </TableCell>
                    <TableCell className="text-right align-top">
                      {iss.issueType === "Outdated Summary" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isSaving}
                          onClick={handleMarkReviewed}
                          className="h-7 text-[11px] font-semibold rounded-lg gap-1 border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300"
                        >
                          {isSaving ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          Mark Reviewed
                        </Button>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openInlineEditor(iss)}
                            className="h-7 text-[11px] font-semibold rounded-lg gap-1"
                          >
                            <Edit2 className="h-3 w-3" />
                            {iss.issueType === "Missing Executive Summary" ? "Create Intro" : "Fix Inline"}
                          </Button>
                          {(iss.issueType === "Missing Executive Summary" ||
                            iss.issueType === "Empty Key Section" ||
                            iss.issueType === "Empty Applicable Section") && (
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              title="Open full Executive Summary editor (templates, charts, tables)"
                              className="h-7 text-[11px] font-semibold rounded-lg gap-1"
                            >
                              <Link href={getEditorUrl(iss.sectionId)} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="h-3 w-3" />
                                Editor
                              </Link>
                            </Button>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </ScrollArea>
      </QaqcSectionShell>

      <Dialog
        open={Boolean(editingIssue)}
        onOpenChange={(o) => {
          if (!o) {
            setEditingIssue(null);
            fetchAndValidate();
          }
        }}
      >
        <DialogContent className="max-w-6xl w-[95vw] h-[88vh] p-0 flex flex-col gap-0 overflow-hidden">
          <DialogHeader className="px-5 py-3 border-b bg-slate-50/80 dark:bg-slate-900/80 flex flex-row items-center justify-between space-y-0">
            <div className="min-w-0 pr-4">
              <DialogTitle className="text-sm font-bold truncate">
                {editingIssue?.issueType === "Missing Executive Summary"
                  ? "Executive Summary Editor — Introduction"
                  : `Executive Summary Editor — ${editingIssue?.sectionTitle}`}
              </DialogTitle>
              <DialogDescription className="text-xs truncate">
                {editingIssue?.details}
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2 shrink-0 mr-6">
              <Button asChild variant="outline" size="sm" className="h-7 text-[11px] font-semibold gap-1">
                <Link href={getEditorUrl(editingIssue?.sectionId)} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3 w-3" />
                  Open Tab
                </Link>
              </Button>
              <Button
                size="sm"
                className="h-7 text-[11px] font-semibold"
                onClick={() => {
                  setEditingIssue(null);
                  fetchAndValidate();
                }}
              >
                Done & Re-check
              </Button>
            </div>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-hidden bg-white dark:bg-slate-950">
            {editingIssue && (
              <ExecutiveSummaryEditor
                key={editingIssue.id}
                embedMode
                initialStructureId={String(structureId).replace(/^(platform|pipeline)-/, "").trim()}
                initialJobpackId={String(jobpackId)}
                initialSowReportNo={String(reportNo)}
                initialSectionId={editingIssue.sectionId === "all" ? "intro" : editingIssue.sectionId}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
