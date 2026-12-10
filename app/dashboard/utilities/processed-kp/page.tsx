"use client";

import React, { useState, useMemo, useRef } from "react";
import useSWR from "swr";
import * as XLSX from "xlsx";
import { saveAs } from "file-saver";
import { toast } from "sonner";
import {
  Download,
  Upload,
  RotateCcw,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Search,
  RefreshCw,
  ShieldAlert,
  ArrowRight,
  Loader2,
  Database,
  Filter,
} from "lucide-react";
import { fetcher } from "@/utils/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface ScopeState {
  structureId: string;
  jobpackId: string;
  sowReportNo: string;
}

function parseTxtToRows(text: string): Record<string, any>[] {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) return [];

  const delimiter = lines[0].includes("\t") ? "\t" : lines[0].includes("|") ? "|" : ",";
  const headers = lines[0].split(delimiter).map((h) => h.trim().replace(/^"|"$/g, ""));

  return lines.slice(1).map((line) => {
    const cells = line.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ""));
    const obj: Record<string, any> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = cells[idx] ?? "";
    });
    return obj;
  });
}

async function parseUploadedFile(file: File): Promise<{ rows: Record<string, any>[]; sheetName?: string; sheetNames?: string[] }> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (ext === "txt" || ext === "csv" || ext === "tsv") {
    const text = await file.text();
    return { rows: parseTxtToRows(text) };
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  if (!wb.SheetNames.length) return { rows: [] };

  // Prefer the first visible sheet that contains an Inspection ID column
  const hiddenSet = new Set(
    (wb.Workbook?.Sheets || [])
      .filter((s: any) => s?.Hidden && s.Hidden !== 0)
      .map((s: any) => s.name)
  );

  let chosenSheet = wb.SheetNames.find((name) => !hiddenSet.has(name)) || wb.SheetNames[0];
  let chosenRows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[chosenSheet], { defval: "" });

  for (const name of wb.SheetNames) {
    if (hiddenSet.has(name)) continue;
    const candidateRows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[name], { defval: "" });
    if (candidateRows.length > 0) {
      const keys = Object.keys(candidateRows[0]).map((k) => k.toLowerCase().replace(/[^a-z0-9]/g, ""));
      if (keys.includes("inspectionid") || keys.includes("inspid")) {
        chosenSheet = name;
        chosenRows = candidateRows;
        break;
      }
    }
  }

  return {
    rows: chosenRows,
    sheetName: chosenSheet,
    sheetNames: wb.SheetNames,
  };
}

