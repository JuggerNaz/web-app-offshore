"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
    ChevronRight, 
    Save, 
    FileText, 
    Printer, 
    Download, 
    RefreshCw, 
    Database, 
    LayoutList,
    Search,
    CheckCircle2,
    Circle,
    Copy,
    Info,
    PanelRightOpen,
    ArrowRight,
    Settings,
    FileCheck,
    BookOpen,
    BarChart3,
    FileUp,
    Loader2,
    History,
    AlertTriangle,
    XCircle,
    Clock,
    Timer,
    Ban
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import useSWR from "swr";
import { fetcher } from "@/utils/utils";
import { formatInspectionTypeName } from "@/utils/inspection-utils";
import { EXECUTIVE_SUMMARY_TOC, isItemMatchingSection } from "./constants";
import { SearchableSelect } from "./SearchableSelect";
import { LiveInsightsPanel } from "./LiveInsightsPanel";
import { interpolateAllVariables, evaluateActiveCondition } from "./template-utils";
import { htmlToWordXml, type DocxImageAsset } from "@/utils/report-generators/html-to-docx-xml";
import dynamic from "next/dynamic";

const ReportSettingsDialog = dynamic(
    () => import("./ReportSettingsDialog").then((m) => m.ReportSettingsDialog),
    { ssr: false }
);
const SummaryTemplatesDialog = dynamic(
    () => import("./SummaryTemplatesDialog").then((m) => m.SummaryTemplatesDialog),
    { ssr: false }
);
const InspectionAnalyticsDialog = dynamic(
    () => import("./InspectionAnalyticsDialog").then((m) => m.InspectionAnalyticsDialog),
    { ssr: false }
);
const ExecutiveRichEditor = dynamic(
    () => import("./ExecutiveRichEditor").then((m) => m.ExecutiveRichEditor),
    {
        ssr: false,
        loading: () => (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-400">
                <Loader2 className="h-5 w-5 animate-spin mr-2 text-blue-500" />
                Loading Executive Editor...
            </div>
        ),
    }
);
const ImportDocumentDialog = dynamic(
    () => import("./ImportDocumentDialog").then((m) => m.ImportDocumentDialog),
    { ssr: false }
);
const ImportHistoricalDialog = dynamic(
    () => import("./ImportHistoricalDialog").then((m) => m.ImportHistoricalDialog),
    { ssr: false }
);



export interface ExecutiveSummaryEditorProps {
    embedMode?: boolean;
    initialStructureId?: string;
    initialJobpackId?: string;
    initialSowReportNo?: string;
    initialSectionId?: string;
    onSaved?: () => void;
}

