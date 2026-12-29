"use client";

import React, { useState, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Loader2,
  SpellCheck as SpellCheckIcon,
  Search,
  Edit3,
  Save,
  Check,
  X,
  ArrowRight,
  Sparkles,
  EyeOff,
  RotateCcw,
  BookPlus,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { analyzeSentence, IssueCategory, OFFSHORE_TERMS, TextIssue } from "@/utils/qaqc-spell-grammar";
import { normalizeExsumSections } from "@/utils/qaqc-executive-summary";
import { QaqcSectionProps } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState, compareValues } from "../components/SortableTableHead";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  FilterClauseBanner,
  FilterClauseItem,
  FilterClauseToggleButton,
} from "../components/FilterClauseHelp";

const SPELL_CLAUSES: FilterClauseItem[] = [
  {
    key: "Spelling",
    label: "Spelling",
    clause: "Misspelled English or offshore inspection words (excluding technical dictionary terms).",
  },
  {
    key: "Grammar",
    label: "Grammar",
    clause: "Subject-verb agreement, repeated consecutive words, or article/tense errors in finding sentences.",
  },
  {
    key: "Technical Wording",
    label: "Technical Wording",
    clause: "Inconsistent offshore terminology (e.g. non-standard unit casing or colloquial phrasing).",
  },
  {
    key: "Punctuation & Style",
    label: "Punctuation & Style",
    clause: "Missing sentence-ending period, uncapitalized sentence start, or extra whitespace.",
  },
];

interface SpellRecord {
  insp_id: number;
  description: string | null;
  inspection_data: Record<string, any> | null;
  rov_job_id: number | null;
  dive_job_id: number | null;
  findings: string;
  mode: string;
  inspectionTypeName: string;
  inspectionTypeCode: string;
  componentQid: string;
  issues: TextIssue[];
  suggestedText: string;
  source?: "INSPECTION" | "EXSUM";
  exsumSectionId?: string;
}