export default function ProcessedKpUtilityPage() {
  const [activeTab, setActiveTab] = useState<string>("export");

  // ─── Scope Selectors (shared across Export & Rollback) ──────────────────────
  const [exportScope, setExportScope] = useState<ScopeState>({
    structureId: "",
    jobpackId: "",
    sowReportNo: "",
  });
  const [rollbackScope, setRollbackScope] = useState<ScopeState>({
    structureId: "",
    jobpackId: "",
    sowReportNo: "",
  });

  // Fetch Pipelines
  const { data: structuresRes, isLoading: loadingStructures } = useSWR<any>("/api/structures", fetcher);

  const pipelines = useMemo(() => {
    const list = structuresRes?.data || [];
    return list
      .filter((s: any) => String(s.str_type || "").toUpperCase() === "PIPELINE")
      .sort((a: any, b: any) => String(a.str_name || "").localeCompare(String(b.str_name || "")));
  }, [structuresRes]);

  // Cascading Jobpacks & SOW Report Nos. for Export tab
  const { data: exportJpRes, isLoading: loadingExportJps } = useSWR<any>(
    exportScope.structureId
      ? `/api/utilities/processed-kp/filters?structure_id=${exportScope.structureId}`
      : null,
    fetcher
  );
  const { data: exportSowRes, isLoading: loadingExportSows } = useSWR<any>(
    exportScope.structureId && exportScope.jobpackId
      ? `/api/utilities/processed-kp/filters?structure_id=${exportScope.structureId}&jobpack_id=${exportScope.jobpackId}`
      : null,
    fetcher
  );

  // Cascading Jobpacks & SOW Report Nos. for Rollback tab
  const { data: rollbackJpRes, isLoading: loadingRollbackJps } = useSWR<any>(
    rollbackScope.structureId
      ? `/api/utilities/processed-kp/filters?structure_id=${rollbackScope.structureId}`
      : null,
    fetcher
  );
  const { data: rollbackSowRes, isLoading: loadingRollbackSows } = useSWR<any>(
    rollbackScope.structureId && rollbackScope.jobpackId
      ? `/api/utilities/processed-kp/filters?structure_id=${rollbackScope.structureId}&jobpack_id=${rollbackScope.jobpackId}`
      : null,
    fetcher
  );

  const exportJobpacks: any[] = useMemo(() => exportJpRes?.jobpacks || [], [exportJpRes]);
  const exportSowOptions: string[] = useMemo(() => exportSowRes?.sowReportNos || [], [exportSowRes]);

  const rollbackJobpacks: any[] = useMemo(() => rollbackJpRes?.jobpacks || [], [rollbackJpRes]);
  const rollbackSowOptions: string[] = useMemo(() => rollbackSowRes?.sowReportNos || [], [rollbackSowRes]);

  // ─── Export State ───────────────────────────────────────────────────────────
  const [exportFormat, setExportFormat] = useState<"xlsx" | "txt">("xlsx");
  const [exportPreviewRows, setExportPreviewRows] = useState<any[]>([]);
  const [exportPipelineTitle, setExportPipelineTitle] = useState<string>("");
  const [loadingExportPreview, setLoadingExportPreview] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportSearch, setExportSearch] = useState("");
  const [exportPage, setExportPage] = useState<number>(1);
  const [exportPageSize, setExportPageSize] = useState<number>(250); // 0 = All

  const handleLoadExportPreview = async () => {
    if (!exportScope.structureId || !exportScope.jobpackId || !exportScope.sowReportNo) {
      toast.error("Please select Pipeline, Jobpack, and SOW Report No.");
      return;
    }
    setLoadingExportPreview(true);
    try {
      const params = new URLSearchParams({
        structure_id: exportScope.structureId,
        jobpack_id: exportScope.jobpackId,
        sow_report_no: exportScope.sowReportNo || "ALL",
      });
      const res = await fetch(`/api/utilities/processed-kp/export?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load records");
      setExportPreviewRows(json.data || []);
      setExportPipelineTitle(json.pipelineTitle || "");
      toast.success(`Loaded ${json.totalCount} pipeline inspection record(s).`);
    } catch (err: any) {
      toast.error(err.message || "Failed to load preview");
    } finally {
      setLoadingExportPreview(false);
    }
  };

  const handleExportDownload = async () => {
    if (!exportScope.structureId || !exportScope.jobpackId || !exportScope.sowReportNo) {
      toast.error("Please select Pipeline, Jobpack, and SOW Report No.");
      return;
    }
    setIsExporting(true);
    try {
      const res = await fetch("/api/utilities/processed-kp/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          structure_id: Number(exportScope.structureId),
          jobpack_id: Number(exportScope.jobpackId),
          sow_report_no: exportScope.sowReportNo || "ALL",
          format: exportFormat,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Export failed");
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match ? match[1] : `ProcessedKP_Export.${exportFormat}`;
      const exportedCount = res.headers.get("X-Exported-Count") || "0";

      saveAs(blob, filename);
      toast.success(`Exported ${exportedCount} record(s) to ${filename}`);
    } catch (err: any) {
      toast.error(err.message || "Export failed");
    } finally {
      setIsExporting(false);
    }
  };

  const filteredExportRows = useMemo(() => {
    const q = exportSearch.trim().toLowerCase();
    if (!q) return exportPreviewRows;
    return exportPreviewRows.filter((r) =>
      [
        r["Inspection ID"],
        r["SOW Report No."],
        r["Event Name"],
        r["Event Type"],
        r["Findings"],
        r["FP or KP"],
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [exportPreviewRows, exportSearch]);

  const paginatedExportRows = useMemo(() => {
    if (exportPageSize === 0) return filteredExportRows;
    const start = (exportPage - 1) * exportPageSize;
    return filteredExportRows.slice(start, start + exportPageSize);
  }, [filteredExportRows, exportPage, exportPageSize]);

  const exportTotalPages = useMemo(() => {
    if (exportPageSize === 0) return 1;
    return Math.max(1, Math.ceil(filteredExportRows.length / exportPageSize));
  }, [filteredExportRows.length, exportPageSize]);

  // ─── Import State ───────────────────────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importFileName, setImportFileName] = useState<string>("");
  const [importFileMeta, setImportFileMeta] = useState<{
    size: number;
    lastModified: number;
    sheetName?: string;
    sheetNames?: string[];
  } | null>(null);
  const [parsedImportRows, setParsedImportRows] = useState<Record<string, any>[]>([]);
  const [importPreview, setImportPreview] = useState<any>(null);
  const [importSubTab, setImportSubTab] = useState<"matched" | "rejected">("matched");
  const [strictCountCheck, setStrictCountCheck] = useState<boolean>(true);
  const [loadingImportPreview, setLoadingImportPreview] = useState(false);
  const [applyingImport, setApplyingImport] = useState(false);
  const [applyResult, setApplyResult] = useState<any>(null);
  const [importMatchedPage, setImportMatchedPage] = useState<number>(1);
  const [importMatchedPageSize, setImportMatchedPageSize] = useState<number>(250); // 0 = All
  const [importSearch, setImportSearch] = useState<string>("");
  const [showChangedOnly, setShowChangedOnly] = useState<boolean>(false);
  const [showFormatGuide, setShowFormatGuide] = useState<boolean>(true);

  const isRowChanged = (m: any) =>
    String(m.current_fp_kp ?? "").trim() !== String(m.new_fp_kp ?? "").trim() ||
    String(m.current_northing ?? "").trim() !== String(m.new_northing ?? "").trim() ||
    String(m.current_easting ?? "").trim() !== String(m.new_easting ?? "").trim();

  const importMatchedAll: any[] = useMemo(() => importPreview?.matched || [], [importPreview]);
  const importChangedCount = useMemo(
    () => importMatchedAll.filter(isRowChanged).length,
    [importMatchedAll]
  );
  const filteredMatchedRows = useMemo(() => {
    let rows = showChangedOnly ? importMatchedAll.filter(isRowChanged) : importMatchedAll;
    const q = importSearch.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (m: any) =>
          String(m.insp_id).includes(q) ||
          String(m.sow_report_no || "").toLowerCase().includes(q) ||
          String(m.new_fp_kp || "").toLowerCase().includes(q) ||
          String(m.new_northing || "").toLowerCase().includes(q) ||
          String(m.new_easting || "").toLowerCase().includes(q)
      );
    }
    return rows;
  }, [importMatchedAll, showChangedOnly, importSearch]);
  const paginatedMatchedRows = useMemo(() => {
    if (importMatchedPageSize === 0) return filteredMatchedRows;
    const start = (importMatchedPage - 1) * importMatchedPageSize;
    return filteredMatchedRows.slice(start, start + importMatchedPageSize);
  }, [filteredMatchedRows, importMatchedPage, importMatchedPageSize]);
  const importMatchedTotalPages = useMemo(() => {
    if (importMatchedPageSize === 0) return 1;
    return Math.max(1, Math.ceil(filteredMatchedRows.length / importMatchedPageSize));
  }, [filteredMatchedRows.length, importMatchedPageSize]);

  const handleClearImport = () => {
    setImportFileName("");
    setImportFileMeta(null);
    setParsedImportRows([]);
    setImportPreview(null);
    setApplyResult(null);
    setImportMatchedPage(1);
    setShowChangedOnly(false);
  };

  const handleFileSelected = async (file: File) => {
    // Clear previous preview immediately so stale data never remains while re-uploading
    setImportFileName(file.name);
    setImportFileMeta({ size: file.size, lastModified: file.lastModified });
    setParsedImportRows([]);
    setImportPreview(null);
    setApplyResult(null);
    setImportMatchedPage(1);
    setShowChangedOnly(false);
    setLoadingImportPreview(true);
    try {
      const { rows, sheetName, sheetNames } = await parseUploadedFile(file);
      setImportFileMeta({ size: file.size, lastModified: file.lastModified, sheetName, sheetNames });
      if (rows.length === 0) {
        toast.error("The uploaded file contains no data rows.");
        return;
      }
      setParsedImportRows(rows);

      const res = await fetch("/api/utilities/processed-kp/import", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "preview", rows }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to validate import file");

      setImportPreview(json);
      if ((json.rejected || []).length > 0 && (json.matched || []).length === 0) {
        setImportSubTab("rejected");
      } else {
        setImportSubTab("matched");
      }
      toast.success(
        `Validated ${json.summary?.totalRows ?? rows.length} row(s): ${json.summary?.matchedCount ?? 0} matched, ${json.summary?.rejectedCount ?? 0} rejected.`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to parse or validate file");
      setImportPreview(null);
    } finally {
      setLoadingImportPreview(false);
    }
  };

  const handleApplyImport = async () => {
    if (!parsedImportRows.length || !importPreview) return;
    if (strictCountCheck && importPreview.countCheck && !importPreview.countCheck.isCountMatch) {
      toast.error("Record count does not match the exported batch. Uncheck strict count check or fix the file.");
      return;
    }
    setApplyingImport(true);
    try {
      const res = await fetch("/api/utilities/processed-kp/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "apply",
          rows: parsedImportRows,
          strictCountCheck,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to apply processed KP update");

      setApplyResult(json);
      toast.success(
        `Updated ${json.summary?.updatedCount ?? 0} record(s). Raw values preserved for ${json.summary?.rawPreservedCount ?? 0} previously processed record(s).`
      );
    } catch (err: any) {
      toast.error(err.message || "Apply failed");
    } finally {
      setApplyingImport(false);
    }
  };

  const handleDownloadRejected = (format: "xlsx" | "txt") => {
    const rejectedList = applyResult?.rejected ?? importPreview?.rejected ?? [];
    if (!rejectedList.length) return;

    const rows = rejectedList.map((r: any) => ({
      "Row No.": r.rowNumber,
      "Inspection ID": r.insp_id,
      "Structure ID": r.structure_id,
      "Jobpack ID": r.jobpack_id,
      "SOW Report No.": r.sow_report_no,
      "Pipeline Title": r.pipeline_title,
      "FP or KP": r.fp_kp,
      "Northing": r.northing,
      "Easting": r.easting,
      "Rejection Reason": r.reason,
    }));

    const filename = `Rejected_ProcessedKP_${new Date().toISOString().slice(0, 10)}.${format}`;
    if (format === "txt") {
      const headers = Object.keys(rows[0]);
      const lines = [
        headers.join("\t"),
        ...rows.map((row: any) => headers.map((h) => String(row[h] ?? "").replace(/[\t\r\n]+/g, " ")).join("\t")),
      ];
      const blob = new Blob([lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
      saveAs(blob, filename);
    } else {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, "Rejected_Records");
      const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
      saveAs(new Blob([out], { type: "application/octet-stream" }), filename);
    }
  };

  // ─── Rollback State ─────────────────────────────────────────────────────────
  const [rollbackRows, setRollbackRows] = useState<any[]>([]);
  const [rollbackStats, setRollbackStats] = useState<{ totalInScope: number; rollbackCount: number } | null>(null);
  const [loadingRollback, setLoadingRollback] = useState(false);
  const [executingRollback, setExecutingRollback] = useState(false);
  const [confirmRollback, setConfirmRollback] = useState(false);
  const [rollbackShowChangedOnly, setRollbackShowChangedOnly] = useState(false);
  const [rollbackSearch, setRollbackSearch] = useState("");
  const [rollbackResult, setRollbackResult] = useState<{
    rolledBackCount: number;
    errorCount: number;
    errors: { insp_id: number; error: string }[];
    timestamp: string;
  } | null>(null);

  const isRollbackRowChanged = (r: any) =>
    String(r.current_fp_kp ?? "").trim() !== String(r.fp_kp_raw ?? "").trim() ||
    String(r.current_northing ?? "").trim() !== String(r.northing_raw ?? "").trim() ||
    String(r.current_easting ?? "").trim() !== String(r.easting_raw ?? "").trim();

  const rollbackChangedCount = useMemo(
    () => rollbackRows.filter(isRollbackRowChanged).length,
    [rollbackRows]
  );

  const filteredRollbackRows = useMemo(() => {
    let rows = rollbackShowChangedOnly ? rollbackRows.filter(isRollbackRowChanged) : rollbackRows;
    const q = rollbackSearch.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (r: any) =>
          String(r.insp_id).includes(q) ||
          String(r.sow_report_no || "").toLowerCase().includes(q) ||
          String(r.event_name || "").toLowerCase().includes(q)
      );
    }
    return rows;
  }, [rollbackRows, rollbackShowChangedOnly, rollbackSearch]);

  const handleLoadRollbackPreview = async () => {
    if (!rollbackScope.structureId || !rollbackScope.jobpackId) {
      toast.error("Please select both a Pipeline and a Jobpack.");
      return;
    }
    setLoadingRollback(true);
    setConfirmRollback(false);
    setRollbackResult(null);
    try {
      const params = new URLSearchParams({
        structure_id: rollbackScope.structureId,
        jobpack_id: rollbackScope.jobpackId,
        sow_report_no: rollbackScope.sowReportNo || "ALL",
      });
      const res = await fetch(`/api/utilities/processed-kp/rollback?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load rollback candidates");
      setRollbackRows(json.data || []);
      setRollbackStats({ totalInScope: json.totalInScope ?? 0, rollbackCount: json.rollbackCount ?? 0 });
      toast.success(`Found ${json.rollbackCount ?? 0} record(s) with Raw backup data.`);
    } catch (err: any) {
      toast.error(err.message || "Failed to load rollback preview");
    } finally {
      setLoadingRollback(false);
    }
  };

  const handleExecuteRollback = async () => {
    if (!rollbackScope.structureId || !rollbackScope.jobpackId) return;
    setExecutingRollback(true);
    try {
      const res = await fetch("/api/utilities/processed-kp/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          structure_id: Number(rollbackScope.structureId),
          jobpack_id: Number(rollbackScope.jobpackId),
          sow_report_no: rollbackScope.sowReportNo || "ALL",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Rollback failed");

      setRollbackResult({
        rolledBackCount: json.rolledBackCount ?? 0,
        errorCount: json.errorCount ?? 0,
        errors: json.errors ?? [],
        timestamp: new Date().toLocaleString(),
      });
      toast.success(`Rolled back ${json.rolledBackCount} record(s) to Raw values and cleared Raw columns.`);
      setConfirmRollback(false);
      // Reload preview without clearing rollbackResult
      const params = new URLSearchParams({
        structure_id: rollbackScope.structureId,
        jobpack_id: rollbackScope.jobpackId,
        sow_report_no: rollbackScope.sowReportNo || "ALL",
      });
      const prevRes = await fetch(`/api/utilities/processed-kp/rollback?${params.toString()}`);
      const prevJson = await prevRes.json().catch(() => null);
      if (prevRes.ok && prevJson) {
        setRollbackRows(prevJson.data || []);
        setRollbackStats({ totalInScope: prevJson.totalInScope ?? 0, rollbackCount: prevJson.rollbackCount ?? 0 });
      }
    } catch (err: any) {
      toast.error(err.message || "Rollback failed");
    } finally {
      setExecutingRollback(false);
    }
  };

  // ─── Scope Selector Helper ──────────────────────────────────────────────────
  const renderScopeSelectors = (
    scope: ScopeState,
    setScope: React.Dispatch<React.SetStateAction<ScopeState>>,
    jobpacksList: any[],
    loadingJps: boolean,
    sowList: string[],
    loadingSowsList: boolean
  ) => (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Pipeline *
        </label>
        <select
          className="w-full h-9 px-3 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm"
          value={scope.structureId}
          disabled={loadingStructures}
          onChange={(e) =>
            setScope({
              structureId: e.target.value,
              jobpackId: "",
              sowReportNo: "",
            })
          }
        >
          <option value="">
            {loadingStructures ? "Loading pipelines..." : "-- Select Pipeline --"}
          </option>
          {pipelines.map((p: any) => (
            <option key={p.str_id} value={String(p.str_id)}>
              {p.str_name} (ID: {p.str_id})
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          Jobpack *
        </label>
        <select
          className="w-full h-9 px-3 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm disabled:opacity-50"
          value={scope.jobpackId}
          disabled={!scope.structureId || loadingJps}
          onChange={(e) =>
            setScope((prev) => ({
              ...prev,
              jobpackId: e.target.value,
              sowReportNo: "",
            }))
          }
        >
          <option value="">
            {!scope.structureId
              ? "-- Select Pipeline First --"
              : loadingJps
              ? "Loading jobpacks..."
              : jobpacksList.length === 0
              ? "No jobpacks found for this pipeline"
              : "-- Select Jobpack --"}
          </option>
          {jobpacksList.map((jp: any) => (
            <option key={jp.id} value={String(jp.id)}>
              {jp.name} (ID: {jp.id})
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          SOW Report No. *
        </label>
        <select
          className="w-full h-9 px-3 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-sm disabled:opacity-50"
          value={scope.sowReportNo}
          disabled={!scope.structureId || !scope.jobpackId || loadingSowsList}
          onChange={(e) => setScope((prev) => ({ ...prev, sowReportNo: e.target.value }))}
        >
          <option value="">
            {!scope.jobpackId
              ? "-- Select Jobpack First --"
              : loadingSowsList
              ? "Loading SOW reports..."
              : sowList.length === 0
              ? "No SOW Report Nos. found"
              : "-- Select SOW Report No. --"}
          </option>
          {sowList.length > 1 && (
            <option value="ALL">All SOW Report Nos. ({sowList.length})</option>
          )}
          {sowList.map((sow) => (
            <option key={sow} value={sow}>
              {sow}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  return (
    <div className="flex-1 w-full max-w-full min-w-0 overflow-y-auto overflow-x-hidden py-6 px-4 md:px-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
              <Database className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Processed KP Utility
            </h1>
            <Badge variant="outline" className="text-xs">
              Pipeline Inspection
            </Badge>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Export pipeline inspection records for survey KP/coordinate post-processing, import processed results with
            null-preserving Raw backup, or rollback to Raw data.
          </p>
        </div>
      </div>

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0 space-y-4">
        <TabsList className="grid w-full max-w-2xl grid-cols-3">
          <TabsTrigger value="export" className="flex items-center gap-2">
            <Download className="w-4 h-4" />
            <span className="truncate">1. Export Data</span>
          </TabsTrigger>
          <TabsTrigger value="import" className="flex items-center gap-2">
            <Upload className="w-4 h-4" />
            <span className="truncate">2. Import Processed KP</span>
          </TabsTrigger>
          <TabsTrigger value="rollback" className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4" />
            <span className="truncate">3. Rollback to Raw</span>
          </TabsTrigger>
        </TabsList>

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TAB 1: EXPORT                                                      */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="export" className="w-full min-w-0 space-y-4">
          <Card className="w-full min-w-0 overflow-hidden">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Filter className="w-4 h-4 text-cyan-500" />
                Select Pipeline, Jobpack & SOW Report No.
              </CardTitle>
              <CardDescription>
                Filter pipeline inspection records to send out for KP / Northing / Easting post-processing.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {renderScopeSelectors(
                exportScope,
                setExportScope,
                exportJobpacks,
                loadingExportJps,
                exportSowOptions,
                loadingExportSows
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">Export Format:</span>
                  <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-800 p-0.5 bg-slate-50 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setExportFormat("xlsx")}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded ${
                        exportFormat === "xlsx"
                          ? "bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-sm"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportFormat("txt")}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded ${
                        exportFormat === "txt"
                          ? "bg-white dark:bg-slate-800 text-cyan-600 dark:text-cyan-400 shadow-sm"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Text (.txt)
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    onClick={handleLoadExportPreview}
                    disabled={
                      loadingExportPreview ||
                      !exportScope.structureId ||
                      !exportScope.jobpackId ||
                      !exportScope.sowReportNo
                    }
                  >
                    {loadingExportPreview ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4 mr-2" />
                    )}
                    Load Preview
                  </Button>
                  <Button
                    onClick={handleExportDownload}
                    disabled={
                      isExporting ||
                      !exportScope.structureId ||
                      !exportScope.jobpackId ||
                      !exportScope.sowReportNo
                    }
                  >
                    {isExporting ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4 mr-2" />
                    )}
                    Export {exportFormat.toUpperCase()}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Export Preview Table */}
          <Card className="w-full min-w-0 overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Records Preview {exportPipelineTitle ? `— ${exportPipelineTitle}` : ""}
                  </CardTitle>
                  <CardDescription>
                    Showing {filteredExportRows.length} of {exportPreviewRows.length} record(s)
                  </CardDescription>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-slate-400" />
                  <Input
                    placeholder="Filter preview..."
                    value={exportSearch}
                    onChange={(e) => setExportSearch(e.target.value)}
                    className="pl-8 h-9 text-xs"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {exportPreviewRows.length === 0 ? (
                <div className="text-center py-10 text-sm text-slate-500">
                  Select a Pipeline and Jobpack, then click <strong>Load Preview</strong> to inspect records before
                  exporting.
                </div>
              ) : (
                <div className="w-full max-w-full overflow-x-auto overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[420px]">
                  <table className="w-max min-w-full text-xs text-left">
                    <thead className="bg-slate-100 dark:bg-slate-900 sticky top-0 z-10 text-slate-700 dark:text-slate-300">
                      <tr>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Inspection ID</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Structure ID</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Jobpack ID</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">SOW Report No.</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Pipeline Title</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Inspection Type</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Inspection Date</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Inspection Time</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Event Name</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Event Type</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Event Position</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Findings</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">FP or KP</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Northing</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Easting</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">KP Unit</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Depth</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Tape No.</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Has Anomaly</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Anomaly Ref No.</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Anomaly Type</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Anomaly Code</th>
                        <th className="p-2.5 font-semibold whitespace-nowrap">Anomaly Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {paginatedExportRows.map((row) => (
                        <tr key={row["Inspection ID"]} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                          <td className="p-2.5 font-mono font-semibold whitespace-nowrap">{row["Inspection ID"]}</td>
                          <td className="p-2.5 font-mono whitespace-nowrap">{row["Structure ID"]}</td>
                          <td className="p-2.5 font-mono whitespace-nowrap">{row["Jobpack ID"]}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["SOW Report No."]}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Pipeline Title"] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Inspection Type"] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Inspection Date"] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Inspection Time"] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Event Name"] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Event Type"] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Event Position"] || "—"}</td>
                          <td className="p-2.5 max-w-[260px] truncate whitespace-nowrap" title={row["Findings"]}>
                            {row["Findings"] || "—"}
                          </td>
                          <td className="p-2.5 font-mono text-cyan-600 dark:text-cyan-400 font-semibold whitespace-nowrap">
                            {row["FP or KP"] || "—"}
                          </td>
                          <td className="p-2.5 font-mono whitespace-nowrap">{row["Northing"] || "—"}</td>
                          <td className="p-2.5 font-mono whitespace-nowrap">{row["Easting"] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["KP Unit"] || "—"}</td>
                          <td className="p-2.5 font-mono whitespace-nowrap">{row["Depth"] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Tape No."] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Has Anomaly"] || "No"}</td>
                          <td className="p-2.5 font-mono whitespace-nowrap">{row["Anomaly Reference No."] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Anomaly Type"] || "—"}</td>
                          <td className="p-2.5 whitespace-nowrap">{row["Anomaly Code"] || "—"}</td>
                          <td className="p-2.5 max-w-[260px] truncate whitespace-nowrap" title={row["Anomaly Description"]}>
                            {row["Anomaly Description"] || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {filteredExportRows.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-xs text-slate-500">
                  <div>
                    Showing{" "}
                    <strong>
                      {exportPageSize === 0 ? 1 : (exportPage - 1) * exportPageSize + 1}
                    </strong>
                    –
                    <strong>
                      {exportPageSize === 0
                        ? filteredExportRows.length
                        : Math.min(exportPage * exportPageSize, filteredExportRows.length)}
                    </strong>{" "}
                    of <strong>{filteredExportRows.length}</strong> record(s)
                  </div>
                  <div className="flex items-center gap-2">
                    <span>Rows:</span>
                    <select
                      className="h-7 px-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
                      value={exportPageSize}
                      onChange={(e) => {
                        setExportPageSize(Number(e.target.value));
                        setExportPage(1);
                      }}
                    >
                      <option value={100}>100</option>
                      <option value={250}>250</option>
                      <option value={500}>500</option>
                      <option value={0}>All</option>
                    </select>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      disabled={exportPage <= 1}
                      onClick={() => setExportPage((p) => Math.max(1, p - 1))}
                    >
                      Prev
                    </Button>
                    <span>
                      Page {exportPage} / {exportTotalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      disabled={exportPage >= exportTotalPages}
                      onClick={() => setExportPage((p) => Math.min(exportTotalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TAB 2: IMPORT PROCESSED KP                                         */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="import" className="w-full min-w-0 space-y-4">
          <Card className="w-full min-w-0 overflow-hidden">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Upload Processed KP File (.xlsx or .txt)</CardTitle>
                  <CardDescription>
                    Required matching keys: <strong>Inspection ID</strong>, <strong>Structure ID</strong>,{" "}
                    <strong>Jobpack ID</strong>, <strong>SOW Report No.</strong>. Existing FP/KP, Northing, and Easting
                    are moved to Raw columns only when Raw is currently NULL. Unmatched rows are strictly rejected.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowFormatGuide((v) => !v)}
                  >
                    {showFormatGuide ? "Hide Format Guide" : "Show Format Guide"}
                  </Button>
                  {importFileName && (
                    <Button variant="outline" size="sm" onClick={handleClearImport}>
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {showFormatGuide && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4 space-y-2.5">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Import File Columns (Recommended Order)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Excel (<code>.xlsx</code>) first sheet or Tab-delimited Text (<code>.txt</code>) with header row.
                      Columns are matched by <strong>header name</strong> (shuffling column order is supported).
                    </p>
                  </div>
                  <div className="w-full max-w-full overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-slate-950">
                    <table className="w-max min-w-full text-[11px] text-left">
                      <thead className="bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300">
                        <tr>
                          <th className="p-2 whitespace-nowrap">1. Inspection ID *</th>
                          <th className="p-2 whitespace-nowrap">2. Structure ID *</th>
                          <th className="p-2 whitespace-nowrap">3. Jobpack ID *</th>
                          <th className="p-2 whitespace-nowrap">4. SOW Report No. *</th>
                          <th className="p-2 whitespace-nowrap">5. Pipeline Title</th>
                          <th className="p-2 whitespace-nowrap">6. FP or KP</th>
                          <th className="p-2 whitespace-nowrap">7. Northing</th>
                          <th className="p-2 whitespace-nowrap">8. Easting</th>
                        </tr>
                      </thead>
                    </table>
                  </div>
                </div>
              )}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center cursor-pointer hover:border-cyan-500 transition-colors bg-slate-50/50 dark:bg-slate-900/30"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.txt,.csv,.tsv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelected(f);
                    e.target.value = "";
                  }}
                />
                {loadingImportPreview ? (
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="w-8 h-8 animate-spin text-cyan-500" />
                    <p className="text-sm font-medium">Validating {importFileName} against insp_records...</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <Upload className="w-8 h-8 text-cyan-500" />
                    <p className="text-sm font-semibold">
                      {importFileName ? `Selected: ${importFileName}` : "Click to upload Processed KP (.xlsx or .txt)"}
                    </p>
                    {importFileMeta && (
                      <p className="text-[11px] text-slate-500 font-mono">
                        Modified: {new Date(importFileMeta.lastModified).toLocaleString()} | Size:{" "}
                        {(importFileMeta.size / 1024).toFixed(1)} KB
                        {importFileMeta.sheetName ? ` | Sheet: ${importFileMeta.sheetName}` : ""}
                      </p>
                    )}
                    <p className="text-xs text-slate-500">
                      Main columns: Inspection ID, Structure ID, Jobpack ID, SOW Report No., Pipeline Title, FP or KP,
                      Northing, Easting
                    </p>
                  </div>
                )}
              </div>

              {/* Record Count Verification Banner */}
              {importPreview?.countCheck && (
                <div
                  className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    importPreview.countCheck.isCountMatch
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {importPreview.countCheck.isCountMatch ? (
                      <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                    )}
                    <div className="text-xs space-y-1">
                      <p className="font-bold text-sm">
                        {importPreview.countCheck.isCountMatch
                          ? "Record Count Verified"
                          : "Record Count Mismatch Detected"}
                      </p>
                      <p>
                        Expected ({importPreview.countCheck.countSource === "export_batch" ? "Last Export Batch" : "Scope Records"}):{" "}
                        <strong>{importPreview.countCheck.expectedCount ?? "N/A"}</strong> | Imported File Rows:{" "}
                        <strong>{importPreview.countCheck.importedCount}</strong> | Matched:{" "}
                        <strong>{importPreview.countCheck.matchedCount}</strong>
                      </p>
                      {importFileMeta && (
                        <p className="text-[11px] font-mono opacity-80">
                          File: {importFileName} | Modified: {new Date(importFileMeta.lastModified).toLocaleString()} |
                          Sheet: {importFileMeta.sheetName || "N/A"}
                          {importFileMeta.sheetNames && importFileMeta.sheetNames.length > 1
                            ? ` (All sheets: ${importFileMeta.sheetNames.join(", ")})`
                            : ""}
                        </p>
                      )}
                      {importPreview.countCheck.missingTotal > 0 && (
                        <p>
                          Missing Inspection IDs ({importPreview.countCheck.missingTotal}):{" "}
                          <span className="font-mono">
                            {importPreview.countCheck.missingInspIds.slice(0, 15).join(", ")}
                            {importPreview.countCheck.missingTotal > 15 ? "..." : ""}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={strictCountCheck}
                      onChange={(e) => setStrictCountCheck(e.target.checked)}
                      className="rounded"
                    />
                    Require exact record count match
                  </label>
                </div>
              )}

              {/* Import File Scope (Pipeline, Jobpack, SOW Report No.) */}
              {importPreview?.fileScope && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-lg border border-cyan-500/25 bg-cyan-500/[0.04]">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Pipeline
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {importPreview.fileScope.pipelines?.length
                        ? importPreview.fileScope.pipelines
                            .map((p: any) => `${p.name} (ID: ${p.id})`)
                            .join(", ")
                        : "—"}
                    </div>
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Jobpack
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {importPreview.fileScope.jobpacks?.length
                        ? importPreview.fileScope.jobpacks
                            .map((j: any) => `${j.name} (ID: ${j.id})`)
                            .join(", ")
                        : "—"}
                    </div>
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      SOW Report No.
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {importPreview.fileScope.sowReportNos?.length
                        ? importPreview.fileScope.sowReportNos.join(", ")
                        : "—"}
                    </div>
                  </div>
                </div>
              )}

              {/* Summary KPIs */}
              {importPreview && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500">Total File Rows</div>
                    <div className="text-xl font-bold">{importPreview.summary?.totalRows ?? 0}</div>
                  </div>
                  <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5">
                    <div className="text-xs text-emerald-600 dark:text-emerald-400">Matched & Ready</div>
                    <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
                      {importPreview.summary?.matchedCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/5">
                    <div className="text-xs text-red-600 dark:text-red-400">Rejected (No Insert/Update)</div>
                    <div className="text-xl font-bold text-red-600 dark:text-red-400">
                      {importPreview.summary?.rejectedCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500">Status</div>
                    <div className="text-sm font-semibold mt-1">
                      {applyResult ? (
                        <Badge className="bg-emerald-600">Applied ({applyResult.summary?.updatedCount} updated)</Badge>
                      ) : (
                        <Badge variant="outline">Dry-Run Preview</Badge>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Action Bar */}
              {importPreview && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Button
                      variant={importSubTab === "matched" && !showChangedOnly ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        setImportSubTab("matched");
                        setShowChangedOnly(false);
                        setImportMatchedPage(1);
                      }}
                    >
                      Matched ({importPreview.matched?.length ?? 0})
                    </Button>
                    <Button
                      variant={importSubTab === "matched" && showChangedOnly ? "default" : "outline"}
                      size="sm"
                      className={
                        importSubTab === "matched" && showChangedOnly
                          ? "bg-amber-600 hover:bg-amber-700 text-white"
                          : "border-amber-500/40 text-amber-700 dark:text-amber-300"
                      }
                      onClick={() => {
                        setImportSubTab("matched");
                        setShowChangedOnly(true);
                        setImportMatchedPage(1);
                      }}
                    >
                      Changed Only ({importChangedCount})
                    </Button>
                    <div className="relative w-48">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                      <Input
                        placeholder="Search Insp ID..."
                        value={importSearch}
                        onChange={(e) => {
                          setImportSearch(e.target.value);
                          setImportMatchedPage(1);
                        }}
                        className="pl-8 h-8 text-xs"
                      />
                    </div>
                    <Button
                      variant={importSubTab === "rejected" ? "destructive" : "outline"}
                      size="sm"
                      onClick={() => setImportSubTab("rejected")}
                    >
                      Rejected ({(applyResult?.rejected ?? importPreview.rejected)?.length ?? 0})
                    </Button>

                    {((applyResult?.rejected ?? importPreview.rejected)?.length ?? 0) > 0 && (
                      <>
                        <Button variant="outline" size="sm" onClick={() => handleDownloadRejected("xlsx")}>
                          <FileSpreadsheet className="w-3.5 h-3.5 mr-1.5" />
                          Export Rejected (.xlsx)
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => handleDownloadRejected("txt")}>
                          <FileText className="w-3.5 h-3.5 mr-1.5" />
                          Export Rejected (.txt)
                        </Button>
                      </>
                    )}
                  </div>

                  <Button
                    onClick={handleApplyImport}
                    disabled={
                      applyingImport ||
                      (importPreview.matched?.length ?? 0) === 0 ||
                      (strictCountCheck && importPreview.countCheck && !importPreview.countCheck.isCountMatch)
                    }
                  >
                    {applyingImport ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                    )}
                    Apply Processed KP Update ({importPreview.matched?.length ?? 0} Records)
                  </Button>
                </div>
              )}

              {/* Matched / Rejected Tables */}
              {importPreview && importSubTab === "matched" && (
                <div className="space-y-3">
                  <div className="w-full max-w-full overflow-x-auto overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[420px]">
                    <table className="w-max min-w-full text-xs text-left">
                      <thead className="bg-slate-100 dark:bg-slate-900 sticky top-0 z-10">
                        <tr>
                          <th className="p-2.5 whitespace-nowrap">Row</th>
                          <th className="p-2.5 whitespace-nowrap">Insp ID</th>
                          <th className="p-2.5 whitespace-nowrap">SOW Report No.</th>
                          <th className="p-2.5 whitespace-nowrap">FP / KP (Current → Processed)</th>
                          <th className="p-2.5 whitespace-nowrap">Northing (Current → Processed)</th>
                          <th className="p-2.5 whitespace-nowrap">Easting (Current → Processed)</th>
                          <th className="p-2.5 whitespace-nowrap">Raw Backup Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {paginatedMatchedRows.map((m: any) => {
                          const fpChanged =
                            String(m.current_fp_kp ?? "").trim() !== String(m.new_fp_kp ?? "").trim();
                          const nChanged =
                            String(m.current_northing ?? "").trim() !== String(m.new_northing ?? "").trim();
                          const eChanged =
                            String(m.current_easting ?? "").trim() !== String(m.new_easting ?? "").trim();
                          const anyChanged = fpChanged || nChanged || eChanged;

                          return (
                            <tr
                              key={m.insp_id}
                              className={
                                anyChanged
                                  ? "bg-amber-500/[0.06] hover:bg-amber-500/[0.12]"
                                  : "hover:bg-slate-50 dark:hover:bg-slate-900/40"
                              }
                            >
                              <td className="p-2.5 text-slate-500 whitespace-nowrap">{m.rowNumber}</td>
                              <td className="p-2.5 font-mono font-semibold whitespace-nowrap">{m.insp_id}</td>
                              <td className="p-2.5 whitespace-nowrap">{m.sow_report_no}</td>
                              <td className="p-2.5 font-mono whitespace-nowrap">
                                <span className="text-slate-500">{m.current_fp_kp || "—"}</span>{" "}
                                <ArrowRight className="w-3 h-3 inline mx-1 text-slate-400" />{" "}
                                {fpChanged ? (
                                  <span className="bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 font-bold px-1.5 py-0.5 rounded">
                                    {m.new_fp_kp}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">{m.new_fp_kp || "—"}</span>
                                )}
                              </td>
                              <td className="p-2.5 font-mono whitespace-nowrap">
                                <span className="text-slate-500">{m.current_northing || "—"}</span>{" "}
                                <ArrowRight className="w-3 h-3 inline mx-1 text-slate-400" />{" "}
                                {nChanged ? (
                                  <span className="bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 font-bold px-1.5 py-0.5 rounded">
                                    {m.new_northing}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">{m.new_northing || "—"}</span>
                                )}
                              </td>
                              <td className="p-2.5 font-mono whitespace-nowrap">
                                <span className="text-slate-500">{m.current_easting || "—"}</span>{" "}
                                <ArrowRight className="w-3 h-3 inline mx-1 text-slate-400" />{" "}
                                {eChanged ? (
                                  <span className="bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 font-bold px-1.5 py-0.5 rounded">
                                    {m.new_easting}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">{m.new_easting || "—"}</span>
                                )}
                              </td>
                              <td className="p-2.5 whitespace-nowrap">
                                {m.willPreserveExistingRaw ? (
                                  <Badge variant="outline" className="text-amber-600 border-amber-500/40">
                                    Keep Existing Raw
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="text-emerald-600 border-emerald-500/40">
                                    Capture Current → Raw
                                  </Badge>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {filteredMatchedRows.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                      <div>
                        Showing{" "}
                        <strong>
                          {importMatchedPageSize === 0
                            ? 1
                            : (importMatchedPage - 1) * importMatchedPageSize + 1}
                        </strong>
                        –
                        <strong>
                          {importMatchedPageSize === 0
                            ? filteredMatchedRows.length
                            : Math.min(importMatchedPage * importMatchedPageSize, filteredMatchedRows.length)}
                        </strong>{" "}
                        of <strong>{filteredMatchedRows.length}</strong> record(s)
                      </div>
                      <div className="flex items-center gap-2">
                        <span>Rows:</span>
                        <select
                          className="h-7 px-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-xs"
                          value={importMatchedPageSize}
                          onChange={(e) => {
                            setImportMatchedPageSize(Number(e.target.value));
                            setImportMatchedPage(1);
                          }}
                        >
                          <option value={100}>100</option>
                          <option value={250}>250</option>
                          <option value={500}>500</option>
                          <option value={0}>All</option>
                        </select>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={importMatchedPage <= 1}
                          onClick={() => setImportMatchedPage((p) => Math.max(1, p - 1))}
                        >
                          Prev
                        </Button>
                        <span>
                          Page {importMatchedPage} / {importMatchedTotalPages}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          disabled={importMatchedPage >= importMatchedTotalPages}
                          onClick={() => setImportMatchedPage((p) => Math.min(importMatchedTotalPages, p + 1))}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {importPreview && importSubTab === "rejected" && (
                <div className="w-full max-w-full overflow-x-auto overflow-y-auto border border-red-500/30 rounded-lg max-h-[420px]">
                  <table className="w-max min-w-full text-xs text-left">
                    <thead className="bg-red-500/10 sticky top-0 z-10 text-red-700 dark:text-red-300">
                      <tr>
                        <th className="p-2.5 whitespace-nowrap">Row</th>
                        <th className="p-2.5 whitespace-nowrap">Insp ID</th>
                        <th className="p-2.5 whitespace-nowrap">Struct ID</th>
                        <th className="p-2.5 whitespace-nowrap">Jobpack ID</th>
                        <th className="p-2.5 whitespace-nowrap">SOW Report No.</th>
                        <th className="p-2.5 whitespace-nowrap">FP / KP</th>
                        <th className="p-2.5 whitespace-nowrap">Rejection Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {(applyResult?.rejected ?? importPreview.rejected ?? []).map((r: any, idx: number) => (
                        <tr key={`${r.rowNumber}-${idx}`} className="hover:bg-red-500/5">
                          <td className="p-2.5">{r.rowNumber}</td>
                          <td className="p-2.5 font-mono">{String(r.insp_id || "—")}</td>
                          <td className="p-2.5 font-mono">{String(r.structure_id || "—")}</td>
                          <td className="p-2.5 font-mono">{String(r.jobpack_id || "—")}</td>
                          <td className="p-2.5">{r.sow_report_no || "—"}</td>
                          <td className="p-2.5 font-mono">{r.fp_kp || "—"}</td>
                          <td className="p-2.5 text-red-600 dark:text-red-400 font-medium flex items-center gap-1.5">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            {r.reason}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* TAB 3: ROLLBACK TO RAW                                             */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="rollback" className="w-full min-w-0 space-y-4">
          <Card className="w-full min-w-0 overflow-hidden">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-amber-500" />
                Rollback Processed KP to Raw Data
              </CardTitle>
              <CardDescription>
                Restores <code>fp_kp_raw</code>, <code>northing_raw</code>, and <code>easting_raw</code> back into the
                main inspection columns and resets the Raw columns to <code>NULL</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {renderScopeSelectors(
                rollbackScope,
                setRollbackScope,
                rollbackJobpacks,
                loadingRollbackJps,
                rollbackSowOptions,
                loadingRollbackSows
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs text-slate-500">
                  {rollbackStats
                    ? `${rollbackStats.rollbackCount} of ${rollbackStats.totalInScope} record(s) in scope have Raw backup data.`
                    : "Select scope and load rollback candidates."}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    onClick={handleLoadRollbackPreview}
                    disabled={
                      loadingRollback ||
                      !rollbackScope.structureId ||
                      !rollbackScope.jobpackId ||
                      !rollbackScope.sowReportNo
                    }
                  >
                    {loadingRollback ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4 mr-2" />
                    )}
                    Load Rollback Candidates
                  </Button>

                  {rollbackRows.length > 0 && !confirmRollback && (
                    <Button variant="destructive" onClick={() => setConfirmRollback(true)}>
                      <RotateCcw className="w-4 h-4 mr-2" />
                      Rollback {rollbackRows.length} Record(s)
                    </Button>
                  )}

                  {confirmRollback && (
                    <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/30 px-3 py-1.5 rounded-md">
                      <ShieldAlert className="w-4 h-4 text-red-500" />
                      <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                        Confirm restore & clear Raw?
                      </span>
                      <Button size="sm" variant="destructive" onClick={handleExecuteRollback} disabled={executingRollback}>
                        {executingRollback ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Yes, Rollback"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmRollback(false)}>
                        Cancel
                      </Button>
                    </div>
                  )}
                </div>
              </div>
              {rollbackResult && (
                <div
                  className={`p-4 rounded-lg border flex flex-col gap-2 ${
                    rollbackResult.errorCount === 0
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-sm">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Rollback Status:{" "}
                      <Badge
                        className={
                          rollbackResult.errorCount === 0
                            ? "bg-emerald-600 text-white"
                            : "bg-amber-600 text-white"
                        }
                      >
                        {rollbackResult.errorCount === 0 ? "Completed" : "Completed with Errors"}
                      </Badge>
                    </div>
                    <span className="text-[11px] font-mono opacity-80">{rollbackResult.timestamp}</span>
                  </div>
                  <div className="text-xs flex flex-wrap gap-4">
                    <span>
                      Rolled Back: <strong>{rollbackResult.rolledBackCount}</strong> record(s)
                    </span>
                    <span>
                      Errors: <strong>{rollbackResult.errorCount}</strong>
                    </span>
                    <span>
                      Raw Columns (<code>fp_kp_raw</code>, <code>northing_raw</code>, <code>easting_raw</code>):{" "}
                      <strong>Reset to NULL</strong>
                    </span>
                  </div>
                  {rollbackResult.errors.length > 0 && (
                    <div className="text-xs text-red-600 dark:text-red-400 mt-1 space-y-0.5">
                      {rollbackResult.errors.slice(0, 10).map((e) => (
                        <div key={e.insp_id}>
                          Insp ID {e.insp_id}: {e.error}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="w-full min-w-0 overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Rollback Preview</CardTitle>
                  <CardDescription>
                    Showing {filteredRollbackRows.length} of {rollbackRows.length} record(s) with Raw backup (
                    {rollbackChangedCount} with different readings)
                  </CardDescription>
                </div>
                {rollbackRows.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant={!rollbackShowChangedOnly ? "default" : "outline"}
                      size="sm"
                      onClick={() => setRollbackShowChangedOnly(false)}
                    >
                      All ({rollbackRows.length})
                    </Button>
                    <Button
                      variant={rollbackShowChangedOnly ? "default" : "outline"}
                      size="sm"
                      className={
                        rollbackShowChangedOnly
                          ? "bg-amber-600 hover:bg-amber-700 text-white"
                          : "border-amber-500/40 text-amber-700 dark:text-amber-300"
                      }
                      onClick={() => setRollbackShowChangedOnly(true)}
                    >
                      Changed Only ({rollbackChangedCount})
                    </Button>
                    <div className="relative w-48">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                      <Input
                        placeholder="Search Insp ID..."
                        value={rollbackSearch}
                        onChange={(e) => setRollbackSearch(e.target.value)}
                        className="pl-8 h-8 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {rollbackRows.length === 0 ? (
                <div className="text-center py-10 text-sm text-slate-500">
                  No records with Raw backup data loaded.
                </div>
              ) : (
                <div className="w-full max-w-full overflow-x-auto overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-[420px]">
                  <table className="w-max min-w-full text-xs text-left">
                    <thead className="bg-slate-100 dark:bg-slate-900 sticky top-0 z-10">
                      <tr>
                        <th className="p-2.5 whitespace-nowrap">Insp ID</th>
                        <th className="p-2.5 whitespace-nowrap">SOW Report No.</th>
                        <th className="p-2.5 whitespace-nowrap">Event Name</th>
                        <th className="p-2.5 whitespace-nowrap">FP / KP (Current → Restored Raw)</th>
                        <th className="p-2.5 whitespace-nowrap">Northing (Current → Restored Raw)</th>
                        <th className="p-2.5 whitespace-nowrap">Easting (Current → Restored Raw)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredRollbackRows.map((r) => {
                        const fpDiff =
                          String(r.current_fp_kp ?? "").trim() !== String(r.fp_kp_raw ?? "").trim();
                        const nDiff =
                          String(r.current_northing ?? "").trim() !== String(r.northing_raw ?? "").trim();
                        const eDiff =
                          String(r.current_easting ?? "").trim() !== String(r.easting_raw ?? "").trim();
                        const anyDiff = fpDiff || nDiff || eDiff;

                        return (
                          <tr
                            key={r.insp_id}
                            className={
                              anyDiff
                                ? "bg-amber-500/[0.06] hover:bg-amber-500/[0.12]"
                                : "hover:bg-slate-50 dark:hover:bg-slate-900/40"
                            }
                          >
                            <td className="p-2.5 font-mono font-semibold whitespace-nowrap">{r.insp_id}</td>
                            <td className="p-2.5 whitespace-nowrap">{r.sow_report_no}</td>
                            <td className="p-2.5 whitespace-nowrap">{r.event_name || "—"}</td>
                            <td className="p-2.5 font-mono whitespace-nowrap">
                              <span className="text-slate-500">{r.current_fp_kp || "—"}</span>{" "}
                              <ArrowRight className="w-3 h-3 inline mx-1 text-slate-400" />{" "}
                              {fpDiff ? (
                                <span className="bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 font-bold px-1.5 py-0.5 rounded">
                                  {r.fp_kp_raw || "—"}
                                </span>
                              ) : (
                                <span className="text-slate-500">{r.fp_kp_raw || "—"}</span>
                              )}
                            </td>
                            <td className="p-2.5 font-mono whitespace-nowrap">
                              <span className="text-slate-500">{r.current_northing || "—"}</span>{" "}
                              <ArrowRight className="w-3 h-3 inline mx-1 text-slate-400" />{" "}
                              {nDiff ? (
                                <span className="bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 font-bold px-1.5 py-0.5 rounded">
                                  {r.northing_raw || "—"}
                                </span>
                              ) : (
                                <span className="text-slate-500">{r.northing_raw || "—"}</span>
                              )}
                            </td>
                            <td className="p-2.5 font-mono whitespace-nowrap">
                              <span className="text-slate-500">{r.current_easting || "—"}</span>{" "}
                              <ArrowRight className="w-3 h-3 inline mx-1 text-slate-400" />{" "}
                              {eDiff ? (
                                <span className="bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40 font-bold px-1.5 py-0.5 rounded">
                                  {r.easting_raw || "—"}
                                </span>
                              ) : (
                                <span className="text-slate-500">{r.easting_raw || "—"}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
