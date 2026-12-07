"use client";

import React from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { parseClientDate, toDatetimeLocalString, toUtcIsoTimestamp } from "@/utils/client-date";
import { doesInspectionTypeMatchMode } from "@/utils/inspection-mode";
import {
    Clock,
    Activity,
    X,
    AlertTriangle,
    Search,
    Plus,
    Check,
    ChevronRight,
    Layers,
    Info,
    Camera,
    Trash2,
    CloudUpload,
    Paperclip,
    FileText,
    Video,
    History,
    ArrowRightLeft,
    Film,
    Anchor,
    Eye,
    RotateCcw,
    ChevronLeft,
    MapPin
} from "lucide-react";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ComponentSpecDialog } from "@/components/dialogs/component-spec-dialog";
import { ReportPreviewDialog } from "@/components/ReportPreviewDialog";
import { SeabedSurveyGuiInline } from "@/app/dashboard/inspection/rov/components/SeabedSurveyGuiDialog";
import { PipelineSeabedEventMap } from "@/components/inspection/pipeline-seabed-event-map";
import { ReportWizardDialog } from "./ReportWizardDialog";

import DiveJobSetupDialog from "@/app/dashboard/inspection/dive/components/DiveJobSetupDialog";
import DiveCalibrationDialog from "@/app/dashboard/inspection/dive/components/DiveCalibrationDialog";
import RovCalibrationDialog from "@/app/dashboard/inspection/rov/components/RovCalibrationDialog";

import DiveMovementLog from "@/app/dashboard/inspection/dive/components/DiveMovementLog";

import ROVJobSetupDialog from "@/app/dashboard/inspection/rov/components/ROVJobSetupDialog";
import ROVMovementLog from "@/app/dashboard/inspection/rov/components/ROVMovementLog";
import { AttachmentEditorDialog } from "./AttachmentEditorDialog";
import { getAttachmentUrl } from "@/utils/attachment-utils";

import { getReportHeaderData } from "@/utils/company-settings";
import { checkTapeDuplicate } from "../utils/tape-validation";
import { generateROVRSCORReport } from "@/utils/report-generators/rov-rscor-report";
import { generateROVRSCORV2Report } from "@/utils/report-generators/rov-rscor-v2-report";
import { generateROVAnodeReport } from "@/utils/report-generators/rov-anode-report";
import { generateROVCPReport } from "@/utils/report-generators/rov-cp-report";
import { generateROVRICMIReport } from "@/utils/report-generators/rov-ricmi-report";
import { generateROVSelectedNodeReport } from "@/utils/report-generators/rov-selected-node-report";
import { generateROVRGVIReport } from "@/utils/report-generators/rov-rgvi-report";
import { generateROVCondSketchReport } from "@/utils/report-generators/rov-rcond-sketch-report";
import { generateROVRRISIReport } from "@/utils/report-generators/rov-rrisi-report";
import { generateROVRMGIReport } from "@/utils/report-generators/rov-rmgi-report";
import { generateDivingGVINSReport } from "@/utils/report-generators/diving-gvins-report";
import { generateDivingANMAINReport } from "@/utils/report-generators/diving-anmain-report";
import { generateDivingDCASNUWReport } from "@/utils/report-generators/diving-dcasn-uw-report";
import { generateDivingDCASNTSReport } from "@/utils/report-generators/diving-dcasn-ts-report";
import { generateDivingDCONDUWReport } from "@/utils/report-generators/diving-dcond-uw-report";
import { generateDivingDCONDTSReport } from "@/utils/report-generators/diving-dcond-ts-report";


interface WorkspaceDialogsProps {
    supabase: any;
    jobPackId: string | null | undefined;
    structureId: string | null | undefined;
    sowId: string | null | undefined;
    sowIdFull: string | null | undefined;
    headerData: any;
    inspMethod: "DIVING" | "ROV";
    currentRecords: any[];
    recordedFiles: any[];
    pendingAttachments: any[];
    setPendingAttachments: React.Dispatch<React.SetStateAction<any[]>>;
    onCompSpecSuccess?: (updatedComp: any) => void;
    setActiveDep?: (dep: any) => void;

    // States
    states: {
        isDiveSetupOpen: boolean;
        isDiveSetupForNew: boolean;
        activeDep: any;
        editingAttachment: any;
        editingEvent: any;
        lastStartEventForEdit: any;
        isMovementLogOpen: boolean;
        isEditTapeOpen: boolean;
        jobTapes?: any[];
        deployments?: any[];
        editTapeDeploymentId?: string;
        editTapeNo: string;
        editTapeChapter: string;
        editTapeStatus: string;
        editTapeRemarks: string;
        isNewTapeOpen: boolean;
        newTapeNo: string;
        newTapeChapter: string;
        newTapeRemarks: string;
        isCommitting: boolean;
        specDialogOpen: boolean;
        compSpecDialogOpen: boolean;
        selectedComp: any;
        previewOpen: boolean;
        previewRecord: any;
        mPreviewOpen: boolean;
        rmgiPreviewOpen: boolean;
        fmdPreviewOpen: boolean;
        divingFmdPreviewOpen?: boolean;
        divingScourPreviewOpen?: boolean;
        divingScourSketchPreviewOpen?: boolean;
        divingScourSketchV2PreviewOpen?: boolean;
        divingMeasuPreviewOpen?: boolean;
        divingRrisiPreviewOpen?: boolean;
        divingRrisiDetailPreviewOpen?: boolean;
        divingJtisiPreviewOpen?: boolean;
        divingJtisiDetailPreviewOpen?: boolean;
        divingItisiPreviewOpen?: boolean;
        divingItisiDetailPreviewOpen?: boolean;
        utwtPreviewOpen: boolean;
        szciPreviewOpen: boolean;
        isGalleryOpen: boolean;
        viewingRecordAttachments: any[] | null;
        isAttachmentManagerOpen: boolean;
        findingType: string;
        anomalyData: any;
        showCriteriaConfirm: boolean;
        pendingRule: any;
        rscorPreviewOpen: boolean;
        rscorV2PreviewOpen: boolean;
        rscorSurveyPreviewOpen?: boolean;
        anodePreviewOpen: boolean;
        anodeRsaniPreviewOpen: boolean;
        cpPreviewOpen: boolean;
        rswniPreviewOpen: boolean;
        rovRicmiPreviewOpen: boolean;
        divingAnmainPreviewOpen: boolean;
        rgviPreviewOpen: boolean;
        rcondSketchPreviewOpen: boolean;
        pipelineEventSketchPreviewOpen?: boolean;
        navigPreviewOpen?: boolean;
        showRemovalConfirm: boolean;
        editingRecordId: number | null;
        pendingReclass: any;
        elevationSuggestion?: any;
        showTaskSelector: boolean;
        activeSpec: string | null;
        allInspectionTypes: any[];
        addTaskSearch: string;
        showCompSelector: boolean;
        compSelectorSearch: string;
        componentsSow: any[];
        allComps: any[];
        selectorShowAll: boolean;
        isSeabedGuiOpen: boolean;
        isPipelineMapOpen?: boolean;
        inspectionDirection?: string;
        tapeId: number | null;
        vidTimer: number;
        dataAcqFields: any;
        manualOverride: boolean;
        vidState: string;
        blPreviewOpen: boolean;
        photographyPreviewOpen: boolean;
        photographyLogPreviewOpen: boolean;
        videoLogPreviewOpen?: boolean;
        seabedPreviewOpen: boolean;
        seabedDetailPreviewOpen: boolean;
        seabedGasDetailPreviewOpen: boolean;
        seabedCraterDetailPreviewOpen: boolean;
        rcondPreviewOpen: boolean;
        rcasnPreviewOpen: boolean;
        rcasnSketchPreviewOpen: boolean;
        rrisiPreviewOpen: boolean;
        rrisiDetailPreviewOpen: boolean;
        jtisiPreviewOpen: boolean;
        jtisiDetailPreviewOpen: boolean;
        itisiPreviewOpen: boolean;
        itisiDetailPreviewOpen: boolean;
        rgPreviewOpen: boolean;
        sgPreviewOpen: boolean;
        cuPreviewOpen: boolean;
        gvinsPreviewOpen: boolean;
        bsinsPreviewOpen: boolean;
        cvinsPreviewOpen: boolean;
        cleanPreviewOpen: boolean;
        mpinsPreviewOpen: boolean;
        utwtkPreviewOpen: boolean;
        szonePreviewOpen: boolean;
        cpsurvDivingPreviewOpen: boolean;
        cpclbPreviewOpen: boolean;
        utclbPreviewOpen: boolean;
        divingAnodePreviewOpen: boolean;
        divingMgiPreviewOpen: boolean;
        divingAcfmcPreviewOpen: boolean;
        divingPlcoPreviewOpen: boolean;
        divingItemReportPreviewOpen?: boolean;
        divingItmainReportPreviewOpen?: boolean;
        rovRwdiPreviewOpen: boolean;
        incompleteFlaggedPreviewOpen?: boolean;
        divingDcasnUwPreviewOpen: boolean;
        divingDcasnTsPreviewOpen: boolean;
        divingDcondUwPreviewOpen: boolean;
        divingDcondTsPreviewOpen: boolean;
        pipelineDefectSummaryPreviewOpen?: boolean;
        calibrationDialogOpen: boolean;

        rovCalibrationDialogOpen: boolean;
        isReportWizardOpen: boolean;
        reportConfig: any;
        seabedTemplateType: string;
    };



    // Setters
    setters: {
        setIsDiveSetupOpen: (open: boolean) => void;
        setEditingAttachment: (att: any) => void;
        setEditingEvent: (event: any) => void;
        setLastStartEventForEdit: (event: any) => void;
        setIsMovementLogOpen: (open: boolean) => void;
        setIsEditTapeOpen: (open: boolean) => void;
        setEditTapeDeploymentId?: (val: string) => void;
        setEditTapeNo: (val: string) => void;
        setEditTapeChapter: (val: string) => void;
        setEditTapeStatus: (val: string) => void;
        setEditTapeRemarks: (val: string) => void;
        setIsNewTapeOpen: (open: boolean) => void;
        setIsPipelineMapOpen?: (open: boolean) => void;
        setNewTapeNo: (val: string) => void;
        setNewTapeChapter: (val: string) => void;
        setNewTapeRemarks: (val: string) => void;
        setCompSpecDialogOpen: (open: boolean) => void;
        setPreviewOpen: (open: boolean) => void;
        setMPreviewOpen: (open: boolean) => void;
        setRmgiPreviewOpen: (open: boolean) => void;
        setFmdPreviewOpen: (open: boolean) => void;
        setDivingFmdPreviewOpen?: (open: boolean) => void;
        setDivingScourPreviewOpen?: (open: boolean) => void;
        setDivingScourSketchPreviewOpen?: (open: boolean) => void;
        setDivingScourSketchV2PreviewOpen?: (open: boolean) => void;
        setDivingMeasuPreviewOpen?: (open: boolean) => void;
        setDivingRrisiPreviewOpen?: (open: boolean) => void;
        setDivingRrisiDetailPreviewOpen?: (open: boolean) => void;
        setDivingJtisiPreviewOpen?: (open: boolean) => void;
        setDivingJtisiDetailPreviewOpen?: (open: boolean) => void;
        setDivingItisiPreviewOpen?: (open: boolean) => void;
        setDivingItisiDetailPreviewOpen?: (open: boolean) => void;
        setUtwtPreviewOpen: (open: boolean) => void;
        setSzciPreviewOpen: (open: boolean) => void;
        setIsGalleryOpen: (open: boolean) => void;
        setViewingRecordAttachments: React.Dispatch<React.SetStateAction<any[] | null>>;
        setIsAttachmentManagerOpen: (open: boolean) => void;
        setShowCriteriaConfirm: (open: boolean) => void;
        setRscorPreviewOpen: (open: boolean) => void;
        setRscorV2PreviewOpen: (open: boolean) => void;
        setRscorSurveyPreviewOpen?: (open: boolean) => void;
        setAnodePreviewOpen: (open: boolean) => void;
        setAnodeRsaniPreviewOpen: (open: boolean) => void;
        setCpPreviewOpen: (open: boolean) => void;
        setRswniPreviewOpen: (open: boolean) => void;
        setRovRicmiPreviewOpen: (open: boolean) => void;
        setDivingAnmainPreviewOpen: (open: boolean) => void;
        setRgviPreviewOpen: (open: boolean) => void;
        setRcondSketchPreviewOpen: (open: boolean) => void;
        setPipelineEventSketchPreviewOpen?: (open: boolean) => void;
        setNavigPreviewOpen?: (open: boolean) => void;
        setShowRemovalConfirm: (open: boolean) => void;
        setPendingReclass: (val: any) => void;
        setElevationSuggestion?: (val: any) => void;
        setShowTaskSelector: (open: boolean) => void;
        setAddTaskSearch: (val: string) => void;
        setShowCompSelector: (open: boolean) => void;
        setCompSelectorSearch: (val: string) => void;
        setSelectorShowAll: (open: boolean) => void;
        setIsSeabedGuiOpen: (open: boolean) => void;
        setBlPreviewOpen: (open: boolean) => void;
        setPhotographyPreviewOpen: (open: boolean) => void;
        setPhotographyLogPreviewOpen: (open: boolean) => void;
        setVideoLogPreviewOpen?: (open: boolean) => void;
        setSeabedPreviewOpen: (open: boolean) => void;
        setSeabedDetailPreviewOpen: (open: boolean) => void;
        setSeabedGasDetailPreviewOpen: (open: boolean) => void;
        setSeabedCraterDetailPreviewOpen: (open: boolean) => void;
        setRcondPreviewOpen: (open: boolean) => void;
        setRcasnPreviewOpen: (open: boolean) => void;
        setRcasnSketchPreviewOpen: (open: boolean) => void;
        setRrisiPreviewOpen: (open: boolean) => void;
        setRrisiDetailPreviewOpen: (open: boolean) => void;
        setJtisiPreviewOpen: (open: boolean) => void;
        setJtisiDetailPreviewOpen: (open: boolean) => void;
        setItisiPreviewOpen: (open: boolean) => void;
        setItisiDetailPreviewOpen: (open: boolean) => void;
        setRgPreviewOpen: (open: boolean) => void;
        setSgPreviewOpen: (open: boolean) => void;
        setCuPreviewOpen: (open: boolean) => void;
        setGvinsPreviewOpen: (open: boolean) => void;
        setBsinsPreviewOpen: (open: boolean) => void;
        setCvinsPreviewOpen: (open: boolean) => void;
        setCleanPreviewOpen: (open: boolean) => void;
        setMpinsPreviewOpen: (open: boolean) => void;
        setUtwtkPreviewOpen: (open: boolean) => void;
        setSzonePreviewOpen: (open: boolean) => void;
        setCpsurvDivingPreviewOpen: (open: boolean) => void;
        setCpclbPreviewOpen: (open: boolean) => void;
        setUtclbPreviewOpen: (open: boolean) => void;
        setDivingAnodePreviewOpen: (open: boolean) => void;
        setDivingMgiPreviewOpen: (open: boolean) => void;
        setDivingAcfmcPreviewOpen: (open: boolean) => void;
        setDivingPlcoPreviewOpen: (open: boolean) => void;
        setDivingItemReportPreviewOpen?: (open: boolean) => void;
        setDivingItmainReportPreviewOpen?: (open: boolean) => void;
        setRovRwdiPreviewOpen: (open: boolean) => void;
        setIncompleteFlaggedPreviewOpen?: (open: boolean) => void;
        setDivingDcasnUwPreviewOpen: (open: boolean) => void;
        setDivingDcasnTsPreviewOpen: (open: boolean) => void;
        setDivingDcondUwPreviewOpen: (open: boolean) => void;
        setDivingDcondTsPreviewOpen: (open: boolean) => void;
        setPipelineDefectSummaryPreviewOpen?: (open: boolean) => void;
        setIsReportWizardOpen: (open: boolean) => void;
        setCalibrationDialogOpen: (open: boolean) => void;
        setRovCalibrationDialogOpen: (open: boolean) => void;
        setReportConfig: (cfg: any) => void;
    };



    // Handlers
    handlers: {
        generatePipelineEventSketchReport?: () => void;
        handleEditEventSave: (time: string, action: string, eventTime: string) => void;
        handleSaveTapeEdit: () => void;
        handleRegisterAnomaly: () => void;
        handleConfirmRemoval: () => void;
        confirmReclassification: () => void;
        applyComponentChange?: (newComp: any, updateElevation: boolean, newElevValue?: number) => void;
        handleTaskChange: (code: string) => void;
        handleComponentSelection: (comp: any) => void;
        handleExternalFileUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
        handleLinkToRecord: (file: any) => void;
        syncDeploymentState: () => void;
        fetchDeployments?: () => void;
        queryClient: any;
        generateAnomalyReport?: () => void;
        generateAnomalyReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateMGIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRMGIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateFMDReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingFMDReport?: () => void;
        generateDivingFMDReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingScourReport?: () => void;
        generateDivingScourReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingScourSketchReport?: () => void;
        generateDivingScourSketchReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingScourSketchV2Report?: () => void;
        generateDivingScourSketchV2ReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingMEASUReport?: () => void;
        generateDivingMEASUReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingRRISIReport?: () => void;
        generateDivingRRISIReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingRRISIDetailReport?: () => void;
        generateDivingRRISIDetailReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateUTWTReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateSZCIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRGReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateSGReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateCUReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateBLReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRSCORReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRSCORV2ReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRSCORSurveyReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRRISIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRRISIDetailReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateJTISIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateJTISIDetailReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateITISIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateITISIDetailReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateAnodeReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateAnodeRsaniReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateCPReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRSWNIReport: () => void;
        generateRSWNIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateROVRICMIReport: () => void;
        generateROVRICMIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingANMAINReport: () => void;
        generateDivingANMAINReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRGVIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRCASNReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRCASNSketchReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRCONDReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateRCONDSketchReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generatePipelineEventSketchReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generatePipelineDefectSummaryReport?: () => void;
        generatePipelineDefectSummaryReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateROVNavigReport?: () => void;
        generateROVNavigReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateSeabedReport: (templateId?: string) => Promise<void>;
        generateSeabedReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateSeabedDetailReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateSeabedGasDetailReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateSeabedCraterDetailReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generatePhotographyReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generatePhotographyLogReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateVideoLogReport?: () => void;
        generateVideoLogReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateGVINSReport: () => void;
        generateGVINSReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateBSINSReport: () => void;
        generateBSINSReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateCVINSReport: () => void;
        generateCVINSReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateCLEANReport: () => void;
        generateCLEANReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateMPINSReport: () => void;
        generateMPINSReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateUTWTKReport: () => void;
        generateUTWTKReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateJobPackSummaryReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateInspectionSummaryReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateInspectionSummaryGraphReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateSZONEReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingCPSURVReport?: () => void;
        generateDivingCPSURVReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateCPCLBReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateUTCLBReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingAnodeReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingMGIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingACFMCReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingPLCOReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingItemReport?: () => void;
        generateDivingItemReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingITMAINReport?: () => void;
        generateDivingITMAINReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateROVRWDIReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateIncompleteFlaggedReport?: () => void;
        generateIncompleteFlaggedReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void | null>;
        generateDivingDCASNUWReport: () => void;
        generateDivingDCASNUWReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingDCASNTSReport: () => void;
        generateDivingDCASNTSReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingDCASNReport: () => void;
        generateDivingDCASNReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingDCONDUWReport: () => void;
        generateDivingDCONDUWReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingDCONDTSReport: () => void;
        generateDivingDCONDTSReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingDCONDReport: () => void;
        generateDivingDCONDReportBlob: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingJTISIReport?: () => void;
        generateDivingJTISIReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingJTISIDetailReport?: () => void;
        generateDivingJTISIDetailReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingITISIReport?: () => void;
        generateDivingITISIReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
        generateDivingITISIDetailReport?: () => void;
        generateDivingITISIDetailReportBlob?: (printFriendly?: boolean, showSignatures?: boolean) => Promise<Blob | void>;
    };