export default function SpellCheckSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<SpellRecord[]>([]);
  const [ignoredIds, setIgnoredIds] = useState<Set<number>>(new Set());
  const [customDict, setCustomDict] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const saved = window.localStorage.getItem("qaqc_custom_offshore_dict");
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });
  const [selectedId, setSelectedId] = useState<number | null>(null);

  // Filters & Sort
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | IssueCategory>("ALL");
  const [showRules, setShowRules] = useState(false);
  const [modeFilter, setModeFilter] = useState<"ALL" | "ROV" | "Diving">("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<"qid" | "type" | "issues"> | null>({
    key: "qid",
    direction: "asc",
  });

  // Correction state for selected record
  const [disabledIssueIds, setDisabledIssueIds] = useState<Set<string>>(new Set());
  const [isManualEdit, setIsManualEdit] = useState(false);
  const [manualText, setManualText] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const exsumRecordRef = React.useRef<any>(null);
  const hasLoadedRef = React.useRef(false);

  const supabase = createClient();

  useEffect(() => {
    if (sowId) {
      setIgnoredIds(new Set());
      fetchFindings();
    }
  }, [sowId, reportNo, jobpackId, structureId, customDict]);

  const fetchFindings = async () => {
    setLoading(true);
    try {
      const cleanStructId = String(structureId).replace(/^(platform|pipeline)-/, "").trim();
      const [{ data, error }, exsumRes] = await Promise.all([
        supabase
          .from("insp_records")
          .select(`
            insp_id,
            description,
            inspection_data,
            rov_job_id,
            dive_job_id,
            inspection_type:inspection_type_id (
              name,
              code
            ),
            component:component_id (
              q_id,
              id_no
            )
          `)
          .eq("jobpack_id", jobpackId)
          .eq("structure_id", structureId)
          .eq("sow_report_no", reportNo),

        fetch(
          `/api/executive-summary?jobpack_id=${encodeURIComponent(jobpackId)}&structure_id=${encodeURIComponent(cleanStructId)}&sow_report_no=${encodeURIComponent(reportNo)}`
        )
          .then((r) => (r.ok ? r.json() : { data: null }))
          .catch(() => ({ data: null })),
      ]);

      if (error) throw error;
      exsumRecordRef.current = exsumRes?.data || null;

      const processed: SpellRecord[] = (data || [])
        .map((rec: any) => {
          const iData = rec.inspection_data || {};
          const findings =
            rec.description ||
            iData.findings ||
            iData.finding ||
            iData.observation ||
            iData.remarks ||
            iData.overall_condition ||
            iData.component_condition ||
            iData.description ||
            "";

          const analysis = analyzeSentence(findings, customDict);
          if (!analysis.hasIssues) return null;

          const mode = rec.rov_job_id ? "ROV" : rec.dive_job_id ? "Diving" : "N/A";
          const typeData = Array.isArray(rec.inspection_type) ? rec.inspection_type[0] : rec.inspection_type;
          const compData = Array.isArray(rec.component) ? rec.component[0] : rec.component;

          return {
            insp_id: rec.insp_id,
            description: rec.description,
            inspection_data: rec.inspection_data,
            rov_job_id: rec.rov_job_id,
            dive_job_id: rec.dive_job_id,
            findings,
            mode,
            inspectionTypeName: typeData?.name || typeData?.code || "Unknown",
            inspectionTypeCode: typeData?.code || "",
            componentQid: compData?.q_id || compData?.id_no || `REC #${rec.insp_id}`,
            issues: analysis.issues,
            suggestedText: analysis.suggestedText,
            source: "INSPECTION",
          };
        })
        .filter((r): r is SpellRecord => r !== null);

      // Include Executive Summary (EXSUM) TOC sections in Spell & Grammar review
      if (exsumRes?.data?.sections) {
        const exsumSections = normalizeExsumSections(exsumRes.data.sections);
        exsumSections.forEach((sec, idx) => {
          if (!sec.plainText) return;
          const analysis = analyzeSentence(sec.plainText, customDict);
          if (!analysis.hasIssues) return;
          processed.push({
            insp_id: -(1000 + idx),
            description: sec.plainText,
            inspection_data: null,
            rov_job_id: null,
            dive_job_id: null,
            findings: sec.plainText,
            mode: "EXSUM",
            inspectionTypeName: "Executive Summary",
            inspectionTypeCode: "EXSUM",
            componentQid: sec.title,
            issues: analysis.issues,
            suggestedText: analysis.suggestedText,
            source: "EXSUM",
            exsumSectionId: sec.id,
          });
        });
      }

      hasLoadedRef.current = true;
      setRecords(processed);
      onCountChange?.("spellcheck", processed.length);
    } catch (err) {
      console.error("Spell & Grammar Check Error:", err);
      toast.error("Failed to load data for spelling & grammar check");
    } finally {
      setLoading(false);
    }
  };

  // Active records excluding session-ignored ones
  const activeRecords = useMemo(
    () => records.filter((r) => !ignoredIds.has(r.insp_id)),
    [records, ignoredIds]
  );

  useEffect(() => {
    if (!hasLoadedRef.current) return;
    onCountChange?.("spellcheck", activeRecords.length);
  }, [activeRecords.length, onCountChange]);

  const filteredRecords = useMemo(() => {
    const list = activeRecords.filter((rec) => {
      const matchesSearch =
        !searchTerm.trim() ||
        rec.componentQid.toLowerCase().includes(searchTerm.toLowerCase()) ||
        rec.inspectionTypeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (rec.inspectionTypeCode || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        rec.findings.toLowerCase().includes(searchTerm.toLowerCase());

      if (!matchesSearch) return false;

      if (categoryFilter !== "ALL" && !rec.issues.some((iss) => iss.category === categoryFilter)) {
        return false;
      }
      if (modeFilter !== "ALL" && rec.mode !== modeFilter) {
        return false;
      }
      return true;
    });

    if (!sortConfig) return list;
    return [...list].sort((a, b) => {
      if (sortConfig.key === "qid") return compareValues(a.componentQid, b.componentQid, sortConfig.direction);
      if (sortConfig.key === "type") return compareValues(a.inspectionTypeName, b.inspectionTypeName, sortConfig.direction);
      return compareValues(a.issues.length, b.issues.length, sortConfig.direction);
    });
  }, [activeRecords, searchTerm, categoryFilter, modeFilter, sortConfig]);

  // Keep a selected record when list updates
  const selectedRecord = useMemo(
    () => filteredRecords.find((r) => r.insp_id === selectedId) || filteredRecords[0] || null,
    [filteredRecords, selectedId]
  );

  // Reset per-record editing state when switching selection
  useEffect(() => {
    if (selectedRecord) {
      setSelectedId(selectedRecord.insp_id);
      setDisabledIssueIds(new Set());
      setIsManualEdit(false);
      setManualText(selectedRecord.suggestedText);
    } else {
      setSelectedId(null);
    }
  }, [selectedRecord?.insp_id]);

  // Recompute suggested text based on which suggestion chips are enabled
  const computedSuggestedText = useMemo(() => {
    if (!selectedRecord) return "";
    const text = selectedRecord.findings;
    const enabledIssues = selectedRecord.issues.filter((iss) => !disabledIssueIds.has(iss.id));
    if (enabledIssues.length === 0) return text;

    let result = "";
    let cursor = 0;
    for (const issue of enabledIssues) {
      if (issue.startIndex < cursor) continue;
      result += text.slice(cursor, issue.startIndex) + issue.suggestion;
      cursor = issue.endIndex;
    }
    result += text.slice(cursor);
    return result.trim();
  }, [selectedRecord, disabledIssueIds]);

  const toggleIssueSuggestion = (issueId: string) => {
    setDisabledIssueIds((prev) => {
      const next = new Set(prev);
      if (next.has(issueId)) next.delete(issueId);
      else next.add(issueId);
      return next;
    });
    setIsManualEdit(false);
  };

  const handleSaveFix = async () => {
    if (!selectedRecord) return;
    const textToSave = isManualEdit ? manualText.trim() : computedSuggestedText;
    if (!textToSave) {
      toast.error("Findings text cannot be empty");
      return;
    }

    setIsSaving(true);
    try {
      // Save Executive Summary (EXSUM) TOC section edits via API
      if (selectedRecord.source === "EXSUM" && selectedRecord.exsumSectionId) {
        const exsumRec = exsumRecordRef.current;
        if (!exsumRec) throw new Error("Executive Summary record not loaded");

        const htmlContent = textToSave
          .split(/\n+/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`)
          .join("");

        const rawSections = Array.isArray(exsumRec.sections) ? [...exsumRec.sections] : [];
        let updated = false;
        const nextSections = rawSections.map((s: any) => {
          if (s && (s.id === selectedRecord.exsumSectionId || s.section_id === selectedRecord.exsumSectionId)) {
            updated = true;
            return { ...s, content: htmlContent };
          }
          return s;
        });
        if (!updated) {
          nextSections.push({
            id: selectedRecord.exsumSectionId,
            title: selectedRecord.componentQid,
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
            metadata: exsumRec.metadata || {},
          }),
        });
        if (!res.ok) throw new Error("Failed to update Executive Summary");

        toast.success(`Updated Executive Summary — ${selectedRecord.componentQid}`);
        await fetchFindings();
        return;
      }

      const updatePayload: any = {};
      if (selectedRecord.description === selectedRecord.findings) {
        updatePayload.description = textToSave;
      } else {
        const iData = selectedRecord.inspection_data || {};
        const findingsKey = iData.findings
          ? "findings"
          : iData.finding
          ? "finding"
          : iData.observation
          ? "observation"
          : iData.remarks
          ? "remarks"
          : iData.overall_condition
          ? "overall_condition"
          : iData.component_condition
          ? "component_condition"
          : iData.description
          ? "description"
          : "findings";

        updatePayload.inspection_data = {
          ...iData,
          [findingsKey]: textToSave,
        };
      }

      const { error } = await supabase
        .from("insp_records")
        .update(updatePayload)
        .eq("insp_id", selectedRecord.insp_id);

      if (error) throw error;

      toast.success(`Updated findings for ${selectedRecord.componentQid}`);
      await fetchFindings();
    } catch (err) {
      console.error("Error updating record:", err);
      toast.error("Failed to save corrected findings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddToDictionary = (word: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const clean = word.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
    if (!clean) return;
    setCustomDict((prev) => {
      const next = new Set(prev);
      next.add(clean);
      try {
        window.localStorage.setItem("qaqc_custom_offshore_dict", JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
    toast.success(`Added "${clean}" to Offshore Technical Dictionary`);
  };

  const handleIgnore = () => {
    if (!selectedRecord) return;
    setIgnoredIds((prev) => new Set(prev).add(selectedRecord.insp_id));
    toast.info(`Ignored ${selectedRecord.componentQid} for this session`);
  };

  const renderHighlightedOriginal = (rec: SpellRecord) => {
    const text = rec.findings;
    const issues = rec.issues;
    if (issues.length === 0) return <span>{text}</span>;

    const parts: React.ReactNode[] = [];
    let cursor = 0;
    issues.forEach((iss, idx) => {
      if (iss.startIndex < cursor) return;
      if (iss.startIndex > cursor) {
        parts.push(<span key={`t-${idx}`}>{text.slice(cursor, iss.startIndex)}</span>);
      }
      const isSkipped = disabledIssueIds.has(iss.id);
      parts.push(
        <mark
          key={`m-${iss.id}`}
          title={iss.reason}
          className={cn(
            "px-1 py-0.5 rounded font-semibold underline decoration-wavy underline-offset-2",
            isSkipped
              ? "bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400 decoration-slate-400"
              : iss.category === "Spelling"
              ? "bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 decoration-rose-500"
              : "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 decoration-amber-500"
          )}
        >
          {text.slice(iss.startIndex, iss.endIndex)}
        </mark>
      );
      cursor = iss.endIndex;
    });
    if (cursor < text.length) {
      parts.push(<span key="t-end">{text.slice(cursor)}</span>);
    }
    return parts;
  };

  return (
    <QaqcSectionShell
      title="Spelling & Grammar Review"
      description="Checks inspection finding sentences for spelling typos, grammar agreement, wording consistency, and punctuation."
      icon={<SpellCheckIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
      badgeText={`${activeRecords.length} ${activeRecords.length === 1 ? "Issue" : "Issues"}`}
      badgeTone="blue"
      filteredCount={filteredRecords.length}
      totalCount={activeRecords.length}
      loading={loading}
      loadingText="Analyzing finding sentences for spelling & grammar..."
      isEmpty={activeRecords.length === 0}
      emptyTitle="All Findings Clean!"
      emptyDescription="No spelling or grammar issues detected in the selected inspection records."
      headerActions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
          >
            Offshore Dictionary: {OFFSHORE_TERMS.size + customDict.size} terms
          </Badge>
          {ignoredIds.size > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIgnoredIds(new Set())}
              className="h-8 rounded-lg text-xs font-semibold gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Ignored ({ignoredIds.size})
            </Button>
          )}
        </div>
      }
      toolbar={
        activeRecords.length > 0 ? (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Search QID, type, or finding text..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Select value={modeFilter} onValueChange={(v) => setModeFilter(v as any)}>
                  <SelectTrigger className="h-7.5 w-[115px] text-xs rounded-lg bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800">
                    <SelectValue placeholder="All Modes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Modes</SelectItem>
                    <SelectItem value="ROV">ROV</SelectItem>
                    <SelectItem value="Diving">Diving</SelectItem>
                  </SelectContent>
                </Select>
                {(["ALL", "Spelling", "Grammar", "Technical Wording", "Punctuation & Style"] as const).map((cat) => (
                  <Button
                    key={cat}
                    variant={categoryFilter === cat ? "default" : "outline"}
                    size="sm"
                    onClick={() => setCategoryFilter(cat)}
                    className={cn(
                      "h-7.5 px-2.5 rounded-lg text-xs font-semibold",
                      categoryFilter === cat
                        ? "bg-blue-600 hover:bg-blue-700 text-white"
                        : "bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    )}
                  >
                    {cat === "ALL" ? "All Categories" : cat}
                  </Button>
                ))}
                <FilterClauseToggleButton showAll={showRules} onToggle={() => setShowRules((v) => !v)} />
              </div>
            </div>
            <FilterClauseBanner activeKey={categoryFilter} clauses={SPELL_CLAUSES} showAll={showRules} />
          </div>
        ) : undefined
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        {/* Left: Issue List */}
        <div className="lg:col-span-7">
          <ScrollArea className="h-[540px]">
            <Table>
              <TableHeader className="bg-slate-50/90 dark:bg-slate-800/60 sticky top-0 z-10">
                <TableRow>
                  <SortableTableHead
                    label="QID / Member"
                    sortKey="qid"
                    sortConfig={sortConfig}
                    onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                    className="w-[150px]"
                  />
                  <SortableTableHead
                    label="Type / Mode"
                    sortKey="type"
                    sortConfig={sortConfig}
                    onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                    className="w-[140px]"
                  />
                  <SortableTableHead
                    label="Finding & Issues"
                    sortKey="issues"
                    sortConfig={sortConfig}
                    onSort={(k) => setSortConfig((prev) => toggleSortState(prev, k))}
                  />
                  <TableHead className="text-xs font-bold text-right w-[90px]">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRecords.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-12 text-xs text-slate-400">
                      No matching records found for the current filter.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRecords.map((rec) => {
                    const isSelected = selectedRecord?.insp_id === rec.insp_id;
                    return (
                      <TableRow
                        key={rec.insp_id}
                        onClick={() => setSelectedId(rec.insp_id)}
                        className={cn(
                          "cursor-pointer transition-colors",
                          isSelected
                            ? "bg-blue-50/80 dark:bg-blue-950/40"
                            : "hover:bg-slate-50 dark:hover:bg-slate-800/40"
                        )}
                      >
                        <TableCell className="align-top py-3">
                          <div className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                            {rec.componentQid}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">ID #{rec.insp_id}</div>
                        </TableCell>
                        <TableCell className="align-top py-3">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 line-clamp-1">
                            {rec.inspectionTypeName}
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              "mt-1 text-[10px] px-1.5 py-0 h-4 font-semibold",
                              rec.mode === "ROV"
                                ? "text-blue-600 border-blue-200 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800"
                                : "text-emerald-600 border-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800"
                            )}
                          >
                            {rec.mode}
                          </Badge>
                        </TableCell>
                        <TableCell className="align-top py-3">
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 italic">
                            "{rec.findings}"
                          </p>
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {rec.issues.slice(0, 3).map((iss) => (
                              <Badge
                                key={iss.id}
                                variant="secondary"
                                className={cn(
                                  "text-[10px] px-1.5 py-0 h-4 font-semibold",
                                  iss.category === "Spelling"
                                    ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                                    : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                                )}
                              >
                                {iss.original} → {iss.suggestion}
                              </Badge>
                            ))}
                            {rec.issues.length > 3 && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
                                +{rec.issues.length - 3} more
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="align-top py-3 text-right">
                          <Button
                            size="sm"
                            variant={isSelected ? "default" : "outline"}
                            className={cn(
                              "h-7 px-2.5 text-xs font-semibold gap-1 rounded-lg",
                              isSelected && "bg-blue-600 hover:bg-blue-700 text-white"
                            )}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId(rec.insp_id);
                            }}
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
        </div>

        {/* Right: Issue Details & Correction */}
        <div className="lg:col-span-5 bg-slate-50/40 dark:bg-slate-950/40 p-5 flex flex-col justify-between">
          {!selectedRecord ? (
            <div className="flex flex-col items-center justify-center h-full py-16 text-center text-slate-400">
              <SpellCheckIcon className="h-8 w-8 mb-2 opacity-40" />
              <p className="text-xs font-medium">Select an issue from the list to inspect and correct.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Record Metadata */}
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-blue-600 dark:text-blue-400">
                      {selectedRecord.componentQid}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      #{selectedRecord.insp_id}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedRecord.inspectionTypeName} • {selectedRecord.mode}
                  </p>
                </div>
                <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800 text-[11px] font-bold">
                  {selectedRecord.issues.length} {selectedRecord.issues.length === 1 ? "Finding" : "Findings"}
                </Badge>
              </div>

              {/* Original Finding with Inline Highlights */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Original Finding
                </span>
                <div className="p-3.5 rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {renderHighlightedOriginal(selectedRecord)}
                </div>
              </div>

              {/* Individual Suggestion Options */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Detected Issues & Suggestions (Click to toggle)
                  </span>
                </div>
                <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                  {selectedRecord.issues.map((iss) => {
                    const isEnabled = !disabledIssueIds.has(iss.id);
                    return (
                      <button
                        key={iss.id}
                        type="button"
                        onClick={() => toggleIssueSuggestion(iss.id)}
                        className={cn(
                          "w-full text-left p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2",
                          isEnabled
                            ? "border-blue-200 dark:border-blue-800/80 bg-white dark:bg-slate-900 shadow-xs"
                            : "border-slate-200/70 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/30 opacity-60"
                        )}
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] px-1.5 py-0 h-4 font-bold",
                                iss.category === "Spelling"
                                  ? "text-rose-600 border-rose-200 dark:text-rose-400 dark:border-rose-800"
                                  : iss.category === "Grammar"
                                  ? "text-amber-600 border-amber-200 dark:text-amber-400 dark:border-amber-800"
                                  : iss.category === "Technical Wording"
                                  ? "text-purple-600 border-purple-200 dark:text-purple-400 dark:border-purple-800"
                                  : "text-blue-600 border-blue-200 dark:text-blue-400 dark:border-blue-800"
                              )}
                            >
                              {iss.category}
                            </Badge>
                            <span className="text-xs font-mono line-through text-rose-600 dark:text-rose-400">
                              {iss.original}
                            </span>
                            <ArrowRight className="h-3 w-3 text-slate-400" />
                            <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {iss.suggestion}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{iss.reason}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                          {iss.category === "Spelling" && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => handleAddToDictionary(iss.original, e)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleAddToDictionary(iss.original, e as any);
                              }}
                              title="Add to Offshore Technical Dictionary"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <BookPlus className="h-3 w-3" />
                              Dict
                            </span>
                          )}
                          <span
                            className={cn(
                              "h-5 w-5 rounded-md flex items-center justify-center border",
                              isEnabled
                                ? "bg-blue-600 border-blue-600 text-white"
                                : "border-slate-300 dark:border-slate-700 text-transparent"
                            )}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Suggested / Manual Finding */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Sparkles className="h-3 w-3 text-emerald-500" />
                    {isManualEdit ? "Manual Edit" : "Suggested Finding"}
                  </span>
                  {isManualEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsManualEdit(false);
                        setManualText(computedSuggestedText);
                      }}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Reset to Suggested
                    </button>
                  )}
                </div>

                {isManualEdit ? (
                  <Textarea
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    rows={4}
                    className="text-xs sm:text-sm leading-relaxed rounded-xl bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                    placeholder="Edit finding text..."
                  />
                ) : (
                  <div className="p-3.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {computedSuggestedText}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleIgnore}
                  disabled={isSaving}
                  className="h-9 rounded-xl text-xs font-semibold gap-1.5 border-slate-200 dark:border-slate-700"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  Ignore
                </Button>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (!isManualEdit) setManualText(computedSuggestedText);
                      setIsManualEdit((prev) => !prev);
                    }}
                    disabled={isSaving}
                    className="h-9 rounded-xl text-xs font-semibold gap-1.5 border-slate-200 dark:border-slate-700"
                  >
                    {isManualEdit ? <X className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
                    {isManualEdit ? "Cancel Edit" : "Edit Manually"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveFix}
                    disabled={isSaving}
                    className="h-9 px-4 rounded-xl text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                  >
                    {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Accept & Save
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </QaqcSectionShell>
  );
}
