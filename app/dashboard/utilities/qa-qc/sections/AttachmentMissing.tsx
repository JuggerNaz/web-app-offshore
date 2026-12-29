"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, ImageIcon, Plus, FileVideo, ArrowUpDown, Search, CheckCircle2, PenTool } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatInspectionTypeName } from "@/utils/inspection-utils";
import { LineDrawingDialog } from "@/app/dashboard/inspection-v2/workspace/components/LineDrawingDialog";
import {
  DebrisLineDrawingPrepared,
  canBuildLineDrawingSync,
  ensureLineDrawingGeometry,
  prepareDebrisLineDrawing,
} from "@/utils/report-generators/debris-line-drawing";
import { cn } from "@/lib/utils";
import { QaqcSectionProps } from "../qaqc-types";
import { QaqcSectionShell } from "../components/QaqcSectionShell";
import { SortableTableHead, SortState, toggleSortState } from "../components/SortableTableHead";
import { InspectionModeBadge } from "../components/InspectionModeBadge";

export default function AttachmentSection({
  jobpackId,
  structureId,
  sowId,
  reportNo,
  onCountChange,
  globalSearch,
}: QaqcSectionProps) {
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState(globalSearch || "");

  useEffect(() => {
    if (globalSearch !== undefined) {
      setSearchTerm(globalSearch);
    }
  }, [globalSearch]);
  const [mediaFilter, setMediaFilter] = useState<"ALL" | "IMAGE" | "VIDEO">("ALL");
  const [sortConfig, setSortConfig] = useState<SortState<string>>({
    key: "anomaly_ref_no",
    direction: "asc",
  });
  const REQUIRED_CODES = ["BB", "FD", "BL", "CL", "CG", "CU", "SG", "CF", "FV", "WP", "RG", "GP"];
  const supabase = createClient();

  const [geometryReady, setGeometryReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setGeometryReady(false);
    if (!structureId) return;
    ensureLineDrawingGeometry(structureId).then((ok) => {
      if (!cancelled) setGeometryReady(ok);
    });
    return () => { cancelled = true; };
  }, [structureId]);

  const [anomalyRecords, setAnomalyRecords] = useState<any[]>([]);
  const [findingRecords, setFindingRecords] = useState<any[]>([]);
  const [otherRecords, setOtherRecords] = useState<any[]>([]);

  useEffect(() => {
    if (sowId) {
      fetchMissingAttachments();
    }
  }, [sowId, reportNo, jobpackId, structureId]);

  const requestSort = (key: string) => {
    setSortConfig((prev) => toggleSortState(prev, key));
  };

  const sortAndFilterData = (data: any[]) => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = data.filter((a) => {
      if (mediaFilter === "IMAGE" && !a.missingImage) return false;
      if (mediaFilter === "VIDEO" && !a.missingVideo) return false;
      if (!q) return true;
      const ref = (a.anomaly_ref_no || "").toLowerCase();
      const qid = (a.component?.q_id || a.insp_records?.component?.q_id || "").toLowerCase();
      const inspTypeCode = (a.inspectionTypeCode || a.inspection_type_code || a.insp_records?.inspection_type_code || "").toLowerCase();
      const inspTypeName = (
        (Array.isArray(a.inspection_type) ? a.inspection_type[0]?.name : a.inspection_type?.name) ||
        (Array.isArray(a.insp_records?.inspection_type) ? a.insp_records?.inspection_type[0]?.name : a.insp_records?.inspection_type?.name) ||
        ""
      ).toLowerCase();
      const findings = (
        a.insp_records?.inspection_data?.findings ||
        a.insp_records?.inspection_data?.finding ||
        a.inspection_data?.findings ||
        a.inspection_data?.finding ||
        a.inspection_data?.observation ||
        a.defect_description ||
        ""
      ).toLowerCase();
      return ref.includes(q) || qid.includes(q) || inspTypeCode.includes(q) || inspTypeName.includes(q) || findings.includes(q);
    });

    if (!sortConfig) return filtered;

    return [...filtered].sort((a, b) => {
      let valA: any;
      let valB: any;

      if (sortConfig.key === "anomaly_ref_no") {
        valA = a.anomaly_ref_no || "";
        valB = b.anomaly_ref_no || "";
      } else if (sortConfig.key === "q_id") {
        valA = a.component?.q_id || `REC #${a.insp_id}`;
        valB = b.component?.q_id || `REC #${b.insp_id}`;
      } else if (sortConfig.key === "missing") {
        valA = `${a.missingImage ? "1" : "0"}_${a.missingVideo ? "1" : "0"}`;
        valB = `${b.missingImage ? "1" : "0"}_${b.missingVideo ? "1" : "0"}`;
      } else if (sortConfig.key === "findings") {
        valA =
          a.insp_records?.inspection_data?.findings ||
          a.insp_records?.inspection_data?.finding ||
          a.inspection_data?.findings ||
          a.inspection_data?.finding ||
          a.inspection_data?.observation ||
          "";
        valB =
          b.insp_records?.inspection_data?.findings ||
          b.insp_records?.inspection_data?.finding ||
          b.inspection_data?.findings ||
          b.inspection_data?.finding ||
          b.inspection_data?.observation ||
          "";
      } else {
        valA = a[sortConfig.key];
        valB = b[sortConfig.key];
      }

      if (typeof valA === "string" && typeof valB === "string") {
        return sortConfig.direction === "asc"
          ? valA.localeCompare(valB, undefined, { numeric: true, sensitivity: "base" })
          : valB.localeCompare(valA, undefined, { numeric: true, sensitivity: "base" });
      }

      if (valA < valB) return sortConfig.direction === "asc" ? -1 : 1;
      if (valA > valB) return sortConfig.direction === "asc" ? 1 : -1;
      return 0;
    });
  };

  const fetchMissingAttachments = async () => {
    setLoading(true);
    try {
      const { data: allAnomalies, error: aError } = await supabase
        .from("insp_anomalies")
        .select(`
          anomaly_id,
          anomaly_ref_no,
          defect_description,
          defect_type_code,
          inspection_id,
          record_category,
          insp_records!inner (
            jobpack_id,
            structure_id,
            sow_report_no,
            insp_id,
            rov_job_id,
            dive_job_id,
            component_id,
            elevation,
            inspection_type_code,
            inspection_data,
            component:component_id (q_id, code)
          )
        `)
        .eq("insp_records.jobpack_id", jobpackId)
        .eq("insp_records.structure_id", structureId)
        .eq("insp_records.sow_report_no", reportNo);

      if (aError) throw aError;

      const { data: allInspRecords } = await supabase
        .from("insp_records")
        .select(`
          insp_id,
          rov_job_id,
          dive_job_id,
          component_id,
          elevation,
          inspection_type_code,
          inspection_data,
          inspection_type:inspection_type_id (name, code),
          component:component_id (q_id, code)
        `)
        .eq("jobpack_id", jobpackId)
        .eq("structure_id", structureId)
        .eq("sow_report_no", reportNo)
        .eq("status", "COMPLETED");

      const anomalyIds = (allAnomalies || []).map((a) => a.anomaly_id).filter(Boolean);
      const inspectionIds = Array.from(
        new Set([
          ...(allAnomalies || []).map((a) => a.inspection_id).filter(Boolean),
          ...(allInspRecords || []).map((r) => r.insp_id).filter(Boolean),
        ])
      );

      const filterParts: string[] = [];
      if (anomalyIds.length > 0) {
        filterParts.push(`and(source_type.ilike.anomaly,source_id.in.(${anomalyIds.join(",")}))`);
      }
      if (inspectionIds.length > 0) {
        filterParts.push(`and(source_type.ilike.inspection,source_id.in.(${inspectionIds.join(",")}))`);
      }

      let attachments: any[] = [];
      if (filterParts.length > 0) {
        const { data, error: attError } = await supabase
          .from("attachment")
          .select("source_id, source_type, meta, name, path")
          .or(filterParts.join(","));
        if (attError) throw attError;
        attachments = data || [];
      }

      const analyzeRecord = (rec: any, isAnomaly: boolean = true) => {
        const aId = isAnomaly ? String(rec.anomaly_id) : null;
        const iId = String(rec.inspection_id || rec.insp_id);

        const recAtts = attachments.filter((att) => {
          const type = att.source_type?.toUpperCase();
          const sid = String(att.source_id);
          const isAnom = isAnomaly && type === "ANOMALY" && sid === aId;
          const isInsp = type === "INSPECTION" && sid === iId;
          return isAnom || isInsp;
        });

        const checkMedia = (regex: RegExp, mimePrefix: string) => {
          return recAtts.some((att) => {
            const meta = att.meta as any;
            const type = (meta?.file_type || meta?.type || meta?.mime || "").toLowerCase();
            const name = (att.name || "").toLowerCase();
            const path = (meta?.file_path || "").toLowerCase();
            const url = (meta?.file_url || att.path || "").toLowerCase();
            return type.startsWith(mimePrefix) || regex.test(name) || regex.test(path) || regex.test(url);
          });
        };

        const hasImage = checkMedia(/\.(jpg|jpeg|png|gif|webp|bmp|tif|tiff)$/i, "image/");
        const hasVideo = checkMedia(/\.(mp4|mov|avi|wmv|mkv|flv|webm|m4v)$/i, "video/");

        if (!hasImage || !hasVideo) {
          return {
            ...rec,
            missingImage: !hasImage,
            missingVideo: !hasVideo,
          };
        }
        return null;
      };

      const anomalies: any[] = [];
      const findings: any[] = [];
      const others: any[] = [];

      allAnomalies?.forEach((a) => {
        const analyzed = analyzeRecord(a, true);
        if (analyzed) {
          if (a.record_category?.toUpperCase() === "FINDING") {
            findings.push(analyzed);
          } else {
            anomalies.push(analyzed);
          }
        }
      });

      const anomalyInspIds = new Set(allAnomalies?.map((a) => a.inspection_id).filter(Boolean));
      allInspRecords?.forEach((r) => {
        const compCode = (r as any).component?.code;
        if (compCode && REQUIRED_CODES.includes(compCode) && !anomalyInspIds.has(r.insp_id)) {
          const analyzed = analyzeRecord(r, false);
          if (analyzed) others.push(analyzed);
        }
      });

      setAnomalyRecords(anomalies);
      setFindingRecords(findings);
      setOtherRecords(others);
      onCountChange?.("attachments", anomalies.length + findings.length + others.length);
    } catch (err) {
      console.error("QAQC Attachment Error:", err);
      toast.error("Failed to check for missing attachments");
    } finally {
      setLoading(false);
    }
  };

  const [uploading, setUploading] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedAnomaly, setSelectedAnomaly] = useState<any>(null);
  const [lineDrawingOpen, setLineDrawingOpen] = useState(false);
  const [lineDrawingPrepared, setLineDrawingPrepared] = useState<DebrisLineDrawingPrepared | null>(null);
  const [lineDrawingTarget, setLineDrawingTarget] = useState<{ rec: any; type: "anomaly" | "finding" | "other"; qid: string } | null>(null);

  const uploadAttachmentFile = async (file: File, targetRec: any, customTitle?: string, customDescription?: string) => {
    const recordId = targetRec.anomaly_id || targetRec.insp_id;
    const sourceType = targetRec.anomaly_id ? "anomaly" : "inspection";

    setUploading(recordId);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("name", file.name);
      formData.append("source_type", sourceType);
      formData.append("source_id", String(recordId));
      formData.append("title", customTitle || file.name);
      formData.append("description", customDescription || `QAQC Upload: ${targetRec.anomaly_ref_no || `REC #${targetRec.insp_id}`}`);

      const res = await fetch("/api/attachment", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Upload failed");
      }

      toast.success(customTitle ? "Line drawing uploaded successfully" : "Attachment uploaded successfully");
      fetchMissingAttachments();
    } catch (error: any) {
      console.error("Upload error:", error);
      toast.error(error.message || "Failed to upload attachment");
    } finally {
      setUploading(null);
      setSelectedAnomaly(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedAnomaly) return;
    await uploadAttachmentFile(file, selectedAnomaly);
  };

  const triggerUpload = (anomaly: any) => {
    setSelectedAnomaly(anomaly);
    fileInputRef.current?.click();
  };

  const openLineDrawing = async (rec: any, rowType: "anomaly" | "finding" | "other") => {
    const inspRec = rec.insp_records || rec;
    const comp = rec.component || rec.insp_records?.component || {};
    const compId = inspRec?.component_id ?? rec.component_id ?? null;
    const qid = String(comp?.q_id || "").trim();
    const code = String(comp?.code || "").trim();
    const rawData = inspRec?.inspection_data;
    const inspData =
      typeof rawData === "string"
        ? (() => { try { return JSON.parse(rawData); } catch { return {}; } })()
        : (rawData || {});
    const elev = inspRec?.elevation ?? rec.elevation ?? inspData?.elevation ?? null;
    const findings = inspData?.findings || inspData?.finding || inspData?.observation || rec.defect_description || "";
    const isAnomaly = rowType === "anomaly";

    const prepared = await prepareDebrisLineDrawing({
      structureId,
      componentId: compId,
      componentQid: qid,
      componentCode: code,
      inspectionTypeCode: inspRec?.inspection_type_code || rec.inspection_type_code || rec.inspection_type?.code || "",
      formData: { ...inspData, ...(elev !== null && elev !== undefined ? { elevation: elev } : {}) },
      findingsText: findings,
      isAnomaly,
      anomalyRefNo: isAnomaly ? (rec.anomaly_ref_no || "") : "",
      skipDebrisFilter: true,
    });

    if (!prepared) {
      toast.info("3D geometry is not available for this component.");
      return;
    }
    setLineDrawingTarget({ rec, type: rowType, qid });
    setLineDrawingPrepared(prepared);
    setLineDrawingOpen(true);
  };

  const handleUseLineDrawing = async (file: File) => {
    if (!lineDrawingTarget) return;
    const { rec, type, qid } = lineDrawingTarget;
    const title = `Line Drawing${qid ? ` - ${qid}` : ""}${type === "anomaly" && rec.anomaly_ref_no ? ` (${rec.anomaly_ref_no})` : ""}`;
    const desc = `QAQC Line Drawing: ${rec.anomaly_ref_no || `REC #${rec.insp_id}`}`;
    await uploadAttachmentFile(file, rec, title, desc);
    setLineDrawingTarget(null);
  };

  const filteredAnomalies = useMemo(
    () => sortAndFilterData(anomalyRecords),
    [anomalyRecords, searchTerm, mediaFilter, sortConfig]
  );
  const filteredFindings = useMemo(
    () => sortAndFilterData(findingRecords),
    [findingRecords, searchTerm, mediaFilter, sortConfig]
  );
  const filteredOthers = useMemo(
    () => sortAndFilterData(otherRecords),
    [otherRecords, searchTerm, mediaFilter, sortConfig]
  );

  const totalMissing = useMemo(
    () => anomalyRecords.length + findingRecords.length + otherRecords.length,
    [anomalyRecords.length, findingRecords.length, otherRecords.length]
  );
  const filteredTotal = filteredAnomalies.length + filteredFindings.length + filteredOthers.length;

  return (
    <QaqcSectionShell
      title="Missing Attachments"
      description="Auditing missing photo/video media for all Anomalies/Findings, and specific appurtenances (BB, FD, BL, CL, CG, CU, SG, CF, FV, WP, RG, GP) for Other Records."
      icon={<ImageIcon className="h-4 w-4 text-purple-600 dark:text-purple-400" />}
      badgeText={`${totalMissing} Missing Media`}
      badgeTone="purple"
      filteredCount={filteredTotal}
      totalCount={totalMissing}
      loading={loading}
      loadingText="Auditing photo and video attachments..."
      isEmpty={totalMissing === 0}
      emptyTitle="All Attachments Present"
      emptyDescription="Every anomaly, finding, and required appurtenance has both image and video media."
      headerActions={
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="outline" className="bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-800 text-[11px]">
            {anomalyRecords.length} Anomalies
          </Badge>
          <Badge variant="outline" className="bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-300 border-amber-200 dark:border-amber-800 text-[11px]">
            {findingRecords.length} Findings
          </Badge>
          <Badge variant="outline" className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 text-[11px]">
            {otherRecords.length} Other
          </Badge>
        </div>
      }
      toolbar={
        totalMissing > 0 ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Search reference, QID, or findings..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 h-8.5 text-xs rounded-xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                { id: "ALL", label: "All Missing" },
                { id: "IMAGE", label: "Image Missing" },
                { id: "VIDEO", label: "Video Missing" },
              ] as const).map((tab) => (
                <Button
                  key={tab.id}
                  variant={mediaFilter === tab.id ? "default" : "outline"}
                  size="sm"
                  onClick={() => setMediaFilter(tab.id)}
                  className={cn(
                    "h-7.5 px-2.5 rounded-lg text-xs font-semibold",
                    mediaFilter === tab.id
                      ? "bg-purple-600 hover:bg-purple-700 text-white"
                      : "bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  )}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </div>
        ) : undefined
      }
    >
      <input type="file" ref={fileInputRef} style={{ display: "none" }} onChange={handleFileChange} accept="image/*,video/*" />
      {lineDrawingPrepared && (
        <LineDrawingDialog
          open={lineDrawingOpen}
          onOpenChange={setLineDrawingOpen}
          prepared={lineDrawingPrepared}
          fileBaseName={`Line_Drawing_${lineDrawingTarget?.qid || "component"}`}
          onUse={handleUseLineDrawing}
        />
      )}

      <div className="p-4 sm:p-5">
        <Tabs defaultValue="anomalies" className="w-full">
          <TabsList className="grid w-full grid-cols-3 mb-4 h-10 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
            <TabsTrigger
              value="anomalies"
              className="rounded-lg text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-purple-600 dark:data-[state=active]:text-purple-400 data-[state=active]:shadow-xs"
            >
              Anomalies ({filteredAnomalies.length !== anomalyRecords.length ? `${filteredAnomalies.length} / ${anomalyRecords.length}` : anomalyRecords.length})
            </TabsTrigger>
            <TabsTrigger
              value="findings"
              className="rounded-lg text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-amber-600 dark:data-[state=active]:text-amber-400 data-[state=active]:shadow-xs"
            >
              Findings ({filteredFindings.length !== findingRecords.length ? `${filteredFindings.length} / ${findingRecords.length}` : findingRecords.length})
            </TabsTrigger>
            <TabsTrigger
              value="other"
              className="rounded-lg text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-slate-800 dark:data-[state=active]:text-slate-100 data-[state=active]:shadow-xs"
            >
              Other Records ({filteredOthers.length !== otherRecords.length ? `${filteredOthers.length} / ${otherRecords.length}` : otherRecords.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="anomalies">
            <MissingRecordsTable
              records={filteredAnomalies}
              uploading={uploading}
              triggerUpload={triggerUpload}
              openLineDrawing={openLineDrawing}
              structureId={structureId}
              geometryReady={geometryReady}
              requestSort={requestSort}
              sortConfig={sortConfig}
              type="anomaly"
            />
          </TabsContent>

          <TabsContent value="findings">
            <MissingRecordsTable
              records={filteredFindings}
              uploading={uploading}
              triggerUpload={triggerUpload}
              openLineDrawing={openLineDrawing}
              structureId={structureId}
              geometryReady={geometryReady}
              requestSort={requestSort}
              sortConfig={sortConfig}
              type="finding"
            />
          </TabsContent>

          <TabsContent value="other">
            <MissingRecordsTable
              records={filteredOthers}
              uploading={uploading}
              triggerUpload={triggerUpload}
              openLineDrawing={openLineDrawing}
              structureId={structureId}
              geometryReady={geometryReady}
              requestSort={requestSort}
              sortConfig={sortConfig}
              type="other"
            />
          </TabsContent>
        </Tabs>
      </div>
    </QaqcSectionShell>
  );
}

function MissingRecordsTable({ records, uploading, triggerUpload, openLineDrawing, structureId, geometryReady, requestSort, sortConfig, type }: any) {
  if (records.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-slate-950/30">
        <div className="p-3 bg-emerald-100 dark:bg-emerald-950/60 rounded-full mb-3">
          <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
        </div>
        <h3 className="font-semibold text-sm text-slate-900 dark:text-white">All Clear!</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">No missing attachments in this category.</p>
      </div>
    );
  }

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-950/40">
      <ScrollArea className="h-[480px]">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800/80 shadow-xs">
            <TableRow>
              <SortableTableHead
                label={type === "other" ? "Component QID" : "Reference"}
                sortKey={type === "other" ? "q_id" : "anomaly_ref_no"}
                sortConfig={sortConfig}
                onSort={requestSort}
              />
              <SortableTableHead
                label={type === "other" ? "Inspection Findings" : "Details"}
                sortKey="findings"
                sortConfig={sortConfig}
                onSort={requestSort}
              />
              <SortableTableHead
                label="Status / Missing"
                sortKey="missing"
                sortConfig={sortConfig}
                onSort={requestSort}
              />
              <TableHead className="text-xs font-bold text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((rec: any) => {
              const findings =
                rec.insp_records?.inspection_data?.findings ||
                rec.inspection_data?.findings ||
                rec.inspection_data?.observation ||
                "-";

              return (
                <TableRow key={rec.anomaly_id || rec.insp_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                  <TableCell className="font-medium whitespace-nowrap">
                    <div className="flex flex-col">
                      <span
                        className={cn(
                          "font-bold text-xs",
                          type === "anomaly"
                            ? "text-rose-600 dark:text-rose-400"
                            : type === "finding"
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-blue-600 dark:text-blue-400 font-mono"
                        )}
                      >
                        {type === "other" ? rec.component?.q_id || `REC #${rec.insp_id}` : rec.anomaly_ref_no}
                      </span>
                      <div className="flex items-center gap-1.5 mt-1">
                        <Badge
                          variant="secondary"
                          className="px-1.5 py-0 h-4 text-[9px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                        >
                          {rec.component?.code || rec.insp_records?.component?.code || "N/A"}
                        </Badge>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium uppercase">
                          QID: {rec.component?.q_id || rec.insp_records?.component?.q_id || "N/A"}
                        </span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="flex flex-col gap-1 max-w-[380px]">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px] py-0 h-4 bg-slate-100 dark:bg-slate-800">
                          {rec.defect_type_code || formatInspectionTypeName(rec.inspection_type?.name) || "N/A"}
                        </Badge>
                        <InspectionModeBadge
                          rovJobId={rec.rov_job_id ?? rec.insp_records?.rov_job_id}
                          diveJobId={rec.dive_job_id ?? rec.insp_records?.dive_job_id}
                        />
                      </div>
                      <div className="line-clamp-2 italic text-slate-600 dark:text-slate-300">"{findings}"</div>
                      {rec.defect_description && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">{rec.defect_description}</div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {rec.missingImage && (
                        <Badge
                          variant="outline"
                          className="bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 gap-1 px-2 text-[11px] font-medium"
                        >
                          <ImageIcon className="h-3 w-3" /> Image Missing
                        </Badge>
                      )}
                      {rec.missingVideo && (
                        <Badge
                          variant="outline"
                          className="bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 gap-1 px-2 text-[11px] font-medium"
                        >
                          <FileVideo className="h-3 w-3" /> Video Missing
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      {uploading === (rec.anomaly_id || rec.insp_id) ? (
                        <Button disabled variant="outline" size="sm" className="h-7.5 rounded-lg text-xs">
                          <Loader2 className="h-3 w-3 animate-spin mr-1" /> Uploading...
                        </Button>
                      ) : (
                        <>
                          {geometryReady && canBuildLineDrawingSync(
                            structureId,
                            rec.insp_records?.component_id ?? rec.component_id,
                            rec.component?.q_id || rec.insp_records?.component?.q_id,
                            rec.component?.code || rec.insp_records?.component?.code,
                            rec.insp_records?.elevation ?? rec.elevation ?? rec.insp_records?.inspection_data?.elevation ?? rec.inspection_data?.elevation
                          ) && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7.5 px-2.5 gap-1 rounded-lg text-xs font-semibold border-orange-200 dark:border-orange-800 text-orange-600 dark:text-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/40"
                              onClick={() => openLineDrawing(rec, type)}
                              title="Preview line drawing sketch and attach as an image"
                            >
                              <PenTool className="h-3 w-3" /> Sketch
                            </Button>
                          )}
                          {rec.missingImage && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7.5 px-2.5 gap-1 rounded-lg text-xs font-semibold border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              onClick={() => triggerUpload(rec)}
                            >
                              <Plus className="h-3 w-3" /> Image
                            </Button>
                          )}
                          {rec.missingVideo && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7.5 px-2.5 gap-1 rounded-lg text-xs font-semibold border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                              onClick={() => triggerUpload(rec)}
                            >
                              <Plus className="h-3 w-3" /> Video
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </ScrollArea>
    </div>
  );
}