export function ExecutiveSummaryEditor({
    embedMode = false,
    initialStructureId,
    initialJobpackId,
    initialSowReportNo,
    initialSectionId,
    onSaved,
}: ExecutiveSummaryEditorProps = {}) {
    const [isMounted, setIsMounted] = useState(false);
    const [enableInsightFetch, setEnableInsightFetch] = useState(false);
    const [isEmbedded, setIsEmbedded] = useState(embedMode);
    const [tocSearch, setTocSearch] = useState("");

    useEffect(() => {
        setIsMounted(true);
        const timer = setTimeout(() => setEnableInsightFetch(true), 1200);
        return () => clearTimeout(timer);
    }, []);
    const [selections, setSelections] = useState({
        jobpackId: initialJobpackId || "",
        structureId: initialStructureId || "",
        sowReportNo: initialSowReportNo || ""
    });

    // Safe load on mount — prioritize explicit props, then URL query parameters, then localStorage
    useEffect(() => {
        if (embedMode) {
            setIsEmbedded(true);
            if (initialStructureId || initialJobpackId || initialSowReportNo) {
                setSelections({
                    structureId: initialStructureId || "",
                    jobpackId: initialJobpackId || "",
                    sowReportNo: initialSowReportNo || "",
                });
            }
            if (initialSectionId && EXECUTIVE_SUMMARY_TOC.some((t) => t.id === initialSectionId)) {
                setActiveSectionId(initialSectionId);
            }
            return;
        }

        const params = new URLSearchParams(window.location.search);
        const qpStruct = params.get("structure_id");
        const qpJobpack = params.get("jobpack_id");
        const qpReport = params.get("sow_report_no");
        const qpSection = params.get("section");
        if (params.get("embed") === "1") {
            setIsEmbedded(true);
        }

        if (qpStruct || qpJobpack || qpReport) {
            setSelections({
                structureId: qpStruct || "",
                jobpackId: qpJobpack || "",
                sowReportNo: qpReport || "",
            });
            if (qpSection && EXECUTIVE_SUMMARY_TOC.some((t) => t.id === qpSection)) {
                setActiveSectionId(qpSection);
            }
            return;
        }

        const saved = localStorage.getItem("executive_summary_selections");
        if (saved) {
            try {
                setSelections(JSON.parse(saved));
                if (qpSection && EXECUTIVE_SUMMARY_TOC.some((t) => t.id === qpSection)) {
                    setActiveSectionId(qpSection);
                }
            } catch (e) {}
        }
    }, [embedMode, initialStructureId, initialJobpackId, initialSowReportNo, initialSectionId]);

    // Safe save on selections change (skip overwriting user's last standalone selection when embedded)
    useEffect(() => {
        if (isEmbedded) return;
        localStorage.setItem("executive_summary_selections", JSON.stringify(selections));
    }, [selections, isEmbedded]);

    const [activeSectionId, setActiveSectionId] = useState(
        initialSectionId && EXECUTIVE_SUMMARY_TOC.some((t) => t.id === initialSectionId)
            ? initialSectionId
            : "intro"
    );
    const [sectionsData, setSectionsData] = useState<Record<string, string>>({});
    const [isSaving, setIsSaving] = useState(false);
    const [showInsight, setShowInsight] = useState(false);
    const [reportType, setReportType] = useState("final");
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isGenerating, setIsGenerating] = useState(false);
    const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
    const [isImportHistoryOpen, setIsImportHistoryOpen] = useState(false);
    const [isImportDocOpen, setIsImportDocOpen] = useState(false);
    const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
    const [oldDataDismissed, setOldDataDismissed] = useState(false);

    useEffect(() => {
        setOldDataDismissed(false);
    }, [selections.structureId, selections.sowReportNo]);
    const [exportProgress, setExportProgress] = useState<{
        isOpen: boolean;
        percent: number;
        title: string;
        status: string;
        detail?: string;
    }>({
        isOpen: false,
        percent: 0,
        title: "",
        status: "",
        detail: "",
    });
    const [isConfirmCancelOpen, setIsConfirmCancelOpen] = useState(false);
    const exportAbortControllerRef = useRef<AbortController | null>(null);
    const [elapsedTime, setElapsedTime] = useState(0);

    // Live elapsed timer while generating
    useEffect(() => {
        let interval: NodeJS.Timeout | null = null;
        if (isGenerating && exportProgress.isOpen) {
            setElapsedTime(0);
            interval = setInterval(() => {
                setElapsedTime(prev => prev + 1);
            }, 1000);
        } else {
            setElapsedTime(0);
        }
        return () => {
            if (interval) clearInterval(interval);
        };
    }, [isGenerating, exportProgress.isOpen]);

    const formattedElapsedTime = useMemo(() => {
        const mins = Math.floor(elapsedTime / 60);
        const secs = elapsedTime % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }, [elapsedTime]);

    const formattedEstimatedRemaining = useMemo(() => {
        if (exportProgress.percent <= 5 || elapsedTime < 3) {
            return "Estimating...";
        }
        if (exportProgress.percent >= 98) {
            return "Finalizing file...";
        }
        const totalEstimatedSeconds = (elapsedTime / (exportProgress.percent / 100));
        const remainingSeconds = Math.max(1, Math.round(totalEstimatedSeconds - elapsedTime));
        const mins = Math.floor(remainingSeconds / 60);
        const secs = remainingSeconds % 60;
        if (mins > 0) {
            return `~${mins}m ${secs}s`;
        }
        return `~${secs}s`;
    }, [elapsedTime, exportProgress.percent]);

    const handleConfirmCancel = () => {
        setIsConfirmCancelOpen(false);
        if (exportAbortControllerRef.current) {
            try {
                exportAbortControllerRef.current.abort();
            } catch (_) {}
            exportAbortControllerRef.current = null;
        }
        setIsGenerating(false);
        setExportProgress(prev => ({ ...prev, isOpen: false }));
        toast.info("Report generation stopped immediately.");
    };

    // Fetch context data
    const { data: allJobpacksRes } = useSWR("/api/jobpack?limit=1000", fetcher, { revalidateOnFocus: false, dedupingInterval: 60000 });
    // Fallback fetch fires only after the primary list has resolved empty,
    // instead of doubling the /api/jobpack load on every mount.
    const allJobpackList = allJobpacksRes?.data;
    const { data: inspJobpacksRes } = useSWR(
        allJobpacksRes !== undefined && (!allJobpackList || allJobpackList.length === 0)
            ? "/api/jobpack?limit=1000&has_inspection=true"
            : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 60000 }
    );
    const { data: companySettings } = useSWR("/api/company-settings", fetcher, { revalidateOnFocus: false, dedupingInterval: 60000 });
    const { data: templatesRes } = useSWR("/api/report-templates", fetcher, { revalidateOnFocus: false, dedupingInterval: 60000 });
    const { data: structuresRes } = useSWR("/api/structures", fetcher, { revalidateOnFocus: false, dedupingInterval: 60000 });
    const { data: contractorsRes } = useSWR("/api/jobpack/utils/contractors", fetcher, { revalidateOnFocus: false, dedupingInterval: 60000 });
    const contractors = useMemo(() => contractorsRes?.data || [], [contractorsRes]);

    const jobpacks = useMemo(() => {
        const list = (allJobpacksRes?.data && allJobpacksRes.data.length > 0)
            ? allJobpacksRes.data
            : (inspJobpacksRes?.data || []);
        return [...list].sort((a, b) => 
            (a.name || "").localeCompare(b.name || "", undefined, { numeric: true })
        );
    }, [allJobpacksRes, inspJobpacksRes]);

    const structures = useMemo(() => {
        return [...(structuresRes?.data || [])].sort((a, b) => 
            (a.str_name || "").localeCompare(b.str_name || "", undefined, { numeric: true })
        );
    }, [structuresRes]);

    // If structureId came from URL as a bare numeric ID (e.g. "123"), normalize it to match the loaded option ID (e.g. "platform-123")
    useEffect(() => {
        if (!selections.structureId || structures.length === 0) return;
        const exactMatch = structures.find((s: any) => String(s.id) === String(selections.structureId));
        if (exactMatch) return;
        const bare = String(selections.structureId).replace(/^(platform|pipeline)-/, "");
        const fuzzyMatch = structures.find(
            (s: any) => String(s.id).replace(/^(platform|pipeline)-/, "") === bare
        );
        if (fuzzyMatch) {
            setSelections((prev) => ({ ...prev, structureId: String(fuzzyMatch.id) }));
        }
    }, [selections.structureId, structures]);

    const cleanStructureId = useMemo(() => {
        if (!selections.structureId) return "";
        return selections.structureId.replace(/^(platform|pipeline)-/, "");
    }, [selections.structureId]);

    // Fetch distinct inspection records combinations (jobpack_id, structure_id, sow_report_no)
    const { data: structureInspectionFiltersRes } = useSWR(
        cleanStructureId ? `/api/reports/inspection-filters?structure_id=${cleanStructureId}` : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 60000 }
    );

    const { data: sowsForStructureData } = useSWR(
        cleanStructureId ? `/api/sow?structure_id=${cleanStructureId}` : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 60000 }
    );

    const checkJobPackMatchesStructureFast = (
        jp: any, 
        selStructId: string, 
        selStructName: string | undefined
    ) => {
        if (!jp || !selStructId) return false;

        // 1. Direct structure columns on jobpack
        if (jp.structure_id !== undefined && jp.structure_id !== null && jp.structure_id.toString() === selStructId) return true;
        if (Array.isArray(jp.structure_ids) && jp.structure_ids.some((id: any) => id?.toString() === selStructId)) return true;

        const meta = jp.metadata || {};

        // 2. Direct structure IDs in metadata
        if (meta.structure_id !== undefined && meta.structure_id !== null && meta.structure_id.toString() === selStructId) return true;
        if (meta.platform_id !== undefined && meta.platform_id !== null && meta.platform_id.toString() === selStructId) return true;
        if (Array.isArray(meta.structure_ids) && meta.structure_ids.some((id: any) => id?.toString() === selStructId)) return true;

        // 3. Structures list in metadata (structures or structure_list)
        const structuresList = Array.isArray(meta.structures) 
            ? meta.structures 
            : Array.isArray(meta.structure_list) 
            ? meta.structure_list 
            : meta.structures 
            ? [meta.structures] 
            : [];

        if (structuresList.length > 0) {
            for (const s of structuresList) {
                if (!s) continue;
                if (typeof s === 'string' || typeof s === 'number') {
                    if (s.toString() === selStructId) return true;
                    if (selStructName && s.toString().toLowerCase().trim() === selStructName) return true;
                } else if (typeof s === 'object') {
                    const sid = s.id ?? s.str_id ?? s.structure_id ?? s.plat_id;
                    if (sid !== undefined && sid !== null && sid.toString() === selStructId) return true;
                    const sName = s.name ?? s.title ?? s.str_name ?? s.platform_name;
                    if (selStructName && sName && sName.toString().toLowerCase().trim() === selStructName) return true;
                }
            }
        }

        // 4. Platform / Structure name in metadata strings
        const metaPlatform = meta.platform || meta.platform_name || meta.structure_name || meta.platformName;
        if (selStructName && metaPlatform && metaPlatform.toString().toLowerCase().trim() === selStructName) return true;

        // 5. Check if jobpack name mentions the structure
        if (selStructName && jp.name && jp.name.toLowerCase().includes(selStructName)) return true;

        return false;
    };

    const filteredJobpacks = useMemo(() => {
        if (!selections.structureId) return jobpacks;
        
        const selStructId = selections.structureId.replace(/^(platform|pipeline)-/, "");
        const structObj = structures.find((s: any) => s.id?.toString() === selStructId);
        const selStructName = structObj?.str_name?.toLowerCase().trim();

        const inspectedJpIds = new Set(
            (structureInspectionFiltersRes?.data || []).map((f: any) => f.jobpack_id?.toString()).filter(Boolean)
        );
        const sowJpIds = new Set(
            (Array.isArray(sowsForStructureData?.data) ? sowsForStructureData.data : [])
                .map((s: any) => s.jobpack_id?.toString())
                .filter(Boolean)
        );
        
        const matches = jobpacks.filter((jp: any) => {
            const idStr = jp.id?.toString();
            if (inspectedJpIds.has(idStr)) return true;
            if (sowJpIds.has(idStr)) return true;
            return checkJobPackMatchesStructureFast(jp, selStructId, selStructName);
        });

        // Fallback to all jobpacks if nothing matched so user isn't locked out
        return matches.length > 0 ? matches : jobpacks;
    }, [selections.structureId, jobpacks, structureInspectionFiltersRes, sowsForStructureData, structures]);

    // Check if we already have SOW records in memory from structure data
    const hasSowReportsFromStructure = useMemo(() => {
        if (!selections.jobpackId) return false;
        if (Array.isArray(sowsForStructureData?.data)) {
            const hasSow = sowsForStructureData.data.some((s: any) => 
                s.jobpack_id?.toString() === selections.jobpackId && 
                Array.isArray(s.report_numbers) && 
                s.report_numbers.length > 0
            );
            if (hasSow) return true;
        }
        if (Array.isArray(structureInspectionFiltersRes?.data)) {
            const hasInsp = structureInspectionFiltersRes.data.some((f: any) => 
                f.jobpack_id?.toString() === selections.jobpackId && !!f.sow_report_no
            );
            if (hasInsp) return true;
        }
        return false;
    }, [selections.jobpackId, sowsForStructureData, structureInspectionFiltersRes]);

    // Fetch SOW and inspection filters for the selected Jobpack and Structure only as fallback
    const { data: jobpackInspFiltersRes } = useSWR(
        selections.jobpackId && cleanStructureId && !hasSowReportsFromStructure
            ? `/api/reports/inspection-filters?jobpack_id=${selections.jobpackId}&structure_id=${cleanStructureId}`
            : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 60000 }
    );

    const { data: sowsData } = useSWR(
        selections.jobpackId && cleanStructureId && !hasSowReportsFromStructure
            ? `/api/sow?jobpack_id=${selections.jobpackId}&structure_id=${cleanStructureId}` 
            : null, 
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 60000 }
    );

    const getSowReportsForJobpack = useCallback((jpId: string) => {
        if (!jpId) return [];
        const reportsSet = new Set<string>();

        // 1. From structure-level SOW data (already in memory)
        if (Array.isArray(sowsForStructureData?.data)) {
            sowsForStructureData.data.forEach((s: any) => {
                if (s.jobpack_id?.toString() === jpId && Array.isArray(s.report_numbers)) {
                    s.report_numbers.forEach((r: any) => {
                        const val = r?.number || r;
                        if (val && typeof val === 'string' && val.trim()) {
                            reportsSet.add(val.trim());
                        }
                    });
                }
            });
        }

        // 2. From structure-level inspection filters if matches jobpack (already in memory)
        if (structureInspectionFiltersRes?.data && Array.isArray(structureInspectionFiltersRes.data)) {
            structureInspectionFiltersRes.data.forEach((f: any) => {
                if (f.jobpack_id?.toString() === jpId && f.sow_report_no?.trim()) {
                    reportsSet.add(f.sow_report_no.trim());
                }
            });
        }

        // 3. Fallback from SOW data report_numbers
        if (sowsData?.data && typeof sowsData.data === 'object') {
            const reportNumbers = sowsData.data.report_numbers;
            if (Array.isArray(reportNumbers)) {
                reportNumbers.forEach((r: any) => {
                    const val = r?.number || r;
                    if (val && typeof val === 'string' && val.trim()) {
                        reportsSet.add(val.trim());
                    }
                });
            }
        }

        // 4. Fallback from jobpack-specific inspection filters
        if (jobpackInspFiltersRes?.data && Array.isArray(jobpackInspFiltersRes.data)) {
            jobpackInspFiltersRes.data.forEach((f: any) => {
                if (f.sow_report_no && typeof f.sow_report_no === 'string' && f.sow_report_no.trim()) {
                    reportsSet.add(f.sow_report_no.trim());
                }
            });
        }

        return Array.from(reportsSet).sort((a, b) => 
            String(a).localeCompare(String(b), undefined, { numeric: true })
        );
    }, [sowsForStructureData, structureInspectionFiltersRes, sowsData, jobpackInspFiltersRes]);

    const availableSowReports = useMemo(() => {
        return getSowReportsForJobpack(selections.jobpackId);
    }, [getSowReportsForJobpack, selections.jobpackId]);

    // Auto-select SOW report number when reports become available if none is currently selected
    useEffect(() => {
        if (selections.jobpackId && !selections.sowReportNo && availableSowReports.length > 0) {
            setSelections(s => ({
                ...s,
                sowReportNo: availableSowReports.length === 1 ? availableSowReports[0] : (s.sowReportNo || availableSowReports[0])
            }));
        }
    }, [selections.jobpackId, selections.sowReportNo, availableSowReports]);

    const structureOptions = useMemo(() => {
        return structures.map((s: any) => ({ value: s.id.toString(), label: s.str_name }));
    }, [structures]);

    const jobpackOptions = useMemo(() => {
        return filteredJobpacks.map((jp: any) => ({ value: jp.id.toString(), label: jp.name || jp.id }));
    }, [filteredJobpacks]);

    const sowReportOptions = useMemo(() => {
        return availableSowReports.map((no: string) => ({ value: no, label: no }));
    }, [availableSowReports]);

    // Fetch existing summary (with auto-import fallback for historical/old data)
    const { data: summaryData, mutate: refreshSummary } = useSWR(
        selections.jobpackId && cleanStructureId
            ? `/api/executive-summary?jobpack_id=${selections.jobpackId}&structure_id=${cleanStructureId}${selections.sowReportNo ? `&sow_report_no=${encodeURIComponent(selections.sowReportNo)}` : ""}`
            : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 60000 }
    );

    // Fetch insight data (Live stats)
    const { data: insightData, isLoading: isLoadingInsight } = useSWR(
        (showInsight || isAnalyticsOpen || enableInsightFetch) && selections.jobpackId && cleanStructureId && selections.sowReportNo
            ? `/api/inspection-summary?jobpack_id=${selections.jobpackId}&structure_id=${cleanStructureId}&sow_report_no=${selections.sowReportNo}`
            : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 60000 }
    );

    // Fetch templates for the active section to evaluate conditional rules
    const { data: sectionTemplatesRes, mutate: refreshSectionTemplates } = useSWR(
        selections.sowReportNo
            ? `/api/executive-summary/templates?section_id=${activeSectionId}`
            : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 60000 }
    );
    const sectionTemplates = sectionTemplatesRes?.data || [];
    const conditionalTemplate = sectionTemplates.find((t: any) => t.metadata?.template_type === "conditional");
    const existingRules = conditionalTemplate?.metadata || null;

    const customVariables = summaryData?.data?.metadata?.custom_variables || {};

    const handleSaveRules = async (rules: any) => {
        const res = await fetch("/api/executive-summary/templates", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                template_name: `Conditional Rules - ${activeSectionId}`,
                section_id: activeSectionId,
                content: "[Conditional Rules]",
                client_name: companySettings?.data?.company_name || "",
                metadata: {
                    template_type: "conditional",
                    ...rules
                }
            })
        });
        if (!res.ok) throw new Error("Failed to save conditional rules");
        refreshSectionTemplates();
    };

    const handleSaveCustomVariables = async (vars: Record<string, string>) => {
        if (!selections.jobpackId || !cleanStructureId || !selections.sowReportNo) return;
        
        const sections = EXECUTIVE_SUMMARY_TOC.map(s => ({
            id: s.id,
            title: s.title,
            content: sectionsData[s.id] || ""
        }));
        
        const updatedMetadata = {
            ...(summaryData?.data?.metadata || {}),
            custom_variables: vars
        };
        
        const res = await fetch("/api/executive-summary", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                jobpack_id: Number(selections.jobpackId),
                structure_id: Number(cleanStructureId),
                sow_report_no: selections.sowReportNo,
                sections,
                metadata: updatedMetadata
            })
        });
        
        if (!res.ok) throw new Error("Failed to save custom variables");
        refreshSummary();
    };

    // Robust extractor for sections in array, object, or string format
    const extractSectionsMap = useCallback((sections: any): Record<string, string> => {
        const result: Record<string, string> = {};
        if (!sections) return result;
        let parsed = sections;
        if (typeof parsed === "string") {
            try { parsed = JSON.parse(parsed); } catch {}
        }
        if (Array.isArray(parsed)) {
            parsed.forEach((s: any) => {
                if (s && s.id) {
                    result[s.id] = s.content ?? s.findings ?? s.text ?? s.value ?? "";
                }
            });
        } else if (parsed && typeof parsed === "object") {
            Object.entries(parsed).forEach(([k, v]) => {
                result[k] = typeof v === "string" ? v : (v as any)?.content ?? (v as any)?.text ?? "";
            });
        }
        return result;
    }, []);

    useEffect(() => {
        if (summaryData?.data?.sections) {
            const data = extractSectionsMap(summaryData.data.sections);
            const count = Object.values(data).filter(v => v && v.trim()).length;
            setSectionsData(data);
            if (count > 0 && selections.sowReportNo) {
                toast.success(`Loaded saved executive summary for SOW ${selections.sowReportNo} (${count} section${count > 1 ? "s" : ""})`);
            }
        } else {
            setSectionsData({});
        }
    }, [summaryData?.data, extractSectionsMap, selections.sowReportNo]);

    const activeSection = useMemo(() => 
        EXECUTIVE_SUMMARY_TOC.find(s => s.id === activeSectionId), 
    [activeSectionId]);

    const handleSave = async () => {
        if (!selections.jobpackId || !cleanStructureId || !selections.sowReportNo) return;
        
        setIsSaving(true);
        try {
            const sections = EXECUTIVE_SUMMARY_TOC.map(s => ({
                id: s.id,
                title: s.title,
                content: sectionsData[s.id] || ""
            }));

            const res = await fetch("/api/executive-summary", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    jobpack_id: Number(selections.jobpackId),
                    structure_id: Number(cleanStructureId),
                    sow_report_no: selections.sowReportNo,
                    sections,
                    metadata: { last_saved_at: new Date().toISOString() }
                })
            });

            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.error || "Failed to save");
            }

            toast.success("Executive Summary saved successfully");
            refreshSummary();
        } catch (error: any) {
            console.error("Save error:", error);
            toast.error(error.message || "Error saving summary");
        } finally {
            setIsSaving(false);
        }
    };

    
    const editorStatsContext = useMemo(() => {
        const jp = jobpacks.find((j: any) => j.id.toString() === selections.jobpackId);
        const str = structures.find((s: any) => s.id.toString() === selections.structureId);
        const clientName = companySettings?.data?.company_name || jp?.metadata?.contrac || "PETRONAS Carigali Sdn Bhd";
        const contractor = jp?.metadata?.contrac || "Alam Maritim (M) Sdn. Bhd.";
        const vessel = jp?.metadata?.vessel || "DSV Resolution";
        const startDate = jp?.metadata?.istart ? new Date(jp.metadata.istart).toLocaleDateString("en-GB") : (jp?.start_date || "N/A");
        const endDate = jp?.metadata?.iend ? new Date(jp.metadata.iend).toLocaleDateString("en-GB") : (jp?.end_date || "N/A");
        const reportNo = selections.sowReportNo || "N/A";
        const anomalies = insightData?.data?.anomalies || {};

        return {
            PLATFORM_NAME: str?.str_name || "Bokor-A Drilling (BODP-A)",
            PLATFORM_TITLE: str?.str_name || "Bokor-A Drilling (BODP-A)",
            FIELD_NAME: str?.field_name || "Bokor Field",
            LOCATION: (str as any)?.location || "Sarawak",
            JOB_PACK_NAME: jp?.name || selections.jobpackId || "N/A",
            REPORT_NO: reportNo,
            SOW_REPORT_NO: reportNo,
            START_DATE: startDate,
            END_DATE: endDate,
            VESSEL_NAME: vessel,
            VESSELS_INVOLVED: vessel,
            CLIENT_NAME: clientName,
            CLIENT_SHORT: companySettings?.data?.client_short || "PCSB",
            CONTRACTOR: contractor,
            CONTRACT_NO: jp?.metadata?.contract_ref || jp?.metadata?.inspno || "RFP-000000050052",
            CONTRACT_REF: jp?.metadata?.contract_ref || "RFP-000000050052",
            COMPANY_REP: jp?.metadata?.comprep || "N/A",
            TODAY_SHORT: new Date().toLocaleDateString("en-GB"),
            INSPECTION_YEAR: new Date().getFullYear().toString(),
            TOTAL_ANOMALIES: anomalies.total ?? 0,
            P1_ANOMALIES: anomalies.byPriority?.["Priority 1"] ?? anomalies.byPriority?.P1 ?? 0,
            P2_ANOMALIES: anomalies.byPriority?.["Priority 2"] ?? anomalies.byPriority?.P2 ?? 0,
            P3_ANOMALIES: anomalies.byPriority?.["Priority 3"] ?? anomalies.byPriority?.P3 ?? 0,
            P4_ANOMALIES: anomalies.byPriority?.["Priority 4"] ?? anomalies.byPriority?.P4 ?? 0,
            OBS_ANOMALIES: anomalies.byPriority?.["Observation"] ?? anomalies.byPriority?.OBS ?? 0,
            OPEN_ANOMALIES: anomalies.open ?? 0,
            RECTIFIED_ANOMALIES: anomalies.rectified ?? 0,
            SOW_COMPLETION: "100%",
            TOTAL_RECORDS: insightData?.data?.records?.total || 0,
            CP_MIN: insightData?.data?.cp?.minVal || "-850",
            CP_MAX: insightData?.data?.cp?.maxVal || "-1020",
            MGI_MAX: insightData?.data?.mgi?.max || "65",
            MGI_AVG: insightData?.data?.mgi?.avg ? Math.round(insightData.data.mgi.avg) : "38",
            SCOUR_EXPOSED: insightData?.data?.scour?.exposed || "0",
            incomplete_records: insightData?.data?.incomplete_records || [],
            outstanding_tasks: insightData?.data?.outstanding_tasks || [],
            sow_summary: insightData?.data?.sow_summary || insightData?.data?.sowSummary || [],
            insightData: insightData?.data || {},
            ...customVariables
        };
    }, [jobpacks, structures, selections, companySettings, insightData, customVariables]);

    const handleExportDocx = async () => {
        if (!selections.jobpackId || !selections.structureId || !selections.sowReportNo) return;
        
        const jp = jobpacks.find((j:any) => j.id.toString() === selections.jobpackId);
        const str = structures.find((s:any) => s.id.toString() === selections.structureId);
        
        // Find default template for selected type
        const allTemplates = templatesRes?.data || [];
        const templates = allTemplates.filter((t: any) => t.type === reportType);
        const template = templates.find((t: any) => t.is_default) || templates[0];

        if (!template) {
            toast.error(`No ${reportType} template found. Please upload one in settings.`);
            setIsSettingsOpen(true);
            return;
        }

        setIsGenerating(true);
        const abortController = new AbortController();
        exportAbortControllerRef.current = abortController;
        const signal = abortController.signal;

        setExportProgress({
            isOpen: true,
            percent: 3,
            title: `Generating ${reportType === "preliminary" ? "Preliminary" : "Final"} Executive Summary`,
            status: "Initializing export configuration...",
            detail: `Structure: ${str?.str_name || "N/A"} | Job Pack: ${jp?.name || "N/A"}`
        });

        let preloadedTemplateBuffer: ArrayBuffer | null = null;
        let allRecords: any[] = [];
        let mappedData: any = {};
        let structureVisuals: any[] = [];
        let reportData: Record<string, any> = {};

        try {
            if (signal.aborted) throw new DOMException("Aborted", "AbortError");
            // Step 1: Preload template early to inspect required tags and eliminate duplicate download
            setExportProgress(prev => ({
                ...prev,
                percent: 8,
                status: "Analyzing document template structure...",
                detail: `Inspecting ${template.name || "template"} tags...`
            }));

            const { PizZip, normalizeDelimiters, generateTemplateReport, mapInspectionDataForDocx, generateMgiProfileImage, generateSeabedMapImage } = await import("@/utils/report-generators/report-data-mapper");
            const activeTemplateTags = new Set<string>();

            try {
                const tPath = template.storage_path;
                const tUrl = tPath.startsWith("data:") ? tPath : `${tPath}${tPath.includes("?") ? "&" : "?"}_t=${Date.now()}`;
                const tRes = await fetch(tUrl, { signal, cache: "no-store" });
                if (tRes.ok) {
                    preloadedTemplateBuffer = await tRes.arrayBuffer();

                    const zip = new PizZip(preloadedTemplateBuffer);

                    normalizeDelimiters(zip);
                    preloadedTemplateBuffer = zip.generate({ type: "arraybuffer" });
                    const docFiles = zip.file(/word\/(document|header\d*|footer\d*)\.xml/);
                    for (const df of docFiles) {
                        const xmlText = df.asText();
                        const tagRegex = /\{[#/\%^!?$@]?([A-Za-z0-9_]+)\}/g;
                        let m: RegExpExecArray | null;
                        while ((m = tagRegex.exec(xmlText)) !== null) {
                            activeTemplateTags.add(m[1].toUpperCase());
                        }
                    }
                    let detectedParentPrefix = "1";
                    try {
                        const docFile = zip.file("word/document.xml");
                        if (docFile) {
                            const docXml = docFile.asText();
                            // 1. Check for explicit tag like {PARENT_SECTION_NO: 2}, {SECTION_NO: 2}, {CHAPTER_NO: 2}, {PARENT_NO: 2}
                            const explicitMatch = docXml.match(/\{(?:PARENT_SECTION_NO|SECTION_NO|CHAPTER_NO|PARENT_NO|SECTION_PREFIX)\s*[:=]\s*(\d+(?:\.\d+)*)\}/i);
                            if (explicitMatch) {
                                detectedParentPrefix = explicitMatch[1];
                            } else {
                                // 2. Scan the paragraph immediately preceding {#SECTIONS} or {SECTIONS}
                                const sectionsPos = docXml.search(/\{#?SECTIONS\}/i);
                                if (sectionsPos !== -1) {
                                    const textBefore = docXml.substring(0, sectionsPos);
                                    const pMatches = Array.from(textBefore.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi));
                                    if (pMatches.length > 0) {
                                        for (let i = pMatches.length - 1; i >= Math.max(0, pMatches.length - 5); i--) {
                                            const rawPContent = pMatches[i][1];
                                            const cleanText = rawPContent.replace(/<[^>]+>/g, "").trim();
                                            if (!cleanText) continue;
                                            const numMatch = cleanText.match(/^(\d+(?:\.\d+)*)\.?\s+/i) || cleanText.match(/^(?:Section|Chapter)\s+(\d+(?:\.\d+)*)/i);
                                            if (numMatch) {
                                                detectedParentPrefix = numMatch[1];
                                                console.log(`[ExecutiveSummary] Auto-detected parent section number from template: ${detectedParentPrefix} (from "${cleanText}")`);
                                                break;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    } catch (detectErr) {
                        console.warn("[ExecutiveSummary] Could not auto-detect parent section number:", detectErr);
                    }
                    (template as any)._detectedParentPrefix = detectedParentPrefix;
                    setExportProgress(prev => ({
                        ...prev,
                        percent: 14,
                        status: `Template analyzed (${activeTemplateTags.size} tags detected, parent section: ${detectedParentPrefix})`,
                        detail: `Found ${activeTemplateTags.size} dynamic tags in DOCX template`
                    }));
                }
            } catch (tErr) {
                console.warn("[ExecutiveSummary] Could not preload/analyze template tags:", tErr);
            }


            
            const activeParentPrefix = (template as any)?._detectedParentPrefix || "1";

            const sections = EXECUTIVE_SUMMARY_TOC.map((s, idx) => {
                const isIntro = s.id === "intro" || idx === 0;
                const pNo = `${activeParentPrefix}.${idx + 1}`;
                const sectionData: any = {
                    id: s.id,
                    title: s.title,
                    content: sectionsData[s.id] || "",
                    no: idx + 1,
                    parent_no: activeParentPrefix,
                    PARENT_NO: activeParentPrefix,
                    paragraph_no: pNo,
                    PARAGRAPH_NO: pNo,
                    sub_paragraph_no_1: `${pNo}.1`,
                    SUB_PARAGRAPH_NO_1: `${pNo}.1`,
                    paragraph_no_1: `${pNo}.1`,
                    PARAGRAPH_NO_1: `${pNo}.1`,
                    sub_paragraph_no_2: `${pNo}.2`,
                    SUB_PARAGRAPH_NO_2: `${pNo}.2`,
                    paragraph_no_2: `${pNo}.2`,
                    PARAGRAPH_NO_2: `${pNo}.2`,
                    sub_paragraph_no_3: `${pNo}.3`,
                    SUB_PARAGRAPH_NO_3: `${pNo}.3`,
                    paragraph_no_3: `${pNo}.3`,
                    PARAGRAPH_NO_3: `${pNo}.3`,
                    sub_paragraph_no_4: `${pNo}.4`,
                    SUB_PARAGRAPH_NO_4: `${pNo}.4`,
                    paragraph_no_4: `${pNo}.4`,
                    PARAGRAPH_NO_4: `${pNo}.4`,
                    sub_paragraph_no_5: `${pNo}.5`,
                    SUB_PARAGRAPH_NO_5: `${pNo}.5`,
                    paragraph_no_5: `${pNo}.5`,
                    PARAGRAPH_NO_5: `${pNo}.5`,
                    is_intro: isIntro,
                    IS_INTRO: isIntro,
                };
                
                // Specific paragraph numbers for anomaly sub-headings
                if (s.id === "anomaly_finding") {
                    sectionData.paragraph_no_anomaly_summary = `${pNo}.1`;
                    sectionData.PARAGRAPH_NO_ANOMALY_SUMMARY = `${pNo}.1`;
                    sectionData.paragraph_no_sow_status = `${pNo}.2`;
                    sectionData.PARAGRAPH_NO_SOW_STATUS = `${pNo}.2`;
                    sectionData.paragraph_no_sow_summary = `${pNo}.2`;
                    sectionData.PARAGRAPH_NO_SOW_SUMMARY = `${pNo}.2`;
                    sectionData.paragraph_no_anomaly_list = `${pNo}.3`;
                    sectionData.PARAGRAPH_NO_ANOMALY_LIST = `${pNo}.3`;
                    sectionData.paragraph_no_findings = `${pNo}.4`;
                    sectionData.PARAGRAPH_NO_FINDINGS = `${pNo}.4`;
                }

                if (s.id === "incomplete") {
                    sectionData.paragraph_no_incomplete_scope = `${pNo}.1`;
                    sectionData.PARAGRAPH_NO_INCOMPLETE_SCOPE = `${pNo}.1`;
                    sectionData.paragraph_no_outstanding_tasks = `${pNo}.2`;
                    sectionData.PARAGRAPH_NO_OUTSTANDING_TASKS = `${pNo}.2`;
                }
                
                // Create boolean flags like 'is_seabed' or 'is_marine_growth'
                sectionData[`is_${s.id}`] = true;
                sectionData[`IS_${s.id.toUpperCase()}`] = true;
                
                return sectionData;
            });

            setExportProgress(prev => ({
                ...prev,
                percent: 18,
                status: "Fetching report aliases and contractor profiles...",
                detail: "Loading report configurations"
            }));

            // Fetch Aliases
            if (signal.aborted) throw new DOMException("Aborted", "AbortError");
            const aliasesRes = await fetch(`/api/report-aliases?_t=${Date.now()}`, { signal, cache: "no-store" });
            let aliases: any[] = [];
            if (aliasesRes.ok) {
                const aliasesData = await aliasesRes.json();
                aliases = Array.isArray(aliasesData?.data) ? aliasesData.data : [];
            }

            // Fetch Contractors
            if (signal.aborted) throw new DOMException("Aborted", "AbortError");
            const contractorsRes = await fetch(`/api/jobpack/utils/contractors?_t=${Date.now()}`, { signal, cache: "no-store" });
            let contractors: any[] = [];
            if (contractorsRes.ok) {
                const contrData = await contractorsRes.json();
                contractors = Array.isArray(contrData?.data) ? contrData.data : [];
            }
            const activeContracVal = String(jp?.metadata?.contrac || jp?.metadata?.contractor || "").trim().toLowerCase();
            let activeContractor = contractors.find((c: any) => 
                String(c.lib_id).toLowerCase() === activeContracVal ||
                String(c.id).toLowerCase() === activeContracVal ||
                String(c.code || "").toLowerCase() === activeContracVal ||
                String(c.lib_desc || "").toLowerCase() === activeContracVal
            );
            if (!activeContractor && activeContracVal) {
                activeContractor = contractors.find((c: any) => 
                    (c.lib_id && activeContracVal.includes(String(c.lib_id).toLowerCase())) ||
                    (c.code && activeContracVal.includes(String(c.code).toLowerCase())) ||
                    (c.lib_desc && activeContracVal.includes(String(c.lib_desc).toLowerCase()))
                );
            }
            if (!activeContractor) {
                activeContractor = contractors.find((c: any) => Boolean(c.logo_url));
            }

            setExportProgress(prev => ({
                ...prev,
                percent: 22,
                status: `Querying inspection records for ${str?.str_name || "structure"}...`,
                detail: `SOW Report No: ${selections.sowReportNo}`
            }));

            // Fetch Detailed Records
            if (signal.aborted) throw new DOMException("Aborted", "AbortError");
            const recordsRes = await fetch(
                `/api/inspection-records?jobpack_id=${selections.jobpackId}&structure_id=${cleanStructureId || selections.structureId}&sow_report_no=${encodeURIComponent(selections.sowReportNo || "")}&_t=${Date.now()}`,
                { signal, cache: "no-store" }
            );
            if (!recordsRes.ok) {
                const errText = await recordsRes.text();
                throw new Error(`Failed to fetch inspection records: ${recordsRes.status} ${recordsRes.statusText}`);
            }
            const recordsData = await recordsRes.json();
            allRecords = Array.isArray(recordsData?.data) ? recordsData.data : [];

            if (signal.aborted) throw new DOMException("Aborted", "AbortError");
            setExportProgress(prev => ({
                ...prev,
                percent: 26,
                status: `Retrieved ${allRecords.length} inspection records from database`,
                detail: `Mapping records & generating sub-reports for ${allRecords.length} items...`
            }));

            // Map data for DOCX
            mappedData = await mapInspectionDataForDocx(
                allRecords,
                aliases,
                jp,
                str,
                selections.sowReportNo,
                companySettings?.data,
                activeTemplateTags,
                (info) => {
                    setExportProgress(prev => ({
                        ...prev,
                        percent: info.percent !== undefined ? info.percent : prev.percent,
                        status: info.status || prev.status,
                        detail: info.detail || prev.detail
                    }));
                },
                signal
            );

            setExportProgress(prev => ({
                ...prev,
                percent: 70,
                status: "Generating MGI thickness profile and Seabed survey graphs...",
                detail: "Rendering graphs & visual documentation"
            }));

            // Generate MGI Graph if applicable and requested by template
            if (!activeTemplateTags.size || activeTemplateTags.has("MGI_GRAPH") || activeTemplateTags.has("HAS_MGI_GRAPH")) {
                const mgiRecords = allRecords.filter((r: any) => 
                    (r.inspection_type?.code || "").toUpperCase() === "RMGI" || 
                    (r.inspection_type?.code || "").toUpperCase() === "MGROW"
                );
                if (mgiRecords.length > 0) {
                    const mgiGraph = await generateMgiProfileImage(mgiRecords);
                    if (mgiGraph) {
                        mappedData.MGI_GRAPH = {
                            data: mgiGraph,
                            extension: '.png'
                        };
                    }
                }
            }

            // Generate Seabed Map Graph if applicable and requested by template
            if (!activeTemplateTags.size || activeTemplateTags.has("SEABED_GRAPH") || activeTemplateTags.has("HAS_SEABED_GRAPH")) {
                const seabedRecords = allRecords.filter((r: any) => 
                    (r.inspection_type?.code || "").toUpperCase() === "RSEAB"
                );
                if (seabedRecords.length > 0) {
                    const seabedGraph = await generateSeabedMapImage(seabedRecords);
                    if (seabedGraph) {
                        mappedData.SEABED_GRAPH = {
                            data: seabedGraph,
                            extension: '.png'
                        };
                    }
                }
            }

            // Fetch Structure Visuals only if the template actually uses them
            structureVisuals = [];
            const needsVisuals = !activeTemplateTags.size || 
                activeTemplateTags.has("STRUCTURE_VISUALS") || 
                activeTemplateTags.has("HAS_VISUALS") || 
                activeTemplateTags.has("VISUALS");

            if (needsVisuals) {
                try {
                    const structType = (str?.str_type || "PLATFORM").toLowerCase();
                    const sourceType = `${structType}_structure_image`;
                    const apiRes = await fetch(`/api/attachment/${sourceType}/${cleanStructureId || selections.structureId}?_t=${Date.now()}`, { cache: "no-store" });
                    if (apiRes.ok) {
                        const apiJson = await apiRes.json();
                        const visualAtts = Array.isArray(apiJson.data) ? apiJson.data.slice(0, 6) : [];

                        if (visualAtts.length > 0) {
                            const { createClient } = await import("@/utils/supabase/client");
                            const supabase = createClient();

                            structureVisuals = await Promise.all(visualAtts.map(async (att: any) => {
                                const title = att.meta?.title || att.name || "Visual Documentation";
                                const description = att.meta?.description || att.description || "";

                                let imgData: any = null;
                                const isExternal = typeof att.path === "string" && (att.path.startsWith("http://") || att.path.startsWith("https://"));
                                if (!isExternal && att.path) {
                                    try {
                                        // 4-second timeout guard to prevent storage downloads from hanging
                                        const downloadPromise = supabase.storage
                                            .from("attachments")
                                            .download(att.path);
                                        const timeoutPromise = new Promise<{ data: null; error: Error }>((_, reject) => 
                                            setTimeout(() => reject(new Error("Timeout")), 4000)
                                        );
                                        const { data: blob, error: downloadError } = await Promise.race([downloadPromise, timeoutPromise]) as any;

                                        if (blob && !downloadError) {
                                            const arrayBuffer = await blob.arrayBuffer();
                                            imgData = new Uint8Array(arrayBuffer);
                                        } else if (downloadError) {
                                            console.warn("Storage download failed, using URL fallback:", downloadError);
                                        }
                                    } catch (downloadErr) {
                                        console.warn("Storage download skipped or timed out, using URL fallback:", downloadErr);
                                    }
                                }

                                if (!imgData) {
                                    const pathParam = att.path ? `&path=${encodeURIComponent(att.path)}` : "";
                                    imgData = `/api/attachment/url?id=${att.id}${pathParam}`;
                                }

                                const fileExt = att.meta?.file_type?.split('/')[1] ? `.${att.meta.file_type.split('/')[1]}` : '.jpg';

                                return {
                                    title,
                                    description,
                                    photo: { data: imgData, extension: fileExt }
                                };
                            }));
                        }
                    }
                } catch (e) {
                    console.warn("Error fetching visual attachments:", e);
                }
            }

            setExportProgress(prev => ({
                ...prev,
                percent: 74,
                status: "Fetching anomaly and defect records from register...",
                detail: `SOW Report: ${selections.sowReportNo}`
            }));

            let anomaliesResData: any[] = [];
            try {
                const anomRes = await fetch(`/api/reports/anomaly-report?jobpack_id=${selections.jobpackId}&structure_id=${cleanStructureId || selections.structureId}&sow_report_no=${encodeURIComponent(selections.sowReportNo)}&_t=${Date.now()}`, { cache: "no-store" });
                if (anomRes.ok) {
                    const json = await anomRes.json();
                    if (Array.isArray(json?.data)) {
                        anomaliesResData = json.data;
                    }
                }
            } catch (err) {
                console.warn("Failed to fetch anomaly report API:", err);
            }

            setExportProgress(prev => ({
                ...prev,
                percent: 77,
                status: `Retrieved ${anomaliesResData.length} anomaly and defect records`,
                detail: "Computing priority matrices and category summaries..."
            }));

            const buildAnomalyFindingsText = (item: any): string => {
                if (!item) return "-";
                const d = (typeof item.inspection_data === "string" ? (() => { try { return JSON.parse(item.inspection_data); } catch { return {}; } })() : item.inspection_data) || {};

                // 1. Inspection Findings
                let cleanInsp = String(
                    item.observations || 
                    item.inspection_description || 
                    item.inspectionDescription || 
                    item.findings || 
                    d.findings || 
                    d.comments || 
                    ""
                ).trim();
                if (cleanInsp === "-" || cleanInsp.toUpperCase() === "N/A" || cleanInsp.toUpperCase() === "NONE") {
                    cleanInsp = "";
                }

                // 2. Anomaly Findings / Defect Description
                let cleanDefect = String(
                    item.defect_description || 
                    item.defectDescription || 
                    item.defect_desc || 
                    item.description || 
                    item.insp_anomalies?.[0]?.defect_description || 
                    item.insp_anomalies?.[0]?.description || 
                    ""
                ).trim();
                if (cleanDefect === "-" || cleanDefect.toUpperCase() === "N/A" || cleanDefect.toUpperCase() === "NONE") {
                    cleanDefect = "";
                }

                // 3. Readings
                const readingLines: string[] = [];

                // 3a. Primary CP Reading
                const primaryCp = item.cp_reading ?? item.cp_rdg ?? item.cp_reading_mv ?? item.cp ?? item.cp_stab ?? item.cp_val ?? d.cp_reading ?? d.cp_rdg ?? d.cp_reading_mv ?? d.cp ?? d.cp_stab ?? d.cp_val;
                if (primaryCp !== null && primaryCp !== undefined && String(primaryCp).trim() !== "" && String(primaryCp).trim() !== "-" && String(primaryCp).trim().toUpperCase() !== "N/A") {
                    let cpStr = String(primaryCp).trim();
                    if (cpStr.toLowerCase().startsWith("cp")) {
                        readingLines.push(cpStr);
                    } else {
                        const cpUnit = cpStr.toLowerCase().includes("mv") ? "" : " mV";
                        readingLines.push(`CP Reading: ${cpStr}${cpUnit}`);
                    }
                }

                // 3b. Additional CP Reading
                const rawAddCp = item.cp_rdg_additional ?? item.cp_additional ?? item.cp_readings ?? item.additional_cp ?? item.add_cp ?? item.add_cp_reading ?? d.cp_rdg_additional ?? d.cp_additional ?? d.cp_readings ?? d.additional_cp ?? d.add_cp ?? d.add_cp_reading;
                if (Array.isArray(rawAddCp)) {
                    rawAddCp.forEach((entry: any, idx: number) => {
                        if (entry === null || entry === undefined) return;
                        if (typeof entry === "object") {
                            const val = entry.reading ?? entry.cp_rdg ?? entry.value ?? entry.cp ?? "";
                            if (val !== "" && val !== null && val !== undefined && String(val).trim() !== "" && String(val).trim() !== "-") {
                                const cpUnit = String(val).toLowerCase().includes("mv") ? "" : " mV";
                                const loc = entry.location || entry.position ? ` (${entry.location || entry.position})` : (rawAddCp.length > 1 ? ` #${idx + 1}` : "");
                                readingLines.push(`Additional CP Reading${loc}: ${String(val).trim()}${cpUnit}`);
                            }
                        } else if (String(entry).trim() !== "" && String(entry).trim() !== "-" && String(entry).trim().toUpperCase() !== "N/A") {
                            let addCpStr = String(entry).trim();
                            if (addCpStr.toLowerCase().startsWith("additional cp") || addCpStr.toLowerCase().startsWith("cp")) {
                                readingLines.push(addCpStr);
                            } else {
                                const cpUnit = addCpStr.toLowerCase().includes("mv") ? "" : " mV";
                                const num = rawAddCp.length > 1 ? ` #${idx + 1}` : "";
                                readingLines.push(`Additional CP Reading${num}: ${addCpStr}${cpUnit}`);
                            }
                        }
                    });
                } else if (rawAddCp && typeof rawAddCp === "object") {
                    const val = rawAddCp.reading ?? rawAddCp.cp_rdg ?? rawAddCp.value ?? "";
                    if (val !== "" && val !== null && String(val).trim() !== "" && String(val).trim() !== "-") {
                        const cpUnit = String(val).toLowerCase().includes("mv") ? "" : " mV";
                        const loc = rawAddCp.location || rawAddCp.position ? ` (${rawAddCp.location || rawAddCp.position})` : "";
                        readingLines.push(`Additional CP Reading${loc}: ${String(val).trim()}${cpUnit}`);
                    }
                } else if (rawAddCp && String(rawAddCp).trim() !== "" && String(rawAddCp).trim() !== "-" && String(rawAddCp).trim().toUpperCase() !== "N/A") {
                    let addCpStr = String(rawAddCp).trim();
                    if (addCpStr.toLowerCase().startsWith("additional cp")) {
                        readingLines.push(addCpStr);
                    } else if (addCpStr.toLowerCase().startsWith("cp")) {
                        readingLines.push(`Additional ${addCpStr}`);
                    } else {
                        const cpUnit = addCpStr.toLowerCase().includes("mv") ? "" : " mV";
                        readingLines.push(`Additional CP Reading: ${addCpStr}${cpUnit}`);
                    }
                }

                // 3c. Additional UT Reading
                const rawAddUt = item.additional_ut ?? item.add_ut ?? item.ut_readings ?? item.ut_reading ?? item.ut_reading_mm ?? item.ut_rdg ?? item.ut_val ?? item.ut_thickness ?? item.nominal_wt ?? d.additional_ut ?? d.add_ut ?? d.ut_readings ?? d.ut_reading ?? d.ut_reading_mm ?? d.ut_rdg ?? d.ut_val ?? d.ut_thickness ?? d.nominal_wt;
                const clockPts = ['ut_12_o_clock', 'ut_3_o_clock', 'ut_6_o_clock', 'ut_9_o_clock'];
                const clockLabels = ['12h', '3h', '6h', '9h'];
                const clockDetails: string[] = [];
                clockPts.forEach((k, idx) => {
                    const ptVal = d[k] ?? item[k];
                    if (ptVal != null && String(ptVal).trim() !== '' && String(ptVal).trim() !== '-' && String(ptVal).trim().toUpperCase() !== 'N/A') {
                        clockDetails.push(`${clockLabels[idx]}: ${ptVal}mm`);
                    }
                });

                if (clockDetails.length > 0) {
                    readingLines.push(`Additional UT Reading: ${clockDetails.join(', ')}`);
                } else if (Array.isArray(rawAddUt)) {
                    rawAddUt.forEach((entry: any, idx: number) => {
                        if (entry === null || entry === undefined) return;
                        const val = typeof entry === "object" ? (entry.reading ?? entry.ut_rdg ?? entry.value ?? entry.ut ?? "") : entry;
                        if (val !== "" && val !== null && String(val).trim() !== "" && String(val).trim() !== "-" && String(val).trim().toUpperCase() !== "N/A") {
                            const utUnit = String(val).toLowerCase().includes("mm") ? "" : " mm";
                            const num = rawAddUt.length > 1 ? ` #${idx + 1}` : "";
                            readingLines.push(`Additional UT Reading${num}: ${String(val).trim()}${utUnit}`);
                        }
                    });
                } else if (rawAddUt && String(rawAddUt).trim() !== "" && String(rawAddUt).trim() !== "-" && String(rawAddUt).trim().toUpperCase() !== "N/A") {
                    let addUtStr = String(rawAddUt).trim();
                    if (addUtStr.toLowerCase().startsWith("additional ut") || addUtStr.toLowerCase().startsWith("ut")) {
                        readingLines.push(addUtStr);
                    } else {
                        const utUnit = addUtStr.toLowerCase().includes("mm") ? "" : " mm";
                        readingLines.push(`Additional UT Reading: ${addUtStr}${utUnit}`);
                    }
                }

                // Assemble text blocks:
                // 1. Inspection findings
                // [one blank line: \n\n]
                // 2. Anomaly findings or Defect Description
                // [one blank line: \n\n]
                // 3. Readings (CP reading + Additional CP reading + Additional UT reading)
                const textBlocks: string[] = [];

                if (cleanInsp) {
                    textBlocks.push(cleanInsp);
                }

                if (cleanDefect && cleanDefect !== cleanInsp) {
                    textBlocks.push(cleanDefect);
                }

                if (readingLines.length > 0) {
                    textBlocks.push(readingLines.join("\n"));
                }

                if (textBlocks.length === 0) {
                    return cleanDefect || cleanInsp || "-";
                }

                return textBlocks.join("\n\n");
            };

            const rawAnomaliesMap = new Map<string, any>();

            // 1. From anomaly-report API (already strictly scoped to jobpack_id, structure_id, and sow_report_no)
            anomaliesResData.forEach((a: any) => {
                const key = String(a.anomaly_id || a.id || a.display_ref_no || a.ref_no || Math.random());
                rawAnomaliesMap.set(key, {
                    ...a,
                    ref: a.display_ref_no || a.anomaly_ref_no || a.ref_no || `ID: ${a.id || a.anomaly_id}`,
                    ref_no: a.display_ref_no || a.anomaly_ref_no || a.ref_no || `ID: ${a.id || a.anomaly_id}`,
                    anom_no: a.display_ref_no || a.anomaly_ref_no || a.ref_no || `ID: ${a.id || a.anomaly_id}`,
                    qid: a.component_qid || a.qid || a.structure_components?.q_id || "N/A",
                    elevation: a.elevation || a.elev || "-",
                    priority: a.priority || a.priority_code || "N/A",
                    defectCode: a.defect_type || a.defect_type_code || a.category || "N/A",
                    defect_code: a.defect_type || a.defect_type_code || a.category || "N/A",
                    description: a.defect_description || a.description || a.observations || a.findings || "-",
                    defect_description: a.defect_description || a.description || a.observations || "-",
                    inspection_description: a.observations || a.inspection_description || a.findings || "-",
                    status: a.status || a.anomaly_status || "OPEN",
                    is_rectified: a.rectified === true || a.rectified === 1 || String(a.status || "").toLowerCase() === "rectified",
                    rectified_remarks: a.rectified_remarks || "-",
                    rectification_date: a.rectified_date || "-"
                });
            });

            // 2. Only fallback to insightData or allRecords IF anomaliesResData returned nothing
            if (rawAnomaliesMap.size === 0) {
                (insightData?.data?.anomalies?.items || []).forEach((a: any) => {
                    const key = String(a.anomaly_id || a.id || a.ref || a.ref_no || Math.random());
                    if (!rawAnomaliesMap.has(key)) {
                        rawAnomaliesMap.set(key, a);
                    }
                });

                if (rawAnomaliesMap.size === 0) {
                    allRecords.forEach((r: any) => {
                        const isAnom = (r.insp_anomalies && r.insp_anomalies.length > 0) || String(r.status || "").toUpperCase() === "ANOMALY";
                        if (isAnom) {
                            const key = `rec_${r.insp_id}`;
                            if (!rawAnomaliesMap.has(key)) {
                                const anomObj = r.insp_anomalies?.[0] || {};
                                const d = r.inspection_data || {};
                                const p = anomObj.priority_code || d.priority || "N/A";
                                const isRect = anomObj.status === "CLOSED" || anomObj.is_rectified || d.rectify || d.is_rectified;
                                rawAnomaliesMap.set(key, {
                                    ref: anomObj.anomaly_ref_no || `ID: ${r.insp_id}`,
                                    ref_no: anomObj.anomaly_ref_no || `ID: ${r.insp_id}`,
                                    anom_no: anomObj.anomaly_ref_no || `ID: ${r.insp_id}`,
                                    qid: r.structure_components?.q_id || d.q_id || "N/A",
                                    elevation: r.elevation || d.elevation || "-",
                                    priority: p,
                                    status: isRect ? "RECTIFIED" : "OPEN",
                                    is_rectified: isRect,
                                    defectCode: anomObj.defect_type_code || d.defectCode || r.inspection_type?.code || "N/A",
                                    defect_code: anomObj.defect_type_code || d.defectCode || r.inspection_type?.code || "N/A",
                                    description: anomObj.defect_description || r.description || d.findings || d.comments || "-",
                                    defect_description: anomObj.defect_description || r.description || "-",
                                    inspection_description: d.findings || r.description || "-"
                                });
                            }
                        }
                    });
                }
            }

            let rawAnomalies = Array.from(rawAnomaliesMap.values());
            const getFilteredAnomalies = (filterFn: (item: any) => boolean) => {
                return rawAnomalies
                    .filter(filterFn)
                    .map((item: any, idx: number) => ({
                        ...item,
                        id: idx + 1,
                        no: idx + 1,
                        ID: idx + 1,
                        NO: idx + 1
                    }));
            };

            // Fetch Priority Colors based on u_lib_list & u_lib_combo (ANMLYCLR)
            // Default palette with distinct colors for each priority tier:
            const priorityColors: Record<string, string> = {
                "P1": "255,0,0",          // Priority 1: Red (#FF0000)
                "P2": "255,165,0",        // Priority 2: Orange (#FFA500)
                "P3": "255,255,0",        // Priority 3: Yellow (#FFFF00)
                "OBSERVATION": "59,130,246" // Observation / Informational: Blue (#3B82F6)
            };

            const parseColorValueToRgbAndHex = (rawVal: string, colorLibMap: Record<string, string>): { rgb: string; hex: string } => {
                if (!rawVal) return { rgb: "255,255,255", hex: "FFFFFF" };
                const clean = rawVal.trim();
                const upper = clean.toUpperCase().replace(/^#/, '');

                // 1. Check if it's in COLOR library map
                if (colorLibMap[clean.toLowerCase()]) {
                    return parseColorValueToRgbAndHex(colorLibMap[clean.toLowerCase()], {});
                }

                // 2. Named colors
                const namedColors: Record<string, { rgb: string; hex: string }> = {
                    "RED": { rgb: "255,0,0", hex: "FF0000" },
                    "ORANGE": { rgb: "255,165,0", hex: "FFA500" },
                    "AMBER": { rgb: "245,158,11", hex: "F59E0B" },
                    "YELLOW": { rgb: "255,255,0", hex: "FFFF00" },
                    "GREEN": { rgb: "34,197,94", hex: "22C55E" },
                    "BLUE": { rgb: "59,130,246", hex: "3B82F6" },
                    "CYAN": { rgb: "6,182,212", hex: "06B6D4" },
                    "PURPLE": { rgb: "139,92,246", hex: "8B5CF6" },
                    "WHITE": { rgb: "255,255,255", hex: "FFFFFF" },
                    "GRAY": { rgb: "226,232,240", hex: "E2E8F0" },
                    "GREY": { rgb: "226,232,240", hex: "E2E8F0" }
                };
                if (namedColors[upper]) {
                    return namedColors[upper];
                }

                // 3. Hex code (6 or 3 chars)
                if (/^[0-9A-F]{6}$/i.test(upper)) {
                    const r = parseInt(upper.substring(0, 2), 16);
                    const g = parseInt(upper.substring(2, 4), 16);
                    const b = parseInt(upper.substring(4, 6), 16);
                    return { rgb: `${r},${g},${b}`, hex: upper.toUpperCase() };
                }
                if (/^[0-9A-F]{3}$/i.test(upper)) {
                    const r = parseInt(upper[0] + upper[0], 16);
                    const g = parseInt(upper[1] + upper[1], 16);
                    const b = parseInt(upper[2] + upper[2], 16);
                    const hex = (upper[0] + upper[0] + upper[1] + upper[1] + upper[2] + upper[2]).toUpperCase();
                    return { rgb: `${r},${g},${b}`, hex };
                }

                // 4. Comma-separated RGB string
                const parts = clean.split(',').map(x => parseInt(x.trim(), 10));
                if (parts.length === 3 && parts.every(x => !isNaN(x) && x >= 0 && x <= 255)) {
                    const hex = parts.map(x => x.toString(16).padStart(2, '0').toUpperCase()).join('');
                    return { rgb: `${parts[0]},${parts[1]},${parts[2]}`, hex };
                }

                return { rgb: "255,255,255", hex: "FFFFFF" };
            };

            const getPriorityKey = (prioStr: string) => {
                const clean = String(prioStr || "").trim().toUpperCase();
                if (clean === "P1" || clean === "PRIORITY 1" || clean === "PRIORITY_1" || clean === "1" || clean === "HIGH" || clean === "CRITICAL") return "P1";
                if (clean === "P2" || clean === "PRIORITY 2" || clean === "PRIORITY_2" || clean === "2" || clean === "MEDIUM") return "P2";
                if (clean === "P3" || clean === "PRIORITY 3" || clean === "PRIORITY_3" || clean === "3" || clean === "LOW") return "P3";
                if (clean === "OBS" || clean === "OBSERVATION" || clean === "O" || clean === "FINDING" || clean === "INFORMATIONAL" || clean === "INFO") return "OBSERVATION";
                return "OBSERVATION";
            };

            try {
                // Fetch library lists (AMLY_TYP, COLOR) and combo mappings (ANMLYCLR)
                const [comboRes, prioLibRes, colorLibRes] = await Promise.all([
                    fetch(`/api/library/combo/ANMLYCLR?_t=${Date.now()}`, { cache: "no-store" }).catch(() => null),
                    fetch(`/api/library/AMLY_TYP?_t=${Date.now()}`, { cache: "no-store" }).catch(() => null),
                    fetch(`/api/library/COLOR?_t=${Date.now()}`, { cache: "no-store" }).catch(() => null)
                ]);

                const colorLibMap: Record<string, string> = {};
                if (colorLibRes && colorLibRes.ok) {
                    const cData = await colorLibRes.json();
                    const cItems = Array.isArray(cData?.data) ? cData.data : (Array.isArray(cData) ? cData : []);
                    cItems.forEach((item: any) => {
                        const val = item.code_1 || item.lib_desc || item.lib_name || item.lib_id;
                        if (item.lib_id) colorLibMap[String(item.lib_id).toLowerCase()] = String(val);
                        if (item.lib_desc) colorLibMap[String(item.lib_desc).toLowerCase()] = String(val);
                    });
                }

                const prioIdToKeyMap: Record<string, string> = {};
                if (prioLibRes && prioLibRes.ok) {
                    const pData = await prioLibRes.json();
                    const pItems = Array.isArray(pData?.data) ? pData.data : (Array.isArray(pData) ? pData : []);
                    pItems.forEach((p: any) => {
                        const desc = String(p.lib_desc || "").trim();
                        const key = getPriorityKey(desc || p.lib_id);
                        if (p.lib_id) prioIdToKeyMap[String(p.lib_id).trim().toUpperCase()] = key;
                        if (p.lib_desc) prioIdToKeyMap[String(p.lib_desc).trim().toUpperCase()] = key;
                    });
                }

                if (comboRes && comboRes.ok) {
                    const comboJson = await comboRes.json();
                    const comboItems = Array.isArray(comboJson?.data) ? comboJson.data : [];
                    comboItems.forEach((item: any) => {
                        if (item.lib_delete !== 1 && item.lib_delete !== true) {
                            const code1 = String(item.code_1 || "").trim().toUpperCase();
                            const code2 = String(item.code_2 || "").trim();
                            if (code1 && code2) {
                                const targetKey = prioIdToKeyMap[code1] || getPriorityKey(code1);
                                if (targetKey) {
                                    const parsed = parseColorValueToRgbAndHex(code2, colorLibMap);
                                    if (parsed.rgb) {
                                        priorityColors[targetKey] = parsed.rgb;
                                        priorityColors[`${targetKey}_HEX`] = parsed.hex;
                                    }
                                }
                            }
                        }
                    });
                }
            } catch (err) {
                console.warn("Library color lookup error:", err);
            }

            const p1Parsed = parseColorValueToRgbAndHex(priorityColors["P1_HEX"] || priorityColors["P1"] || "255,0,0", {});
            const p2Parsed = parseColorValueToRgbAndHex(priorityColors["P2_HEX"] || priorityColors["P2"] || "255,165,0", {});
            const p3Parsed = parseColorValueToRgbAndHex(priorityColors["P3_HEX"] || priorityColors["P3"] || "255,255,0", {});
            const obsParsed = parseColorValueToRgbAndHex(priorityColors["OBSERVATION_HEX"] || priorityColors["OBSERVATION"] || "59,130,246", {});

            const p1ColorRgb = p1Parsed.rgb;
            const p1ColorHex = p1Parsed.hex;
            const p2ColorRgb = p2Parsed.rgb;
            const p2ColorHex = p2Parsed.hex;
            const p3ColorRgb = p3Parsed.rgb;
            const p3ColorHex = p3Parsed.hex;
            const obsColorRgb = obsParsed.rgb;
            const obsColorHex = obsParsed.hex;

            rawAnomalies = rawAnomalies.map((item: any, idx: number) => {
                const key = getPriorityKey(item.priority || item.priority_code);
                let hex = "FFFFFF";
                let rgb = "255,255,255";
                
                if (key === "P1") { hex = p1ColorHex; rgb = p1ColorRgb; }
                else if (key === "P2") { hex = p2ColorHex; rgb = p2ColorRgb; }
                else if (key === "P3") { hex = p3ColorHex; rgb = p3ColorRgb; }
                else if (key === "OBSERVATION") { hex = obsColorHex; rgb = obsColorRgb; }

                const defectDesc = item.defect_description || item.defectDescription || item.defect_desc || item.description || item.findings || item.comments || "-";
                const inspDesc = item.inspection_description || item.inspectionDescription || item.inspection_data?.findings || item.findings || item.description || item.comments || "-";
                const combinedFindings = buildAnomalyFindingsText(item);
                const isRect = item.is_rectified === true || item.is_rectified === 1 || String(item.status || "").toLowerCase() === "rectified" || item.rectified === true || item.rectified === 1;
                const rectRemarks = item.rectified_remarks || item.rectification_remarks || item.rectified_action || item.remedial_action || item.action_taken || item.rectified_comments || (isRect ? (item.remarks || item.comments || "Rectified during campaign") : "-");
                const rectDate = item.rectification_date || item.rectified_date || item.rect_date || (isRect ? (item.date || "-") : "-");

                const refVal = item.ref || item.ref_no || item.anom_no || item.defect_ref_no || item.id || "-";
                const defCode = item.defect_code || item.defectCode || item.defect || item.defect_type || "-";
                const qidVal = item.qid || item.structure_components?.q_id || item.component_code || item.component_id || "N/A";
                const elvVal = item.elevation || item.elev || item.inspection_data?.elevation || "-";

                return {
                    ...item,
                    id: idx + 1,
                    no: idx + 1,
                    ID: idx + 1,
                    NO: idx + 1,
                    qid: qidVal,
                    QID: qidVal,
                    elevation: elvVal,
                    elev: elvVal,
                    ELEVATION: elvVal,
                    ELEV: elvVal,
                    defect_code: defCode,
                    defect: defCode,
                    DEFECT_CODE: defCode,
                    DEFECT: defCode,
                    ref: refVal,
                    ref_no: refVal,
                    anom_no: refVal,
                    REF: refVal,
                    REF_NO: refVal,
                    ANOM_NO: refVal,
                    findings: combinedFindings,
                    FINDINGS: combinedFindings,
                    findings_text: combinedFindings,
                    FINDINGS_TEXT: combinedFindings,
                    description: combinedFindings,
                    DESCRIPTION: combinedFindings,
                    defect_description: defectDesc,
                    DEFECT_DESCRIPTION: defectDesc,
                    inspection_description: inspDesc,
                    INSPECTION_DESCRIPTION: inspDesc,
                    is_rectified: isRect,
                    rectified: isRect ? "Yes" : "No",
                    rectified_status: isRect ? "Rectified" : "Not Rectified",
                    rectified_remarks: rectRemarks,
                    rectification_remarks: rectRemarks,
                    rectified_action: rectRemarks,
                    remedial_action: rectRemarks,
                    rectification_date: rectDate,
                    rectified_date: rectDate,
                    color_hex: hex,
                    color_rgb: rgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${hex}"/></w:tcPr>`
                };
            });

            const p1Anoms = rawAnomalies.filter((x: any) => getPriorityKey(x.priority || x.priority_code) === "P1");
            const p2Anoms = rawAnomalies.filter((x: any) => getPriorityKey(x.priority || x.priority_code) === "P2");
            const p3Anoms = rawAnomalies.filter((x: any) => getPriorityKey(x.priority || x.priority_code) === "P3");
            const obsAnoms = rawAnomalies.filter((x: any) => getPriorityKey(x.priority || x.priority_code) === "OBSERVATION");

            const getRectifiedCount = (items: any[]) => items.filter((x: any) => x.is_rectified === true || x.is_rectified === 1 || String(x.status || "").toLowerCase() === "rectified" || (x.rectified === true || x.rectified === 1)).length;

            const categoryStats = [
                {
                    name: "Observation",
                    NAME: "OBSERVATION",
                    category: "Observation",
                    CATEGORY: "OBSERVATION",
                    category_name: "Observation",
                    CATEGORY_NAME: "OBSERVATION",
                    Category: "Observation",
                    not_rectified: obsAnoms.length - getRectifiedCount(obsAnoms),
                    NOT_RECTIFIED: obsAnoms.length - getRectifiedCount(obsAnoms),
                    notRectified: obsAnoms.length - getRectifiedCount(obsAnoms),
                    open: obsAnoms.length - getRectifiedCount(obsAnoms),
                    OPEN: obsAnoms.length - getRectifiedCount(obsAnoms),
                    unrectified: obsAnoms.length - getRectifiedCount(obsAnoms),
                    UNRECTIFIED: obsAnoms.length - getRectifiedCount(obsAnoms),
                    rectified: getRectifiedCount(obsAnoms),
                    RECTIFIED: getRectifiedCount(obsAnoms),
                    closed: getRectifiedCount(obsAnoms),
                    CLOSED: getRectifiedCount(obsAnoms),
                    total: obsAnoms.length,
                    TOTAL: obsAnoms.length,
                    count: obsAnoms.length,
                    COUNT: obsAnoms.length,
                    color_hex: obsColorHex,
                    COLOR_HEX: obsColorHex,
                    color_rgb: obsColorRgb,
                    COLOR_RGB: obsColorRgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${obsColorHex}"/></w:tcPr>`,
                    COLOR_XML: `<w:tcPr><w:shd w:fill="${obsColorHex}"/></w:tcPr>`
                },
                {
                    name: "Priority 1",
                    NAME: "PRIORITY 1",
                    category: "Priority 1",
                    CATEGORY: "PRIORITY 1",
                    category_name: "Priority 1",
                    CATEGORY_NAME: "PRIORITY 1",
                    Category: "Priority 1",
                    not_rectified: p1Anoms.length - getRectifiedCount(p1Anoms),
                    NOT_RECTIFIED: p1Anoms.length - getRectifiedCount(p1Anoms),
                    notRectified: p1Anoms.length - getRectifiedCount(p1Anoms),
                    open: p1Anoms.length - getRectifiedCount(p1Anoms),
                    OPEN: p1Anoms.length - getRectifiedCount(p1Anoms),
                    unrectified: p1Anoms.length - getRectifiedCount(p1Anoms),
                    UNRECTIFIED: p1Anoms.length - getRectifiedCount(p1Anoms),
                    rectified: getRectifiedCount(p1Anoms),
                    RECTIFIED: getRectifiedCount(p1Anoms),
                    closed: getRectifiedCount(p1Anoms),
                    CLOSED: getRectifiedCount(p1Anoms),
                    total: p1Anoms.length,
                    TOTAL: p1Anoms.length,
                    count: p1Anoms.length,
                    COUNT: p1Anoms.length,
                    color_hex: p1ColorHex,
                    COLOR_HEX: p1ColorHex,
                    color_rgb: p1ColorRgb,
                    COLOR_RGB: p1ColorRgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${p1ColorHex}"/></w:tcPr>`,
                    COLOR_XML: `<w:tcPr><w:shd w:fill="${p1ColorHex}"/></w:tcPr>`
                },
                {
                    name: "Priority 2",
                    NAME: "PRIORITY 2",
                    category: "Priority 2",
                    CATEGORY: "PRIORITY 2",
                    category_name: "Priority 2",
                    CATEGORY_NAME: "PRIORITY 2",
                    Category: "Priority 2",
                    not_rectified: p2Anoms.length - getRectifiedCount(p2Anoms),
                    NOT_RECTIFIED: p2Anoms.length - getRectifiedCount(p2Anoms),
                    notRectified: p2Anoms.length - getRectifiedCount(p2Anoms),
                    open: p2Anoms.length - getRectifiedCount(p2Anoms),
                    OPEN: p2Anoms.length - getRectifiedCount(p2Anoms),
                    unrectified: p2Anoms.length - getRectifiedCount(p2Anoms),
                    UNRECTIFIED: p2Anoms.length - getRectifiedCount(p2Anoms),
                    rectified: getRectifiedCount(p2Anoms),
                    RECTIFIED: getRectifiedCount(p2Anoms),
                    closed: getRectifiedCount(p2Anoms),
                    CLOSED: getRectifiedCount(p2Anoms),
                    total: p2Anoms.length,
                    TOTAL: p2Anoms.length,
                    count: p2Anoms.length,
                    COUNT: p2Anoms.length,
                    color_hex: p2ColorHex,
                    COLOR_HEX: p2ColorHex,
                    color_rgb: p2ColorRgb,
                    COLOR_RGB: p2ColorRgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${p2ColorHex}"/></w:tcPr>`,
                    COLOR_XML: `<w:tcPr><w:shd w:fill="${p2ColorHex}"/></w:tcPr>`
                },
                {
                    name: "Priority 3",
                    NAME: "PRIORITY 3",
                    category: "Priority 3",
                    CATEGORY: "PRIORITY 3",
                    category_name: "Priority 3",
                    CATEGORY_NAME: "PRIORITY 3",
                    Category: "Priority 3",
                    not_rectified: p3Anoms.length - getRectifiedCount(p3Anoms),
                    NOT_RECTIFIED: p3Anoms.length - getRectifiedCount(p3Anoms),
                    notRectified: p3Anoms.length - getRectifiedCount(p3Anoms),
                    open: p3Anoms.length - getRectifiedCount(p3Anoms),
                    OPEN: p3Anoms.length - getRectifiedCount(p3Anoms),
                    unrectified: p3Anoms.length - getRectifiedCount(p3Anoms),
                    UNRECTIFIED: p3Anoms.length - getRectifiedCount(p3Anoms),
                    rectified: getRectifiedCount(p3Anoms),
                    RECTIFIED: getRectifiedCount(p3Anoms),
                    closed: getRectifiedCount(p3Anoms),
                    CLOSED: getRectifiedCount(p3Anoms),
                    total: p3Anoms.length,
                    TOTAL: p3Anoms.length,
                    count: p3Anoms.length,
                    COUNT: p3Anoms.length,
                    color_hex: p3ColorHex,
                    COLOR_HEX: p3ColorHex,
                    color_rgb: p3ColorRgb,
                    COLOR_RGB: p3ColorRgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${p3ColorHex}"/></w:tcPr>`,
                    COLOR_XML: `<w:tcPr><w:shd w:fill="${p3ColorHex}"/></w:tcPr>`
                }
            ];

            const totalNotRectified = categoryStats.reduce((sum, item) => sum + item.not_rectified, 0);
            const totalRectified = categoryStats.reduce((sum, item) => sum + item.rectified, 0);
            const totalAnomCount = categoryStats.reduce((sum, item) => sum + item.total, 0);

            // ── Findings Summary Table Data ─────────────────────
            let rawFindings = insightData?.data?.findings?.items || [];
            rawFindings = rawFindings.map((item: any, idx: number) => {
                const key = getPriorityKey(item.priority || item.priority_code);
                let hex = "FFFFFF";
                let rgb = "255,255,255";
                
                if (key === "P1") { hex = p1ColorHex; rgb = p1ColorRgb; }
                else if (key === "P2") { hex = p2ColorHex; rgb = p2ColorRgb; }
                else if (key === "P3") { hex = p3ColorHex; rgb = p3ColorRgb; }
                else if (key === "OBSERVATION") { hex = obsColorHex; rgb = obsColorRgb; }

                const defectDesc = item.defect_description || item.defectDescription || item.findings || item.description || item.comments || "-";
                const inspDesc = item.inspection_description || item.inspectionDescription || item.findings || item.description || item.comments || "-";
                const isRect = item.is_rectified === true || item.is_rectified === 1 || String(item.status || "").toLowerCase() === "rectified" || item.rectified === true || item.rectified === 1;
                const rectRemarks = item.rectified_remarks || item.rectification_remarks || item.rectified_action || item.remedial_action || item.action_taken || item.rectified_comments || (isRect ? (item.remarks || item.comments || "Rectified during campaign") : "-");
                const rectDate = item.rectification_date || item.rectified_date || item.rect_date || (isRect ? (item.date || "-") : "-");

                return {
                    ...item,
                    id: idx + 1,
                    no: idx + 1,
                    defect_description: defectDesc,
                    inspection_description: inspDesc,
                    findings: inspDesc,
                    description: defectDesc,
                    is_rectified: isRect,
                    rectified: isRect ? "Yes" : "No",
                    rectified_status: isRect ? "Rectified" : "Not Rectified",
                    rectified_remarks: rectRemarks,
                    rectification_remarks: rectRemarks,
                    rectified_action: rectRemarks,
                    remedial_action: rectRemarks,
                    rectification_date: rectDate,
                    rectified_date: rectDate,
                    color_hex: hex,
                    color_rgb: rgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${hex}"/></w:tcPr>`
                };
            });

            const obsFindings = rawFindings.filter((x: any) => getPriorityKey(x.priority || x.priority_code) === "OBSERVATION");
            const p1Findings = rawFindings.filter((x: any) => getPriorityKey(x.priority || x.priority_code) === "P1");
            const p2Findings = rawFindings.filter((x: any) => getPriorityKey(x.priority || x.priority_code) === "P2");
            const p3Findings = rawFindings.filter((x: any) => getPriorityKey(x.priority || x.priority_code) === "P3");

            const parseElevationForSort = (val: any): number | null => {
                if (val === undefined || val === null) return null;
                const str = String(val).trim();
                if (str === "" || str === "-" || str === "—" || str.toUpperCase() === "N/A") return null;
                const cleaned = str.replace(/\(-\)/g, "-").replace(/\(\+\)/g, "+").replace(/[^\d.+-]/g, "");
                const num = parseFloat(cleaned);
                return isNaN(num) ? null : num;
            };

            const getRecordElevationRaw = (r: any) => {
                return (
                    r.elevation ??
                    r.elev ??
                    r.inspection_data?.elevation ??
                    r.inspection_data?.elev ??
                    r.inspection_data?.verification_depth ??
                    r.inspection_data?.depth ??
                    r.structure_components?.metadata?.elevation ??
                    r.structure_components?.metadata?.elevation1 ??
                    "-"
                );
            };

            const isRecordIncomplete = (r: any): boolean => {
                if (!r) return false;
                const d = r.inspection_data || r.inspection_dat || {};
                const st = String(r.status || "").trim().toUpperCase();
                const dataStatus = String(d.status || "").trim().toUpperCase();
                const metaStatus = String(d._meta_status || d.meta_status || "").trim().toUpperCase();
                const findingType = String(r.finding_type || r.findingType || d.finding_type || d.findingType || "").trim().toUpperCase();

                // 1. Explicit COMPLETED/CLOSED/APPROVED check:
                // If marked completed and not explicitly flagged as incomplete, do not consider incomplete
                if (st === "COMPLETED" || dataStatus === "COMPLETED" || st === "CLOSED" || dataStatus === "CLOSED" || st === "APPROVED" || dataStatus === "APPROVED") {
                    if (st !== "INCOMPLETE" && dataStatus !== "INCOMPLETE" && metaStatus !== "INCOMPLETE" && findingType !== "INCOMPLETE") {
                        return false;
                    }
                }

                // 2. Explicit INCOMPLETE status / finding type
                if (st === "INCOMPLETE" || dataStatus === "INCOMPLETE" || metaStatus === "INCOMPLETE" || findingType === "INCOMPLETE") {
                    return true;
                }

                // 3. Boolean flag
                if (r.is_incomplete === true || r.is_incomplete === 1 || r.incomplete === true || r.incomplete === 1 || d.is_incomplete === true || d.is_incomplete === 1) {
                    return true;
                }

                // 4. Incomplete reason provided via the incomplete form
                const incompleteReason = String(
                    r.incomplete_reason || 
                    r.incompleteReason || 
                    d.incomplete_reason || 
                    d.incompleteReason || 
                    ""
                ).trim();
                if (incompleteReason && incompleteReason.length > 0 && incompleteReason !== "-" && incompleteReason !== "—") {
                    return true;
                }

                // 5. Explicit prefix in description
                const desc = String(r.description || "").trim().toUpperCase();
                if (desc.startsWith("INCOMPLETE:") || desc.startsWith("STATUS: INCOMPLETE")) {
                    return true;
                }

                return false;
            };

            const incompleteRecords = allRecords
                .filter(isRecordIncomplete)
                .sort((a: any, b: any) => {
                    const rawA = getRecordElevationRaw(a);
                    const rawB = getRecordElevationRaw(b);
                    const valA = parseElevationForSort(rawA);
                    const valB = parseElevationForSort(rawB);

                    if (valA !== null && valB !== null) {
                        if (valA !== valB) {
                            return valB - valA; // Descending: highest elevation (topside/surface) down to seabed
                        }
                    } else if (valA !== null) {
                        return -1; // Valid elevations first
                    } else if (valB !== null) {
                        return 1; // Missing elevations last
                    }

                    // Secondary sort: alphanumeric by QID
                    const qidA = String(a.structure_components?.q_id || a.inspection_data?.q_id || a.qid || "");
                    const qidB = String(b.structure_components?.q_id || b.inspection_data?.q_id || b.qid || "");
                    return qidA.localeCompare(qidB, undefined, { numeric: true, sensitivity: "base" });
                })
                .map((r: any, idx: number) => {
                    const rawReason = (
                        r.incomplete_reason || 
                        r.incompleteReason || 
                        r.inspection_data?.incomplete_reason || 
                        r.inspection_data?.incompleteReason || 
                        r.reason || 
                        ""
                    ).toString().trim();
                    const rawDesc = (
                        r.description ||
                        r.inspection_data?.description ||
                        r.findings ||
                        r.inspection_data?.findings ||
                        ""
                    ).toString().trim();
                    const reason = (rawReason && rawReason !== "-" && rawReason !== "—")
                        ? rawReason
                        : ((rawDesc && rawDesc !== "-" && rawDesc !== "—" && rawDesc !== "No significant findings" && rawDesc !== "N/A")
                            ? rawDesc
                            : "Weather / Operational Constraints");

                    const remarks = r.remarks || r.inspection_data?.remarks || r.comments || r.inspection_data?.comments || "-";
                    const qid = r.structure_components?.q_id || r.inspection_data?.q_id || r.qid || "N/A";
                    const rawElv = getRecordElevationRaw(r);
                    const formatElevation = (val: any) => {
                        if (val === undefined || val === null || String(val).trim() === "" || String(val).trim() === "-") return "-";
                        const str = String(val).trim();
                        if (str.includes("(-)") || str.includes("(+)")) return str;
                        const num = parseElevationForSort(str);
                        if (num === null) return str;
                        if (num < 0) return `(-)${Math.abs(num)}`;
                        return String(val);
                    };
                    const elv = formatElevation(rawElv);
                    const inspType = r.inspection_type?.name || r.inspection_type_code || r.inspection_type?.code || "N/A";
                    const compType = r.structure_components?.component_type || r.component_type || "N/A";
                    const taskName = r.task_name || `${inspType} - ${qid}`;
                    const actionPlan = r.action_plan || r.remedial_action || "To be deferred to next campaign";
                    const commentsText = reason || remarks || "Unable to inspect due to access/visibility constraint";

                    return {
                        ...r,
                        no: idx + 1,
                        NO: idx + 1,
                        id: idx + 1,
                        ID: idx + 1,
                        qid,
                        QID: qid,
                        elevation: elv,
                        ELEVATION: elv,
                        elev: elv,
                        ELEV: elv,
                        component_type: compType,
                        COMPONENT_TYPE: compType,
                        inspection_type: inspType,
                        INSPECTION_TYPE: inspType,
                        task_name: taskName,
                        TASK_NAME: taskName,
                        status: "INCOMPLETE",
                        STATUS: "INCOMPLETE",
                        reason,
                        REASON: reason,
                        incomplete_reason: reason,
                        INCOMPLETE_REASON: reason,
                        remarks,
                        REMARKS: remarks,
                        comments: commentsText,
                        COMMENTS: commentsText,
                        findings: commentsText,
                        FINDINGS: commentsText,
                        description: commentsText,
                        DESCRIPTION: commentsText,
                        action_plan: actionPlan,
                        ACTION_PLAN: actionPlan,
                        dive_no: r.dive_no || r.inspection_data?.dive_no || "-",
                        DIVE_NO: r.dive_no || r.inspection_data?.dive_no || "-"
                    };
                });

            const findingsCategoryStats = [
                {
                    name: "Observation",
                    NAME: "OBSERVATION",
                    category: "Observation",
                    CATEGORY: "OBSERVATION",
                    category_name: "Observation",
                    CATEGORY_NAME: "OBSERVATION",
                    Category: "Observation",
                    not_rectified: obsFindings.length - getRectifiedCount(obsFindings),
                    NOT_RECTIFIED: obsFindings.length - getRectifiedCount(obsFindings),
                    notRectified: obsFindings.length - getRectifiedCount(obsFindings),
                    open: obsFindings.length - getRectifiedCount(obsFindings),
                    OPEN: obsFindings.length - getRectifiedCount(obsFindings),
                    rectified: getRectifiedCount(obsFindings),
                    RECTIFIED: getRectifiedCount(obsFindings),
                    total: obsFindings.length,
                    TOTAL: obsFindings.length,
                    count: obsFindings.length,
                    COUNT: obsFindings.length,
                    color_hex: obsColorHex,
                    COLOR_HEX: obsColorHex,
                    color_rgb: obsColorRgb,
                    COLOR_RGB: obsColorRgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${obsColorHex}"/></w:tcPr>`,
                    COLOR_XML: `<w:tcPr><w:shd w:fill="${obsColorHex}"/></w:tcPr>`
                },
                {
                    name: "Priority 1",
                    NAME: "PRIORITY 1",
                    category: "Priority 1",
                    CATEGORY: "PRIORITY 1",
                    category_name: "Priority 1",
                    CATEGORY_NAME: "PRIORITY 1",
                    Category: "Priority 1",
                    not_rectified: p1Findings.length - getRectifiedCount(p1Findings),
                    NOT_RECTIFIED: p1Findings.length - getRectifiedCount(p1Findings),
                    notRectified: p1Findings.length - getRectifiedCount(p1Findings),
                    open: p1Findings.length - getRectifiedCount(p1Findings),
                    OPEN: p1Findings.length - getRectifiedCount(p1Findings),
                    rectified: getRectifiedCount(p1Findings),
                    RECTIFIED: getRectifiedCount(p1Findings),
                    total: p1Findings.length,
                    TOTAL: p1Findings.length,
                    count: p1Findings.length,
                    COUNT: p1Findings.length,
                    color_hex: p1ColorHex,
                    COLOR_HEX: p1ColorHex,
                    color_rgb: p1ColorRgb,
                    COLOR_RGB: p1ColorRgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${p1ColorHex}"/></w:tcPr>`,
                    COLOR_XML: `<w:tcPr><w:shd w:fill="${p1ColorHex}"/></w:tcPr>`
                },
                {
                    name: "Priority 2",
                    NAME: "PRIORITY 2",
                    category: "Priority 2",
                    CATEGORY: "PRIORITY 2",
                    category_name: "Priority 2",
                    CATEGORY_NAME: "PRIORITY 2",
                    Category: "Priority 2",
                    not_rectified: p2Findings.length - getRectifiedCount(p2Findings),
                    NOT_RECTIFIED: p2Findings.length - getRectifiedCount(p2Findings),
                    notRectified: p2Findings.length - getRectifiedCount(p2Findings),
                    open: p2Findings.length - getRectifiedCount(p2Findings),
                    OPEN: p2Findings.length - getRectifiedCount(p2Findings),
                    rectified: getRectifiedCount(p2Findings),
                    RECTIFIED: getRectifiedCount(p2Findings),
                    total: p2Findings.length,
                    TOTAL: p2Findings.length,
                    count: p2Findings.length,
                    COUNT: p2Findings.length,
                    color_hex: p2ColorHex,
                    COLOR_HEX: p2ColorHex,
                    color_rgb: p2ColorRgb,
                    COLOR_RGB: p2ColorRgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${p2ColorHex}"/></w:tcPr>`,
                    COLOR_XML: `<w:tcPr><w:shd w:fill="${p2ColorHex}"/></w:tcPr>`
                },
                {
                    name: "Priority 3",
                    NAME: "PRIORITY 3",
                    category: "Priority 3",
                    CATEGORY: "PRIORITY 3",
                    category_name: "Priority 3",
                    CATEGORY_NAME: "PRIORITY 3",
                    Category: "Priority 3",
                    not_rectified: p3Findings.length - getRectifiedCount(p3Findings),
                    NOT_RECTIFIED: p3Findings.length - getRectifiedCount(p3Findings),
                    notRectified: p3Findings.length - getRectifiedCount(p3Findings),
                    open: p3Findings.length - getRectifiedCount(p3Findings),
                    OPEN: p3Findings.length - getRectifiedCount(p3Findings),
                    rectified: getRectifiedCount(p3Findings),
                    RECTIFIED: getRectifiedCount(p3Findings),
                    total: p3Findings.length,
                    TOTAL: p3Findings.length,
                    count: p3Findings.length,
                    COUNT: p3Findings.length,
                    color_hex: p3ColorHex,
                    COLOR_HEX: p3ColorHex,
                    color_rgb: p3ColorRgb,
                    COLOR_RGB: p3ColorRgb,
                    color_xml: `<w:tcPr><w:shd w:fill="${p3ColorHex}"/></w:tcPr>`,
                    COLOR_XML: `<w:tcPr><w:shd w:fill="${p3ColorHex}"/></w:tcPr>`
                }
            ];

            const totalFindingsNotRectified = findingsCategoryStats.reduce((sum, item) => sum + item.not_rectified, 0);
            const totalFindingsRectified = findingsCategoryStats.reduce((sum, item) => sum + item.rectified, 0);
            const totalFindingsCount = findingsCategoryStats.reduce((sum, item) => sum + item.total, 0);

            const outstandingRawList = insightData?.data?.outstanding_tasks || [];

            // Helper functions for ROV/Diving and Above/Underwater filtering
            const isJpRov = Number(jp?.metadata?.rov) === 1 || 
                             String(jp?.metadata?.rov) === "1" || 
                             jp?.metadata?.rov === true || 
                             (Array.isArray(jp?.metadata?.methods) && jp.metadata.methods.includes("ROV")) ||
                             String(jp?.metadata?.plantype || "").toUpperCase().includes("ROV") ||
                             String(jp?.metadata?.tasktype || "").toUpperCase().includes("ROV");

            const isJpDiving = Boolean(jp?.metadata?.divetyp) || 
                                (Array.isArray(jp?.metadata?.methods) && jp.metadata.methods.includes("DIVE")) ||
                                String(jp?.metadata?.plantype || "").toUpperCase().includes("DIVE") ||
                                String(jp?.metadata?.tasktype || "").toUpperCase().includes("DIVE");

            const determineTaskType = (item: any): "ROV" | "Diving" => {
                const data = item?.inspection_data || {};
                const code = String(item?.inspection_type_code || item?.inspection_type?.code || item?.inspection_code || "").trim().toUpperCase();
                const name = String(item?.inspection_type?.name || item?.inspection_name || item?.name || item?.inspectionName || "").trim().toUpperCase();

                if (item?.rov_job_id || data?.rov_job_id || data?.rov_job_no) return "ROV";
                if (item?.dive_job_id || data?.dive_job_id || data?.dive_job_no) return "Diving";

                const diveNo = String(item?.dive_no || data?.dive_no || data?.DIVE_NO || "").trim().toUpperCase();
                if (diveNo.startsWith("R") || diveNo.includes("ROV")) return "ROV";
                if (diveNo.startsWith("D") || diveNo.includes("DIVE")) return "Diving";

                const inspMode = String(data?.insp_mode || data?.mode || data?.task_type || data?.taskType || "").toUpperCase();
                if (inspMode.includes("ROV")) return "ROV";
                if (inspMode.includes("DIVE") || inspMode.includes("DIVING")) return "Diving";

                if (code.startsWith("R") && code !== "RISER" && code !== "RB" && code !== "RE") return "ROV";
                if (code.startsWith("D") && code !== "DEBRIS" && code !== "DK" && code !== "DR") return "Diving";
                if (["NAVIG", "ROVCLB", "RSEAB", "RSCO", "RSZ", "RWDI"].includes(code)) return "ROV";
                if (["BSINS", "CVINS", "ACFMC", "MPINS", "SZONE", "SANI", "ANMAIN"].includes(code)) return "Diving";

                if (name.includes("ROV") || name.includes("(ROV)")) return "ROV";
                if (name.includes("DIVING") || name.includes("DIVER") || name.includes("(DIVING)")) return "Diving";

                if (isJpRov && !isJpDiving) return "ROV";
                if (isJpDiving && !isJpRov) return "Diving";

                return "ROV";
            };

            const isROV = (item: any) => determineTaskType(item) === "ROV";
            const isDiving = (item: any) => determineTaskType(item) === "Diving";

            // Build SOW summary strictly scoped to the active jobpack, structure, and sow_report_no
            const apiSowSummary = insightData?.data?.sow_summary || [];

            // Index incomplete counts per inspection type from incompleteRecords & outstanding tasks
            const incompleteCountByType = new Map<string, number>();
            incompleteRecords.forEach((r: any) => {
                const name = formatInspectionTypeName(r.inspection_type?.name || r.inspection_type_code || r.inspection_type?.code || "Inspection");
                incompleteCountByType.set(name, (incompleteCountByType.get(name) || 0) + 1);
            });
            outstandingRawList.forEach((t: any) => {
                const name = formatInspectionTypeName(t.inspectionType || t.inspection_type || "Inspection");
                incompleteCountByType.set(name, Math.max(incompleteCountByType.get(name) || 0, 1));
            });

            const sowSummaryRows = (apiSowSummary.length > 0
                ? apiSowSummary.map((item: any) => {
                    const name = formatInspectionTypeName(item.inspectionName || item.inspection_name || item.name || "Inspection");
                    const taskType = item.taskType || determineTaskType(item);
                    let total = Number(item.totalQid ?? item.total ?? 0);
                    let incomplete = Number(item.incompleteQid ?? item.incomplete ?? 0);

                    const foundIncomplete = incompleteCountByType.get(name) || 0;
                    if (incomplete === 0 && foundIncomplete > 0) {
                        incomplete = foundIncomplete;
                    }
                    if (incomplete > total) total = incomplete;
                    const completed = Number(item.completedQid ?? item.completed ?? Math.max(0, total - incomplete));
                    
                    const incPctVal = total > 0 ? (incomplete / total) * 100 : 0;
                    const compPctVal = total > 0 ? (completed / total) * 100 : 0;

                    return {
                        ...item,
                        inspectionName: name,
                        inspection_name: name,
                        INSPECTION_NAME: name,
                        name: name,
                        NAME: name,
                        taskType: taskType,
                        tasktype: taskType,
                        task_type: taskType,
                        TASK_TYPE: taskType,
                        TASKTYPE: taskType,
                        totalQid: total,
                        total_qid: total,
                        total: total,
                        TOTAL_QID: total,
                        TOTAL: total,
                        completedQid: completed,
                        completed_qid: completed,
                        completed: completed,
                        COMPLETED_QID: completed,
                        COMPLETED: completed,
                        incompleteQid: incomplete,
                        incomplete_qid: incomplete,
                        incomplete: incomplete,
                        INCOMPLETE_QID: incomplete,
                        INCOMPLETE: incomplete,
                        completedPct: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                        completed_pct: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                        completionPct: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                        completion_pct: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                        COMPLETED_PCT: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                        COMPLETION_PCT: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                        incompletePct: Number.isInteger(incPctVal) ? `${incPctVal}%` : `${incPctVal.toFixed(1)}%`,
                        incomplete_pct: Number.isInteger(incPctVal) ? `${incPctVal}%` : `${incPctVal.toFixed(1)}%`,
                        INCOMPLETE_PCT: Number.isInteger(incPctVal) ? `${incPctVal}%` : `${incPctVal.toFixed(1)}%`
                    };
                })
                : (() => {
                    const gMap = new Map<string, { name: string; taskType: string; total: number; incomplete: number; completed: number }>();
                    allRecords.forEach((r: any) => {
                        const code = String(r.inspection_type_code || r.inspection_type?.code || "").toUpperCase();
                        if (code === "PL_CO" || code === "PLCO") return;
                        const name = formatInspectionTypeName(r.inspection_type?.name || r.inspection_type_name || code || "Inspection");
                        const isInc = isRecordIncomplete(r);
                        const taskType = determineTaskType(r);
                        
                        if (!gMap.has(name)) {
                            gMap.set(name, { name, taskType, total: 0, incomplete: 0, completed: 0 });
                        }
                        const g = gMap.get(name)!;
                        g.total++;
                        if (isInc) g.incomplete++;
                        else g.completed++;
                    });

                    return Array.from(gMap.values()).map(g => {
                        const foundIncomplete = incompleteCountByType.get(g.name) || 0;
                        if (g.incomplete === 0 && foundIncomplete > 0) {
                            g.incomplete = foundIncomplete;
                        }
                        if (g.incomplete > g.total) g.total = g.incomplete;
                        g.completed = Math.max(0, g.total - g.incomplete);

                        const incPctVal = g.total > 0 ? (g.incomplete / g.total) * 100 : 0;
                        const compPctVal = g.total > 0 ? (g.completed / g.total) * 100 : 0;

                        return {
                            inspectionName: g.name,
                            inspection_name: g.name,
                            INSPECTION_NAME: g.name,
                            name: g.name,
                            NAME: g.name,
                            taskType: g.taskType,
                            tasktype: g.taskType,
                            task_type: g.taskType,
                            TASK_TYPE: g.taskType,
                            TASKTYPE: g.taskType,
                            totalQid: g.total,
                            total_qid: g.total,
                            total: g.total,
                            TOTAL_QID: g.total,
                            TOTAL: g.total,
                            completedQid: g.completed,
                            completed_qid: g.completed,
                            completed: g.completed,
                            COMPLETED_QID: g.completed,
                            COMPLETED: g.completed,
                            incompleteQid: g.incomplete,
                            incomplete_qid: g.incomplete,
                            incomplete: g.incomplete,
                            INCOMPLETE_QID: g.incomplete,
                            INCOMPLETE: g.incomplete,
                            completedPct: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                            completed_pct: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                            completionPct: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                            completion_pct: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                            COMPLETED_PCT: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                            COMPLETION_PCT: Number.isInteger(compPctVal) ? `${compPctVal}%` : `${compPctVal.toFixed(1)}%`,
                            incompletePct: Number.isInteger(incPctVal) ? `${incPctVal}%` : `${incPctVal.toFixed(1)}%`,
                            incomplete_pct: Number.isInteger(incPctVal) ? `${incPctVal}%` : `${incPctVal.toFixed(1)}%`,
                            INCOMPLETE_PCT: Number.isInteger(incPctVal) ? `${incPctVal}%` : `${incPctVal.toFixed(1)}%`
                        };
                    });
                })()
            ).filter((item: any) => Number(item.totalQid ?? item.total ?? 0) > 0)
            .map((item: any, idx: number) => ({
                ...item,
                no: idx + 1,
                NO: idx + 1,
                id: idx + 1,
                ID: idx + 1
            }));
            const isAboveWater = (item: any) => {
                const elvStr = String(item.elevation || item.inspection_data?.elevation || item.elev || "").trim();
                if (elvStr) {
                    if (elvStr.includes("(+)") || elvStr.startsWith("+")) return true;
                    if (elvStr.includes("(-)") || elvStr.startsWith("-")) return false;
                    const elv = parseFloat(elvStr.replace(/[^0-9.-]/g, ""));
                    if (!isNaN(elv) && elv > 0) return true;
                    if (!isNaN(elv) && elv < 0) return false;
                }
                const desc = String(item.description || item.component_type || item.componentType || item.inspection_type_name || item.qid || "").toUpperCase();
                if (desc.includes("TOPSIDE") || desc.includes("ABOVE") || desc.includes("ATMOSPHERIC")) return true;
                if (desc.includes("SUBSEA") || desc.includes("UNDERWATER") || desc.includes("DIVE") || desc.includes("ROV")) return false;
                return false;
            };
            const isUnderwater = (item: any) => !isAboveWater(item);

            const getSubRecords = (secId: string, filterFn?: (r: any) => boolean) => {
                return allRecords
                    .filter((r: any) => isItemMatchingSection(r, secId))
                    .filter(filterFn || (() => true))
                    .map((r: any, i: number) => ({
                        ...r,
                        no: i + 1,
                        id: i + 1,
                        qid: r.structure_components?.q_id || r.inspection_data?.q_id || r.qid || "N/A",
                        elevation: r.elevation || r.inspection_data?.elevation || "-",
                        description: r.description || r.inspection_data?.findings || r.inspection_data?.comments || "-"
                    }));
            };

            const getSubAnomalies = (secId: string, filterFn?: (a: any) => boolean) => {
                return rawAnomalies
                    .filter((a: any) => isItemMatchingSection(a, secId))
                    .filter(filterFn || (() => true))
                    .map((a: any, i: number) => {
                        const defectDesc = a.defect_description || a.defectDescription || a.defect_desc || a.description || a.comments || "-";
                        const inspDesc = a.inspection_description || a.inspectionDescription || a.findings || a.description || "-";
                        const combinedFindings = buildAnomalyFindingsText(a);
                        const refVal = a.ref || a.ref_no || a.anom_no || a.defect_ref_no || a.id || "-";
                        const defCode = a.defect_code || a.defectCode || a.defect || a.defect_type || "-";
                        const qidVal = a.qid || a.structure_components?.q_id || a.component_code || a.component_id || "N/A";
                        const elvVal = a.elevation || a.elev || a.inspection_data?.elevation || "-";

                        return {
                            ...a,
                            no: i + 1,
                            id: i + 1,
                            NO: i + 1,
                            ID: i + 1,
                            qid: qidVal,
                            QID: qidVal,
                            elevation: elvVal,
                            elev: elvVal,
                            ELEVATION: elvVal,
                            ELEV: elvVal,
                            defect_code: defCode,
                            defect: defCode,
                            DEFECT_CODE: defCode,
                            DEFECT: defCode,
                            ref: refVal,
                            ref_no: refVal,
                            anom_no: refVal,
                            REF: refVal,
                            REF_NO: refVal,
                            ANOM_NO: refVal,
                            findings: combinedFindings,
                            FINDINGS: combinedFindings,
                            findings_text: combinedFindings,
                            FINDINGS_TEXT: combinedFindings,
                            description: combinedFindings,
                            DESCRIPTION: combinedFindings,
                            defect_description: defectDesc,
                            DEFECT_DESCRIPTION: defectDesc,
                            inspection_description: inspDesc,
                            INSPECTION_DESCRIPTION: inspDesc
                        };
                    });
            };

            const getSubFindings = (secId: string, filterFn?: (f: any) => boolean) => {
                return rawFindings
                    .filter((f: any) => isItemMatchingSection(f, secId))
                    .filter(filterFn || (() => true))
                    .map((f: any, i: number) => ({
                        ...f,
                        no: i + 1,
                        id: i + 1,
                        defect_description: f.defect_description || f.defectDescription || f.findings || f.description || "-",
                        inspection_description: f.inspection_description || f.inspectionDescription || f.findings || f.description || "-",
                        findings: f.findings || f.description || "-",
                        description: f.findings || f.description || "-"
                    }));
            };

            // Sections (User-Written) with section-specific filtered lists and global tables
            const enrichedSections = sections.map((sec) => {
                const secAnomalies = getSubAnomalies(sec.id);
                const secAnomaliesROV = getSubAnomalies(sec.id, isROV);
                const secAnomaliesDive = getSubAnomalies(sec.id, isDiving);
                const secAnomaliesAbove = getSubAnomalies(sec.id, isAboveWater);
                const secAnomaliesUnder = getSubAnomalies(sec.id, isUnderwater);

                const secFindings = getSubFindings(sec.id);
                const secFindingsROV = getSubFindings(sec.id, isROV);
                const secFindingsDive = getSubFindings(sec.id, isDiving);
                const secFindingsAbove = getSubFindings(sec.id, isAboveWater);
                const secFindingsUnder = getSubFindings(sec.id, isUnderwater);

                const secRecords = getSubRecords(sec.id);
                const secRecordsROV = getSubRecords(sec.id, isROV);
                const secRecordsDive = getSubRecords(sec.id, isDiving);
                const secRecordsAbove = getSubRecords(sec.id, isAboveWater);
                const secRecordsUnder = getSubRecords(sec.id, isUnderwater);

                const secOutstanding = outstandingRawList
                    .filter((item: any) => isItemMatchingSection(item, sec.id))
                    .map((item: any, idx: number) => ({
                        ...item,
                        id: idx + 1,
                        no: idx + 1
                    }));

                const isSecIncomplete = sec.id === "incomplete" || 
                    String(sec.id || "").toLowerCase().includes("incomplete") || 
                    String(sec.title || "").toLowerCase().includes("incomplete");

                return {
                    ...sec,
                    // Section-specific filtered tables
                    SECTION_ANOMALIES: secAnomalies,
                    SECTION_ANOMALIES_ROV: secAnomaliesROV,
                    SECTION_ANOMALIES_DIVE: secAnomaliesDive,
                    SECTION_ANOMALIES_ABOVE_WATER: secAnomaliesAbove,
                    SECTION_ANOMALIES_UNDERWATER: secAnomaliesUnder,
                    SECTION_ANOMALIES_TOP: secAnomaliesAbove,
                    SECTION_ANOMALIES_SUB: secAnomaliesUnder,
                    HAS_SECTION_ANOMALIES: secAnomalies.length > 0,
                    HAS_SECTION_ANOMALIES_ROV: secAnomaliesROV.length > 0,
                    HAS_SECTION_ANOMALIES_DIVE: secAnomaliesDive.length > 0,
                    HAS_SECTION_ANOMALIES_ABOVE_WATER: secAnomaliesAbove.length > 0,
                    HAS_SECTION_ANOMALIES_UNDERWATER: secAnomaliesUnder.length > 0,

                    SECTION_FINDINGS: secFindings,
                    SECTION_FINDINGS_ROV: secFindingsROV,
                    SECTION_FINDINGS_DIVE: secFindingsDive,
                    SECTION_FINDINGS_ABOVE_WATER: secFindingsAbove,
                    SECTION_FINDINGS_UNDERWATER: secFindingsUnder,
                    SECTION_FINDINGS_TOP: secFindingsAbove,
                    SECTION_FINDINGS_SUB: secFindingsUnder,
                    HAS_SECTION_FINDINGS: secFindings.length > 0,
                    HAS_SECTION_FINDINGS_ROV: secFindingsROV.length > 0,
                    HAS_SECTION_FINDINGS_DIVE: secFindingsDive.length > 0,
                    HAS_SECTION_FINDINGS_ABOVE_WATER: secFindingsAbove.length > 0,
                    HAS_SECTION_FINDINGS_UNDERWATER: secFindingsUnder.length > 0,

                    SECTION_RECORDS: secRecords,
                    SECTION_RECORDS_ROV: secRecordsROV,
                    SECTION_RECORDS_DIVE: secRecordsDive,
                    SECTION_RECORDS_ABOVE_WATER: secRecordsAbove,
                    SECTION_RECORDS_UNDERWATER: secRecordsUnder,
                    SECTION_RECORDS_TOP: secRecordsAbove,
                    SECTION_RECORDS_SUB: secRecordsUnder,
                    HAS_SECTION_RECORDS: secRecords.length > 0,
                    HAS_SECTION_RECORDS_ROV: secRecordsROV.length > 0,
                    HAS_SECTION_RECORDS_DIVE: secRecordsDive.length > 0,
                    HAS_SECTION_RECORDS_ABOVE_WATER: secRecordsAbove.length > 0,
                    HAS_SECTION_RECORDS_UNDERWATER: secRecordsUnder.length > 0,

                    SECTION_OUTSTANDING_TASKS: secOutstanding,
                    HAS_SECTION_OUTSTANDING_TASKS: secOutstanding.length > 0,

                    // Global summary tables (also accessible inside section)
                    HAS_ANOMALIES: totalAnomCount > 0 || rawAnomalies.length > 0,
                    has_anomalies: totalAnomCount > 0 || rawAnomalies.length > 0,
                    HAS_FINDINGS: totalFindingsCount > 0,
                    has_findings: totalFindingsCount > 0,
                    HAS_OUTSTANDING_TASKS: (outstandingRawList.length > 0 || incompleteRecords.length > 0),
                    has_outstanding_tasks: (outstandingRawList.length > 0 || incompleteRecords.length > 0),
                    NO_OUTSTANDING_TASKS: (outstandingRawList.length === 0 && incompleteRecords.length === 0),
                    no_outstanding_tasks: (outstandingRawList.length === 0 && incompleteRecords.length === 0),
                    ANOMALY_SUMMARY_TABLE: categoryStats,
                    anomaly_summary_table: categoryStats,
                    ANOMALIES_SUMMARY_TABLE: categoryStats,
                    anomalies_summary_table: categoryStats,
                    ANOMALY_SUMMARY: categoryStats,
                    anomaly_summary: categoryStats,
                    ANOMALIES_SUMMARY: categoryStats,
                    anomalies_summary: categoryStats,
                    SUMMARY_OF_ANOMALY: categoryStats,
                    summary_of_anomaly: categoryStats,
                    SUMMARY_OF_ANOMALIES: categoryStats,
                    summary_of_anomalies: categoryStats,
                    ANOMALY_STATS_TABLE: categoryStats,
                    ANOMALY_STATS: categoryStats,
                    CATEGORY_STATS: categoryStats,

                    ANOMALY_SUMMARY_TOTAL_NOT_RECTIFIED: totalNotRectified,
                    anomaly_summary_total_not_rectified: totalNotRectified,
                    ANOMALIES_SUMMARY_TOTAL_NOT_RECTIFIED: totalNotRectified,
                    anomalies_summary_total_not_rectified: totalNotRectified,
                    TOTAL_NOT_RECTIFIED: totalNotRectified,
                    total_not_rectified: totalNotRectified,
                    ANOMALY_TOTAL_NOT_RECTIFIED: totalNotRectified,
                    anomaly_total_not_rectified: totalNotRectified,
                    ANOMALIES_TOTAL_NOT_RECTIFIED: totalNotRectified,
                    anomalies_total_not_rectified: totalNotRectified,
                    NOT_RECTIFIED_TOTAL: totalNotRectified,
                    not_rectified_total: totalNotRectified,

                    ANOMALY_SUMMARY_TOTAL_RECTIFIED: totalRectified,
                    anomaly_summary_total_rectified: totalRectified,
                    ANOMALIES_SUMMARY_TOTAL_RECTIFIED: totalRectified,
                    anomalies_summary_total_rectified: totalRectified,
                    TOTAL_RECTIFIED: totalRectified,
                    total_rectified: totalRectified,
                    ANOMALY_TOTAL_RECTIFIED: totalRectified,
                    anomaly_total_rectified: totalRectified,
                    ANOMALIES_TOTAL_RECTIFIED: totalRectified,
                    anomalies_total_rectified: totalRectified,
                    RECTIFIED_TOTAL: totalRectified,
                    rectified_total: totalRectified,

                    ANOMALY_SUMMARY_TOTAL: totalAnomCount,
                    anomaly_summary_total: totalAnomCount,
                    ANOMALIES_SUMMARY_TOTAL: totalAnomCount,
                    anomalies_summary_total: totalAnomCount,
                    TOTAL_ANOMALIES: totalAnomCount,
                    total_anomalies: totalAnomCount,
                    TOTAL_ANOMALY: totalAnomCount,
                    total_anomaly: totalAnomCount,
                    ANOMALY_TOTAL: totalAnomCount,
                    anomaly_total: totalAnomCount,
                    ANOMALIES_TOTAL: totalAnomCount,
                    anomalies_total: totalAnomCount,
                    ALL_ANOMALIES_TOTAL: totalAnomCount,

                    FINDINGS_SUMMARY_TABLE: findingsCategoryStats,
                    findings_summary_table: findingsCategoryStats,
                    FINDING_SUMMARY_TABLE: findingsCategoryStats,
                    finding_summary_table: findingsCategoryStats,
                    FINDINGS_SUMMARY: findingsCategoryStats,
                    findings_summary: findingsCategoryStats,
                    FINDING_SUMMARY: findingsCategoryStats,
                    finding_summary: findingsCategoryStats,
                    FINDINGS_SUMMARY_TOTAL_NOT_RECTIFIED: totalFindingsNotRectified,
                    FINDING_SUMMARY_TOTAL_NOT_RECTIFIED: totalFindingsNotRectified,
                    FINDINGS_SUMMARY_TOTAL_RECTIFIED: totalFindingsRectified,
                    FINDING_SUMMARY_TOTAL_RECTIFIED: totalFindingsRectified,
                    FINDINGS_SUMMARY_TOTAL: totalFindingsCount,
                    FINDING_SUMMARY_TOTAL: totalFindingsCount,
                    SOW_SUMMARY: sowSummaryRows,
                    sow_summary: sowSummaryRows,
                    SOW_STATUS: sowSummaryRows,
                    sow_status: sowSummaryRows,
                    HAS_SOW_SUMMARY: sowSummaryRows.length > 0,
                    has_sow_summary: sowSummaryRows.length > 0,
                    ANOMALIES: rawAnomalies,
                    anomalies: rawAnomalies,
                    ANOMALIES_P1: getFilteredAnomalies((x: any) => String(x.priority || "").trim().toUpperCase() === "P1"),
                    ANOMALIES_P2: getFilteredAnomalies((x: any) => String(x.priority || "").trim().toUpperCase() === "P2"),
                    ANOMALIES_P3: getFilteredAnomalies((x: any) => String(x.priority || "").trim().toUpperCase() === "P3"),
                    RECTIFIED_ANOMALIES: rawAnomalies.filter((a: any) => a.is_rectified),
                    NOT_RECTIFIED_ANOMALIES: rawAnomalies.filter((a: any) => !a.is_rectified),
                    HAS_RECTIFIED_ANOMALIES: rawAnomalies.some((a: any) => a.is_rectified),
                    HAS_NOT_RECTIFIED_ANOMALIES: rawAnomalies.some((a: any) => !a.is_rectified),
                    FINDINGS: rawFindings,
                    findings: rawFindings,
                    OUTSTANDING_TASKS: outstandingRawList.map((t: any, idx: number) => ({
                        ...t,
                        no: idx + 1
                    })),
                    CP_RECORDS: insightData?.data?.cp_items || [],
                    FMD_RECORDS: insightData?.data?.fmd_items || [],
                    MGI_RECORDS: insightData?.data?.mgi_items || [],
                    STATS: insightData?.data?.records || {},
                    ...mappedData,
                    INCOMPLETE_RECORDS: incompleteRecords,
                    incomplete_records: incompleteRecords,
                    INCOMPLETE: incompleteRecords,
                    incomplete: incompleteRecords,
                    INCOMPLETE_ROV: incompleteRecords.filter(isROV),
                    incomplete_rov: incompleteRecords.filter(isROV),
                    INCOMPLETE_DIVE: incompleteRecords.filter(isDiving),
                    incomplete_dive: incompleteRecords.filter(isDiving),
                    HAS_INCOMPLETE_RECORDS: incompleteRecords.length > 0,
                    has_incomplete_records: incompleteRecords.length > 0,
                    NO_INCOMPLETE_RECORDS: incompleteRecords.length === 0,
                    no_incomplete_records: incompleteRecords.length === 0,
                    HAS_INCOMPLETE_ROV: incompleteRecords.some(isROV),
                    has_incomplete_rov: incompleteRecords.some(isROV),
                    HAS_INCOMPLETE_DIVE: incompleteRecords.some(isDiving),
                    has_incomplete_dive: incompleteRecords.some(isDiving),
                    IS_INCOMPLETE: isSecIncomplete,
                    is_incomplete: isSecIncomplete,
                    IS_SECTION_INCOMPLETE: isSecIncomplete,
                    is_section_incomplete: isSecIncomplete,
                    IS_INCOMPLETE_SCOPE: isSecIncomplete,
                    is_incomplete_scope: isSecIncomplete,
                    IS_INCOMPLETE_SECTION: isSecIncomplete,
                    is_incomplete_section: isSecIncomplete,
                    HAS_INCOMPLETE: incompleteRecords.length > 0,
                    has_incomplete: incompleteRecords.length > 0,
                    NO_INCOMPLETE: incompleteRecords.length === 0,
                    no_incomplete: incompleteRecords.length === 0,
                };
            });

            // Helper to interpolate dynamic variables in user text
            const interpolateTags = (text: string, dataObj: Record<string, any>) => {
                if (!text || typeof text !== "string") return "";
                return text.replace(/\{\{?([A-Za-z0-9_]+)\}?\}/g, (match, tag) => {
                    const upper = tag.toUpperCase();
                    if (dataObj[upper] !== undefined && dataObj[upper] !== null && dataObj[upper] !== "") {
                        return String(dataObj[upper]);
                    }
                    if (dataObj[tag] !== undefined && dataObj[tag] !== null && dataObj[tag] !== "") {
                        return String(dataObj[tag]);
                    }
                    return match;
                });
            };

            const htmlToCleanDocxText = (html: string) => {
                if (!html) return "";
                if (!/<[a-z][\s\S]*>/i.test(html)) return html;
                let t = html;
                t = t.replace(/<br\s*[\/]?>/gi, "\n");
                t = t.replace(/<\/(p|div|h[1-6]|tr|li)>/gi, "\n");
                t = t.replace(/<li\b[^>]*>/gi, "• ");
                t = t.replace(/<[^>]+>/g, "");
                t = t.replace(/&nbsp;/g, " ")
                     .replace(/&amp;/g, "&")
                     .replace(/&lt;/g, "<")
                     .replace(/&gt;/g, ">")
                     .replace(/&quot;/g, '"')
                     .replace(/&#39;/g, "'");
                return t.replace(/\n{3,}/g, "\n\n").trim();
            };

            const docxEmbeddedImages: DocxImageAsset[] = [];
            const finalEnrichedSections = enrichedSections.map((sec) => {
                const raw = sec.content || "";
                const interpolated = interpolateAllVariables(raw, editorStatsContext, sec.id, sec.title);
                const docxText = htmlToCleanDocxText(interpolated);
                const docxXml = htmlToWordXml(interpolated, docxEmbeddedImages);
                return {
                    ...sec,
                    content: docxXml,
                    CONTENT: docxXml,
                    xml_content: docxXml,
                    XML_CONTENT: docxXml,
                    raw_content: docxXml,
                    RAW_CONTENT: docxXml,
                    html_content: docxXml,
                    HTML_CONTENT: docxXml,
                    section_content: docxXml,
                    SECTION_CONTENT: docxXml,
                    text_content: docxText,
                    TEXT_CONTENT: docxText,
                    plain_content: docxText,
                    PLAIN_CONTENT: docxText,
                };
            });

            reportData = {
                STRUCTURE_VISUALS: structureVisuals,
                HAS_VISUALS: structureVisuals.length > 0,
                HAS_ANOMALIES: totalAnomCount > 0 || rawAnomalies.length > 0,
                has_anomalies: totalAnomCount > 0 || rawAnomalies.length > 0,
                HAS_FINDINGS: totalFindingsCount > 0,
                has_findings: totalFindingsCount > 0,

                // Global ROV vs Diver Anomalies & Findings
                ANOMALIES_ROV: rawAnomalies.filter(isROV).map((a: any, i: any) => ({ ...a, no: i + 1, id: i + 1 })),
                ANOMALIES_DIVE: rawAnomalies.filter(isDiving).map((a: any, i: any) => ({ ...a, no: i + 1, id: i + 1 })),
                HAS_ANOMALIES_ROV: rawAnomalies.some(isROV),
                HAS_ANOMALIES_DIVE: rawAnomalies.some(isDiving),

                RECTIFIED_ANOMALIES: rawAnomalies.filter((a: any) => a.is_rectified).map((a: any, i: any) => ({ ...a, no: i + 1, id: i + 1 })),
                NOT_RECTIFIED_ANOMALIES: rawAnomalies.filter((a: any) => !a.is_rectified).map((a: any, i: any) => ({ ...a, no: i + 1, id: i + 1 })),
                HAS_RECTIFIED_ANOMALIES: rawAnomalies.some((a: any) => a.is_rectified),
                HAS_NOT_RECTIFIED_ANOMALIES: rawAnomalies.some((a: any) => !a.is_rectified),

                FINDINGS_ROV: rawFindings.filter(isROV).map((f: any, i: any) => ({ ...f, no: i + 1, id: i + 1 })),
                FINDINGS_DIVE: rawFindings.filter(isDiving).map((f: any, i: any) => ({ ...f, no: i + 1, id: i + 1 })),
                HAS_FINDINGS_ROV: rawFindings.some(isROV),
                HAS_FINDINGS_DIVE: rawFindings.some(isDiving),

                // ── Anomaly Summary Table Data ───────────────────────
                ANOMALY_SUMMARY_TABLE: categoryStats,
                anomaly_summary_table: categoryStats,
                ANOMALIES_SUMMARY_TABLE: categoryStats,
                anomalies_summary_table: categoryStats,
                ANOMALY_SUMMARY: categoryStats,
                anomaly_summary: categoryStats,
                ANOMALIES_SUMMARY: categoryStats,
                anomalies_summary: categoryStats,
                SUMMARY_OF_ANOMALY: categoryStats,
                summary_of_anomaly: categoryStats,
                SUMMARY_OF_ANOMALIES: categoryStats,
                summary_of_anomalies: categoryStats,
                ANOMALY_STATS_TABLE: categoryStats,
                ANOMALY_STATS: categoryStats,
                CATEGORY_STATS: categoryStats,

                ANOMALY_SUMMARY_TOTAL_NOT_RECTIFIED: totalNotRectified,
                anomaly_summary_total_not_rectified: totalNotRectified,
                ANOMALIES_SUMMARY_TOTAL_NOT_RECTIFIED: totalNotRectified,
                anomalies_summary_total_not_rectified: totalNotRectified,
                TOTAL_NOT_RECTIFIED: totalNotRectified,
                total_not_rectified: totalNotRectified,
                ANOMALY_TOTAL_NOT_RECTIFIED: totalNotRectified,
                anomaly_total_not_rectified: totalNotRectified,
                ANOMALIES_TOTAL_NOT_RECTIFIED: totalNotRectified,
                anomalies_total_not_rectified: totalNotRectified,
                NOT_RECTIFIED_TOTAL: totalNotRectified,
                not_rectified_total: totalNotRectified,

                ANOMALY_SUMMARY_TOTAL_RECTIFIED: totalRectified,
                anomaly_summary_total_rectified: totalRectified,
                ANOMALIES_SUMMARY_TOTAL_RECTIFIED: totalRectified,
                anomalies_summary_total_rectified: totalRectified,
                TOTAL_RECTIFIED: totalRectified,
                total_rectified: totalRectified,
                ANOMALY_TOTAL_RECTIFIED: totalRectified,
                anomaly_total_rectified: totalRectified,
                ANOMALIES_TOTAL_RECTIFIED: totalRectified,
                anomalies_total_rectified: totalRectified,
                RECTIFIED_TOTAL: totalRectified,
                rectified_total: totalRectified,

                ANOMALY_SUMMARY_TOTAL: totalAnomCount,
                anomaly_summary_total: totalAnomCount,
                ANOMALIES_SUMMARY_TOTAL: totalAnomCount,
                anomalies_summary_total: totalAnomCount,
                TOTAL_ANOMALIES: totalAnomCount,
                total_anomalies: totalAnomCount,
                TOTAL_ANOMALY: totalAnomCount,
                total_anomaly: totalAnomCount,
                ANOMALY_TOTAL: totalAnomCount,
                anomaly_total: totalAnomCount,
                ANOMALIES_TOTAL: totalAnomCount,
                anomalies_total: totalAnomCount,
                ALL_ANOMALIES_TOTAL: totalAnomCount,

                // ── Findings Summary Table Data ──────────────────────
                FINDINGS_SUMMARY_TABLE: findingsCategoryStats,
                findings_summary_table: findingsCategoryStats,
                FINDING_SUMMARY_TABLE: findingsCategoryStats,
                finding_summary_table: findingsCategoryStats,
                FINDINGS_SUMMARY: findingsCategoryStats,
                findings_summary: findingsCategoryStats,
                FINDING_SUMMARY: findingsCategoryStats,
                finding_summary: findingsCategoryStats,
                FINDINGS_SUMMARY_TOTAL_NOT_RECTIFIED: totalFindingsNotRectified,
                FINDING_SUMMARY_TOTAL_NOT_RECTIFIED: totalFindingsNotRectified,
                FINDINGS_SUMMARY_TOTAL_RECTIFIED: totalFindingsRectified,
                FINDING_SUMMARY_TOTAL_RECTIFIED: totalFindingsRectified,
                FINDINGS_SUMMARY_TOTAL: totalFindingsCount,
                FINDING_SUMMARY_TOTAL: totalFindingsCount,

                OBS_NOT_RECTIFIED: obsAnoms.length - getRectifiedCount(obsAnoms),
                OBS_RECTIFIED: getRectifiedCount(obsAnoms),
                OBS_TOTAL: obsAnoms.length,
                OBS_COLOR_HEX: obsColorHex,
                OBS_COLOR_RGB: obsColorRgb,
                OBS_COLOR_XML: `<w:tcPr><w:shd w:fill="${obsColorHex}"/></w:tcPr>`,

                P1_NOT_RECTIFIED: p1Anoms.length - getRectifiedCount(p1Anoms),
                P1_RECTIFIED: getRectifiedCount(p1Anoms),
                P1_TOTAL: p1Anoms.length,
                P1_COLOR_HEX: p1ColorHex,
                P1_COLOR_RGB: p1ColorRgb,
                P1_COLOR_XML: `<w:tcPr><w:shd w:fill="${p1ColorHex}"/></w:tcPr>`,

                P2_NOT_RECTIFIED: p2Anoms.length - getRectifiedCount(p2Anoms),
                P2_RECTIFIED: getRectifiedCount(p2Anoms),
                P2_TOTAL: p2Anoms.length,
                P2_COLOR_HEX: p2ColorHex,
                P2_COLOR_RGB: p2ColorRgb,
                P2_COLOR_XML: `<w:tcPr><w:shd w:fill="${p2ColorHex}"/></w:tcPr>`,

                P3_NOT_RECTIFIED: p3Anoms.length - getRectifiedCount(p3Anoms),
                P3_RECTIFIED: getRectifiedCount(p3Anoms),
                P3_TOTAL: p3Anoms.length,
                P3_COLOR_HEX: p3ColorHex,
                P3_COLOR_RGB: p3ColorRgb,
                P3_COLOR_XML: `<w:tcPr><w:shd w:fill="${p3ColorHex}"/></w:tcPr>`,

                // ── Custom User Variables ────────────────────────────
                ...Object.fromEntries(
                    Object.entries(customVariables).map(([k, v]) => [k.toUpperCase(), v])
                ),

                // ── Core Project Identifiers ─────────────────────────
                PLATFORM_TITLE: str?.str_name || "N/A",
                PLATFORM_NAME: str?.str_name || "N/A",
                FIELD_NAME: str?.field_name || "N/A",
                JOB_PACK_NAME: jp?.name || "N/A",
                REPORT_NO: selections.sowReportNo,
                SOW_REPORT_NO: selections.sowReportNo,
                REPORT_TYPE: reportType.toUpperCase(),
                DATE: new Date().toLocaleDateString("en-GB"),
                SHORT_DATE: (() => {
                    const dateStr = jp?.metadata?.istart || jp?.start_date;
                    if (!dateStr) return "N/A";
                    const d = new Date(dateStr);
                    if (isNaN(d.getTime())) return "N/A";
                    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                    return `${months[d.getMonth()]} ${d.getFullYear()}`;
                })(),
                TODAY_SHORT: (() => {
                    const d = new Date();
                    const day = String(d.getDate()).padStart(2, '0');
                    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                    return `${day}-${months[d.getMonth()]}-${d.getFullYear()}`;
                })(),

                // ── Company / Client Info ────────────────────────────
                CLIENT_NAME: companySettings?.data?.company_name || jp?.metadata?.contrac || "N/A",
                CLIENT_SHORT: (() => {
                    const customShort = companySettings?.data?.client_short || companySettings?.data?.storage_config?.client_short;
                    if (customShort && String(customShort).trim()) {
                        return String(customShort).trim();
                    }
                    const clientName = companySettings?.data?.company_name;
                    if (!clientName) return "N/A";
                    const matched = contractors.find((c: any) => 
                        String(c.lib_desc || "").toLowerCase().replace(/[^a-z0-9]/g, "") === 
                        String(clientName).toLowerCase().replace(/[^a-z0-9]/g, "")
                    );
                    if (matched) return matched.lib_id || "N/A";
                    const partialMatch = contractors.find((c: any) => 
                        String(c.lib_desc || "").toLowerCase().includes(String(clientName).toLowerCase()) ||
                        String(clientName).toLowerCase().includes(String(c.lib_desc || "").toLowerCase())
                    );
                    if (partialMatch) return partialMatch.lib_id || "N/A";
                    return "N/A";
                })(),
                DEPARTMENT: companySettings?.data?.department_name || "N/A",
                PROJECT_NAME: companySettings?.data?.project_name || "N/A",

                // ── Job Pack Metadata ────────────────────────────────
                VESSEL_NAME: jp?.metadata?.vessel || "NONE",
                VESSELS_INVOLVED: (() => {
                    if (jp?.metadata?.vessel_history && Array.isArray(jp.metadata.vessel_history)) {
                        const names = jp.metadata.vessel_history.map((v: any) => v.name).filter(Boolean);
                        const uniqueNames = Array.from(new Set(names));
                        if (uniqueNames.length > 0) return uniqueNames.join(", ");
                    }
                    return jp?.metadata?.vessel || "NONE";
                })(),
                INSPECTION_YEAR: (() => {
                    const dateStr = jp?.metadata?.istart || jp?.start_date;
                    if (!dateStr) return "N/A";
                    const d = new Date(dateStr);
                    if (isNaN(d.getTime())) return "N/A";
                    return d.getFullYear().toString();
                })(),
                PROJECT_NO: jp?.metadata?.inspno || jp?.project_no || "N/A",
                CONTRACTOR: jp?.metadata?.contrac || "N/A",
                START_DATE: jp?.metadata?.istart ? new Date(jp.metadata.istart).toLocaleDateString("en-GB") : (jp?.start_date || "N/A"),
                END_DATE: jp?.metadata?.iend ? new Date(jp.metadata.iend).toLocaleDateString("en-GB") : (jp?.end_date || "N/A"),
                TASK_TYPE: jp?.metadata?.tasktype || "N/A",
                PLAN_TYPE: jp?.metadata?.plantype || "N/A",
                INSPECTION_MODE: (() => {
                    const modes: any[] = [];
                    if (jp?.metadata?.rov === 1 || jp?.metadata?.methods?.includes("ROV")) {
                        modes.push("ROV");
                    }
                    if (jp?.metadata?.divetyp) {
                        modes.push(jp.metadata.divetyp.toUpperCase());
                    } else if (jp?.metadata?.methods?.includes("DIVE")) {
                        modes.push("DIVING");
                    }
                    return modes.join(" / ") || "N/A";
                })(),
                PROJECT_SCOPE: (() => {
                    const scopes: any[] = [];
                    if (Number(jp?.metadata?.topside) === 1) scopes.push("Topside");
                    if (Number(jp?.metadata?.subsea) === 1) scopes.push("Subsea");
                    return scopes.join(" / ") || "N/A";
                })(),
                COMPANY_REP: jp?.metadata?.comprep || "N/A",
                CONTRACT_REF: jp?.metadata?.contract_ref || "N/A",
                CONTRACTOR_REF: jp?.metadata?.contractor_ref || "N/A",
                STATUS: jp?.status || "N/A",
                CONTRACTOR_NAME: activeContractor?.lib_desc || jp?.metadata?.contrac || "N/A",
                CONTRACTOR_NAME_UPPER: (activeContractor?.lib_desc || jp?.metadata?.contrac || "N/A").toUpperCase(),
                CONTRACTOR_SHORT: jp?.metadata?.contrac || "N/A",
                CONTRACTOR_SHORT_UPPER: (jp?.metadata?.contrac || "N/A").toUpperCase(),
                CONTRACTOR_ADDRESS: activeContractor?.lib_com || "N/A",
                CONTRACTOR_LOGO: activeContractor?.logo_url ? { data: activeContractor.logo_url, extension: '.jpg' } : "",
                contractor_logo: activeContractor?.logo_url ? { data: activeContractor.logo_url, extension: '.jpg' } : "",
                CONTRACTOR_LOGO_URL: activeContractor?.logo_url || "",
                contractor_logo_url: activeContractor?.logo_url || "",
                CLIENT_LOGO: companySettings?.data?.logo_url ? { data: companySettings.data.logo_url, extension: '.jpg' } : "",
                client_logo: companySettings?.data?.logo_url ? { data: companySettings.data.logo_url, extension: '.jpg' } : "",
                CLIENT_LOGO_URL: companySettings?.data?.logo_url || "",
                client_logo_url: companySettings?.data?.logo_url || "",
                COMPANY_LOGO: companySettings?.data?.logo_url ? { data: companySettings.data.logo_url, extension: '.jpg' } : "",
                company_logo: companySettings?.data?.logo_url ? { data: companySettings.data.logo_url, extension: '.jpg' } : "",
                COMPANY_LOGO_URL: companySettings?.data?.logo_url || "",
                company_logo_url: companySettings?.data?.logo_url || "",
                LOGO: companySettings?.data?.logo_url ? { data: companySettings.data.logo_url, extension: '.jpg' } : "",
                logo: companySettings?.data?.logo_url ? { data: companySettings.data.logo_url, extension: '.jpg' } : "",

                // ── Signatories ──────────────────────────────────────
                PREPARED_BY: insightData?.data?.prepared_by?.name || "System",
                REVIEW_BY: insightData?.data?.reviewed_by?.name || "-",
                APPROVE_BY: insightData?.data?.approved_by?.name || "-",

                // ── Summary Stats ────────────────────────────────────
                SOW_COMPLETION: insightData?.data?.sow?.completionPct || 0,
                TOTAL_RECORDS: insightData?.data?.records?.total || 0,

                // ── Anomaly / Finding Stats ──────────────────────────
                OPEN_ANOMALIES: totalNotRectified,
                RECTIFIED_ANOMALIES_COUNT: totalRectified,
                P1_ANOMALIES: p1Anoms.length,
                P2_ANOMALIES: p2Anoms.length,
                P3_ANOMALIES: p3Anoms.length,
                OBS_ANOMALIES: obsAnoms.length,

                // ── Inspection Metrics ───────────────────────────────
                CP_MIN: insightData?.data?.cp?.minVal || "N/A",
                CP_MAX: insightData?.data?.cp?.maxVal || "N/A",
                MGI_MIN: insightData?.data?.mgi?.min || 0,
                MGI_MIN_COMP: insightData?.data?.mgi?.minComp || "N/A",
                MGI_MAX: insightData?.data?.mgi?.max || 0,
                MGI_MAX_COMP: insightData?.data?.mgi?.maxComp || "N/A",
                MGI_HARD_MIN_PCT: insightData?.data?.mgi?.hardMinPct || 0,
                MGI_HARD_MIN_PCT_COMP: insightData?.data?.mgi?.hardMinPctComp || "N/A",
                MGI_HARD_MAX_PCT: insightData?.data?.mgi?.hardMaxPct || 0,
                MGI_HARD_MAX_PCT_COMP: insightData?.data?.mgi?.hardMaxPctComp || "N/A",
                MGI_SOFT_MIN_PCT: insightData?.data?.mgi?.softMinPct || 0,
                MGI_SOFT_MIN_PCT_COMP: insightData?.data?.mgi?.softMinPctComp || "N/A",
                MGI_SOFT_MAX_PCT: insightData?.data?.mgi?.softMaxPct || 0,
                MGI_SOFT_MAX_PCT_COMP: insightData?.data?.mgi?.softMaxPctComp || "N/A",
                MGI_AVG: Math.round(insightData?.data?.mgi?.avg || 0),
                SCOUR_EXPOSED: insightData?.data?.scour?.exposed || 0,
                SCOUR_EXPOSED_LOCATIONS: insightData?.data?.scour?.exposedLocationsStr || "None",
                SCOUR_MAX_DEPTH: insightData?.data?.scour?.maxDepth || 0,
                SCOUR_MAX_LEG: insightData?.data?.scour?.maxDepthLeg || "N/A",
                SCOUR_MAX_FACE: insightData?.data?.scour?.maxDepthFace || "N/A",
                SCOUR_MAX_QID: insightData?.data?.scour?.maxDepthQid || "N/A",

                // Sections (User-Written)
                sections: finalEnrichedSections,
                SECTIONS: finalEnrichedSections,
                PARENT_SECTION_NO: activeParentPrefix,
                PARENT_PARAGRAPH_NO: activeParentPrefix,
                NEXT_PARAGRAPH_NO: `${activeParentPrefix}.${sections.length + 1}`,
                NEXT_NO: sections.length + 1,

                // Global Section & Sub-Paragraph Numbering
                PARAGRAPH_NO_ANOMALY: (() => {
                    const sec = sections.find((s: any) => s.id === "anomaly_finding");
                    return sec ? sec.paragraph_no : `${activeParentPrefix}.29`;
                })(),
                PARAGRAPH_NO_ANOMALY_SUMMARY: (() => {
                    const sec = sections.find((s: any) => s.id === "anomaly_finding");
                    return sec ? `${sec.paragraph_no}.1` : `${activeParentPrefix}.29.1`;
                })(),
                PARAGRAPH_NO_SOW_STATUS: (() => {
                    const sec = sections.find((s: any) => s.id === "anomaly_finding");
                    return sec ? `${sec.paragraph_no}.2` : `${activeParentPrefix}.29.2`;
                })(),
                PARAGRAPH_NO_SOW_SUMMARY: (() => {
                    const sec = sections.find((s: any) => s.id === "anomaly_finding");
                    return sec ? `${sec.paragraph_no}.2` : `${activeParentPrefix}.29.2`;
                })(),
                PARAGRAPH_NO_ANOMALY_LIST: (() => {
                    const sec = sections.find((s: any) => s.id === "anomaly_finding");
                    return sec ? `${sec.paragraph_no}.3` : `${activeParentPrefix}.29.3`;
                })(),
                PARAGRAPH_NO_FINDINGS_SUMMARY: (() => {
                    const sec = sections.find((s: any) => s.id === "anomaly_finding");
                    return sec ? `${sec.paragraph_no}.4` : `${activeParentPrefix}.29.4`;
                })(),
                PARAGRAPH_NO_INCOMPLETE: (() => {
                    const sec = sections.find((s: any) => s.id === "incomplete");
                    return sec ? sec.paragraph_no : `${activeParentPrefix}.30`;
                })(),
                PARAGRAPH_NO_INCOMPLETE_SCOPE: (() => {
                    const sec = sections.find((s: any) => s.id === "incomplete");
                    return sec ? `${sec.paragraph_no}.1` : `${activeParentPrefix}.30.1`;
                })(),
                PARAGRAPH_NO_OUTSTANDING_TASKS: (() => {
                    const sec = sections.find((s: any) => s.id === "incomplete");
                    return sec ? `${sec.paragraph_no}.2` : `${activeParentPrefix}.30.2`;
                })(),

                HAS_OUTSTANDING_TASKS: (outstandingRawList.length > 0 || incompleteRecords.length > 0),
                has_outstanding_tasks: (outstandingRawList.length > 0 || incompleteRecords.length > 0),
                NO_OUTSTANDING_TASKS: (outstandingRawList.length === 0 && incompleteRecords.length === 0),
                no_outstanding_tasks: (outstandingRawList.length === 0 && incompleteRecords.length === 0),
                OUTSTANDING_TASKS: [...outstandingRawList].sort((a: any, b: any) => {
                    const valA = parseElevationForSort(a.elevation || a.elev);
                    const valB = parseElevationForSort(b.elevation || b.elev);
                    if (valA !== null && valB !== null) {
                        if (valA !== valB) return valB - valA;
                    } else if (valA !== null) return -1;
                    else if (valB !== null) return 1;
                    const qidA = String(a.qid || a.component_qid || "");
                    const qidB = String(b.qid || b.component_qid || "");
                    return qidA.localeCompare(qidB, undefined, { numeric: true, sensitivity: "base" });
                }).map((t: any, idx: number) => ({
                    ...t,
                    no: idx + 1
                })),
                OUTSTANDING_GROUPS: (() => {
                    const groupsMap = new Map<string, any[]>();
                    outstandingRawList.forEach((t: any) => {
                        const type = t.inspectionType || "General Inspection";
                        if (!groupsMap.has(type)) groupsMap.set(type, []);
                        groupsMap.get(type)!.push(t);
                    });
                    return Array.from(groupsMap.entries()).map(([type, items]) => ({
                        inspectionType: type,
                        totalCount: items.length,
                        tasks: [...items].sort((a: any, b: any) => {
                            const valA = parseElevationForSort(a.elevation || a.elev);
                            const valB = parseElevationForSort(b.elevation || b.elev);
                            if (valA !== null && valB !== null) {
                                if (valA !== valB) return valB - valA;
                            } else if (valA !== null) return -1;
                            else if (valB !== null) return 1;
                            const qidA = String(a.qid || a.component_qid || "");
                            const qidB = String(b.qid || b.component_qid || "");
                            return qidA.localeCompare(qidB, undefined, { numeric: true, sensitivity: "base" });
                        }).map((item, idx) => ({
                            ...item,
                            no: idx + 1
                        }))
                    }));
                })(),

                // ── Detailed Loop Tables ─────────────────────────────
                ANOMALIES: rawAnomalies,
                ANOMALIES_P1: getFilteredAnomalies((x: any) => String(x.priority || "").trim().toUpperCase() === "P1"),
                ANOMALIES_P2: getFilteredAnomalies((x: any) => String(x.priority || "").trim().toUpperCase() === "P2"),
                ANOMALIES_P3: getFilteredAnomalies((x: any) => String(x.priority || "").trim().toUpperCase() === "P3"),

                // Specific component-filtered anomaly lists & flags
                ANOMALIES_GVI: getSubAnomalies("gvi"),
                ANOMALIES_GVI_ROV: getSubAnomalies("gvi", isROV),
                ANOMALIES_GVI_DIVE: getSubAnomalies("gvi", isDiving),
                ANOMALIES_RGVI: getSubAnomalies("gvi", isROV),
                ANOMALIES_DGVI: getSubAnomalies("gvi", isDiving),
                HAS_ANOMALIES_GVI: rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi")),
                HAS_ANOMALIES_GVI_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi") && isROV(a)),
                HAS_ANOMALIES_GVI_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi") && isDiving(a)),
                HAS_ANOMALIES_RGVI: rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi") && isROV(a)),
                HAS_ANOMALIES_DGVI: rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi") && isDiving(a)),
                NO_ANOMALIES_GVI: !rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi")),
                NO_ANOMALIES_GVI_ROV: !rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi") && isROV(a)),
                NO_ANOMALIES_GVI_DIVE: !rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi") && isDiving(a)),
                NO_ANOMALIES_RGVI: !rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi") && isROV(a)),
                NO_ANOMALIES_DGVI: !rawAnomalies.some((a: any) => isItemMatchingSection(a, "gvi") && isDiving(a)),

                FINDINGS_GVI: getSubFindings("gvi"),
                FINDINGS_GVI_ROV: getSubFindings("gvi", isROV),
                FINDINGS_GVI_DIVE: getSubFindings("gvi", isDiving),
                FINDINGS_RGVI: getSubFindings("gvi", isROV),
                FINDINGS_DGVI: getSubFindings("gvi", isDiving),
                HAS_FINDINGS_GVI: rawFindings.some((f: any) => isItemMatchingSection(f, "gvi")),
                HAS_FINDINGS_GVI_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "gvi") && isROV(f)),
                HAS_FINDINGS_GVI_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "gvi") && isDiving(f)),
                HAS_FINDINGS_RGVI: rawFindings.some((f: any) => isItemMatchingSection(f, "gvi") && isROV(f)),
                HAS_FINDINGS_DGVI: rawFindings.some((f: any) => isItemMatchingSection(f, "gvi") && isDiving(f)),
                NO_FINDINGS_GVI: !rawFindings.some((f: any) => isItemMatchingSection(f, "gvi")),
                NO_FINDINGS_GVI_ROV: !rawFindings.some((f: any) => isItemMatchingSection(f, "gvi") && isROV(f)),
                NO_FINDINGS_GVI_DIVE: !rawFindings.some((f: any) => isItemMatchingSection(f, "gvi") && isDiving(f)),
                NO_FINDINGS_RGVI: !rawFindings.some((f: any) => isItemMatchingSection(f, "gvi") && isROV(f)),
                NO_FINDINGS_DGVI: !rawFindings.some((f: any) => isItemMatchingSection(f, "gvi") && isDiving(f)),

                // ── Caisson & Caisson Guard Anomalies & Findings ──
                ANOMALIES_CAISSON: getSubAnomalies("caisson"),
                ANOMALIES_CAISSON_ROV: getSubAnomalies("caisson", isROV),
                ANOMALIES_CAISSON_DIVE: getSubAnomalies("caisson", isDiving),
                ANOMALIES_RCAISSON: getSubAnomalies("caisson", isROV),
                ANOMALIES_DCAISSON: getSubAnomalies("caisson", isDiving),
                ANOMALIES_CAISSON_ABOVE: getSubAnomalies("caisson", isAboveWater),
                ANOMALIES_CAISSON_UNDER: getSubAnomalies("caisson", isUnderwater),
                ANOMALIES_CAISSON_ABOVE_WATER: getSubAnomalies("caisson", isAboveWater),
                ANOMALIES_CAISSON_UNDERWATER: getSubAnomalies("caisson", isUnderwater),
                ANOMALIES_CAISSON_TOP: getSubAnomalies("caisson", isAboveWater),
                ANOMALIES_CAISSON_SUB: getSubAnomalies("caisson", isUnderwater),
                HAS_ANOMALIES_CAISSON: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson")),
                HAS_ANOMALIES_CAISSON_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isROV(a)),
                HAS_ANOMALIES_CAISSON_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isDiving(a)),
                HAS_ANOMALIES_RCAISSON: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isROV(a)),
                HAS_ANOMALIES_DCAISSON: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isDiving(a)),
                HAS_ANOMALIES_CAISSON_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isAboveWater(a)),
                HAS_ANOMALIES_CAISSON_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isUnderwater(a)),
                HAS_ANOMALIES_CAISSON_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isAboveWater(a)),
                HAS_ANOMALIES_CAISSON_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isUnderwater(a)),
                HAS_ANOMALIES_CAISSON_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isAboveWater(a)),
                HAS_ANOMALIES_CAISSON_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caisson") && isUnderwater(a)),

                // ── Caisson Guard Anomalies & Findings ──
                ANOMALIES_CAISSON_GUARD: getSubAnomalies("caissonguard"),
                ANOMALIES_CAISSONGUARD: getSubAnomalies("caissonguard"),
                ANOMALIES_CAISSON_GUARD_ABOVE: getSubAnomalies("caissonguard_top", isAboveWater),
                ANOMALIES_CAISSON_GUARD_UNDER: getSubAnomalies("caissonguard_sub", isUnderwater),
                ANOMALIES_CAISSON_GUARD_ABOVE_WATER: getSubAnomalies("caissonguard_top", isAboveWater),
                ANOMALIES_CAISSON_GUARD_UNDERWATER: getSubAnomalies("caissonguard_sub", isUnderwater),
                ANOMALIES_CAISSON_GUARD_TOP: getSubAnomalies("caissonguard_top", isAboveWater),
                ANOMALIES_CAISSON_GUARD_SUB: getSubAnomalies("caissonguard_sub", isUnderwater),
                ANOMALIES_CAISSON_GUARD_ROV: getSubAnomalies("caissonguard_sub", isROV),
                ANOMALIES_CAISSON_GUARD_DIVE: getSubAnomalies("caissonguard_sub", isDiving),
                ANOMALIES_CAISSONGUARD_ABOVE: getSubAnomalies("caissonguard_top", isAboveWater),
                ANOMALIES_CAISSONGUARD_UNDER: getSubAnomalies("caissonguard_sub", isUnderwater),
                ANOMALIES_CAISSONGUARD_ABOVE_WATER: getSubAnomalies("caissonguard_top", isAboveWater),
                ANOMALIES_CAISSONGUARD_UNDERWATER: getSubAnomalies("caissonguard_sub", isUnderwater),
                ANOMALIES_CAISSONGUARD_TOP: getSubAnomalies("caissonguard_top", isAboveWater),
                ANOMALIES_CAISSONGUARD_SUB: getSubAnomalies("caissonguard_sub", isUnderwater),
                ANOMALIES_CAISSONGUARD_ROV: getSubAnomalies("caissonguard_sub", isROV),
                ANOMALIES_CAISSONGUARD_DIVE: getSubAnomalies("caissonguard_sub", isDiving),
                ANOMALIES_RCAISSONGUARD: getSubAnomalies("caissonguard_sub", isROV),
                ANOMALIES_DCAISSONGUARD: getSubAnomalies("caissonguard_sub", isDiving),
                HAS_ANOMALIES_CAISSON_GUARD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard")),
                HAS_ANOMALIES_CAISSONGUARD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard")),
                HAS_ANOMALIES_CAISSON_GUARD_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CAISSON_GUARD_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CAISSON_GUARD_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CAISSON_GUARD_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CAISSON_GUARD_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CAISSON_GUARD_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CAISSON_GUARD_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isROV(a)),
                HAS_ANOMALIES_CAISSON_GUARD_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isDiving(a)),
                HAS_ANOMALIES_CAISSONGUARD_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CAISSONGUARD_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CAISSONGUARD_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CAISSONGUARD_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CAISSONGUARD_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CAISSONGUARD_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CAISSONGUARD_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isROV(a)),
                HAS_ANOMALIES_CAISSONGUARD_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "caissonguard_sub") && isDiving(a)),

                FINDINGS_CAISSON_GUARD: getSubFindings("caissonguard"),
                FINDINGS_CAISSONGUARD: getSubFindings("caissonguard"),
                FINDINGS_CAISSON_GUARD_ABOVE: getSubFindings("caissonguard_top", isAboveWater),
                FINDINGS_CAISSON_GUARD_UNDER: getSubFindings("caissonguard_sub", isUnderwater),
                FINDINGS_CAISSON_GUARD_ABOVE_WATER: getSubFindings("caissonguard_top", isAboveWater),
                FINDINGS_CAISSON_GUARD_UNDERWATER: getSubFindings("caissonguard_sub", isUnderwater),
                FINDINGS_CAISSON_GUARD_TOP: getSubFindings("caissonguard_top", isAboveWater),
                FINDINGS_CAISSON_GUARD_SUB: getSubFindings("caissonguard_sub", isUnderwater),
                FINDINGS_CAISSON_GUARD_ROV: getSubFindings("caissonguard_sub", isROV),
                FINDINGS_CAISSON_GUARD_DIVE: getSubFindings("caissonguard_sub", isDiving),
                FINDINGS_CAISSONGUARD_ABOVE: getSubFindings("caissonguard_top", isAboveWater),
                FINDINGS_CAISSONGUARD_UNDER: getSubFindings("caissonguard_sub", isUnderwater),
                FINDINGS_CAISSONGUARD_ABOVE_WATER: getSubFindings("caissonguard_top", isAboveWater),
                FINDINGS_CAISSONGUARD_UNDERWATER: getSubFindings("caissonguard_sub", isUnderwater),
                FINDINGS_CAISSONGUARD_TOP: getSubFindings("caissonguard_top", isAboveWater),
                FINDINGS_CAISSONGUARD_SUB: getSubFindings("caissonguard_sub", isUnderwater),
                FINDINGS_CAISSONGUARD_ROV: getSubFindings("caissonguard_sub", isROV),
                FINDINGS_CAISSONGUARD_DIVE: getSubFindings("caissonguard_sub", isDiving),
                FINDINGS_RCAISSONGUARD: getSubFindings("caissonguard_sub", isROV),
                FINDINGS_DCAISSONGUARD: getSubFindings("caissonguard_sub", isDiving),
                HAS_FINDINGS_CAISSON_GUARD: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard")),
                HAS_FINDINGS_CAISSONGUARD: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard")),
                HAS_FINDINGS_CAISSON_GUARD_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CAISSON_GUARD_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CAISSON_GUARD_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CAISSON_GUARD_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CAISSON_GUARD_TOP: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CAISSON_GUARD_SUB: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CAISSON_GUARD_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isROV(f)),
                HAS_FINDINGS_CAISSON_GUARD_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isDiving(f)),
                HAS_FINDINGS_CAISSONGUARD_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CAISSONGUARD_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CAISSONGUARD_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CAISSONGUARD_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CAISSONGUARD_TOP: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CAISSONGUARD_SUB: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CAISSONGUARD_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isROV(f)),
                HAS_FINDINGS_CAISSONGUARD_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "caissonguard_sub") && isDiving(f)),

                FINDINGS_CAISSON: getSubFindings("caisson"),
                FINDINGS_CAISSON_ROV: getSubFindings("caisson", isROV),
                FINDINGS_CAISSON_DIVE: getSubFindings("caisson", isDiving),
                FINDINGS_RCAISSON: getSubFindings("caisson", isROV),
                FINDINGS_DCAISSON: getSubFindings("caisson", isDiving),
                FINDINGS_CAISSON_ABOVE: getSubFindings("caisson", isAboveWater),
                FINDINGS_CAISSON_UNDER: getSubFindings("caisson", isUnderwater),
                FINDINGS_CAISSON_ABOVE_WATER: getSubFindings("caisson", isAboveWater),
                FINDINGS_CAISSON_UNDERWATER: getSubFindings("caisson", isUnderwater),
                HAS_FINDINGS_CAISSON: rawFindings.some((f: any) => isItemMatchingSection(f, "caisson")),
                HAS_FINDINGS_CAISSON_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "caisson") && isROV(f)),
                HAS_FINDINGS_CAISSON_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "caisson") && isDiving(f)),
                HAS_FINDINGS_CAISSON_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "caisson") && isAboveWater(f)),
                HAS_FINDINGS_CAISSON_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "caisson") && isUnderwater(f)),
                HAS_FINDINGS_CAISSON_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "caisson") && isAboveWater(f)),
                HAS_FINDINGS_CAISSON_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "caisson") && isUnderwater(f)),

                // ── Conductor & Conductor Guard Anomalies & Findings ──
                ANOMALIES_CONDUCTOR: getSubAnomalies("conductor"),
                ANOMALIES_CONDUCTOR_ROV: getSubAnomalies("conductor", isROV),
                ANOMALIES_CONDUCTOR_DIVE: getSubAnomalies("conductor", isDiving),
                ANOMALIES_RCONDUCTOR: getSubAnomalies("conductor", isROV),
                ANOMALIES_DCONDUCTOR: getSubAnomalies("conductor", isDiving),
                ANOMALIES_CONDUCTOR_ABOVE: getSubAnomalies("conductor", isAboveWater),
                ANOMALIES_CONDUCTOR_UNDER: getSubAnomalies("conductor", isUnderwater),
                ANOMALIES_CONDUCTOR_ABOVE_WATER: getSubAnomalies("conductor", isAboveWater),
                ANOMALIES_CONDUCTOR_UNDERWATER: getSubAnomalies("conductor", isUnderwater),
                ANOMALIES_CONDUCTOR_TOP: getSubAnomalies("conductor", isAboveWater),
                ANOMALIES_CONDUCTOR_SUB: getSubAnomalies("conductor", isUnderwater),
                HAS_ANOMALIES_CONDUCTOR: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor")),
                HAS_ANOMALIES_CONDUCTOR_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isROV(a)),
                HAS_ANOMALIES_CONDUCTOR_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isDiving(a)),
                HAS_ANOMALIES_RCONDUCTOR: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isROV(a)),
                HAS_ANOMALIES_DCONDUCTOR: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isDiving(a)),
                HAS_ANOMALIES_CONDUCTOR_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isAboveWater(a)),
                HAS_ANOMALIES_CONDUCTOR_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isUnderwater(a)),
                HAS_ANOMALIES_CONDUCTOR_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isAboveWater(a)),
                HAS_ANOMALIES_CONDUCTOR_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isUnderwater(a)),
                HAS_ANOMALIES_CONDUCTOR_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isAboveWater(a)),
                HAS_ANOMALIES_CONDUCTOR_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductor") && isUnderwater(a)),

                // ── Conductor Guard Anomalies & Findings ──
                ANOMALIES_CONDUCTOR_GUARD: getSubAnomalies("conductorguard"),
                ANOMALIES_CONDUCTORGUARD: getSubAnomalies("conductorguard"),
                ANOMALIES_CONDUCTOR_GUARD_ABOVE: getSubAnomalies("conductorguard_top", isAboveWater),
                ANOMALIES_CONDUCTOR_GUARD_UNDER: getSubAnomalies("conductorguard_sub", isUnderwater),
                ANOMALIES_CONDUCTOR_GUARD_ABOVE_WATER: getSubAnomalies("conductorguard_top", isAboveWater),
                ANOMALIES_CONDUCTOR_GUARD_UNDERWATER: getSubAnomalies("conductorguard_sub", isUnderwater),
                ANOMALIES_CONDUCTOR_GUARD_TOP: getSubAnomalies("conductorguard_top", isAboveWater),
                ANOMALIES_CONDUCTOR_GUARD_SUB: getSubAnomalies("conductorguard_sub", isUnderwater),
                ANOMALIES_CONDUCTOR_GUARD_ROV: getSubAnomalies("conductorguard_sub", isROV),
                ANOMALIES_CONDUCTOR_GUARD_DIVE: getSubAnomalies("conductorguard_sub", isDiving),
                ANOMALIES_CONDUCTORGUARD_ABOVE: getSubAnomalies("conductorguard_top", isAboveWater),
                ANOMALIES_CONDUCTORGUARD_UNDER: getSubAnomalies("conductorguard_sub", isUnderwater),
                ANOMALIES_CONDUCTORGUARD_ABOVE_WATER: getSubAnomalies("conductorguard_top", isAboveWater),
                ANOMALIES_CONDUCTORGUARD_UNDERWATER: getSubAnomalies("conductorguard_sub", isUnderwater),
                ANOMALIES_CONDUCTORGUARD_TOP: getSubAnomalies("conductorguard_top", isAboveWater),
                ANOMALIES_CONDUCTORGUARD_SUB: getSubAnomalies("conductorguard_sub", isUnderwater),
                ANOMALIES_CONDUCTORGUARD_ROV: getSubAnomalies("conductorguard_sub", isROV),
                ANOMALIES_CONDUCTORGUARD_DIVE: getSubAnomalies("conductorguard_sub", isDiving),
                ANOMALIES_RCONDUCTORGUARD: getSubAnomalies("conductorguard_sub", isROV),
                ANOMALIES_DCONDUCTORGUARD: getSubAnomalies("conductorguard_sub", isDiving),
                HAS_ANOMALIES_CONDUCTOR_GUARD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard")),
                HAS_ANOMALIES_CONDUCTORGUARD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard")),
                HAS_ANOMALIES_CONDUCTOR_GUARD_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CONDUCTOR_GUARD_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CONDUCTOR_GUARD_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CONDUCTOR_GUARD_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CONDUCTOR_GUARD_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CONDUCTOR_GUARD_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CONDUCTOR_GUARD_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isROV(a)),
                HAS_ANOMALIES_CONDUCTOR_GUARD_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isDiving(a)),
                HAS_ANOMALIES_CONDUCTORGUARD_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CONDUCTORGUARD_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CONDUCTORGUARD_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CONDUCTORGUARD_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CONDUCTORGUARD_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_top") && isAboveWater(a)),
                HAS_ANOMALIES_CONDUCTORGUARD_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isUnderwater(a)),
                HAS_ANOMALIES_CONDUCTORGUARD_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isROV(a)),
                HAS_ANOMALIES_CONDUCTORGUARD_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "conductorguard_sub") && isDiving(a)),

                FINDINGS_CONDUCTOR_GUARD: getSubFindings("conductorguard"),
                FINDINGS_CONDUCTORGUARD: getSubFindings("conductorguard"),
                FINDINGS_CONDUCTOR_GUARD_ABOVE: getSubFindings("conductorguard_top", isAboveWater),
                FINDINGS_CONDUCTOR_GUARD_UNDER: getSubFindings("conductorguard_sub", isUnderwater),
                FINDINGS_CONDUCTOR_GUARD_ABOVE_WATER: getSubFindings("conductorguard_top", isAboveWater),
                FINDINGS_CONDUCTOR_GUARD_UNDERWATER: getSubFindings("conductorguard_sub", isUnderwater),
                FINDINGS_CONDUCTOR_GUARD_TOP: getSubFindings("conductorguard_top", isAboveWater),
                FINDINGS_CONDUCTOR_GUARD_SUB: getSubFindings("conductorguard_sub", isUnderwater),
                FINDINGS_CONDUCTOR_GUARD_ROV: getSubFindings("conductorguard_sub", isROV),
                FINDINGS_CONDUCTOR_GUARD_DIVE: getSubFindings("conductorguard_sub", isDiving),
                FINDINGS_CONDUCTORGUARD_ABOVE: getSubFindings("conductorguard_top", isAboveWater),
                FINDINGS_CONDUCTORGUARD_UNDER: getSubFindings("conductorguard_sub", isUnderwater),
                FINDINGS_CONDUCTORGUARD_ABOVE_WATER: getSubFindings("conductorguard_top", isAboveWater),
                FINDINGS_CONDUCTORGUARD_UNDERWATER: getSubFindings("conductorguard_sub", isUnderwater),
                FINDINGS_CONDUCTORGUARD_TOP: getSubFindings("conductorguard_top", isAboveWater),
                FINDINGS_CONDUCTORGUARD_SUB: getSubFindings("conductorguard_sub", isUnderwater),
                FINDINGS_CONDUCTORGUARD_ROV: getSubFindings("conductorguard_sub", isROV),
                FINDINGS_CONDUCTORGUARD_DIVE: getSubFindings("conductorguard_sub", isDiving),
                FINDINGS_RCONDUCTORGUARD: getSubFindings("conductorguard_sub", isROV),
                FINDINGS_DCONDUCTORGUARD: getSubFindings("conductorguard_sub", isDiving),
                HAS_FINDINGS_CONDUCTOR_GUARD: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard")),
                HAS_FINDINGS_CONDUCTORGUARD: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard")),
                HAS_FINDINGS_CONDUCTOR_GUARD_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CONDUCTOR_GUARD_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CONDUCTOR_GUARD_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CONDUCTOR_GUARD_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CONDUCTOR_GUARD_TOP: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CONDUCTOR_GUARD_SUB: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CONDUCTOR_GUARD_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isROV(f)),
                HAS_FINDINGS_CONDUCTOR_GUARD_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isDiving(f)),
                HAS_FINDINGS_CONDUCTORGUARD_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CONDUCTORGUARD_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CONDUCTORGUARD_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CONDUCTORGUARD_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CONDUCTORGUARD_TOP: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_top") && isAboveWater(f)),
                HAS_FINDINGS_CONDUCTORGUARD_SUB: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isUnderwater(f)),
                HAS_FINDINGS_CONDUCTORGUARD_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isROV(f)),
                HAS_FINDINGS_CONDUCTORGUARD_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "conductorguard_sub") && isDiving(f)),

                FINDINGS_CONDUCTOR: getSubFindings("conductor"),
                FINDINGS_CONDUCTOR_ROV: getSubFindings("conductor", isROV),
                FINDINGS_CONDUCTOR_DIVE: getSubFindings("conductor", isDiving),
                FINDINGS_RCONDUCTOR: getSubFindings("conductor", isROV),
                FINDINGS_DCONDUCTOR: getSubFindings("conductor", isDiving),
                FINDINGS_CONDUCTOR_ABOVE: getSubFindings("conductor", isAboveWater),
                FINDINGS_CONDUCTOR_UNDER: getSubFindings("conductor", isUnderwater),
                FINDINGS_CONDUCTOR_ABOVE_WATER: getSubFindings("conductor", isAboveWater),
                FINDINGS_CONDUCTOR_UNDERWATER: getSubFindings("conductor", isUnderwater),
                HAS_FINDINGS_CONDUCTOR: rawFindings.some((f: any) => isItemMatchingSection(f, "conductor")),
                HAS_FINDINGS_CONDUCTOR_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "conductor") && isROV(f)),
                HAS_FINDINGS_CONDUCTOR_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "conductor") && isDiving(f)),
                HAS_FINDINGS_CONDUCTOR_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "conductor") && isAboveWater(f)),
                HAS_FINDINGS_CONDUCTOR_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "conductor") && isUnderwater(f)),
                HAS_FINDINGS_CONDUCTOR_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "conductor") && isAboveWater(f)),
                HAS_FINDINGS_CONDUCTOR_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "conductor") && isUnderwater(f)),

                // ── Risers (RISI) Anomalies & Findings ──
                ANOMALIES_RISER: getSubAnomalies("riser"),
                ANOMALIES_RISER_ROV: getSubAnomalies("riser", isROV),
                ANOMALIES_RISER_DIVE: getSubAnomalies("riser", isDiving),
                ANOMALIES_RRISER: getSubAnomalies("riser", isROV),
                ANOMALIES_DRISER: getSubAnomalies("riser", isDiving),
                ANOMALIES_RISER_ABOVE: getSubAnomalies("riser", isAboveWater),
                ANOMALIES_RISER_UNDER: getSubAnomalies("riser", isUnderwater),
                ANOMALIES_RISER_ABOVE_WATER: getSubAnomalies("riser", isAboveWater),
                ANOMALIES_RISER_UNDERWATER: getSubAnomalies("riser", isUnderwater),
                ANOMALIES_RISER_TOP: getSubAnomalies("riser", isAboveWater),
                ANOMALIES_RISER_SUB: getSubAnomalies("riser", isUnderwater),
                HAS_ANOMALIES_RISER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser")),
                HAS_ANOMALIES_RISER_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isROV(a)),
                HAS_ANOMALIES_RISER_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isDiving(a)),
                HAS_ANOMALIES_RRISER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isROV(a)),
                HAS_ANOMALIES_DRISER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isDiving(a)),
                HAS_ANOMALIES_RISER_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isAboveWater(a)),
                HAS_ANOMALIES_RISER_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isUnderwater(a)),
                HAS_ANOMALIES_RISER_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isAboveWater(a)),
                HAS_ANOMALIES_RISER_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isUnderwater(a)),
                HAS_ANOMALIES_RISER_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isAboveWater(a)),
                HAS_ANOMALIES_RISER_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riser") && isUnderwater(a)),

                FINDINGS_RISER: getSubFindings("riser"),
                FINDINGS_RISER_ROV: getSubFindings("riser", isROV),
                FINDINGS_RISER_DIVE: getSubFindings("riser", isDiving),
                FINDINGS_RRISER: getSubFindings("riser", isROV),
                FINDINGS_DRISER: getSubFindings("riser", isDiving),
                FINDINGS_RISER_ABOVE: getSubFindings("riser", isAboveWater),
                FINDINGS_RISER_UNDER: getSubFindings("riser", isUnderwater),
                FINDINGS_RISER_ABOVE_WATER: getSubFindings("riser", isAboveWater),
                FINDINGS_RISER_UNDERWATER: getSubFindings("riser", isUnderwater),
                HAS_FINDINGS_RISER: rawFindings.some((f: any) => isItemMatchingSection(f, "riser")),
                HAS_FINDINGS_RISER_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "riser") && isROV(f)),
                HAS_FINDINGS_RISER_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "riser") && isDiving(f)),
                HAS_FINDINGS_RISER_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "riser") && isAboveWater(f)),
                HAS_FINDINGS_RISER_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "riser") && isUnderwater(f)),
                HAS_FINDINGS_RISER_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "riser") && isAboveWater(f)),
                HAS_FINDINGS_RISER_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "riser") && isUnderwater(f)),

                // ── Boat Landing Anomalies & Findings ──
                ANOMALIES_BOATLANDING: getSubAnomalies("boatlanding"),
                ANOMALIES_BOATLANDING_ROV: getSubAnomalies("boatlanding", isROV),
                ANOMALIES_BOATLANDING_DIVE: getSubAnomalies("boatlanding", isDiving),
                ANOMALIES_RBOATLANDING: getSubAnomalies("boatlanding", isROV),
                ANOMALIES_DBOATLANDING: getSubAnomalies("boatlanding", isDiving),
                ANOMALIES_BOATLANDING_ABOVE: getSubAnomalies("boatlanding", isAboveWater),
                ANOMALIES_BOATLANDING_UNDER: getSubAnomalies("boatlanding", isUnderwater),
                ANOMALIES_BOATLANDING_ABOVE_WATER: getSubAnomalies("boatlanding", isAboveWater),
                ANOMALIES_BOATLANDING_UNDERWATER: getSubAnomalies("boatlanding", isUnderwater),
                ANOMALIES_BOATLANDING_TOP: getSubAnomalies("boatlanding", isAboveWater),
                ANOMALIES_BOATLANDING_SUB: getSubAnomalies("boatlanding", isUnderwater),
                HAS_ANOMALIES_BOATLANDING: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding")),
                HAS_ANOMALIES_BOATLANDING_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isROV(a)),
                HAS_ANOMALIES_BOATLANDING_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isDiving(a)),
                HAS_ANOMALIES_RBOATLANDING: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isROV(a)),
                HAS_ANOMALIES_DBOATLANDING: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isDiving(a)),
                HAS_ANOMALIES_BOATLANDING_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isAboveWater(a)),
                HAS_ANOMALIES_BOATLANDING_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isUnderwater(a)),
                HAS_ANOMALIES_BOATLANDING_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isAboveWater(a)),
                HAS_ANOMALIES_BOATLANDING_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isUnderwater(a)),
                HAS_ANOMALIES_BOATLANDING_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isAboveWater(a)),
                HAS_ANOMALIES_BOATLANDING_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatlanding") && isUnderwater(a)),

                FINDINGS_BOATLANDING: getSubFindings("boatlanding"),
                FINDINGS_BOATLANDING_ROV: getSubFindings("boatlanding", isROV),
                FINDINGS_BOATLANDING_DIVE: getSubFindings("boatlanding", isDiving),
                FINDINGS_RBOATLANDING: getSubFindings("boatlanding", isROV),
                FINDINGS_DBOATLANDING: getSubFindings("boatlanding", isDiving),
                FINDINGS_BOATLANDING_ABOVE: getSubFindings("boatlanding", isAboveWater),
                FINDINGS_BOATLANDING_UNDER: getSubFindings("boatlanding", isUnderwater),
                FINDINGS_BOATLANDING_ABOVE_WATER: getSubFindings("boatlanding", isAboveWater),
                FINDINGS_BOATLANDING_UNDERWATER: getSubFindings("boatlanding", isUnderwater),
                HAS_FINDINGS_BOATLANDING: rawFindings.some((f: any) => isItemMatchingSection(f, "boatlanding")),
                HAS_FINDINGS_BOATLANDING_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "boatlanding") && isROV(f)),
                HAS_FINDINGS_BOATLANDING_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatlanding") && isDiving(f)),
                HAS_FINDINGS_BOATLANDING_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatlanding") && isAboveWater(f)),
                HAS_FINDINGS_BOATLANDING_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatlanding") && isUnderwater(f)),
                HAS_FINDINGS_BOATLANDING_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatlanding") && isAboveWater(f)),
                HAS_FINDINGS_BOATLANDING_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatlanding") && isUnderwater(f)),

                // ── Riser Guard Anomalies & Findings ──
                ANOMALIES_RISERGUARD: getSubAnomalies("riserguard"),
                ANOMALIES_RISERGUARD_ROV: getSubAnomalies("riserguard", isROV),
                ANOMALIES_RISERGUARD_DIVE: getSubAnomalies("riserguard", isDiving),
                ANOMALIES_RRISERGUARD: getSubAnomalies("riserguard", isROV),
                ANOMALIES_DRISERGUARD: getSubAnomalies("riserguard", isDiving),
                ANOMALIES_RISERGUARD_ABOVE: getSubAnomalies("riserguard", isAboveWater),
                ANOMALIES_RISERGUARD_UNDER: getSubAnomalies("riserguard", isUnderwater),
                ANOMALIES_RISERGUARD_ABOVE_WATER: getSubAnomalies("riserguard", isAboveWater),
                ANOMALIES_RISERGUARD_UNDERWATER: getSubAnomalies("riserguard", isUnderwater),
                ANOMALIES_RISERGUARD_TOP: getSubAnomalies("riserguard", isAboveWater),
                ANOMALIES_RISERGUARD_SUB: getSubAnomalies("riserguard", isUnderwater),
                HAS_ANOMALIES_RISERGUARD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard")),
                HAS_ANOMALIES_RISERGUARD_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isROV(a)),
                HAS_ANOMALIES_RISERGUARD_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isDiving(a)),
                HAS_ANOMALIES_RRISERGUARD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isROV(a)),
                HAS_ANOMALIES_DRISERGUARD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isDiving(a)),
                HAS_ANOMALIES_RISERGUARD_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isAboveWater(a)),
                HAS_ANOMALIES_RISERGUARD_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isUnderwater(a)),
                HAS_ANOMALIES_RISERGUARD_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isAboveWater(a)),
                HAS_ANOMALIES_RISERGUARD_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isUnderwater(a)),
                HAS_ANOMALIES_RISERGUARD_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isAboveWater(a)),
                HAS_ANOMALIES_RISERGUARD_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "riserguard") && isUnderwater(a)),

                FINDINGS_RISERGUARD: getSubFindings("riserguard"),
                FINDINGS_RISERGUARD_ROV: getSubFindings("riserguard", isROV),
                FINDINGS_RISERGUARD_DIVE: getSubFindings("riserguard", isDiving),
                FINDINGS_RRISERGUARD: getSubFindings("riserguard", isROV),
                FINDINGS_DRISERGUARD: getSubFindings("riserguard", isDiving),
                FINDINGS_RISERGUARD_ABOVE: getSubFindings("riserguard", isAboveWater),
                FINDINGS_RISERGUARD_UNDER: getSubFindings("riserguard", isUnderwater),
                FINDINGS_RISERGUARD_ABOVE_WATER: getSubFindings("riserguard", isAboveWater),
                FINDINGS_RISERGUARD_UNDERWATER: getSubFindings("riserguard", isUnderwater),
                HAS_FINDINGS_RISERGUARD: rawFindings.some((f: any) => isItemMatchingSection(f, "riserguard")),
                HAS_FINDINGS_RISERGUARD_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "riserguard") && isROV(f)),
                HAS_FINDINGS_RISERGUARD_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "riserguard") && isDiving(f)),
                HAS_FINDINGS_RISERGUARD_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "riserguard") && isAboveWater(f)),
                HAS_FINDINGS_RISERGUARD_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "riserguard") && isUnderwater(f)),
                HAS_FINDINGS_RISERGUARD_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "riserguard") && isAboveWater(f)),
                HAS_FINDINGS_RISERGUARD_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "riserguard") && isUnderwater(f)),

                // ── Boat Bumper Anomalies & Findings ──
                // ── Boat Bumper Anomalies & Findings ──
                ANOMALIES_BOAT_BUMPER: getSubAnomalies("boatbumper"),
                ANOMALIES_BOATBUMPER: getSubAnomalies("boatbumper"),
                ANOMALIES_BOAT_BUMPER_ABOVE: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOAT_BUMPER_UNDER: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOAT_BUMPER_ABOVE_WATER: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOAT_BUMPER_UNDERWATER: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOAT_BUMPER_TOP: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOAT_BUMPER_SUB: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOAT_BUMPER_ROV: getSubAnomalies("boatbumper_sub", isROV),
                ANOMALIES_BOAT_BUMPER_DIVE: getSubAnomalies("boatbumper_sub", isDiving),
                ANOMALIES_BOATBUMPER_ABOVE: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOATBUMPER_UNDER: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOATBUMPER_ABOVE_WATER: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOATBUMPER_UNDERWATER: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOATBUMPER_TOP: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOATBUMPER_SUB: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOATBUMPER_ROV: getSubAnomalies("boatbumper_sub", isROV),
                ANOMALIES_BOATBUMPER_DIVE: getSubAnomalies("boatbumper_sub", isDiving),
                ANOMALIES_RBOATBUMPER: getSubAnomalies("boatbumper_sub", isROV),
                ANOMALIES_DBOATBUMPER: getSubAnomalies("boatbumper_sub", isDiving),
                HAS_ANOMALIES_BOAT_BUMPER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper")),
                HAS_ANOMALIES_BOATBUMPER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper")),
                HAS_ANOMALIES_BOAT_BUMPER_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOAT_BUMPER_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOAT_BUMPER_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOAT_BUMPER_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOAT_BUMPER_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOAT_BUMPER_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOAT_BUMPER_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isROV(a)),
                HAS_ANOMALIES_BOAT_BUMPER_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isDiving(a)),
                HAS_ANOMALIES_BOATBUMPER_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOATBUMPER_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOATBUMPER_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOATBUMPER_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOATBUMPER_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOATBUMPER_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOATBUMPER_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isROV(a)),
                HAS_ANOMALIES_BOATBUMPER_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isDiving(a)),
                HAS_ANOMALIES_RBOATBUMPER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isROV(a)),
                HAS_ANOMALIES_DBOATBUMPER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isDiving(a)),

                // Boat Bumber typo aliases
                ANOMALIES_BOAT_BUMBER: getSubAnomalies("boatbumper"),
                ANOMALIES_BOATBUMBER: getSubAnomalies("boatbumper"),
                ANOMALIES_BOAT_BUMBER_ABOVE: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOAT_BUMBER_UNDER: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOAT_BUMBER_ABOVE_WATER: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOAT_BUMBER_UNDERWATER: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOAT_BUMBER_TOP: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOAT_BUMBER_SUB: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOAT_BUMBER_ROV: getSubAnomalies("boatbumper_sub", isROV),
                ANOMALIES_BOAT_BUMBER_DIVE: getSubAnomalies("boatbumper_sub", isDiving),
                ANOMALIES_BOATBUMBER_ABOVE: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOATBUMBER_UNDER: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOATBUMBER_ABOVE_WATER: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOATBUMBER_UNDERWATER: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOATBUMBER_TOP: getSubAnomalies("boatbumper_top", isAboveWater),
                ANOMALIES_BOATBUMBER_SUB: getSubAnomalies("boatbumper_sub", isUnderwater),
                ANOMALIES_BOATBUMBER_ROV: getSubAnomalies("boatbumper_sub", isROV),
                ANOMALIES_BOATBUMBER_DIVE: getSubAnomalies("boatbumper_sub", isDiving),
                HAS_ANOMALIES_BOAT_BUMBER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper")),
                HAS_ANOMALIES_BOATBUMBER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper")),
                HAS_ANOMALIES_BOAT_BUMBER_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOAT_BUMBER_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOAT_BUMBER_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOAT_BUMBER_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOAT_BUMBER_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOAT_BUMBER_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOAT_BUMBER_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isROV(a)),
                HAS_ANOMALIES_BOAT_BUMBER_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isDiving(a)),
                HAS_ANOMALIES_BOATBUMBER_ABOVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOATBUMBER_UNDER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOATBUMBER_ABOVE_WATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOATBUMBER_UNDERWATER: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOATBUMBER_TOP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_top") && isAboveWater(a)),
                HAS_ANOMALIES_BOATBUMBER_SUB: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isUnderwater(a)),
                HAS_ANOMALIES_BOATBUMBER_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isROV(a)),
                HAS_ANOMALIES_BOATBUMBER_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "boatbumper_sub") && isDiving(a)),

                FINDINGS_BOAT_BUMPER: getSubFindings("boatbumper"),
                FINDINGS_BOATBUMPER: getSubFindings("boatbumper"),
                FINDINGS_BOAT_BUMPER_ABOVE: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOAT_BUMPER_UNDER: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOAT_BUMPER_ABOVE_WATER: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOAT_BUMPER_UNDERWATER: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOAT_BUMPER_TOP: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOAT_BUMPER_SUB: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOAT_BUMPER_ROV: getSubFindings("boatbumper_sub", isROV),
                FINDINGS_BOAT_BUMPER_DIVE: getSubFindings("boatbumper_sub", isDiving),
                FINDINGS_BOATBUMPER_ABOVE: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOATBUMPER_UNDER: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOATBUMPER_ABOVE_WATER: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOATBUMPER_UNDERWATER: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOATBUMPER_TOP: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOATBUMPER_SUB: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOATBUMPER_ROV: getSubFindings("boatbumper_sub", isROV),
                FINDINGS_BOATBUMPER_DIVE: getSubFindings("boatbumper_sub", isDiving),
                FINDINGS_RBOATBUMPER: getSubFindings("boatbumper_sub", isROV),
                FINDINGS_DBOATBUMPER: getSubFindings("boatbumper_sub", isDiving),
                HAS_FINDINGS_BOAT_BUMPER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper")),
                HAS_FINDINGS_BOATBUMPER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper")),
                HAS_FINDINGS_BOAT_BUMPER_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOAT_BUMPER_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOAT_BUMPER_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOAT_BUMPER_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOAT_BUMPER_TOP: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOAT_BUMPER_SUB: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOAT_BUMPER_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isROV(f)),
                HAS_FINDINGS_BOAT_BUMPER_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isDiving(f)),
                HAS_FINDINGS_BOATBUMPER_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOATBUMPER_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOATBUMPER_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOATBUMPER_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOATBUMPER_TOP: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOATBUMPER_SUB: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOATBUMPER_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isROV(f)),
                HAS_FINDINGS_BOATBUMPER_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isDiving(f)),

                // Boat Bumber typo aliases
                FINDINGS_BOAT_BUMBER: getSubFindings("boatbumper"),
                FINDINGS_BOATBUMBER: getSubFindings("boatbumper"),
                FINDINGS_BOAT_BUMBER_ABOVE: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOAT_BUMBER_UNDER: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOAT_BUMBER_ABOVE_WATER: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOAT_BUMBER_UNDERWATER: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOAT_BUMBER_TOP: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOAT_BUMBER_SUB: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOAT_BUMBER_ROV: getSubFindings("boatbumper_sub", isROV),
                FINDINGS_BOAT_BUMBER_DIVE: getSubFindings("boatbumper_sub", isDiving),
                FINDINGS_BOATBUMBER_ABOVE: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOATBUMBER_UNDER: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOATBUMBER_ABOVE_WATER: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOATBUMBER_UNDERWATER: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOATBUMBER_TOP: getSubFindings("boatbumper_top", isAboveWater),
                FINDINGS_BOATBUMBER_SUB: getSubFindings("boatbumper_sub", isUnderwater),
                FINDINGS_BOATBUMBER_ROV: getSubFindings("boatbumper_sub", isROV),
                FINDINGS_BOATBUMBER_DIVE: getSubFindings("boatbumper_sub", isDiving),
                HAS_FINDINGS_BOAT_BUMBER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper")),
                HAS_FINDINGS_BOATBUMBER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper")),
                HAS_FINDINGS_BOAT_BUMBER_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOAT_BUMBER_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOAT_BUMBER_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOAT_BUMBER_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOAT_BUMBER_TOP: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOAT_BUMBER_SUB: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOAT_BUMBER_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isROV(f)),
                HAS_FINDINGS_BOAT_BUMBER_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isDiving(f)),
                HAS_FINDINGS_BOATBUMBER_ABOVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOATBUMBER_UNDER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOATBUMBER_ABOVE_WATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOATBUMBER_UNDERWATER: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOATBUMBER_TOP: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_top") && isAboveWater(f)),
                HAS_FINDINGS_BOATBUMBER_SUB: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isUnderwater(f)),
                HAS_FINDINGS_BOATBUMBER_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isROV(f)),
                HAS_FINDINGS_BOATBUMBER_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "boatbumper_sub") && isDiving(f)),

                ANOMALIES_CP: getSubAnomalies("cp"),
                ANOMALIES_CP_ROV: getSubAnomalies("cp", isROV),
                ANOMALIES_CP_DIVE: getSubAnomalies("cp", isDiving),
                ANOMALIES_RCP: getSubAnomalies("cp", isROV),
                ANOMALIES_DCP: getSubAnomalies("cp", isDiving),
                HAS_ANOMALIES_CP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "cp")),
                HAS_ANOMALIES_CP_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "cp") && isROV(a)),
                HAS_ANOMALIES_CP_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "cp") && isDiving(a)),
                HAS_ANOMALIES_RCP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "cp") && isROV(a)),
                HAS_ANOMALIES_DCP: rawAnomalies.some((a: any) => isItemMatchingSection(a, "cp") && isDiving(a)),

                FINDINGS_CP: getSubFindings("cp"),
                FINDINGS_CP_ROV: getSubFindings("cp", isROV),
                FINDINGS_CP_DIVE: getSubFindings("cp", isDiving),
                FINDINGS_RCP: getSubFindings("cp", isROV),
                FINDINGS_DCP: getSubFindings("cp", isDiving),
                HAS_FINDINGS_CP: rawFindings.some((f: any) => isItemMatchingSection(f, "cp")),
                HAS_FINDINGS_CP_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "cp") && isROV(f)),
                HAS_FINDINGS_CP_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "cp") && isDiving(f)),

                ANOMALIES_FMD: getSubAnomalies("fmd"),
                ANOMALIES_FMD_ROV: getSubAnomalies("fmd", isROV),
                ANOMALIES_FMD_DIVE: getSubAnomalies("fmd", isDiving),
                ANOMALIES_RFMD: getSubAnomalies("fmd", isROV),
                ANOMALIES_DFMD: getSubAnomalies("fmd", isDiving),
                HAS_ANOMALIES_FMD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "fmd")),
                HAS_ANOMALIES_FMD_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "fmd") && isROV(a)),
                HAS_ANOMALIES_FMD_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "fmd") && isDiving(a)),
                HAS_ANOMALIES_RFMD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "fmd") && isROV(a)),
                HAS_ANOMALIES_DFMD: rawAnomalies.some((a: any) => isItemMatchingSection(a, "fmd") && isDiving(a)),

                FINDINGS_FMD: getSubFindings("fmd"),
                FINDINGS_FMD_ROV: getSubFindings("fmd", isROV),
                FINDINGS_FMD_DIVE: getSubFindings("fmd", isDiving),
                FINDINGS_RFMD: getSubFindings("fmd", isROV),
                FINDINGS_DFMD: getSubFindings("fmd", isDiving),
                HAS_FINDINGS_FMD: rawFindings.some((f: any) => isItemMatchingSection(f, "fmd")),
                HAS_FINDINGS_FMD_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "fmd") && isROV(f)),
                HAS_FINDINGS_FMD_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "fmd") && isDiving(f)),

                ANOMALIES_MGI: getSubAnomalies("mgi"),
                ANOMALIES_MGI_ROV: getSubAnomalies("mgi", isROV),
                ANOMALIES_MGI_DIVE: getSubAnomalies("mgi", isDiving),
                ANOMALIES_RMGI: getSubAnomalies("mgi", isROV),
                ANOMALIES_DMGI: getSubAnomalies("mgi", isDiving),
                HAS_ANOMALIES_MGI: rawAnomalies.some((a: any) => isItemMatchingSection(a, "mgi")),
                HAS_ANOMALIES_MGI_ROV: rawAnomalies.some((a: any) => isItemMatchingSection(a, "mgi") && isROV(a)),
                HAS_ANOMALIES_MGI_DIVE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "mgi") && isDiving(a)),
                HAS_ANOMALIES_RMGI: rawAnomalies.some((a: any) => isItemMatchingSection(a, "mgi") && isROV(a)),
                HAS_ANOMALIES_DMGI: rawAnomalies.some((a: any) => isItemMatchingSection(a, "mgi") && isDiving(a)),

                FINDINGS_MGI: getSubFindings("mgi"),
                FINDINGS_MGI_ROV: getSubFindings("mgi", isROV),
                FINDINGS_MGI_DIVE: getSubFindings("mgi", isDiving),
                FINDINGS_RMGI: getSubFindings("mgi", isROV),
                FINDINGS_DMGI: getSubFindings("mgi", isDiving),
                HAS_FINDINGS_MGI: rawFindings.some((f: any) => isItemMatchingSection(f, "mgi")),
                HAS_FINDINGS_MGI_ROV: rawFindings.some((f: any) => isItemMatchingSection(f, "mgi") && isROV(f)),
                HAS_FINDINGS_MGI_DIVE: rawFindings.some((f: any) => isItemMatchingSection(f, "mgi") && isDiving(f)),

                ANOMALIES_SCOUR: getSubAnomalies("scour"),
                HAS_ANOMALIES_SCOUR: rawAnomalies.some((a: any) => isItemMatchingSection(a, "scour")),
                FINDINGS_SCOUR: getSubFindings("scour"),
                HAS_FINDINGS_SCOUR: rawFindings.some((f: any) => isItemMatchingSection(f, "scour")),

                ANOMALIES_SEABED: getSubAnomalies("seabed"),
                HAS_ANOMALIES_SEABED: rawAnomalies.some((a: any) => isItemMatchingSection(a, "seabed")),
                FINDINGS_SEABED: getSubFindings("seabed"),
                HAS_FINDINGS_SEABED: rawFindings.some((f: any) => isItemMatchingSection(f, "seabed")),

                ANOMALIES_NODE: getSubAnomalies("node_cvi"),
                HAS_ANOMALIES_NODE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "node_cvi")),
                FINDINGS_NODE: getSubFindings("node_cvi"),
                HAS_FINDINGS_NODE: rawFindings.some((f: any) => isItemMatchingSection(f, "node_cvi")),

                ANOMALIES_SPLASHZONE: getSubAnomalies("splashzone"),
                HAS_ANOMALIES_SPLASHZONE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "splashzone")),
                FINDINGS_SPLASHZONE: getSubFindings("splashzone"),
                HAS_FINDINGS_SPLASHZONE: rawFindings.some((f: any) => isItemMatchingSection(f, "splashzone")),

                ANOMALIES_ANODE: getSubAnomalies("anode_gen"),
                HAS_ANOMALIES_ANODE: rawAnomalies.some((a: any) => isItemMatchingSection(a, "anode_gen") || isItemMatchingSection(a, "anode_sel")),
                FINDINGS_ANODE: getSubFindings("anode_gen"),
                HAS_FINDINGS_ANODE: rawFindings.some((f: any) => isItemMatchingSection(f, "anode_gen") || isItemMatchingSection(f, "anode_sel")),

                // ── Detailed Inspection Records / Table of Results per Sub-Section ──
                RECORDS_GVI: getSubRecords("gvi"),
                RECORDS_GVI_ROV: getSubRecords("gvi", isROV),
                RECORDS_GVI_DIVE: getSubRecords("gvi", isDiving),
                HAS_RECORDS_GVI: allRecords.some((r: any) => isItemMatchingSection(r, "gvi")),
                HAS_RECORDS_GVI_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "gvi") && isROV(r)),
                HAS_RECORDS_GVI_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "gvi") && isDiving(r)),
                
                RECORDS_CP_ROV: getSubRecords("cp", isROV),
                RECORDS_CP_DIVE: getSubRecords("cp", isDiving),
                HAS_RECORDS_CP_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "cp") && isROV(r)),
                HAS_RECORDS_CP_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "cp") && isDiving(r)),

                RECORDS_FMD: getSubRecords("fmd"),
                RECORDS_FMD_ROV: getSubRecords("fmd", isROV),
                RECORDS_FMD_DIVE: getSubRecords("fmd", isDiving),
                HAS_RECORDS_FMD: allRecords.some((r: any) => isItemMatchingSection(r, "fmd")),
                HAS_RECORDS_FMD_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "fmd") && isROV(r)),
                HAS_RECORDS_FMD_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "fmd") && isDiving(r)),

                RECORDS_CAISSON: getSubRecords("caisson"),
                RECORDS_CAISSON_ROV: getSubRecords("caisson", isROV),
                RECORDS_CAISSON_DIVE: getSubRecords("caisson", isDiving),
                RECORDS_CAISSON_ABOVE_WATER: getSubRecords("caisson", isAboveWater),
                RECORDS_CAISSON_UNDERWATER: getSubRecords("caisson", isUnderwater),
                HAS_RECORDS_CAISSON: allRecords.some((r: any) => isItemMatchingSection(r, "caisson")),
                HAS_RECORDS_CAISSON_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "caisson") && isROV(r)),
                HAS_RECORDS_CAISSON_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "caisson") && isDiving(r)),

                RECORDS_CAISSON_GUARD: getSubRecords("caissonguard"),
                RECORDS_CAISSONGUARD: getSubRecords("caissonguard"),
                RECORDS_CAISSON_GUARD_ABOVE: getSubRecords("caissonguard_top", isAboveWater),
                RECORDS_CAISSON_GUARD_UNDER: getSubRecords("caissonguard_sub", isUnderwater),
                RECORDS_CAISSON_GUARD_ABOVE_WATER: getSubRecords("caissonguard_top", isAboveWater),
                RECORDS_CAISSON_GUARD_UNDERWATER: getSubRecords("caissonguard_sub", isUnderwater),
                RECORDS_CAISSON_GUARD_TOP: getSubRecords("caissonguard_top", isAboveWater),
                RECORDS_CAISSON_GUARD_SUB: getSubRecords("caissonguard_sub", isUnderwater),
                RECORDS_CAISSON_GUARD_ROV: getSubRecords("caissonguard_sub", isROV),
                RECORDS_CAISSON_GUARD_DIVE: getSubRecords("caissonguard_sub", isDiving),
                RECORDS_CAISSONGUARD_ABOVE: getSubRecords("caissonguard_top", isAboveWater),
                RECORDS_CAISSONGUARD_UNDER: getSubRecords("caissonguard_sub", isUnderwater),
                RECORDS_CAISSONGUARD_ABOVE_WATER: getSubRecords("caissonguard_top", isAboveWater),
                RECORDS_CAISSONGUARD_UNDERWATER: getSubRecords("caissonguard_sub", isUnderwater),
                RECORDS_CAISSONGUARD_TOP: getSubRecords("caissonguard_top", isAboveWater),
                RECORDS_CAISSONGUARD_SUB: getSubRecords("caissonguard_sub", isUnderwater),
                RECORDS_CAISSONGUARD_ROV: getSubRecords("caissonguard_sub", isROV),
                RECORDS_CAISSONGUARD_DIVE: getSubRecords("caissonguard_sub", isDiving),
                HAS_RECORDS_CAISSON_GUARD: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard")),
                HAS_RECORDS_CAISSONGUARD: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard")),
                HAS_RECORDS_CAISSON_GUARD_ABOVE: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_top") && isAboveWater(r)),
                HAS_RECORDS_CAISSON_GUARD_UNDER: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CAISSON_GUARD_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_top") && isAboveWater(r)),
                HAS_RECORDS_CAISSON_GUARD_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CAISSON_GUARD_TOP: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_top") && isAboveWater(r)),
                HAS_RECORDS_CAISSON_GUARD_SUB: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CAISSON_GUARD_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isROV(r)),
                HAS_RECORDS_CAISSON_GUARD_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isDiving(r)),
                HAS_RECORDS_CAISSONGUARD_ABOVE: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_top") && isAboveWater(r)),
                HAS_RECORDS_CAISSONGUARD_UNDER: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CAISSONGUARD_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_top") && isAboveWater(r)),
                HAS_RECORDS_CAISSONGUARD_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CAISSONGUARD_TOP: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_top") && isAboveWater(r)),
                HAS_RECORDS_CAISSONGUARD_SUB: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CAISSONGUARD_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isROV(r)),
                HAS_RECORDS_CAISSONGUARD_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "caissonguard_sub") && isDiving(r)),

                RECORDS_BOATLANDING_ABOVE_WATER: getSubRecords("boatlanding_top", isAboveWater),
                RECORDS_BOATLANDING_UNDERWATER: getSubRecords("boatlanding_sub", isUnderwater),
                RECORDS_BOATLANDING_ROV: getSubRecords("boatlanding_sub", isROV),
                RECORDS_BOATLANDING_DIVE: getSubRecords("boatlanding_sub", isDiving),
                HAS_RECORDS_BOATLANDING_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatlanding_top") && isAboveWater(r)),
                HAS_RECORDS_BOATLANDING_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatlanding_sub") && isUnderwater(r)),
                HAS_RECORDS_BOATLANDING_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "boatlanding_sub") && isROV(r)),
                HAS_RECORDS_BOATLANDING_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "boatlanding_sub") && isDiving(r)),

                RECORDS_BOAT_BUMPER: getSubRecords("boatbumper"),
                RECORDS_BOATBUMPER: getSubRecords("boatbumper"),
                RECORDS_BOAT_BUMPER_ABOVE: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOAT_BUMPER_UNDER: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOAT_BUMPER_ABOVE_WATER: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOAT_BUMPER_UNDERWATER: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOAT_BUMPER_TOP: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOAT_BUMPER_SUB: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOAT_BUMPER_ROV: getSubRecords("boatbumper_sub", isROV),
                RECORDS_BOAT_BUMPER_DIVE: getSubRecords("boatbumper_sub", isDiving),
                RECORDS_BOATBUMPER_ABOVE: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOATBUMPER_UNDER: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOATBUMPER_ABOVE_WATER: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOATBUMPER_UNDERWATER: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOATBUMPER_TOP: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOATBUMPER_SUB: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOATBUMPER_ROV: getSubRecords("boatbumper_sub", isROV),
                RECORDS_BOATBUMPER_DIVE: getSubRecords("boatbumper_sub", isDiving),
                HAS_RECORDS_BOAT_BUMPER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper")),
                HAS_RECORDS_BOATBUMPER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper")),
                HAS_RECORDS_BOAT_BUMPER_ABOVE: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOAT_BUMPER_UNDER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOAT_BUMPER_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOAT_BUMPER_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOAT_BUMPER_TOP: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOAT_BUMPER_SUB: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOAT_BUMPER_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isROV(r)),
                HAS_RECORDS_BOAT_BUMPER_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isDiving(r)),
                HAS_RECORDS_BOATBUMPER_ABOVE: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOATBUMPER_UNDER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOATBUMPER_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOATBUMPER_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOATBUMPER_TOP: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOATBUMPER_SUB: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOATBUMPER_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isROV(r)),
                HAS_RECORDS_BOATBUMPER_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isDiving(r)),

                // Boat Bumber typo aliases
                RECORDS_BOAT_BUMBER: getSubRecords("boatbumper"),
                RECORDS_BOATBUMBER: getSubRecords("boatbumper"),
                RECORDS_BOAT_BUMBER_ABOVE: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOAT_BUMBER_UNDER: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOAT_BUMBER_ABOVE_WATER: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOAT_BUMBER_UNDERWATER: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOAT_BUMBER_TOP: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOAT_BUMBER_SUB: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOAT_BUMBER_ROV: getSubRecords("boatbumper_sub", isROV),
                RECORDS_BOAT_BUMBER_DIVE: getSubRecords("boatbumper_sub", isDiving),
                RECORDS_BOATBUMBER_ABOVE: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOATBUMBER_UNDER: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOATBUMBER_ABOVE_WATER: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOATBUMBER_UNDERWATER: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOATBUMBER_TOP: getSubRecords("boatbumper_top", isAboveWater),
                RECORDS_BOATBUMBER_SUB: getSubRecords("boatbumper_sub", isUnderwater),
                RECORDS_BOATBUMBER_ROV: getSubRecords("boatbumper_sub", isROV),
                RECORDS_BOATBUMBER_DIVE: getSubRecords("boatbumper_sub", isDiving),
                HAS_RECORDS_BOAT_BUMBER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper")),
                HAS_RECORDS_BOATBUMBER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper")),
                HAS_RECORDS_BOAT_BUMBER_ABOVE: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOAT_BUMBER_UNDER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOAT_BUMBER_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOAT_BUMBER_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOAT_BUMBER_TOP: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOAT_BUMBER_SUB: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOAT_BUMBER_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isROV(r)),
                HAS_RECORDS_BOAT_BUMBER_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isDiving(r)),
                HAS_RECORDS_BOATBUMBER_ABOVE: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOATBUMBER_UNDER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOATBUMBER_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOATBUMBER_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOATBUMBER_TOP: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_top") && isAboveWater(r)),
                HAS_RECORDS_BOATBUMBER_SUB: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isUnderwater(r)),
                HAS_RECORDS_BOATBUMBER_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isROV(r)),
                HAS_RECORDS_BOATBUMBER_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "boatbumper_sub") && isDiving(r)),

                RECORDS_RISERGUARD_ABOVE_WATER: getSubRecords("riserguard_top", isAboveWater),
                RECORDS_RISERGUARD_UNDERWATER: getSubRecords("riserguard_sub", isUnderwater),
                RECORDS_RISERGUARD_ROV: getSubRecords("riserguard_sub", isROV),
                RECORDS_RISERGUARD_DIVE: getSubRecords("riserguard_sub", isDiving),
                HAS_RECORDS_RISERGUARD_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "riserguard_top") && isAboveWater(r)),
                HAS_RECORDS_RISERGUARD_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "riserguard_sub") && isUnderwater(r)),
                HAS_RECORDS_RISERGUARD_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "riserguard_sub") && isROV(r)),
                HAS_RECORDS_RISERGUARD_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "riserguard_sub") && isDiving(r)),

                RECORDS_CONDUCTOR_ABOVE_WATER: getSubRecords("conductor_top", isAboveWater),
                RECORDS_CONDUCTOR_UNDERWATER: getSubRecords("conductor_sub", isUnderwater),
                RECORDS_CONDUCTOR_ROV: getSubRecords("conductor_sub", (r) => isUnderwater(r) && isROV(r)),
                RECORDS_CONDUCTOR_DIVE: getSubRecords("conductor_sub", (r) => isUnderwater(r) && isDiving(r)),
                HAS_RECORDS_CONDUCTOR_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "conductor_top") && isAboveWater(r)),
                HAS_RECORDS_CONDUCTOR_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "conductor_sub") && isUnderwater(r) && isROV(r)),
                HAS_RECORDS_CONDUCTOR_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "conductor_sub") && isUnderwater(r) && isDiving(r)),

                RECORDS_CONDUCTOR_GUARD: getSubRecords("conductorguard"),
                RECORDS_CONDUCTORGUARD: getSubRecords("conductorguard"),
                RECORDS_CONDUCTOR_GUARD_ABOVE: getSubRecords("conductorguard_top", isAboveWater),
                RECORDS_CONDUCTOR_GUARD_UNDER: getSubRecords("conductorguard_sub", isUnderwater),
                RECORDS_CONDUCTOR_GUARD_ABOVE_WATER: getSubRecords("conductorguard_top", isAboveWater),
                RECORDS_CONDUCTOR_GUARD_UNDERWATER: getSubRecords("conductorguard_sub", isUnderwater),
                RECORDS_CONDUCTOR_GUARD_TOP: getSubRecords("conductorguard_top", isAboveWater),
                RECORDS_CONDUCTOR_GUARD_SUB: getSubRecords("conductorguard_sub", isUnderwater),
                RECORDS_CONDUCTOR_GUARD_ROV: getSubRecords("conductorguard_sub", isROV),
                RECORDS_CONDUCTOR_GUARD_DIVE: getSubRecords("conductorguard_sub", isDiving),
                RECORDS_CONDUCTORGUARD_ABOVE: getSubRecords("conductorguard_top", isAboveWater),
                RECORDS_CONDUCTORGUARD_UNDER: getSubRecords("conductorguard_sub", isUnderwater),
                RECORDS_CONDUCTORGUARD_ABOVE_WATER: getSubRecords("conductorguard_top", isAboveWater),
                RECORDS_CONDUCTORGUARD_UNDERWATER: getSubRecords("conductorguard_sub", isUnderwater),
                RECORDS_CONDUCTORGUARD_TOP: getSubRecords("conductorguard_top", isAboveWater),
                RECORDS_CONDUCTORGUARD_SUB: getSubRecords("conductorguard_sub", isUnderwater),
                RECORDS_CONDUCTORGUARD_ROV: getSubRecords("conductorguard_sub", isROV),
                RECORDS_CONDUCTORGUARD_DIVE: getSubRecords("conductorguard_sub", isDiving),
                HAS_RECORDS_CONDUCTOR_GUARD: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard")),
                HAS_RECORDS_CONDUCTORGUARD: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard")),
                HAS_RECORDS_CONDUCTOR_GUARD_ABOVE: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_top") && isAboveWater(r)),
                HAS_RECORDS_CONDUCTOR_GUARD_UNDER: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CONDUCTOR_GUARD_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_top") && isAboveWater(r)),
                HAS_RECORDS_CONDUCTOR_GUARD_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CONDUCTOR_GUARD_TOP: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_top") && isAboveWater(r)),
                HAS_RECORDS_CONDUCTOR_GUARD_SUB: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CONDUCTOR_GUARD_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isROV(r)),
                HAS_RECORDS_CONDUCTOR_GUARD_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isDiving(r)),
                HAS_RECORDS_CONDUCTORGUARD_ABOVE: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_top") && isAboveWater(r)),
                HAS_RECORDS_CONDUCTORGUARD_UNDER: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CONDUCTORGUARD_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_top") && isAboveWater(r)),
                HAS_RECORDS_CONDUCTORGUARD_UNDERWATER: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CONDUCTORGUARD_TOP: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_top") && isAboveWater(r)),
                HAS_RECORDS_CONDUCTORGUARD_SUB: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isUnderwater(r)),
                HAS_RECORDS_CONDUCTORGUARD_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isROV(r)),
                HAS_RECORDS_CONDUCTORGUARD_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "conductorguard_sub") && isDiving(r)),

                RECORDS_RISER_ABOVE_WATER: getSubRecords("riser", isAboveWater),
                RECORDS_RISER_UNDERWATER: getSubRecords("riser", isUnderwater),
                RECORDS_RISER_ROV: getSubRecords("riser", isROV),
                RECORDS_RISER_DIVE: getSubRecords("riser", isDiving),
                HAS_RECORDS_RISER_ABOVE_WATER: allRecords.some((r: any) => isItemMatchingSection(r, "riser") && isAboveWater(r)),
                HAS_RECORDS_RISER_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "riser") && isROV(r)),
                HAS_RECORDS_RISER_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "riser") && isDiving(r)),

                RECORDS_SPLASHZONE: getSubRecords("splashzone"),
                HAS_RECORDS_SPLASHZONE: allRecords.some((r: any) => isItemMatchingSection(r, "splashzone")),
                RECORDS_ANODE_GEN: getSubRecords("anode_gen"),
                HAS_RECORDS_ANODE_GEN: allRecords.some((r: any) => isItemMatchingSection(r, "anode_gen")),
                RECORDS_ANODE_SEL: getSubRecords("anode_sel"),
                HAS_RECORDS_ANODE_SEL: allRecords.some((r: any) => isItemMatchingSection(r, "anode_sel")),

                RECORDS_MGI_DIVE: getSubRecords("mgi", isDiving),
                RECORDS_MGI_ROV: getSubRecords("mgi", isROV),
                HAS_RECORDS_MGI_DIVE: allRecords.some((r: any) => isItemMatchingSection(r, "mgi") && isDiving(r)),
                HAS_RECORDS_MGI_ROV: allRecords.some((r: any) => isItemMatchingSection(r, "mgi") && isROV(r)),

                RECORDS_SCOUR: getSubRecords("scour"),
                HAS_RECORDS_SCOUR: allRecords.some((r: any) => isItemMatchingSection(r, "scour")),
                RECORDS_DEBRIS: getSubRecords("seabed"),
                HAS_RECORDS_DEBRIS: allRecords.some((r: any) => isItemMatchingSection(r, "seabed")),
                RECORDS_SEABED: getSubRecords("seabed"),
                HAS_RECORDS_SEABED: allRecords.some((r: any) => isItemMatchingSection(r, "seabed")),

                FINDINGS: rawFindings,
                CP_RECORDS: insightData?.data?.cp_items || [],
                FMD_RECORDS: insightData?.data?.fmd_items || [],
                MGI_RECORDS: insightData?.data?.mgi_items || [],
                STATS: insightData?.data?.records || {},
                SOW_SUMMARY: sowSummaryRows,
                sow_summary: sowSummaryRows,
                SOW_STATUS: sowSummaryRows,
                sow_status: sowSummaryRows,
                HAS_SOW_SUMMARY: sowSummaryRows.length > 0,
                has_sow_summary: sowSummaryRows.length > 0,

                // ── Mapped Data from Inspection Records ──────────────
                ...mappedData,

                // ── Incomplete Scope & Outstanding Tasks (Protected from mappedData overrides) ──
                INCOMPLETE_RECORDS: incompleteRecords,
                incomplete_records: incompleteRecords,
                INCOMPLETE: incompleteRecords,
                incomplete: incompleteRecords,
                INCOMPLETE_ROV: incompleteRecords.filter(isROV).map((r: any, i: number) => ({ ...r, no: i + 1, NO: i + 1, id: i + 1, ID: i + 1 })),
                incomplete_rov: incompleteRecords.filter(isROV).map((r: any, i: number) => ({ ...r, no: i + 1, NO: i + 1, id: i + 1, ID: i + 1 })),
                INCOMPLETE_DIVE: incompleteRecords.filter(isDiving).map((r: any, i: number) => ({ ...r, no: i + 1, NO: i + 1, id: i + 1, ID: i + 1 })),
                incomplete_dive: incompleteRecords.filter(isDiving).map((r: any, i: number) => ({ ...r, no: i + 1, NO: i + 1, id: i + 1, ID: i + 1 })),
                HAS_INCOMPLETE_RECORDS: incompleteRecords.length > 0,
                has_incomplete_records: incompleteRecords.length > 0,
                NO_INCOMPLETE_RECORDS: incompleteRecords.length === 0,
                no_incomplete_records: incompleteRecords.length === 0,
                HAS_INCOMPLETE_ROV: incompleteRecords.some(isROV),
                has_incomplete_rov: incompleteRecords.some(isROV),
                HAS_INCOMPLETE_DIVE: incompleteRecords.some(isDiving),
                has_incomplete_dive: incompleteRecords.some(isDiving),
                IS_INCOMPLETE: incompleteRecords.length > 0,
                is_incomplete: incompleteRecords.length > 0,
                HAS_INCOMPLETE: incompleteRecords.length > 0,
                has_incomplete: incompleteRecords.length > 0,
                NO_INCOMPLETE: incompleteRecords.length === 0,
                no_incomplete: incompleteRecords.length === 0,
            };

            // Automatically generate dynamically filtered lists inside reportData for type codes & defect codes
            rawAnomalies.forEach((item: any) => {
                const typeCode = String(item.inspection_type_code || "").trim().toUpperCase();
                if (typeCode) {
                    const key = `ANOMALIES_${typeCode}`;
                    if (!reportData[key]) {
                        reportData[key] = getFilteredAnomalies((x: any) => 
                            String(x.inspection_type_code || "").trim().toUpperCase() === typeCode
                        );
                    }
                }

                const defCode = String(item.defectCode || "").trim().toUpperCase().replace(/\s+/g, '_');
                if (defCode) {
                    const key = `ANOMALIES_CODE_${defCode}`;
                    if (!reportData[key]) {
                        reportData[key] = getFilteredAnomalies((x: any) => 
                            String(x.defectCode || "").trim().toUpperCase().replace(/\s+/g, '_') === defCode
                        );
                    }
                }
            });

            // Bind section variables for direct template access outside loop
            finalEnrichedSections.forEach((sec, idx) => {
                const uId = sec.id.toUpperCase();
                reportData[`SECTION_${uId}_CONTENT`] = sec.content;
                reportData[`SECTION_${uId}_XML`] = sec.content;
                reportData[`SECTION_${uId}`] = sec.content;
                reportData[`SECTION_${idx + 1}_CONTENT`] = sec.content;
                reportData[`SECTION_${idx + 1}_XML`] = sec.content;
                reportData[`SECTION_${idx + 1}`] = sec.content;
            });

            setExportProgress(prev => ({
                ...prev,
                percent: 79,
                status: "Compiling executive summary tables, metrics, and loop bindings...",
                detail: "Finalizing data structures for Word template"
            }));


            if (signal.aborted) throw new DOMException("Aborted", "AbortError");
            await generateTemplateReport({
                templateUrl: template.storage_path,
                preloadedTemplate: preloadedTemplateBuffer || undefined,
                data: reportData,
                fileName: `${str?.str_name || "Structure"}_Executive_Summary_${reportType}.docx`,
                logoUrl: companySettings?.data?.logo_url,
                contractorLogoUrl: activeContractor?.logo_url,
                embeddedImages: docxEmbeddedImages,
                signal,
                onProgress: (percent, statusText) => {
                    let detail = "Preparing final Word document";
                    if (percent >= 80 && percent < 93) {
                        detail = "Embedding media, photos & sub-report pages";
                    } else if (percent >= 93 && percent < 98) {
                        detail = "Compiling document layout & tables";
                    } else if (percent >= 98) {
                        detail = "Compressing archive & initiating download";
                    }
                    setExportProgress(prev => ({
                        ...prev,
                        percent,
                        status: statusText,
                        detail
                    }));
                },
            });

            setExportProgress(prev => ({
                ...prev,
                percent: 100,
                status: "Report generated successfully!",
            }));

            setTimeout(() => {
                setExportProgress(prev => ({ ...prev, isOpen: false }));
            }, 800);

            toast.success("Report generated successfully");
        } catch (error: any) {
            if (error?.name === "AbortError" || signal.aborted || String(error?.message || "").includes("AbortError") || String(error?.message || "").includes("cancelled")) {
                console.log("[ExecutiveSummary] Generation stopped immediately by user.");
                setExportProgress(prev => ({ ...prev, isOpen: false }));
                toast.info("Report generation stopped immediately.");
            } else {
                console.error("Export error:", error);
                setExportProgress(prev => ({ ...prev, isOpen: false }));
                toast.error(error.message || "Error generating report");
            }
        } finally {
            setIsGenerating(false);
            exportAbortControllerRef.current = null;
            if (reportData && typeof reportData === "object") {
                for (const k of Object.keys(reportData)) {
                    delete reportData[k];
                }
            }
            if (mappedData && typeof mappedData === "object") {
                for (const k of Object.keys(mappedData)) {
                    delete mappedData[k];
                }
            }
            preloadedTemplateBuffer = null;
            allRecords = [];
            structureVisuals = [];
            reportData = {};
            mappedData = {};
        }
    };

    const handleAutoPopulate = () => {
        if (!insightData?.data) {
            toast.error("No inspection data available for auto-population");
            return;
        }

        const data = insightData.data;
        const evalResult = evaluateActiveCondition(activeSectionId, insightData);
        
        // Evaluate condition for the active section
        let selectedTemplateText = "";
        
        if (existingRules && existingRules[evalResult.conditionKey]) {
            selectedTemplateText = existingRules[evalResult.conditionKey];
        } else if (existingRules) {
            // Helper to check if a component type exists in the SOW
            const isComponentTypeRegistered = (codes: string[]) => {
                if (!data.componentSummary) return false;
                return Object.keys(data.componentSummary).some(compType => 
                    codes.some(c => compType.toUpperCase().includes(c.toUpperCase()))
                );
            };

            // Map sectionId to component codes
            const sectionComponentCodes: Record<string, string[]> = {
                cp: ["Anode", "Cathodic Protection", "AN", "CP"],
                fmd: ["Member", "Leg", "MB", "LG", "FMD"],
                mgi: ["Leg", "Member", "LG", "MB", "MGI", "Marine Growth"],
                scour: ["Pile", "Leg", "Scour", "SC"],
                gvi: ["Leg", "Member", "Riser", "Conductor", "Caisson", "Boat Landing", "Riser Guard"],
                riser: ["Riser", "RS"],
                conductor: ["Conductor", "CD"],
                caisson: ["Caisson", "CA"],
                boatlanding: ["Boat Landing", "BL"],
                riserguard: ["Riser Guard", "RG"]
            };

            const targetCodes = sectionComponentCodes[activeSectionId];
            const isRegistered = !targetCodes || isComponentTypeRegistered(targetCodes);

            // Determine condition
            if (!isRegistered) {
                selectedTemplateText = existingRules.cond_not_registered || "";
            } else {
                // Determine inspection count specific to section
                let sectionRecordsCount = 0;
                let sectionAnomaliesCount = 0;
                
                if (activeSectionId === "cp") {
                    sectionRecordsCount = data.cp?.totalCount || 0;
                    sectionAnomaliesCount = data.anomalies?.items?.filter((itm: any) => itm.description?.toLowerCase().includes("cp") || itm.ref?.toLowerCase().includes("cp")).length || 0;
                } else if (activeSectionId === "fmd") {
                    sectionRecordsCount = data.fmd?.total || 0;
                    sectionAnomaliesCount = data.anomalies?.items?.filter((itm: any) => itm.description?.toLowerCase().includes("fmd") || itm.description?.toLowerCase().includes("flood")).length || 0;
                } else if (activeSectionId === "mgi") {
                    sectionRecordsCount = data.mgi?.total || 0;
                    sectionAnomaliesCount = data.mgi?.anomaliesCount || 0;
                } else if (activeSectionId === "scour") {
                    sectionRecordsCount = data.scour?.total || 0;
                    sectionAnomaliesCount = data.anomalies?.items?.filter((itm: any) => itm.description?.toLowerCase().includes("scour") || itm.description?.toLowerCase().includes("burial")).length || 0;
                } else {
                    // Generic fallback: check if any records exist in the category
                    sectionRecordsCount = data.records?.total || 0;
                    sectionAnomaliesCount = data.anomalies?.total || 0;
                }

                if (sectionRecordsCount === 0) {
                    selectedTemplateText = existingRules.cond_no_inspection || "";
                } else if (sectionAnomaliesCount > 0) {
                    selectedTemplateText = existingRules.cond_has_anomaly || "";
                } else {
                    selectedTemplateText = existingRules.cond_has_data || "";
                }
            }
        }

        // If no custom template text matched/existed, fall back to default builder logic
        let wording = selectedTemplateText;
        if (!wording) {
            switch(activeSectionId) {
                case "intro":
                    const jp = jobpacks.find((j:any) => j.id.toString() === selections.jobpackId);
                    const str = structures.find((s:any) => s.id.toString() === selections.structureId);
                    wording = `This Executive Summary provides a comprehensive overview of the structural integrity inspection conducted for ${str?.str_name || 'the platform'} under Job Pack ${jp?.name || selections.jobpackId}. The scope of work was defined in SOW Report ${selections.sowReportNo}.`;
                    break;
                case "cp":
                    if (data.cp) {
                        const { minVal, maxVal, totalCount } = data.cp;
                        wording = `The Cathodic Potential (CP) survey was successfully conducted, with a total of ${totalCount} readings recorded. The measured potentials ranged from ${minVal || 'N/A'} mV to ${maxVal || 'N/A'} mV. Overall, the protection levels are [within/outside] acceptable criteria.`;
                    }
                    break;
                case "fmd":
                    if (data.fmd) {
                        const { total, conditions } = data.fmd;
                        wording = `Flooded Member Detection (FMD) was performed on ${total} members. Results identified ${conditions.flooded || 0} flooded members and ${conditions.dry || 0} dry members. ${conditions.inconclusive || 0} members returned inconclusive results.`;
                    }
                    break;
                case "mgi":
                    if (data.mgi) {
                        wording = `Marine Growth Inspection (MGI) was conducted across the structure. The maximum thickness recorded was ${data.mgi.max} mm, with an overall average of ${Math.round(data.mgi.avg)} mm. These values remain [within/above] the design thresholds.`;
                    }
                    break;
                case "scour":
                    if (data.scour) {
                        wording = `The Base Level / Scour Survey identified ${data.scour.exposed} exposed piles. The minimum burial recorded was ${data.scour.minBurial}%. Further monitoring is [recommended/not required].`;
                    }
                    break;
                case "anomaly_finding":
                    if (data.anomalies) {
                        const { total, open, byPriority } = data.anomalies;
                        wording = `A total of ${total} structural anomalies were tracked during this period. Currently, ${open} anomalies remain open. The breakdown by priority includes ${byPriority.P1 || 0} P1, ${byPriority.P2 || 0} P2, and ${byPriority.P3 || 0} P3 anomalies.`;
                    }
                    break;
                case "incomplete":
                    if (data.sow) {
                        const { incomplete, pending } = data.sow;
                        wording = `The current inspection scope has ${incomplete} items marked as incomplete and ${pending} items pending. These items are scheduled for follow-up in the next mobilization.`;
                    }
                    break;
                default:
                    wording = `The ${activeSection?.title} was completed successfully. Findings indicate that the structural components are in [Good/Fair/Poor] condition.`;
            }
        }

        // Apply variable databank replacements
        const jp = jobpacks.find((j:any) => j.id.toString() === selections.jobpackId);
        const str = structures.find((s:any) => s.id.toString() === selections.structureId);
        
        // Format dates cleanly
        const formatDateStr = (dStr: any) => {
            if (!dStr) return "N/A";
            return new Date(dStr).toLocaleDateString("en-GB");
        };

        const clientName = companySettings?.data?.company_name || jp?.metadata?.contrac || "[CLIENT]";
        const clientShort = (() => {
            const customShort = companySettings?.data?.client_short || companySettings?.data?.storage_config?.client_short;
            if (customShort && String(customShort).trim()) {
                return String(customShort).trim();
            }
            const clientName = companySettings?.data?.company_name;
            if (!clientName) return "[CLIENT_SHORT]";
            const matched = contractors.find((c: any) => 
                String(c.lib_desc || "").toLowerCase().replace(/[^a-z0-9]/g, "") === 
                String(clientName).toLowerCase().replace(/[^a-z0-9]/g, "")
            );
            if (matched) return matched.lib_id || "[CLIENT_SHORT]";
            const partialMatch = contractors.find((c: any) => 
                String(c.lib_desc || "").toLowerCase().includes(String(clientName).toLowerCase()) ||
                String(clientName).toLowerCase().includes(String(c.lib_desc || "").toLowerCase())
            );
            return partialMatch?.lib_id || "[CLIENT_SHORT]";
        })();
        const contractorName = jp?.metadata?.contrac || "[CONTRACTOR]";
        const contractorShort = jp?.metadata?.contrac || "[CONTRACTOR_SHORT]";
        const fieldName = str?.field_name || "[FIELD_NAME]";
        
        const getTodayShort = () => {
            const d = new Date();
            const day = String(d.getDate()).padStart(2, '0');
            const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
            return `${day}-${months[d.getMonth()]}-${d.getFullYear()}`;
        };

        const vars: Record<string, string> = {
            "{{PLATFORM}}": str?.str_name || "[PLATFORM]",
            "{{PLATFORM_TITLE}}": str?.str_name || "[PLATFORM]",
            "{{PLATFORM_NAME}}": str?.str_name || "[PLATFORM]",
            "{{JOB_PACK}}": jp?.name || "[JOB_PACK]",
            "{{JOB_PACK_NAME}}": jp?.name || "[JOB_PACK]",
            "{{REPORT_NO}}": selections.sowReportNo || "[REPORT_NO]",
            "{{SOW_REPORT_NO}}": selections.sowReportNo || "[REPORT_NO]",
            "{{CLIENT}}": clientName,
            "{{CLIENT_NAME}}": clientName,
            "{{CLIENT_NAME_UPPER}}": clientName.toUpperCase(),
            "{{CLIENT_SHORT}}": clientShort,
            "{{CLIENT_SHORT_UPPER}}": clientShort.toUpperCase(),
            "{{FIELD_NAME}}": fieldName,
            "{{OIL_FIELD}}": fieldName,
            "{{OIL_FIELD_NAME}}": fieldName,
            "{{CONTRACTOR}}": contractorName,
            "{{CONTRACTOR_NAME}}": contractorName,
            "{{CONTRACTOR_NAME_UPPER}}": contractorName.toUpperCase(),
            "{{CONTRACTOR_SHORT}}": contractorShort,
            "{{CONTRACTOR_SHORT_UPPER}}": contractorShort.toUpperCase(),
            "{{VESSEL_NAME}}": jp?.metadata?.vessel || "NONE",
            "{{START_DATE}}": formatDateStr(jp?.metadata?.istart || jp?.start_date),
            "{{INSP_START_DATE}}": formatDateStr(data.records?.startDate || jp?.metadata?.istart || jp?.start_date),
            "{{END_DATE}}": formatDateStr(jp?.metadata?.iend || jp?.end_date),
            "{{INSP_END_DATE}}": formatDateStr(data.records?.endDate || jp?.metadata?.iend || jp?.end_date),
            "{{DATE}}": new Date().toLocaleDateString("en-GB"),
            "{{TODAY_SHORT}}": getTodayShort(),
            "{{TOTAL_ANOMALIES}}": String(data.anomalies?.total || 0),
            "{{OPEN_ANOMALIES}}": String(data.anomalies?.open || 0),
            "{{P1_ANOMALIES}}": String(data.anomalies?.byPriority?.P1 || 0),
            "{{P2_ANOMALIES}}": String(data.anomalies?.byPriority?.P2 || 0),
            "{{P3_ANOMALIES}}": String(data.anomalies?.byPriority?.P3 || 0),
            "{{CP_MIN}}": data.cp?.minVal != null ? `${data.cp.minVal} mV` : "N/A",
            "{{CP_MAX}}": data.cp?.maxVal != null ? `${data.cp.maxVal} mV` : "N/A",
            "{{MGI_MIN}}": data.mgi?.min != null ? `${data.mgi.min} mm` : "0 mm",
            "{{MGI_MIN_COMP}}": data.mgi?.minComp || "N/A",
            "{{MGI_MAX}}": data.mgi?.max != null ? `${data.mgi.max} mm` : "0 mm",
            "{{MGI_MAX_COMP}}": data.mgi?.maxComp || "N/A",
            "{{MGI_HARD_MIN_PCT}}": data.mgi?.hardMinPct != null ? `${data.mgi.hardMinPct}%` : "0%",
            "{{MGI_HARD_MIN_PCT_COMP}}": data.mgi?.hardMinPctComp || "N/A",
            "{{MGI_HARD_MAX_PCT}}": data.mgi?.hardMaxPct != null ? `${data.mgi.hardMaxPct}%` : "0%",
            "{{MGI_HARD_MAX_PCT_COMP}}": data.mgi?.hardMaxPctComp || "N/A",
            "{{MGI_SOFT_MIN_PCT}}": data.mgi?.softMinPct != null ? `${data.mgi.softMinPct}%` : "0%",
            "{{MGI_SOFT_MIN_PCT_COMP}}": data.mgi?.softMinPctComp || "N/A",
            "{{MGI_SOFT_MAX_PCT}}": data.mgi?.softMaxPct != null ? `${data.mgi.softMaxPct}%` : "0%",
            "{{MGI_SOFT_MAX_PCT_COMP}}": data.mgi?.softMaxPctComp || "N/A",
            "{{SCOUR_MAX_DEPTH}}": data.scour?.maxDepth != null ? `${data.scour.maxDepth} m` : "0 m",
            "{{SCOUR_MAX_LEG}}": data.scour?.maxDepthLocation || data.scour?.maxDepthLeg || "N/A",
            "{{SCOUR_MAX_LOCATION}}": data.scour?.maxDepthLocation || data.scour?.maxDepthLeg || "N/A",
            "{{SCOUR_MAX_FACE}}": data.scour?.maxDepthFace || "N/A",
            "{{SCOUR_MAX_QID}}": data.scour?.maxDepthQid || "N/A",
            "{{SCOUR_EXPOSED_LOCATIONS}}": data.scour?.exposedLocationsStr || "None",
            "{{MGI_ANOMALIES}}": String(data.mgi?.anomaliesCount || 0)
        };

        // Inject Custom Variables
        Object.entries(customVariables).forEach(([k, v]) => {
            vars[`{{${k.toUpperCase()}}}`] = String(v);
        });

        // Replace all placeholders
        let finalWording = wording;
        Object.entries(vars).forEach(([k, v]) => {
            finalWording = finalWording.replaceAll(k, v);
        });

        setSectionsData(prev => ({ ...prev, [activeSectionId]: interpolateAllVariables(finalWording, { ...editorStatsContext, ...vars }, activeSectionId, activeSection?.title) }));
        toast.success(`Auto-populated ${activeSection?.title} (${evalResult.conditionLabel}) with live data!`);
    };

    return (
        <div className="flex flex-col h-full bg-slate-50/50 dark:bg-slate-950/50">
            {/* Header / Context Selection */}
            {!isEmbedded && (
            <header className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5 sm:py-3.5 bg-white dark:bg-slate-900 border-b shadow-sm z-10 min-w-0">
                <div className="flex items-center gap-3 shrink-0">
                    <div className="bg-blue-600 p-2 rounded-lg text-white shadow-blue-500/20 shadow-md shrink-0">
                        <FileText className="h-5 w-5" />
                    </div>
                    <div>
                        <h1 className="text-base sm:text-lg font-bold tracking-tight whitespace-nowrap">Executive Summary</h1>
                        <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider hidden sm:block">Reports & Aggregates</p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap justify-end min-w-0 flex-1">
                    <Tabs value={reportType} onValueChange={setReportType} className="w-[130px] sm:w-[140px] shrink-0">
                        <TabsList className="grid w-full grid-cols-2 h-9 p-0.5">
                            <TabsTrigger value="preliminary" className="text-[10px] uppercase font-bold px-1">Prelim</TabsTrigger>
                            <TabsTrigger value="final" className="text-[10px] uppercase font-bold px-1">Final</TabsTrigger>
                        </TabsList>
                    </Tabs>

                    <Separator orientation="vertical" className="h-6 mx-0.5 hidden sm:block shrink-0" />

                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                        <SearchableSelect 
                            options={structureOptions}
                            value={selections.structureId}
                            onValueChange={(v) => setSelections({ structureId: v, jobpackId: "", sowReportNo: "" })}
                            placeholder="Structure"
                            searchPlaceholder="Search Structure..."
                            className="w-[120px] sm:w-[150px] md:w-[170px] lg:w-[185px] xl:w-[210px] shrink-1"
                        />

                        <SearchableSelect 
                            options={jobpackOptions}
                            value={selections.jobpackId}
                            onValueChange={(v) => {
                                const reports = getSowReportsForJobpack(v);
                                const autoReport = reports.length === 1 ? reports[0] : (reports.includes(selections.sowReportNo) ? selections.sowReportNo : (reports[0] || ""));
                                setSelections(s => ({ ...s, jobpackId: v, sowReportNo: autoReport }));
                            }}
                            disabled={!selections.structureId}
                            placeholder="Job Pack"
                            searchPlaceholder="Search Job Pack..."
                            className="w-[130px] sm:w-[160px] md:w-[180px] lg:w-[195px] xl:w-[220px] shrink-1"
                        />

                        <SearchableSelect 
                            options={sowReportOptions}
                            value={selections.sowReportNo}
                            onValueChange={(v) => setSelections(s => ({...s, sowReportNo: v}))}
                            disabled={!selections.jobpackId}
                            placeholder="SOW Report"
                            searchPlaceholder="Search Report No..."
                            className="w-[110px] sm:w-[130px] md:w-[140px] lg:w-[150px] shrink-1"
                        />
                    </div>

                    <Separator orientation="vertical" className="h-6 mx-0.5 hidden md:block shrink-0" />

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={() => setIsImportDocOpen(true)} 
                            className="gap-1.5 h-9 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400 font-semibold shadow-2xs shrink-0 px-2.5"
                            title="Import executive summary sections from PDF or Word (.docx) document"
                        >
                            <FileUp className="h-4 w-4 shrink-0" />
                            <span className="hidden 2xl:inline">Import PDF / Word</span>
                            <span className="hidden md:inline 2xl:hidden">Import</span>
                        </Button>

                        <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={() => setIsAnalyticsOpen(true)} 
                            disabled={!selections.sowReportNo} 
                            className="gap-1.5 h-9 border-blue-200 text-blue-700 hover:bg-blue-50 shrink-0 px-2.5"
                            title="Live Analytics"
                        >
                            <BarChart3 className="h-4 w-4 shrink-0" />
                            <span className="hidden 2xl:inline">Live Analytics</span>
                            <span className="hidden xl:inline 2xl:hidden">Analytics</span>
                        </Button>

                        <Button 
                            variant="outline" 
                            size="icon" 
                            onClick={() => setIsSettingsOpen(true)} 
                            className="h-9 w-9 shrink-0"
                            title="Templates & Settings"
                        >
                            <Settings className="h-4 w-4" />
                        </Button>

                        <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={handleSave} 
                            disabled={isSaving || !selections.sowReportNo} 
                            className="gap-1.5 h-9 shrink-0 px-2.5"
                            title="Save Summary"
                        >
                            {isSaving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                            <span className="hidden sm:inline">Save</span>
                        </Button>

                        <Button 
                            variant="default" 
                            size="sm" 
                            onClick={handleExportDocx} 
                            disabled={isGenerating || !selections.sowReportNo}
                            className="bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-500/20 gap-1.5 h-9 shrink-0 px-3 whitespace-nowrap min-w-fit"
                            title={reportType === "final" ? "Export Final DOCX" : "Export Prelim DOCX"}
                        >
                            {isGenerating ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 shrink-0" />}
                            <span className="hidden sm:inline">{reportType === "final" ? "Final DOCX" : "Prelim DOCX"}</span>
                            <span className="sm:hidden">{reportType === "final" ? "Final" : "Prelim"}</span>
                        </Button>
                    </div>
                </div>
            </header>
            )}

            <div className="flex grow overflow-hidden">
                {/* TOC Sidebar (Grouped & Progress-Aware) */}
                {!isEmbedded && (
                <aside className="w-72 xl:w-80 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col">
                    <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50/50 dark:bg-slate-900/50">
                        <div className="flex items-center justify-between">
                            <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">Table of Contents</h2>
                            <LayoutList className="h-3.5 w-3.5 text-slate-400" />
                        </div>
                        <div className="relative">
                            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <Input
                                value={tocSearch}
                                onChange={(e) => setTocSearch(e.target.value)}
                                placeholder="Filter sections..."
                                className="h-8 pl-8 text-xs bg-white dark:bg-slate-950"
                            />
                        </div>
                        {(() => {
                            const completedCount = EXECUTIVE_SUMMARY_TOC.filter((s) => Boolean(sectionsData[s.id]?.trim())).length;
                            const totalCount = EXECUTIVE_SUMMARY_TOC.length;
                            const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
                            return (
                                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 space-y-1.5">
                                    <div className="flex items-center justify-between text-[11px]">
                                        <span className="font-medium text-slate-600 dark:text-slate-300">Report Readiness</span>
                                        <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                            {completedCount} / {totalCount} ({pct}%)
                                        </span>
                                    </div>
                                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                                            style={{ width: `${pct}%` }}
                                        />
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                    <ScrollArea className="grow">
                        <div className="p-2.5 space-y-4">
                            {[
                                { label: "Overview", ids: ["intro"] },
                                { label: "Core Surveys", ids: ["gvi", "cp", "fmd", "mgi"] },
                                {
                                    label: "Components & Zones",
                                    ids: [
                                        "caisson_top", "caisson_sub", "caissonguard_top", "caissonguard_sub",
                                        "boatlanding_top", "boatlanding_sub", "boatbumper_top", "boatbumper_sub",
                                        "riserguard_top", "riserguard_sub", "conductor_top", "conductor_sub",
                                        "conductorguard_top", "conductorguard_sub", "riser", "splashzone",
                                    ],
                                },
                                { label: "Anodes & Seabed", ids: ["anode_gen", "anode_sel", "anode_maint", "scour", "seabed"] },
                                { label: "Nodes & Summaries", ids: ["node_cvi", "node_mpi", "anomaly_finding", "incomplete"] },
                            ].map((group) => {
                                const q = tocSearch.trim().toLowerCase();
                                const items = group.ids
                                    .map((id) => EXECUTIVE_SUMMARY_TOC.find((s) => s.id === id))
                                    .filter((s): s is { id: string; title: string } => Boolean(s))
                                    .filter((s) => !q || s.title.toLowerCase().includes(q));
                                if (items.length === 0) return null;
                                return (
                                    <div key={group.label} className="space-y-1">
                                        <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                            {group.label}
                                        </div>
                                        {items.map((section) => {
                                            const isActive = activeSectionId === section.id;
                                            const isDone = Boolean(sectionsData[section.id]?.trim());
                                            return (
                                                <button
                                                    key={section.id}
                                                    onClick={() => setActiveSectionId(section.id)}
                                                    className={`
                                                        w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs transition-all group text-left border
                                                        ${isActive
                                                            ? "bg-blue-50/90 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-semibold shadow-2xs"
                                                            : "border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/70"}
                                                    `}
                                                >
                                                    {isDone ? (
                                                        <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${isActive ? "text-blue-600 dark:text-blue-400" : "text-emerald-500"}`} />
                                                    ) : (
                                                        <Circle className="h-3.5 w-3.5 shrink-0 text-slate-300 dark:text-slate-700" />
                                                    )}
                                                    <span className="truncate flex-1">{section.title}</span>
                                                    <ChevronRight className={`h-3 w-3 shrink-0 transition-transform ${isActive ? "text-blue-500 translate-x-0" : "opacity-0 group-hover:opacity-100 -translate-x-1"}`} />
                                                </button>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    </ScrollArea>
                </aside>
                )}

                {/* Main Content Editor */}
                <main className={isEmbedded ? "grow flex flex-col bg-white dark:bg-slate-900 overflow-hidden" : "grow flex flex-col bg-white dark:bg-slate-900 m-4 rounded-2xl border shadow-sm overflow-hidden"}>
                    {!selections.sowReportNo ? (
                        <div className="grow flex flex-col items-center justify-center text-center p-8 space-y-4">
                            <div className="bg-slate-100 dark:bg-slate-800 p-4 rounded-full">
                                <Database className="h-10 w-10 text-slate-400" />
                            </div>
                            <div>
                                <h3 className="text-lg font-bold">Select Report Context</h3>
                                <p className="text-slate-500 max-w-sm">Please select a Job Pack, Structure, and SOW Report No to begin building the executive summary.</p>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="px-6 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-900/40">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 truncate">{activeSection?.title}</h2>
                                        {sectionsData[activeSectionId]?.trim() ? (
                                            <Badge variant="outline" className="h-5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800">
                                                Completed
                                            </Badge>
                                        ) : (
                                            <Badge variant="outline" className="h-5 text-[10px] font-semibold bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800">
                                                Draft
                                            </Badge>
                                        )}
                                    </div>
                                    <p className="text-xs text-slate-500 mt-0.5">Section Summary and Findings</p>
                                </div>
                                <div className="flex items-center gap-2">
                                    {summaryData?.historicalRecords?.length > 0 && (
                                        <Button 
                                            variant="outline" 
                                            size="sm" 
                                            onClick={() => setIsImportHistoryOpen(true)} 
                                            className="gap-2 border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-400"
                                            title="Import findings from previously saved executive summaries"
                                        >
                                            <History className="h-3.5 w-3.5" />
                                            Import Saved Data
                                        </Button>
                                    )}
                                    <Button variant="outline" size="sm" onClick={() => setIsTemplatesOpen(true)} className="gap-2 border-blue-200 text-blue-700 hover:bg-blue-50">
                                        <BookOpen className="h-3.5 w-3.5" />
                                        Templates
                                    </Button>
                                    <Button variant="outline" size="sm" onClick={handleAutoPopulate} className="gap-2 border-dashed">
                                        <RefreshCw className="h-3.5 w-3.5" />
                                        Auto-populate
                                    </Button>
                                    {isEmbedded && (
                                        <Button
                                            size="sm"
                                            onClick={handleSave}
                                            disabled={isSaving || !selections.sowReportNo}
                                            className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
                                        >
                                            {isSaving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                                            Save
                                        </Button>
                                    )}
                                    <Button variant="ghost" size="icon" onClick={() => setShowInsight(!showInsight)} className={showInsight ? "text-blue-600 bg-blue-50 dark:bg-blue-900/30" : ""}>
                                        <PanelRightOpen className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>

                            {summaryData?.fallbackData && !summaryData?.data && !oldDataDismissed && (
                                <div className="mx-6 mt-4 p-3 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl flex items-center justify-between gap-4 text-xs">
                                    <div className="flex items-center gap-2.5">
                                        <div className="p-1.5 bg-amber-100 dark:bg-amber-900/60 rounded-lg text-amber-800 dark:text-amber-300">
                                            <Database className="h-4 w-4" />
                                        </div>
                                        <div>
                                            <span className="font-semibold text-amber-900 dark:text-amber-200">
                                                Previous Saved Summary Available
                                            </span>
                                            <span className="text-amber-700 dark:text-amber-400 ml-1">
                                                — Found saved executive summary for this structure from SOW Report <strong>{summaryData.fallbackData.sow_report_no}</strong> ({new Date(summaryData.fallbackData.updated_at).toLocaleDateString()}).
                                            </span>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => setOldDataDismissed(true)}
                                            className="h-7 text-xs text-amber-700 hover:text-amber-900 dark:text-amber-400"
                                        >
                                            Dismiss
                                        </Button>
                                        <Button
                                            size="sm"
                                            onClick={() => {
                                                const imported = extractSectionsMap(summaryData.fallbackData.sections);
                                                setSectionsData(imported);
                                                toast.success(`Imported previous executive summary from SOW ${summaryData.fallbackData.sow_report_no}`);
                                                setOldDataDismissed(true);
                                            }}
                                            className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white font-medium"
                                        >
                                            Import This Data
                                        </Button>
                                    </div>
                                </div>
                            )}
                            
                            <div className="grow p-4 flex flex-col min-h-0 overflow-hidden bg-slate-50/40 dark:bg-slate-950/30">
                                {isMounted ? (
                                <ExecutiveRichEditor
                                    key={activeSectionId}
                                    value={sectionsData[activeSectionId] || ""}
                                    onChange={(newVal) => setSectionsData(prev => ({ ...prev, [activeSectionId]: newVal }))}
                                    placeholder={`Enter summary for ${activeSection?.title}...`}
                                    sectionTitle={activeSection?.title}
                                    sectionId={activeSectionId}
                                    statsContext={editorStatsContext}
                                    showDynamicFields={false}
                                    isTemplateMode={false}
                                />
                                ) : (
                                    <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-400">
                                        <Loader2 className="h-5 w-5 animate-spin mr-2 text-blue-500" />
                                        Loading Executive Editor...
                                    </div>
                                )}

                            </div>

                            {/* Section Prev / Next Footer */}
                            {(() => {
                                const idx = EXECUTIVE_SUMMARY_TOC.findIndex((s) => s.id === activeSectionId);
                                const prevSec = idx > 0 ? EXECUTIVE_SUMMARY_TOC[idx - 1] : null;
                                const nextSec = idx >= 0 && idx < EXECUTIVE_SUMMARY_TOC.length - 1 ? EXECUTIVE_SUMMARY_TOC[idx + 1] : null;
                                return (
                                    <div className="px-5 py-2.5 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 text-xs shrink-0">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={!prevSec}
                                            onClick={() => prevSec && setActiveSectionId(prevSec.id)}
                                            className="h-7 text-xs px-2.5 max-w-[45%]"
                                        >
                                            <span className="truncate">← {prevSec ? prevSec.title : "Start"}</span>
                                        </Button>
                                        <span className="text-[11px] text-slate-400 font-medium tabular-nums hidden sm:inline">
                                            Section {idx + 1} of {EXECUTIVE_SUMMARY_TOC.length}
                                        </span>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={!nextSec}
                                            onClick={() => nextSec && setActiveSectionId(nextSec.id)}
                                            className="h-7 text-xs px-2.5 max-w-[45%]"
                                        >
                                            <span className="truncate">{nextSec ? nextSec.title : "End"} →</span>
                                        </Button>
                                    </div>
                                );
                            })()}
                        </>
                    )}
                </main>

                {/* Live Insights Panel (Right) */}
                <AnimatePresence>
                    {showInsight && (
                        <motion.aside
                            initial={{ x: 340, opacity: 0 }}
                            animate={{ x: 0, opacity: 1 }}
                            exit={{ x: 340, opacity: 0 }}
                            className="w-80 xl:w-96 shrink-0 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-xl flex flex-col z-20"
                        >
                            <LiveInsightsPanel
                                insightData={insightData}
                                isLoading={isLoadingInsight}
                                activeSectionId={activeSectionId}
                                activeSectionTitle={activeSection?.title || ""}
                                projectContext={{
                                    platform: structures.find(s => s.id.toString() === selections.structureId)?.str_name,
                                    jobpack: jobpacks.find(j => j.id.toString() === selections.jobpackId)?.name,
                                    reportNo: selections.sowReportNo,
                                    client: companySettings?.data?.company_name,
                                    vessel: jobpacks.find(j => j.id.toString() === selections.jobpackId)?.metadata?.vessel || "NONE",
                                    fieldName: structures.find(s => s.id.toString() === selections.structureId)?.field_name || "N/A",
                                    startDate: (() => {
                                        const jp = jobpacks.find(j => j.id.toString() === selections.jobpackId);
                                        const dateStr = jp?.metadata?.istart || jp?.start_date;
                                        return dateStr ? new Date(dateStr).toLocaleDateString("en-GB") : "N/A";
                                    })(),
                                    endDate: (() => {
                                        const jp = jobpacks.find(j => j.id.toString() === selections.jobpackId);
                                        const dateStr = jp?.metadata?.iend || jp?.end_date;
                                        return dateStr ? new Date(dateStr).toLocaleDateString("en-GB") : "N/A";
                                    })(),
                                }}
                                onInsertText={(htmlSnippet, label) => {
                                    setSectionsData(prev => {
                                        const current = prev[activeSectionId] || "";
                                        const separator = current.trim() ? "\n" : "";
                                        return { ...prev, [activeSectionId]: `${current}${separator}${htmlSnippet}` };
                                    });
                                    toast.success(`Inserted ${label} into ${activeSection?.title || "section"}`);
                                }}
                                onClose={() => setShowInsight(false)}
                            />
                        </motion.aside>
                    )}
                </AnimatePresence>
            </div>

            <ReportSettingsDialog 
                open={isSettingsOpen} 
                onOpenChange={setIsSettingsOpen} 
            />

            <SummaryTemplatesDialog 
                open={isTemplatesOpen}
                onOpenChange={setIsTemplatesOpen}
                sectionId={activeSectionId}
                sectionTitle={activeSection?.title || ""}
                currentContent={sectionsData[activeSectionId] || ""}
                onSelect={(content) => setSectionsData(prev => ({ ...prev, [activeSectionId]: content }))}
                statsContext={editorStatsContext}
                projectContext={{
                    platform: structures.find(s => s.id.toString() === selections.structureId)?.str_name,
                    jobpack: jobpacks.find(j => j.id.toString() === selections.jobpackId)?.name,
                    reportNo: selections.sowReportNo,
                    client: companySettings?.data?.company_name,
                    clientShort: (() => {
                        const customShort = companySettings?.data?.client_short || companySettings?.data?.storage_config?.client_short;
                        if (customShort && String(customShort).trim()) {
                            return String(customShort).trim();
                        }
                        const clientName = companySettings?.data?.company_name;
                        if (!clientName) return "N/A";
                        const matched = contractors.find((c: any) => 
                            String(c.lib_desc || "").toLowerCase().replace(/[^a-z0-9]/g, "") === 
                            String(clientName).toLowerCase().replace(/[^a-z0-9]/g, "")
                        );
                        if (matched) return matched.lib_id || "N/A";
                        const partialMatch = contractors.find((c: any) => 
                            String(c.lib_desc || "").toLowerCase().includes(String(clientName).toLowerCase()) ||
                            String(clientName).toLowerCase().includes(String(c.lib_desc || "").toLowerCase())
                        );
                        return partialMatch?.lib_id || "N/A";
                    })(),
                    contractor: jobpacks.find(j => j.id.toString() === selections.jobpackId)?.metadata?.contrac || "N/A",
                    vessel: jobpacks.find(j => j.id.toString() === selections.jobpackId)?.metadata?.vessel || "NONE",
                    fieldName: structures.find(s => s.id.toString() === selections.structureId)?.field_name || "N/A",
                    startDate: (() => {
                        const jp = jobpacks.find(j => j.id.toString() === selections.jobpackId);
                        const dateStr = jp?.metadata?.istart || jp?.start_date;
                        if (!dateStr) return "N/A";
                        return new Date(dateStr).toLocaleDateString("en-GB");
                    })(),
                    endDate: (() => {
                        const jp = jobpacks.find(j => j.id.toString() === selections.jobpackId);
                        const dateStr = jp?.metadata?.iend || jp?.end_date;
                        if (!dateStr) return "N/A";
                        return new Date(dateStr).toLocaleDateString("en-GB");
                    })()
                }}
                existingRules={existingRules}
                onSaveRules={async (rules) => {
                    await handleSaveRules(rules);
                    refreshSectionTemplates();
                }}
                customVariables={customVariables}
                onSaveCustomVariables={handleSaveCustomVariables}
            />

            <InspectionAnalyticsDialog
                open={isAnalyticsOpen}
                onOpenChange={setIsAnalyticsOpen}
                insightData={insightData}
                projectContext={{
                    platform: structures.find(s => s.id.toString() === selections.structureId)?.str_name,
                    jobpack: jobpacks.find(j => j.id.toString() === selections.jobpackId)?.name,
                    reportNo: selections.sowReportNo,
                    vessel: jobpacks.find(j => j.id.toString() === selections.jobpackId)?.metadata?.vessel
                }}
            />

            <ImportDocumentDialog
                open={isImportDocOpen}
                onOpenChange={setIsImportDocOpen}
                currentSectionsData={sectionsData}
                onApplyToSummary={(newSections, count) => {
                    setSectionsData(newSections);
                    toast.success(`Imported ${count} section(s) into Executive Summary. Click 'Save Changes' to commit to database.`);
                }}
            />

            <ImportHistoricalDialog
                open={isImportHistoryOpen}
                onOpenChange={setIsImportHistoryOpen}
                records={summaryData?.historicalRecords || []}
                currentSectionId={activeSectionId}
                currentSectionTitle={activeSection?.title}
                currentSowReportNo={selections.sowReportNo}
                onImportAll={(record) => {
                    const imported = extractSectionsMap(record.sections);
                    const count = Object.values(imported).filter(v => v && v.trim()).length;
                    setSectionsData(prev => ({ ...prev, ...imported }));
                    toast.success(`Imported ${count} section(s) from SOW ${record.sow_report_no}`);
                    setIsImportHistoryOpen(false);
                    setOldDataDismissed(true);
                }}
                onImportSection={(record, secId) => {
                    const imported = extractSectionsMap(record.sections);
                    const content = imported[secId] || "";
                    if (content) {
                        setSectionsData(prev => ({ ...prev, [secId]: content }));
                        toast.success(`Imported ${activeSection?.title} from SOW ${record.sow_report_no}`);
                    } else {
                        toast.info(`No text found for ${activeSection?.title} in SOW ${record.sow_report_no}`);
                    }
                    setIsImportHistoryOpen(false);
                }}
            />

            {/* Export Progress Modal */}
            <Dialog 
                open={exportProgress.isOpen} 
                onOpenChange={(open) => {
                    if (!open) {
                        if (isGenerating) {
                            setIsConfirmCancelOpen(true);
                        } else {
                            setExportProgress(prev => ({ ...prev, isOpen: false }));
                        }
                    }
                }}
            >
                <DialogContent className="sm:max-w-lg border border-border/80 bg-background/95 backdrop-blur-md shadow-2xl p-6">
                    <DialogHeader className="space-y-2">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary animate-pulse">
                                <FileText className="h-5 w-5" />
                            </div>
                            <div className="text-left flex-1 min-w-0">
                                <DialogTitle className="text-base font-semibold leading-none truncate">
                                    {exportProgress.title || "Generating Document Report"}
                                </DialogTitle>
                                <DialogDescription className="text-xs text-muted-foreground mt-1">
                                    Compiling datasets, high-res visuals, and Word document formatting...
                                </DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>

                    <div className="py-4 space-y-4">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-medium text-foreground flex items-center gap-2">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                                    <span className="truncate max-w-[340px]" title={exportProgress.status}>{exportProgress.status || "Building file..."}</span>
                                </span>
                                <Badge variant="secondary" className="font-mono text-xs font-semibold px-2 py-0.5">
                                    {Math.round(exportProgress.percent)}%
                                </Badge>
                            </div>
                            <Progress 
                                value={exportProgress.percent} 
                                className="h-2.5 w-full transition-all duration-300 bg-secondary/80" 
                            />
                            {exportProgress.detail && (
                                <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 pl-0.5 pt-0.5">
                                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary/70 animate-ping" />
                                    <span className="truncate">{exportProgress.detail}</span>
                                </div>
                            )}
                        </div>

                        {/* Timing and Live ETA Indicators */}
                        <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-muted/40 border border-border/50 text-xs">
                            <div className="flex items-center gap-2 text-muted-foreground">
                                <Clock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                <span>Elapsed: <strong className="text-foreground font-mono">{formattedElapsedTime}</strong></span>
                            </div>
                            <div className="flex items-center gap-2 text-muted-foreground">
                                <Timer className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                <span>Est. Remaining: <strong className="text-foreground font-mono">{formattedEstimatedRemaining}</strong></span>
                            </div>
                        </div>

                        <div className="rounded-lg bg-muted/40 p-3 border border-border/50 text-[11px] text-muted-foreground flex items-start gap-2">
                            <Info className="h-3.5 w-3.5 text-primary mt-0.5 shrink-0" />
                            <div className="space-y-1">
                                <span>
                                    Please remain on this tab while your report and inspection graphics are compiled. Download will initiate automatically upon completion.
                                </span>
                                <p className="text-[10px] text-muted-foreground/80">
                                    Need to correct anything? Click <strong>Cancel Generation</strong> to stop immediately.
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-border/50">
                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                                <span>Active generation running</span>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setIsConfirmCancelOpen(true)}
                                className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30 hover:border-destructive/60"
                            >
                                <Ban className="h-3.5 w-3.5 mr-1.5" /> Cancel Generation
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Cancel Confirmation Alert Modal */}
            <Dialog open={isConfirmCancelOpen} onOpenChange={setIsConfirmCancelOpen}>
                <DialogContent className="sm:max-w-md border-destructive/30 bg-background/95 backdrop-blur-md shadow-2xl p-6">
                    <DialogHeader className="space-y-2">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                                <AlertTriangle className="h-5 w-5" />
                            </div>
                            <div className="text-left">
                                <DialogTitle className="text-base font-semibold leading-none text-foreground">
                                    Cancel Report Generation?
                                </DialogTitle>
                                <DialogDescription className="text-xs text-muted-foreground mt-1">
                                    Are you sure you want to stop generating this report?
                                </DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>

                    <div className="py-2 text-xs text-muted-foreground leading-relaxed">
                        If you cancel now, all current progress ({Math.round(exportProgress.percent)}%) will be discarded. All background processing, database queries, and graphic conversions will terminate immediately so you can make your corrections.
                    </div>

                    <DialogFooter className="flex items-center justify-end gap-2 sm:gap-2 pt-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setIsConfirmCancelOpen(false)}
                            className="text-xs h-8"
                        >
                            Continue Generating
                        </Button>
                        <Button
                            variant="destructive"
                            size="sm"
                            onClick={handleConfirmCancel}
                            className="text-xs h-8 bg-destructive hover:bg-destructive/90 text-white font-medium"
                        >
                            Yes, Cancel Immediately
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

export default function ExecutiveSummaryPage() {
    return <ExecutiveSummaryEditor />;
}
