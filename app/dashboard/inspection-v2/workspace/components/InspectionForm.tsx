import * as React from 'react';
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
    MapPin, 
    CheckCircle2, 
    FileText, 
    AlertCircle, 
    AlertTriangle,
    Clock, 
    Save, 
    Trash2,
    Printer,
    X,
    Settings,
    Video, 
    Info, 
    MapPin as MapPinIcon, 
    Paperclip, 
    Camera, 
    CloudUpload,
    Search,
    Loader2,
    Sparkles,
    RefreshCw,
    RotateCcw,
    ChevronUp,
    ChevronDown,
    Wrench,
    Activity,
    Layers
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter
} from "@/components/ui/dialog";
import SeabedDebrisPlot from "@/components/inspection/seabed-debris-plot";
import { FindingsSuggestionEngine } from "./FindingsSuggestionEngine";
import { VoiceInspectionAssistant } from "@/components/inspection/VoiceInspectionAssistant";
import { createClient } from "@/utils/supabase/client";
import { toLocalDateString, toLocalTimeString } from "@/utils/client-date";
import { calculateInterpolatedMgiThreshold } from "@/utils/mgi-profile-helper";
import inspectionSpecs from "@/utils/types/inspection-types.json";
import { useSearchParams } from "next/navigation";
import { PenTool } from "lucide-react";
import { LineDrawingDialog } from "./LineDrawingDialog";
import { DebrisLineDrawingPrepared, isDebrisLineDrawingEligible, prepareDebrisLineDrawing, prepareDebrisLineDrawingSync } from "@/utils/report-generators/debris-line-drawing";

interface InspectionFormProps {
    inspMethod?: 'DIVING' | 'ROV';
    selectedComp: any;
    activeSpec: string | null;
    allInspectionTypes: any[];
    activeFormProps: any[];
    findingType: 'Complete' | 'Finding' | 'Anomaly' | 'Incomplete';
    setFindingType: (t: 'Complete' | 'Finding' | 'Anomaly' | 'Incomplete') => void;
    isIncomplete?: boolean;
    setIsIncomplete?: (b: boolean | ((prev: boolean) => boolean)) => void;
    renderInspectionField: (p: any, type: 'primary' | 'secondary') => React.ReactNode;
    anomalyData: any;
    setAnomalyData: (data: any | ((prev: any) => any)) => void;
    defectCodes: any[];
    allDefectTypes: any[];
    availableDefectTypes: any[];
    priorities: any[];
    headerData: any;
    isManualOverride: boolean;
    setIsManualOverride: (val: boolean) => void;
    setLastAutoMatchedRuleId: (val: string | null) => void;
    handleCommitRecord: () => void;
    onClose: () => void;
    onCapturePhoto?: () => void;
    isCommitting: boolean;
    vidTimer: number;
    formatTime: (s: number) => string;
    setCompSpecDialogOpen: (b: boolean) => void;
    resetForm: () => void;
    incompleteReason: string;
    setIncompleteReason: (s: string) => void;
    recordNotes: string;
    setRecordNotes: (s: string) => void;
    pendingAttachments: any[];
    setPendingAttachments: (atts: any[] | ((prev: any[]) => any[])) => void;
    deletedAttachmentIds: string[];
    setDeletedAttachmentIds: (ids: string[] | ((prev: string[]) => string[])) => void;
    setEditingAttachment: (att: any) => void;
    setIsAttachmentManagerOpen: (b: boolean) => void;
    recordedFiles: any[];
    activeDep: any;
    currentMovement: string;
    tapeId: any;
    jobTapes?: any[];
    originalRecordContext?: any;
    tapeNo?: string;
    activeChapter?: number;
    deployments?: any[];
    vidState: string;
    onChangeTaskClick?: () => void;
    onChangeComponentClick?: () => void;
    isEditing?: boolean;
    dynamicProps?: any;
    handleDynamicPropChange?: (name: string, value: any) => void;
    activeMGIProfile?: any;
    supabase?: any;
    libOptionsMap?: Record<string, any[]>;
    onDeleteRecord?: () => void;
    onPrintReport?: () => void;
    validateAnomalyRef: (ref: string) => Promise<boolean>;
    setPrevRefNo: (val: string) => void;
    criteriaRules?: any[];
    onVoiceActionCommand?: (actionIntent: any) => void;
    calculateAutoCounter?: (targetDate?: string, targetTime?: string, targetTapeId?: number | null, targetChapterNo?: number | string | null, targetTapeNo?: string | null) => number | null;
}

