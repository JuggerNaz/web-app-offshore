"use client";

import React, { useMemo, useState } from "react";
import useSWR from "swr";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  History,
  Loader2,
  Printer,
  Sparkles,
  Video,
  FolderKanban,
  Calendar,
  CornerDownRight,
} from "lucide-react";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

export interface HistoricalViewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentItem: any | null;
  structureId: string;
  jobpacks: any[];
  inspectionTypeMap: Record<string, { name: string; mode: string }>;
  priorityColors: Record<string, string>;
  onOpenEvidence: (item: any, category: "anomalies" | "findings") => void;
  onPrintReport: (item: any) => void;
}

interface SimilarityResult {
  level: "none" | "similar" | "exact";
  score: number;
  reasons: string[];
}

function normalizeText(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeDescription(text: string): Set<string> {
  const stopWords = new Set([
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "from",
    "into",
    "was",
    "were",
    "are",
    "has",
    "have",
    "had",
    "not",
    "but",
    "been",
    "being",
    "at",
    "by",
    "on",
    "of",
    "to",
    "in",
  ]);
  const tokens = normalizeText(text)
    .split(" ")
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  return new Set(tokens);
}

function computeSimilarity(current: any, candidate: any): SimilarityResult {
  if (!current || !candidate) return { level: "none", score: 0, reasons: [] };
  if (Number(current.anomaly_id) === Number(candidate.anomaly_id)) {
    return { level: "none", score: 0, reasons: [] };
  }

  let score = 0;
  const reasons: string[] = [];

  const curCode = normalizeText(current.defect_type_code);
  const candCode = normalizeText(candidate.defect_type_code);
  const sameCode = Boolean(curCode && candCode && curCode === candCode);
  if (sameCode) {
    score += 40;
    reasons.push("Same defect code");
  }

  const curCat = normalizeText(current.defect_category_code);
  const candCat = normalizeText(candidate.defect_category_code);
  const sameCat = Boolean(curCat && candCat && curCat === candCat);
  if (sameCat) {
    score += 30;
    reasons.push("Same defect type");
  }

  const curInspType = normalizeText(current.inspection?.inspection_type_code);
  const candInspType = normalizeText(candidate.inspection?.inspection_type_code);
  const sameInspType = Boolean(curInspType && candInspType && curInspType === candInspType);
  if (sameInspType) {
    score += 10;
    reasons.push("Same inspection type");
  }

  const curDesc = normalizeText(current.defect_description);
  const candDesc = normalizeText(candidate.defect_description);
  const sameDesc = Boolean(curDesc && candDesc && curDesc === candDesc);
  if (curDesc && candDesc) {
    if (sameDesc) {
      score += 35;
      reasons.push("Identical description");
    } else {
      const a = tokenizeDescription(curDesc);
      const b = tokenizeDescription(candDesc);
      if (a.size > 0 && b.size > 0) {
        let overlap = 0;
        a.forEach((tok) => {
          if (b.has(tok)) overlap += 1;
        });
        const union = a.size + b.size - overlap;
        const jaccard = union > 0 ? overlap / union : 0;
        if (jaccard >= 0.2) {
          const pts = Math.round(jaccard * 35);
          score += pts;
          reasons.push(`${Math.round(jaccard * 100)}% desc match`);
        }
      }
    }
  }

  if ((sameCode && sameCat && score >= 85) || (sameCode && sameDesc)) {
    return { level: "exact", score, reasons };
  }
  if ((sameCode && sameCat) || (sameCode && sameInspType) || score >= 50) {
    return { level: "similar", score, reasons };
  }
  return { level: "none", score, reasons };
}

function getContrastTextColor(cssColor: string): string {
  const hexMatch = cssColor.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  let r = 0,
    g = 0,
    b = 0;
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
  } else {
    const rgbMatch = cssColor.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (!rgbMatch) return "#ffffff";
    r = Number(rgbMatch[1]);
    g = Number(rgbMatch[2]);
    b = Number(rgbMatch[3]);
  }
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65 ? "#0f172a" : "#ffffff";
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString();
}