    refs: {
        fileInputRef: React.RefObject<HTMLInputElement | null>;
    };
}

export function WorkspaceDialogs({
    supabase,
    jobPackId,
    structureId,
    sowId,
    sowIdFull,
    headerData,
    inspMethod,
    currentRecords,
    recordedFiles,
    pendingAttachments,
    setPendingAttachments,
    onCompSpecSuccess,
    setActiveDep,
    states,
    setters,
    handlers,
    refs
}: WorkspaceDialogsProps) {
    const {
        isDiveSetupOpen,
        isDiveSetupForNew,
        activeDep,
        editingAttachment,
        editingEvent,
        lastStartEventForEdit,
        isMovementLogOpen,
        isEditTapeOpen,
        deployments,
        editTapeDeploymentId,
        editTapeNo,
        editTapeChapter,
        editTapeStatus,
        editTapeRemarks,
        isNewTapeOpen,
        newTapeNo,
        newTapeChapter,
        newTapeRemarks,
        isCommitting,
        compSpecDialogOpen,
        selectedComp,
        previewOpen,
        previewRecord,
        mPreviewOpen,
        fmdPreviewOpen,
        divingFmdPreviewOpen,
        divingScourPreviewOpen,
        divingScourSketchPreviewOpen,
        divingScourSketchV2PreviewOpen,
        divingMeasuPreviewOpen,
        divingRrisiPreviewOpen,
        divingRrisiDetailPreviewOpen,
        divingJtisiPreviewOpen,
        divingJtisiDetailPreviewOpen,
        divingItisiPreviewOpen,
        divingItisiDetailPreviewOpen,
        utwtPreviewOpen,
        szciPreviewOpen,
        isGalleryOpen,
        viewingRecordAttachments,
        isAttachmentManagerOpen,
        findingType,
        anomalyData,
        showCriteriaConfirm,
        pendingRule,
        rscorPreviewOpen,
        rscorV2PreviewOpen,
        rscorSurveyPreviewOpen,
        anodePreviewOpen,
        anodeRsaniPreviewOpen,
        cpPreviewOpen,
        rswniPreviewOpen,
        rovRicmiPreviewOpen,
        divingAnmainPreviewOpen,
        rgviPreviewOpen,
        rcondSketchPreviewOpen,
        pipelineDefectSummaryPreviewOpen,
        pipelineEventSketchPreviewOpen,
        navigPreviewOpen,
        showRemovalConfirm,
        editingRecordId,
        pendingReclass,
        elevationSuggestion,
        showTaskSelector,
        activeSpec,
        allInspectionTypes,
        addTaskSearch,
        showCompSelector,
        compSelectorSearch,
        componentsSow,
        allComps,
        selectorShowAll,
        isSeabedGuiOpen,
        isPipelineMapOpen,
        inspectionDirection,
        tapeId,
        jobTapes = [],
        vidTimer,
        dataAcqFields,
        manualOverride,
        vidState,
        blPreviewOpen,
        photographyPreviewOpen,
        photographyLogPreviewOpen,
        videoLogPreviewOpen,
        seabedPreviewOpen,
        seabedDetailPreviewOpen,
        seabedGasDetailPreviewOpen,
        seabedCraterDetailPreviewOpen,
        rcondPreviewOpen,
        rcasnPreviewOpen,
        rcasnSketchPreviewOpen,
        rrisiPreviewOpen,
        rrisiDetailPreviewOpen,
        jtisiPreviewOpen,
        jtisiDetailPreviewOpen,
        itisiPreviewOpen,
        itisiDetailPreviewOpen,
        rgPreviewOpen,
        sgPreviewOpen,
        cuPreviewOpen,
        gvinsPreviewOpen,
        bsinsPreviewOpen,
        cvinsPreviewOpen,
        cleanPreviewOpen,
        mpinsPreviewOpen,
        utwtkPreviewOpen,
        szonePreviewOpen,
        cpsurvDivingPreviewOpen,
        cpclbPreviewOpen,
        utclbPreviewOpen,
        divingAnodePreviewOpen,
        divingMgiPreviewOpen,
        divingAcfmcPreviewOpen,
        divingPlcoPreviewOpen,
        divingItemReportPreviewOpen,
        divingItmainReportPreviewOpen,
        rovRwdiPreviewOpen,
        incompleteFlaggedPreviewOpen,
        divingDcasnUwPreviewOpen,
        divingDcasnTsPreviewOpen,
        divingDcondUwPreviewOpen,
        divingDcondTsPreviewOpen,
        isReportWizardOpen,
        reportConfig,
        seabedTemplateType
    } = states;


    const {
        setIsDiveSetupOpen,
        setEditingAttachment,
        setEditingEvent,
        setLastStartEventForEdit,
        setIsMovementLogOpen,
        setIsEditTapeOpen,
        setEditTapeDeploymentId,
        setEditTapeNo,
        setEditTapeChapter,
        setEditTapeStatus,
        setEditTapeRemarks,
        setIsNewTapeOpen,
        setNewTapeNo,
        setNewTapeChapter,
        setNewTapeRemarks,
        setCompSpecDialogOpen,
        setPreviewOpen,
        setMPreviewOpen,
        setRmgiPreviewOpen,
        setFmdPreviewOpen,
        setDivingFmdPreviewOpen,
        setDivingScourPreviewOpen,
        setDivingScourSketchPreviewOpen,
        setDivingScourSketchV2PreviewOpen,
        setDivingMeasuPreviewOpen,
        setDivingRrisiPreviewOpen,
        setDivingRrisiDetailPreviewOpen,
        setUtwtPreviewOpen,
        setSzciPreviewOpen,
        setIsGalleryOpen,
        setViewingRecordAttachments,
        setIsAttachmentManagerOpen,
        setShowCriteriaConfirm,
        setRscorPreviewOpen,
        setRscorV2PreviewOpen,
        setRscorSurveyPreviewOpen,
        setAnodePreviewOpen,
        setAnodeRsaniPreviewOpen,
        setCpPreviewOpen,
        setRswniPreviewOpen,
        setRovRicmiPreviewOpen,
        setDivingAnmainPreviewOpen,
        setRgviPreviewOpen,
        setRcondSketchPreviewOpen,
        setPipelineEventSketchPreviewOpen,
        setNavigPreviewOpen,
        setShowRemovalConfirm,
        setPendingReclass,
        setElevationSuggestion,
        setShowTaskSelector,
        setAddTaskSearch,
        setShowCompSelector,
        setCompSelectorSearch,
        setSelectorShowAll,
        setIsSeabedGuiOpen,
        setBlPreviewOpen,
        setPhotographyPreviewOpen,
        setPhotographyLogPreviewOpen,
        setVideoLogPreviewOpen,
        setSeabedPreviewOpen,
        setSeabedDetailPreviewOpen,
        setSeabedGasDetailPreviewOpen,
        setSeabedCraterDetailPreviewOpen,
        setRcondPreviewOpen,
        setRcasnPreviewOpen,
        setRcasnSketchPreviewOpen,
        setRrisiPreviewOpen,
        setRrisiDetailPreviewOpen,
        setJtisiPreviewOpen,
        setJtisiDetailPreviewOpen,
        setItisiPreviewOpen,
        setItisiDetailPreviewOpen,
        setRgPreviewOpen,
        setSgPreviewOpen,
        setCuPreviewOpen,
        setGvinsPreviewOpen,
        setBsinsPreviewOpen,
        setCvinsPreviewOpen,
        setCleanPreviewOpen,
        setMpinsPreviewOpen,
        setUtwtkPreviewOpen,
        setSzonePreviewOpen,
        setCpsurvDivingPreviewOpen,
        setCpclbPreviewOpen,
        setUtclbPreviewOpen,
        setDivingAnodePreviewOpen,
        setDivingMgiPreviewOpen,
        setDivingAcfmcPreviewOpen,
        setDivingPlcoPreviewOpen,
        setDivingItemReportPreviewOpen,
        setDivingItmainReportPreviewOpen,
        setRovRwdiPreviewOpen,
        setIncompleteFlaggedPreviewOpen,
        setDivingDcasnUwPreviewOpen,
        setDivingDcasnTsPreviewOpen,
        setDivingDcondUwPreviewOpen,
        setDivingDcondTsPreviewOpen,
        setIsReportWizardOpen,
        setReportConfig
    } = setters;


    const {
        handleEditEventSave,
        handleSaveTapeEdit,
        handleRegisterAnomaly,
        handleConfirmRemoval,
        confirmReclassification,
        applyComponentChange,
        handleTaskChange,
        handleComponentSelection,
        handleExternalFileUpload,
        handleLinkToRecord,
        syncDeploymentState,
        fetchDeployments,
        queryClient,
        generateAnomalyReport,
        generateAnomalyReportBlob,
        generateMGIReportBlob,
        generateRMGIReportBlob,
        generateFMDReportBlob,
        generateUTWTReportBlob,
        generateSZCIReportBlob,
        generateRGReportBlob,
        generateSGReportBlob,
        generateCUReportBlob,
        generateBLReportBlob,
        generateRSCORReportBlob,
        generateRSCORV2ReportBlob,
        generateRSCORSurveyReportBlob,
        generateRRISIReportBlob,
        generateRRISIDetailReportBlob,
        generateJTISIReportBlob,
        generateJTISIDetailReportBlob,
        generateITISIReportBlob,
        generateITISIDetailReportBlob,
        generateAnodeReportBlob,
        generateAnodeRsaniReportBlob,
        generateCPReportBlob,
        generateRGVIReportBlob,
        generateRCASNReportBlob,
        generateRCASNSketchReportBlob,
        generateRCONDReportBlob,
        generateRCONDSketchReportBlob,
        generatePipelineEventSketchReportBlob,
        generateROVNavigReport,
        generateROVNavigReportBlob,
        generateSeabedReport,
        generateSeabedReportBlob,
        generateSeabedDetailReportBlob,
        generateSeabedGasDetailReportBlob,
        generateSeabedCraterDetailReportBlob,
        generatePhotographyReportBlob,
        generatePhotographyLogReportBlob,
        generateVideoLogReportBlob,
        generateGVINSReport,
        generateGVINSReportBlob,
        generateBSINSReport,
        generateBSINSReportBlob,
        generateCVINSReport,
        generateCVINSReportBlob,
        generateCLEANReport,
        generateCLEANReportBlob,
        generateMPINSReport,
        generateMPINSReportBlob,
        generateUTWTKReport,
        generateUTWTKReportBlob,
        generateJobPackSummaryReportBlob,
        generateInspectionSummaryReportBlob,
        generateInspectionSummaryGraphReportBlob,
        generateSZONEReportBlob,
        generateDivingCPSURVReport,
        generateDivingCPSURVReportBlob,
        generateCPCLBReportBlob,
        generateUTCLBReportBlob,
        generateDivingAnodeReportBlob,
        generateDivingMGIReportBlob,
        generateDivingACFMCReportBlob,
        generateDivingPLCOReportBlob,
        generateROVRWDIReportBlob,
        generateIncompleteFlaggedReport,
        generateIncompleteFlaggedReportBlob,
        generateDivingDCASNUWReport,
        generateDivingDCASNUWReportBlob,
        generateDivingDCASNTSReport,
        generateDivingDCASNTSReportBlob,
        generateDivingDCASNReport,
        generateDivingDCASNReportBlob,
        generateDivingDCONDUWReport,
        generateDivingDCONDUWReportBlob,
        generateDivingDCONDTSReport,
        generateDivingDCONDTSReportBlob,
        generateDivingDCONDReport,
        generateDivingDCONDReportBlob
    } = handlers;


    const { fileInputRef } = refs;

    const parseDbDate = (dateString?: string | null): Date => {
        return parseClientDate(dateString);
    };

    const formatTime = (secs: number) => {
        const h = Math.floor(secs / 3600);
        const m = Math.floor((secs % 3600) / 60);
        const s = secs % 60;
        return [h, m, s].map(v => v < 10 ? "0" + v : v).join(":");
    };

    // Derive initial toggle values from the Report Wizard config so that
    // every ReportPreviewDialog opens with the settings the user chose in the wizard.
    const wizardShowSignatures: boolean = reportConfig?.showSignatures !== false;
    const wizardPrintFriendly: boolean = reportConfig?.printFriendly === true;

    const [bulkTargetTapeId, setBulkTargetTapeId] = React.useState<string>("");
    const [isBulkTransferring, setIsBulkTransferring] = React.useState<boolean>(false);

    const handleTransferAllEventsFromTape = async () => {
        if (!tapeId || !bulkTargetTapeId) {
            toast.error("Please select a target tape to transfer events into.");
            return;
        }
        setIsBulkTransferring(true);
        try {
            const targetTape = (jobTapes || []).find((t: any) => String(t.tape_id) === String(bulkTargetTapeId));
            const targetTapeNo = targetTape?.tape_no || `Tape #${bulkTargetTapeId}`;

            // Fetch target tape boundaries from insp_video_logs
            const { data: logs } = await supabase
                .from("insp_video_logs")
                .select("event_type, event_time, tape_counter_start, timecode_start")
                .eq("tape_id", Number(bulkTargetTapeId))
                .order("event_time", { ascending: true });

            let tapeDate: string | null = null;
            let tapeStartTime: string | null = null;
            let tapeEndTime: string | null = null;
            let maxCounter = 7200;

            if (logs && logs.length > 0) {
                const startLog = logs.find((l: any) => l.event_type === "NEW_LOG_START" || l.event_type === "RESUME") || logs[0];
                const endLog = logs[logs.length - 1];
                if (startLog?.event_time) {
                    const [d, t] = String(startLog.event_time).split("T");
                    tapeDate = d;
                    tapeStartTime = t ? t.slice(0, 8) : null;
                }
                if (endLog?.event_time) {
                    const [, t] = String(endLog.event_time).split("T");
                    tapeEndTime = t ? t.slice(0, 8) : null;
                }
                logs.forEach((l: any) => {
                    const c = Number(l.tape_counter_start || 0);
                    if (c > maxCounter) maxCounter = c;
                });
            } else if (targetTape?.cr_date) {
                tapeDate = String(targetTape.cr_date).split("T")[0];
            }

            // Fetch all insp_records on this tape
            const { data: sourceRecords, error: fetchErr } = await supabase
                .from("insp_records")
                .select("insp_id, inspection_date, inspection_time, tape_count_no, inspection_data")
                .eq("tape_id", tapeId);

            if (fetchErr) throw fetchErr;

            if (!sourceRecords || sourceRecords.length === 0) {
                toast.info("No inspection events found on this tape to transfer.");
                setIsBulkTransferring(false);
                return;
            }

            const nowIso = new Date().toISOString();
            const updates = sourceRecords.map(async (r: any) => {
                const originalCounterSec = Number(r.tape_count_no || 0);
                const clampedCounterSec = Math.max(0, Math.min(maxCounter, originalCounterSec));
                const newDate = tapeDate || r.inspection_date || format(new Date(), "yyyy-MM-dd");
                let newTime = r.inspection_time || "10:00:00";
                if (tapeStartTime) {
                    const parts = tapeStartTime.split(":").map((p: any) => parseInt(p, 10) || 0);
                    const totalSec = (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0) + clampedCounterSec;
                    const h = Math.floor((totalSec / 3600) % 24);
                    const m = Math.floor((totalSec % 3600) / 60);
                    const s = Math.floor(totalSec % 60);
                    newTime = `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
                    if (tapeEndTime && newTime > tapeEndTime) newTime = tapeEndTime;
                }

                const hC = Math.floor(clampedCounterSec / 3600);
                const mC = Math.floor((clampedCounterSec % 3600) / 60);
                const sC = Math.floor(clampedCounterSec % 60);
                const newTc = `${hC.toString().padStart(2, "0")}:${mC.toString().padStart(2, "0")}:${sC.toString().padStart(2, "0")}`;

                return supabase
                    .from("insp_records")
                    .update({
                        tape_id: Number(bulkTargetTapeId),
                        inspection_date: newDate,
                        inspection_time: newTime,
                        tape_count_no: clampedCounterSec,
                        inspection_data: {
                            ...(r.inspection_data || {}),
                            _meta_timecode: newTc,
                            tape_count_no: newTc,
                            counter: newTc,
                            inspection_date: newDate,
                            inspection_time: newTime,
                        },
                        md_date: nowIso,
                    })
                    .eq("insp_id", r.insp_id);
            });

            await Promise.all(updates);

            toast.success(`Successfully transferred all ${sourceRecords.length} event(s) to ${targetTapeNo}`);
            if (syncDeploymentState) {
                await syncDeploymentState();
            }
            setIsEditTapeOpen(false);
        } catch (e: any) {
            console.error("Bulk transfer error:", e);
            toast.error(`Transfer failed: ${e.message || "Unknown error"}`);
        } finally {
            setIsBulkTransferring(false);
        }
    };

    // Wizard step and template state lifted up to control back-routing from preview dialogs
    const [wizardStep, setWizardStep] = React.useState(1);
    const [wizardSelectedTemplate, setWizardSelectedTemplate] = React.useState<any>(null);
    const [platformSummaryPreviewOpen, setPlatformSummaryPreviewOpen] = React.useState(false);
    const [inspectionSummaryPreviewOpen, setInspectionSummaryPreviewOpen] = React.useState(false);
    const [inspectionSummaryGraphPreviewOpen, setInspectionSummaryGraphPreviewOpen] = React.useState(false);
    const isReturningFromPreview = React.useRef(false);

    React.useEffect(() => {
        const handleOpenSummary = () => setPlatformSummaryPreviewOpen(true);
        const handleOpenInspectionSummary = () => setInspectionSummaryPreviewOpen(true);
        const handleOpenInspectionSummaryGraph = () => setInspectionSummaryGraphPreviewOpen(true);
        window.addEventListener("open-platform-summary-report", handleOpenSummary);
        window.addEventListener("open-inspection-summary-report", handleOpenInspectionSummary);
        window.addEventListener("open-inspection-summary-graph-report", handleOpenInspectionSummaryGraph);
        return () => {
            window.removeEventListener("open-platform-summary-report", handleOpenSummary);
            window.removeEventListener("open-inspection-summary-report", handleOpenInspectionSummary);
            window.removeEventListener("open-inspection-summary-graph-report", handleOpenInspectionSummaryGraph);
        };
    }, []);

    React.useEffect(() => {
        if (isReportWizardOpen) {
            if (isReturningFromPreview.current) {
                isReturningFromPreview.current = false;
            } else {
                setWizardStep(1);
                setWizardSelectedTemplate(null);
            }
        }
    }, [isReportWizardOpen]);

    const dialogSowList = React.useMemo(() => {
        return componentsSow.filter((c: any) => {
            const tasksToFilter = c.taskStatuses?.map((ts: any) => ts.code) || c.tasks || [];
            const hasValidTask = tasksToFilter.some((tCode: string) => {
                const it = (allInspectionTypes || []).find((type: any) => type.code === tCode || type.name === tCode);
                if (!it) return true;
                const isRov = it.metadata?.rov === 1 || it.metadata?.rov === "1" || it.metadata?.rov === true || (it.metadata?.job_type && it.metadata.job_type.includes("ROV"));
                const isDiving = it.metadata?.diving === 1 || it.metadata?.diving === "1" || it.metadata?.diving === true || (it.metadata?.job_type && it.metadata.job_type.includes("DIVING"));
                if (inspMethod === "DIVING" && isDiving) return true;
                if (inspMethod === "ROV" && isRov) return true;
                return false;
            });
            return hasValidTask;
        });
    }, [componentsSow, allInspectionTypes, inspMethod]);

    const dialogNonSowList = React.useMemo(() => {
        const sowCompIdsWithValidTask = new Set(dialogSowList.map(c => c.id));
        return allComps.filter((c: any) => !sowCompIdsWithValidTask.has(c.id));
    }, [allComps, dialogSowList]);

    const handleMoveRecordAttachment = async (index: number, direction: -1 | 1) => {
        if (!viewingRecordAttachments) return;
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= viewingRecordAttachments.length) return;

        const updated = [...viewingRecordAttachments];
        const [moved] = updated.splice(index, 1);
        updated.splice(targetIndex, 0, moved);

        const ordered = updated.map((item, idx) => ({
            ...item,
            sort_order: idx + 1,
            meta: { ...(item.meta || {}), sort_order: idx + 1 }
        }));

        setViewingRecordAttachments(ordered);

        // Sync pendingAttachments
        setPendingAttachments((prev: any[]) => {
            const idToOrder = new Map(ordered.map((item, idx) => [String(item.id), idx + 1]));
            const next = prev.map(a => {
                const newOrder = idToOrder.get(String(a.id));
                if (newOrder !== undefined) {
                    return { ...a, sort_order: newOrder, meta: { ...(a.meta || {}), sort_order: newOrder } };
                }
                return a;
            });
            return [...next].sort((a, b) => {
                const ordA = a.sort_order ?? a.meta?.sort_order ?? 999999;
                const ordB = b.sort_order ?? b.meta?.sort_order ?? 999999;
                return ordA - ordB;
            });
        });

        // Persist to API
        try {
            const items = ordered.map((item, idx) => ({ id: item.id, sort_order: idx + 1 }));
            await fetch('/api/attachment/reorder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items })
            });
            toast.success("Attachment order updated");
        } catch (e) {
            console.error("Failed to reorder attachments:", e);
        }
    };

    const handleResetRecordAttachmentsOrder = async () => {
        if (!viewingRecordAttachments || viewingRecordAttachments.length <= 1) return;

        const resetList = [...viewingRecordAttachments].sort((a, b) => {
            const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (timeA !== timeB) return timeA - timeB;
            return String(a.id).localeCompare(String(b.id));
        }).map((item, idx) => ({
            ...item,
            sort_order: idx + 1,
            meta: { ...(item.meta || {}), sort_order: idx + 1 }
        }));

        setViewingRecordAttachments(resetList);

        setPendingAttachments((prev: any[]) => {
            const idToOrder = new Map(resetList.map((item, idx) => [String(item.id), idx + 1]));
            const next = prev.map(a => {
                const newOrder = idToOrder.get(String(a.id));
                if (newOrder !== undefined) {
                    return { ...a, sort_order: newOrder, meta: { ...(a.meta || {}), sort_order: newOrder } };
                }
                return a;
            });
            return [...next].sort((a, b) => {
                const ordA = a.sort_order ?? a.meta?.sort_order ?? 999999;
                const ordB = b.sort_order ?? b.meta?.sort_order ?? 999999;
                return ordA - ordB;
            });
        });

        try {
            const items = resetList.map((item, idx) => ({ id: item.id, sort_order: idx + 1 }));
            await fetch('/api/attachment/reorder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items })
            });
            toast.success("Attachment order reset to default");
        } catch (e) {
            console.error("Failed to reset attachment order:", e);
        }
    };

    return (
        <>
            {isDiveSetupOpen && (
                inspMethod === "DIVING" ? (
                    <DiveJobSetupDialog
                        jobpackId={jobPackId || ""}
                        structureId={structureId || ""}
                        sowId={headerData.sowReportNo || sowIdFull || sowId || ""}
                        existingJob={isDiveSetupForNew ? null : (activeDep as any)?.raw}
                        open={isDiveSetupOpen}
                        onOpenChange={setIsDiveSetupOpen}
                        onJobCreated={(job: any) => {
                            setIsDiveSetupOpen(false);
                            if (job) {
                                const rawId = job.dive_job_id || job.id;
                                const newDep = {
                                    id: String(rawId),
                                    jobNo: job.dive_no || `JOB-${rawId}`,
                                    name: job.diver_name || "Unnamed",
                                    created_at: job.dive_date || new Date().toISOString(),
                                    raw: job,
                                };
                                if (typeof window !== "undefined") {
                                    try {
                                        const raw = sessionStorage.getItem("agy_inspection_workspace_v10");
                                        const parsed = raw ? JSON.parse(raw) : {};
                                        parsed.lastActiveDepId = String(rawId);
                                        sessionStorage.setItem("agy_inspection_workspace_v10", JSON.stringify(parsed));
                                    } catch (_) { }
                                }
                                setActiveDep?.(newDep);
                            }
                            if (fetchDeployments) {
                                fetchDeployments();
                            } else {
                                syncDeploymentState();
                            }
                        }}
                    />
                ) : (
                    <ROVJobSetupDialog
                        jobpackId={jobPackId || ""}
                        structureId={structureId || ""}
                        sowId={headerData.sowReportNo || sowIdFull || sowId || ""}
                        existingJob={isDiveSetupForNew ? null : (activeDep as any)?.raw}
                        open={isDiveSetupOpen}
                        onOpenChange={setIsDiveSetupOpen}
                        onJobCreated={(job: any) => {
                            setIsDiveSetupOpen(false);
                            if (job) {
                                const rawId = job.rov_job_id || job.id;
                                const newDep = {
                                    id: String(rawId),
                                    jobNo: job.deployment_no || `JOB-${rawId}`,
                                    name: job.rov_operator || job.rov_system || "Unnamed",
                                    created_at: job.deployment_date || new Date().toISOString(),
                                    raw: job,
                                };
                                if (typeof window !== "undefined") {
                                    try {
                                        const raw = sessionStorage.getItem("agy_inspection_workspace_v10");
                                        const parsed = raw ? JSON.parse(raw) : {};
                                        parsed.lastActiveDepId = String(rawId);
                                        sessionStorage.setItem("agy_inspection_workspace_v10", JSON.stringify(parsed));
                                    } catch (_) { }
                                }
                                setActiveDep?.(newDep);
                            }
                            if (fetchDeployments) {
                                fetchDeployments();
                            } else {
                                syncDeploymentState();
                            }
                        }}
                    />
                )
            )}

            {editingEvent && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm">
                    <div className="bg-white dark:bg-slate-950 rounded-xl shadow-2xl p-6 w-[400px] border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200">
                        <h3 className="font-bold text-lg mb-4 text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-2">
                            <Clock className="w-5 h-5 text-blue-600 dark:text-blue-400" /> Edit Video Log
                        </h3>
                        <div className="space-y-4">
                            <div>
                                <span className="block text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black mb-1.5 tracking-widest">1. Wall Clock (Local Date & Time)</span>
                                <Input
                                    type="datetime-local"
                                    value={editingEvent.eventTime ? toDatetimeLocalString(editingEvent.eventTime) : ""}
                                    onChange={e => {
                                        const localVal = e.target.value;
                                        if (!localVal) return;

                                        const d = parseClientDate(localVal);
                                        const newTime = toUtcIsoTimestamp(localVal);

                                        let updatedTime = editingEvent.time;

                                        if (lastStartEventForEdit) {
                                            const startAt = parseDbDate(lastStartEventForEdit.event_time).getTime();
                                            const nowAt = d.getTime();
                                            const diffSecs = Math.max(0, Math.floor((nowAt - startAt) / 1000));
                                            updatedTime = formatTime((lastStartEventForEdit.tape_counter_start || 0) + diffSecs);
                                        }

                                        setEditingEvent({ ...editingEvent, eventTime: newTime, time: updatedTime, referenceNo: '' });
                                    }}
                                    className="font-mono font-bold bg-blue-50/30 dark:bg-blue-900/10 border-blue-100 dark:border-blue-900/30 focus:ring-blue-500 dark:text-slate-200"
                                />
                                <p className="text-[10px] text-blue-500 dark:text-blue-400 mt-1.5 italic font-medium">Counter auto-calculates as you change the time.</p>
                            </div>
                            <div>
                                <span className="block text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black mb-1.5 tracking-widest">2. Video Counter (Timecode)</span>
                                <Input
                                    value={editingEvent.time}
                                    onChange={e => setEditingEvent({ ...editingEvent, time: e.target.value })}
                                    className="font-mono font-black text-blue-700 dark:text-blue-400 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                                />
                            </div>
                            <div>
                                <span className="block text-[10px] text-slate-500 dark:text-slate-400 uppercase font-black mb-1.5 tracking-widest">3. Action / Status Event</span>
                                <Input
                                    value={editingEvent.action}
                                    onChange={e => setEditingEvent({ ...editingEvent, action: e.target.value })}
                                    className="font-bold uppercase bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-slate-200"
                                />
                            </div>
                        </div>
                        <div className="flex gap-2 mt-8 justify-end">
                            <Button variant="outline" onClick={() => { setEditingEvent(null); setLastStartEventForEdit(null); }} className="font-bold h-11 px-6 dark:border-slate-800 dark:hover:bg-slate-800 dark:text-slate-300">Cancel</Button>
                            <Button className="bg-blue-600 text-white hover:bg-blue-700 font-bold h-11 px-6 shadow-lg shadow-blue-500/20" onClick={() => {
                                handleEditEventSave(editingEvent.time, editingEvent.action, editingEvent.eventTime);
                                setEditingEvent(null);
                                setLastStartEventForEdit(null);
                            }}>Update Event</Button>
                        </div>
                    </div>
                </div>
            )}

            {isMovementLogOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm overflow-auto py-10">
                    <div className="bg-white dark:bg-slate-950 rounded-xl w-[920px] max-w-[96vw] shadow-2xl animate-in zoom-in-95 my-auto shrink-0 relative border border-slate-200 dark:border-slate-800">
                        <div className="flex justify-between items-center px-6 py-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                            <h2 className="font-bold text-lg text-slate-800 dark:text-white flex items-center gap-2">
                                <Activity className="w-5 h-5 text-blue-600 dark:text-blue-400" /> {inspMethod === "DIVING" ? "Dive Movements & Checklists" : "ROV Movements & Log"}
                            </h2>
                            <button onClick={() => {
                                setIsMovementLogOpen(false);
                                if (activeDep) {
                                    setEditingEvent(null);
                                }
                                syncDeploymentState?.();
                            }} className="rounded-full p-1.5 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"><X className="w-5 h-5 text-slate-500 dark:text-slate-400" /></button>
                        </div>
                        <div className="p-6">
                            {inspMethod === "DIVING" ? (
                                <DiveMovementLog diveJob={(activeDep as any)?.raw} onRefresh={syncDeploymentState} />
                            ) : (
                                <ROVMovementLog diveJob={(activeDep as any)?.raw} onRefresh={syncDeploymentState} />
                            )}
                        </div>
                    </div>
                </div>
            )}

            <Dialog open={isEditTapeOpen} onOpenChange={setIsEditTapeOpen}>
                <DialogContent className="max-w-md bg-white dark:bg-slate-950 border-2 border-blue-100 dark:border-blue-900/30 shadow-2xl p-0 overflow-hidden">
                    <DialogHeader className="p-4 bg-slate-900 dark:bg-slate-950 text-white space-y-1">
                        <DialogTitle className="text-xs font-bold uppercase tracking-widest opacity-80 mb-0">Tape Management</DialogTitle>
                        <DialogDescription className="text-sm font-black text-white/90">Edit Tape Details</DialogDescription>
                    </DialogHeader>
                    <div className="p-5 space-y-5 bg-white dark:bg-slate-950">
                        <div className="space-y-4">
                            <div className="space-y-1.5">
                                <Label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest ml-1">Video Tape Number / Name</Label>
                                <Input
                                    value={editTapeNo}
                                    onChange={(e) => setEditTapeNo(e.target.value.replace(/\s+/g, "").toUpperCase())}
                                    placeholder="Enter tape reference (no spaces)..."
                                    className="h-11 text-sm font-bold bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-800 focus:ring-4 focus:ring-blue-500/5 transition-all"
                                />
                            </div>

                            {/* Linked Dive / ROV Deployment Reassignment */}
                            <div className="space-y-1.5 p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-800/40">
                                <div className="flex items-center justify-between">
                                    <Label className="text-[10px] font-black uppercase text-blue-700 dark:text-blue-300 tracking-wider flex items-center gap-1.5">
                                        <Anchor className="w-3.5 h-3.5 text-blue-500" />
                                        Linked {inspMethod === "DIVING" ? "Dive Log" : "ROV Log"}
                                    </Label>
                                    <Badge variant="outline" className="text-[9px] font-bold border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-400">
                                        Reassign Deployment
                                    </Badge>
                                </div>
                                <Select
                                    value={String(editTapeDeploymentId || activeDep?.id || "")}
                                    onValueChange={(val) => setEditTapeDeploymentId && setEditTapeDeploymentId(val)}
                                >
                                    <SelectTrigger className="h-10 text-xs font-bold bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100">
                                        <SelectValue placeholder={`Select ${inspMethod === "DIVING" ? "Dive" : "ROV Job"}...`} />
                                    </SelectTrigger>
                                    <SelectContent className="dark:bg-slate-950 dark:border-slate-800">
                                        {(deployments || []).map((dep: any) => {
                                            const depId = String(dep.id || dep.dive_job_id || dep.rov_job_id);
                                            const depNo = dep.jobNo || dep.name || `Job #${depId}`;
                                            const depDate = dep.date || dep.dive_date || dep.rov_date || "";
                                            return (
                                                <SelectItem key={depId} value={depId} className="text-xs font-bold py-1.5">
                                                    {depNo} {depDate ? `(${depDate})` : ""}
                                                </SelectItem>
                                            );
                                        })}
                                    </SelectContent>
                                </Select>
                                <p className="text-[9px] text-slate-500 dark:text-slate-400 leading-tight">
                                    Reassigning this tape to another {inspMethod === "DIVING" ? "Dive" : "ROV"} will automatically transfer this tape, its video timeline logs, and all linked inspection records to that deployment.
                                </p>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest ml-1">Chapter No.</Label>
                                    <Input
                                        type="number"
                                        value={editTapeChapter}
                                        onChange={(e) => setEditTapeChapter(e.target.value)}
                                        className="h-11 text-sm font-bold bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-800 focus:ring-4 focus:ring-blue-500/5 transition-all"
                                    />
                                    <p className="text-[9px] text-amber-600 font-bold italic mt-1 leading-tight">
                                        Note: Adjust this if you want to maintain a previous numbering sequence.
                                    </p>
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest ml-1">Status</Label>
                                    <Select value={editTapeStatus} onValueChange={setEditTapeStatus}>
                                        <SelectTrigger className="h-11 text-sm font-bold bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-slate-200">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent className="dark:bg-slate-950 dark:border-slate-800">
                                            <SelectItem value="ACTIVE" className="font-bold text-xs dark:text-slate-300">ACTIVE</SelectItem>
                                            <SelectItem value="COMPLETED" className="font-bold text-xs dark:text-slate-300">COMPLETED</SelectItem>
                                            <SelectItem value="ARCHIVED" className="font-bold text-xs dark:text-slate-300">ARCHIVED</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-[10px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest ml-1">Tape Remarks</Label>
                                <Input
                                    value={editTapeRemarks}
                                    onChange={(e) => setEditTapeRemarks(e.target.value)}
                                    placeholder="Optional notes..."
                                    className="h-11 text-sm font-bold bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-800 focus:ring-4 focus:ring-blue-500/5 transition-all"
                                />
                            </div>

                            {/* Bulk Move Events To Another Tape */}
                            <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2.5">
                                <div className="flex items-center justify-between">
                                    <Label className="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400 tracking-wider flex items-center gap-1.5">
                                        <ArrowRightLeft className="w-3.5 h-3.5 text-blue-500" />
                                        Transfer All Events To Another Tape
                                    </Label>
                                </div>
                                <div className="flex gap-2">
                                    <Select value={bulkTargetTapeId} onValueChange={setBulkTargetTapeId}>
                                        <SelectTrigger className="h-10 text-xs font-bold bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-slate-200 flex-1">
                                            <SelectValue placeholder="Select target destination tape..." />
                                        </SelectTrigger>
                                        <SelectContent className="dark:bg-slate-950 dark:border-slate-800">
                                            {(jobTapes || [])
                                                .filter((t: any) => String(t.tape_id) !== String(tapeId))
                                                .map((t: any) => (
                                                    <SelectItem key={t.tape_id} value={String(t.tape_id)} className="text-xs font-bold py-1.5">
                                                        {t.tape_no} (Ch: {t.chapter_no || 1})
                                                    </SelectItem>
                                                ))}
                                        </SelectContent>
                                    </Select>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={!bulkTargetTapeId || isBulkTransferring}
                                        onClick={handleTransferAllEventsFromTape}
                                        className="h-10 px-3 text-[10px] font-black uppercase tracking-wider bg-blue-600 hover:bg-blue-700 text-white shrink-0"
                                    >
                                        {isBulkTransferring ? <X className="w-3.5 h-3.5 animate-spin" /> : "Move All"}
                                    </Button>
                                </div>
                                <p className="text-[9px] text-slate-400 leading-tight">
                                    Moves all recorded events on this tape into the selected target tape, aligning date/time to the target tape logs.
                                </p>
                            </div>
                        </div>

                        <div className="flex gap-3 pt-2">
                            <Button
                                variant="outline"
                                className="flex-1 h-11 text-[11px] font-black uppercase tracking-widest border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
                                onClick={() => setIsEditTapeOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                className="flex-1 h-11 text-[11px] font-black uppercase tracking-widest bg-blue-600 hover:bg-blue-700 text-white shadow-xl shadow-blue-500/20"
                                onClick={handleSaveTapeEdit}
                                disabled={isCommitting || !editTapeNo}
                            >
                                {isCommitting ? <X className="w-4 h-4 animate-spin" /> : "Save Changes"}
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isNewTapeOpen} onOpenChange={setIsNewTapeOpen}>
                <DialogContent className="sm:max-w-[425px] dark:bg-slate-950 dark:border-slate-800">
                    <DialogHeader>
                        <DialogTitle>Create New Tape</DialogTitle>
                        <DialogDescription>
                            Create a new video tape sequence for the current {inspMethod === 'DIVING' ? 'dive' : 'ROV'} deployment.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="ws_new_tape_no" className="text-right text-sm font-semibold">Tape No</Label>
                            <Input
                                id="ws_new_tape_no"
                                value={newTapeNo}
                                onChange={(e) => setNewTapeNo(e.target.value.replace(/\s+/g, "").toUpperCase())}
                                className="col-span-3 font-mono bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-slate-200"
                                placeholder="e.g. RPT-001/PLAT-C/V001D"
                            />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="ws_new_tape_chapter" className="text-right text-sm font-semibold">Chapter</Label>
                            <Input
                                id="ws_new_tape_chapter"
                                value={newTapeChapter}
                                onChange={(e) => setNewTapeChapter(e.target.value)}
                                className="col-span-3 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-slate-200"
                                placeholder="e.g. 1"
                            />
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="ws_new_tape_remarks" className="text-right text-sm font-semibold">Remarks</Label>
                            <Input
                                id="ws_new_tape_remarks"
                                value={newTapeRemarks}
                                onChange={(e) => setNewTapeRemarks(e.target.value)}
                                className="col-span-3 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 dark:text-slate-200"
                                placeholder="Optional notes"
                            />
                        </div>
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setIsNewTapeOpen(false)} className="dark:border-slate-800 dark:hover:bg-slate-800 dark:text-slate-300">Cancel</Button>
                        <Button
                            onClick={async () => {
                                const cleanTapeNo = (newTapeNo || "").replace(/\s+/g, "").toUpperCase();
                                if (!cleanTapeNo) { toast.error("Tape number is required"); return; }
                                if (!activeDep?.id) { toast.error("No active deployment selected"); return; }
                                const targetChapter = parseInt(newTapeChapter) || 1;

                                try {
                                    // Check for duplicate Tape No and Chapter No under this structure / jobpack
                                    const dupCheck = await checkTapeDuplicate(supabase, {
                                        tapeNo: cleanTapeNo,
                                        chapterNo: targetChapter,
                                        jobPackId,
                                        structureId,
                                        activeDepId: activeDep?.id,
                                        inspMethod,
                                    });

                                    if (dupCheck.isDuplicate) {
                                        toast.error(dupCheck.message || `Tape "${cleanTapeNo}" with Chapter ${targetChapter} already exists in this Structure / Job Pack.`);
                                        return;
                                    }

                                    const { data: { user } } = await supabase.auth.getUser();
                                    const depCol = inspMethod === "DIVING" ? 'dive_job_id' : 'rov_job_id';
                                    const payload: any = {
                                        tape_no: cleanTapeNo,
                                        status: 'ACTIVE',
                                        tape_type: 'DIGITAL - PRIMARY',
                                        cr_user: user?.id || 'system',
                                        chapter_no: targetChapter,
                                        remarks: newTapeRemarks || null,
                                        [depCol]: Number(activeDep.id),
                                    };
                                    const { data: createdTape, error } = await supabase
                                        .from('insp_video_tapes')
                                        .insert(payload)
                                        .select('*')
                                        .single();
                                    if (error) throw error;
                                    toast.success(`Tape "${cleanTapeNo}" created successfully`);
                                    setIsNewTapeOpen(false);
                                    window.location.reload(); // Hard refresh to update parent state safely
                                } catch (err: any) {
                                    console.error("Failed to create tape:", err);
                                    toast.error("Failed to create tape: " + (err.message || "Unknown error"));
                                }
                            }}
                            className="bg-blue-600 hover:bg-blue-700"
                        >
                            Create Tape
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={!!viewingRecordAttachments} onOpenChange={(open) => !open && setViewingRecordAttachments(null)}>
                <DialogContent className="max-w-5xl max-h-[88vh] flex flex-col p-6 overflow-hidden dark:bg-slate-950 dark:border-slate-800 bg-white">
                    <DialogHeader className="flex flex-row items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 space-y-0">
                        <div className="flex items-center gap-2">
                            <div className="p-2 bg-blue-100 dark:bg-blue-900/40 rounded-lg text-blue-600 dark:text-blue-400">
                                <Paperclip className="w-5 h-5" />
                            </div>
                            <div>
                                <DialogTitle className="text-base font-bold flex items-center gap-2">
                                    Record Attachments
                                    <Badge variant="secondary" className="text-xs px-2 py-0.5 font-bold">
                                        {viewingRecordAttachments?.length || 0}
                                    </Badge>
                                </DialogTitle>
                                <DialogDescription className="text-xs text-slate-500">
                                    View all record attachments in one place, adjust sequence, or reset order for report printing.
                                </DialogDescription>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 pr-6">
                            {viewingRecordAttachments && viewingRecordAttachments.length > 1 && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={handleResetRecordAttachmentsOrder}
                                    className="h-8 text-xs font-semibold gap-1.5 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 shadow-sm"
                                    title="Reset attachments to default chronological order"
                                >
                                    <RotateCcw className="w-3.5 h-3.5 text-blue-500" />
                                    Reset Order
                                </Button>
                            )}
                            {viewingRecordAttachments && viewingRecordAttachments.length > 0 && (
                                <Button
                                    size="sm"
                                    onClick={() => {
                                        const firstAtt = viewingRecordAttachments[0];
                                        const publicUrl = getAttachmentUrl(firstAtt, supabase);
                                        setEditingAttachment({ ...firstAtt, publicUrl, recordAttachments: viewingRecordAttachments });
                                    }}
                                    className="h-8 text-xs font-bold gap-1.5 bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                                >
                                    <Eye className="w-3.5 h-3.5" />
                                    Open Preview & Gallery
                                </Button>
                            )}
                        </div>
                    </DialogHeader>
                    <div className="flex-1 overflow-y-auto mt-4 pr-2">
                        {viewingRecordAttachments && viewingRecordAttachments.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {viewingRecordAttachments.map((att: any, attIdx: number) => {
                                    const publicUrl = getAttachmentUrl(att, supabase);
                                    return (
                                        <Card key={att.id || attIdx} className="overflow-hidden border-slate-200 dark:border-slate-800 group flex flex-col bg-slate-50 dark:bg-slate-900 shadow-sm hover:shadow-md transition-shadow relative">
                                            {/* Order badge & reorder controls overlay */}
                                            <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5">
                                                <Badge className="bg-slate-900/80 hover:bg-slate-900 text-white text-[10px] font-black backdrop-blur-sm shadow border border-white/10 px-2 py-0.5">
                                                    #{attIdx + 1}
                                                </Badge>
                                                {viewingRecordAttachments.length > 1 && (
                                                    <div className="flex items-center bg-slate-900/80 rounded-md backdrop-blur-sm border border-white/10 p-0.5 shadow">
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            disabled={attIdx === 0}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleMoveRecordAttachment(attIdx, -1);
                                                            }}
                                                            title="Move earlier"
                                                            className="w-5 h-5 text-white/90 hover:text-white hover:bg-white/20 disabled:opacity-30 disabled:pointer-events-none p-0"
                                                        >
                                                            <ChevronLeft className="w-3 h-3" />
                                                        </Button>
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            disabled={attIdx === viewingRecordAttachments.length - 1}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleMoveRecordAttachment(attIdx, 1);
                                                            }}
                                                            title="Move later"
                                                            className="w-5 h-5 text-white/90 hover:text-white hover:bg-white/20 disabled:opacity-30 disabled:pointer-events-none p-0"
                                                        >
                                                            <ChevronRight className="w-3 h-3" />
                                                        </Button>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="aspect-video bg-slate-950 flex items-center justify-center text-white relative">
                                                {(!att.meta?.type || att.meta.type === 'PHOTO') ? (
                                                    <img
                                                        src={publicUrl}
                                                        className="w-full h-full object-contain cursor-pointer"
                                                        onClick={() => setEditingAttachment({ ...att, publicUrl, recordAttachments: viewingRecordAttachments })}
                                                        title={att.name}
                                                    />
                                                ) : (
                                                    <div className="flex flex-col items-center gap-2 opacity-60">
                                                        {att.meta.type === 'VIDEO' ? <Video className="w-10 h-10" /> : <FileText className="w-10 h-10" />}
                                                        <span className="text-[10px] uppercase font-bold tracking-widest">{att.meta.type}</span>
                                                    </div>
                                                )}
                                                <div className="absolute inset-x-0 bottom-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center p-2">
                                                    <Button
                                                        size="sm"
                                                        variant="secondary"
                                                        className="w-full text-[10px] h-7 font-black uppercase tracking-wider"
                                                        onClick={() => setEditingAttachment({ ...att, publicUrl, recordAttachments: viewingRecordAttachments })}
                                                    >
                                                        Open Preview & Edit
                                                    </Button>
                                                </div>
                                            </div>
                                            <div className="p-3 flex-1 flex flex-col gap-1 bg-white dark:bg-slate-950">
                                                <div className="text-[10px] font-black text-slate-800 dark:text-slate-200 uppercase tracking-tight line-clamp-2 leading-[1.3]">{att.name}</div>
                                                {att.meta?.description && <div className="text-[9px] text-slate-500 dark:text-slate-400 font-medium italic border-l-2 border-slate-200 dark:border-slate-700 pl-2 mt-0.5">{att.meta.description}</div>}
                                                <div className="mt-auto pt-2 text-[8px] text-slate-400 dark:text-slate-500 font-black uppercase tracking-widest flex items-center justify-between border-t border-slate-100 dark:border-slate-800">
                                                    <span className="bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-100 dark:border-slate-800">SOURCE: {att.source_type}</span>
                                                    {att.created_at && <span>{new Date(att.created_at).toLocaleDateString()}</span>}
                                                </div>
                                            </div>
                                        </Card>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="h-40 flex flex-col items-center justify-center text-slate-400 dark:text-slate-600 border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-xl">
                                <Paperclip className="w-8 h-8 mb-2 opacity-20" />
                                <span className="text-[10px] font-black uppercase tracking-widest">No attachments found</span>
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isAttachmentManagerOpen} onOpenChange={setIsAttachmentManagerOpen}>
                <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col p-6 bg-white dark:bg-slate-950 border-none shadow-2xl overflow-hidden">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <div className="bg-blue-600 p-1.5 rounded-lg shadow-lg shadow-blue-500/20 dark:shadow-blue-500/10">
                                <Camera className="w-4 h-4 text-white" />
                            </div>
                            <span className="font-black uppercase tracking-widest text-slate-800 dark:text-slate-200">Media Management</span>
                        </DialogTitle>
                        <DialogDescription className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 tracking-wider">Session Attachments & External Uploads</DialogDescription>
                    </DialogHeader>

                    <div className="flex-1 min-h-0 mt-6 flex flex-col gap-5 overflow-hidden">
                        {pendingAttachments.length > 0 && (
                            <div className="flex-shrink-0 bg-blue-50/30 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 rounded-xl p-3">
                                <h4 className="text-[10px] font-black uppercase text-blue-700 dark:text-blue-400 tracking-widest mb-3 flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <Paperclip className="w-3 h-3" /> {pendingAttachments.length} Pending Attachments
                                    </div>
                                    <span className="text-[8px] bg-blue-100 dark:bg-blue-900/50 px-2 py-0.5 rounded-full">Final Review</span>
                                </h4>
                                <ScrollArea className="h-40">
                                    <div className="flex gap-4 pb-4 px-1">
                                        {pendingAttachments.map((att) => (
                                            <div key={att.id} className="w-56 flex-shrink-0 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-2 relative group shadow-sm hover:shadow-md transition-all">
                                                <div className="aspect-video bg-slate-100 dark:bg-slate-900 rounded-lg overflow-hidden mb-3 border border-slate-50 dark:border-slate-800">
                                                    {att.previewUrl ? (
                                                        <img
                                                            src={att.previewUrl}
                                                            className="w-full h-full object-cover cursor-pointer"
                                                            onClick={() => setEditingAttachment(att)}
                                                        />
                                                    ) : (
                                                        <div className="h-full flex items-center justify-center bg-slate-50 dark:bg-slate-900">
                                                            <FileText className="w-6 h-6 text-slate-300 dark:text-slate-700" />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="space-y-2.5">
                                                    <div>
                                                        <Label className="text-[8px] font-black uppercase text-blue-600 dark:text-blue-400 tracking-widest ml-1 mb-1 block">Attachment Title</Label>
                                                        <Input
                                                            value={att.title}
                                                            onChange={(e) => setPendingAttachments(prev => prev.map(a => a.id === att.id ? { ...a, title: e.target.value } : a))}
                                                            className="h-8 text-[11px] font-black border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-400 dark:focus:border-blue-900 focus:ring-4 focus:ring-blue-500/5 transition-all shadow-none placeholder:text-slate-300 dark:text-slate-200"
                                                            placeholder="Enter Title..."
                                                        />
                                                    </div>
                                                    <div>
                                                        <Label className="text-[8px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-widest ml-1 mb-1 block">Remark / Observation</Label>
                                                        <Input
                                                            value={att.description}
                                                            onChange={(e) => setPendingAttachments(prev => prev.map(a => a.id === att.id ? { ...a, description: e.target.value } : a))}
                                                            className="h-8 text-[10px] font-medium border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 focus:bg-white dark:focus:bg-slate-800 focus:border-blue-300 dark:focus:border-blue-900 focus:ring-4 focus:ring-blue-500/5 transition-all italic shadow-none placeholder:text-slate-300 dark:text-slate-300"
                                                            placeholder="Add detail..."
                                                        />
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => setPendingAttachments(prev => prev.filter(a => a.id !== att.id))}
                                                    className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow-xl hover:bg-black transition-all hover:scale-110 active:scale-90 border-2 border-white dark:border-slate-950"
                                                    title="Remove Attachment"
                                                >
                                                    <Trash2 className="w-3 h-3" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </ScrollArea>
                            </div>
                        )}

                        <div className="flex-1 grid grid-cols-4 gap-6 overflow-hidden min-h-0">
                            <div className="col-span-1 flex flex-col gap-3">
                                <Label className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 tracking-widest pl-1">External Media</Label>
                                <Button
                                    variant="outline"
                                    className="flex-1 border-dashed border-2 flex flex-col items-center justify-center gap-3 hover:bg-blue-50/50 dark:hover:bg-blue-900/10 hover:border-blue-300 dark:hover:border-blue-800 transition-all border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 rounded-2xl group"
                                    onClick={() => fileInputRef.current?.click()}
                                >
                                    <div className="p-3 bg-white dark:bg-slate-900 rounded-full shadow-sm group-hover:scale-110 transition-transform">
                                        <CloudUpload className="w-6 h-6 text-blue-500 dark:text-blue-400" />
                                    </div>
                                    <div className="text-center">
                                        <div className="text-[10px] font-black uppercase text-slate-700 dark:text-slate-300">Upload Files</div>
                                        <div className="text-[8px] font-bold text-slate-400 dark:text-slate-500 mt-1 uppercase">Images or Videos</div>
                                    </div>
                                    <input type="file" ref={fileInputRef} className="hidden" multiple onChange={handleExternalFileUpload} accept="image/*,video/*" />
                                </Button>
                            </div>

                            <div className="col-span-3 flex flex-col gap-3 overflow-hidden min-h-0">
                                <Label className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 tracking-widest flex items-center justify-between pl-1">
                                    <span>Stream Session Grabs</span>
                                    <span className="bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full text-[9px] text-slate-400 dark:text-slate-500 font-bold">{recordedFiles.filter(f => f.type === 'photo').length} Found</span>
                                </Label>
                                <ScrollArea className="flex-1 border border-slate-100 dark:border-slate-800 rounded-2xl bg-slate-50/20 dark:bg-slate-950/20 p-4">
                                    <div className="grid grid-cols-3 gap-4 pb-4">
                                        {recordedFiles.filter(f => f.type === 'photo').length === 0 ? (
                                            <div className="col-span-3 h-48 flex flex-col items-center justify-center text-slate-300 dark:text-slate-700 border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-xl space-y-2">
                                                <Camera className="w-8 h-8 opacity-20" />
                                                <span className="text-[10px] font-black uppercase tracking-widest italic opacity-50">No stream snapshots captured yet</span>
                                            </div>
                                        ) : recordedFiles.filter(f => f.type === 'photo').map((file) => {
                                            const isSelected = pendingAttachments.some(a => a.previewUrl === file.url);
                                            return (
                                                <div
                                                    key={file.id}
                                                    onClick={() => {
                                                        if (isSelected) setPendingAttachments(prev => prev.filter(a => a.previewUrl !== file.url));
                                                        else {
                                                            const isAnomaly = findingType === 'Anomaly';
                                                            const isFinding = findingType === 'Finding';
                                                            const prefix = isAnomaly ? 'Anomaly - ' : (isFinding ? 'Findings - ' : '');
                                                            const refNo = anomalyData.referenceNo || 'Draft';
                                                            setPendingAttachments(prev => [...prev, {
                                                                id: Math.random().toString(36).substr(2, 9),
                                                                file: file.blob,
                                                                name: file.name,
                                                                type: 'PHOTO',
                                                                title: prefix ? `${prefix}${refNo}` : file.name,
                                                                description: '',
                                                                source: 'LIVE_SNAPSHOT',
                                                                previewUrl: file.url,
                                                                isFromRecording: true
                                                            }]);
                                                        }
                                                    }}
                                                    className={`relative aspect-video rounded-xl overflow-hidden border-2 cursor-pointer transition-all ${isSelected ? 'border-blue-600 ring-4 ring-blue-500/10 shadow-xl shadow-blue-500/10 scale-[0.98]' : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-900'}`}
                                                >
                                                    <img src={file.url} className="w-full h-full object-cover" />
                                                    {isSelected && (
                                                        <div className="absolute inset-0 bg-blue-600/10 flex items-center justify-center">
                                                            <div className="bg-blue-600 text-white rounded-full p-1 shadow-lg border-2 border-white scale-125">
                                                                <Check className="w-3.5 h-3.5" />
                                                            </div>
                                                        </div>
                                                    )}
                                                    {!isSelected && (
                                                        <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-black/40 text-white flex items-center justify-center backdrop-blur-sm border border-white/20">
                                                            <div className="w-1.5 h-1.5 rounded-full bg-white/40" />
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </ScrollArea>
                            </div>
                        </div>
                    </div>

                    <div className="pt-6 mt-6 flex justify-between items-center border-t border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-3">
                            <div className="bg-slate-100 dark:bg-slate-950 rounded-full px-4 py-2 border border-slate-200 dark:border-slate-800">
                                <span className="text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 tracking-widest">{pendingAttachments.length} Selected</span>
                            </div>
                            {pendingAttachments.length > 0 && <span className="text-[10px] font-bold text-amber-500 dark:text-amber-400 animate-pulse">Set titles & descriptions above ↑</span>}
                        </div>
                        <Button
                            className="bg-blue-600 hover:bg-blue-700 text-white font-black uppercase tracking-[0.15em] px-12 h-12 rounded-full shadow-2xl shadow-blue-500/30 transition-all hover:scale-[1.02] active:scale-[0.98] text-[11px]"
                            onClick={() => setIsAttachmentManagerOpen(false)}
                        >
                            Sync with Record
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <ComponentSpecDialog
                open={compSpecDialogOpen}
                onOpenChange={setCompSpecDialogOpen}
                onSuccess={onCompSpecSuccess}
                component={selectedComp?.raw}
                mode="view"
            />

            <AttachmentEditorDialog
                open={!!editingAttachment}
                onOpenChange={(open) => !open && setEditingAttachment(null)}
                attachment={editingAttachment}
                attachments={editingAttachment?.recordAttachments || viewingRecordAttachments || pendingAttachments}
                onReorder={async (newOrder) => {
                    const idToOrder = new Map(newOrder.map((item, idx) => [String(item.id), idx + 1]));

                    // 1. Update pendingAttachments
                    setPendingAttachments((prev: any[]) => {
                        const updated = prev.map(a => {
                            const newOrderNum = idToOrder.get(String(a.id));
                            if (newOrderNum !== undefined) {
                                return {
                                    ...a,
                                    sort_order: newOrderNum,
                                    meta: { ...(a.meta || {}), sort_order: newOrderNum }
                                };
                            }
                            return a;
                        });
                        return [...updated].sort((a, b) => {
                            const ordA = a.sort_order ?? a.meta?.sort_order ?? 999999;
                            const ordB = b.sort_order ?? b.meta?.sort_order ?? 999999;
                            return ordA - ordB;
                        });
                    });

                    // 2. Update viewingRecordAttachments
                    const updateViewing = (prev: any[] | null) => {
                        if (!prev) return prev;
                        const updated = prev.map(a => {
                            const newOrderNum = idToOrder.get(String(a.id));
                            if (newOrderNum !== undefined) {
                                return {
                                    ...a,
                                    sort_order: newOrderNum,
                                    meta: { ...(a.meta || {}), sort_order: newOrderNum }
                                };
                            }
                            return a;
                        });
                        return [...updated].sort((a, b) => {
                            const ordA = a.sort_order ?? a.meta?.sort_order ?? 999999;
                            const ordB = b.sort_order ?? b.meta?.sort_order ?? 999999;
                            return ordA - ordB;
                        });
                    };

                    if (typeof setViewingRecordAttachments === 'function') {
                        setViewingRecordAttachments(updateViewing);
                    } else if (setters && typeof setters.setViewingRecordAttachments === 'function') {
                        setters.setViewingRecordAttachments(updateViewing);
                    }

                    // 3. Persist to API
                    try {
                        const items = newOrder.map((item, idx) => ({ id: item.id, sort_order: idx + 1 }));
                        await fetch('/api/attachment/reorder', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ items })
                        });
                        toast.success("Attachment order updated");
                    } catch (e) {
                        console.error('Failed to persist attachment reorder:', e);
                    }
                }}
                onSave={async (updated) => {
                    if (!updated) return;
                    const updatedTitle = updated.title || updated.name || '';
                    const updatedDesc = updated.description || '';
                    const updatedSortOrder = updated.sort_order ?? updated.meta?.sort_order ?? null;

                    // 1. ALWAYS update pendingAttachments immediately so the inspection screen updates instantly
                    setPendingAttachments((prev: any[]) => {
                        return prev.map(a => {
                            if (String(a.id) === String(updated.id) || (a.name && a.name === updated.name && a.created_at === updated.created_at)) {
                                return {
                                    ...a,
                                    ...updated,
                                    title: updatedTitle,
                                    name: updatedTitle || a.name,
                                    description: updatedDesc,
                                    path: updated.path || a.path,
                                    previewUrl: updated.previewUrl || a.previewUrl,
                                    sort_order: updatedSortOrder ?? a.sort_order,
                                    meta: {
                                        ...(a.meta || {}),
                                        ...(updated.meta || {}),
                                        title: updatedTitle,
                                        description: updatedDesc,
                                        sort_order: updatedSortOrder ?? a.meta?.sort_order,
                                    }
                                };
                            }
                            return a;
                        });
                    });

                    // 2. Also update viewingRecordAttachments if present
                    if (viewingRecordAttachments) {
                        const updateViewing = (prev: any[] | null) =>
                            prev ? prev.map(a => String(a.id) === String(updated.id) ? {
                                ...a,
                                ...updated,
                                title: updatedTitle,
                                name: updatedTitle || a.name,
                                description: updatedDesc,
                                path: updated.path || a.path,
                                previewUrl: updated.previewUrl || a.previewUrl,
                                sort_order: updatedSortOrder ?? a.sort_order,
                                meta: {
                                    ...(a.meta || {}),
                                    ...(updated.meta || {}),
                                    title: updatedTitle,
                                    description: updatedDesc,
                                    sort_order: updatedSortOrder ?? a.meta?.sort_order,
                                }
                            } : a) : null;
                        if (typeof setViewingRecordAttachments === 'function') {
                            setViewingRecordAttachments(updateViewing);
                        } else if (setters && typeof setters.setViewingRecordAttachments === 'function') {
                            setters.setViewingRecordAttachments(updateViewing);
                        }
                    }

                    // 3. Persist to DB if existing record
                    const isExistingRecord = updated.isExisting || (!isNaN(Number(updated.id)) && !String(updated.id).startsWith('temp-') && !String(updated.id).startsWith('rand-'));
                    if (isExistingRecord) {
                        try {
                            let finalPath = updated.path;
                            if ((updated.isEdited || updated.isReplaced) && updated.file) {
                                const formData = new FormData();
                                formData.append("id", String(updated.id));
                                formData.append("file", updated.file);
                                if (updated.path) formData.append("filePath", updated.path);
                                if (updatedTitle) formData.append("title", updatedTitle);
                                if (updatedDesc) formData.append("description", updatedDesc);
                                if (updatedSortOrder !== null && updatedSortOrder !== undefined) formData.append("sort_order", String(updatedSortOrder));

                                const response = await fetch("/api/attachment", {
                                    method: "PUT",
                                    body: formData
                                });
                                if (response.ok) {
                                    const result = await response.json();
                                    if (result.url) {
                                        finalPath = result.url;
                                        updated.path = result.url;
                                    }
                                } else {
                                    const errJson = await response.json().catch(() => ({}));
                                    console.error("PUT /api/attachment failed:", errJson);
                                }
                            }

                            const isMediaPrefix = String(updated.id).startsWith("media-") || String(updated.id).startsWith("m-");
                            if (isMediaPrefix) {
                                const cleanId = Number(String(updated.id).replace(/^(media-|m-)/, ""));
                                if (!isNaN(cleanId)) {
                                    await (supabase as any)
                                        .from('insp_media')
                                        .update({
                                            name: updatedTitle,
                                            meta: {
                                                ...(updated.meta || {}),
                                                title: updatedTitle,
                                                description: updatedDesc,
                                                sort_order: updatedSortOrder,
                                            }
                                        })
                                        .eq('media_id', cleanId);
                                }
                            } else if (!isNaN(Number(updated.id))) {
                                await (supabase as any)
                                    .from('attachment')
                                    .update({
                                        name: updatedTitle,
                                        path: finalPath,
                                        meta: {
                                            ...(updated.meta || {}),
                                            title: updatedTitle,
                                            description: updatedDesc,
                                            type: updated.type || 'PHOTO',
                                            sort_order: updatedSortOrder,
                                            ...(updated.meta?.original_file_name ? { original_file_name: updated.meta.original_file_name } : {}),
                                        }
                                    })
                                    .eq('id', Number(updated.id));
                            }
                            toast.success("Attachment updated successfully");
                        } catch (err: any) {
                            console.error("Error saving attachment to DB:", err);
                            toast.error("Failed to save attachment to server: " + (err.message || "Unknown error"));
                        }
                    } else {
                        toast.success("Attachment updated locally");
                    }
                    setEditingAttachment(null);
                }}
            />             <Dialog open={showCriteriaConfirm} onOpenChange={setShowCriteriaConfirm}>
                <DialogContent className="sm:max-w-[400px] p-0 overflow-hidden border-none shadow-2xl dark:bg-slate-950">
                    <DialogHeader className="sr-only">
                        <DialogTitle>Defect Criteria Alert</DialogTitle>
                        <DialogDescription>Confirm if the current observation matches defect criteria.</DialogDescription>
                    </DialogHeader>
                    <div className="bg-red-600 p-4 flex items-center gap-3">
                        <div className="bg-white/20 p-2 rounded-lg">
                            <AlertTriangle className="w-5 h-5 text-white" />
                        </div>
                        <div>
                            <h3 className="text-white font-bold text-sm">Automated Defect Alert</h3>
                            <p className="text-white/80 text-[10px] uppercase tracking-wider font-medium">Verification Required</p>
                        </div>
                    </div>
                    <div className="p-5 space-y-4 bg-white dark:bg-slate-950">
                        <div className="bg-red-50 dark:bg-red-900/10 p-3 rounded-md border border-red-100 dark:border-red-900/30 mb-4 space-y-2">
                            <div className="text-xs font-bold text-red-800 dark:text-red-400 uppercase tracking-widest flex items-center justify-between">
                                <span>Defect Alert</span>
                                {pendingRule?.referenceNo && <span className="bg-red-100 dark:bg-red-900/50 px-1.5 py-0.5 rounded">Ref: {pendingRule.referenceNo}</span>}
                            </div>
                            <div className="text-xs font-medium text-red-700 dark:text-red-300 leading-relaxed">
                                {pendingRule?.alertMessage || "Defect criteria exceeded."}
                            </div>
                        </div>

                        <div className="flex gap-3 pt-2">
                            <Button
                                variant="outline"
                                className="flex-1 h-10 text-xs font-bold border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all text-slate-600 dark:text-slate-400 uppercase tracking-wide"
                                onClick={() => {
                                    setShowCriteriaConfirm(false);
                                }}
                            >
                                Dismiss Alert
                            </Button>
                            <Button
                                className="flex-1 h-10 text-xs font-bold bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-100 transition-all uppercase tracking-wide"
                                onClick={handleRegisterAnomaly}
                            >
                                Register Anomaly
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
            <Dialog open={showRemovalConfirm} onOpenChange={setShowRemovalConfirm}>
                <DialogContent className="sm:max-w-[440px] p-0 overflow-hidden border-none shadow-2xl dark:bg-slate-950">
                    <DialogHeader className="bg-amber-500 p-4 flex-row items-center gap-3 space-y-0">
                        <div className="bg-white/20 p-2 rounded-lg shrink-0">
                            <AlertTriangle className="w-5 h-5 text-white" />
                        </div>
                        <div className="text-left">
                            <DialogTitle className="text-white font-bold text-sm">Value No Longer Meets Criteria</DialogTitle>
                            <DialogDescription className="text-white/80 text-[10px] uppercase tracking-wider font-medium">Anomaly / Finding Review Required</DialogDescription>
                        </div>
                    </DialogHeader>
                    <div className="p-5 space-y-4 bg-white dark:bg-slate-950">
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-medium">
                            The entered value has been corrected and no longer triggers the defect criteria. What would you like to do with the registered {findingType === 'Finding' ? 'finding' : 'anomaly'}?
                        </p>
                        {(() => {
                            const recordRow = editingRecordId ? currentRecords.find(r => r.insp_id === editingRecordId) : null;
                            const hasNewerAnomalies = recordRow ? currentRecords.some(r =>
                                r.has_anomaly &&
                                r.insp_id !== editingRecordId &&
                                (new Date(r.inspection_date) > new Date(recordRow.inspection_date) ||
                                    (r.inspection_date === recordRow.inspection_date && r.inspection_time > recordRow.inspection_time))
                            ) : false;
                            const isNewRecord = !editingRecordId;

                            return (
                                <>
                                    {!isNewRecord && hasNewerAnomalies && (
                                        <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-900/30 rounded-md p-3 text-[10px] text-amber-800 dark:text-amber-400 font-medium">
                                            <strong className="uppercase tracking-wider">⚠ Cannot Delete:</strong> Subsequent anomalies exist after this record. The anomaly will be <strong>rectified</strong> with priority set to <strong>NONE</strong> to preserve event sequence numbering.
                                        </div>
                                    )}
                                    {(isNewRecord || !hasNewerAnomalies) && (
                                        <div className="bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-900/30 rounded-md p-3 text-[10px] text-green-800 dark:text-green-400 font-medium">
                                            <strong className="uppercase tracking-wider">✓ Safe to Remove:</strong> {isNewRecord ? 'This is a new record — the anomaly data will be cleared.' : 'This is the latest anomaly — it can be safely deleted.'}
                                        </div>
                                    )}
                                </>
                            );
                        })()}
                        <div className="flex gap-3 pt-2">
                            <Button
                                variant="outline"
                                className="flex-1 h-10 text-xs font-bold border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all text-slate-600 dark:text-slate-400 uppercase tracking-wide"
                                onClick={() => {
                                    setShowRemovalConfirm(false);
                                }}
                            >
                                Keep As-Is
                            </Button>
                            <Button
                                className="flex-1 h-10 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-100 transition-all uppercase tracking-wide"
                                onClick={handleConfirmRemoval}
                            >
                                {(() => {
                                    const recordRow = editingRecordId ? currentRecords.find(r => r.insp_id === editingRecordId) : null;
                                    const hasNewerAnomalies = recordRow ? currentRecords.some(r =>
                                        r.has_anomaly &&
                                        r.insp_id !== editingRecordId &&
                                        (new Date(r.inspection_date) > new Date(recordRow.inspection_date) ||
                                            (r.inspection_date === recordRow.inspection_date && r.inspection_time > recordRow.inspection_time))
                                    ) : false;
                                    return (!editingRecordId || !hasNewerAnomalies) ? 'Remove & Reset' : 'Rectify (Priority: NONE)';
                                })()}
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Component Elevation Suggestion Dialog */}
            <Dialog
                open={!!elevationSuggestion}
                onOpenChange={(open) => {
                    if (!open && elevationSuggestion) {
                        applyComponentChange?.(elevationSuggestion.newComponent, false);
                        setElevationSuggestion?.(null);
                    }
                }}
            >
                <DialogContent className="max-w-md bg-white dark:bg-slate-950 border-2 border-blue-200 dark:border-blue-900/50 shadow-2xl">
                    <DialogHeader>
                        <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 mb-1">
                            <MapPin className="w-5 h-5" />
                            <DialogTitle className="text-base font-bold uppercase tracking-tight">Elevation Difference Detected</DialogTitle>
                        </div>
                        <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 font-medium leading-relaxed">
                            The selected component <span className="font-bold text-slate-900 dark:text-slate-100">{elevationSuggestion?.newComponent?.name || elevationSuggestion?.newComponent?.q_id}</span> has elevation <span className="font-bold text-blue-600 dark:text-blue-400">{elevationSuggestion?.elevationRangeText || `${elevationSuggestion?.suggestedElevation}m`}</span>, but the current record elevation is <span className="font-bold text-amber-600 dark:text-amber-400">{elevationSuggestion?.currentElevation}m</span>.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                        <p className="font-bold uppercase tracking-wider text-[9px] text-slate-400 dark:text-slate-500">Inspection Data Preservation:</p>
                        <p>All other inspection data and findings are strictly maintained. Would you like to update the record elevation to match the new component?</p>
                    </div>

                    <div className="mt-4 flex flex-col sm:flex-row gap-2">
                        <Button
                            variant="outline"
                            className="flex-1 font-bold text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 text-xs uppercase tracking-wider"
                            onClick={() => {
                                if (elevationSuggestion) {
                                    applyComponentChange?.(elevationSuggestion.newComponent, false);
                                    setElevationSuggestion?.(null);
                                }
                            }}
                        >
                            Keep Current ({elevationSuggestion?.currentElevation}m)
                        </Button>
                        <Button
                            className="flex-1 font-bold bg-blue-600 hover:bg-blue-700 text-white text-xs uppercase tracking-wider"
                            onClick={() => {
                                if (elevationSuggestion) {
                                    applyComponentChange?.(elevationSuggestion.newComponent, true, elevationSuggestion.suggestedElevation);
                                    setElevationSuggestion?.(null);
                                }
                            }}
                        >
                            Update to {elevationSuggestion?.suggestedElevation}m
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={!!pendingReclass} onOpenChange={() => setPendingReclass(null)}>
                <DialogContent className="max-w-md bg-white dark:bg-slate-950 border-2 border-amber-200 dark:border-amber-900/50 shadow-2xl">
                    <DialogHeader>
                        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-500 mb-2">
                            <AlertTriangle className="w-6 h-6" />
                            <DialogTitle className="text-lg font-bold uppercase tracking-tight">Warning: Data Impact</DialogTitle>
                        </div>
                        <DialogDescription className="text-slate-600 dark:text-slate-400 font-medium">
                            Changing the {pendingReclass?.type === 'COMPONENT' ? 'Component' : 'Task Type'} while editing an existing record will hide fields not present in the new specification.
                        </DialogDescription>
                    </DialogHeader>

                    {pendingReclass?.orphanedFields && pendingReclass.orphanedFields.length > 0 && (
                        <div className="mt-4 p-4 bg-amber-50 dark:bg-amber-950/30 rounded-lg border border-amber-100 dark:border-amber-900/30">
                            <p className="text-[10px] font-bold text-amber-700 dark:text-amber-500 uppercase tracking-widest mb-2">Impacted Fields (Will be archived):</p>
                            <div className="flex flex-wrap gap-2">
                                {pendingReclass.orphanedFields.map((f: string) => (
                                    <span key={f} className="px-2 py-1 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-400 text-[10px] font-bold rounded shadow-sm">
                                        {f.replace(/_/g, ' ').toUpperCase()}
                                    </span>
                                ))}
                            </div>
                            <p className="mt-3 text-[10px] text-amber-600 dark:text-amber-500 leading-relaxed italic">
                                Note: These fields are not lost. They are moved to an archive column and will be restored automatically if you switch back to the original specification.
                            </p>
                        </div>
                    )}

                    <div className="mt-6 flex gap-3">
                        <Button variant="outline" className="flex-1 font-bold text-slate-500 border-slate-200 dark:border-slate-800 dark:hover:bg-slate-800 dark:text-slate-400 uppercase tracking-widest" onClick={() => setPendingReclass(null)}>
                            CANCEL
                        </Button>
                        <Button className="flex-1 font-bold bg-amber-600 hover:bg-amber-700 text-white uppercase tracking-widest" onClick={confirmReclassification}>
                            CONFIRM CHANGE
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={showTaskSelector} onOpenChange={(open) => {
                setShowTaskSelector(open);
            }}>
                <DialogContent className="max-w-sm bg-white dark:bg-slate-950 p-0 overflow-hidden border-2 border-blue-100 dark:border-blue-900/30 shadow-2xl">
                    <DialogHeader className="p-4 bg-blue-600 text-white space-y-1">
                        <DialogTitle className="text-xs font-bold uppercase tracking-widest opacity-80 mb-0">Re-classify Task</DialogTitle>
                        <DialogDescription className="text-sm font-black text-white/90">Change Specification for {selectedComp?.name}</DialogDescription>
                    </DialogHeader>
                    <div className="p-4 space-y-4 max-h-[60vh] overflow-y-auto bg-slate-50 dark:bg-slate-900">
                        <div>
                            <h3 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-2 px-1">SOW Tasks</h3>
                            <div className="space-y-1.5">
                                {selectedComp?.taskStatuses
                                    ?.filter((ts: any) => {
                                        if (['CPCLB', 'UTCLB', 'RCPCLB', 'RUTCLB'].includes(ts.code)) return false;
                                        return doesInspectionTypeMatchMode(ts.code, inspMethod, allInspectionTypes);
                                    })
                                    .map((ts: any) => (
                                        <button
                                            key={ts.code}
                                            onClick={() => handleTaskChange(ts.code)}
                                            className={`w-full text-left p-3 rounded-lg border flex justify-between items-center transition-all ${activeSpec === ts.code
                                                    ? 'bg-blue-50 dark:bg-blue-950 border-blue-400 dark:border-blue-700 text-blue-700 dark:text-blue-300 shadow-sm'
                                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-blue-300 dark:hover:border-blue-800 hover:bg-blue-50/30 dark:hover:bg-blue-950/30'
                                                }`}
                                        >
                                            <span className="font-bold text-xs uppercase tracking-wide">{ts.code}</span>
                                            {activeSpec === ts.code && <Check className="w-4 h-4" />}
                                        </button>
                                    ))}
                            </div>
                        </div>

                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                            <h3 className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-2 px-1">Add Selection from Library</h3>
                            <div className="relative mb-2">
                                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                                <Input
                                    placeholder="Search library..."
                                    className="pl-8 h-8 text-[11px] font-bold bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 dark:text-slate-200"
                                    value={addTaskSearch}
                                    onChange={(e) => setters.setAddTaskSearch(e.target.value)}
                                />
                            </div>
                            <div className="space-y-1">
                                {allInspectionTypes
                                    .filter(it => {
                                        if (it.is_active !== true) return false;
                                        if (['CPCLB', 'UTCLB', 'RCPCLB', 'RUTCLB'].includes(it.code)) return false;
                                        const isInSow = (selectedComp?.taskStatuses || []).some((ts: any) => ts.code === it.code);
                                        if (isInSow) return false;
                                        const matchesSearch = it.name.toLowerCase().includes(addTaskSearch.toLowerCase()) ||
                                            it.code.toLowerCase().includes(addTaskSearch.toLowerCase());
                                        if (!matchesSearch) return false;
                                        return doesInspectionTypeMatchMode(it, inspMethod, allInspectionTypes);
                                    })
                                    .map((it: any) => (
                                        <button
                                            key={it.id}
                                            onClick={() => {
                                                handleTaskChange(it.code);
                                                setters.setAddTaskSearch("");
                                            }}
                                            className="w-full text-left p-2.5 rounded border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-blue-50 dark:hover:bg-blue-950/30 hover:border-blue-200 dark:hover:border-blue-800 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-all group"
                                        >
                                            <div className="flex justify-between items-center">
                                                <span className="font-bold text-[11px] uppercase tracking-wide">{it.name}</span>
                                                <Plus className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                                            </div>
                                            <p className="text-[9px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-tighter leading-none mt-0.5">{it.code}</p>
                                        </button>
                                    ))}
                            </div>
                        </div>
                    </div>
                    <div className="p-3 bg-white dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                        <Button variant="ghost" className="text-xs font-bold text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300" onClick={() => {
                            setShowTaskSelector(false);
                        }}>CLOSE</Button>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog
                open={showCompSelector}
                onOpenChange={(open) => {
                    setShowCompSelector(open);
                    if (!open) {
                        setters.setSelectorShowAll(false);
                    }
                }}
            >
                <DialogContent className="max-w-md bg-white dark:bg-slate-950 p-0 overflow-hidden border-2 border-blue-100 dark:border-blue-900/30 shadow-2xl">
                    <DialogHeader className="p-4 bg-blue-600 text-white space-y-1">
                        <DialogTitle className="text-xs font-bold uppercase tracking-widest opacity-80">Re-classify Component</DialogTitle>
                        <DialogDescription className="text-sm font-black text-white p-0 m-0">Transfer Record to Another Component</DialogDescription>
                    </DialogHeader>
                    <div className="p-3 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500" />
                            <Input
                                placeholder="Search Component Name..."
                                className="pl-9 h-10 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 dark:text-slate-200 text-sm font-bold focus-visible:ring-blue-500"
                                value={compSelectorSearch}
                                onChange={(e) => setters.setCompSelectorSearch(e.target.value)}
                            />
                        </div>
                    </div>
                    <div className="p-2 space-y-1 max-h-[50vh] overflow-y-auto bg-white dark:bg-slate-950">
                        <div className="px-2 py-1 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest bg-slate-50 dark:bg-slate-950 mb-1 rounded">SOW Items</div>
                        {dialogSowList
                            .filter(c => {
                                return JSON.stringify(c).toLowerCase().includes(compSelectorSearch.toLowerCase());
                            })
                            .map((c: any) => (
                                <button
                                    key={c.id}
                                    onClick={() => {
                                        handleComponentSelection(c);
                                        setShowCompSelector(false);
                                        setters.setCompSelectorSearch("");
                                    }}
                                    className={`w-full text-left px-4 py-3 rounded-md flex justify-between items-center transition-all ${selectedComp?.id === c.id
                                            ? 'bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                                            : 'hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-600 dark:text-slate-400'
                                        }`}
                                >
                                    <div>
                                        <p className="font-black text-xs uppercase tracking-wide">{c.name}</p>
                                        <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase leading-tight mt-0.5">{c.type || 'Structure Item'}</p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Badge variant="outline" className="text-[8px] h-3.5 px-1 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 border-blue-100 dark:border-blue-900/50 font-bold">SOW</Badge>
                                        {selectedComp?.id === c.id ? <Check className="w-4 h-4" /> : <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600" />}
                                    </div>
                                </button>
                            ))}
                        {selectorShowAll ? (
                            <>
                                <div className="mt-4 px-2 py-1 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest bg-slate-50 dark:bg-slate-950 mb-1 rounded">Platform Library (Non-SOW)</div>
                                {dialogNonSowList
                                    .filter(c => {
                                        return JSON.stringify(c).toLowerCase().includes(compSelectorSearch.toLowerCase());
                                    })
                                    .map((c: any) => (
                                        <button
                                            key={c.id}
                                            onClick={() => {
                                                handleComponentSelection(c);
                                                setShowCompSelector(false);
                                                setters.setCompSelectorSearch("");
                                            }}
                                            className="w-full text-left px-4 py-3 rounded-md flex justify-between items-center hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-600 dark:text-slate-400 transition-all"
                                        >
                                            <div>
                                                <p className="font-black text-xs uppercase tracking-wide">{c.name}</p>
                                                <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase leading-tight mt-0.5">{c.type || 'Structure Item'}</p>
                                            </div>
                                            <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600" />
                                        </button>
                                    ))}
                            </>
                        ) : (
                            <div className="mt-4 p-4 text-center">
                                <p className="text-[11px] text-slate-400 dark:text-slate-500 font-bold mb-2">Cant find the QID? Show all platform components.</p>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-[10px] font-black border-dashed border-slate-300 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-300 dark:hover:border-blue-800"
                                    onClick={() => setters.setSelectorShowAll(true)}
                                >
                                    <Layers className="w-3.5 h-3.5 mr-1.5" /> SHOW ALL COMPONENTS
                                </Button>
                            </div>
                        )}
                    </div>
                    <div className="p-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                        <div className="text-[9px] font-bold text-slate-400 dark:text-slate-500 flex items-center gap-1">
                            <Info className="w-3 h-3" />
                            {selectorShowAll ? "Showing full platform library" : "Showing SOW components only"}
                        </div>
                        <Button variant="ghost" className="text-xs font-bold text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300" onClick={() => {
                            setShowCompSelector(false);
                            setters.setCompSelectorSearch("");
                            setters.setSelectorShowAll(false);
                        }}>CANCEL</Button>
                    </div>
                </DialogContent>
            </Dialog>

            {isSeabedGuiOpen && (
                <div className="fixed inset-0 z-[100] bg-black/60 p-6 flex flex-col items-center justify-center backdrop-blur-sm animate-in fade-in duration-300">
                    <div className="w-full max-w-[1400px] h-full max-h-[92vh] flex flex-col bg-slate-50 dark:bg-slate-950 shadow-2xl rounded-xl overflow-hidden ring-1 ring-slate-900/10 dark:ring-slate-800/50 relative">
                        <SeabedSurveyGuiInline
                            open={isSeabedGuiOpen}
                            onClose={() => setIsSeabedGuiOpen(false)}
                            jobpackId={jobPackId || "0"}
                            structureId={structureId || "0"}
                            sowRecordId={sowId ? Number(sowId) : null}
                            sowIdFull={sowIdFull}
                            sowReportNo={headerData?.sowReportNo}
                            jobpackName={headerData?.jobpackName}
                            structureName={headerData?.platformName}
                            vessel={headerData?.vessel}
                            rovJob={activeDep || undefined}
                            tapeId={tapeId?.toString()}
                            tapeCounter={vidTimer?.toString()}
                            telemetryData={dataAcqFields}
                            isStreamRecording={manualOverride || vidState !== "IDLE"}
                            isStreamPaused={manualOverride ? false : (vidState === "PAUSED")}
                            manualOverride={manualOverride}
                            onRefreshInspection={() => {
                                syncDeploymentState();
                                if (queryClient) {
                                    queryClient.invalidateQueries({ queryKey: ['inspection-records'] });
                                    queryClient.invalidateQueries({ queryKey: ['sow-data'] });
                                }
                            }}
                        />
                    </div>
                </div>
            )}

            {isPipelineMapOpen && (
                <PipelineSeabedEventMap
                    isOpen={!!isPipelineMapOpen}
                    onClose={() => setters.setIsPipelineMapOpen?.(false)}
                    structureName={headerData?.structureName || "Pipeline Main Line"}
                    pipelineLengthKm={headerData?.lineLength ? parseFloat(headerData.lineLength) : (selectedComp?.length ? parseFloat(selectedComp.length) : 10.0)}
                    supabase={supabase}
                    jobpackId={jobPackId || undefined}
                    structureId={structureId || undefined}
                    sowReportNo={headerData?.sowReportNo || headerData?.sowNo || sowId}
                    inspectionDirection={inspectionDirection || headerData?.inspectionDirection || "Increase KP"}
                    liveTelemetry={dataAcqFields}
                    events={(currentRecords || []).map((r: any) => {
                        const data = r.inspection_data || {};
                        // Strictly tuned KP/FP — do NOT use raw_fp or raw_kp
                        const kpNum = parseFloat(r.fp_kp ?? r.kp ?? data.fp_kp ?? data.kp ?? "0");
                        const isAnom = r.has_anomaly || (r.insp_anomalies && r.insp_anomalies.length > 0) || r.finding_type === "Anomaly" || data.finding_type === "Anomaly";
                        const anomCode = r.insp_anomalies?.[0]?.anomaly_ref_no || r.insp_anomalies?.[0]?.defect_type_code || data.anomaly_code || r.anomaly_code || "";
                        return {
                            id: r.insp_id || r.id,
                            event_name: data.event_name || r.event_name || r.inspection_type_code || "Event",
                            event_type: data.event_type || r.event_type || "",
                            event_position: data.event_position || r.event_position || "",
                            event_description: data.event_description || r.event_description || data.remarks || "",
                            kp: isNaN(kpNum) ? 0 : kpNum,
                            end_kp: data.end_kp ? parseFloat(data.end_kp) : undefined,
                            // Strictly tuned northing & easting — do NOT use raw_northing or raw_easting
                            northing: r.northing || data.northing || data.utm_northing || "",
                            easting: r.easting || data.easting || data.utm_easting || "",
                            depth: data.depth || data.water_depth || data.verification_depth || data.water_depth_m || data.seabed_depth || r.depth || r.elevation || "",
                            cp_fg_rdg: data.cp_fg_rdg || data.cp_fg || r.cp_fg_rdg || "",
                            rov_heading: data.rov_heading || data.heading || r.rov_heading || "",
                            inspection_date: r.inspection_date || data.inspection_date || "",
                            inspection_time: r.inspection_time || data.inspection_time || "",
                            tape_count_no: r.tape_count_no || data.tape_count_no || "",
                            finding_type: isAnom ? "Anomaly" : (r.finding_type || data.finding_type || "Complete"),
                            findings: data.findings || r.findings || "",
                            anomaly_code: anomCode,
                            span_height: data.span_height ? parseFloat(data.span_height) : (data.gap_under_pipe ? parseFloat(data.gap_under_pipe) : undefined),
                            burial_depth: data.burial_depth ? parseFloat(data.burial_depth) : (data.depth_of_burial ? parseFloat(data.depth_of_burial) : undefined),
                        };
                    })}
                />
            )}

            {(() => {
                const isFinding = previewRecord?.record_category === "FINDING" ||
                    previewRecord?.insp_anomalies?.[0]?.record_category === "FINDING" ||
                    previewRecord?.findingType === "Finding" ||
                    previewRecord?.status === "Finding";
                const refNo = previewRecord?.anomaly_ref_no || previewRecord?.insp_anomalies?.[0]?.anomaly_ref_no || 'Draft';
                return (
                    <ReportPreviewDialog
                        reportConfig={reportConfig}
                        onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                        initialShowSignatures={wizardShowSignatures}
                        initialPrintFriendly={wizardPrintFriendly}
                        open={previewOpen}
                        onOpenChange={setPreviewOpen}
                        title={isFinding ? "Findings Report Preview" : "Anomaly Report Preview"}
                        fileName={`${isFinding ? 'Finding' : 'Anomaly'}_Report_${refNo}`}
                        generateReport={generateAnomalyReportBlob}
                    />
                );
            })()}
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={mPreviewOpen}
                onOpenChange={setMPreviewOpen}
                title="ROV MGI Survey Report Preview"
                fileName={`ROV_MGI_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateMGIReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={fmdPreviewOpen}
                onOpenChange={setFmdPreviewOpen}
                title="ROV FMD Survey Report Preview"
                fileName={`ROV_FMD_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateFMDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingFmdPreviewOpen}
                onOpenChange={setDivingFmdPreviewOpen || setFmdPreviewOpen}
                title="Flooded Member Inspection Report (Diving) Preview"
                fileName={`Diving_FMD_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingFMDReportBlob || handlers.generateFMDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingScourPreviewOpen}
                onOpenChange={setDivingScourPreviewOpen || (() => { })}
                title="Scour Inspection Report (Diving) Preview"
                fileName={`Diving_SCOUR_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingScourReportBlob || generateRSCORSurveyReportBlob || generateRSCORReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingScourSketchPreviewOpen}
                onOpenChange={setDivingScourSketchPreviewOpen || (() => { })}
                title="Scour Survey Sketch Report (Diving) Preview"
                fileName={`Diving_SCOUR_Sketch_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingScourSketchReportBlob || generateRSCORReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingScourSketchV2PreviewOpen}
                onOpenChange={setDivingScourSketchV2PreviewOpen || (() => { })}
                title="Scour Survey Sketch Report v2 (Diving) Preview"
                fileName={`Diving_SCOUR_Sketch_V2_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingScourSketchV2ReportBlob || generateRSCORV2ReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingMeasuPreviewOpen}
                onOpenChange={setDivingMeasuPreviewOpen || setFmdPreviewOpen}
                title="Measurement Dimensional Survey Report (Diving) Preview"
                fileName={`Diving_MEASU_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingMEASUReportBlob || handlers.generateFMDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingRrisiPreviewOpen}
                onOpenChange={setDivingRrisiPreviewOpen || setFmdPreviewOpen}
                title="Riser Inspection Report with Sketch (Diving) Preview"
                fileName={`Diving_Riser_Sketch_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingRRISIReportBlob || handlers.generateFMDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingRrisiDetailPreviewOpen}
                onOpenChange={(setters as any).setDivingRrisiDetailPreviewOpen || setFmdPreviewOpen}
                title="Riser Inspection Summary Report (Diving) Preview"
                fileName={`Diving_Riser_Summary_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingRRISIDetailReportBlob || handlers.generateFMDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingJtisiPreviewOpen}
                onOpenChange={(setters as any).setDivingJtisiPreviewOpen || setFmdPreviewOpen}
                title="J-Tube Inspection Report with Sketch (Diving) Preview"
                fileName={`Diving_JTube_Sketch_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingJTISIReportBlob || handlers.generateFMDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingJtisiDetailPreviewOpen}
                onOpenChange={(setters as any).setDivingJtisiDetailPreviewOpen || setFmdPreviewOpen}
                title="J-Tube Inspection Summary Report (Diving) Preview"
                fileName={`Diving_JTube_Summary_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingJTISIDetailReportBlob || handlers.generateFMDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingItisiPreviewOpen}
                onOpenChange={(setters as any).setDivingItisiPreviewOpen || setFmdPreviewOpen}
                title="I-Tube Inspection Report with Sketch (Diving) Preview"
                fileName={`Diving_ITube_Sketch_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingITISIReportBlob || handlers.generateFMDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={!!divingItisiDetailPreviewOpen}
                onOpenChange={(setters as any).setDivingItisiDetailPreviewOpen || setFmdPreviewOpen}
                title="I-Tube Inspection Summary Report (Diving) Preview"
                fileName={`Diving_ITube_Summary_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateDivingITISIDetailReportBlob || handlers.generateFMDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={utwtPreviewOpen}
                onOpenChange={setUtwtPreviewOpen}
                title="ROV UTWT Survey Report Preview"
                fileName={`ROV_UTWT_Report_${headerData.sowReportNo}`}
                generateReport={handlers.generateUTWTReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={szciPreviewOpen}
                onOpenChange={setSzciPreviewOpen}
                title="ROV SZCI Survey Report Preview"
                fileName={`ROV_SZCI_Report_${headerData.sowReportNo}`}
                generateReport={generateSZCIReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rgPreviewOpen}
                onOpenChange={setRgPreviewOpen}
                title="ROV Riser Guard Inspection Report Preview"
                fileName={`ROV_Riser_Guard_Report_${headerData.sowReportNo}`}
                generateReport={generateRGReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={sgPreviewOpen}
                onOpenChange={setSgPreviewOpen}
                title="ROV Caisson Guard Inspection Report Preview"
                fileName={`ROV_Caisson_Guard_Report_${headerData.sowReportNo}`}
                generateReport={generateSGReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={cuPreviewOpen}
                onOpenChange={setCuPreviewOpen}
                title="ROV Conductor Guard Inspection Report Preview"
                fileName={`ROV_Conductor_Guard_Report_${headerData.sowReportNo}`}
                generateReport={generateCUReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={blPreviewOpen}
                onOpenChange={setBlPreviewOpen}
                title="ROV Boatlanding Survey Report Preview"
                fileName={`ROV_Boatlanding_Report_${headerData.sowReportNo}`}
                generateReport={generateBLReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rscorPreviewOpen}
                onOpenChange={setRscorPreviewOpen}
                title="ROV Scour Survey Sketch Report Preview"
                fileName={`ROV_Scour_Sketch_Report_${headerData.sowReportNo}`}
                generateReport={generateRSCORReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rscorSurveyPreviewOpen || false}
                onOpenChange={setRscorSurveyPreviewOpen || (() => { })}
                title="ROV Scour Survey Report Preview"
                fileName={`ROV_Scour_Survey_Report_${headerData.sowReportNo}`}
                generateReport={generateRSCORSurveyReportBlob || generateRSCORReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rscorV2PreviewOpen}
                onOpenChange={setRscorV2PreviewOpen}
                title="ROV Scour Survey Sketch v2 Report Preview"
                fileName={`ROV_Scour_Survey_Sketch_v2_Report_${headerData.sowReportNo}`}
                generateReport={generateRSCORV2ReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rrisiPreviewOpen}
                onOpenChange={setRrisiPreviewOpen}
                title="Riser Survey Inspection Sketch Report (ROV) Preview"
                fileName={`ROV_Riser_Report_${headerData.sowReportNo}`}
                generateReport={generateRRISIReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rrisiDetailPreviewOpen}
                onOpenChange={setRrisiDetailPreviewOpen}
                title="Riser Inspection Report (ROV) Preview"
                fileName={`Riser_Inspection_Report_ROV_${headerData.sowReportNo}`}
                generateReport={generateRRISIDetailReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={jtisiPreviewOpen}
                onOpenChange={setJtisiPreviewOpen}
                title="J-Tube Survey Inspection Sketch Report (ROV) Preview"
                fileName={`ROV_JTube_Report_${headerData.sowReportNo}`}
                generateReport={generateJTISIReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={jtisiDetailPreviewOpen}
                onOpenChange={setJtisiDetailPreviewOpen}
                title="J-Tube Inspection Report (ROV) Preview"
                fileName={`JTube_Inspection_Report_ROV_${headerData.sowReportNo}`}
                generateReport={generateJTISIDetailReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={itisiPreviewOpen}
                onOpenChange={setItisiPreviewOpen}
                title="I-Tube Survey Inspection Sketch Report (ROV) Preview"
                fileName={`ROV_ITube_Report_${headerData.sowReportNo}`}
                generateReport={generateITISIReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={itisiDetailPreviewOpen}
                onOpenChange={setItisiDetailPreviewOpen}
                title="I-Tube Inspection Report (ROV) Preview"
                fileName={`ITube_Inspection_Report_ROV_${headerData.sowReportNo}`}
                generateReport={generateITISIDetailReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={anodePreviewOpen}
                onOpenChange={setAnodePreviewOpen}
                title="ROV Anode Survey Report Preview"
                fileName={`ROV_Anode_Report_${headerData.sowReportNo}`}
                generateReport={generateAnodeReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={anodeRsaniPreviewOpen}
                onOpenChange={setAnodeRsaniPreviewOpen}
                title="ROV Selected Anode Report (SANI) Preview"
                fileName={`ROV_Selected_Anode_Report_${headerData.sowReportNo}`}
                generateReport={generateAnodeRsaniReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={cpPreviewOpen}
                onOpenChange={setCpPreviewOpen}
                title="ROV Cathodic Protection Survey Report Preview"
                fileName={`ROV_CP_Report_${headerData.sowReportNo}`}
                generateReport={generateCPReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingAnodePreviewOpen}
                onOpenChange={setDivingAnodePreviewOpen}
                title="Diving Selected Anode Report Preview"
                fileName={`Diving_Anode_Report_${headerData.sowReportNo}`}
                generateReport={generateDivingAnodeReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rgviPreviewOpen}
                onOpenChange={setRgviPreviewOpen}
                title="ROV General Visual Inspection Report Preview"
                fileName={`ROV_RGVI_Report_${headerData.sowReportNo}`}
                generateReport={generateRGVIReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rcasnPreviewOpen}
                onOpenChange={setRcasnPreviewOpen}
                title="ROV Caisson Inspection Report Preview"
                fileName={`ROV_Caisson_Report_${headerData.sowReportNo}`}
                generateReport={generateRCASNReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rcasnSketchPreviewOpen}
                onOpenChange={setRcasnSketchPreviewOpen}
                title="ROV Caisson Sketch Report Preview"
                fileName={`ROV_Caisson_Sketch_Report_${headerData.sowReportNo}`}
                generateReport={generateRCASNSketchReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rcondPreviewOpen}
                onOpenChange={setRcondPreviewOpen}
                title="ROV Conductor Inspection Report Preview"
                fileName={`ROV_Conductor_Report_${headerData.sowReportNo}`}
                generateReport={generateRCONDReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rcondSketchPreviewOpen}
                onOpenChange={setRcondSketchPreviewOpen}
                title="ROV Conductor Sketch Report Preview"
                fileName={`ROV_Conductor_Sketch_Report_${headerData.sowReportNo}`}
                generateReport={generateRCONDSketchReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={pipelineEventSketchPreviewOpen || false}
                onOpenChange={setPipelineEventSketchPreviewOpen || (() => { })}
                title="Pipeline Navigation Event Sketch Report Preview"
                fileName={`Pipeline_Event_Sketch_Report_${headerData.sowReportNo}`}
                generateReport={generatePipelineEventSketchReportBlob || (async () => { })}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={navigPreviewOpen || false}
                onOpenChange={setNavigPreviewOpen || (() => { })}
                title="Pipeline Visual Inspection Report Preview"
                fileName={`Pipeline_Visual_Inspection_Report_${headerData.sowReportNo}`}
                generateReport={generateROVNavigReportBlob || (async () => { })}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={seabedPreviewOpen}
                onOpenChange={setSeabedPreviewOpen}
                title={(() => {
                    if (seabedTemplateType === 'seabed-survey-crater') return "Seabed Survey Crater Sketch Report (ROV) Preview";
                    if (seabedTemplateType === 'seabed-survey-gas') return "Seabed Survey Gas Seepage Sketch Report (ROV) Preview";
                    if (seabedTemplateType === 'seabed-survey-debris') return "Seabed Survey Debris Sketch Report (ROV) Preview";
                    return "Seabed Survey Inspection Sketch Report (ROV) Preview";
                })()}
                fileName={(() => {
                    if (seabedTemplateType === 'seabed-survey-crater') return `Seabed_Survey_Crater_Sketch_Report_${headerData.sowReportNo}`;
                    if (seabedTemplateType === 'seabed-survey-gas') return `Seabed_Survey_Gas_Seepage_Sketch_Report_${headerData.sowReportNo}`;
                    if (seabedTemplateType === 'seabed-survey-debris') return `Seabed_Survey_Debris_Sketch_Report_${headerData.sowReportNo}`;
                    return `Seabed_Survey_Inspection_Sketch_Report_${headerData.sowReportNo}`;
                })()}
                generateReport={generateSeabedReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={seabedDetailPreviewOpen}
                onOpenChange={setSeabedDetailPreviewOpen}
                title="Seabed Survey Debris Inspection Report (ROV) Preview"
                fileName={`Seabed_Survey_Debris_Inspection_Report_${headerData.sowReportNo}`}
                generateReport={generateSeabedDetailReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={seabedGasDetailPreviewOpen}
                onOpenChange={setSeabedGasDetailPreviewOpen}
                title="Seabed Survey Gas Seepage Inspection Report (ROV) Preview"
                fileName={`Seabed_Survey_Gas_Seepage_Inspection_Report_${headerData.sowReportNo}`}
                generateReport={generateSeabedGasDetailReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={seabedCraterDetailPreviewOpen}
                onOpenChange={setSeabedCraterDetailPreviewOpen}
                title="Seabed Survey Crater Inspection Report (ROV) Preview"
                fileName={`Seabed_Survey_Crater_Inspection_Report_${headerData.sowReportNo}`}
                generateReport={generateSeabedCraterDetailReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={photographyPreviewOpen}
                onOpenChange={setPhotographyPreviewOpen}
                title="ROV Photography Report Preview"
                fileName={`ROV_Photography_Report_${headerData.sowReportNo}`}
                generateReport={generatePhotographyReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={photographyLogPreviewOpen}
                onOpenChange={setPhotographyLogPreviewOpen}
                title="ROV Photography Log Report Preview"
                fileName={`ROV_Photography_Log_Report_${headerData.sowReportNo}`}
                generateReport={generatePhotographyLogReportBlob}
            />
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={videoLogPreviewOpen || false}
                onOpenChange={setVideoLogPreviewOpen || (() => { })}
                title="ROV Video Log Report Preview"
                fileName={`ROV_Video_Log_Report_${headerData.sowReportNo}`}
                generateReport={generateVideoLogReportBlob || (async () => { })}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={gvinsPreviewOpen}
                onOpenChange={setGvinsPreviewOpen}
                title="Diving General Visual Inspection Report Preview"
                fileName={`Diving_GVINS_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateGVINSReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={bsinsPreviewOpen}
                onOpenChange={setBsinsPreviewOpen}
                title="Diving Bolted Support (BSINS) Report Preview"
                fileName={`Diving_BSINS_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={handlers.generateBSINSReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={cleanPreviewOpen}
                onOpenChange={setCleanPreviewOpen}
                title="Diving Cleaning Inspection (CLEAN) Report Preview"
                fileName={`Diving_CLEAN_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateCLEANReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={cvinsPreviewOpen}
                onOpenChange={setCvinsPreviewOpen}
                title="Diving Close Visual Inspection (CVINS) Report Preview"
                fileName={`Diving_CVINS_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={handlers.generateCVINSReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={mpinsPreviewOpen}
                onOpenChange={setMpinsPreviewOpen}
                title="Diving Magnetic Particle (MPINS) Report Preview"
                fileName={`Diving_MPINS_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateMPINSReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={utwtkPreviewOpen}
                onOpenChange={setUtwtkPreviewOpen}
                title="Diving UT Wall Thickness Inspection (UTWTK) Report Preview"
                fileName={`Diving_UTWTK_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateUTWTKReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={szonePreviewOpen}
                onOpenChange={setSzonePreviewOpen}
                title="Diving Splash Zone Inspection Report Preview"
                fileName={`Diving_SZONE_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={handlers.generateSZONEReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={cpsurvDivingPreviewOpen}
                onOpenChange={setCpsurvDivingPreviewOpen}
                title="Diving Cathodic Protection Survey Report Preview"
                fileName={`Diving_CP_Survey_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateDivingCPSURVReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={cpclbPreviewOpen}
                onOpenChange={setCpclbPreviewOpen}
                title="Diving CP Calibration Report Preview"
                fileName={`Diving_CP_Calibration_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateCPCLBReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={utclbPreviewOpen}
                onOpenChange={setUtclbPreviewOpen}
                title="Diving UT Calibration Report Preview"
                fileName={`Diving_UT_Calibration_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateUTCLBReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingMgiPreviewOpen}
                onOpenChange={setDivingMgiPreviewOpen}
                title="Diving Marine Growth Inspection Report Preview"
                fileName={`Diving_MGI_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateDivingMGIReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingAcfmcPreviewOpen}
                onOpenChange={setDivingAcfmcPreviewOpen}
                title="ACFM Inspection Report (Diving) Preview"
                fileName={`ACFM_Inspection_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateDivingACFMCReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingPlcoPreviewOpen}
                onOpenChange={setDivingPlcoPreviewOpen}
                title="Diving Coating Damage Inspection Report Preview"
                fileName={`Diving_Coating_Damage_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateDivingPLCOReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={rovRwdiPreviewOpen}
                onOpenChange={setRovRwdiPreviewOpen}
                title="ROV Water Depth Inspection Report Preview"
                fileName={`ROV_Water_Depth_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateROVRWDIReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={incompleteFlaggedPreviewOpen || false}
                onOpenChange={setIncompleteFlaggedPreviewOpen || (() => { })}
                title="Inspection Incomplete Summary Report Preview"
                fileName={`Inspection_Incomplete_Summary_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateIncompleteFlaggedReportBlob as any}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingDcasnUwPreviewOpen}
                onOpenChange={setDivingDcasnUwPreviewOpen}
                title="Caisson Inspection Underwater Diving Report Preview"
                fileName={`Diving_Caisson_UW_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateDivingDCASNUWReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingDcasnTsPreviewOpen}
                onOpenChange={setDivingDcasnTsPreviewOpen}
                title="Caisson Inspection Above Water Diving Report Preview"
                fileName={`Diving_Caisson_TS_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateDivingDCASNTSReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingDcondUwPreviewOpen}
                onOpenChange={setDivingDcondUwPreviewOpen}
                title="Conductor Inspection Underwater Diving Report Preview"
                fileName={`Diving_Conductor_UW_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateDivingDCONDUWReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => setPlatformSummaryPreviewOpen(false)}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={platformSummaryPreviewOpen}
                onOpenChange={setPlatformSummaryPreviewOpen}
                title="Platform Jobpack Inspection Summary Report Preview"
                fileName={`Platform_Summary_Report_${headerData.sowReportNo || 'SUMMARY'}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={handlers.generateJobPackSummaryReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => setInspectionSummaryPreviewOpen(false)}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={inspectionSummaryPreviewOpen}
                onOpenChange={setInspectionSummaryPreviewOpen}
                title="Inspection Summary Report Preview"
                fileName={`Inspection_Summary_Report_${headerData.sowReportNo || 'SUMMARY'}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={handlers.generateInspectionSummaryReportBlob || handlers.generateJobPackSummaryReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => setInspectionSummaryGraphPreviewOpen(false)}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={inspectionSummaryGraphPreviewOpen}
                onOpenChange={setInspectionSummaryGraphPreviewOpen}
                title="Inspection Summary by Graph Preview"
                fileName={`Inspection_Summary_Graph_Report_${headerData.sowReportNo || 'SUMMARY'}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={handlers.generateInspectionSummaryGraphReportBlob || handlers.generateInspectionSummaryReportBlob || handlers.generateJobPackSummaryReportBlob}
            />

            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingDcondTsPreviewOpen}
                onOpenChange={setDivingDcondTsPreviewOpen}
                title="Conductor Inspection Above Water Diving Report Preview"
                fileName={`Diving_Conductor_TS_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={generateDivingDCONDTSReportBlob}
            />


            <Dialog open={isGalleryOpen} onOpenChange={setIsGalleryOpen}>
                <DialogContent className="max-w-4xl max-h-[80vh] flex flex-col p-6 dark:bg-slate-950 dark:border-slate-800 bg-white shadow-2xl border-none">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <History className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                            <span className="font-black uppercase tracking-widest text-slate-800 dark:text-white">Session Media Gallery</span>
                        </DialogTitle>
                    </DialogHeader>
                    <div className="flex-1 min-h-0 mt-4">
                        {recordedFiles.length === 0 ? (
                            <div className="h-40 flex items-center justify-center text-slate-400 dark:text-slate-600 font-medium italic border-2 border-dashed border-slate-100 dark:border-slate-800 rounded-xl">
                                No media captured in this session yet...
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 overflow-y-auto p-1 pr-4">
                                {recordedFiles.map((file) => (
                                    <Card key={file.id} className="overflow-hidden border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 group relative shadow-sm hover:shadow-md transition-all">
                                        <div className="aspect-video bg-slate-900 flex items-center justify-center text-white relative">
                                            {file.type === 'video' ? (
                                                <video src={file.url} className="w-full h-full object-cover" />
                                            ) : (
                                                <img src={file.url} className="w-full h-full object-cover" />
                                            )}
                                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                                <Button size="sm" variant="secondary" onClick={() => window.open(file.url)} className="h-8 text-xs font-bold">Open</Button>
                                                <Button size="sm" className="h-8 text-xs font-bold bg-blue-600 hover:bg-blue-700" onClick={() => handleLinkToRecord(file)}>Link to Session</Button>
                                            </div>
                                            <div className="absolute top-2 left-2 px-1.5 py-0.5 bg-black/60 rounded text-[9px] font-bold uppercase tracking-wider">
                                                {file.type}
                                            </div>
                                        </div>
                                        <div className="p-2 border-t border-slate-100 dark:border-slate-800">
                                            <p className="text-[10px] font-bold truncate text-slate-700 dark:text-slate-200">{file.name}</p>
                                            <p className="text-[9px] text-slate-400 dark:text-slate-500 mt-0.5">{new Date(file.timestamp).toLocaleTimeString()}</p>
                                        </div>
                                    </Card>
                                ))}
                            </div>
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            <DiveCalibrationDialog
                open={states.calibrationDialogOpen}
                onOpenChange={setters.setCalibrationDialogOpen}
                diveJob={states.activeDep?.raw}
                jobpackId={jobPackId || null}
                structureId={structureId ? Number(structureId) : null}
                sowReportNo={headerData?.sowReportNo || null}
            />

            <RovCalibrationDialog
                open={states.rovCalibrationDialogOpen}
                onOpenChange={setters.setRovCalibrationDialogOpen}
                rovJob={states.activeDep?.raw}
                jobpackId={jobPackId || null}
                structureId={structureId ? Number(structureId) : null}
                sowReportNo={headerData?.sowReportNo || null}
            />


            <ReportWizardDialog
                open={isReportWizardOpen}
                onOpenChange={setIsReportWizardOpen}
                currentStep={wizardStep}
                setCurrentStep={setWizardStep}
                selectedTemplate={wizardSelectedTemplate}
                setSelectedTemplate={setWizardSelectedTemplate}
                inspMethod={inspMethod}
                currentRecords={currentRecords}
                headerData={headerData}
                allInspectionTypes={allInspectionTypes}
                config={reportConfig}
                setConfig={setReportConfig}
                handlers={{
                    generateRGVIReport: () => setters.setRgviPreviewOpen(true),
                    generateGVINSReport: () => setters.setGvinsPreviewOpen(true),
                    generateBSINSReport: () => setBsinsPreviewOpen(true),
                    generateCVINSReport: () => setCvinsPreviewOpen(true),
                    generateCLEANReport: () => handlers.generateCLEANReport(),
                    generateMPINSReport: () => setMpinsPreviewOpen(true),
                    generateUTWTKReport: () => setUtwtkPreviewOpen(true),
                    generateSZONEReport: () => setSzonePreviewOpen(true),
                    generateCPReport: () => setters.setCpPreviewOpen(true),
                    generateDivingCPSURVReport: () => setters.setCpsurvDivingPreviewOpen ? setters.setCpsurvDivingPreviewOpen(true) : handlers.generateDivingCPSURVReport?.(),
                    generateRSWNIReport: () => setters.setRswniPreviewOpen(true),
                    generateROVRICMIReport: () => setters.setRovRicmiPreviewOpen(true),
                    generateDivingANMAINReport: () => setters.setDivingAnmainPreviewOpen(true),
                    generateCPCLBReport: () => setters.setCpclbPreviewOpen(true),
                    generateUTCLBReport: () => setters.setUtclbPreviewOpen(true),
                    generateAnodeReport: () => setters.setAnodePreviewOpen(true),
                    generateAnodeRsaniReport: () => setters.setAnodeRsaniPreviewOpen(true),
                    generateDivingAnodeReport: () => setters.setDivingAnodePreviewOpen(true),
                    generateDivingACFMCReport: () => setters.setDivingAcfmcPreviewOpen(true),
                    generateDivingPLCOReport: () => setters.setDivingPlcoPreviewOpen(true),
                    generateDivingItemReport: () => setters.setDivingItemReportPreviewOpen ? setters.setDivingItemReportPreviewOpen(true) : handlers.generateDivingItemReport?.(),
                    generateDivingITMAINReport: () => setters.setDivingItmainReportPreviewOpen ? setters.setDivingItmainReportPreviewOpen(true) : handlers.generateDivingITMAINReport?.(),
                    generateROVRWDIReport: () => setters.setRovRwdiPreviewOpen(true),
                    generateIncompleteFlaggedReport: () => setters.setIncompleteFlaggedPreviewOpen ? setters.setIncompleteFlaggedPreviewOpen(true) : handlers.generateIncompleteFlaggedReport?.(),
                    generatePhotographyReport: () => setters.setPhotographyPreviewOpen(true),
                    generatePhotographyLogReport: () => setters.setPhotographyLogPreviewOpen(true),
                    generateVideoLogReport: () => setters.setVideoLogPreviewOpen ? setters.setVideoLogPreviewOpen(true) : handlers.generateVideoLogReport?.(),
                    generateFMDReport: () => setters.setFmdPreviewOpen(true),
                    generateDivingFMDReport: () => setters.setDivingFmdPreviewOpen ? setters.setDivingFmdPreviewOpen(true) : setters.setFmdPreviewOpen(true),
                    generateDivingScourReport: () => setters.setDivingScourPreviewOpen ? setters.setDivingScourPreviewOpen(true) : setters.setRscorSurveyPreviewOpen?.(true),
                    generateDivingScourSketchReport: () => setters.setDivingScourSketchPreviewOpen ? setters.setDivingScourSketchPreviewOpen(true) : setters.setRscorPreviewOpen(true),
                    generateDivingScourSketchV2Report: () => setters.setDivingScourSketchV2PreviewOpen ? setters.setDivingScourSketchV2PreviewOpen(true) : setters.setRscorV2PreviewOpen(true),
                    generateDivingMEASUReport: () => setters.setDivingMeasuPreviewOpen ? setters.setDivingMeasuPreviewOpen(true) : setters.setFmdPreviewOpen(true),
                    generateDivingRRISIReport: () => setters.setDivingRrisiPreviewOpen ? setters.setDivingRrisiPreviewOpen(true) : handlers.generateDivingRRISIReport?.(),
                    generateDivingRRISIDetailReport: () => setters.setDivingRrisiDetailPreviewOpen ? setters.setDivingRrisiDetailPreviewOpen(true) : handlers.generateDivingRRISIDetailReport?.(),
                    generateDivingJTISIReport: () => setters.setDivingJtisiPreviewOpen ? setters.setDivingJtisiPreviewOpen(true) : handlers.generateDivingJTISIReport?.(),
                    generateDivingJTISIDetailReport: () => setters.setDivingJtisiDetailPreviewOpen ? setters.setDivingJtisiDetailPreviewOpen(true) : handlers.generateDivingJTISIDetailReport?.(),
                    generateDivingITISIReport: () => setters.setDivingItisiPreviewOpen ? setters.setDivingItisiPreviewOpen(true) : handlers.generateDivingITISIReport?.(),
                    generateDivingITISIDetailReport: () => setters.setDivingItisiDetailPreviewOpen ? setters.setDivingItisiDetailPreviewOpen(true) : handlers.generateDivingITISIDetailReport?.(),
                    generateUTWTReport: () => setters.setUtwtPreviewOpen(true),
                    generateMGIReport: () => setters.setMPreviewOpen(true),
                    generateRMGIReport: () => setters.setRmgiPreviewOpen(true),
                    generateDivingMGIReport: () => setters.setDivingMgiPreviewOpen(true),
                    generateSZCIReport: () => setters.setSzciPreviewOpen(true),
                    generateRSCORReport: () => setters.setRscorPreviewOpen(true),
                    generateRSCORV2Report: () => setters.setRscorV2PreviewOpen(true),
                    generateRSCORSurveyReport: () => setters.setRscorSurveyPreviewOpen ? setters.setRscorSurveyPreviewOpen(true) : handlers.generateRSCORSurveyReportBlob?.(),
                    generateRRISIReport: () => setters.setRrisiPreviewOpen(true),
                    generateRRISIDetailReport: () => setRrisiDetailPreviewOpen(true),
                    generateJTISIReport: () => setters.setJtisiPreviewOpen(true),
                    generateJTISIDetailReport: () => setJtisiDetailPreviewOpen(true),
                    generateITISIReport: () => setters.setItisiPreviewOpen(true),
                    generateITISIDetailReport: () => setters.setItisiDetailPreviewOpen(true),
                    generateRCASNReport: () => setters.setRcasnPreviewOpen(true),
                    generateRCASNSketchReport: () => setters.setRcasnSketchPreviewOpen(true),
                    generateRCONDReport: () => setters.setRcondPreviewOpen(true),
                    generateRCONDSketchReport: () => setters.setRcondSketchPreviewOpen(true),
                    generatePipelineEventSketchReport: () => setters.setPipelineEventSketchPreviewOpen ? setters.setPipelineEventSketchPreviewOpen(true) : handlers.generatePipelineEventSketchReport?.(),
                    generateROVNavigReport: () => setters.setNavigPreviewOpen ? setters.setNavigPreviewOpen(true) : handlers.generateROVNavigReport?.(),
                    generatePipelineDefectSummaryReport: () => setters.setPipelineDefectSummaryPreviewOpen ? setters.setPipelineDefectSummaryPreviewOpen(true) : handlers.generatePipelineDefectSummaryReport?.(),
                    generateBLReport: () => setters.setBlPreviewOpen(true),
                    generateRGReport: () => setters.setRgPreviewOpen(true),
                    generateSGReport: () => setters.setSgPreviewOpen(true),
                    generateCUReport: () => setters.setCuPreviewOpen(true),
                    generateDivingDCASNUWReport: () => setters.setDivingDcasnUwPreviewOpen(true),
                    generateDivingDCASNTSReport: () => setters.setDivingDcasnTsPreviewOpen(true),
                    generateDivingDCASNReport: () => handlers.generateDivingDCASNReport(),
                    generateDivingDCONDUWReport: () => setters.setDivingDcondUwPreviewOpen(true),
                    generateDivingDCONDTSReport: () => setters.setDivingDcondTsPreviewOpen(true),
                    generateDivingDCONDReport: () => handlers.generateDivingDCONDReport(),
                    generateSeabedReport: (templateId: string) => generateSeabedReport(templateId),
                    generateSeabedDetailReport: () => setters.setSeabedDetailPreviewOpen(true),
                    generateSeabedGasDetailReport: () => setters.setSeabedGasDetailPreviewOpen(true),
                    generateSeabedCraterDetailReport: () => setters.setSeabedCraterDetailPreviewOpen(true),
                    generateAnomalyReport: () => setters.setPreviewOpen(true),
                    generateInspectionSummaryReport: () => setInspectionSummaryPreviewOpen(true),
                    generateInspectionSummaryGraphReport: () => setInspectionSummaryGraphPreviewOpen(true),
                    generateFullInspectionReport: () => toast.info("Generating full inspection report..."),
                    generateInspectionReportByType: (id: any) => {
                        const type = states.allInspectionTypes.find(t => t.id === id);
                        if (!type) return;
                        const code = type.code;

                        // Map code to setter
                        switch (code) {
                            case 'RGVI': setters.setRgviPreviewOpen(true); break;
                            case 'GVINS': setters.setGvinsPreviewOpen(true); break;
                            case 'BSINS': setBsinsPreviewOpen(true); break;
                            case 'CVINS': setCvinsPreviewOpen(true); break;
                            case 'CLEAN': handlers.generateCLEANReport(); break;
                            case 'MPINS': setMpinsPreviewOpen(true); break;
                            case 'UTWTK': setUtwtkPreviewOpen(true); break;
                            case 'SZONE': setSzonePreviewOpen(true); break;
                            case 'CP': setters.setCpPreviewOpen(true); break;
                            case 'RSWNI':
                            case 'SWNI': setters.setRswniPreviewOpen(true); break;
                            case 'RICMI': setters.setRovRicmiPreviewOpen(true); break;
                            case 'ANMAIN': setters.setDivingAnmainPreviewOpen(true); break;
                            case 'CPCLB': setters.setCpclbPreviewOpen(true); break;
                            case 'UTCLB': setters.setUtclbPreviewOpen(true); break;
                            case 'ANODE': setters.setAnodePreviewOpen(true); break;
                            case 'RSANI': setters.setAnodeRsaniPreviewOpen(true); break;
                            case 'DANODE': setters.setDivingAnodePreviewOpen(true); break;
                            case 'ACFMC': setters.setDivingAcfmcPreviewOpen(true); break;
                            case 'PL_CO': setters.setDivingPlcoPreviewOpen(true); break;
                            case 'PL_IC':
                            case 'ITEM': setters.setDivingItemReportPreviewOpen?.(true); break;
                            case 'ITMAIN': setters.setDivingItmainReportPreviewOpen?.(true); break;
                            case 'RWDI': setters.setRovRwdiPreviewOpen(true); break;
                            case 'INC':
                            case 'INCOMPLETE': setters.setIncompleteFlaggedPreviewOpen ? setters.setIncompleteFlaggedPreviewOpen(true) : handlers.generateIncompleteFlaggedReport?.(); break;
                            case 'PHOTO': setters.setPhotographyPreviewOpen(true); break;
                            case 'PLOG': setters.setPhotographyLogPreviewOpen(true); break;
                            case 'DFMD':
                            case 'FLOOD': setters.setDivingFmdPreviewOpen ? setters.setDivingFmdPreviewOpen(true) : setters.setFmdPreviewOpen(true); break;
                            case 'MEASU':
                            case 'DMSR':
                            case 'MEASUREMENT':
                            case 'DMEAS': setters.setDivingMeasuPreviewOpen ? setters.setDivingMeasuPreviewOpen(true) : setters.setFmdPreviewOpen(true); break;
                            case 'DRRISI':
                            case 'DRISI':
                            case 'RSURV':
                            case 'DRSER':
                            case 'DRSI': setters.setDivingRrisiPreviewOpen ? setters.setDivingRrisiPreviewOpen(true) : setters.setFmdPreviewOpen(true); break;
                            case 'FMD':
                                if (inspMethod === 'DIVING' && setters.setDivingFmdPreviewOpen) {
                                    setters.setDivingFmdPreviewOpen(true);
                                } else {
                                    setters.setFmdPreviewOpen(true);
                                }
                                break;
                            case 'UTWT': setters.setUtwtPreviewOpen(true); break;
                            case 'MGI': setters.setMPreviewOpen(true); break;
                            case 'RMGI': setters.setRmgiPreviewOpen(true); break;
                            case 'SZCI': setters.setSzciPreviewOpen(true); break;
                            case 'DSCOR':
                            case 'DSCOUR':
                                if (setters.setDivingScourPreviewOpen) {
                                    setters.setDivingScourPreviewOpen(true);
                                } else {
                                    setters.setRscorPreviewOpen(true);
                                }
                                break;
                            case 'RSCOR':
                            case 'RSCOUR':
                            case 'SCOUR':
                                if (inspMethod === 'DIVING' && setters.setDivingScourPreviewOpen) {
                                    setters.setDivingScourPreviewOpen(true);
                                } else if (setters.setRscorSurveyPreviewOpen) {
                                    setters.setRscorSurveyPreviewOpen(true);
                                } else {
                                    setters.setRscorPreviewOpen(true);
                                }
                                break;
                            case 'SCOUR-SKETCH':
                            case 'RSCOR-SKETCH':
                            case 'RSCOR_SKETCH':
                                if (inspMethod === 'DIVING' && setters.setDivingScourSketchPreviewOpen) {
                                    setters.setDivingScourSketchPreviewOpen(true);
                                } else {
                                    setters.setRscorPreviewOpen(true);
                                }
                                break;
                            case 'SCOUR-V2':
                            case 'RSCOR-V2':
                            case 'RSCOR_V2':
                            case 'RSCOR-V2-REPORT':
                            case 'ROV-SCOUR-V2-REPORT':
                            case 'ROV-RSCOR-V2-REPORT':
                            case 'RSCOR_V2_ROV':
                                if (inspMethod === 'DIVING' && setters.setDivingScourSketchV2PreviewOpen) {
                                    setters.setDivingScourSketchV2PreviewOpen(true);
                                } else {
                                    setters.setRscorV2PreviewOpen(true);
                                }
                                break;
                            case 'RRISI': setters.setRrisiPreviewOpen(true); break;
                            case 'JTISI': setters.setJtisiPreviewOpen(true); break;
                            case 'ITISI': setters.setItisiPreviewOpen(true); break;
                            case 'ITISI-D': setters.setItisiDetailPreviewOpen(true); break;
                            case 'RCASN': setters.setRcasnPreviewOpen(true); break;
                            case 'RCASN-S': setters.setRcasnSketchPreviewOpen(true); break;
                            case 'RCOND': setters.setRcondPreviewOpen(true); break;
                            case 'RCOND-S': setters.setRcondSketchPreviewOpen(true); break;
                            case 'BL': setters.setBlPreviewOpen(true); break;
                            case 'RG': setters.setRgPreviewOpen(true); break;
                            case 'SG': setters.setSgPreviewOpen(true); break;
                            case 'CU': setters.setCuPreviewOpen(true); break;
                            case 'PIPE-EVT-S':
                            case 'PIPE_EVT_S':
                            case 'PIPELINE_EVENT_SKETCH': setters.setPipelineEventSketchPreviewOpen?.(true); break;
                            case 'DSR-PL':
                            case 'DSR_PL':
                            case 'DEFECT_SUMMARY_PIPELINE':
                            case 'defect_summary_pipeline': setters.setPipelineDefectSummaryPreviewOpen?.(true); break;
                            default: toast.error("No preview available for type " + code);
                        }
                    }
                }}
            />

            {/* ── DEFECT SUMMARY REPORT (PIPELINE) PREVIEW DIALOG ────────────── */}
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={pipelineDefectSummaryPreviewOpen || false}
                onOpenChange={(open) => setters.setPipelineDefectSummaryPreviewOpen?.(open)}
                title="Defect Summary Report (Pipeline) Preview"
                fileName={`Pipeline_Defect_Summary_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={async (pf, ss) => {
                    if (handlers.generatePipelineDefectSummaryReportBlob) {
                        return await handlers.generatePipelineDefectSummaryReportBlob(pf, ss);
                    }
                }}
            />

            {/* ── PIPELINE EVENT LIST SKETCH REPORT PREVIEW DIALOG ────────────── */}
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={pipelineEventSketchPreviewOpen || false}
                onOpenChange={(open) => setPipelineEventSketchPreviewOpen?.(open)}
                title="Pipeline Event List Sketch Report Preview"
                fileName={`Pipeline_Event_Sketch_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={async (pf, ss) => {
                    if (generatePipelineEventSketchReportBlob) {
                        return await generatePipelineEventSketchReportBlob(pf, ss);
                    }
                }}
            />

            {/* ── ITEM INSPECTION REPORT (DIVING) PREVIEW DIALOG ────────────── */}
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingItemReportPreviewOpen || false}
                onOpenChange={(open) => setDivingItemReportPreviewOpen?.(open)}
                title="Diving Item Inspection Report (PL_IC) Preview"
                fileName={`Diving_Item_Inspection_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={async (pf, ss) => {
                    if (handlers.generateDivingItemReportBlob) {
                        return await handlers.generateDivingItemReportBlob(pf, ss);
                    }
                }}
            />

            {/* ── ITEM MAINTENANCE REPORT (DIVING) PREVIEW DIALOG ────────────── */}
            <ReportPreviewDialog
                reportConfig={reportConfig}
                onBack={() => { isReturningFromPreview.current = true; setIsReportWizardOpen(true); }}
                initialShowSignatures={wizardShowSignatures}
                initialPrintFriendly={wizardPrintFriendly}
                open={divingItmainReportPreviewOpen || false}
                onOpenChange={(open) => setDivingItmainReportPreviewOpen?.(open)}
                title="Diving Item Maintenance Inspection Report (ITMAIN) Preview"
                fileName={`Diving_Item_Maintenance_Report_${headerData.sowReportNo}_${format(new Date(), 'yyyyMMdd')}`}
                generateReport={async (pf, ss) => {
                    if (handlers.generateDivingITMAINReportBlob) {
                        return await handlers.generateDivingITMAINReportBlob(pf, ss);
                    }
                }}
            />
        </>
    );
}