export const InspectionForm: React.FC<InspectionFormProps> = ({
    inspMethod,
    selectedComp,
    activeSpec,
    allInspectionTypes,
    activeFormProps,
    findingType,
    setFindingType,
    isIncomplete = false,
    setIsIncomplete,
    renderInspectionField,
    anomalyData,
    setAnomalyData,
    defectCodes,
    allDefectTypes,
    availableDefectTypes,
    priorities,
    headerData,
    isManualOverride,
    setIsManualOverride,
    setLastAutoMatchedRuleId,
    handleCommitRecord,
    onClose,
    onCapturePhoto,
    isCommitting,
    vidTimer,
    formatTime,
    setCompSpecDialogOpen,
    resetForm,
    incompleteReason,
    setIncompleteReason,
    recordNotes,
    setRecordNotes,
    pendingAttachments,
    setPendingAttachments,
    deletedAttachmentIds,
    setDeletedAttachmentIds,
    setEditingAttachment,
    setIsAttachmentManagerOpen,
    recordedFiles,
    activeDep,
    currentMovement,
    tapeId,
    jobTapes = [],
    originalRecordContext,
    tapeNo,
    activeChapter = 1,
    deployments = [],
    vidState,
    onChangeTaskClick,
    onChangeComponentClick,
    isEditing = false,
    dynamicProps = {},
    handleDynamicPropChange,
    activeMGIProfile,
    supabase,
    libOptionsMap,
    onDeleteRecord,
    onPrintReport,
    validateAnomalyRef,
    setPrevRefNo,
    criteriaRules = [],
    onVoiceActionCommand,
    calculateAutoCounter
}) => {
    const currentDiveJobId = dynamicProps?.dive_job_id ?? dynamicProps?.rov_job_id ?? (isEditing ? (originalRecordContext?.dive_job_id ?? originalRecordContext?.rov_job_id) : activeDep?.id);

    // ---- Line drawing (Debris Location sketch) -------------------------------------------------
    // Same rules as the Debris Location report: debris record + component present in the structure's 3D model.
    const lineDrawingSearchParams = useSearchParams();
    const [lineDrawingOpen, setLineDrawingOpen] = React.useState(false);
    const [lineDrawingAsyncState, setLineDrawingAsyncState] = React.useState<{ key: string; prepared: DebrisLineDrawingPrepared | null; loading: boolean }>({ key: "", prepared: null, loading: false });

    const lineDrawingStructureId = React.useMemo(() => {
        const toValidId = (val: any): string | null => {
            if (val === undefined || val === null || val === "") return null;
            const s = String(val).trim();
            if (!isNaN(Number(s)) && Number(s) > 0) return String(Number(s));
            if (s.includes("-")) {
                const tail = s.split("-").pop() || "";
                if (tail && !isNaN(Number(tail)) && Number(tail) > 0) return String(Number(tail));
            }
            return null;
        };
        return (
            toValidId(lineDrawingSearchParams?.get("structure")) ||
            toValidId(selectedComp?.raw?.structure_id) ||
            toValidId(selectedComp?.raw?.str_id) ||
            toValidId(selectedComp?.structure_id) ||
            toValidId(originalRecordContext?.raw?.structure_id) ||
            toValidId(originalRecordContext?.structure_id)
        );
    }, [lineDrawingSearchParams, selectedComp, originalRecordContext]);

    const lineDrawingQid = String(selectedComp?.raw?.q_id || selectedComp?.raw?.qid || selectedComp?.q_id || selectedComp?.qid || selectedComp?.name || "").trim();
    const lineDrawingCode = String(selectedComp?.raw?.code || selectedComp?.code || selectedComp?.type || "").trim();
    const lineDrawingInput = React.useMemo(() => ({
        structureId: lineDrawingStructureId,
        componentId: selectedComp?.id,
        componentQid: lineDrawingQid,
        componentCode: lineDrawingCode,
        inspectionTypeCode: activeSpec,
        formData: dynamicProps || {},
        findingsText: recordNotes,
        isAnomaly: findingType === 'Anomaly',
        anomalyRefNo: anomalyData?.referenceNo,
        meta: { structure: headerData?.platformName && headerData.platformName !== 'N/A' ? String(headerData.platformName) : undefined }
    }), [
        lineDrawingStructureId, selectedComp?.id, lineDrawingQid, lineDrawingCode, activeSpec,
        dynamicProps, recordNotes, findingType, anomalyData?.referenceNo, headerData?.platformName
    ]);

    const lineDrawingEligible = isDebrisLineDrawingEligible(lineDrawingInput);
    const lineDrawingKey = JSON.stringify([
        lineDrawingEligible, lineDrawingStructureId, selectedComp?.id, lineDrawingQid, lineDrawingCode,
        dynamicProps?.debris, dynamicProps?.debris_material, dynamicProps?.debris_desc, dynamicProps?.elevation,
        dynamicProps?.clock_position, dynamicProps?.clk_pos, dynamicProps?.clock_pos, dynamicProps?.o_clock, dynamicProps?.clock,
        dynamicProps?.face, findingType, anomalyData?.referenceNo, recordNotes
    ]);

    // If 3D geometry is already in memory, prepare synchronously on the very first render (0ms delay)
    const syncPrepared = React.useMemo(() => {
        if (!lineDrawingEligible || !lineDrawingStructureId) return null;
        return prepareDebrisLineDrawingSync(lineDrawingInput);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lineDrawingKey]);

    React.useEffect(() => {
        let cancelled = false;
        if (!lineDrawingEligible || !lineDrawingStructureId || syncPrepared !== undefined) {
            return;
        }
        setLineDrawingAsyncState(prev => (prev.key === lineDrawingKey && prev.loading ? prev : { key: lineDrawingKey, prepared: null, loading: true }));
        (async () => {
            try {
                const prepared = await prepareDebrisLineDrawing(lineDrawingInput);
                if (!cancelled) {
                    setLineDrawingAsyncState({ key: lineDrawingKey, prepared, loading: false });
                }
            } catch (e) {
                console.warn('[LineDrawing] prepare failed', e);
                if (!cancelled) {
                    setLineDrawingAsyncState({ key: lineDrawingKey, prepared: null, loading: false });
                }
            }
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lineDrawingKey, syncPrepared]);

    const lineDrawingPrepared = syncPrepared !== undefined
        ? syncPrepared
        : (lineDrawingAsyncState.key === lineDrawingKey ? lineDrawingAsyncState.prepared : null);
    const lineDrawingLoading = Boolean(lineDrawingEligible && lineDrawingStructureId) && syncPrepared === undefined && (
        lineDrawingAsyncState.key !== lineDrawingKey || lineDrawingAsyncState.loading
    );

    const handleUseLineDrawing = (file: File) => {
        const isAnomaly = findingType === 'Anomaly';
        const sortOrder = pendingAttachments.length + 1;
        const att = {
            id: Math.random().toString(36).substr(2, 9),
            file,
            name: file.name,
            type: 'PHOTO' as const,
            title: `Line Drawing${lineDrawingQid ? ` - ${lineDrawingQid}` : ''}${isAnomaly && anomalyData?.referenceNo ? ` (${anomalyData.referenceNo})` : ''}`,
            description: 'Debris location sketch',
            source: 'UPLOAD',
            sort_order: sortOrder,
            meta: { sort_order: sortOrder, line_drawing: true },
            previewUrl: URL.createObjectURL(file)
        };
        setPendingAttachments((prev: any[]) => [...prev, att]);
        toast.success('Line drawing added to attachments.');
    };

    const displayDiveNo = (() => {
        if (dynamicProps?.dive_no) return String(dynamicProps.dive_no);
        if (currentDiveJobId) {
            const found = deployments?.find((d: any) => String(d.id) === String(currentDiveJobId) || String(d.raw?.dive_job_id) === String(currentDiveJobId) || String(d.raw?.rov_job_id) === String(currentDiveJobId));
            if (found) return found.jobNo || found.id;
        }
        if (isEditing && originalRecordContext) {
            return (
                originalRecordContext.dive_no ||
                originalRecordContext.deployment_no ||
                originalRecordContext.raw?.insp_dive_jobs?.job_no ||
                originalRecordContext.raw?.insp_dive_jobs?.dive_no ||
                originalRecordContext.raw?.insp_rov_jobs?.job_no ||
                originalRecordContext.raw?.insp_rov_jobs?.deployment_no ||
                deployments?.find((d: any) => String(d.id) === String(originalRecordContext.dive_job_id || originalRecordContext.rov_job_id))?.deployment_no ||
                deployments?.find((d: any) => String(d.id) === String(originalRecordContext.dive_job_id || originalRecordContext.rov_job_id))?.dive_no ||
                activeDep?.deployment_no ||
                activeDep?.dive_no ||
                activeDep?.job_no ||
                "-"
            );
        }
        return activeDep?.deployment_no || activeDep?.dive_no || activeDep?.job_no || "-";
    })();

    const currentTapeId = dynamicProps?.tape_id ?? (isEditing ? (originalRecordContext?.tape_id ?? originalRecordContext?.raw?.tape_id) : tapeId);

    const displayTapeNo = (() => {
        if (currentTapeId) {
            const found = jobTapes?.find((t: any) => String(t.tape_id) === String(currentTapeId));
            if (found?.tape_no) return found.tape_no;
        }
        if (dynamicProps?.tape_no) return String(dynamicProps.tape_no);
        if (isEditing && originalRecordContext) {
            return (
                originalRecordContext.tape_no ||
                originalRecordContext.raw?.insp_video_tapes?.tape_no ||
                jobTapes?.find((t: any) => String(t.tape_id) === String(originalRecordContext.tape_id))?.tape_no ||
                tapeNo ||
                "-"
            );
        }
        return tapeNo || jobTapes?.find((t: any) => String(t.tape_id) === String(tapeId))?.tape_no || "-";
    })();

    const displayChapter = (() => {
        if (currentTapeId) {
            const found = jobTapes?.find((t: any) => String(t.tape_id) === String(currentTapeId));
            if (found?.chapter_no !== undefined && found?.chapter_no !== null) return String(found.chapter_no);
        }
        if (dynamicProps?.chapter_no !== undefined && dynamicProps?.chapter_no !== null && dynamicProps?.chapter_no !== "") {
            return String(dynamicProps.chapter_no);
        }
        if (isEditing && originalRecordContext) {
            const ch = (
                originalRecordContext.chapter_no ??
                originalRecordContext.raw?.insp_video_tapes?.chapter_no ??
                originalRecordContext.raw?.chapter_no ??
                originalRecordContext.raw?.inspection_data?.chapter_no ??
                originalRecordContext.raw?.inspection_data?.chapter ??
                jobTapes?.find((t: any) => String(t.tape_id) === String(originalRecordContext.tape_id))?.chapter_no
            );
            return ch !== undefined && ch !== null ? String(ch) : "1";
        }
        return activeChapter !== undefined && activeChapter !== null ? String(activeChapter) : "1";
    })();

    interface PendingAssignmentChange {
        type: 'DIVE' | 'TAPE';
        oldDiveNo: string;
        newDiveNo: string;
        newDiveId: string | number;
        oldTapeNo: string;
        newTapeNo: string;
        newTapeId: string | number;
        oldChapter: string | number;
        newChapter: string | number;
        recommendedDate?: string;
        recommendedTime?: string;
        recommendedCounter?: string;
    }

    const [pendingAssignmentChange, setPendingAssignmentChange] = React.useState<PendingAssignmentChange | null>(null);

    const handleDiveSelectionChange = (newDiveId: string) => {
        if (!newDiveId || newDiveId === String(currentDiveJobId)) return;

        const targetDep = deployments?.find((d: any) => String(d.id) === String(newDiveId) || String(d.raw?.dive_job_id) === String(newDiveId) || String(d.raw?.rov_job_id) === String(newDiveId));
        const newDiveNo = targetDep?.jobNo || targetDep?.id || newDiveId;

        // Find tapes linked to this dive/deployment
        const matchingTapes = (jobTapes || []).filter((t: any) => 
            String(t.dive_job_id || t.rov_job_id || t.raw?.dive_job_id || t.raw?.rov_job_id || t.deployment_id) === String(newDiveId)
        );

        const targetTape = matchingTapes[0] || (jobTapes && jobTapes.find((t: any) => String(t.tape_id) === String(currentTapeId))) || (jobTapes && jobTapes[0]) || null;
        const newTapeNo = targetTape?.tape_no || displayTapeNo;
        const newTapeId = targetTape?.tape_id || currentTapeId || "";
        const newChapter = targetTape?.chapter_no || displayChapter || 1;

        // Auto-recommend date & time from deployment or tape
        let recDate = dynamicProps?.inspection_date;
        let recTime = dynamicProps?.inspection_time;
        const rawDate = targetDep?.raw?.dive_date || targetDep?.raw?.created_at || targetDep?.created_at;
        if (rawDate) {
            try {
                const dObj = new Date(rawDate);
                if (!isNaN(dObj.getTime())) {
                    recDate = toLocalDateString(dObj);
                    recTime = toLocalTimeString(dObj, true);
                }
            } catch (_) {}
        }

        // Auto-calculate counter if function available
        let recCounter = dynamicProps?.tape_count_no || "00:00:00";
        if (calculateAutoCounter && recDate && recTime) {
            const autoSecs = calculateAutoCounter(recDate, recTime, targetTape?.tape_id, newChapter);
            if (autoSecs !== null && autoSecs !== undefined && autoSecs >= 0) {
                recCounter = formatTime(autoSecs);
            }
        }

        setPendingAssignmentChange({
            type: 'DIVE',
            oldDiveNo: displayDiveNo,
            newDiveNo,
            newDiveId,
            oldTapeNo: displayTapeNo,
            newTapeNo,
            newTapeId,
            oldChapter: displayChapter,
            newChapter,
            recommendedDate: recDate,
            recommendedTime: recTime,
            recommendedCounter: recCounter,
        });
    };

    const handleTapeSelectionChange = (newTapeId: string) => {
        if (!newTapeId || newTapeId === String(currentTapeId)) return;

        const targetTape = (jobTapes || []).find((t: any) => String(t.tape_id) === String(newTapeId));
        const newTapeNo = targetTape?.tape_no || newTapeId;
        const newChapter = targetTape?.chapter_no || 1;

        // Check if target tape has a linked dive/deployment
        const linkedDepId = targetTape?.dive_job_id || targetTape?.rov_job_id || targetTape?.raw?.dive_job_id || targetTape?.raw?.rov_job_id;
        let newDiveId = currentDiveJobId;
        let newDiveNo = displayDiveNo;

        if (linkedDepId && String(linkedDepId) !== String(currentDiveJobId)) {
            const foundDep = deployments?.find((d: any) => String(d.id) === String(linkedDepId));
            if (foundDep) {
                newDiveId = foundDep.id;
                newDiveNo = foundDep.jobNo || foundDep.id;
            }
        }

        let recDate = dynamicProps?.inspection_date;
        let recTime = dynamicProps?.inspection_time;
        if (targetTape?.start_time || targetTape?.created_at) {
            const rawTime = targetTape.start_time || targetTape.created_at;
            try {
                const dObj = new Date(rawTime);
                if (!isNaN(dObj.getTime())) {
                    recDate = toLocalDateString(dObj);
                    recTime = toLocalTimeString(dObj, true);
                }
            } catch (_) {}
        }

        let recCounter = dynamicProps?.tape_count_no || "00:00:00";
        if (calculateAutoCounter && recDate && recTime) {
            const autoSecs = calculateAutoCounter(recDate, recTime, targetTape?.tape_id, newChapter);
            if (autoSecs !== null && autoSecs !== undefined && autoSecs >= 0) {
                recCounter = formatTime(autoSecs);
            }
        }

        setPendingAssignmentChange({
            type: 'TAPE',
            oldDiveNo: displayDiveNo,
            newDiveNo,
            newDiveId: newDiveId || "",
            oldTapeNo: displayTapeNo,
            newTapeNo,
            newTapeId,
            oldChapter: displayChapter,
            newChapter,
            recommendedDate: recDate,
            recommendedTime: recTime,
            recommendedCounter: recCounter,
        });
    };

    const confirmAssignmentChange = () => {
        if (!pendingAssignmentChange) return;

        const { newDiveId, newDiveNo, newTapeId, newTapeNo, newChapter, recommendedDate, recommendedTime, recommendedCounter } = pendingAssignmentChange;

        if (inspMethod === 'DIVING') {
            handleDynamicPropChange?.('dive_job_id', newDiveId ? Number(newDiveId) : newDiveId);
            handleDynamicPropChange?.('dive_no', newDiveNo);
            handleDynamicPropChange?.('deployment_no', newDiveNo);
        } else {
            handleDynamicPropChange?.('rov_job_id', newDiveId ? Number(newDiveId) : newDiveId);
            handleDynamicPropChange?.('dive_no', newDiveNo);
            handleDynamicPropChange?.('deployment_no', newDiveNo);
        }

        if (newTapeId) {
            handleDynamicPropChange?.('tape_id', Number(newTapeId));
        }
        if (newTapeNo) {
            handleDynamicPropChange?.('tape_no', newTapeNo);
        }
        if (newChapter !== undefined) {
            handleDynamicPropChange?.('chapter_no', Number(newChapter));
        }
        if (recommendedDate) {
            handleDynamicPropChange?.('inspection_date', recommendedDate);
        }
        if (recommendedTime) {
            handleDynamicPropChange?.('inspection_time', recommendedTime);
        }
        if (recommendedCounter) {
            handleDynamicPropChange?.('tape_count_no', recommendedCounter);
            handleDynamicPropChange?.('counter', recommendedCounter);
        }

        toast.success(`Updated: ${inspMethod === 'ROV' ? 'Dep' : 'Dive'} ${newDiveNo} | Tape ${newTapeNo} (Ch: ${newChapter})`);
        setPendingAssignmentChange(null);
    };
    const [activeCriteriaRules, setActiveCriteriaRules] = React.useState<any[]>(criteriaRules || []);

    // Sync from prop
    React.useEffect(() => {
        if (criteriaRules && criteriaRules.length > 0) {
            setActiveCriteriaRules(criteriaRules);
        }
    }, [criteriaRules]);

    // Live query and realtime subscription to defect_criteria_rules for user-defined criteria
    React.useEffect(() => {
        if (!supabase) return;
        const fetchLiveRules = async () => {
            let group = selectedComp?.structureGroup || selectedComp?.raw?.metadata?.structure_group || "Primary";
            if (group === "Primary Member") group = "Primary";

            const { data } = await supabase
                .from("defect_criteria_rules")
                .select("*")
                .order("rule_order");

            const targetGroup = (group || "").trim().toLowerCase();
            const matchedRules = (data || []).filter((r: any) => {
                const sg = (r.structure_group || "").trim().toLowerCase();
                if (!sg || sg === "all structure groups" || sg === "*") return true;
                const groups = sg.split(",").map((s: string) => s.trim().toLowerCase());
                return groups.includes(targetGroup);
            });

            if (matchedRules.length > 0) {
                setActiveCriteriaRules(
                    matchedRules.map((r: any) => ({
                        id: String(r.id),
                        fieldName: r.field_name,
                        priorityId: r.priority_id,
                        defectCodeId: r.defect_code_id,
                        defectTypeId: r.defect_type_id,
                        thresholdValue: r.threshold_value,
                        thresholdOperator: r.threshold_operator,
                        thresholdText: r.threshold_text,
                        customParameters: r.custom_parameters,
                        alertMessage: r.alert_message,
                        order: r.rule_order,
                        evaluationPriority: r.evaluation_priority,
                        autoFlag: r.auto_flag,
                        findings: r.findings,
                    }))
                );
            }
        };

        fetchLiveRules();

        const channel = supabase
            .channel("realtime-insp-form-criteria-rules")
            .on(
                "postgres_changes",
                { event: "*", schema: "public", table: "defect_criteria_rules" },
                () => {
                    fetchLiveRules();
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [selectedComp, supabase]);

    const refInputRef = React.useRef<HTMLInputElement>(null);
    const isAnomaly = findingType === 'Anomaly';
    const ringClass = isAnomaly ? "focus:ring-red-500" : "focus:ring-blue-500";
    const categoryLabel = isAnomaly ? 'Anomaly' : 'Finding';

    const savedTapeCount = dynamicProps?.tape_count_no;
    const getCounterAsSeconds = (val: any) => {
        if (val !== undefined && val !== "" && val !== null) {
            if (typeof val === 'number') return val;
            const pts = String(val).split(':').map(Number);
            if (pts.length === 3) return (pts[0] || 0) * 3600 + (pts[1] || 0) * 60 + (pts[2] || 0);
            if (pts.length === 2) return (pts[0] || 0) * 60 + (pts[1] || 0);
            const n = Number(val);
            if (!isNaN(n)) return n;
        }
        return vidTimer;
    };

    const shouldShowField = (p: any) => {
        if (p.hidden === true || p.visible === false || p.hiddenInForm === true) return false;
        const isPipelineMode =
            headerData?.structureType === 'pipeline' ||
            String(selectedComp?.raw?.code || selectedComp?.type || '').toUpperCase() === 'PP' ||
            ['NAVIG', 'RNAVIG'].includes(String(activeSpec || '').toUpperCase());
        if (isPipelineMode && (p.name === 'marine_growth_soft' || p.name === 'marine_growth_hard')) {
            return false;
        }
        if (!p.condition) return true;
        const { field, value, values } = p.condition;
        let actualValue = dynamicProps[field];
        if (field === 'event_type' || field === 'event_name') {
            actualValue = [dynamicProps.event_type, dynamicProps.eventCategory, dynamicProps.eventName, dynamicProps.event_name].filter(Boolean).join(' ');
        }
        if (!actualValue || actualValue === "") return false;

        const valStr = String(actualValue).toLowerCase();
        if (value !== undefined) {
            return valStr.includes(String(value).toLowerCase());
        }
        if (values !== undefined && Array.isArray(values)) {
            return values.some(v => valStr.includes(String(v).toLowerCase()));
        }
        return true;
    };

    const currentDisplayCount = getCounterAsSeconds(savedTapeCount);

    const activeSpecClean = String(activeSpec || '').toUpperCase().trim();
    const activeIt = React.useMemo(() => {
        return (allInspectionTypes || []).find((t: any) => 
            (t.code || '').toUpperCase().trim() === activeSpecClean || 
            (t.name || '').toUpperCase().trim() === activeSpecClean
        );
    }, [allInspectionTypes, activeSpecClean]);

    const isRov = React.useMemo(() => {
        const effectiveMethod = String(
            inspMethod || 
            headerData?.inspMethod || 
            headerData?.jobType || 
            (headerData?.mode === "ROV" ? "ROV" : "") ||
            ""
        ).toUpperCase();

        if (effectiveMethod.includes("DIVING") || effectiveMethod.includes("DIVE")) {
            return false;
        }

        if (effectiveMethod.includes("ROV")) {
            return true;
        }

        const rovKeywords = ["ROV", "RUTWT", "RGVI", "RMG", "RSCOR", "RICMI", "RWDI"];
        const specName = (activeIt?.name || '').toUpperCase();
        
        return (
            rovKeywords.some(kw => activeSpecClean.includes(kw) || specName.includes(kw)) ||
            activeIt?.metadata?.rov == 1 ||
            activeIt?.metadata?.rov === "1" ||
            activeIt?.metadata?.rov === true
        );
    }, [inspMethod, headerData, activeSpecClean, activeIt]);

    const resolvedRseabFields = React.useMemo(() => {
        if (activeSpec?.toUpperCase() !== 'RSEAB') return [];
        const localRseab = inspectionSpecs.inspectionTypes.find(t => t.code === 'RSEAB');
        const sharedFields = (inspectionSpecs as any).sharedFields || {};
        return (localRseab?.fields || []).map((f: any) => {
            if (f.$ref) {
                const shared = sharedFields[f.$ref];
                return { ...shared, ...f, $ref: undefined };
            }
            return f;
        });
    }, [activeSpec]);

    const resolvedFields = React.useMemo(() => {
        const activeSpecStr = String(activeSpec || '').toUpperCase();
        if (!activeSpecStr) return activeFormProps || [];
        const spec = (inspectionSpecs as any)?.inspectionTypes?.find((t: any) => 
            (t.code || '').toUpperCase() === activeSpecStr || (t.name || '').toUpperCase() === activeSpecStr
        );
        
        // Resolve component specific overrides
        const compCode = (
            selectedComp?.raw?.code || 
            selectedComp?.raw?.metadata?.comp_type || 
            selectedComp?.raw?.metadata?.type || 
            selectedComp?.component_type || 
            selectedComp?.type || 
            selectedComp?.code || 
            ''
        ).toUpperCase().trim();

        let fieldsToUse = spec ? spec.fields : [];
        
        if (spec && spec.component_overrides && compCode) {
            const override = spec.component_overrides.find((ov: any) => 
                ov.component_types && 
                Array.isArray(ov.component_types) && 
                ov.component_types.some((ct: string) => ct.toUpperCase().trim() === compCode)
            );
            if (override && override.fields) {
                fieldsToUse = override.fields;
            }
        }

        const jsonFields = (fieldsToUse || []).map((f: any) => {
            if (f.$ref) {
                const fieldRef = (inspectionSpecs as any).sharedFields?.[f.$ref];
                return fieldRef ? { ...fieldRef, ...f, $ref: undefined } : f;
            }
            return f;
        });

        const isThicknessTaskLocal = ['RISER', 'DRISR', 'RRISI', 'RRISR', 'SZONE', 'DSZCI', 'RSZCI', 'SZCI', 'UTWTK', 'DUTWT', 'RUTWT', 'UTWT'].some(tc => activeSpecStr.includes(tc) || tc.includes(activeSpecStr));

        const excludedFields = [
            ...(isRov ? ['northing', 'easting', 'depth', 'cp_fg_rdg', 'rov_heading', 'flow_direction', 'insp_mode'] : ['northing', 'easting', 'rov_heading']),
            'verified_depth', 'verification_depth', 
            'location_northing', 'location_easting', 'inspection_date', 
            'inspection_time', 'tape_count_no', 'finding_type',
            'x', 'y', 'reference_leg', 'distance_from_leg', 'nearest_leg',
            'dist_to_nearest_leg', 'face', 'reference_leg_id', 'nearest_leg_id',
            ...(isThicknessTaskLocal ? ['nominal_thickness', 'nominal_wall_thickness', 'wall_thickness', 'nom_wt', 'nom_thickness'] : [])
        ];
        const fieldsResult = jsonFields.length > 0 ? jsonFields : activeFormProps;
        return (fieldsResult || []).filter((p: any) => {
            if (!p || !shouldShowField(p)) return false;
            if (excludedFields.includes(p.name)) return false;
            const nameClean = String(p.name || p.label || '').toLowerCase().replace(/[\s_]+/g, '');
            if (isThicknessTaskLocal && ['nominalthickness', 'nominalwallthickness', 'wallthickness', 'nomwt', 'nomthickness'].includes(nameClean)) {
                return false;
            }
            return true;
        });
    }, [activeSpec, activeFormProps, dynamicProps, selectedComp, isRov]);

    const fieldGroups = React.useMemo(() => {
        if (!resolvedFields) return null;
        const location = resolvedFields.filter((p: any) => p && p.group === 'location');
        const itemDetails = resolvedFields.filter((p: any) => p && p.group === 'item_details');
        const grid = resolvedFields.filter((p: any) => p && (p.group === 'grid' || p.group === 'grid_coordinates'));
        const mgi = resolvedFields.filter((p: any) => p && p.group === 'mgi_thickness');
        const ut = resolvedFields.filter((p: any) => p && p.group === 'ut_thickness');
        const rest = resolvedFields.filter((p: any) => p && !['location', 'item_details', 'grid', 'grid_coordinates', 'mgi_thickness', 'ut_thickness'].includes(p.group));
        return { location, itemDetails, grid, mgi, ut, rest };
    }, [resolvedFields]);

    const isDepActive = !!activeDep && activeDep.raw?.status !== 'COMPLETED';
    const isAtWorksite = React.useMemo(() => {
        const movement = String(currentMovement || '').toUpperCase();
        return [
            "ARRIVED BOTTOM",
            "DIVER AT WORKSITE",
            "DIVER LOCKED OUT",
            "DIVER_EXITING_BELL",
            "DIVER LEFT BELL",
            "AT_WORKSITE",
            "AT WORKSITE",
            "ROV AT THE WORKSITE",
        ].some(ws => movement.includes(ws));
    }, [currentMovement]);
    const hasTape = !!tapeId;
    const isRecording = vidState === 'RECORDING';
    const canCommit = (isDepActive && isAtWorksite && hasTape && isRecording) || isManualOverride || isEditing;

    const issues = React.useMemo(() => {
        const list: string[] = [];
        if (!isDepActive) list.push('Deployment record not active');
        if (!isAtWorksite) list.push('Not at worksite yet');
        if (!hasTape) list.push('No tape selected');
        if (!isRecording) list.push('Video not recording');
        return list;
    }, [isDepActive, isAtWorksite, hasTape, isRecording]);

    const [lastFlaggedThreshold, setLastFlaggedThreshold] = React.useState<number | null>(null);

    const lastMgiCalcKeyRef = React.useRef<string | null>(null);

    const getFormDepth = React.useCallback(() => {
        const candidates = [
            dynamicProps?.verification_depth,
            dynamicProps?.elevation,
            dynamicProps?.depth,
            dynamicProps?.verified_depth,
        ];
        for (const val of candidates) {
            if (val !== undefined && val !== null && String(val).trim() !== '') {
                return String(val);
            }
        }
        if (selectedComp) {
            if (selectedComp.lowestElev && selectedComp.lowestElev !== '-') return selectedComp.lowestElev;
            if (selectedComp.endElev && selectedComp.endElev !== '-') return selectedComp.endElev;
            if (selectedComp.depth && selectedComp.depth !== '-') return selectedComp.depth;
        }
        return '0';
    }, [dynamicProps, selectedComp]);

    const resolveWaterDepth = React.useCallback(() => {
        let wDepth = Math.abs(headerData?.waterDepth || 0);
        if (wDepth === 0 && selectedComp) {
            const lElev = Math.abs(parseFloat(String(selectedComp.lowestElev || selectedComp.depth || '0').replace(/[^\d.-]/g, '')));
            if (!isNaN(lElev) && lElev > 0) wDepth = lElev;
        }
        return wDepth;
    }, [headerData, selectedComp]);

    const getInterpolatedThreshold = (vDepth: any, vUnit: string, wDepth: number, thresholds: any[]) => {
        return calculateInterpolatedMgiThreshold(vDepth, wDepth, thresholds, vUnit);
    };

    React.useEffect(() => {
        if (!activeSpec || !['MGI', 'RMGI', 'DMGI', 'MGROW'].includes(activeSpec.toUpperCase())) return;

        const vDepthRaw = getFormDepth();
        const vDepthUnit = dynamicProps?.verification_depth_unit || 'm';
        const waterDepth = resolveWaterDepth();
        const editRecId = isEditing
            ? (originalRecordContext?.insp_id || originalRecordContext?.id || originalRecordContext?.raw?.insp_id || 'editing')
            : 'new';
        const currentMgiKey = `${editRecId}|${activeSpec.toUpperCase()}|${activeMGIProfile?.id || 'none'}|${vDepthRaw}|${vDepthUnit}|${waterDepth}`;

        const hasExistingSavedMax =
            (dynamicProps?.max_allowable_thickness != null && dynamicProps.max_allowable_thickness !== "") ||
            (dynamicProps?.mgi_profile != null && dynamicProps.mgi_profile !== "");

        let applicableMax: number | null = null;

        // On initial load of an existing record with a saved value, preserve it until elevation/unit/profile changes
        const isInitialEditLoad =
            isEditing &&
            hasExistingSavedMax &&
            (lastMgiCalcKeyRef.current === null || !lastMgiCalcKeyRef.current.startsWith(`${editRecId}|`));

        if (isInitialEditLoad) {
            if (dynamicProps?.max_allowable_thickness != null && dynamicProps.max_allowable_thickness !== "") {
                const num = parseFloat(String(dynamicProps.max_allowable_thickness));
                if (!isNaN(num)) applicableMax = num;
            }
            if (applicableMax === null && dynamicProps?.mgi_profile != null && dynamicProps.mgi_profile !== "") {
                const num = parseFloat(String(dynamicProps.mgi_profile).replace(/[^\d.-]/g, ''));
                if (!isNaN(num)) applicableMax = num;
            }
            lastMgiCalcKeyRef.current = currentMgiKey;
        } else if (lastMgiCalcKeyRef.current !== currentMgiKey) {
            // New record OR elevation/unit/waterDepth/profile changed: recalculate from active MGI profile
            if (activeMGIProfile && activeMGIProfile.thresholds && activeMGIProfile.thresholds.length > 0) {
                applicableMax = calculateInterpolatedMgiThreshold(vDepthRaw, waterDepth, activeMGIProfile.thresholds, vDepthUnit);
                if (applicableMax !== null) {
                    const roundedMax = parseFloat(applicableMax.toFixed(1));
                    applicableMax = roundedMax;
                    const formattedThreshold = `${roundedMax.toFixed(1)}mm`;
                    if (dynamicProps?.mgi_profile !== formattedThreshold && handleDynamicPropChange) {
                        handleDynamicPropChange('mgi_profile', formattedThreshold);
                    }
                    if (dynamicProps?.max_allowable_thickness !== roundedMax && handleDynamicPropChange) {
                        handleDynamicPropChange('max_allowable_thickness', roundedMax);
                    }
                    if (activeMGIProfile?.id && dynamicProps?._mgi_profile_id !== activeMGIProfile.id && handleDynamicPropChange) {
                        handleDynamicPropChange('_mgi_profile_id', activeMGIProfile.id);
                    }
                }
            }
            lastMgiCalcKeyRef.current = currentMgiKey;
        } else {
            // Same record & same elevation/profile: use current value (supports manual MAX override)
            if (dynamicProps?.max_allowable_thickness != null && dynamicProps.max_allowable_thickness !== "") {
                const num = parseFloat(String(dynamicProps.max_allowable_thickness));
                if (!isNaN(num)) applicableMax = num;
            }
            if (applicableMax === null && dynamicProps?.mgi_profile != null && dynamicProps.mgi_profile !== "") {
                const num = parseFloat(String(dynamicProps.mgi_profile).replace(/[^\d.-]/g, ''));
                if (!isNaN(num)) applicableMax = num;
            }
        }

        const timer = setTimeout(() => {
            const thicknessFields = [
                'mgi_hard_thickness_at_12', 'mgi_hard_thickness_at_3', 'mgi_hard_thickness_at_6', 'mgi_hard_thickness_at_9'
            ];
            const maxHardClockT = Math.max(...thicknessFields.map(f => parseFloat(dynamicProps?.[f]) || 0));
            const isRovMgi = Boolean(isRov) || activeSpec.toUpperCase() === 'RMGI';
            const effThkVal = parseFloat(String(dynamicProps?.effective_thickness ?? dynamicProps?.effectiveThickness ?? ''));
            const currentMaxT = isRovMgi
                ? maxHardClockT
                : (!isNaN(effThkVal) && effThkVal > 0 ? effThkVal : maxHardClockT);
            if (applicableMax !== null && currentMaxT > applicableMax) {
                const needsAnomalySwitch = findingType !== 'Anomaly';
                const needsDetailsFill =
                    !anomalyData?.defectCode ||
                    !anomalyData?.defectType ||
                    !anomalyData?.priority ||
                    anomalyData?.defectCode === 'Marine Growth' ||
                    anomalyData?.priority === 'Anomalous' ||
                    Boolean(anomalyData?.rectify);

                if ((lastFlaggedThreshold !== applicableMax && needsAnomalySwitch) || (findingType === 'Anomaly' && needsDetailsFill)) {
                    if (needsAnomalySwitch) {
                        setFindingType('Anomaly');
                    }
                    setLastFlaggedThreshold(applicableMax);

                    // First refer to Defect Criteria rules (activeCriteriaRules) for Anomaly details
                    let matchedRule: any = null;
                    if (Array.isArray(activeCriteriaRules) && activeCriteriaRules.length > 0) {
                        const sortedRules = [...activeCriteriaRules].sort(
                            (a: any, b: any) => (b.evaluationPriority || 0) - (a.evaluationPriority || 0)
                        );

                        // 1. Check rules whose field & threshold condition match current values
                        for (const rule of sortedRules) {
                            const fName = String(rule.fieldName || '*');
                            const targetFields = fName === '*'
                                ? thicknessFields
                                : fName.split(',').map((f: string) => f.trim().toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean);

                            const matchingKeys = fName === '*'
                                ? thicknessFields
                                : Object.keys(dynamicProps || {}).filter((k) => {
                                    const kClean = k.toLowerCase().replace(/[^a-z0-9]/g, '');
                                    return targetFields.some((tf: string) => tf === kClean);
                                });

                            const thresholdField = rule.customParameters?.thresholdField;
                            const resolvedFieldTarget = (() => {
                                if (!thresholdField) return null;
                                let rawRef = dynamicProps?.[thresholdField];
                                if ((rawRef === undefined || rawRef === null || rawRef === '') && thresholdField === 'max_allowable_thickness') {
                                    rawRef = applicableMax ?? dynamicProps?.mgi_profile;
                                }
                                if (rawRef === undefined || rawRef === null || rawRef === '') return null;
                                const parsedRef = parseFloat(String(rawRef).replace(/[^\d.-]/g, ''));
                                return isNaN(parsedRef) ? null : parsedRef;
                            })();

                            let ruleMatched = false;
                            for (const field of matchingKeys) {
                                const rawVal = dynamicProps?.[field];
                                if (rawVal === undefined || rawVal === null || rawVal === '') continue;
                                const numVal = parseFloat(String(rawVal));
                                if (!isNaN(numVal) && rule.thresholdOperator && (resolvedFieldTarget !== null || (rule.thresholdValue !== undefined && rule.thresholdValue !== null))) {
                                    const target = resolvedFieldTarget !== null ? resolvedFieldTarget : Number(rule.thresholdValue);
                                    if (rule.thresholdOperator === '>') ruleMatched = numVal > target;
                                    else if (rule.thresholdOperator === '<') ruleMatched = numVal < target;
                                    else if (rule.thresholdOperator === '>=') ruleMatched = numVal >= target;
                                    else if (rule.thresholdOperator === '<=') ruleMatched = numVal <= target;
                                    else if (rule.thresholdOperator === '==') ruleMatched = numVal === target;
                                    else if (rule.thresholdOperator === '!=') ruleMatched = numVal !== target;
                                }
                                if (ruleMatched) break;
                            }
                            if (ruleMatched) {
                                matchedRule = rule;
                                break;
                            }
                        }

                        // 2. If no static threshold matched (dynamic MGI profile threshold breached), pick MGI-targeted criteria rule
                        if (!matchedRule) {
                            const mgiKeywords = ['effective_thickness', 'effectivethickness', 'mgi_hard_thickness', 'mgihardthickness', 'marine_growth', 'marinegrowth', 'hard_growth', 'hardgrowth', 'mgi_profile', 'mgiprofile'];
                            matchedRule = sortedRules.find((rule: any) => {
                                if (rule.customParameters?.thresholdField === 'max_allowable_thickness') return true;
                                const fClean = String(rule.fieldName || '').toLowerCase().replace(/\s+/g, '');
                                if (mgiKeywords.some((kw) => fClean.includes(kw))) return true;
                                const dcDesc = String(
                                    defectCodes?.find((c: any) => String(c.lib_id) === String(rule.defectCodeId) || String(c.lib_desc).toLowerCase() === String(rule.defectCodeId || '').toLowerCase())?.lib_desc || ''
                                ).toLowerCase();
                                return dcDesc.includes('marine growth') || dcDesc.includes('mgi');
                            }) || null;
                        }
                    }

                    const resolvedCode = matchedRule?.defectCodeId
                        ? (defectCodes?.find((c: any) => String(c.lib_id) === String(matchedRule.defectCodeId) || String(c.lib_desc).toLowerCase() === String(matchedRule.defectCodeId || '').toLowerCase())?.lib_desc || '')
                        : (defectCodes?.find((c: any) => {
                            const d = String(c.lib_desc || '').toLowerCase();
                            return d.includes('marine growth') || d.includes('mgi');
                        })?.lib_desc || '');

                    const resolvedType = matchedRule?.defectTypeId
                        ? (allDefectTypes?.find((t: any) => String(t.lib_id) === String(matchedRule.defectTypeId) || String(t.lib_desc).toLowerCase() === String(matchedRule.defectTypeId || '').toLowerCase())?.lib_desc || '')
                        : '';

                    const resolvedPriority = matchedRule?.priorityId
                        ? (priorities?.find((p: any) => String(p.lib_id) === String(matchedRule.priorityId) || String(p.lib_desc).toLowerCase() === String(matchedRule.priorityId || '').toLowerCase())?.lib_desc || '')
                        : '';

                    if (matchedRule?.id && setLastAutoMatchedRuleId) {
                        setLastAutoMatchedRuleId(matchedRule.id);
                    }

                    setAnomalyData((prev: any) => {
                        const cleanRef = String(prev.referenceNo || '').trim().replace(/R$/, '');
                        return {
                            ...prev,
                            defectCode: resolvedCode || (prev.defectCode === 'Marine Growth' ? '' : prev.defectCode),
                            defectType: resolvedType || prev.defectType,
                            priority: resolvedPriority || (prev.priority === 'Anomalous' ? '' : prev.priority),
                            rectify: false,
                            rectifiedDate: '',
                            rectifiedRemarks: '',
                            referenceNo: cleanRef,
                            description: matchedRule?.alertMessage
                                ? `${matchedRule.alertMessage} (Depth: ${getFormDepth()}${dynamicProps?.verification_depth_unit || 'm'}, Threshold: ${applicableMax!.toFixed(1)}mm, Measured: ${currentMaxT}mm)`
                                : `MGI Thickness threshold breached. Depth: ${getFormDepth()}${dynamicProps?.verification_depth_unit || 'm'}. Threshold: ${applicableMax!.toFixed(1)}mm. Measured: ${currentMaxT}mm.`,
                        };
                    });
                    if (needsAnomalySwitch) {
                        toast.warning(`MGI Threshold Breached (${applicableMax.toFixed(1)}mm)! Switch to Anomaly detected.`, {
                            description: `Measured ${currentMaxT}mm at ${getFormDepth()}${dynamicProps?.verification_depth_unit || 'm'} depth.`
                        });
                    }
                }
            } else if (
                lastFlaggedThreshold === applicableMax &&
                findingType === 'Anomaly' &&
                (anomalyData.defectCode === 'Marine Growth' || String(anomalyData.description || '').includes('MGI Thickness threshold breached'))
            ) {
                setLastFlaggedThreshold(null);
            }
        }, 700);
        return () => clearTimeout(timer);
    }, [
        dynamicProps?.mgi_hard_thickness_at_12,
        dynamicProps?.mgi_hard_thickness_at_3,
        dynamicProps?.mgi_hard_thickness_at_6,
        dynamicProps?.mgi_hard_thickness_at_9,
        dynamicProps?.marine_growth_hard,
        dynamicProps?.hard_growth,
        dynamicProps?.effective_thickness,
        dynamicProps?.verification_depth,
        dynamicProps?.verification_depth_unit,
        dynamicProps?.elevation,
        dynamicProps?.depth,
        dynamicProps?.verified_depth,
        dynamicProps?.mgi_profile,
        dynamicProps?.max_allowable_thickness,
        activeMGIProfile,
        headerData.waterDepth,
        activeSpec,
        selectedComp.depth,
        selectedComp.lowestElev,
        selectedComp.endElev,
        isEditing,
        originalRecordContext?.insp_id,
        originalRecordContext?.id,
        getFormDepth,
        resolveWaterDepth,
        activeCriteriaRules,
        defectCodes,
        allDefectTypes,
        priorities
    ]);

    React.useEffect(() => {
        if (!activeSpec || (activeSpec.toUpperCase() !== 'UTWTK' && activeSpec.toUpperCase() !== 'RUTWT' && activeSpec.toUpperCase() !== 'DUTWT' && activeSpec.toUpperCase() !== 'SZONE' && activeSpec.toUpperCase() !== 'RSZCI' && activeSpec.toUpperCase() !== 'DSZCI')) return;
        
        const readings: number[] = [];
        const r3 = parseFloat(dynamicProps?.ut_3_o_clock);
        if (!isNaN(r3)) readings.push(r3);
        const r6 = parseFloat(dynamicProps?.ut_6_o_clock);
        if (!isNaN(r6)) readings.push(r6);
        const r9 = parseFloat(dynamicProps?.ut_9_o_clock);
        if (!isNaN(r9)) readings.push(r9);
        const r12 = parseFloat(dynamicProps?.ut_12_o_clock);
        if (!isNaN(r12)) readings.push(r12);
        if (Array.isArray(dynamicProps?.ut_readings_additional)) {
            dynamicProps.ut_readings_additional.forEach((item: any) => {
                const addR = parseFloat(item.reading);
                if (!isNaN(addR)) readings.push(addR);
            });
        }
        
        let min = 0;
        let avg = 0;
        let max = 0;
        
        if (readings.length > 0) {
            const sum = readings.reduce((a, b) => a + b, 0);
            avg = sum / readings.length;
            min = Math.min(...readings);
            max = Math.max(...readings);
            
            if (handleDynamicPropChange) {
                const fmtAvg = parseFloat(avg.toFixed(2));
                const fmtMin = parseFloat(min.toFixed(2));
                const fmtMax = parseFloat(max.toFixed(2));
                if (parseFloat(dynamicProps?.avg_reading) !== fmtAvg) handleDynamicPropChange('avg_reading', fmtAvg);
                if (parseFloat(dynamicProps?.min_reading) !== fmtMin) handleDynamicPropChange('min_reading', fmtMin);
                if (parseFloat(dynamicProps?.max_reading) !== fmtMax) handleDynamicPropChange('max_reading', fmtMax);
            }
        } else {
            const minRaw = dynamicProps?.min_reading;
            min = (minRaw === undefined || minRaw === null || minRaw === "") ? 0 : parseFloat(minRaw);
            if (isNaN(min)) min = 0;
        }

        const ntRaw = dynamicProps?.nominal_thickness;
        const nt = (ntRaw === undefined || ntRaw === null || ntRaw === "") ? 0 : parseFloat(ntRaw);
        const safeNt = isNaN(nt) ? 0 : nt;

        let loss: number = 0;
        let pctLoss: number = 0;

        loss = safeNt - min;
        // Don't cap loss at 0, allow negative if min > nt, but if safeNt is 0 and min is 0, loss is 0.
        if (safeNt > 0) {
            pctLoss = (loss / safeNt) * 100;
        } else {
            pctLoss = 0;
        }

        if (handleDynamicPropChange) {
            const fmtLoss = parseFloat(loss.toFixed(2));
            const fmtPctLoss = parseFloat(pctLoss.toFixed(2));
            
            if (parseFloat(dynamicProps?.wall_thickness_loss || "NaN") !== fmtLoss && (dynamicProps?.wall_thickness_loss !== "" || fmtLoss !== 0)) {
                 handleDynamicPropChange('wall_thickness_loss', fmtLoss);
            }
            if (parseFloat(dynamicProps?.['%_wall_thickness_loss'] || "NaN") !== fmtPctLoss && (dynamicProps?.['%_wall_thickness_loss'] !== "" || fmtPctLoss !== 0)) {
                 handleDynamicPropChange('%_wall_thickness_loss', fmtPctLoss);
            }
        }
    }, [dynamicProps?.ut_3_o_clock, dynamicProps?.ut_6_o_clock, dynamicProps?.ut_9_o_clock, dynamicProps?.ut_12_o_clock, dynamicProps?.nominal_thickness, dynamicProps?.min_reading, dynamicProps?.ut_readings_additional, activeSpec]);

    // Auto-calculate Bolts Missing Percentage for Member and Brace in BSINS
    React.useEffect(() => {
        if (!handleDynamicPropChange) return;
        const specStr = String(activeSpec || '').toUpperCase();
        const isBSINS = specStr === 'BSINS' || specStr.includes('BOLTED SUPPORT');
        if (!isBSINS) return;

        const pairs = [
            { presKey: 'no_bolts_pres_memb', missKey: 'no_bolts_miss_memb', pctKey: 'percentage_bolts_miss_memb' },
            { presKey: 'no_bolts_pres_brace', missKey: 'no_bolts_miss_brace', pctKey: 'percentage_bolts_miss_brace' },
        ];

        for (const { presKey, missKey, pctKey } of pairs) {
            const presRaw = dynamicProps?.[presKey];
            const missRaw = dynamicProps?.[missKey];

            const hasPres = presRaw !== undefined && presRaw !== null && String(presRaw).trim() !== '';
            const hasMiss = missRaw !== undefined && missRaw !== null && String(missRaw).trim() !== '';

            if (!hasPres && !hasMiss) {
                if (dynamicProps?.[pctKey] !== undefined && dynamicProps?.[pctKey] !== '') {
                    handleDynamicPropChange(pctKey, '');
                }
                continue;
            }

            const pres = hasPres ? parseFloat(String(presRaw)) : 0;
            const miss = hasMiss ? parseFloat(String(missRaw)) : 0;
            const safePres = isNaN(pres) || pres < 0 ? 0 : pres;
            const safeMiss = isNaN(miss) || miss < 0 ? 0 : miss;
            const total = safePres + safeMiss;

            const fmtPct = total > 0 ? parseFloat(((safeMiss / total) * 100).toFixed(2)) : 0;
            const currRaw = dynamicProps?.[pctKey];
            const currNum = currRaw === undefined || currRaw === null || currRaw === '' ? NaN : parseFloat(String(currRaw));

            if (currNum !== fmtPct) {
                handleDynamicPropChange(pctKey, fmtPct);
            }
        }
    }, [dynamicProps?.no_bolts_pres_memb, dynamicProps?.no_bolts_miss_memb, dynamicProps?.no_bolts_pres_brace, dynamicProps?.no_bolts_miss_brace, activeSpec]);

    React.useEffect(() => {
        const specStr = String(activeSpec || '').toUpperCase();
        const specName = (allInspectionTypes?.find(t => t.code === activeSpec)?.name || '').toUpperCase();
        const keys = Object.keys(dynamicProps || {});
        const isMG = specStr.includes('MGROW') || specStr.includes('RMGI') || specStr.includes('MARINE GROWTH') || specName.includes('MARINE GROWTH') || keys.some(k => k.toLowerCase().includes('circumferential')) || keys.some(k => k.toLowerCase().replace(/[\s_]/g, '') === 'effectivethickness');
        if (!isMG) return;
        const timer = setTimeout(() => {
            const getVal = (baseName: string) => {
                if (!dynamicProps) return 0;
                const target = baseName.toLowerCase().replace(/[\s_]/g, '');
                const matchingKeys = Object.keys(dynamicProps).filter(k => k.toLowerCase().replace(/[\s_]/g, '') === target);
                if (matchingKeys.length === 0) return 0;
                const preferredKey = matchingKeys.find(k => k !== baseName) || matchingKeys[0];
                return parseFloat(dynamicProps[preferredKey]) || 0;
            };
            const c1 = getVal('circumferential_measurement_5m_above');
            const c2 = getVal('circumferential_measurement_0m');
            const c3 = getVal('circumferential_measurement_5m_below');
            const nominalDia = getVal('nominal_diameter');
            const enteredC = [c1, c2, c3].filter((v) => v > 0);
            const avgC = enteredC.length > 0 ? enteredC.reduce((sum, v) => sum + v, 0) / enteredC.length : 0;
            const h12 = getVal('mgi_hard_thickness_at_12');
            const h3 = getVal('mgi_hard_thickness_at_3');
            const h6 = getVal('mgi_hard_thickness_at_6');
            const h9 = getVal('mgi_hard_thickness_at_9');
            const maxHard = Math.max(h12, h3, h6, h9, 0);
            // ROV / RMGI: always based on highest Hard thickness; Diving MGROW: Priority 1 circumference, Priority 2 max Hard thickness
            const isRovMgi = Boolean(isRov) || specStr === 'RMGI';
            const circEt = avgC > 0 ? Math.max(0, ((avgC / 3.142) - nominalDia) / 2) : 0;
            const etValue = isRovMgi
                ? maxHard
                : (avgC > 0 ? circEt : maxHard);
            const roundedET = parseFloat(etValue.toFixed(2));
            const etKey = Object.keys(dynamicProps || {}).find(k => k.toLowerCase().replace(/[\s_]/g, '') === 'effectivethickness') || 'effective_thickness';
            const currentETVal = parseFloat(dynamicProps?.[etKey]);
            if (handleDynamicPropChange && (isNaN(currentETVal) || Math.abs(currentETVal - roundedET) > 0.01)) {
                handleDynamicPropChange(etKey, roundedET);
            }
        }, 600);
        return () => clearTimeout(timer);
    }, [dynamicProps, activeSpec, allInspectionTypes]);

    const isThicknessTask = React.useMemo(() => {
        const code = String(activeSpec || '').toUpperCase().trim();
        const targetCodes = [
            'RISER', 'DRISR', 'RRISI', 'RRISR',
            'SZONE', 'DSZCI', 'RSZCI', 'SZCI',
            'UTWTK', 'DUTWT', 'RUTWT', 'UTWT'
        ];
        return targetCodes.some(tc => code.includes(tc) || tc.includes(code));
    }, [activeSpec]);

    const compNomThickness = React.useMemo(() => {
        if (!selectedComp) return null;
        const sources = [
            selectedComp,
            selectedComp.spec,
            selectedComp.raw,
            selectedComp.raw?.spec,
            selectedComp.raw?.metadata,
            selectedComp.metadata,
            selectedComp.data
        ];
        const keys = [
            'nom_wt',
            'nominal_wall_thickness',
            'nominal_thickness',
            'wall_thickness',
            'nom_thickness',
            'wt',
            'nominal_wt',
            'wt_nom',
            'design_wt',
            'pipe_wt',
            'thickness'
        ];

        for (const src of sources) {
            if (!src) continue;
            for (const k of keys) {
                const val = src[k];
                if (val !== undefined && val !== null && val !== '' && val !== '-') {
                    const num = parseFloat(String(val));
                    if (!isNaN(num) && num > 0) {
                        return num;
                    }
                }
            }
        }
        return null;
    }, [selectedComp]);

    const activeNomThk = React.useMemo(() => {
        const raw = dynamicProps?.nominal_thickness || 
                    dynamicProps?.nominal_wall_thickness || 
                    dynamicProps?.wall_thickness || 
                    dynamicProps?.nom_wt || 
                    compNomThickness || 
                    0;
        const num = parseFloat(String(raw));
        return (!isNaN(num) && num > 0) ? num : 0;
    }, [dynamicProps, compNomThickness]);

    const calc12PctVal = activeNomThk > 0 ? parseFloat((activeNomThk * 0.125).toFixed(3)) : null;
    const calc25PctVal = activeNomThk > 0 ? parseFloat((activeNomThk * 0.25).toFixed(3)) : null;

    const utStatusInfo = React.useMemo(() => {
        if (!activeNomThk || activeNomThk <= 0) return null;

        const readings: number[] = [];
        const r3 = parseFloat(dynamicProps?.ut_3_o_clock); if (!isNaN(r3) && r3 > 0) readings.push(r3);
        const r6 = parseFloat(dynamicProps?.ut_6_o_clock); if (!isNaN(r6) && r6 > 0) readings.push(r6);
        const r9 = parseFloat(dynamicProps?.ut_9_o_clock); if (!isNaN(r9) && r9 > 0) readings.push(r9);
        const r12 = parseFloat(dynamicProps?.ut_12_o_clock); if (!isNaN(r12) && r12 > 0) readings.push(r12);
        if (Array.isArray(dynamicProps?.ut_readings_additional)) {
            dynamicProps.ut_readings_additional.forEach((item: any) => {
                const addR = parseFloat(item.reading);
                if (!isNaN(addR) && addR > 0) readings.push(addR);
            });
        }

        const minRaw = dynamicProps?.min_reading;
        if (minRaw !== undefined && minRaw !== null && minRaw !== '') {
            const parsedMin = parseFloat(String(minRaw));
            if (!isNaN(parsedMin) && parsedMin > 0) readings.push(parsedMin);
        }

        if (readings.length === 0) return null;

        const minReading = Math.min(...readings);
        const thicknessLoss = Math.max(0, activeNomThk - minReading);
        const lossPercentage = (thicknessLoss / activeNomThk) * 100;

        let status: 'ACCEPTABLE' | 'DEGRADED' | 'CRITICAL';
        let statusLabel: string;
        let badgeColor: string;
        let textColor: string;
        let bgCard: string;

        if (lossPercentage >= 25) {
            status = 'CRITICAL';
            statusLabel = `>= 25% Loss (Critical Anomaly)`;
            badgeColor = `bg-rose-600 text-white border-rose-700`;
            textColor = `text-rose-700 dark:text-rose-300`;
            bgCard = `bg-rose-50/90 dark:bg-rose-950/50 border-rose-300 dark:border-rose-900`;
        } else if (lossPercentage >= 12.5) {
            status = 'DEGRADED';
            statusLabel = `>= 12.5% Loss (Degraded)`;
            badgeColor = `bg-amber-500 text-white border-amber-600`;
            textColor = `text-amber-800 dark:text-amber-300`;
            bgCard = `bg-amber-50/90 dark:bg-amber-950/50 border-amber-300 dark:border-amber-900`;
        } else {
            status = 'ACCEPTABLE';
            statusLabel = `< 12.5% Loss (Acceptable)`;
            badgeColor = `bg-emerald-600 text-white border-emerald-700`;
            textColor = `text-emerald-700 dark:text-emerald-300`;
            bgCard = `bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-900`;
        }

        return {
            minReading,
            thicknessLoss: parseFloat(thicknessLoss.toFixed(2)),
            lossPercentage: parseFloat(lossPercentage.toFixed(2)),
            status,
            statusLabel,
            badgeColor,
            textColor,
            bgCard
        };
    }, [activeNomThk, dynamicProps?.ut_3_o_clock, dynamicProps?.ut_6_o_clock, dynamicProps?.ut_9_o_clock, dynamicProps?.ut_12_o_clock, dynamicProps?.min_reading, dynamicProps?.ut_readings_additional]);

    // Synchronize nominal wall thickness from selected component spec if not set
    React.useEffect(() => {
        if ((isThicknessTask || compNomThickness) && handleDynamicPropChange) {
            if (compNomThickness && compNomThickness > 0) {
                const curNt = parseFloat(dynamicProps?.nominal_thickness || dynamicProps?.nominal_wall_thickness || dynamicProps?.wall_thickness || dynamicProps?.nom_wt || '');
                if (isNaN(curNt) || curNt === 0) {
                    handleDynamicPropChange('nominal_thickness', compNomThickness);
                    handleDynamicPropChange('nominal_wall_thickness', compNomThickness);
                    handleDynamicPropChange('wall_thickness', compNomThickness);
                    handleDynamicPropChange('nom_wt', compNomThickness);
                }
            }
        }
    }, [selectedComp, isThicknessTask, compNomThickness, isEditing]);

    // Keep calculated 12.5% and 25% thresholds synced in dynamicProps
    React.useEffect(() => {
        if (isThicknessTask && activeNomThk > 0 && handleDynamicPropChange) {
            if (calc12PctVal !== null && parseFloat(dynamicProps?.nom_wt_12_percent) !== calc12PctVal) {
                handleDynamicPropChange('nom_wt_12_percent', calc12PctVal);
            }
            if (calc25PctVal !== null && parseFloat(dynamicProps?.nom_wt_25_percent) !== calc25PctVal) {
                handleDynamicPropChange('nom_wt_25_percent', calc25PctVal);
            }
        }
    }, [isThicknessTask, activeNomThk, calc12PctVal, calc25PctVal]);

    // Auto-flag Anomaly for Physical Damages / Loss >= 25% of Nominal Thickness
    React.useEffect(() => {
        if (!isThicknessTask || activeNomThk <= 0 || calc25PctVal === null || calc12PctVal === null) return;

        const damageDepthRaw = dynamicProps?.damage_depth || 
                               dynamicProps?.depth_of_damage || 
                               dynamicProps?.max_depth || 
                               dynamicProps?.pit_depth || 
                               dynamicProps?.pitting_depth || 
                               dynamicProps?.indentation_depth || 
                               dynamicProps?.corrosion_depth || 
                               dynamicProps?.metal_loss_depth || 
                               0;
        const damageDepth = parseFloat(String(damageDepthRaw)) || 0;
        const wtLoss = parseFloat(String(dynamicProps?.wall_thickness_loss || 0)) || 0;

        let utwtLoss = 0;
        const minReadingRaw = dynamicProps?.min_reading;
        if (minReadingRaw !== undefined && minReadingRaw !== null && minReadingRaw !== '') {
            const minReading = parseFloat(String(minReadingRaw));
            if (!isNaN(minReading) && minReading > 0 && minReading < activeNomThk) {
                utwtLoss = activeNomThk - minReading;
            }
        }

        const maxObservedLoss = Math.max(damageDepth, wtLoss, utwtLoss);

        if (maxObservedLoss >= calc25PctVal) {
            if (findingType !== 'Anomaly') {
                setFindingType('Anomaly');
                setAnomalyData((prev: any) => ({
                    ...prev,
                    defectCode: prev.defectCode || 'Physical Damage / Metal Loss',
                    description: `Breached 25% Nominal Wall Thickness threshold (${calc25PctVal.toFixed(2)}mm / 25%). Measured damage/wall loss depth: ${maxObservedLoss.toFixed(2)}mm.`,
                    priority: 'Anomalous'
                }));
                toast.warning(`25% Nominal Thickness Threshold Breached (${calc25PctVal.toFixed(2)}mm)!`, {
                    description: `Observed loss/depth: ${maxObservedLoss.toFixed(2)}mm (>= 25% of ${activeNomThk}mm). Switched to Anomaly.`
                });
            }
        } else if (maxObservedLoss >= calc12PctVal && maxObservedLoss < calc25PctVal) {
            if (findingType !== 'Anomaly' && findingType !== 'Finding') {
                setFindingType('Finding');
                toast.info(`12.5% Nominal Thickness Threshold Reached (${calc12PctVal.toFixed(2)}mm)`, {
                    description: `Observed loss/depth: ${maxObservedLoss.toFixed(2)}mm (>= 12.5% of ${activeNomThk}mm).`
                });
            }
        }
    }, [isThicknessTask, activeNomThk, calc12PctVal, calc25PctVal, dynamicProps?.damage_depth, dynamicProps?.depth_of_damage, dynamicProps?.max_depth, dynamicProps?.pit_depth, dynamicProps?.pitting_depth, dynamicProps?.indentation_depth, dynamicProps?.corrosion_depth, dynamicProps?.metal_loss_depth, dynamicProps?.wall_thickness_loss, dynamicProps?.min_reading]);

    React.useEffect(() => {
        if (!isEditing && selectedComp && handleDynamicPropChange && Array.isArray(activeFormProps)) {
            const hasNominalDiameter = activeFormProps.some((p: any) => String(p.name || p.label || '').toLowerCase().replace(/[\s_]+/g, '').includes('nominaldiameter'));
            const hasNominalThickness = activeFormProps.some((p: any) => {
                const nameStr = String(p.name || p.label || '').toLowerCase().replace(/[\s_]+/g, '');
                return nameStr.includes('nominalwallthickness') || nameStr.includes('nominalthickness');
            });
            if (hasNominalDiameter && (dynamicProps?.nominal_diameter === undefined || dynamicProps?.nominal_diameter === null || dynamicProps?.nominal_diameter === "")) {
                const compDia = selectedComp?.nominal_diameter || selectedComp?.raw?.nominal_diameter || selectedComp?.diameter || selectedComp?.raw?.diameter;
                if (compDia !== undefined && compDia !== null && compDia !== "" && compDia !== "-") handleDynamicPropChange('nominal_diameter', compDia);
            }
            if (hasNominalThickness) {
                const compThk = compNomThickness || selectedComp?.nominal_thickness || selectedComp?.nominal_wall_thickness || selectedComp?.raw?.nominal_thickness || selectedComp?.raw?.nominal_wall_thickness || selectedComp?.wall_thickness || selectedComp?.raw?.wall_thickness || selectedComp?.thickness;
                if (compThk !== undefined && compThk !== null && compThk !== "" && compThk !== "-") {
                    if (dynamicProps?.nominal_thickness === undefined || dynamicProps?.nominal_thickness === null || dynamicProps?.nominal_thickness === "") handleDynamicPropChange('nominal_thickness', compThk);
                    if (dynamicProps?.nominal_wall_thickness === undefined || dynamicProps?.nominal_wall_thickness === null || dynamicProps?.nominal_wall_thickness === "") handleDynamicPropChange('nominal_wall_thickness', compThk);
                }
            }
        }
    }, [selectedComp, activeSpec, activeFormProps, isEditing, compNomThickness]);

    // Auto-populate / auto-update Anode Type from selected Anode component specification
    const lastAutoAnodeKeyRef = React.useRef<string>("");
    React.useEffect(() => {
        if (isEditing || !selectedComp || !handleDynamicPropChange) return;
        const fieldsList = Array.isArray(resolvedFields) && resolvedFields.length > 0 ? resolvedFields : (activeFormProps || []);
        const hasAnodeTypeField = fieldsList.some((p: any) => p?.name === 'anode_type');
        if (!hasAnodeTypeField) return;

        const rawMeta = typeof selectedComp?.raw?.metadata === 'string'
            ? (() => { try { return JSON.parse(selectedComp.raw.metadata); } catch { return {}; } })()
            : (selectedComp?.raw?.metadata || selectedComp?.metadata || {});
        const compAnodeTypeRaw =
            rawMeta?.additionalInfo?.thetype ??
            rawMeta?.anodeType ??
            rawMeta?.anode_type ??
            selectedComp?.anode_type ??
            "";
        const compAnodeTypeStr = String(compAnodeTypeRaw || "").trim();
        if (!compAnodeTypeStr) return;

        const compKey = `${selectedComp?.id || selectedComp?.name || ''}_${activeSpec || ''}_${compAnodeTypeStr}`;
        if (lastAutoAnodeKeyRef.current === compKey && dynamicProps?.anode_type) return;

        // Match against ANOD_TYP library options if loaded
        const anodLib = libOptionsMap?.['ANOD_TYP'] || [];
        let resolvedVal = compAnodeTypeStr;
        if (Array.isArray(anodLib) && anodLib.length > 0) {
            const needle = compAnodeTypeStr.toLowerCase();
            const match = anodLib.find((o: any) => {
                if (typeof o === 'string') return o.toLowerCase() === needle;
                const candidates = [o.lib_id, o.value, o.code, o.lib_desc, o.label, o.name]
                    .filter((x) => x !== undefined && x !== null)
                    .map((x) => String(x).trim().toLowerCase());
                return candidates.includes(needle);
            });
            if (match) {
                resolvedVal = typeof match === 'string'
                    ? match
                    : String(match.lib_desc ?? match.label ?? match.value ?? match.lib_id ?? compAnodeTypeStr);
            }
        }

        if (String(dynamicProps?.anode_type || '').trim() !== resolvedVal) {
            handleDynamicPropChange('anode_type', resolvedVal);
        }
        lastAutoAnodeKeyRef.current = compKey;
    }, [selectedComp, activeSpec, resolvedFields, activeFormProps, isEditing, libOptionsMap]);

    React.useEffect(() => {
        if (!isEditing && activeSpec?.toUpperCase() === 'RSEAB' && handleDynamicPropChange) {
            const currentDepth = dynamicProps?.verification_depth;
            const targetDepth = (selectedComp.lowestElev && selectedComp.lowestElev !== '-') ? selectedComp.lowestElev : ((selectedComp.endElev && selectedComp.endElev !== '-') ? selectedComp.endElev : (selectedComp.depth ? selectedComp.depth.replace(/[^\d.-]/g, '') : null));
            if ((currentDepth === undefined || currentDepth === null || currentDepth === "" || currentDepth === 0 || currentDepth === "0") && targetDepth) handleDynamicPropChange('verification_depth', targetDepth);
        }
    }, [activeSpec, selectedComp, isEditing, dynamicProps]);

    React.useEffect(() => {
        if (!isEditing && handleDynamicPropChange) {
            const today = new Date();
            const yyyy = today.getFullYear();
            const mm = String(today.getMonth() + 1).padStart(2, '0');
            const dd = String(today.getDate()).padStart(2, '0');
            const formattedDate = `${yyyy}-${mm}-${dd}`;
            const formattedTime = today.toTimeString().split(' ')[0];
            
            if (!dynamicProps?.inspection_date) {
                handleDynamicPropChange('inspection_date', formattedDate);
            }
            if (!dynamicProps?.inspection_time) {
                handleDynamicPropChange('inspection_time', formattedTime);
            }
            if ((dynamicProps?.tape_count_no === undefined || dynamicProps?.tape_count_no === '' || dynamicProps?.tape_count_no === '00:00:00') && vidTimer !== undefined) {
                handleDynamicPropChange('tape_count_no', formatTime(vidTimer));
            }
        }
    }, [isEditing, activeSpec, selectedComp, vidTimer]);

    const availableFieldNames = React.useMemo(() => {
        return (resolvedFields || []).map((f: any) => f?.name).filter(Boolean);
    }, [resolvedFields]);

    const handleVoiceExtractionApplied = React.useCallback((parsed: any) => {
        if (!parsed) return;

        // 1. Set Raw Voice Transcript
        if (parsed.raw_transcript && handleDynamicPropChange) {
            handleDynamicPropChange('raw_voice_transcript', parsed.raw_transcript);
        }

        // 2. Auto-populate Form Props
        if (parsed.extracted_fields && handleDynamicPropChange) {
            const lowerTranscript = String(parsed.raw_transcript || "").toLowerCase();
            const isExplicitAdditionalCp = 
                lowerTranscript.includes("another cp") ||
                lowerTranscript.includes("second cp") ||
                lowerTranscript.includes("2nd cp") ||
                lowerTranscript.includes("3rd cp") ||
                lowerTranscript.includes("third cp") ||
                lowerTranscript.includes("additional cp") ||
                lowerTranscript.includes("extra cp") ||
                lowerTranscript.includes("subsequent cp");

            const isExplicitAdditionalUt = 
                lowerTranscript.includes("another ut") ||
                lowerTranscript.includes("second ut") ||
                lowerTranscript.includes("2nd ut") ||
                lowerTranscript.includes("3rd ut") ||
                lowerTranscript.includes("third ut") ||
                lowerTranscript.includes("additional ut") ||
                lowerTranscript.includes("extra ut") ||
                lowerTranscript.includes("another thickness") ||
                lowerTranscript.includes("additional thickness");

            const hasExistingPrimaryCp = 
                dynamicProps?.cp_rdg !== undefined && 
                dynamicProps?.cp_rdg !== null && 
                dynamicProps?.cp_rdg !== "" && 
                dynamicProps?.cp_rdg !== "--";

            Object.entries(parsed.extracted_fields).forEach(([key, val]) => {
                if (val !== undefined && val !== null && val !== "") {
                    if ((key === 'cp_rdg' || key === 'cp_fg_rdg' || key === 'cp_reading' || key === 'cp') && isExplicitAdditionalCp && hasExistingPrimaryCp) {
                        return; // Do not overwrite primary CP if user explicitly requested an additional CP
                    }
                    if ((key.startsWith('ut_') || key === 'min_reading') && isExplicitAdditionalUt) {
                        return; // Do not overwrite default UT columns if user explicitly requested an additional UT
                    }
                    handleDynamicPropChange(key, val);
                }
            });

            // Explicit CP field alias synchronization for all spec variants (cp_rdg, cp_fg_rdg, cp_reading, cp)
            const cpVal = parsed.extracted_fields.cp_rdg ?? 
                          parsed.extracted_fields.cp_fg_rdg ?? 
                          parsed.extracted_fields.cp_reading ?? 
                          parsed.extracted_fields.cp ??
                          parsed.extracted_fields.cp_potential;
            if (cpVal !== undefined && cpVal !== null && cpVal !== "") {
                if (isExplicitAdditionalCp && hasExistingPrimaryCp) {
                    // Route to additional CP readings table instead of overwriting the first one
                    const existingCp = Array.isArray(dynamicProps?.cp_rdg_additional) 
                        ? dynamicProps.cp_rdg_additional 
                        : (Array.isArray(dynamicProps?.cp_readings_additional) ? dynamicProps.cp_readings_additional : []);
                    const newEntry = {
                        id: Math.random().toString(36).substring(2, 9),
                        reading: cpVal,
                        location: 'Additional CP',
                        notes: 'Voice captured',
                    };
                    handleDynamicPropChange('cp_rdg_additional', [...existingCp, newEntry]);
                    handleDynamicPropChange('cp_readings_additional', [...existingCp, newEntry]);
                } else {
                    handleDynamicPropChange('cp_rdg', cpVal);
                    handleDynamicPropChange('cp_fg_rdg', cpVal);
                    handleDynamicPropChange('cp_reading', cpVal);
                    handleDynamicPropChange('cp', cpVal);
                }
            }

            // Explicit Additional UT check when speaking "another UT reading"
            if (isExplicitAdditionalUt) {
                const rawUtVal = parsed.extracted_fields.ut_12_o_clock ?? 
                                 parsed.extracted_fields.ut_3_o_clock ?? 
                                 parsed.extracted_fields.ut_6_o_clock ?? 
                                 parsed.extracted_fields.ut_9_o_clock ?? 
                                 parsed.extracted_fields.min_reading;
                if (rawUtVal !== undefined && rawUtVal !== null && rawUtVal !== "") {
                    const existingUt = Array.isArray(dynamicProps?.ut_readings_additional) ? dynamicProps.ut_readings_additional : [];
                    const newUtEntry = {
                        id: Math.random().toString(36).substring(2, 9),
                        reading: rawUtVal,
                        location: 'Additional UT',
                        notes: 'Voice captured',
                    };
                    handleDynamicPropChange('ut_readings_additional', [...existingUt, newUtEntry]);
                }
            }

            // Explicit Marine Growth (Hard & Soft) alias synchronization
            const hardMgVal = parsed.extracted_fields.marine_growth_hard ?? 
                              parsed.extracted_fields.mgi_hard_growth ?? 
                              parsed.extracted_fields.mgi_hard_coverage ?? 
                              parsed.extracted_fields.hard_coverage;
            if (hardMgVal !== undefined && hardMgVal !== null && hardMgVal !== "") {
                handleDynamicPropChange('marine_growth_hard', hardMgVal);
                handleDynamicPropChange('mgi_hard_growth', hardMgVal);
                handleDynamicPropChange('mgi_hard_coverage', hardMgVal);
            }

            const softMgVal = parsed.extracted_fields.marine_growth_soft ?? 
                              parsed.extracted_fields.mgi_soft_growth ?? 
                              parsed.extracted_fields.mgi_soft_coverage ?? 
                              parsed.extracted_fields.soft_coverage;
            if (softMgVal !== undefined && softMgVal !== null && softMgVal !== "") {
                handleDynamicPropChange('marine_growth_soft', softMgVal);
                handleDynamicPropChange('mgi_soft_growth', softMgVal);
                handleDynamicPropChange('mgi_soft_coverage', softMgVal);
            }
        }

        // 3. Set Findings Summary
        if (parsed.findings_summary && setRecordNotes) {
            setRecordNotes(parsed.findings_summary);
        }

        // 4. Validate Defect Acceptance Criteria (User-Defined Database Rules + Built-in Domain Rules)
        let computedFindingType: any = parsed.finding_type || 'Complete';
        let computedDefectCode = parsed.defect_code || '';
        let computedDefectType = parsed.defect_type || '';
        let computedPriority = parsed.priority || 'Medium';
        let computedRecommendation = parsed.recommendations || '';
        let criteriaBreachReason = '';

        // 4A. Check against Active User-Defined Criteria Rules from Database
        const mergedProps = { ...dynamicProps, ...parsed.extracted_fields };
        if (activeCriteriaRules && activeCriteriaRules.length > 0) {
            for (const rule of activeCriteriaRules) {
                const fName = rule.fieldName || "*";
                const targetFields = fName === "*"
                    ? ["*"]
                    : fName.split(",").map((f: string) => f.trim().toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean);

                const relevantFields = fName === "*"
                    ? Object.keys(mergedProps).filter((k) => !isNaN(parseFloat(mergedProps[k])))
                    : Object.keys(mergedProps).filter((k) => {
                        const kClean = k.toLowerCase().replace(/[^a-z0-9]/g, "");
                        return targetFields.some((tf: string) => tf === kClean);
                    });

                for (const field of relevantFields) {
                    const rawVal = mergedProps[field];
                    if (rawVal === undefined || rawVal === null || rawVal === "") continue;

                    let isMatch = false;
                    const numVal = parseFloat(rawVal);
                    const isNumeric = !isNaN(numVal) && !isNaN(parseFloat(String(rawVal)));

                    const thresholdField = rule.customParameters?.thresholdField;
                    const resolvedFieldTarget = (() => {
                        if (!thresholdField) return null;
                        const rawRef = mergedProps[thresholdField];
                        if (rawRef === undefined || rawRef === null || rawRef === "") return null;
                        const parsedRef = parseFloat(String(rawRef).replace(/[^\d.-]/g, ""));
                        return isNaN(parsedRef) ? null : parsedRef;
                    })();

                    if (isNumeric && rule.thresholdOperator && (resolvedFieldTarget !== null || (rule.thresholdValue !== undefined && rule.thresholdValue !== null))) {
                        const target = resolvedFieldTarget !== null ? resolvedFieldTarget : Number(rule.thresholdValue);
                        if (rule.thresholdOperator === ">") isMatch = numVal > target;
                        else if (rule.thresholdOperator === "<") isMatch = numVal < target;
                        else if (rule.thresholdOperator === ">=") isMatch = numVal >= target;
                        else if (rule.thresholdOperator === "<=") isMatch = numVal <= target;
                        else if (rule.thresholdOperator === "==") isMatch = numVal === target;
                        else if (rule.thresholdOperator === "!=") isMatch = numVal !== target;
                    } else if (rule.thresholdText) {
                        const actualText = String(rawVal).trim().toLowerCase();
                        const targetText = String(rule.thresholdText).trim().toLowerCase();
                        if (rule.thresholdOperator === "==") isMatch = actualText === targetText;
                        else if (rule.thresholdOperator === "!=") isMatch = actualText !== targetText;
                        else if (rule.thresholdOperator === "LIKE" || rule.thresholdOperator === "like") isMatch = actualText.includes(targetText);
                        else isMatch = actualText.includes(targetText);
                    }

                    if (isMatch) {
                        computedFindingType = 'Anomaly';
                        if (rule.defectCodeId) {
                            const foundDc = defectCodes?.find((dc: any) => dc.id === rule.defectCodeId || dc.name === rule.defectCodeId);
                            if (foundDc) computedDefectCode = foundDc.name || foundDc.label || foundDc.code || rule.defectCodeId;
                        }
                        if (rule.defectTypeId) {
                            const foundDt = allDefectTypes?.find((dt: any) => dt.id === rule.defectTypeId || dt.name === rule.defectTypeId);
                            if (foundDt) computedDefectType = foundDt.name || foundDt.label || foundDt.type || rule.defectTypeId;
                        }
                        if (rule.priorityId) {
                            const foundPr = priorities?.find((p: any) => p.id === rule.priorityId || p.name === rule.priorityId);
                            if (foundPr) computedPriority = foundPr.name || foundPr.label || rule.priorityId;
                        }
                        criteriaBreachReason = rule.alertMessage || `Field ${field} (${rawVal}) breached user criteria rule (${rule.thresholdOperator || ''} ${rule.thresholdValue ?? rule.thresholdText ?? ''})`;
                        if (setLastAutoMatchedRuleId) {
                            setLastAutoMatchedRuleId(rule.id);
                        }
                        break;
                    }
                }
                if (computedFindingType === 'Anomaly' && criteriaBreachReason) break;
            }
        }

        // 4B. Check Default Domain Rules if no custom rule breached
        if (!criteriaBreachReason) {
            // Check CP criteria (-800mV to -1050mV)
            const cpNum = parseFloat(parsed.extracted_fields?.cp_rdg ?? dynamicProps?.cp_rdg);
            if (!isNaN(cpNum) && cpNum !== 0) {
                if (cpNum > -800) {
                    computedFindingType = 'Anomaly';
                    computedDefectCode = 'Cathodic Protection';
                    computedDefectType = `CP Under-Protection (${cpNum}mV > -800mV Criteria)`;
                    computedPriority = 'High';
                    criteriaBreachReason = `CP reading ${cpNum}mV is outside -800mV to -1050mV protection limit.`;
                    if (!computedRecommendation) {
                        computedRecommendation = 'Inspect sacrificial anodes and evaluate CP retrofit requirements.';
                    }
                } else if (cpNum < -1150) {
                    computedFindingType = 'Anomaly';
                    computedDefectCode = 'Cathodic Protection';
                    computedDefectType = `CP Over-Protection (${cpNum}mV < -1150mV Criteria)`;
                    computedPriority = 'High';
                    criteriaBreachReason = `CP reading ${cpNum}mV is outside -1150mV limit (Over-protection risk).`;
                }
            }

            // Check Coating condition criteria
            const coatVal = String(parsed.extracted_fields?.coating_condition || dynamicProps?.coating_condition || '').toLowerCase();
            if (coatVal.includes('bare metal') || coatVal.includes('cracked')) {
                computedFindingType = 'Anomaly';
                if (!computedDefectCode) computedDefectCode = 'Coating';
                if (!computedDefectType) computedDefectType = parsed.extracted_fields?.coating_condition || 'Coating Breakdown';
                criteriaBreachReason = `Coating breakdown detected (${parsed.extracted_fields?.coating_condition || 'Bare Metal'}).`;
            }

            // Check Component condition criteria
            const compVal = String(parsed.extracted_fields?.component_condition || dynamicProps?.component_condition || '').toLowerCase();
            if (compVal.includes('dent') || compVal.includes('rupture') || compVal.includes('defect')) {
                computedFindingType = 'Anomaly';
                if (!computedDefectCode) computedDefectCode = compVal.includes('dent') ? 'Mechanical Damage / Dent' : 'Structural Defect';
                if (!computedDefectType) computedDefectType = parsed.extracted_fields?.component_condition || 'Structural Damage';
                computedPriority = 'High';
                criteriaBreachReason = `Structural defect detected (${parsed.extracted_fields?.component_condition || 'Dent / Rupture'}).`;
            }

            // Check Debris criteria
            const debVal = parsed.extracted_fields?.debris || dynamicProps?.debris;
            if (debVal && debVal !== 'None') {
                if (computedFindingType !== 'Anomaly') {
                    computedFindingType = 'Finding';
                    if (!computedDefectCode) computedDefectCode = 'Debris';
                    if (!computedDefectType) computedDefectType = `${debVal} (${parsed.extracted_fields?.debris_material || 'Debris'})`;
                }
            }
        }

        // Update Finding / Anomaly State (preserve independent Incomplete flag when auto-flagging Anomaly/Finding)
        if (computedFindingType === 'Incomplete') {
            if (setIsIncomplete) {
                setIsIncomplete(true);
            } else if (setFindingType) {
                setFindingType('Incomplete');
            }
            setIsManualOverride(true);
        } else {
            if (computedFindingType === 'Complete' && setIsIncomplete) {
                setIsIncomplete(false);
            }
            if (setFindingType) {
                setFindingType(computedFindingType);
                if (computedFindingType === 'Anomaly' || computedFindingType === 'Finding') {
                    setIsManualOverride(true);
                }
            }
        }

        // Update Anomaly / Finding Details
        if (computedDefectCode || computedRecommendation || computedPriority || computedDefectType) {
            setAnomalyData((prev: any) => ({
                ...prev,
                defectCode: computedDefectCode || prev.defectCode,
                defectType: computedDefectType || prev.defectType,
                priority: computedPriority || prev.priority || 'Medium',
                recommendedAction: computedRecommendation || prev.recommendedAction,
            }));
        }

        if (criteriaBreachReason) {
            toast.warning(`⚠️ Defect Criteria Breached: Flagged as ${computedFindingType}!`, {
                description: criteriaBreachReason,
            });
        }

        // 6. Append Additional Readings (UT / CP / etc.)
        if (Array.isArray(parsed.additional_readings) && parsed.additional_readings.length > 0 && handleDynamicPropChange) {
            const utReadings = parsed.additional_readings.filter((r: any) => r.type === 'UT');
            if (utReadings.length > 0) {
                const existing = Array.isArray(dynamicProps?.ut_readings_additional) ? dynamicProps.ut_readings_additional : [];
                const formatted = utReadings.map((r: any) => ({
                    id: Math.random().toString(36).substring(2, 9),
                    reading: r.reading,
                    location: r.location || (r.clock_position ? `${r.clock_position} o'clock` : ''),
                    notes: r.notes || 'Voice captured',
                }));
                handleDynamicPropChange('ut_readings_additional', [...existing, ...formatted]);
            }

            const cpReadings = parsed.additional_readings.filter((r: any) => r.type === 'CP');
            if (cpReadings.length > 0) {
                const existingCp = Array.isArray(dynamicProps?.cp_rdg_additional) 
                    ? dynamicProps.cp_rdg_additional 
                    : (Array.isArray(dynamicProps?.cp_readings_additional) ? dynamicProps.cp_readings_additional : []);
                const formattedCp = cpReadings.map((r: any) => ({
                    id: Math.random().toString(36).substring(2, 9),
                    reading: r.reading,
                    location: r.location || '',
                    notes: r.notes || 'Voice captured',
                }));
                handleDynamicPropChange('cp_rdg_additional', [...existingCp, ...formattedCp]);
                handleDynamicPropChange('cp_readings_additional', [...existingCp, ...formattedCp]);
            }
        }

        // 7. Handle Voice Action Intent (Register Event / Save Record / Hands-free Shortcuts)
        if (parsed.action_intent) {
            const action = parsed.action_intent.action;
            if (action === "REGISTER_EVENT" || action === "SAVE_RECORD") {
                toast.success("✨ Executing Voice Command: Registering Event / Saving Record...", {
                    description: `Target Component: ${selectedComp?.name || 'Active Component'}`,
                });
                setTimeout(() => {
                    handleCommitRecord();
                }, 350);
            } else if (action === "CAPTURE_PHOTO") {
                if (onCapturePhoto) {
                    onCapturePhoto();
                    toast.success("📷 Captured inspection photo via voice command!");
                }
            } else if (action === "MARK_COMPLETE") {
                if (setIsIncomplete) setIsIncomplete(false);
                if (setFindingType) setFindingType("Complete");
                toast.info("Marked inspection record as Complete.");
            } else if (action === "MARK_ANOMALY") {
                if (setFindingType) {
                    setFindingType("Anomaly");
                    setIsManualOverride(true);
                }
                toast.warning("Flagged inspection record as Anomaly via voice.");
            }

            if (onVoiceActionCommand) {
                onVoiceActionCommand(parsed.action_intent);
            }
        }
    }, [handleDynamicPropChange, setRecordNotes, setFindingType, setIsManualOverride, setAnomalyData, dynamicProps, handleCommitRecord, onCapturePhoto, onVoiceActionCommand, selectedComp]);

    const handleMoveAttachment = (index: number, direction: -1 | 1) => {
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= pendingAttachments.length) return;

        const updated = [...pendingAttachments];
        const [moved] = updated.splice(index, 1);
        updated.splice(targetIndex, 0, moved);

        const ordered = updated.map((item, idx) => ({
            ...item,
            sort_order: idx + 1,
            meta: { ...(item.meta || {}), sort_order: idx + 1 }
        }));

        setPendingAttachments(ordered);

        // If any attachments are already saved records in the DB, persist the reorder
        const hasExisting = ordered.some(item => item.isExisting || (!isNaN(Number(item.id)) && !String(item.id).startsWith('temp-') && !String(item.id).startsWith('rand-')));
        if (hasExisting) {
            const items = ordered.map((item, idx) => ({ id: item.id, sort_order: idx + 1 }));
            fetch('/api/attachment/reorder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items })
            }).catch(e => console.error("Failed to persist attachment reorder:", e));
        }
    };

    const handleResetAttachmentOrder = () => {
        if (pendingAttachments.length <= 1) return;

        const resetList = [...pendingAttachments].sort((a, b) => {
            const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (timeA !== timeB) return timeA - timeB;
            return String(a.id).localeCompare(String(b.id));
        }).map((item, idx) => ({
            ...item,
            sort_order: idx + 1,
            meta: { ...(item.meta || {}), sort_order: idx + 1 }
        }));

        setPendingAttachments(resetList);

        const hasExisting = resetList.some(item => item.isExisting || (!isNaN(Number(item.id)) && !String(item.id).startsWith('temp-') && !String(item.id).startsWith('rand-')));
        if (hasExisting) {
            const items = resetList.map((item, idx) => ({ id: item.id, sort_order: idx + 1 }));
            fetch('/api/attachment/reorder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items })
            }).catch(e => console.error("Failed to persist attachment reorder:", e));
        }

        toast.success("Attachment order reset to default");
    };

    return (
        <Card className="flex flex-col h-full animate-in fade-in slide-in-from-bottom-[5%] bg-white dark:bg-slate-950 z-10 border-none rounded-none shadow-none text-slate-800 dark:text-slate-200">
            <div className="px-3 py-1.5 bg-blue-600 dark:bg-blue-700 text-white flex justify-between items-center shrink-0 shadow-sm border-b border-blue-700 dark:border-blue-800 flex-wrap gap-1.5">
                <span className="font-black tracking-tight text-xs flex items-center gap-1.5 overflow-hidden">
                    <FileText className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                    <span className="text-blue-50 opacity-90 font-bold truncate">{selectedComp.name}</span>
                    {onChangeComponentClick && (
                        <button onClick={onChangeComponentClick} className="px-1.5 py-0.5 text-[8px] uppercase tracking-tighter font-bold bg-white/20 hover:bg-white/30 rounded transition-colors text-white border border-white/5 whitespace-nowrap">Change</button>
                    )}
                    <span className="text-blue-100/40 shrink-0">/</span>
                    <span className="truncate max-w-[260px] sm:max-w-xs opacity-90">{(() => {
                        const codeClean = (activeSpec || '').toUpperCase().trim();
                        const jsonSpec = (inspectionSpecs?.inspectionTypes || []).find((t: any) => (t.code || '').toUpperCase().trim() === codeClean);
                        let rawName = jsonSpec?.name;
                        if (!rawName) {
                            const specObj = (allInspectionTypes || []).find((t: any) => (t.code || '').toUpperCase().trim() === codeClean) || (allInspectionTypes || []).find((t: any) => (t.name || '').toUpperCase().trim() === codeClean);
                            rawName = (specObj?.name && specObj.name.toUpperCase() !== specObj.code?.toUpperCase()) ? specObj.name : (jsonSpec?.name || activeSpec);
                        }
                        return (rawName || '').replace(/^ROV\s+/i, '');
                    })()}</span>
                    {onChangeTaskClick && (
                        <button onClick={onChangeTaskClick} className="px-1.5 py-0.5 text-[8px] uppercase tracking-tighter font-bold bg-white/20 hover:bg-white/30 rounded transition-colors text-white border border-white/5 whitespace-nowrap">Change</button>
                    )}
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                    {/* Non-editable location badge (Dive, Tape, Chapter) */}
                    <div className="flex items-center gap-1.5 bg-black/25 px-2 py-0.5 rounded border border-white/15 text-[10px] font-mono text-blue-100 shrink-0 select-none" title={`Recorded under Dive: ${displayDiveNo}, Tape: ${displayTapeNo}, Chapter: ${displayChapter}`}>
                        <span className="text-blue-200 font-bold text-[9px] uppercase">DIVE:</span>
                        <span className="font-bold text-white text-[10px]">{displayDiveNo}</span>
                        <span className="text-blue-300/40">|</span>
                        <span className="text-blue-200 font-bold text-[9px] uppercase">TAPE:</span>
                        <span className="font-bold text-white text-[10px] max-w-[120px] truncate" title={displayTapeNo}>{displayTapeNo}</span>
                        <span className="text-blue-300/40">|</span>
                        <span className="text-blue-200 font-bold text-[9px] uppercase">CH:</span>
                        <span className="font-bold text-white text-[10px]">{displayChapter}</span>
                    </div>

                    <div className="flex items-center gap-1.5 bg-black/20 px-1.5 py-0.5 rounded border border-white/10 shrink-0">
                        <Video className="w-3 h-3 text-blue-200" />
                        <div className="flex flex-col">
                            <span className="text-[6px] font-black uppercase text-blue-200/50 leading-none">Timer</span>
                            <span className="font-mono text-[10px] font-bold leading-none mt-0.5">{formatTime(currentDisplayCount)}</span>
                        </div>
                    </div>
                    <VoiceInspectionAssistant
                        inspMethod={inspMethod}
                        structureType={headerData?.structureType || (isRov ? 'platform' : 'platform')}
                        componentInfo={{
                            name: selectedComp?.name,
                            type: selectedComp?.raw?.code || selectedComp?.component_type || selectedComp?.type,
                            elevation: getFormDepth(),
                            depth: getFormDepth(),
                        }}
                        activeSpec={activeSpec || ''}
                        availableFields={availableFieldNames}
                        onApplyExtraction={handleVoiceExtractionApplied}
                    />
                    <div className="flex items-center gap-1">
                        {onPrintReport && (findingType === 'Anomaly' || findingType === 'Finding') && (
                            <button onClick={onPrintReport} className="p-1 hover:bg-white/10 bg-black/10 rounded transition text-blue-100 hover:white" title={!isEditing ? "Save record to print report" : (findingType === 'Finding' ? 'Print Finding Report' : 'Print Anomaly Report')}><Printer className="w-3.5 h-3.5" /></button>
                        )}
                        {isEditing && onDeleteRecord && (
                            <button onClick={onDeleteRecord} className="p-1 hover:bg-red-500/20 bg-black/10 rounded transition text-red-200 hover:text-red-100" title="Delete Record"><Trash2 className="w-3.5 h-3.5" /></button>
                        )}
                        <button onClick={() => setCompSpecDialogOpen(true)} className="p-1 hover:bg-white/10 bg-black/10 rounded transition text-blue-100 hover:white" title="Component Specifications"><Info className="w-3.5 h-3.5" /></button>
                        <button onClick={() => resetForm()} className="p-1 hover:bg-white/10 bg-black/10 rounded transition text-blue-100 hover:white" title="Cancel/Close"><X className="w-3.5 h-3.5" /></button>
                    </div>
                </div>
            </div>

            <ScrollArea className="flex-1">
                <div className="p-2">
                    <div className="space-y-2">
                        {["ANMAIN", "ANODE_MAINT"].includes((activeSpec || "").toUpperCase().trim()) &&
                            (dynamicProps?.replaced === true ||
                                dynamicProps?.replaced === "true" ||
                                dynamicProps?.replaced === 1 ||
                                String(dynamicProps?.replaced || "").toLowerCase() === "yes") && (
                                <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/80 dark:bg-blue-950/30 px-3 py-2 text-[11px] text-blue-800 dark:text-blue-200 flex items-start gap-2">
                                    <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
                                    <div>
                                        <span className="font-bold">Anode Replacement Active:</span> Saving will archive{" "}
                                        <strong>{selectedComp?.name}</strong>&apos;s current specification &amp; prior CP/depletion readings into{" "}
                                        <strong>Anode History</strong>, and update the active Anode Component Spec with the new details below. If you changed the QID using <em>Change</em>, the previous QID will be rolled back losslessly.
                                    </div>
                                </div>
                            )}
                        <AnimatePresence mode="wait">
                            <motion.div key={activeSpec} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.2 }} className="p-1 border border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-950/30 rounded-lg space-y-1">
                                <div className="border-b border-slate-200 dark:border-slate-800 pb-1 space-y-0.5">
                                    <div className="text-[8px] font-black uppercase text-slate-800 dark:text-slate-400 tracking-widest opacity-70">Inspection Metadata & Coordinates</div>
                                    <div className="flex flex-wrap gap-x-1.5 gap-y-1 items-end">
                                        {activeSpec?.toUpperCase() === 'NAVIG' || headerData?.structureType === 'pipeline' ? (
                                            <div className="space-y-0.5 flex-grow min-w-[110px] max-w-[160px]">
                                                <label className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase flex items-center gap-1"><MapPinIcon className="w-2.5 h-2.5 text-slate-400 dark:text-slate-500" /> KP / FP</label>
                                                <div className="flex items-center gap-1">
                                                    <Input type="text" value={dynamicProps?.fp_kp !== undefined ? dynamicProps.fp_kp : (dynamicProps?.kp !== undefined ? dynamicProps.kp : (headerData?.kp || '0.0000'))} onChange={(e) => {
                                                        handleDynamicPropChange?.('fp_kp', e.target.value);
                                                        handleDynamicPropChange?.('kp', e.target.value);
                                                    }} placeholder="Enter KP / FP" className="h-7 text-[11px] font-bold bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 focus-visible:ring-blue-500 flex-1 dark:text-slate-200" />
                                                    <select className="h-7 px-1 text-[9px] font-bold border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400 min-w-[40px]" value={dynamicProps?.fp_kp_unit || 'km'} onChange={(e) => handleDynamicPropChange?.('fp_kp_unit', e.target.value)}>
                                                        <option value="km">km</option><option value="m">m</option><option value="ft">ft</option>
                                                    </select>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="space-y-0.5 flex-grow min-w-[110px] max-w-[160px]">
                                                <label className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase flex items-center gap-1"><MapPinIcon className="w-2.5 h-2.5 text-slate-400 dark:text-slate-500" /> Elevation</label>
                                                <div className="flex items-center gap-1">
                                                    <Input type="text" value={dynamicProps?.verification_depth || (selectedComp?.lowestElev && selectedComp?.lowestElev !== '-' ? selectedComp?.lowestElev : (selectedComp?.endElev && selectedComp?.endElev !== '-' ? selectedComp?.endElev : (selectedComp?.depth ? selectedComp?.depth.replace(/[^\d.-]/g, '') : '')))} onChange={(e) => handleDynamicPropChange?.('verification_depth', e.target.value)} placeholder="Enter depth" className="h-7 text-[11px] font-bold bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 focus-visible:ring-blue-500 flex-1 dark:text-slate-200" />
                                                    <select className="h-7 px-1 text-[9px] font-bold border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400 min-w-[40px]" value={dynamicProps?.verification_depth_unit || 'm'} onChange={(e) => handleDynamicPropChange?.('verification_depth_unit', e.target.value)}>
                                                        <option value="mm">mm</option><option value="cm">cm</option><option value="m">m</option><option value="ft">ft</option><option value="in">in</option>
                                                    </select>
                                                </div>
                                            </div>
                                        )}
                                        {!(activeSpec?.toUpperCase() === 'NAVIG' || headerData?.structureType === 'pipeline') && (selectedComp?.startElev !== '-' || selectedComp?.endElev !== '-') && selectedComp?.startElev && selectedComp?.endElev && (
                                             <div className="space-y-0.5 flex-grow min-w-[70px] max-w-[110px]">
                                                 <label className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Range</label>
                                                 <div className="h-7 px-1.5 flex items-center text-[10px] font-bold bg-slate-100/50 dark:bg-slate-900/50 border border-slate-200/50 dark:border-slate-800/50 rounded-md text-slate-500 dark:text-slate-400 truncate">{selectedComp.startElev}→{selectedComp.endElev}</div>
                                             </div>
                                        )}
                                        {isRov && (() => {
                                             const findField = (name: string) => 
                                                activeFormProps?.find((p: any) => p && p.name === name);
                                             const northingField = findField('northing');
                                             const eastingField = findField('easting');
                                             const depthField = findField('depth');
                                             const cpFgField = findField('cp_fg_rdg');
                                             const headingField = findField('rov_heading');
                                             const flowField = findField('flow_direction');
                                             const modeField = findField('insp_mode');

                                             return (
                                                 <>
                                                     <div className="space-y-0.5 flex-grow min-w-[100px] max-w-[140px]">
                                                         <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Northing</span>
                                                         {northingField ? renderInspectionField(northingField, 'primary') : (
                                                             <Input type="text" value={dynamicProps?.northing !== undefined ? dynamicProps.northing : ''} onChange={(e) => handleDynamicPropChange?.('northing', e.target.value)} placeholder="Enter Northing" className="h-7 text-[11px] font-bold bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 focus-visible:ring-blue-500 w-full dark:text-slate-200" />
                                                         )}
                                                     </div>
                                                     <div className="space-y-0.5 flex-grow min-w-[100px] max-w-[140px]">
                                                         <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Easting</span>
                                                         {eastingField ? renderInspectionField(eastingField, 'primary') : (
                                                             <Input type="text" value={dynamicProps?.easting !== undefined ? dynamicProps.easting : ''} onChange={(e) => handleDynamicPropChange?.('easting', e.target.value)} placeholder="Enter Easting" className="h-7 text-[11px] font-bold bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 focus-visible:ring-blue-500 w-full dark:text-slate-200" />
                                                         )}
                                                     </div>
                                                     <div className="space-y-0.5 flex-grow min-w-[90px] max-w-[120px]">
                                                          <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Depth</span>
                                                          {depthField ? renderInspectionField(depthField, 'primary') : (
                                                              <Input type="text" value={dynamicProps?.depth !== undefined ? dynamicProps.depth : (dynamicProps?.verification_depth !== undefined ? dynamicProps.verification_depth : '')} onChange={(e) => {
                                                                  handleDynamicPropChange?.('depth', e.target.value);
                                                                  handleDynamicPropChange?.('verification_depth', e.target.value);
                                                              }} placeholder="Enter Depth" className="h-7 text-[11px] font-bold bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 focus-visible:ring-blue-500 w-full dark:text-slate-200" />
                                                          )}
                                                      </div>
                                                      <div className="space-y-0.5 flex-grow min-w-[90px] max-w-[120px]">
                                                          <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">CP FG</span>
                                                          {cpFgField ? renderInspectionField(cpFgField, 'primary') : (
                                                              <Input type="text" value={dynamicProps?.cp_fg_rdg !== undefined ? dynamicProps.cp_fg_rdg : (dynamicProps?.cp_fg !== undefined ? dynamicProps.cp_fg : '')} onChange={(e) => {
                                                                  handleDynamicPropChange?.('cp_fg_rdg', e.target.value);
                                                                  handleDynamicPropChange?.('cp_fg', e.target.value);
                                                              }} placeholder="Enter CP FG" className="h-7 text-[11px] font-bold bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 focus-visible:ring-blue-500 w-full dark:text-slate-200" />
                                                          )}
                                                      </div>
                                                      <div className="space-y-0.5 flex-grow min-w-[90px] max-w-[120px]">
                                                          <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Heading</span>
                                                          {headingField ? renderInspectionField(headingField, 'primary') : (
                                                              <Input type="text" value={dynamicProps?.rov_heading !== undefined ? dynamicProps.rov_heading : (dynamicProps?.heading !== undefined ? dynamicProps.heading : '')} onChange={(e) => {
                                                                  handleDynamicPropChange?.('rov_heading', e.target.value);
                                                                  handleDynamicPropChange?.('heading', e.target.value);
                                                              }} placeholder="Enter Heading" className="h-7 text-[11px] font-bold bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 focus-visible:ring-blue-500 w-full dark:text-slate-200" />
                                                          )}
                                                      </div>
                                                     {flowField && headerData?.structureType === 'pipeline' && (
                                                         <div className="space-y-0.5 flex-grow min-w-[100px] max-w-[140px]">
                                                             <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Inspection Flow</span>
                                                             {renderInspectionField(flowField, 'primary')}
                                                         </div>
                                                     )}
                                                     {modeField && headerData?.structureType === 'pipeline' && (
                                                         <div className="space-y-0.5 flex-grow min-w-[100px] max-w-[140px]">
                                                             <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Inspection On</span>
                                                             {renderInspectionField(modeField, 'primary')}
                                                         </div>
                                                     )}
                                                 </>
                                             );
                                         })()}
                                        <div className="space-y-0.5 flex-grow min-w-[95px] max-w-[125px]">
                                            <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Insp. Date</span>
                                            {renderInspectionField({ name: 'inspection_date', label: 'Date', type: 'date' }, 'primary')}
                                        </div>
                                        <div className="space-y-0.5 flex-grow min-w-[75px] max-w-[105px]">
                                            <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Insp. Time</span>
                                            {renderInspectionField({ name: 'inspection_time', label: 'Time', type: 'text' }, 'primary')}
                                        </div>
                                        <div className="space-y-0.5 flex-grow min-w-[85px] max-w-[120px]">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase">Counter</span>
                                                {calculateAutoCounter && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const d = dynamicProps?.inspection_date;
                                                            const t = dynamicProps?.inspection_time;
                                                            const secs = calculateAutoCounter(d, t, currentTapeId, displayChapter, displayTapeNo);
                                                            if (secs !== null && secs !== undefined && secs >= 0) {
                                                                const fmt = formatTime(secs);
                                                                handleDynamicPropChange?.('tape_count_no', fmt);
                                                                handleDynamicPropChange?.('counter', fmt);
                                                                toast.success(`Counter auto-calculated: ${fmt}`);
                                                            } else {
                                                                toast.info("No recorded tape start time found to calculate duration.");
                                                            }
                                                        }}
                                                        className="text-[7.5px] font-bold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 flex items-center gap-0.5"
                                                        title="Auto-calculate counter from tape start time & event time"
                                                    >
                                                        <Sparkles className="w-2.5 h-2.5" /> Auto
                                                    </button>
                                                )}
                                            </div>
                                            {renderInspectionField({ name: 'tape_count_no', label: `Live: ${formatTime(vidTimer)}`, type: 'text' }, 'primary')}
                                        </div>

                                        {/* Dive Number List Box */}
                                        <div className="space-y-0.5 flex-grow min-w-[110px] max-w-[155px]">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase flex items-center gap-0.5">
                                                    Dive No.
                                                </span>
                                                <span className="text-[7px] font-bold px-1 py-0.2 bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300 rounded font-mono">
                                                    {displayDiveNo}
                                                </span>
                                            </div>
                                            <select
                                                value={String(currentDiveJobId || "")}
                                                onChange={(e) => handleDiveSelectionChange(e.target.value)}
                                                className="h-7 w-full px-1.5 text-[10px] font-bold border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-400 truncate"
                                                title="Select Dive No"
                                            >
                                                {currentDiveJobId && !deployments?.some((d: any) => String(d.id) === String(currentDiveJobId) || String(d.raw?.dive_job_id) === String(currentDiveJobId) || String(d.raw?.rov_job_id) === String(currentDiveJobId)) && (
                                                    <option value={String(currentDiveJobId)}>
                                                        DIVE: {displayDiveNo}
                                                    </option>
                                                )}
                                                {(deployments && deployments.length > 0 ? deployments : (activeDep ? [activeDep] : [])).map((dep: any) => {
                                                    const dId = String(dep.id || dep.raw?.id || dep.raw?.dive_job_id || dep.raw?.rov_job_id);
                                                    const dNo = dep.jobNo || dep.deployment_no || dep.dive_no || dep.id;
                                                    const dName = dep.name || dep.diver_name || dep.rov_operator || "";
                                                    return (
                                                        <option key={dId} value={dId}>
                                                            DIVE: {dNo}{dName ? ` (${dName})` : ""}
                                                        </option>
                                                    );
                                                })}
                                            </select>
                                        </div>

                                        {/* Tape No & Chapter List Box */}
                                        <div className="space-y-0.5 flex-grow min-w-[140px] max-w-[210px]">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[8px] font-black text-slate-800 dark:text-slate-400 uppercase flex items-center gap-0.5">
                                                    Tape No & Ch
                                                </span>
                                                <span className="text-[7px] font-bold px-1 py-0.2 bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300 rounded font-mono">
                                                    Ch: {displayChapter}
                                                </span>
                                            </div>
                                            <select
                                                value={String(currentTapeId || "")}
                                                onChange={(e) => handleTapeSelectionChange(e.target.value)}
                                                className="h-7 w-full px-1.5 text-[10px] font-bold border border-slate-200 dark:border-slate-800 rounded-md bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-400 truncate"
                                                title="Select Tape No and Chapter"
                                            >
                                                {currentTapeId && !jobTapes?.some((t: any) => String(t.tape_id) === String(currentTapeId)) && (
                                                    <option value={String(currentTapeId)}>
                                                        {displayTapeNo} (Ch: {displayChapter})
                                                    </option>
                                                )}
                                                {(jobTapes && jobTapes.length > 0 ? jobTapes : []).map((t: any) => {
                                                    const tId = String(t.tape_id);
                                                    const tNo = t.tape_no || `Tape ${t.tape_id}`;
                                                    const ch = t.chapter_no || 1;
                                                    return (
                                                        <option key={tId} value={tId}>
                                                            {tNo} (Ch: {ch})
                                                        </option>
                                                    );
                                                })}
                                            </select>
                                        </div>
                                    </div>
                                </div>
                                
                                {isThicknessTask && (
                                    <div className="p-3 border border-slate-200 dark:border-slate-800 bg-gradient-to-r from-slate-50 to-blue-50/40 dark:from-slate-900/60 dark:to-blue-950/20 rounded-xl space-y-2 my-2 shadow-sm">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                                                <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
                                                Nominal Thickness & Safety Thresholds (12.5% & 25%)
                                            </span>
                                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono">
                                                {compNomThickness ? "Auto-synced from Component Spec" : "Manual Input Enabled"}
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
                                            {/* Card 1: Nominal Wall Thickness Input */}
                                            <div className="flex flex-col gap-1 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
                                                <label className="text-[9px] font-extrabold uppercase text-slate-500 flex items-center justify-between">
                                                    <span>Nominal Wall Thickness</span>
                                                    {compNomThickness && <span className="text-[8px] text-blue-600 dark:text-blue-400 font-bold">Spec</span>}
                                                </label>
                                                <div className="flex items-center gap-1">
                                                    <Input
                                                        type="number"
                                                        step="0.01"
                                                        value={dynamicProps?.nominal_thickness !== undefined ? dynamicProps.nominal_thickness : (dynamicProps?.nominal_wall_thickness !== undefined ? dynamicProps.nominal_wall_thickness : (dynamicProps?.wall_thickness !== undefined ? dynamicProps.wall_thickness : (compNomThickness || '')))}
                                                        onChange={(e) => {
                                                            const val = e.target.value;
                                                            handleDynamicPropChange?.('nominal_thickness', val);
                                                            handleDynamicPropChange?.('nominal_wall_thickness', val);
                                                            handleDynamicPropChange?.('wall_thickness', val);
                                                            handleDynamicPropChange?.('nom_wt', val);
                                                        }}
                                                        placeholder="Enter Nom. WT"
                                                        className="h-8 text-xs font-black font-mono bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-300 focus-visible:ring-blue-500"
                                                    />
                                                    <span className="text-[10px] font-bold text-slate-400 pr-1">mm</span>
                                                </div>
                                            </div>

                                            {/* Card 2: 12.5% Nominal Wall Thickness (Non-Editable / Amber) */}
                                            <div className="flex flex-col gap-1 p-2 rounded-lg bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 shadow-2xs">
                                                <label className="text-[9px] font-extrabold uppercase text-amber-800 dark:text-amber-300 flex items-center justify-between">
                                                    <span>12.5% Nominal Thickness</span>
                                                    <span className="px-1 py-0.2 text-[8px] bg-amber-200/60 dark:bg-amber-900/80 rounded font-bold">Read-Only</span>
                                                </label>
                                                <div className="flex items-center justify-between h-8 px-2 rounded-md bg-white/80 dark:bg-slate-900/80 border border-amber-200/60 dark:border-amber-900/40">
                                                    <span className="font-mono text-xs font-black text-amber-700 dark:text-amber-300">
                                                        {calc12PctVal !== null ? `${calc12PctVal} mm` : '—'}
                                                    </span>
                                                    <span className="text-[9px] font-bold text-amber-600/70 dark:text-amber-400/70">12.5%</span>
                                                </div>
                                            </div>

                                            {/* Card 3: 25% Nominal Wall Thickness (Non-Editable / Red) */}
                                            <div className="flex flex-col gap-1 p-2 rounded-lg bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 shadow-2xs">
                                                <label className="text-[9px] font-extrabold uppercase text-rose-800 dark:text-rose-300 flex items-center justify-between">
                                                    <span>25% Nominal Thickness</span>
                                                    <span className="px-1 py-0.2 text-[8px] bg-rose-200/60 dark:bg-rose-900/80 rounded font-bold">Read-Only</span>
                                                </label>
                                                <div className="flex items-center justify-between h-8 px-2 rounded-md bg-white/80 dark:bg-slate-900/80 border border-rose-200/60 dark:border-rose-900/40">
                                                    <span className="font-mono text-xs font-black text-rose-700 dark:text-rose-300">
                                                        {calc25PctVal !== null ? `${calc25PctVal} mm` : '—'}
                                                    </span>
                                                    <span className="text-[9px] font-bold text-rose-600/70 dark:text-rose-400/70">25.0%</span>
                                                </div>
                                            </div>

                                            {/* Card 4: Calculated UT Status & Loss % */}
                                            <div className={`flex flex-col gap-1 p-2 rounded-lg ${utStatusInfo ? utStatusInfo.bgCard : 'bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800'} shadow-2xs transition-all`}>
                                                <label className="text-[9px] font-extrabold uppercase flex items-center justify-between text-slate-600 dark:text-slate-400">
                                                    <span>Calculated UT Status</span>
                                                    {utStatusInfo && <span className={`px-1.5 py-0.2 text-[8px] rounded font-black uppercase shadow-2xs ${utStatusInfo.badgeColor}`}>{utStatusInfo.status}</span>}
                                                </label>
                                                <div className="flex items-center justify-between h-8 px-2 rounded-md bg-white/80 dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800">
                                                    {utStatusInfo ? (
                                                        <>
                                                            <span className={`font-mono text-xs font-black ${utStatusInfo.textColor}`}>
                                                                {utStatusInfo.minReading}mm <span className="text-[9px] opacity-75 font-bold">(-{utStatusInfo.thicknessLoss}mm)</span>
                                                            </span>
                                                            <span className={`text-[10px] font-black font-mono ${utStatusInfo.textColor}`}>
                                                                {utStatusInfo.lossPercentage}% Loss
                                                            </span>
                                                        </>
                                                    ) : (
                                                        <span className="text-[10px] font-bold text-slate-400 italic">Enter UT Readings</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {activeSpec?.toUpperCase() === 'RSEAB' && (
                                    <div className="col-span-full space-y-3 mb-4">
                                        <label className="text-[10px] font-bold text-slate-500 uppercase flex items-center gap-1">Graphical Seabed Plot <span className="text-[9px] font-normal text-muted-foreground ml-2">(Drag to persist X/Y)</span></label>
                                        <div className="w-full max-w-xl mx-auto">
                                            {(() => {
                                                const qid = selectedComp?.name || "";
                                                const distMatch = qid.toUpperCase().match(/-(\d+)M$/);
                                                const dist = distMatch ? parseInt(distMatch[1]) : 0;
                                                const page = Math.floor((Math.max(0, dist - 0.1)) / 21);
                                                const offset = page * 21;
                                                const grid = [...Array(7)].map((_, i) => offset + (i + 1) * 3);
                                                return (
                                                    <SeabedDebrisPlot
                                                        layoutType="rectangular" legCount={headerData?.structureName?.includes('8') ? 8 : 4} gridDistances={grid} distanceOffset={offset} highlightQid={qid}
                                                        debrisItems={dynamicProps?.x && dynamicProps?.y ? [{ id: 'current', x: parseFloat(dynamicProps.x), y: parseFloat(dynamicProps.y), label: '1', isMetallic: dynamicProps?.debris_material?.toLowerCase().includes('metal') || false }] : []}
                                                        manualEntry={{ leg: dynamicProps?.reference_leg || dynamicProps?.associated_leg || dynamicProps?.leg, distance: dynamicProps?.distance_from_leg ? parseFloat(dynamicProps.distance_from_leg) : undefined, face: dynamicProps?.face || dynamicProps?.orientation }}
                                                        registeredQids={[qid]}
                                                        onDebrisMove={(id, x, y, geometry) => {
                                                            if (handleDynamicPropChange) {
                                                                const distMatch = qid.match(/-(\d+)M$/i);
                                                                const faceMatch = qid.match(/\(([^)]+)\)/);
                                                                const targetDist = distMatch ? parseInt(distMatch[1]) : null;
                                                                const targetFace = faceMatch ? faceMatch[1] : null;
                                                                const currentFace = `${geometry.startLeg}-${geometry.endLeg}`;
                                                                const currentInterval = geometry.nearestDistance;
                                                                if (targetDist !== null && currentInterval !== targetDist) {
                                                                    if (window.confirm(`You are flagging in the ${currentInterval}m range, but this task is for ${targetDist}m. Change current task?`)) onChangeTaskClick?.();
                                                                    return;
                                                                }
                                                                if (targetFace && currentFace !== targetFace) {
                                                                    if (window.confirm(`You are flagging on ${currentFace} face, but this task is for ${targetFace}. Change current task?`)) onChangeTaskClick?.();
                                                                    return;
                                                                }
                                                                handleDynamicPropChange('x', x.toFixed(2));
                                                                handleDynamicPropChange('y', y.toFixed(2));
                                                                handleDynamicPropChange('distance_from_leg', geometry.distance.toFixed(1));
                                                                if (geometry.nearestLeg) handleDynamicPropChange('nearest_leg', geometry.nearestLeg);
                                                                if (geometry.distToNearestLeg !== undefined) handleDynamicPropChange('dist_to_nearest_leg', geometry.distToNearestLeg.toFixed(1));
                                                                if (geometry.face) handleDynamicPropChange('face', geometry.face);
                                                            }
                                                        }}
                                                        onAddDebris={(x, y, geometry) => {
                                                            if (handleDynamicPropChange) {
                                                                const distMatch = qid.match(/-(\d+)M$/i);
                                                                const faceMatch = qid.match(/\(([^)]+)\)/);
                                                                const targetDist = distMatch ? parseInt(distMatch[1]) : null;
                                                                const targetFace = faceMatch ? faceMatch[1] : null;
                                                                const currentFace = `${geometry.startLeg}-${geometry.endLeg}`;
                                                                const currentInterval = geometry.nearestDistance;
                                                                if (targetDist !== null && currentInterval !== targetDist) {
                                                                    if (window.confirm(`You are flagging in the ${currentInterval}m range, but this task is for ${targetDist}m. Change current task?`)) onChangeTaskClick?.();
                                                                    return;
                                                                }
                                                                if (targetFace && currentFace !== targetFace) {
                                                                    if (window.confirm(`You are flagging on ${currentFace} face, but this task is for ${targetFace}. Change current task?`)) onChangeTaskClick?.();
                                                                    return;
                                                                }
                                                                handleDynamicPropChange('x', x.toFixed(2));
                                                                handleDynamicPropChange('y', y.toFixed(2));
                                                                handleDynamicPropChange('distance_from_leg', geometry.distance.toFixed(1));
                                                                if (geometry.nearestLeg) handleDynamicPropChange('nearest_leg', geometry.nearestLeg);
                                                                if (geometry.distToNearestLeg !== undefined) handleDynamicPropChange('dist_to_nearest_leg', geometry.distToNearestLeg.toFixed(1));
                                                                if (geometry.face) handleDynamicPropChange('face', geometry.face);
                                                            }
                                                            toast.info(`Point added at ${geometry.distance.toFixed(1)}m on ${geometry.face} face`);
                                                        }}
                                                    />
                                                );
                                            })()}
                                        </div>
                                    </div>
                                )}

                                {(() => {
                                    if (!fieldGroups) return null;
                                    const { mgi: mgiFields, ut: utFields, rest: otherFields } = fieldGroups;
                                    const hardFields = mgiFields.filter((p: any) => p && p.groupRow === 'hard');
                                    const softFields = mgiFields.filter((p: any) => p && p.groupRow === 'soft');
                                    const profileField = mgiFields.find((p: any) => p && p.type === 'mgi_profile_display');
                                    const resolveApplicableMax = () => {
                                        // When viewing or editing an existing record, retrieve from the inspection record
                                        if (dynamicProps?.max_allowable_thickness != null && dynamicProps.max_allowable_thickness !== "") {
                                            const num = parseFloat(String(dynamicProps.max_allowable_thickness));
                                            if (!isNaN(num)) return num;
                                        }
                                        if (dynamicProps?.mgi_profile != null && dynamicProps.mgi_profile !== "") {
                                            const num = parseFloat(String(dynamicProps.mgi_profile).replace(/[^\d.-]/g, ''));
                                            if (!isNaN(num)) return num;
                                        }
                                        // For new record, calculate from current active MGI profile settings
                                        const vDepthRaw = getFormDepth();
                                        const vDepthUnit = dynamicProps?.verification_depth_unit || 'm';
                                        const waterDepth = resolveWaterDepth();
                                        return calculateInterpolatedMgiThreshold(vDepthRaw, waterDepth, activeMGIProfile?.thresholds, vDepthUnit);
                                    };

                                    return (
                                        <>
                                            {mgiFields.length > 0 && (
                                                <motion.div initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} className="col-span-2 border border-teal-200/50 dark:border-teal-800/60 bg-teal-50/20 dark:bg-teal-900/10 rounded-lg p-1.5 space-y-1.5 shadow-sm mb-3">
                                                    <div className="flex items-center justify-between border-b border-teal-200 dark:border-teal-800 pb-1.5">
                                                         <div className="flex items-center gap-2">
                                                              <div className="w-6 h-6 bg-teal-600 rounded-lg flex items-center justify-center"><svg className="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg></div>
                                                              <div className="flex flex-col">
                                                                 <span className="text-[11px] font-black text-teal-800 dark:text-teal-400 uppercase tracking-widest leading-none">MGI Thickness</span>
                                                                 <span className="text-[8px] font-black text-slate-800 dark:text-slate-200 uppercase mt-0.5">Ref: {(() => {
                                                                     const wDepth = Math.abs(headerData.waterDepth || 0);
                                                                     if (wDepth > 0) return `${wDepth}m`;
                                                                     if ((selectedComp.raw?.type || String(selectedComp.name || '')).toUpperCase().includes('LEG')) {
                                                                         const lElev = Math.abs(parseFloat(String(selectedComp.lowestElev || '0').replace(/[^\d.-]/g, '')));
                                                                         return lElev > 0 ? `${lElev}m (Leg)` : "0m";
                                                                     }
                                                                     return "0m";
                                                                 })()}</span>
                                                              </div>
                                                         </div>
                                                         <div className="flex items-center gap-1.5 bg-teal-100/70 dark:bg-teal-900/40 px-2 py-0.5 rounded border border-teal-300 dark:border-teal-700 shadow-sm">
                                                             <label htmlFor="mgi-max-input" className="text-[10px] font-black text-teal-800 dark:text-teal-300 uppercase tracking-wider cursor-pointer">
                                                                 MAX:
                                                             </label>
                                                             <input
                                                                 id="mgi-max-input"
                                                                 type="number"
                                                                 step="0.1"
                                                                 value={
                                                                     dynamicProps?.max_allowable_thickness !== undefined && dynamicProps?.max_allowable_thickness !== null && dynamicProps?.max_allowable_thickness !== ""
                                                                         ? dynamicProps.max_allowable_thickness
                                                                         : (dynamicProps?.mgi_profile ? parseFloat(String(dynamicProps.mgi_profile).replace(/[^\d.-]/g, '')) || '' : (resolveApplicableMax() ?? ''))
                                                                 }
                                                                 onChange={(e) => {
                                                                     const raw = e.target.value;
                                                                     const num = parseFloat(raw);
                                                                     if (handleDynamicPropChange) {
                                                                         handleDynamicPropChange('max_allowable_thickness', isNaN(num) ? '' : num);
                                                                         handleDynamicPropChange('mgi_profile', raw ? `${raw}mm` : '');
                                                                     }
                                                                 }}
                                                                 className="w-16 h-5 px-1.5 text-[10px] font-black text-right text-teal-900 dark:text-teal-100 bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700 rounded focus:outline-none focus:ring-1 focus:ring-teal-500 shadow-inner"
                                                                 placeholder="—"
                                                             />
                                                             <span className="text-[9px] font-black text-teal-700 dark:text-teal-300">mm</span>
                                                             {activeMGIProfile && (
                                                                 <button
                                                                     type="button"
                                                                     title="Reset to Active Profile threshold"
                                                                     onClick={() => {
                                                                         const vDepthRaw = getFormDepth();
                                                                         const vDepthUnit = dynamicProps?.verification_depth_unit || 'm';
                                                                         const waterDepth = resolveWaterDepth();
                                                                         const profMax = calculateInterpolatedMgiThreshold(vDepthRaw, waterDepth, activeMGIProfile.thresholds, vDepthUnit);
                                                                         if (profMax !== null && handleDynamicPropChange) {
                                                                             const roundedProfMax = parseFloat(profMax.toFixed(1));
                                                                             handleDynamicPropChange('max_allowable_thickness', roundedProfMax);
                                                                             handleDynamicPropChange('mgi_profile', `${roundedProfMax.toFixed(1)}mm`);
                                                                             if (activeMGIProfile?.id) {
                                                                                 handleDynamicPropChange('_mgi_profile_id', activeMGIProfile.id);
                                                                             }
                                                                             toast.info(`Reset to active MGI profile: ${roundedProfMax.toFixed(1)}mm`);
                                                                         }
                                                                     }}
                                                                     className="text-teal-600 hover:text-teal-800 dark:text-teal-400 dark:hover:text-teal-200 p-0.5 rounded transition-colors"
                                                                 >
                                                                     <RefreshCw className="w-3 h-3" />
                                                                 </button>
                                                             )}
                                                         </div>
                                                    </div>
                                                    {profileField && !activeMGIProfile && (
                                                        <div className="flex items-center gap-2 p-2.5 bg-amber-50/50 dark:bg-amber-900/20 border border-amber-200/50 dark:border-amber-800/40 rounded-lg">
                                                            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
                                                            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300">No active MGI Profile found. Configure one in Settings → MGI Profiler.</span>
                                                        </div>
                                                    )}
                                                    <div className="grid grid-cols-[70px_1fr_1fr_1fr_1fr] gap-1.5 items-end">
                                                        <div></div>{['12 o\'clk', '3 o\'clk', '6 o\'clk', '9 o\'clk'].map(pos => (<div key={pos} className="text-center"><span className="text-[8px] font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">{pos}</span></div>))}
                                                    </div>
                                                    {hardFields.length > 0 && (
                                                        <div className="grid grid-cols-[70px_1fr_1fr_1fr_1fr] gap-1.5 items-center">
                                                            <span className="text-[9px] font-black text-rose-700 dark:text-rose-400 uppercase tracking-wider bg-rose-50/50 dark:bg-rose-900/30 border border-rose-200/50 dark:border-rose-800/40 rounded-md px-1.5 py-1 text-center">Hard</span>
                                                            {hardFields.map((p: any) => (<div key={p.name}>{renderInspectionField(p, 'primary')}</div>))}
                                                        </div>
                                                    )}
                                                    {softFields.length > 0 && (
                                                        <div className="grid grid-cols-[80px_1fr_1fr_1fr_1fr] gap-2 items-center">
                                                            <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider bg-emerald-50/50 dark:bg-emerald-900/30 border border-emerald-200/50 dark:border-emerald-800/40 rounded-md px-2 py-1.5 text-center">Soft</span>
                                                            {softFields.map((p: any) => (<div key={p.name}>{renderInspectionField(p, 'primary')}</div>))}
                                                        </div>
                                                    )}
                                                    <div className="text-right"><span className="text-[9px] font-bold text-slate-400 dark:text-slate-500 italic">All values in mm</span></div>
                                                </motion.div>
                                            )}

                                            {utFields.length > 0 && (
                                                <motion.div initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} className="col-span-2 border border-blue-200/50 dark:border-blue-800/60 bg-blue-50/20 dark:bg-blue-900/10 rounded-lg p-1.5 space-y-1.5 shadow-sm mb-3">
                                                    <div className="flex items-center gap-2 border-b border-blue-200 dark:border-blue-800 pb-1">
                                                         <div className="w-6 h-6 bg-blue-600 dark:bg-blue-700 rounded-lg flex items-center justify-center"><Search className="w-3.5 h-3.5 text-white" /></div>
                                                         <span className="text-[10px] font-black text-blue-800 dark:text-blue-300 uppercase tracking-widest leading-none">UT Thickness Readings</span>
                                                    </div>
                                                    <div className="flex flex-wrap gap-2 pt-0.5">
                                                        {(() => {
                                                            const nominal = utFields.find((f: any) => f.name === 'nominal_thickness');
                                                            const clocks = utFields.filter((f: any) => f.name !== 'nominal_thickness');
                                                            const sorted = nominal ? [nominal, ...clocks] : clocks;
                                                            return sorted.map((p: any) => (
                                                                <div key={p.name} className={`space-y-0.5 flex-grow ${p.name === 'nominal_thickness' ? 'min-w-[150px] max-w-[200px]' : 'min-w-[80px] max-w-[120px]'}`}>
                                                                    <label className={`text-[9px] font-black uppercase tracking-wider text-center block w-full ${p.name === 'nominal_thickness' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-800 dark:text-slate-200'}`}>{p.label || p.name}</label>
                                                                    {renderInspectionField(p, 'primary')}
                                                                </div>
                                                            ));
                                                        })()}
                                                    </div>
                                                </motion.div>
                                            )}

                                            {(() => {
                                                const type = activeSpec?.toUpperCase();
                                                if (type === 'PL_AN') {
                                                    const validFields = otherFields.filter((f: any) => f && f.name);
                                                    const renderPlanCell = (name: string, labelOverride?: string) => {
                                                        const p = validFields.find((f: any) => f.name === name);
                                                        if (!p) return null;
                                                        const lbl = labelOverride || p.label || p.name;
                                                        return (
                                                            <div key={p.name} className="space-y-1 min-w-0 flex flex-col justify-end">
                                                                <label
                                                                    className="text-[9px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate"
                                                                    title={lbl}
                                                                >
                                                                    {lbl}
                                                                </label>
                                                                <div className="w-full min-w-0 [&_input]:min-w-0 [&_input]:w-full">
                                                                    {renderInspectionField({ ...p, label: lbl }, 'primary')}
                                                                </div>
                                                            </div>
                                                        );
                                                    };

                                                    const groupedNames = [
                                                        'anode_type', 'anode_form', 'anode_length', 'anode_depletion_percent', 'anode_secured_to_structure',
                                                        'member_cp', 'anode_cp', 'topstub_cp', 'bottomstub_cp',
                                                        'max_pitting_depth', 'avg_pitting_depth', 'max_pitting_diameter', 'avg_pitting_diameter',
                                                        'circumference_c1', 'circumference_c2', 'circumference_c3',
                                                    ];
                                                    const remainingFields = validFields.filter((f: any) => !groupedNames.includes(f.name));

                                                    return (
                                                        <div className="space-y-2.5 animate-in fade-in slide-in-from-bottom-[5%] duration-200">
                                                            {/* Group 1: Anode Details & Condition */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2.5 shadow-sm space-y-2">
                                                                <label className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-1">
                                                                    Anode Details &amp; Condition
                                                                </label>
                                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                                                                    {renderPlanCell('anode_type', 'Anode Type')}
                                                                    {renderPlanCell('anode_form', 'Anode Form')}
                                                                    {renderPlanCell('anode_length', 'Anode Length')}
                                                                    {renderPlanCell('anode_depletion_percent', 'Anode Depletion')}
                                                                    {renderPlanCell('anode_secured_to_structure', 'Secured to Structure')}
                                                                </div>
                                                            </div>

                                                            {/* Group 2: Cathodic Protection (CP) Readings */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2.5 shadow-sm space-y-2">
                                                                <label className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-1">
                                                                    Cathodic Protection (CP) Readings
                                                                </label>
                                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                                                    {renderPlanCell('member_cp', 'Member CP')}
                                                                    {renderPlanCell('anode_cp', 'Anode CP')}
                                                                    {renderPlanCell('topstub_cp', 'Top Stub CP')}
                                                                    {renderPlanCell('bottomstub_cp', 'Bottom Stub CP')}
                                                                </div>
                                                            </div>

                                                            {/* Group 3: Pitting Measurements */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2.5 shadow-sm space-y-2">
                                                                <label className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-1">
                                                                    Pitting Measurements
                                                                </label>
                                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                                                    {renderPlanCell('max_pitting_depth', 'Max Pitting Depth')}
                                                                    {renderPlanCell('avg_pitting_depth', 'Avg Pitting Depth')}
                                                                    {renderPlanCell('max_pitting_diameter', 'Max Pitting Diameter')}
                                                                    {renderPlanCell('avg_pitting_diameter', 'Avg Pitting Diameter')}
                                                                </div>
                                                            </div>

                                                            {/* Group 4: Circumference Measurements */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2.5 shadow-sm space-y-2">
                                                                <label className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-1">
                                                                    Circumference Measurements
                                                                </label>
                                                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                                    {renderPlanCell('circumference_c1', 'Circumference C1')}
                                                                    {renderPlanCell('circumference_c2', 'Circumference C2')}
                                                                    {renderPlanCell('circumference_c3', 'Circumference C3')}
                                                                </div>
                                                            </div>

                                                            {/* Any additional/future fields */}
                                                            {remainingFields.length > 0 && (
                                                                <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2.5 shadow-sm">
                                                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                                                        {remainingFields.map((p: any) => renderPlanCell(p.name))}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                } else if (type === 'MGROW') {
                                                    const circ = otherFields.filter((f: any) => ['circumferential_measurement_5m_above', 'circumferential_measurement_0m', 'circumferential_measurement_5m_below'].includes(f.name));
                                                    const bools = otherFields.filter((f: any) => f.type === 'boolean');
                                                    const rest = otherFields.filter((f: any) => !circ.includes(f) && !bools.includes(f));
                                                    return (
                                                        <div className="space-y-2.5">
                                                            {circ.length > 0 && (
                                                                <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 space-y-1 shadow-sm">
                                                                    <label className="text-[10px] font-black uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-1">Circumference</label>
                                                                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                                                                        {['circumferential_measurement_5m_above', 'circumferential_measurement_0m', 'circumferential_measurement_5m_below'].map(n => {
                                                                            const p = circ.find((f: any) => f.name === n);
                                                                            if (!p) return null;
                                                                            const label = n.includes('above') ? '-5m' : n.includes('below') ? '+5m' : '0m';
                                                                            return (<div key={n} className="space-y-0.5 min-w-0"><label className="text-[9px] font-bold uppercase block text-center truncate">{label}</label>{renderInspectionField({...p, label}, 'primary')}</div>);
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            )}
                                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-x-2.5 gap-y-1.5">
                                                                {rest.map((p: any) => {
                                                                    const isRepeater = p.type === 'repeater';
                                                                    return (
                                                                        <div key={p.name} className={`space-y-0.5 min-w-0 ${p.type === 'repeater' || p.type === 'textarea' ? 'col-span-full' : 'col-span-1'}`}>
                                                                            {!isRepeater && <label className="text-[9px] font-black uppercase truncate block text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>}
                                                                            {renderInspectionField(p, 'primary')}
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                            {bools.length > 0 && (
                                                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">{bools.map((p: any) => (<div key={p.name} className="space-y-0.5 min-w-0"><label className="text-[9px] font-black uppercase mb-0.5 block truncate text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>{renderInspectionField(p, 'primary')}</div>))}</div>
                                                            )}
                                                        </div>
                                                    );
                                                } else if (type === 'RSEAB') {
                                                    const { location: loc, itemDetails: det, grid: grd, rest: rst } = fieldGroups;
                                                    return (
                                                        <div className="space-y-2.5">
                                                            {loc.length > 0 && (
                                                                <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 space-y-1.5 shadow-sm">
                                                                    <label className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-1">Location</label>
                                                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{loc.map((p: any) => (<div key={p.name} className="space-y-0.5 min-w-0"><label className="text-[9px] font-black uppercase block truncate text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>{renderInspectionField(p, 'primary')}</div>))}</div>
                                                                </div>
                                                            )}
                                                            {det.length > 0 && (
                                                                <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 space-y-1.5 shadow-sm">
                                                                    <label className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-1">Item Details</label>
                                                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                                                                        {det.map((p: any) => {
                                                                            let span = 'space-y-0.5 min-w-0 col-span-1';
                                                                            if (p.name === 'material') span = 'space-y-0.5 min-w-0 col-span-2';
                                                                            else if (p.name === 'debris_desc') span = 'space-y-0.5 min-w-0 col-span-full';
                                                                            return (<div key={p.name} className={span}><label className="text-[9px] font-black uppercase block truncate text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>{renderInspectionField(p, 'primary')}</div>);
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {grd.length > 0 && (
                                                                <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 space-y-1.5 shadow-sm">
                                                                    <label className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-1">Grid & Offset</label>
                                                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{grd.map((p: any) => (<div key={p.name} className="space-y-0.5 min-w-0"><label className="text-[9px] font-black uppercase block truncate text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>{renderInspectionField(p, 'primary')}</div>))}</div>
                                                                </div>
                                                            )}
                                                            {rst.length > 0 && (
                                                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-2.5 gap-y-1.5">
                                                                    {rst.map((p: any) => {
                                                                        const isRepeater = p.type === 'repeater';
                                                                        return (
                                                                            <div key={p.name} className={`space-y-0.5 min-w-0 ${p.type === 'repeater' || p.type === 'textarea' ? 'col-span-full' : 'col-span-1'}`}>
                                                                                {!isRepeater && <label className="text-[9px] font-black uppercase block truncate text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>}
                                                                                {renderInspectionField(p, 'primary')}
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                } else if (type === 'MPINS' || type === 'DMPI' || type === 'RMPI') {
                                                    const validFields = otherFields.filter((f: any) => f && f.name);
                                                    
                                                    // Helper to find and render a specific field, hiding its default label to save space
                                                    const renderCell = (name: string, label?: string) => {
                                                        const p = validFields.find((f: any) => f.name === name);
                                                        if (!p) return null;
                                                        return (
                                                            <div className="w-full min-w-0">
                                                                {label && <label className="text-[9px] font-black uppercase text-slate-500 dark:text-slate-400 mb-0.5 block truncate" title={label}>{label}</label>}
                                                                {renderInspectionField({ ...p, label: p.label }, 'primary')}
                                                            </div>
                                                        );
                                                    };

                                                    return (
                                                        <div className="space-y-2.5">
                                                            {/* Group 1: General Meta Params */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 shadow-sm">
                                                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2">
                                                                    {renderCell('magnetic_ink', 'Magnetic Ink')}
                                                                    {renderCell('surface_condition', 'Surface Cond.')}
                                                                    {renderCell('cleaning_method', 'Cleaning Mthd.')}
                                                                    {renderCell('background_condition', 'BackGrd. Cond.')}
                                                                    
                                                                    {renderCell('magnetic_method', 'Magn. Method')}
                                                                    {renderCell('lighting_method', 'Lighting Method')}
                                                                    {renderCell('calib_block', 'Calibration Blk.')}
                                                                    {renderCell('magnetic_lifting_power', 'Magn. Lifting Power (t)')}

                                                                    {renderCell('orientation', 'Orientation')}
                                                                    {renderCell('indication', 'Indication')}
                                                                    {renderCell('probe', 'Probe')}
                                                                    
                                                                    {renderCell('burmah_c_strip', 'Burmah C. Strip')}
                                                                </div>
                                                            </div>

                                                            {/* Group 2: Clock Readings */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 rounded-lg p-2 shadow-sm space-y-1">
                                                                <div className="grid grid-cols-[60px_1fr_1fr_1fr_1fr_1fr] md:grid-cols-[80px_1fr_1fr_1fr_1fr_1fr] gap-2 items-end mb-1">
                                                                    <div></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">3 O'Clk</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">6 O'Clk</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">9 O'Clk</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">12 O'Clk</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">Nominal</span></div>
                                                                </div>
                                                                <div className="grid grid-cols-[60px_1fr_1fr_1fr_1fr_1fr] md:grid-cols-[80px_1fr_1fr_1fr_1fr_1fr] gap-2 items-center">
                                                                    <div className="text-right pr-2"><span className="text-[10px] font-black uppercase text-slate-500">Brace (mm)</span></div>
                                                                    {renderCell('brace_thick_3clk')}{renderCell('brace_thick_6clk')}{renderCell('brace_thick_9clk')}{renderCell('brace_thick_12clk')}{renderCell('brace_nominal_thickness')}
                                                                </div>
                                                                <div className="grid grid-cols-[60px_1fr_1fr_1fr_1fr_1fr] md:grid-cols-[80px_1fr_1fr_1fr_1fr_1fr] gap-2 items-center mt-1">
                                                                    <div className="text-right pr-2"><span className="text-[10px] font-black uppercase text-slate-500">Chord (mm)</span></div>
                                                                    {renderCell('chord_thick_3clk')}{renderCell('chord_thick_6clk')}{renderCell('chord_thick_9clk')}{renderCell('chord_thick_12clk')}{renderCell('chord_nominal_thickness')}
                                                                </div>
                                                                <div className="grid grid-cols-[60px_1fr_1fr_1fr_1fr_1fr] md:grid-cols-[80px_1fr_1fr_1fr_1fr_1fr] gap-2 items-center mt-1">
                                                                    <div className="text-right pr-2"><span className="text-[10px] font-black uppercase text-slate-500">CP (mV)</span></div>
                                                                    {renderCell('cp_at_3clk')}{renderCell('cp_at_6clk')}{renderCell('cp_at_9clk')}{renderCell('cp_at_12clk')}<div></div>
                                                                </div>
                                                            </div>

                                                            {/* Group 3: Parameters */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 shadow-sm">
                                                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                                                                    {renderCell('current_in_coil_magnet', 'Curr. Coil (A)')}
                                                                    {renderCell('voltage_in_coil_magnet', 'Volt. Coil (V)')}
                                                                    {renderCell('current_pole_spacing', 'Pole Spacing (mm)')}
                                                                    {renderCell('dist_from_datum', 'Dist. Datum (m)')}
                                                                    {renderCell('probe_size', 'Size')}
                                                                </div>
                                                            </div>

                                                            {/* Group 4: Segment Readings */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 rounded-lg p-2 shadow-sm space-y-1">
                                                                <div className="grid grid-cols-[60px_1fr_1fr_1fr_1fr] md:grid-cols-[80px_1fr_1fr_1fr_1fr] gap-2 items-end mb-1">
                                                                    <div></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">6 - 9</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">9 - 12</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">12 - 3</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">3 - 6</span></div>
                                                                </div>
                                                                <div className="grid grid-cols-[60px_1fr_1fr_1fr_1fr] md:grid-cols-[80px_1fr_1fr_1fr_1fr] gap-2 items-center">
                                                                    <div className="text-right pr-2"><span className="text-[9px] font-black uppercase text-slate-500 leading-tight block">Toe<br/>Chord</span></div>
                                                                    {renderCell('toe_chord_6_9')}{renderCell('toe_chord_9_12')}{renderCell('toe_chord_12_3')}{renderCell('toe_chord_3_6')}
                                                                </div>
                                                                <div className="grid grid-cols-[60px_1fr_1fr_1fr_1fr] md:grid-cols-[80px_1fr_1fr_1fr_1fr] gap-2 items-center mt-1">
                                                                    <div className="text-right pr-2"><span className="text-[9px] font-black uppercase text-slate-500 leading-tight block">Weld</span></div>
                                                                    {renderCell('weld_6_9')}{renderCell('weld_9_12')}{renderCell('weld_12_3')}{renderCell('weld_3_6')}
                                                                </div>
                                                                <div className="grid grid-cols-[60px_1fr_1fr_1fr_1fr] md:grid-cols-[80px_1fr_1fr_1fr_1fr] gap-2 items-center mt-1">
                                                                    <div className="text-right pr-2"><span className="text-[9px] font-black uppercase text-slate-500 leading-tight block">Toe<br/>Brace</span></div>
                                                                    {renderCell('toe_brace_6_9')}{renderCell('toe_brace_9_12')}{renderCell('toe_brace_12_3')}{renderCell('toe_brace_3_6')}
                                                                </div>
                                                            </div>
                                                            
                                                            {/* Catch-all for Demagnetised or Any other fields not explicitly placed */}
                                                            {(() => {
                                                                const processedFields = [
                                                                    'magnetic_ink', 'surface_condition', 'cleaning_method', 'background_condition', 'magnetic_method', 'lighting_method', 'calib_block', 'magnetic_lifting_power', 'orientation', 'indication', 'probe', 'burmah_c_strip',
                                                                    'brace_thick_3clk', 'brace_thick_6clk', 'brace_thick_9clk', 'brace_thick_12clk', 'brace_nominal_thickness',
                                                                    'chord_thick_3clk', 'chord_thick_6clk', 'chord_thick_9clk', 'chord_thick_12clk', 'chord_nominal_thickness',
                                                                    'cp_at_3clk', 'cp_at_6clk', 'cp_at_9clk', 'cp_at_12clk',
                                                                    'current_in_coil_magnet', 'voltage_in_coil_magnet', 'current_pole_spacing', 'dist_from_datum', 'probe_size',
                                                                    'toe_chord_6_9', 'toe_chord_9_12', 'toe_chord_12_3', 'toe_chord_3_6',
                                                                    'weld_6_9', 'weld_9_12', 'weld_12_3', 'weld_3_6',
                                                                    'toe_brace_6_9', 'toe_brace_9_12', 'toe_brace_12_3', 'toe_brace_3_6'
                                                                ];
                                                                const remainingFields = validFields.filter((f: any) => !processedFields.includes(f.name));
                                                                
                                                                if (remainingFields.length > 0) {
                                                                    return (
                                                                        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 shadow-sm">
                                                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                                                                                {remainingFields.map((p: any) => (<div key={p.name} className="space-y-0.5 min-w-0"><label className="text-[9px] font-black uppercase block truncate text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>{renderInspectionField(p, 'primary')}</div>))}
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                }
                                                                return null;
                                                            })()}
                                                        </div>
                                                    );
                                                } else if (type === 'ACFMC') {
                                                    const validFields = otherFields.filter((f: any) => f && f.name);

                                                    const renderCell = (name: string, label?: string) => {
                                                        const p = validFields.find((f: any) => f.name === name);
                                                        if (!p) return null;
                                                        return (
                                                            <div className="w-full min-w-0">
                                                                {label && <label className="text-[9px] font-black uppercase text-slate-500 dark:text-slate-400 mb-0.5 block truncate" title={label}>{label}</label>}
                                                                {renderInspectionField({ ...p, label: p.label }, 'primary')}
                                                            </div>
                                                        );
                                                    };

                                                    return (
                                                        <div className="space-y-2.5 animate-in fade-in slide-in-from-bottom-[5%] duration-200">
                                                            {/* Group 1: General Parameters */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 shadow-sm space-y-2">
                                                                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                                                                    {renderCell('acfmc_page', 'ACFM Page')}
                                                                    {renderCell('probe_fl', 'Probe')}
                                                                    {renderCell('probe_flow', 'Probe Flow')}
                                                                    {renderCell('report', 'Report')}
                                                                </div>
                                                                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                                                                    {renderCell('chord_weld_brace', 'Chord/Weld/Brace')}
                                                                    {renderCell('clk_pos', 'Clock Pos.')}
                                                                    {renderCell('direction_travl', 'Travel Dir.')}
                                                                    {renderCell('orientation', 'Orientation')}
                                                                </div>
                                                            </div>

                                                            {/* Group 2: Clock Readings */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 rounded-lg p-2 shadow-sm space-y-1">
                                                                <div className="grid grid-cols-[80px_1fr_1fr_1fr_1fr] gap-2 items-end mb-1">
                                                                    <div></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">12 O'Clk</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">3 O'Clk</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">6 O'Clk</span></div>
                                                                    <div className="text-center"><span className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">9 O'Clk</span></div>
                                                                </div>
                                                                <div className="grid grid-cols-[80px_1fr_1fr_1fr_1fr] gap-2 items-center">
                                                                    <div className="text-right pr-2"><span className="text-[10px] font-black uppercase text-slate-500">Brace (mm)</span></div>
                                                                    {renderCell('brace_thick_12clk')}{renderCell('brace_thick_3clk')}{renderCell('brace_thick_6clk')}{renderCell('brace_thick_9clk')}
                                                                </div>
                                                                <div className="grid grid-cols-[80px_1fr_1fr_1fr_1fr] gap-2 items-center mt-1">
                                                                    <div className="text-right pr-2"><span className="text-[10px] font-black uppercase text-slate-500">Chord (mm)</span></div>
                                                                    {renderCell('chord_thick_12clk')}{renderCell('chord_thick_3clk')}{renderCell('chord_thick_6clk')}{renderCell('chord_thick_9clk')}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                } else if (type === 'BSINS' || type?.includes('BOLTED SUPPORT')) {
                                                    const validFields = otherFields.filter((f: any) => f && f.name);

                                                    const renderCell = (name: string, label?: string) => {
                                                        const p = validFields.find((f: any) => f.name === name || f.label?.toLowerCase() === name.toLowerCase());
                                                        if (!p) return null;
                                                        return (
                                                            <div key={name} className="w-full min-w-0">
                                                                {label && (
                                                                    <label className="text-[9px] font-black uppercase text-slate-500 dark:text-slate-400 mb-0.5 block truncate" title={label}>
                                                                        {label}
                                                                    </label>
                                                                )}
                                                                {renderInspectionField({ ...p, label: label || p.label }, 'primary')}
                                                            </div>
                                                        );
                                                    };

                                                    const renderCheckboxTile = (name: string, label: string) => {
                                                        const p = validFields.find((f: any) => f.name === name || f.label?.toLowerCase() === name.toLowerCase());
                                                        if (!p) return null;
                                                        return (
                                                            <div key={name} className="flex items-center justify-between p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 transition-all shadow-2xs">
                                                                <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 pr-2 truncate" title={label}>
                                                                    {label}
                                                                </span>
                                                                <div className="shrink-0">
                                                                    {renderInspectionField(p, 'primary')}
                                                                </div>
                                                            </div>
                                                        );
                                                    };

                                                    return (
                                                        <div className="space-y-3 animate-in fade-in slide-in-from-bottom-[3%] duration-200">
                                                            {/* 1. STRUCTURAL BOLTING & GAP MATRIX (Member vs Brace) */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-xl p-3 shadow-sm space-y-3">
                                                                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                                                                    <div className="flex items-center gap-2">
                                                                        <div className="w-6 h-6 rounded-md bg-blue-600 dark:bg-blue-500 text-white flex items-center justify-center shadow-xs">
                                                                            <Wrench className="w-3.5 h-3.5" />
                                                                        </div>
                                                                        <div>
                                                                            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                                                                                Bolt Status & Clamp Measurements
                                                                            </h4>
                                                                            <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500">
                                                                                Side-by-side verification: Member vs. Brace
                                                                            </p>
                                                                        </div>
                                                                    </div>
                                                                    <Badge variant="outline" className="text-[8.5px] font-black uppercase px-2 h-4.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800">
                                                                        Member & Brace Matrix
                                                                    </Badge>
                                                                </div>

                                                                {/* Sub-grid A: Bolt Counts */}
                                                                <div className="border border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/40 rounded-lg p-2.5 space-y-2">
                                                                    <div className="text-[9.5px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                                                                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                                                                        Bolt Counts (Qty)
                                                                    </div>
                                                                    
                                                                    <div className="grid grid-cols-[80px_1fr_1fr_1fr_1fr] sm:grid-cols-[100px_1fr_1fr_1fr_1fr] gap-2 items-end pb-1 border-b border-slate-200/60 dark:border-slate-800">
                                                                        <div className="text-[9px] font-black uppercase text-slate-400 dark:text-slate-500 pl-1">Target</div>
                                                                        <div className="text-center text-[9.5px] font-black uppercase text-slate-700 dark:text-slate-300">Bolts Present</div>
                                                                        <div className="text-center text-[9.5px] font-black uppercase text-amber-600 dark:text-amber-400">Bolts Loose</div>
                                                                        <div className="text-center text-[9.5px] font-black uppercase text-rose-600 dark:text-rose-400">Bolts Missing</div>
                                                                        <div className="text-center text-[9.5px] font-black uppercase text-rose-600 dark:text-rose-400">Missing %</div>
                                                                    </div>

                                                                    {/* Member Row */}
                                                                    <div className="grid grid-cols-[80px_1fr_1fr_1fr_1fr] sm:grid-cols-[100px_1fr_1fr_1fr_1fr] gap-2 items-center">
                                                                        <div className="flex items-center gap-1.5 pl-1">
                                                                            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0"></span>
                                                                            <span className="text-[10px] font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider">Member</span>
                                                                        </div>
                                                                        <div>{renderCell('no_bolts_pres_memb')}</div>
                                                                        <div>{renderCell('no_bolts_loose_memb')}</div>
                                                                        <div>{renderCell('no_bolts_miss_memb')}</div>
                                                                        <div>{renderCell('percentage_bolts_miss_memb')}</div>
                                                                    </div>

                                                                    {/* Brace Row */}
                                                                    <div className="grid grid-cols-[80px_1fr_1fr_1fr_1fr] sm:grid-cols-[100px_1fr_1fr_1fr_1fr] gap-2 items-center pt-1 border-t border-slate-200/40 dark:border-slate-800/60">
                                                                        <div className="flex items-center gap-1.5 pl-1">
                                                                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                                                                            <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Brace</span>
                                                                        </div>
                                                                        <div>{renderCell('no_bolts_pres_brace')}</div>
                                                                        <div>{renderCell('no_bolts_loose_brace')}</div>
                                                                        <div>{renderCell('no_bolts_miss_brace')}</div>
                                                                        <div>{renderCell('percentage_bolts_miss_brace')}</div>
                                                                    </div>
                                                                </div>

                                                                {/* Sub-grid B: Gap & Flange Measurements */}
                                                                <div className="border border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/40 rounded-lg p-2.5 space-y-2">
                                                                    <div className="flex items-center justify-between">
                                                                        <div className="text-[9.5px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                                                                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>
                                                                            Gap & Flange Measurements
                                                                        </div>
                                                                        <span className="text-[8.5px] font-bold text-slate-400 dark:text-slate-500 italic">Values in mm</span>
                                                                    </div>

                                                                    <div className="grid grid-cols-[80px_1fr_1fr_1fr] sm:grid-cols-[100px_1fr_1fr_1fr] gap-2 items-end pb-1 border-b border-slate-200/60 dark:border-slate-800">
                                                                        <div className="text-[9px] font-black uppercase text-slate-400 dark:text-slate-500 pl-1">Target</div>
                                                                        <div className="text-center text-[9.5px] font-black uppercase text-slate-700 dark:text-slate-300">Max Gap Top</div>
                                                                        <div className="text-center text-[9.5px] font-black uppercase text-slate-700 dark:text-slate-300">Max Gap Bottom</div>
                                                                        <div className="text-center text-[9.5px] font-black uppercase text-slate-700 dark:text-slate-300">Max Flange Misalign</div>
                                                                    </div>

                                                                    {/* Member Gaps */}
                                                                    <div className="grid grid-cols-[80px_1fr_1fr_1fr] sm:grid-cols-[100px_1fr_1fr_1fr] gap-2 items-center">
                                                                        <div className="flex items-center gap-1.5 pl-1">
                                                                            <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0"></span>
                                                                            <span className="text-[10px] font-black text-blue-700 dark:text-blue-400 uppercase tracking-wider">Member</span>
                                                                        </div>
                                                                        <div>{renderCell('max_gap_top_member')}</div>
                                                                        <div>{renderCell('max_gap_bottom_member')}</div>
                                                                        <div>{renderCell('max_flange_misalign_member')}</div>
                                                                    </div>

                                                                    {/* Brace Gaps */}
                                                                    <div className="grid grid-cols-[80px_1fr_1fr_1fr] sm:grid-cols-[100px_1fr_1fr_1fr] gap-2 items-center pt-1 border-t border-slate-200/40 dark:border-slate-800/60">
                                                                        <div className="flex items-center gap-1.5 pl-1">
                                                                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                                                                            <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Brace</span>
                                                                        </div>
                                                                        <div>{renderCell('max_gap_top_brace')}</div>
                                                                        <div>{renderCell('max_gap_bottom_brace')}</div>
                                                                        <div>{renderCell('max_flange_misalign_brace')}</div>
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            {/* 2. CATHODIC PROTECTION (CP) READINGS - Clubbed & Auto-Aligned */}
                                                            {(() => {
                                                                const cpList = [
                                                                    { key: 'appurtenance_cp', label: 'Appurtenance CP' },
                                                                    { key: 'appurtenance_clamp_cp', label: 'Appurt. Clamp CP' },
                                                                    { key: 'stub_cp', label: 'Stub CP' },
                                                                    { key: 'member_clamp_cp', label: 'Memb. Clamp CP' },
                                                                    { key: 'member_cp', label: 'Member CP' },
                                                                    { key: 'member_cp_2', label: 'Member CP 2' },
                                                                ].filter(item => validFields.some((f: any) => f.name === item.key || f.label?.toLowerCase() === item.key.toLowerCase()));

                                                                const gridClass = cpList.length === 5 
                                                                    ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 items-end"
                                                                    : cpList.length === 4
                                                                    ? "grid grid-cols-2 sm:grid-cols-4 gap-3 items-end"
                                                                    : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end";

                                                                return (
                                                                    <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-xl p-3 shadow-sm space-y-2.5">
                                                                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                                                                            <div className="flex items-center gap-2">
                                                                                <div className="w-6 h-6 rounded-md bg-amber-500 text-white flex items-center justify-center shadow-xs">
                                                                                    <Activity className="w-3.5 h-3.5" />
                                                                                </div>
                                                                                <div>
                                                                                    <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                                                                                        Cathodic Potential (CP) Survey
                                                                                    </h4>
                                                                                    <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500">
                                                                                        Clubbed potential readings for Appurtenance, Stub, and Member
                                                                                    </p>
                                                                                </div>
                                                                            </div>
                                                                            <Badge variant="outline" className="text-[8.5px] font-black uppercase px-2 h-4.5 bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800">
                                                                                Unit: mV
                                                                            </Badge>
                                                                        </div>

                                                                        <div className={gridClass}>
                                                                            {cpList.map(item => renderCell(item.key, item.label))}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })()}

                                                            {/* 3. CLAMP SPECIFICATIONS & GENERAL INTEGRITY */}
                                                            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-xl p-3 shadow-sm space-y-3">
                                                                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                                                                    <div className="flex items-center gap-2">
                                                                        <div className="w-6 h-6 rounded-md bg-emerald-600 dark:bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                                                                            <CheckCircle2 className="w-3.5 h-3.5" />
                                                                        </div>
                                                                        <div>
                                                                            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                                                                                Clamp Specifications & Integrity Checklist
                                                                            </h4>
                                                                            <p className="text-[9px] font-bold text-slate-400 dark:text-slate-500">
                                                                                Hardware specs, coating, liners, and earthing status
                                                                            </p>
                                                                        </div>
                                                                    </div>
                                                                </div>

                                                                {/* Clamp Type */}
                                                                <div className="max-w-md">
                                                                    {renderCell('appurtenance_clamp_type', 'Appurtenance Clamp Type (e.g. J TYPE)')}
                                                                </div>

                                                                {/* 6 Integrity Checkbox Tiles */}
                                                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1">
                                                                    {renderCheckboxTile('clamp_coating_satisfactory', 'Clamp Coating Satisfactory')}
                                                                    {renderCheckboxTile('all_bolts_double_nutted', 'All Bolts Double Nutted')}
                                                                    {renderCheckboxTile('liner_present_member_end', 'Liner Present Member End')}
                                                                    {renderCheckboxTile('earthing_wire_or_bolt_present', 'Earthing Wire or Bolt Present')}
                                                                    {renderCheckboxTile('liner_present_component_end', 'Liner Present Component End')}
                                                                    {renderCheckboxTile('washers_present_all_bolts', 'Washers Present All Bolts')}
                                                                </div>
                                                            </div>

                                                            {/* 4. CATCH-ALL FOR ANY REMAINING / CUSTOM / LEGACY FIELDS */}
                                                            {(() => {
                                                                const processed = [
                                                                    'no_bolts_pres_memb', 'no_bolts_loose_memb', 'no_bolts_miss_memb',
                                                                    'no_bolts_pres_brace', 'no_bolts_loose_brace', 'no_bolts_miss_brace',
                                                                    'max_gap_top_member', 'max_gap_bottom_member', 'max_flange_misalign_member',
                                                                    'max_gap_top_brace', 'max_gap_bottom_brace', 'max_flange_misalign_brace',
                                                                    'appurtenance_cp', 'appurtenance_clamp_cp', 'stub_cp', 'member_clamp_cp', 'member_cp', 'member_cp_2',
                                                                    'appurtenance_clamp_type',
                                                                    'clamp_coating_satisfactory', 'all_bolts_double_nutted',
                                                                    'liner_present_member_end', 'earthing_wire_or_bolt_present',
                                                                    'liner_present_component_end', 'washers_present_all_bolts'
                                                                ];
                                                                const leftovers = validFields.filter((f: any) => !processed.includes(f.name));
                                                                if (leftovers.length === 0) return null;
                                                                return (
                                                                    <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-xl p-3 shadow-sm space-y-2">
                                                                        <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-500">Additional Fields</h4>
                                                                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                                                                            {leftovers.map((p: any) => (
                                                                                <div key={p.name} className="space-y-0.5 min-w-0">
                                                                                    <label className="text-[9px] font-black uppercase truncate block text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>
                                                                                    {renderInspectionField(p, 'primary')}
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })()}
                                                        </div>
                                                    );
                                                } else {
                                                    const isUTWTK = type === 'UTWTK';
                                                    const utwtkResultNames = ['avg_reading', 'min_reading', 'max_reading', 'wall_thickness_loss', '%_wall_thickness_loss'];
                                                    const utwtkTopNames = ['size_of_area_tested', 'reference_point_position', 'scan_type'];
                                                    let validOtherFields = otherFields.filter((f: any) => f && f.name);
                                                    let utwtkResults: any[] = [];
                                                    let utwtkTopFields: any[] = [];
                                                    
                                                    // Extract Event Header fields (Event Name, Event Type, Event Position, Event Description)
                                                    const eventFieldNames = ['event_name', 'event_type', 'event_position', 'event_description'];
                                                    const eventFields = {
                                                        eventName: validOtherFields.find((f: any) => f.name === 'event_name'),
                                                        eventType: validOtherFields.find((f: any) => f.name === 'event_type'),
                                                        eventPosition: validOtherFields.find((f: any) => f.name === 'event_position'),
                                                        eventDescription: validOtherFields.find((f: any) => f.name === 'event_description'),
                                                    };
                                                    const hasEventFields = !!(eventFields.eventName || eventFields.eventType || eventFields.eventPosition || eventFields.eventDescription);

                                                    if (hasEventFields) {
                                                        validOtherFields = validOtherFields.filter((f: any) => !eventFieldNames.includes(f.name));
                                                    }

                                                    if (isUTWTK) {
                                                        utwtkResults = validOtherFields.filter((f: any) => utwtkResultNames.includes(f.name));
                                                        utwtkTopFields = validOtherFields.filter((f: any) => utwtkTopNames.includes(f.name));
                                                        validOtherFields = validOtherFields.filter((f: any) => !utwtkResultNames.includes(f.name) && !utwtkTopNames.includes(f.name));
                                                    }

                                                    const groupedRest = validOtherFields.reduce((acc: any, p: any) => {
                                                        const g = p.group || 'ungrouped';
                                                        if (!acc[g]) acc[g] = [];
                                                        acc[g].push(p);
                                                        return acc;
                                                    }, {});

                                                    return (
                                                        <div className="space-y-2.5">
                                                            {hasEventFields && (
                                                                <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 shadow-sm space-y-1.5">
                                                                    {/* Row 1: Event Name, Event Type, Event Position in one row */}
                                                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                                                        {eventFields.eventName && (
                                                                            <div key="event_name" className="space-y-0.5 min-w-0">
                                                                                <label className="text-[9px] font-black uppercase text-slate-500 dark:text-slate-400 block truncate" title={eventFields.eventName.label || "Event Name"}>
                                                                                    {eventFields.eventName.label || "Event Name"}
                                                                                </label>
                                                                                {renderInspectionField(eventFields.eventName, 'primary')}
                                                                            </div>
                                                                        )}
                                                                        {eventFields.eventType && (
                                                                            <div key="event_type" className="space-y-0.5 min-w-0">
                                                                                <label className="text-[9px] font-black uppercase text-slate-500 dark:text-slate-400 block truncate" title={eventFields.eventType.label || "Event Type"}>
                                                                                    {eventFields.eventType.label || "Event Type"}
                                                                                </label>
                                                                                {renderInspectionField(eventFields.eventType, 'primary')}
                                                                            </div>
                                                                        )}
                                                                        {eventFields.eventPosition && (
                                                                            <div key="event_position" className="space-y-0.5 min-w-0">
                                                                                <label className="text-[9px] font-black uppercase text-slate-500 dark:text-slate-400 block truncate" title={eventFields.eventPosition.label || "Event Position"}>
                                                                                    {eventFields.eventPosition.label || "Event Position"}
                                                                                </label>
                                                                                {renderInspectionField(eventFields.eventPosition, 'primary')}
                                                                            </div>
                                                                        )}
                                                                    </div>

                                                                    {/* Row 2: Event Description in Next Line */}
                                                                    {eventFields.eventDescription && (
                                                                        <div key="event_description" className="w-full space-y-0.5 pt-0.5">
                                                                            <label className="text-[9px] font-black uppercase text-slate-500 dark:text-slate-400 block truncate" title={eventFields.eventDescription.label || "Event Description"}>
                                                                                {eventFields.eventDescription.label || "Event Description"}
                                                                            </label>
                                                                            {renderInspectionField(eventFields.eventDescription, 'primary')}
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            )}
                                                            {isUTWTK && utwtkTopFields.length > 0 && (
                                                                <div className="w-full">
                                                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                                                                        {utwtkTopNames.map(name => {
                                                                            const p = utwtkTopFields.find((f: any) => f.name === name);
                                                                            if (!p) return null;
                                                                            return (
                                                                                <div key={p.name} className="space-y-0.5 min-w-0">
                                                                                    <label className="text-[9px] font-black uppercase truncate block text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>
                                                                                    {renderInspectionField(p, 'primary')}
                                                                                </div>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {isUTWTK && utwtkResults.length > 0 && (
                                                                <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-2 shadow-sm space-y-1.5">
                                                                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                                                                        {utwtkResultNames.map(name => {
                                                                            const p = utwtkResults.find((f: any) => f.name === name);
                                                                            if (!p) return null;
                                                                            return (
                                                                                <div key={p.name} className="space-y-0.5 min-w-0">
                                                                                    <label className="text-[9px] font-black uppercase truncate block text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>
                                                                                    {renderInspectionField(p, 'primary')}
                                                                                </div>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {Object.keys(groupedRest).map(groupName => {
                                                                const isUngrouped = groupName === 'ungrouped';
                                                                const fields = groupedRest[groupName].filter((p: any) => !(isAnomaly && (p.name === 'has_anomaly' || p.name === 'anomalydata')) && shouldShowField(p));
                                                                if (fields.length === 0) return null;
                                                                
                                                                return (
                                                                    <div key={groupName} className={!isUngrouped ? "border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 rounded-lg p-1.5 space-y-1 shadow-sm" : "w-full"}>
                                                                        {!isUngrouped && (
                                                                            <label className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest block border-b border-slate-100 dark:border-slate-800 pb-0.5">
                                                                                {groupName === 'marine_growth' ? 'Marine Growth' : (groupName === 'grid_coordinates' || groupName === 'grid' ? 'Grid & Offset' : groupName)}
                                                                            </label>
                                                                        )}
                                                                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-x-2 gap-y-1">
                                                                            {fields.map((p: any) => {
                                                                                if (isAnomaly && (p.name === 'has_anomaly' || p.name === 'anomalydata')) return null;
                                                                                if (!shouldShowField(p)) return null;
                                                                                const isWide = p.type === 'repeater' || p.type === 'textarea';
                                                                                const isRepeater = p.type === 'repeater';
                                                                                return (
                                                                                    <motion.div layout key={p.name} className={`${isWide ? 'col-span-full' : 'col-span-1'} space-y-0.5 min-w-0`}>
                                                                                        {!isRepeater && (
                                                                                            <label className="text-[9px] font-black uppercase truncate block text-slate-600 dark:text-slate-400" title={p.label || p.name}>{p.label || p.name}</label>
                                                                                        )}
                                                                                        {renderInspectionField(p, 'primary')}
                                                                                    </motion.div>
                                                                                );
                                                                            })}
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    );
                                                }
                                            })()}
                                            {(!resolvedFields || resolvedFields.length === 0) && (<div className="py-4 text-center"><p className="text-xs text-slate-400 italic">No additional specialized fields for this type.</p></div>)}
                                        </>
                                    );
                                })()}
                            </motion.div>
                        </AnimatePresence>

                        <div className="space-y-1.5 p-2 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-950 shadow-sm animate-in fade-in slide-in-from-top-1">
                            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1">
                                <label className="text-[10px] font-black text-slate-900 dark:text-slate-100 uppercase tracking-widest block">Inspection Result</label>
                                {(isIncomplete || findingType === 'Incomplete') && (findingType === 'Anomaly' || findingType === 'Finding') && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                                        {findingType} + Incomplete
                                    </span>
                                )}
                            </div>
                            <div className="grid grid-cols-4 gap-1.5">
                                <Button variant={findingType === 'Complete' && !(isIncomplete || findingType === 'Incomplete') ? 'default' : 'outline'} onClick={() => { if (findingType === 'Anomaly' || findingType === 'Finding') { if (anomalyData.defectCode || anomalyData.description) { if (!confirm('Switching to Complete will clear the defect/finding details. Continue?')) return; } setAnomalyData({defectCode: '', priority: '', defectType: '', description: '', recommendedAction: '', rectify: false, rectifiedDate: '', rectifiedRemarks: '', severity: 'Minor', referenceNo: '' }); setLastAutoMatchedRuleId(null); setIsManualOverride(false); } if (setIsIncomplete) setIsIncomplete(false); setFindingType('Complete'); }} className={`h-8 text-[10px] font-bold transition-all ${findingType === 'Complete' && !(isIncomplete || findingType === 'Incomplete') ? 'bg-green-600 dark:bg-green-700 hover:bg-green-700 dark:hover:bg-green-800 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-green-50 dark:hover:bg-green-900/20'}`}><CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Complete</Button>
                                <Button variant={findingType === 'Finding' ? 'default' : 'outline'} onClick={() => { if (findingType !== 'Finding') setAnomalyData((prev: any) => ({ ...prev, referenceNo: '' })); setFindingType('Finding'); setIsManualOverride(true); }} className={`h-8 text-[10px] font-bold transition-all ${findingType === 'Finding' ? 'bg-blue-600 dark:bg-blue-700 hover:bg-blue-700 dark:hover:bg-blue-800 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-900/20'}`}><FileText className="w-3.5 h-3.5 mr-1" /> Finding</Button>
                                <Button variant={findingType === 'Anomaly' ? 'default' : 'outline'} onClick={() => { if (findingType !== 'Anomaly') setAnomalyData((prev: any) => ({ ...prev, referenceNo: '' })); setFindingType('Anomaly'); setIsManualOverride(true); }} className={`h-8 text-[10px] font-bold transition-all ${findingType === 'Anomaly' ? 'bg-red-600 dark:bg-red-700 hover:bg-red-700 dark:hover:bg-red-800 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-900/20'}`}><AlertCircle className="w-3.5 h-3.5 mr-1" /> Anomaly</Button>
                                <Button variant={(isIncomplete || findingType === 'Incomplete') ? 'default' : 'outline'} onClick={() => { const nextIncomplete = !(isIncomplete || findingType === 'Incomplete'); if (setIsIncomplete) { setIsIncomplete(nextIncomplete); if (!nextIncomplete && findingType === 'Incomplete') setFindingType('Complete'); } else { setFindingType(nextIncomplete ? 'Incomplete' : 'Complete'); } setIsManualOverride(true); }} className={`h-8 text-[10px] font-bold transition-all ${(isIncomplete || findingType === 'Incomplete') ? 'bg-amber-500 dark:bg-amber-600 hover:bg-amber-600 dark:hover:bg-amber-700 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-900/20'}`}><Clock className="w-3.5 h-3.5 mr-1" /> Incomplete</Button>
                            </div>
                        </div>

                        {(findingType === 'Anomaly' || findingType === 'Finding') && (
                            <div className={`mt-2 p-2.5 rounded-lg border-2 space-y-2 animate-in fade-in slide-in-from-top-2 ${isAnomaly ? 'border-red-200 dark:border-red-900/30 bg-red-50/30 dark:bg-red-900/10' : 'border-blue-200 dark:border-blue-900/30 bg-blue-50/30 dark:bg-blue-900/10'}`}>
                                <div className={`text-[10px] font-black uppercase tracking-widest border-b pb-1 ${isAnomaly ? 'text-red-700 dark:text-red-400 border-red-200 dark:border-red-800' : 'text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800'}`}>{isAnomaly ? '⚠ Anomaly / Defect Details' : '📋 Finding Details'}</div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-2">
                                    <div className="space-y-0.5 min-w-0">
                                        <label className="text-[9px] font-bold text-slate-800 dark:text-slate-200 uppercase truncate block">{isAnomaly ? 'Defect Code' : 'Finding Code'} *</label>
                                        <select value={anomalyData.defectCode} onChange={(e) => setAnomalyData((prev: any) => ({ ...prev, defectCode: e.target.value }))} className={`flex h-8 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-semibold dark:text-slate-200 ${ringClass}`}><option value="">Select Code</option>{defectCodes.map(c => (<option key={c.lib_id} value={c.lib_desc}>{c.lib_desc}</option>))}</select>
                                    </div>
                                    <div className="space-y-0.5 min-w-0">
                                        <label className="text-[9px] font-bold text-slate-800 dark:text-slate-200 uppercase truncate block">{isAnomaly ? 'Defect Type' : 'Finding Type'}</label>
                                        <select value={anomalyData.defectType} onChange={(e) => setAnomalyData((prev: any) => ({ ...prev, defectType: e.target.value }))} className={`flex h-8 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-semibold dark:text-slate-200 ${ringClass}`}><option value="">Select Type</option>{availableDefectTypes.map(t => (<option key={t.lib_id} value={t.lib_desc}>{t.lib_desc}</option>))}</select>
                                    </div>
                                    <div className="space-y-0.5 min-w-0">
                                        <label className="text-[9px] font-bold text-slate-800 dark:text-slate-200 uppercase truncate block">Priority *</label>
                                        <select value={anomalyData.priority} onChange={(e) => setAnomalyData((prev: any) => ({ ...prev, priority: e.target.value }))} className={`flex h-8 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-semibold dark:text-slate-200 ${ringClass}`}><option value="">Select Priority</option>{priorities.map(p => (<option key={p.lib_id} value={p.lib_desc}>{p.lib_desc}</option>))}</select>
                                    </div>
                                    <div className="space-y-0.5 min-w-0">
                                        <div className="flex items-center justify-between">
                                            <label className="text-[9px] font-bold text-slate-800 dark:text-slate-200 uppercase truncate">Reference No</label>
                                            <button
                                                type="button"
                                                onClick={() => setAnomalyData((prev: any) => ({ ...prev, referenceNo: "" }))}
                                                className="text-[9px] font-bold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 flex items-center gap-1 cursor-pointer transition-colors"
                                                title="Auto-generate next reference number"
                                            >
                                                <Sparkles className="w-2.5 h-2.5" /> Auto
                                            </button>
                                        </div>
                                        <div className="relative"><input ref={refInputRef} type="text" value={anomalyData.referenceNo} onChange={(e) => setAnomalyData((prev: any) => ({ ...prev, referenceNo: e.target.value }))} onFocus={() => setPrevRefNo(anomalyData.referenceNo)} onBlur={async (e) => { const isValid = await validateAnomalyRef(e.target.value); if (!isValid) setTimeout(() => refInputRef.current?.focus(), 10); }} placeholder="Auto-generating..." className={`flex h-8 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-mono font-bold dark:text-slate-200 focus:outline-none focus:ring-2 ${ringClass}`} /></div>
                                    </div>
                                    <div className="space-y-0.5 col-span-full">
                                        <label className="text-[9px] font-bold text-slate-800 dark:text-slate-200 uppercase">{isAnomaly ? 'Defect Description' : 'Finding Description'}</label>
                                        <textarea value={anomalyData.description} onChange={(e) => setAnomalyData((prev: any) => ({ ...prev, description: e.target.value }))} placeholder={`Enter ${isAnomaly ? 'defect' : 'finding'} description...`} className={`w-full min-h-[45px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-1.5 text-xs font-semibold dark:text-slate-200 focus:outline-none focus:ring-2 resize-none ${ringClass}`} />
                                    </div>
                                    <div className="space-y-0.5 col-span-full">
                                        <label className="text-[9px] font-bold text-slate-800 dark:text-slate-200 uppercase">Recommendation</label>
                                        <textarea value={anomalyData.recommendedAction} onChange={(e) => setAnomalyData((prev: any) => ({ ...prev, recommendedAction: e.target.value }))} placeholder="Enter recommendation..." className={`w-full min-h-[45px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-1.5 text-xs font-semibold dark:text-slate-200 focus:outline-none focus:ring-2 resize-none ${ringClass}`} />
                                    </div>
                                </div>
                                <div className="p-2 border border-green-100 dark:border-green-900/30 bg-green-50/80 dark:bg-green-900/10 rounded-lg space-y-2">
                                    <div className="flex items-center gap-2"><input type="checkbox" id="rectifyCheck" checked={anomalyData.rectify} onChange={(e) => { const checked = e.target.checked; setAnomalyData((prev: any) => { const curRef = String(prev.referenceNo || '').trim(); const nextRef = checked ? (curRef && !curRef.endsWith('R') ? `${curRef}R` : curRef) : curRef.replace(/R$/, ''); return { ...prev, rectify: checked, referenceNo: nextRef }; }); }} className="w-3.5 h-3.5 rounded text-green-600 focus:ring-green-500 border-green-300 dark:border-green-800 cursor-pointer" /><label htmlFor="rectifyCheck" className="text-[11px] font-bold text-green-800 dark:text-green-400 cursor-pointer">Rectify {categoryLabel}</label></div>
                                    {anomalyData.rectify && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 animate-in fade-in zoom-in-95">
                                            <div className="space-y-0.5"><label className="text-[9px] font-bold text-green-700 uppercase">Rectified Date</label><Input type="date" value={anomalyData.rectifiedDate} onChange={(e) => setAnomalyData((prev: any) => ({ ...prev, rectifiedDate: e.target.value }))} className="h-7 text-xs bg-white dark:bg-slate-950 border-green-200 dark:border-green-900/30" /></div>
                                            <div className="space-y-0.5"><label className="text-[9px] font-bold text-green-700 uppercase">Rectification Remarks</label><textarea value={anomalyData.rectifiedRemarks} onChange={(e) => setAnomalyData((prev: any) => ({ ...prev, rectifiedRemarks: e.target.value }))} placeholder="How was it rectified?" className="w-full min-h-[35px] rounded border border-green-200 dark:border-green-900/30 p-1.5 text-xs bg-white dark:bg-slate-950 dark:text-slate-200 focus:ring-green-500 resize-none"></textarea></div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {(isIncomplete || findingType === 'Incomplete') && (
                            <div className="pt-2 animate-in fade-in slide-in-from-top-2">
                                <label className="text-[9px] font-bold text-amber-600 uppercase mb-1 block">Reason for Incomplete Task *</label>
                                <textarea value={incompleteReason} onChange={(e) => setIncompleteReason(e.target.value)} placeholder="e.g. Obstacles cant inspect..." className="w-full min-h-[50px] rounded border border-amber-200 dark:border-amber-900/30 p-2 text-xs bg-amber-50/30 dark:bg-amber-900/10 dark:text-slate-200 focus:ring-amber-500 resize-none"></textarea>
                            </div>
                        )}

                        <div className="space-y-1">
                            <div className="flex items-center justify-between">
                                <label className="text-[10px] font-bold text-slate-800 dark:text-slate-200 uppercase flex items-center gap-1"><FileText className="w-3 h-3" /> Findings</label>
                                <div className="flex items-center gap-1.5">
                                    <VoiceInspectionAssistant
                                        inspMethod={inspMethod}
                                        structureType={headerData?.structureType || (isRov ? 'platform' : 'platform')}
                                        componentInfo={{
                                            name: selectedComp?.name,
                                            type: selectedComp?.raw?.code || selectedComp?.component_type || selectedComp?.type,
                                            elevation: getFormDepth(),
                                            depth: getFormDepth(),
                                        }}
                                        activeSpec={activeSpec || ''}
                                        availableFields={availableFieldNames}
                                        onApplyExtraction={handleVoiceExtractionApplied}
                                    />
                                    <FindingsSuggestionEngine supabase={supabase} componentType={selectedComp?.raw?.type || ""} inspectionTypeCode={activeSpec || ""} formData={dynamicProps} onSelect={(val) => { if (recordNotes && recordNotes.trim()) setRecordNotes(`${recordNotes.trim()}\n${val}`); else setRecordNotes(val); }} currentFinding={recordNotes} />
                                </div>
                            </div>
                            <textarea value={recordNotes} onChange={(e) => setRecordNotes(e.target.value)} placeholder="Observation specifics..." className="w-full min-h-[38px] h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none bg-slate-50/50 dark:bg-slate-950/50 dark:text-slate-200 shadow-inner"></textarea>
                        </div>

                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <label className="text-[10px] font-bold text-slate-800 dark:text-slate-200 uppercase flex items-center gap-1"><Paperclip className="w-3.5 h-3.5" /> Attachments ({pendingAttachments.length})</label>
                                <div className="flex gap-1.5 items-center">
                                    {pendingAttachments.length > 1 && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            className="h-7 text-[10px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-2"
                                            onClick={handleResetAttachmentOrder}
                                            title="Reset attachments to default chronological order"
                                        >
                                            <RotateCcw className="w-3 h-3 mr-1 text-blue-500" /> Reset Order
                                        </Button>
                                    )}
                                    {lineDrawingPrepared && (
                                        <LineDrawingDialog
                                            open={lineDrawingOpen}
                                            onOpenChange={setLineDrawingOpen}
                                            prepared={lineDrawingPrepared}
                                            fileBaseName={`Debris_Location_Sketch_${lineDrawingQid || 'component'}`}
                                            onUse={handleUseLineDrawing}
                                        />
                                    )}
                                    {(lineDrawingPrepared || lineDrawingLoading) && (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={lineDrawingLoading || !lineDrawingPrepared}
                                            className="h-7 text-[10px] font-bold border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                            onClick={() => setLineDrawingOpen(true)}
                                            title={lineDrawingLoading ? "Loading 3D sketch geometry..." : "Preview the Debris Location sketch and add it as an attachment"}
                                        >
                                            {lineDrawingLoading ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin text-orange-500" /> : <PenTool className="w-3.5 h-3.5 mr-1 text-orange-500" />}
                                            Line Drawing
                                        </Button>
                                    )}
                                    <Button variant="outline" size="sm" className="h-7 text-[10px] font-bold border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { const snaps = recordedFiles.filter(f => f.type === 'photo'); if (snaps.length > 0) setIsAttachmentManagerOpen(true); else toast.info("No screen captures available."); }}><Camera className="w-3.5 h-3.5 mr-1 text-blue-500" /> From Grabs</Button>
                                    <Button variant="outline" size="sm" className="h-7 text-[10px] font-bold border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { const input = document.createElement('input'); input.type = 'file'; input.multiple = true; input.onchange = (e) => { const files = (e.target as HTMLInputElement).files; if (files) { const newAtts = Array.from(files).map((f, fIdx) => { const isAnomaly = findingType === 'Anomaly'; const isFinding = findingType === 'Finding'; const prefix = isAnomaly ? 'Anomaly - ' : (isFinding ? 'Findings - ' : ''); const refNo = anomalyData.referenceNo || 'Pending'; const sortOrder = pendingAttachments.length + fIdx + 1; return { id: Math.random().toString(36).substr(2, 9), file: f, name: f.name, type: f.type.startsWith('video') ? 'VIDEO' as const : (f.type.startsWith('image') ? 'PHOTO' as const : 'DOCUMENT' as const), title: prefix ? `${prefix}${refNo}` : f.name, description: '', source: 'UPLOAD', sort_order: sortOrder, meta: { sort_order: sortOrder }, previewUrl: URL.createObjectURL(f) }; }); setPendingAttachments((prev: any[]) => [...prev, ...newAtts]); } }; input.click(); }}><CloudUpload className="w-3.5 h-3.5 mr-1 text-green-500" /> Upload</Button>
                                </div>
                            </div>
                            {pendingAttachments.length > 0 && (
                                <div className="grid grid-cols-2 gap-2 max-h-[160px] overflow-y-auto p-1 bg-slate-50/50 dark:bg-slate-950/50 rounded-lg border border-slate-100 dark:border-slate-800">
                                    {pendingAttachments.map((att, attIdx) => {
                                        const isPhoto = !att.type || String(att.type).toUpperCase() === 'PHOTO' || String(att.type).toLowerCase().includes('image') || String(att.meta?.type).toUpperCase() === 'PHOTO';
                                        const isVideo = String(att.type).toUpperCase() === 'VIDEO' || String(att.meta?.type).toUpperCase() === 'VIDEO';
                                        const resolvedPreview = att.previewUrl || (att.id ? `/api/attachment/url?id=${encodeURIComponent(att.id)}${att.path ? `&path=${encodeURIComponent(att.path)}` : ''}` : (att.path ? `/api/attachment/download?path=${encodeURIComponent(att.path)}` : ''));
                                        return (
                                            <div key={att.id || `att-${attIdx}`} className="relative group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-1.5 flex gap-2 overflow-hidden shadow-sm hover:border-blue-300 dark:hover:border-blue-700 transition-all">
                                                <div 
                                                    className="w-12 h-12 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden flex-shrink-0 relative cursor-pointer hover:ring-2 hover:ring-blue-400 transition-all flex items-center justify-center" 
                                                    onClick={() => setEditingAttachment({ ...att, recordAttachments: pendingAttachments })}
                                                    title={`Click to preview & edit (Order #${attIdx + 1})`}
                                                >
                                                    <span className="absolute top-0.5 left-0.5 z-10 text-[8px] font-black bg-slate-900/80 text-white px-1 py-0.2 rounded shadow">
                                                        #{attIdx + 1}
                                                    </span>
                                                    {isPhoto && resolvedPreview ? (
                                                        <>
                                                            <img 
                                                                key={`${att.id || attIdx}-${resolvedPreview}`}
                                                                src={resolvedPreview} 
                                                                alt={att.title || att.name || "Attachment"} 
                                                                className="w-full h-full object-cover" 
                                                                onError={(e) => {
                                                                    const target = e.currentTarget;
                                                                    if (att.id && !target.src.includes('/api/attachment/url')) {
                                                                        target.src = `/api/attachment/url?id=${encodeURIComponent(att.id)}`;
                                                                    } else if (att.path && !target.src.includes('/api/attachment/download')) {
                                                                        target.src = `/api/attachment/download?path=${encodeURIComponent(att.path)}`;
                                                                    } else {
                                                                        target.style.display = 'none';
                                                                        const fallback = target.parentElement?.querySelector('.img-fallback') as HTMLElement;
                                                                        if (fallback) fallback.style.display = 'flex';
                                                                    }
                                                                }}
                                                            />
                                                            <div className="img-fallback hidden w-full h-full items-center justify-center bg-slate-200 dark:bg-slate-800 text-slate-500">
                                                                <FileText className="w-5 h-5 opacity-50" />
                                                            </div>
                                                        </>
                                                    ) : isVideo && resolvedPreview ? (
                                                        <div className="w-full h-full relative">
                                                            <video src={resolvedPreview} className="w-full h-full object-cover" />
                                                            <div className="absolute inset-0 flex items-center justify-center bg-black/20"><Video className="w-5 h-5 text-white opacity-80" /></div>
                                                        </div>
                                                    ) : (
                                                        <div className="w-full h-full flex items-center justify-center bg-slate-200 dark:bg-slate-800">
                                                            {isVideo ? <Video className="w-5 h-5 opacity-40" /> : <FileText className="w-5 h-5 opacity-40" />}
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex-1 min-w-0 pr-12 flex flex-col gap-0.5">
                                                    <Input value={att.title} onChange={(e) => setPendingAttachments((prev: any[]) => prev.map(a => a.id === att.id ? { ...a, title: e.target.value } : a))} className="h-5 text-[10px] font-black border-none bg-slate-50/50 dark:bg-slate-950/50 rounded-sm px-1 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 text-slate-800 dark:text-slate-200" placeholder="Title..." />
                                                    <Input value={att.description} onChange={(e) => setPendingAttachments((prev: any[]) => prev.map(a => a.id === att.id ? { ...a, description: e.target.value } : a))} className="h-4 text-[9px] font-medium italic border-none bg-transparent p-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 text-slate-500" placeholder="Remark..." />
                                                </div>
                                                <div className="absolute top-1 right-1 flex items-center gap-0.5">
                                                    {pendingAttachments.length > 1 && (
                                                        <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
                                                            <button
                                                                type="button"
                                                                disabled={attIdx === 0}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleMoveAttachment(attIdx, -1);
                                                                }}
                                                                title="Move earlier (Order up)"
                                                                className="p-0.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-25 disabled:pointer-events-none"
                                                            >
                                                                <ChevronUp className="w-3 h-3" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={attIdx === pendingAttachments.length - 1}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleMoveAttachment(attIdx, 1);
                                                                }}
                                                                title="Move later (Order down)"
                                                                className="p-0.5 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-25 disabled:pointer-events-none"
                                                            >
                                                                <ChevronDown className="w-3 h-3" />
                                                            </button>
                                                        </div>
                                                    )}
                                                    <button onClick={() => { if (att.isExisting) setDeletedAttachmentIds(prev => [...prev, att.id]); setPendingAttachments((prev: any[]) => prev.filter(a => a.id !== att.id)); }} className="opacity-0 group-hover:opacity-100 p-0.5 rounded bg-red-50 dark:bg-red-900/30 text-red-500 dark:text-red-400 hover:bg-red-500 hover:text-white transition-all shadow-sm"><X className="w-3 h-3" /></button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                            {pendingAttachments.length === 0 && (
                                <div className="py-2.5 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-center gap-1.5 bg-slate-50/50 dark:bg-slate-950/50 opacity-60"><Paperclip className="w-3.5 h-3.5 text-slate-400" /><span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">No Attachments</span></div>
                            )}
                        </div>
                    </div>
                </div>
            </ScrollArea>

            <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0">
                <div className="w-full">
                    {issues.length > 0 && !isEditing && (
                        <div className="mb-2 p-2 rounded-lg border border-amber-200 dark:border-amber-900/30 bg-amber-50 dark:bg-amber-900/10 text-amber-800 dark:text-amber-400 text-[10px] font-semibold flex items-start gap-2 shadow-sm">
                            <span className="text-amber-500 text-sm leading-none mt-0.5">⚠</span>
                            <div>
                                <span className="font-black uppercase text-[9px] tracking-wider block mb-0.5">Checklist incomplete</span>
                                {issues.map((issue, i) => (<span key={i} className="block text-amber-700 dark:text-amber-500">• {issue}</span>))}
                                <div className="mt-1 text-[9px] text-amber-500 italic">Enable Manual Entry mode in the header to bypass.</div>
                            </div>
                        </div>
                    )}
                    <Button disabled={isCommitting || !canCommit} onClick={handleCommitRecord} className={`w-full h-9 font-black shadow-lg text-white text-xs tracking-wide rounded-lg transition-all ${canCommit ? 'bg-blue-600 hover:bg-blue-700 active:scale-[0.98]' : 'bg-slate-300 cursor-not-allowed'}`}>
                        {isCommitting ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-2" />} 
                        {isCommitting ? "Committing..." : (isEditing ? "Update Record" : "Commit Record & Reset")}
                    </Button>
                </div>
            </div>

            {/* Security Confirmation Modal for Accidental Dive / Tape Change */}
            <Dialog open={!!pendingAssignmentChange} onOpenChange={(open) => !open && setPendingAssignmentChange(null)}>
                <DialogContent className="max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl rounded-2xl p-5 z-[9999]">
                    <DialogHeader className="space-y-2">
                        <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
                            <div className="p-2 bg-amber-100 dark:bg-amber-950/60 rounded-xl border border-amber-300 dark:border-amber-800">
                                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                            </div>
                            <div>
                                <DialogTitle className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-slate-100">
                                    Confirm Dive & Tape Assignment Change
                                </DialogTitle>
                                <DialogDescription className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                    Security guard against accidental typo or unintended modification.
                                </DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>

                    {pendingAssignmentChange && (
                        <div className="space-y-3 py-2 text-xs">
                            <div className="bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-xl p-3 text-[11px] text-amber-900 dark:text-amber-200">
                                You are modifying the <strong>{inspMethod === "ROV" ? "Deployment" : "Dive"}</strong> and/or <strong>Tape</strong> assignment for this inspection record.
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-[10px]">
                                <div className="p-2.5 bg-slate-100 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700/60 space-y-1">
                                    <span className="font-black uppercase tracking-wider text-slate-400 block text-[9px]">Current Assignment</span>
                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                        DIVE: <span className="text-blue-600 dark:text-blue-400">{pendingAssignmentChange.oldDiveNo}</span>
                                    </div>
                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                        TAPE: <span className="text-blue-600 dark:text-blue-400">{pendingAssignmentChange.oldTapeNo}</span>
                                    </div>
                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                        CH: <span className="text-blue-600 dark:text-blue-400">{pendingAssignmentChange.oldChapter}</span>
                                    </div>
                                    <div className="text-[9px] text-slate-500 font-mono mt-1">
                                        Date: {dynamicProps?.inspection_date || "-"} {dynamicProps?.inspection_time || "-"}
                                    </div>
                                </div>

                                <div className="p-2.5 bg-blue-50 dark:bg-blue-950/40 rounded-xl border border-blue-200 dark:border-blue-800 space-y-1">
                                    <span className="font-black uppercase tracking-wider text-blue-600 dark:text-blue-400 block text-[9px]">New Assignment</span>
                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                        DIVE: <span className="text-emerald-600 dark:text-emerald-400">{pendingAssignmentChange.newDiveNo}</span>
                                    </div>
                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                        TAPE: <span className="text-emerald-600 dark:text-emerald-400">{pendingAssignmentChange.newTapeNo}</span>
                                    </div>
                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                        CH: <span className="text-emerald-600 dark:text-emerald-400">{pendingAssignmentChange.newChapter}</span>
                                    </div>
                                    <div className="text-[9px] text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                                        Rec. Counter: {pendingAssignmentChange.recommendedCounter || "00:00:00"}
                                    </div>
                                </div>
                            </div>

                            <div className="text-[10px] text-slate-500 dark:text-slate-400 italic">
                                Note: Confirming will also automatically synchronize the corresponding tape, chapter, inspection date/time, and calculated tape counter.
                            </div>
                        </div>
                    )}

                    <DialogFooter className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPendingAssignmentChange(null)}
                            className="h-8 text-[11px] font-bold"
                        >
                            Cancel (Keep Current)
                        </Button>
                        <Button
                            type="button"
                            variant="default"
                            size="sm"
                            onClick={confirmAssignmentChange}
                            className="h-8 text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-500/20"
                        >
                            Confirm & Synchronize
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
};