export function HistoricalViewDialog({
  open,
  onOpenChange,
  currentItem,
  structureId,
  jobpacks,
  inspectionTypeMap,
  priorityColors,
  onOpenEvidence,
  onPrintReport,
}: HistoricalViewDialogProps) {
  const [categoryFilter, setCategoryFilter] = useState<"all" | "ANOMALY" | "FINDING">("all");
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  const targetStructureId =
    currentItem?.inspection?.structure_id || currentItem?.structure_id || structureId;
  const targetQid = String(currentItem?.inspection?.structure_components?.q_id || "").trim();
  const targetComponentId = currentItem?.inspection?.component_id;
  const targetCompCode = currentItem?.inspection?.structure_components?.code || "—";

  const historyUrl = useMemo(() => {
    if (!open || !currentItem || !targetStructureId) return null;
    if (!targetQid && !targetComponentId) return null;
    const params = new URLSearchParams({
      mode: "history",
      structure_id: String(targetStructureId),
      include_findings: "1",
      include_evidence: "1",
    });
    if (targetQid) params.set("q_id", targetQid);
    if (targetComponentId) params.set("component_id", String(targetComponentId));
    return `/api/anomalies-findings?${params.toString()}`;
  }, [open, currentItem, targetStructureId, targetQid, targetComponentId]);

  const { data: res, isLoading } = useSWR<{ success: boolean; data: any[] }>(
    historyUrl,
    fetcher
  );

  const allRecords = useMemo(() => res?.data || [], [res]);

  const jobpackMap = useMemo(() => {
    const map = new Map<string, string>();
    (jobpacks || []).forEach((jp: any) => {
      if (jp?.id !== undefined && jp?.id !== null) {
        map.set(String(jp.id), jp.name || `Jobpack #${jp.id}`);
      }
    });
    return map;
  }, [jobpacks]);

  const enrichedRecords = useMemo(() => {
    const latestId = allRecords.length > 0 ? Number(allRecords[0].anomaly_id) : null;
    const currentId = currentItem ? Number(currentItem.anomaly_id) : null;

    return allRecords.map((row: any, idx: number) => {
      const rowId = Number(row.anomaly_id);
      const isCurrent = currentId !== null && rowId === currentId;
      const isLatest = latestId !== null && rowId === latestId && idx === 0;
      const isRectified = row.status === "CLOSED" || row.is_rectified === true;
      const category: "ANOMALY" | "FINDING" =
        row.normalized_category === "FINDING" ||
        String(row.record_category || "").toUpperCase() === "FINDING"
          ? "FINDING"
          : "ANOMALY";
      const jpId = row.inspection?.jobpack_id;
      const jobpackName = jpId
        ? jobpackMap.get(String(jpId)) || `Jobpack #${jpId}`
        : "Unassigned Jobpack";
      const similarity = computeSimilarity(currentItem, row);

      return {
        row,
        rowId,
        isCurrent,
        isLatest,
        isRectified,
        category,
        jobpackName,
        similarity,
      };
    });
  }, [allRecords, currentItem, jobpackMap]);

  // Split into Parent (currently selected item) and Child (all other records sorted latest-first)
  const parentEntry = useMemo(() => {
    const found = enrichedRecords.find((e) => e.isCurrent);
    if (found) return found;
    if (!currentItem) return null;

    const rowId = Number(currentItem.anomaly_id);
    const isRectified =
      currentItem.status === "CLOSED" || currentItem.is_rectified === true;
    const category: "ANOMALY" | "FINDING" =
      currentItem.normalized_category === "FINDING" ||
      String(currentItem.record_category || "").toUpperCase() === "FINDING"
        ? "FINDING"
        : "ANOMALY";
    const jpId = currentItem.inspection?.jobpack_id;
    const jobpackName = jpId
      ? jobpackMap.get(String(jpId)) || `Jobpack #${jpId}`
      : "Unassigned Jobpack";

    return {
      row: currentItem,
      rowId,
      isCurrent: true,
      isLatest: false,
      isRectified,
      category,
      jobpackName,
      similarity: { level: "none" as const, score: 0, reasons: [] },
    };
  }, [enrichedRecords, currentItem, jobpackMap]);

  const childEntries = useMemo(() => {
    return enrichedRecords.filter((e) => !e.isCurrent);
  }, [enrichedRecords]);

  const filteredChildEntries = useMemo(() => {
    if (categoryFilter === "all") return childEntries;
    return childEntries.filter((e) => e.category === categoryFilter);
  }, [childEntries, categoryFilter]);

  const stats = useMemo(() => {
    const jobpackSet = new Set<string>();
    let anomalies = 0;
    let findings = 0;
    let rectified = 0;
    let openCount = 0;
    let similar = 0;

    enrichedRecords.forEach((entry) => {
      jobpackSet.add(entry.jobpackName);
      if (entry.category === "FINDING") findings += 1;
      else anomalies += 1;
      if (entry.isRectified) rectified += 1;
      else openCount += 1;
      if (!entry.isCurrent && entry.similarity.level !== "none") similar += 1;
    });

    const childAnomalies = childEntries.filter((e) => e.category === "ANOMALY").length;
    const childFindings = childEntries.filter((e) => e.category === "FINDING").length;

    return {
      total: enrichedRecords.length,
      campaigns: jobpackSet.size,
      anomalies,
      findings,
      rectified,
      open: openCount,
      similar,
      childTotal: childEntries.length,
      childAnomalies,
      childFindings,
    };
  }, [enrichedRecords, childEntries]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderPriorityBadge = (priority?: string | null) => {
    if (!priority || priority === "N/A") {
      return <span className="text-[11px] text-muted-foreground">—</span>;
    }
    const upperKey = priority.trim().toUpperCase();
    const color = priorityColors[upperKey] || priorityColors[priority] || "#64748b";
    const textColor = getContrastTextColor(color);
    return (
      <Badge
        className="border-none text-[10px] font-semibold px-1.5 py-0.5 whitespace-nowrap"
        style={{ backgroundColor: color, color: textColor }}
      >
        {priority}
      </Badge>
    );
  };

  const renderKindBadge = (category: "ANOMALY" | "FINDING") =>
    category === "FINDING" ? (
      <Badge
        variant="outline"
        className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px] gap-1 whitespace-nowrap"
      >
        <ClipboardCheck className="h-2.5 w-2.5" />
        Finding
      </Badge>
    ) : (
      <Badge
        variant="outline"
        className="bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30 text-[10px] gap-1 whitespace-nowrap"
      >
        <AlertTriangle className="h-2.5 w-2.5" />
        Anomaly
      </Badge>
    );

  const renderStatusBadge = (isRectified: boolean) =>
    isRectified ? (
      <Badge
        variant="outline"
        className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-semibold text-[10px] gap-1 whitespace-nowrap"
      >
        <CheckCircle2 className="h-3 w-3" />
        Rectified
      </Badge>
    ) : (
      <Badge
        variant="outline"
        className="bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30 font-semibold text-[10px] gap-1 whitespace-nowrap"
      >
        <AlertTriangle className="h-3 w-3" />
        Open
      </Badge>
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card text-foreground border-border max-w-6xl w-[96vw] max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-5 pt-4 pb-3 border-b border-border bg-muted/20 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pr-8">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                <History className="h-5 w-5 text-violet-600 dark:text-violet-400" />
                Historical Anomaly &amp; Finding View
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Parent / child history for component{" "}
                <span className="font-mono font-semibold text-foreground">
                  {targetQid || `#${targetComponentId || "—"}`}
                </span>
                {targetCompCode && targetCompCode !== "—" && (
                  <>
                    {" "}
                    (Spec: <span className="font-mono text-foreground">{targetCompCode}</span>)
                  </>
                )}{" "}
                — selected record pinned as Parent; related records listed below latest first.
              </DialogDescription>
            </div>
            {parentEntry && (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 shrink-0">
                <span>Parent:</span>
                <span className="font-mono font-bold">
                  {parentEntry.row.anomaly_ref_no || `#${parentEntry.rowId}`}
                </span>
              </div>
            )}
          </div>

          {/* Summary KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-3">
            <div className="rounded-md border border-border bg-background px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                Total Records
              </div>
              <div className="text-sm font-bold font-mono">{stats.total}</div>
            </div>
            <div className="rounded-md border border-border bg-background px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                Jobpacks
              </div>
              <div className="text-sm font-bold font-mono">{stats.campaigns}</div>
            </div>
            <div className="rounded-md border border-rose-500/20 bg-rose-500/5 px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-rose-600 dark:text-rose-400 font-semibold">
                Anomalies
              </div>
              <div className="text-sm font-bold font-mono text-rose-600 dark:text-rose-400">
                {stats.anomalies}
              </div>
            </div>
            <div className="rounded-md border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-semibold">
                Findings
              </div>
              <div className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {stats.findings}
              </div>
            </div>
            <div className="rounded-md border border-border bg-background px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                Open / Rectified
              </div>
              <div className="text-sm font-bold font-mono">
                <span className="text-rose-600 dark:text-rose-400">{stats.open}</span>
                <span className="text-muted-foreground mx-1">/</span>
                <span className="text-emerald-600 dark:text-emerald-400">{stats.rectified}</span>
              </div>
            </div>
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-amber-700 dark:text-amber-300 font-semibold">
                Similar Matches
              </div>
              <div className="text-sm font-bold font-mono text-amber-700 dark:text-amber-300">
                {stats.similar}
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-auto p-4 sm:p-5 space-y-4">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-16 gap-2.5">
              <Loader2 className="h-7 w-7 animate-spin text-violet-600 dark:text-violet-400" />
              <p className="text-xs text-muted-foreground">
                Loading historical records across campaigns...
              </p>
            </div>
          ) : (
            <>
              {/* PARENT RECORD (Currently Selected Item) */}
              {parentEntry && (() => {
                const { row, rowId, isLatest, isRectified, category, jobpackName } = parentEntry;
                const refNo =
                  row.anomaly_ref_no ||
                  `${category === "FINDING" ? "FIND" : "ANOM"}-${rowId}`;
                const inspTypeCode = row.inspection?.inspection_type_code;
                const inspTypeInfo = inspectionTypeMap[inspTypeCode];
                const inspTypeLabel = inspTypeInfo
                  ? `${inspTypeInfo.name}${inspTypeInfo.mode ? ` (${inspTypeInfo.mode})` : ""}`
                  : inspTypeCode || "—";
                const evidence = row.evidence_counts || { photos: 0, videos: 0, total: 0 };

                return (
                  <div className="rounded-lg border-2 border-sky-500/60 bg-sky-500/[0.06] dark:bg-sky-500/[0.12] overflow-hidden shadow-xs">
                    <div className="px-4 py-2 bg-sky-500/15 dark:bg-sky-500/20 border-b border-sky-500/30 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-sky-600 hover:bg-sky-600 text-white border-none text-[10px] font-bold px-2 py-0.5">
                          PARENT / CURRENT
                        </Badge>
                        {isLatest && (
                          <Badge className="bg-violet-600 hover:bg-violet-600 text-white border-none text-[10px] font-bold px-2 py-0.5">
                            LATEST
                          </Badge>
                        )}
                        <span className="font-mono font-bold text-sm text-foreground">
                          {refNo}
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          (ID: #{rowId})
                        </span>
                        {renderKindBadge(category)}
                        {renderPriorityBadge(row.priority_code)}
                        {renderStatusBadge(isRectified)}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenEvidence(
                              row,
                              category === "FINDING" ? "findings" : "anomalies"
                            )
                          }
                          title="Open Evidence & Attachments"
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-background hover:bg-primary/10 px-2 py-0.5 text-[11px] font-medium transition-colors"
                        >
                          <span className="inline-flex items-center gap-0.5 text-sky-600 dark:text-sky-400">
                            <Camera className="h-3 w-3" />
                            <span className="font-mono">{evidence.photos}</span>
                          </span>
                          <span className="text-border">|</span>
                          <span className="inline-flex items-center gap-0.5 text-violet-600 dark:text-violet-400">
                            <Video className="h-3 w-3" />
                            <span className="font-mono">{evidence.videos}</span>
                          </span>
                        </button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs gap-1 bg-background"
                          onClick={() => onPrintReport(row)}
                        >
                          <Printer className="h-3.5 w-3.5 text-primary" />
                          Print
                        </Button>
                      </div>
                    </div>

                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                          Jobpack / Date
                        </div>
                        <div className="font-medium text-foreground mt-0.5 flex items-center gap-1">
                          <FolderKanban className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className="truncate">{jobpackName}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground font-mono mt-0.5 flex items-center gap-1">
                          <Calendar className="h-2.5 w-2.5 shrink-0" />
                          {formatDate(row.inspection?.inspection_date)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                          SOW Report
                        </div>
                        <div className="font-mono font-medium text-foreground mt-0.5">
                          {row.inspection?.sow_report_no || "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                          Inspection Type
                        </div>
                        <div className="font-medium text-foreground mt-0.5">
                          {inspTypeLabel}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                          Code / Type
                        </div>
                        <div className="font-mono font-medium text-foreground mt-0.5">
                          {row.defect_type_code || "—"}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {row.defect_category_code || "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                          Description / Findings
                        </div>
                        <p className="text-foreground mt-0.5 leading-snug">
                          {row.defect_description || row.defect_category_code || "—"}
                        </p>
                      </div>
                    </div>

                    {isRectified && (
                      <div className="px-4 py-2 border-t border-emerald-500/30 bg-emerald-500/10 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px]">
                        <span className="font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">
                          Rectified
                        </span>
                        <span>
                          <span className="text-muted-foreground">Date:</span>{" "}
                          <span className="font-mono font-semibold">{formatDate(row.rectified_date)}</span>
                        </span>
                        {row.reviewed_by && (
                          <span>
                            <span className="text-muted-foreground">Evaluated:</span>{" "}
                            <span className="font-medium">{row.reviewed_by}</span>
                          </span>
                        )}
                        {row.approved_by && (
                          <span>
                            <span className="text-muted-foreground">Approved:</span>{" "}
                            <span className="font-medium">{row.approved_by}</span>
                          </span>
                        )}
                        {row.follow_up_notes && (
                          <span className="italic text-foreground/90">
                            &ldquo;{row.follow_up_notes}&rdquo;
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* CHILD RECORDS SECTION HEADER + FILTERS + LEGEND */}
              <div className="pl-2 sm:pl-4 border-l-2 border-border space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      <CornerDownRight className="h-4 w-4 text-primary" />
                      Related / Historical Child Records ({filteredChildEntries.length})
                    </div>

                    <div className="inline-flex items-center rounded-md border border-border bg-background p-0.5 gap-0.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={categoryFilter === "all" ? "default" : "ghost"}
                        onClick={() => setCategoryFilter("all")}
                        className="h-6 px-2 text-[11px] font-semibold"
                      >
                        All ({stats.childTotal})
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={categoryFilter === "ANOMALY" ? "default" : "ghost"}
                        onClick={() => setCategoryFilter("ANOMALY")}
                        className={`h-6 px-2 text-[11px] font-semibold ${
                          categoryFilter === "ANOMALY"
                            ? "bg-rose-600 hover:bg-rose-700 text-white"
                            : ""
                        }`}
                      >
                        Anomalies ({stats.childAnomalies})
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={categoryFilter === "FINDING" ? "default" : "ghost"}
                        onClick={() => setCategoryFilter("FINDING")}
                        className={`h-6 px-2 text-[11px] font-semibold ${
                          categoryFilter === "FINDING"
                            ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                            : ""
                        }`}
                      >
                        Findings ({stats.childFindings})
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-violet-500/80" />
                      Latest Record
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-sky-500/80" />
                      Parent / Current
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/80" />
                      Similar / Matching
                    </span>
                  </div>
                </div>

                {filteredChildEntries.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border py-10 text-center space-y-1">
                    <p className="text-sm font-medium text-foreground">
                      No other historical records found for this QID.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {categoryFilter !== "all"
                        ? "Switch the filter back to All to include both anomalies and findings."
                        : "The Parent record above is the only entry recorded for this component."}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-border overflow-x-auto bg-card">
                    <table className="w-full text-[11px]">
                      <thead className="bg-muted/80 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="w-6 px-1.5 py-2" />
                          <th className="px-2 py-2 text-left font-semibold whitespace-nowrap">
                            Ref No. / Tags
                          </th>
                          <th className="px-1.5 py-2 text-left font-semibold whitespace-nowrap">
                            Kind
                          </th>
                          <th className="px-1.5 py-2 text-left font-semibold whitespace-nowrap">
                            Jobpack / Date
                          </th>
                          <th className="px-1.5 py-2 text-left font-semibold whitespace-nowrap">
                            SOW
                          </th>
                          <th className="px-1.5 py-2 text-left font-semibold whitespace-nowrap">
                            Insp. Type
                          </th>
                          <th className="px-1.5 py-2 text-left font-semibold whitespace-nowrap">
                            Code / Type
                          </th>
                          <th className="px-1.5 py-2 text-left font-semibold">
                            Description / Findings
                          </th>
                          <th className="px-1.5 py-2 text-left font-semibold whitespace-nowrap">
                            Priority
                          </th>
                          <th className="px-1.5 py-2 text-left font-semibold whitespace-nowrap">
                            Status
                          </th>
                          <th className="px-1.5 py-2 text-left font-semibold whitespace-nowrap">
                            Evidence
                          </th>
                          <th className="px-2 py-2 text-right font-semibold whitespace-nowrap">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filteredChildEntries.map(
                          ({
                            row,
                            rowId,
                            isLatest,
                            isRectified,
                            category,
                            jobpackName,
                            similarity,
                          }) => {
                            const isExpanded = Boolean(expandedIds[rowId]);
                            const refNo =
                              row.anomaly_ref_no ||
                              `${category === "FINDING" ? "FIND" : "ANOM"}-${rowId}`;
                            const inspTypeCode = row.inspection?.inspection_type_code;
                            const inspTypeInfo = inspectionTypeMap[inspTypeCode];
                            const inspTypeLabel = inspTypeInfo
                              ? `${inspTypeInfo.name}${inspTypeInfo.mode ? ` (${inspTypeInfo.mode})` : ""}`
                              : inspTypeCode || "—";
                            const evidence = row.evidence_counts || {
                              photos: 0,
                              videos: 0,
                              total: 0,
                            };

                            let rowClass = "hover:bg-muted/40 transition-colors";
                            if (isLatest) {
                              rowClass =
                                "bg-violet-500/[0.08] dark:bg-violet-500/[0.14] border-l-4 border-l-violet-500 hover:bg-violet-500/[0.12]";
                            } else if (similarity.level !== "none") {
                              rowClass =
                                "bg-amber-500/[0.09] dark:bg-amber-500/[0.14] border-l-4 border-l-amber-500 hover:bg-amber-500/[0.13]";
                            }

                            return (
                              <React.Fragment key={rowId}>
                                <tr className={rowClass}>
                                  <td className="px-1.5 py-2 align-top">
                                    <button
                                      type="button"
                                      onClick={() => toggleExpand(rowId)}
                                      className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                      title={
                                        isExpanded
                                          ? "Hide rectification & inspection details"
                                          : "Show rectification & inspection details"
                                      }
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="h-3.5 w-3.5" />
                                      ) : (
                                        <ChevronRight className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                  </td>

                                  <td className="px-2 py-2 align-top whitespace-nowrap">
                                    <div className="font-mono font-bold text-foreground">
                                      {refNo}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                      <span className="text-[10px] font-mono text-muted-foreground">
                                        #{rowId}
                                      </span>
                                      {isLatest && (
                                        <Badge className="bg-violet-600 hover:bg-violet-600 text-white border-none text-[9px] px-1.5 py-0 h-4 font-bold">
                                          LATEST
                                        </Badge>
                                      )}
                                      {similarity.level !== "none" && (
                                        <Badge
                                          className="bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 text-[9px] px-1.5 py-0 h-4 font-semibold gap-0.5"
                                          title={similarity.reasons.join(" • ")}
                                        >
                                          <Sparkles className="h-2.5 w-2.5" />
                                          {similarity.level === "exact" ? "Exact" : "Similar"}
                                        </Badge>
                                      )}
                                    </div>
                                  </td>

                                  <td className="px-1.5 py-2 align-top whitespace-nowrap">
                                    {renderKindBadge(category)}
                                  </td>

                                  <td className="px-1.5 py-2 align-top whitespace-nowrap">
                                    <div
                                      className="font-medium text-foreground truncate max-w-[130px]"
                                      title={jobpackName}
                                    >
                                      {jobpackName}
                                    </div>
                                    <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                                      {formatDate(row.inspection?.inspection_date)}
                                    </div>
                                  </td>

                                  <td className="px-1.5 py-2 align-top whitespace-nowrap font-mono text-foreground">
                                    {row.inspection?.sow_report_no || "—"}
                                  </td>

                                  <td className="px-1.5 py-2 align-top max-w-[105px]">
                                    <span className="line-clamp-2" title={inspTypeLabel}>
                                      {inspTypeLabel}
                                    </span>
                                  </td>

                                  <td className="px-1.5 py-2 align-top max-w-[110px]">
                                    <div className="font-mono font-medium text-foreground truncate">
                                      {row.defect_type_code || "—"}
                                    </div>
                                    <div className="text-[10px] text-muted-foreground truncate">
                                      {row.defect_category_code || "—"}
                                    </div>
                                  </td>

                                  <td className="px-1.5 py-2 align-top max-w-[180px]">
                                    <p
                                      className="line-clamp-2 text-foreground"
                                      title={
                                        row.defect_description || row.defect_category_code || ""
                                      }
                                    >
                                      {row.defect_description || row.defect_category_code || "—"}
                                    </p>
                                    {similarity.reasons.length > 0 && (
                                      <p className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5 leading-tight">
                                        {similarity.reasons.join(" · ")}
                                      </p>
                                    )}
                                  </td>

                                  <td className="px-1.5 py-2 align-top whitespace-nowrap">
                                    {renderPriorityBadge(row.priority_code)}
                                  </td>

                                  <td className="px-1.5 py-2 align-top whitespace-nowrap">
                                    {renderStatusBadge(isRectified)}
                                  </td>

                                  <td className="px-1.5 py-2 align-top whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenEvidence(
                                          row,
                                          category === "FINDING" ? "findings" : "anomalies"
                                        )
                                      }
                                      title="Open Original Evidence & Attachments"
                                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background hover:bg-primary/10 hover:border-primary/40 px-1.5 py-0.5 text-[10px] font-medium transition-colors"
                                    >
                                      <span className="inline-flex items-center gap-0.5 text-sky-600 dark:text-sky-400">
                                        <Camera className="h-3 w-3" />
                                        <span className="font-mono">{evidence.photos}</span>
                                      </span>
                                      <span className="text-border">|</span>
                                      <span className="inline-flex items-center gap-0.5 text-violet-600 dark:text-violet-400">
                                        <Video className="h-3 w-3" />
                                        <span className="font-mono">{evidence.videos}</span>
                                      </span>
                                    </button>
                                  </td>

                                  <td className="px-2 py-2 align-top whitespace-nowrap text-right">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 w-7 p-0 text-muted-foreground hover:text-primary"
                                      title="Print Report"
                                      onClick={() => onPrintReport(row)}
                                    >
                                      <Printer className="h-3.5 w-3.5" />
                                    </Button>
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr className="bg-muted/20">
                                    <td colSpan={12} className="px-5 py-3">
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                                        <div className="rounded-md border border-border bg-background p-3 space-y-1.5">
                                          <div className="text-[10px] font-bold uppercase tracking-wider text-primary">
                                            Inspection Context
                                          </div>
                                          <div className="grid grid-cols-2 gap-1.5">
                                            <span className="text-muted-foreground">
                                              Dive / ROV Job:
                                            </span>
                                            <span className="font-mono font-medium">
                                              {row.inspection?.insp_dive_jobs?.job_no ||
                                                row.inspection?.insp_rov_jobs?.job_no ||
                                                "—"}
                                            </span>
                                            <span className="text-muted-foreground">
                                              Tape / Counter:
                                            </span>
                                            <span className="font-mono font-medium">
                                              {row.inspection?.insp_video_tapes?.tape_no || "—"} /{" "}
                                              {row.inspection?.tape_count_no || "—"}
                                            </span>
                                            <span className="text-muted-foreground col-span-2 mt-1">
                                              Full Description:
                                            </span>
                                            <span className="col-span-2 text-foreground bg-muted/30 rounded p-2 border border-border/60">
                                              {row.defect_description ||
                                                row.defect_category_code ||
                                                "—"}
                                            </span>
                                          </div>
                                        </div>

                                        <div
                                          className={`rounded-md border p-3 space-y-1.5 ${
                                            isRectified
                                              ? "border-emerald-500/30 bg-emerald-500/5"
                                              : "border-border bg-background"
                                          }`}
                                        >
                                          <div
                                            className={`text-[10px] font-bold uppercase tracking-wider ${
                                              isRectified
                                                ? "text-emerald-700 dark:text-emerald-400"
                                                : "text-muted-foreground"
                                            }`}
                                          >
                                            {isRectified
                                              ? "Rectification History"
                                              : "Rectification Status"}
                                          </div>
                                          {isRectified ? (
                                            <div className="grid grid-cols-2 gap-1.5">
                                              <span className="text-muted-foreground">
                                                Rectified Date:
                                              </span>
                                              <span className="font-mono font-semibold">
                                                {formatDate(row.rectified_date)}
                                              </span>
                                              <span className="text-muted-foreground">
                                                Evaluated By:
                                              </span>
                                              <span className="font-medium">
                                                {row.reviewed_by || "—"}
                                              </span>
                                              <span className="text-muted-foreground">
                                                Approved By:
                                              </span>
                                              <span className="font-medium">
                                                {row.approved_by || "—"}
                                              </span>
                                              {row.follow_up_notes && (
                                                <>
                                                  <span className="text-muted-foreground col-span-2 mt-1">
                                                    Resolution Notes:
                                                  </span>
                                                  <span className="col-span-2 text-foreground bg-background rounded p-2 border border-border/60 italic">
                                                    {row.follow_up_notes}
                                                  </span>
                                                </>
                                              )}
                                            </div>
                                          ) : (
                                            <p className="text-muted-foreground">
                                              Currently{" "}
                                              <strong className="text-rose-600 dark:text-rose-400">
                                                Open
                                              </strong>{" "}
                                              — no rectification recorded yet.
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          }
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
