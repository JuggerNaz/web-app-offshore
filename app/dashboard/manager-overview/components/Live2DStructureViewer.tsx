"use client";

import React, { useState, useMemo, useRef, useEffect } from "react";
import {
    Activity,
    Layers,
    ZoomIn,
    ZoomOut,
    RotateCcw,
    Printer,
    Compass,
    AlertTriangle,
    Shield,
    Zap,
    Anchor,
    Maximize2,
    Sliders,
    FileText,
    CheckCircle2,
    XCircle,
    Info,
    X,
    Filter,
    Clock,
    Wrench,
    ClipboardList,
    AlertCircle
} from "lucide-react";
import useSWR from "swr";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

// ─── INTERFACES ───
export interface StructuralNode {
    id: string;
    label: string;
    x: number;
    y: number;
    z: number;
    elevation: number;
    connectedMembers: string[];
    hasAnomaly?: boolean;
}

export interface StructuralMember {
    id: string;
    label: string;
    code: string;
    startNodeId: string;
    endNodeId: string;
    startX: number;
    startY: number;
    startZ: number;
    endX: number;
    endY: number;
    endZ: number;
    od: number | string;
    wt: number | string;
    length: number;
    face: string;
    elevationLevel: number;
    isLeg: boolean;
    hasAnomaly?: boolean;
    anomalyId?: string;
    anomalyPriority?: "P1" | "P2" | "P3" | "OBSERVATION";
    condition: "NORMAL" | "ATTENTION" | "CRITICAL" | "FLOODED";
    inspections?: any[];
    anomalies?: any[];
    dbRecord?: any;
}

export interface StructuralAnode {
    id: string;
    label: string;
    memberId: string;
    x: number;
    y: number;
    z: number;
    face: string;
    depletionPercent: number;
    potentialMv: number;
    status: "OPTIMAL" | "MARGINAL" | "DEPLETED";
    type: string;
    inspections?: any[];
}

export interface StructuralClamp {
    id: string;
    label: string;
    memberId: string;
    associatedPipe: string;
    x: number;
    y: number;
    z: number;
    face: string;
    type: "RISER_CLAMP" | "CAISSON_GUIDE" | "CONDUCTOR_GUIDE" | "REPAIR_CLAMP" | string;
    boltsTotal: number;
    boltsIntact: number;
    condition: "TIGHT" | "LOOSE" | "DEFECTIVE";
}

export interface StructuralAnomaly {
    id: string;
    refNo: string;
    componentId: string;
    componentName: string;
    face: string;
    elevation: number;
    x: number;
    y: number;
    priority: "P1" | "P2" | "P3" | "OBSERVATION";
    defectType: string;
    description: string;
    dimensions?: string;
    mitigationPlan: string;
    status: string;
    inspectionDate: string;
    jobpackName?: string;
    // Raw DB-shaped rows may carry snake_case fields; kept optional for print fallbacks.
    display_ref_no?: string;
    anomaly_ref_no?: string;
    component_qid?: string;
    component_name?: string;
    defect_description?: string;
    recommended_action?: string;
    mitigation_plan?: string;
}

interface Live2DStructureViewerProps {
    structure: any;
    activeSummary: any;
    className?: string;
    isExpanded?: boolean;
    onToggleExpand?: () => void;
}

const sanitizeElevation = (elvVal: any): number => {
    if (elvVal === undefined || elvVal === null) return 0;
    const val = typeof elvVal === "number" ? elvVal : parseFloat(elvVal);
    if (isNaN(val)) return 0;
    if (val === 50.772) return -50.772; // Fix known database typo
    if (val < -1000) return val / 1000;
    return val;
};

const DEFECT_SHORT_CODES: Record<string, string> = {
    DEBRIS: "DB",
    "PHYSICAL DAMAGE": "PD",
    "MECHANICAL DAMAGE": "MD",
    "LACK OF INTEGRITY": "LOI",
    "ANODE WASTAGE": "AW",
    "MARINE GROWTH": "MG",
    CORROSION: "CR",
    CRACK: "CK",
    DENT: "DN",
    FLOODED: "FL",
    FLOODING: "FL",
    SCOUR: "SC",
    MISSING: "MS",
    LOOSE: "LS",
};

const getShortDefectCode = (defectType?: string): string => {
    const raw = (defectType || "ANOMALY").trim().toUpperCase();
    if (!raw) return "AN";
    if (raw.length <= 4 && !raw.includes(" ")) return raw;
    if (DEFECT_SHORT_CODES[raw]) return DEFECT_SHORT_CODES[raw];
    for (const [key, code] of Object.entries(DEFECT_SHORT_CODES)) {
        if (raw.includes(key)) return code;
    }
    const words = raw.split(/[\s\-_/]+/).filter(w => w.length > 0 && !["OF", "TO", "THE", "AND", "IN", "ON"].includes(w));
    if (words.length >= 2) {
        return words.slice(0, 3).map(w => w[0]).join("");
    }
    return raw.slice(0, 3);
};

function getLegEndpoints(layout: any) {
    const compObj = layout.component || layout.originalComp || layout.structure_components || {};
    const md = compObj.metadata || layout.metadata || compObj || {};

    let sLeg = (md.s_leg || compObj.s_leg || layout.s_leg || md.leg || compObj.leg || "").toString().toUpperCase().trim();
    let fLeg = (md.f_leg || compObj.f_leg || layout.f_leg || "").toString().toUpperCase().trim();

    if (!sLeg) {
        const sNode = (md.s_node || compObj.s_node || layout.s_node || "").toString().toUpperCase().trim();
        const m = sNode.match(/([A-Z]+\d+)/);
        if (m) sLeg = m[1];
    }
    if (!fLeg) {
        const fNode = (md.f_node || compObj.f_node || layout.f_node || "").toString().toUpperCase().trim();
        const m = fNode.match(/([A-Z]+\d+)/);
        if (m) fLeg = m[1];
    }

    const qId = (layout.q_id || compObj.q_id || md.q_id || layout.id || "").toString().toUpperCase().trim();
    if (!sLeg || !fLeg) {
        const legsInQId = qId.match(/\b([A-Z]+\d+)\b/g);
        if (legsInQId && legsInQId.length >= 1) {
            if (!sLeg) sLeg = legsInQId[0];
            if (!fLeg && legsInQId.length >= 2) fLeg = legsInQId[1];
        }
    }

    const compFace = (md.face || compObj.face || layout.face || "").toString().toUpperCase().trim();

    return { sLeg, fLeg, compFace, qId, compObj, md };
}

function checkComponentOnFace(layout: any, faceName: string, faces: any[] = []): boolean {
    const fUpper = faceName.toUpperCase().trim();
    if (fUpper === "ALL" || fUpper === "ALL 3D WIREFRAME") return true;

    const cleanFace = fUpper.replace(/^ROW\s*|^FACE\s*/i, "").trim();
    const { sLeg, fLeg, compFace, compObj } = getLegEndpoints(layout);
    const code = (layout.code || compObj.code || "").toUpperCase().trim();
    const labelUpper = String(layout.q_id || compObj.q_id || layout.label || layout.id || "").toUpperCase();

    // 1. Explicit Component Specifications FACE Field Check
    if (compFace) {
        if (compFace === "N/A" || compFace === "NA" || compFace === "NONE") {
            return fUpper === compFace;
        }

        const compFacesArray = compFace.split(/[,;/]+/).map((f: string) => f.trim()).filter(Boolean);
        const isMatch = compFacesArray.some((cf: string) => {
            const cleanCompFace = cf.replace(/^ROW\s*|^FACE\s*/i, "").trim();
            return cf === fUpper || cleanCompFace === cleanFace;
        });

        if (isMatch) return true;
        return false;
    }

    // 2. Strict Row Letter match (e.g. "ROW A", "FACE A", "A")
    const rowMatch = fUpper.match(/^(?:ROW|FACE)\s*([A-Z]+)$/i) || fUpper.match(/^([A-Z]+)$/i);
    if (rowMatch) {
        const rowLetter = rowMatch[1].toUpperCase();
        if (sLeg && fLeg && sLeg !== fLeg) {
            if (sLeg.startsWith(rowLetter) && fLeg.startsWith(rowLetter)) return true;
            if (sLeg.startsWith(rowLetter) || fLeg.startsWith(rowLetter)) return false;
        } else if (sLeg || fLeg) {
            const singleLeg = sLeg || fLeg;
            if (singleLeg.startsWith(rowLetter)) return true;
        }
    }

    // 3. Strict Column Number match (e.g. "ROW 1", "FACE 1", "1")
    const colMatch = fUpper.match(/^(?:ROW|FACE)\s*(\d+)$/i) || fUpper.match(/^(\d+)$/i);
    if (colMatch) {
        const colNum = colMatch[1].toUpperCase();
        if (sLeg && fLeg && sLeg !== fLeg) {
            if (sLeg.endsWith(colNum) && fLeg.endsWith(colNum)) return true;
            if (sLeg.endsWith(colNum) || fLeg.endsWith(colNum)) return false;
        } else if (sLeg || fLeg) {
            const singleLeg = sLeg || fLeg;
            if (singleLeg.endsWith(colNum)) return true;
        }
    }

    // 4. Check str_faces object definition from DB
    const faceObj = faces.find(
        (f) => (f.face || "").toUpperCase().trim() === fUpper || (f.face || "").toUpperCase().trim() === cleanFace
    );
    if (faceObj) {
        const fromLeg = (faceObj.face_from || "").toUpperCase().trim();
        const toLeg = (faceObj.face_to || "").toUpperCase().trim();

        if (fromLeg && toLeg) {
            const sMatch = sLeg === fromLeg || sLeg === toLeg;
            const fMatch = fLeg === fromLeg || fLeg === toLeg;

            if (sLeg && fLeg && sLeg !== fLeg) {
                if (sMatch && fMatch) return true;
            } else {
                if (sMatch || fMatch) return true;
            }
        }
    }

    // 5. Composite leg pair face (e.g., "A1A2", "A1-A2")
    const pairTokens = fUpper.split(/[\s\-]/).filter(Boolean);
    if (pairTokens.length >= 2) {
        if (sLeg && fLeg && sLeg !== fLeg) {
            if (pairTokens.includes(sLeg) && pairTokens.includes(fLeg)) return true;
        } else {
            if (pairTokens.includes(sLeg) || pairTokens.includes(fLeg)) return true;
        }
    }

    // 6. Foundation member label check (e.g. LEG-A1, LEG A2)
    if (labelUpper.startsWith("LEG-") || labelUpper.startsWith("LEG ")) {
        const legName = labelUpper.replace(/^LEG[\-\s]+/i, "");
        if (rowMatch && legName.startsWith(rowMatch[1].toUpperCase())) return true;
        if (colMatch && legName.endsWith(colMatch[1].toUpperCase())) return true;
    }

    return false;
}

export function Live2DStructureViewer({
    structure,
    activeSummary,
    className,
    isExpanded = false,
    onToggleExpand,
}: Live2DStructureViewerProps) {
    const platId = structure?.plat_id || structure?.id || activeSummary?.structure_id;
    const structureName = activeSummary?.structure_name || structure?.plat_name || structure?.title || structure?.name || "PLATFORM";
    const fieldName = activeSummary?.field_name || structure?.pfield || structure?.field_name || "Offshore Field";
    const waterDepth = Math.abs(Number(activeSummary?.platform_info?.water_depth || structure?.pwater_depth || structure?.depth || 60));
    const installYear = activeSummary?.platform_info?.install_year || structure?.pinstalled || (structure?.inst_date ? new Date(structure?.inst_date).getFullYear() : 1990);

    // ─── SWR REAL DATA FETCHING ───
    // 1. Structure Components (Enriched with real anomalies and inspections)
    const { data: rawComponentsRes, isLoading: isLoadingComponents } = useSWR(
        platId ? `/api/structure-components/${platId}` : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 30000 }
    );
    const rawComponents: any[] = rawComponentsRes?.data || [];

    // 2. WebApp 3D Coordinates & Foundation Layouts
    const { data: webapp3dRes, isLoading: isLoading3D } = useSWR(
        platId ? `/api/platform/webapp-3d/${platId}` : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 30000 }
    );
    const webapp3dData = webapp3dRes?.data;

    // 3. Platform Faces
    const { data: facesRes, isLoading: isLoadingFaces } = useSWR(
        platId ? `/api/platform/faces/${platId}` : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 30000 }
    );
    const strFaces: any[] = facesRes?.data || [];

    // 4. Platform Elevations
    const { data: elevationsRes, isLoading: isLoadingElevations } = useSWR(
        platId ? `/api/platform/elevation/${platId}` : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 30000 }
    );
    const strElevations: any[] = elevationsRes?.data || [];

    const isDrawingLoading = Boolean(
        platId && (
            isLoadingComponents ||
            isLoading3D ||
            isLoadingFaces ||
            isLoadingElevations ||
            !rawComponentsRes ||
            !webapp3dRes
        )
    );

    // 5. Direct Anomaly Register for this Platform (Backup / Global enrichment)
    const { data: anomalyReportRes } = useSWR(
        platId ? `/api/reports/anomaly-report?structureId=${platId}` : null,
        fetcher,
        { revalidateOnFocus: false, dedupingInterval: 30000 }
    );
    const directAnomalies: any[] = anomalyReportRes?.data || [];

    // ─── DYNAMIC FACES COMPUTATION ───
    const availableFaces = useMemo(() => {
        const faceSet = new Set<string>();

        if (Array.isArray(strFaces) && strFaces.length > 0) {
            strFaces.forEach((f) => {
                const name = typeof f === "string" ? f : f.face;
                if (name) faceSet.add(name.toString().trim().toUpperCase());
            });
        }

        if (Array.isArray(rawComponents)) {
            rawComponents.forEach((c) => {
                const face = c.metadata?.face || c.face;
                if (face && typeof face === "string") {
                    face.split(",").forEach((sub: string) => {
                        const clean = sub.trim().toUpperCase();
                        if (clean && clean !== "N/A" && clean !== "NA" && clean !== "NONE") {
                            faceSet.add(clean);
                        }
                    });
                }
            });
        }

        if (faceSet.size === 0) {
            return ["ROW A", "ROW B", "ROW 1", "ROW 2", "ALL 3D WIREFRAME"];
        }

        const sorted = Array.from(faceSet).sort();
        if (!sorted.includes("ALL 3D WIREFRAME")) {
            sorted.push("ALL 3D WIREFRAME");
        }
        return sorted;
    }, [strFaces, rawComponents]);

    // ─── VIEW CONTROLS & STATE ───
    const [viewMode, setViewMode] = useState<"face" | "elevation">("face");
    const [selectedFace, setSelectedFace] = useState<string>("ROW A");
    const [selectedElevation, setSelectedElevation] = useState<number>(0);
    const [selectedPhase, setSelectedPhase] = useState<string>("ALL");
    const [viewTheme, setViewTheme] = useState<"dark" | "cad">("dark");
    const [zoomLevel, setZoomLevel] = useState<number>(1);
    const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

    useEffect(() => {
        if (availableFaces.length > 0 && !availableFaces.includes(selectedFace)) {
            setSelectedFace(availableFaces[0]);
        }
    }, [availableFaces, selectedFace]);

    // ─── LAYER TOGGLES ───
    const [showNodes, setShowNodes] = useState(true);
    const [showMemberLabels, setShowMemberLabels] = useState(true);
    const [showAnomalies, setShowAnomalies] = useState(true);
    const [includeRectifiedAnomalies, setIncludeRectifiedAnomalies] = useState(false);
    const [showAnodes, setShowAnodes] = useState(true);
    const [showClamps, setShowClamps] = useState(true);
    const [showAppurtenances, setShowAppurtenances] = useState(true);
    const [showElevations, setShowElevations] = useState(true);

    // ─── SELECTION & INSPECTOR ───
    const [selectedMember, setSelectedMember] = useState<StructuralMember | null>(null);
    const [selectedNode, setSelectedNode] = useState<StructuralNode | null>(null);
    const [selectedAnomaly, setSelectedAnomaly] = useState<StructuralAnomaly | null>(null);
    const [selectedAnode, setSelectedAnode] = useState<StructuralAnode | null>(null);
    const [selectedClamp, setSelectedClamp] = useState<StructuralClamp | null>(null);
    const [hoveredElement, setHoveredElement] = useState<{ type: string; id: string; label: string } | null>(null);

    const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

    // ─── REAL COMPONENT & ANOMALY PROJECTION ENGINE ───
    const projectedStructure = useMemo(() => {
        const w3dMapByCompId = new Map<number, any>();
        const w3dMapByQId = new Map<string, any>();

        const w3dComponents: any[] = webapp3dData?.components || [];
        const foundationMembers: any[] = webapp3dData?.foundationMembers || [];

        w3dComponents.forEach((w: any) => {
            const cid = Number(w.component_id || w.comp_id || w.custom_props?.comp_id || w.component?.id || w.id);
            if (cid && !isNaN(cid)) w3dMapByCompId.set(cid, w);
            const qid = String(w.q_id || w.custom_props?.q_id || w.component?.q_id || w.label || "").toUpperCase().trim();
            if (qid) w3dMapByQId.set(qid, w);
        });

        const isColSearch = /^(?:ROW|FACE)\s*\d+$/i.test(selectedFace) || /^\d+$/i.test(selectedFace);
        const get3DVector = (item: any, isEnd: boolean = false): number[] => {
            const parseVec = (v: any) => {
                if (Array.isArray(v) && v.length >= 3) return [Number(v[0]), Number(v[1]), Number(v[2])];
                if (v && v.x !== undefined && v.y !== undefined && v.z !== undefined) {
                    return [Number(v.x), Number(v.y), Number(v.z)];
                }
                return null;
            };

            if (isEnd) {
                const end = parseVec(item.end);
                if (end) return end;
                if (item.end_x !== undefined && item.end_y !== undefined && item.end_z !== undefined) {
                    return [Number(item.end_x), Number(item.end_y), Number(item.end_z)];
                }
            } else {
                const start = parseVec(item.start);
                if (start) return start;
                if (item.start_x !== undefined && item.start_y !== undefined && item.start_z !== undefined) {
                    return [Number(item.start_x), Number(item.start_y), Number(item.start_z)];
                }
            }
            const pos = parseVec(item.position);
            if (pos) return pos;
            if (item.pos_x !== undefined && item.pos_y !== undefined && item.pos_z !== undefined) {
                return [Number(item.pos_x), Number(item.pos_y), Number(item.pos_z)];
            }
            return [0, 0, 0];
        };

        // Determine principal 2D projection axis (X vs Z) from actual face geometry when available
        const faceFoundationForAxis = foundationMembers.filter((m: any) => checkComponentOnFace(m, selectedFace, strFaces));
        const axisCoords = faceFoundationForAxis.flatMap((item: any) => [get3DVector(item, false), get3DVector(item, true)]);
        let runsAlongX = !isColSearch;
        if (axisCoords.length > 0) {
            const xVals = axisCoords.map(c => c[0]).filter(isFinite);
            const zVals = axisCoords.map(c => c[2]).filter(isFinite);
            if (xVals.length > 0 && zVals.length > 0) {
                const xSpan = Math.max(...xVals) - Math.min(...xVals);
                const zSpan = Math.max(...zVals) - Math.min(...zVals);
                if (xSpan > 0.1 || zSpan > 0.1) {
                    runsAlongX = xSpan >= zSpan;
                }
            }
        }

        // Compute 3D platform leg footprint (at top/upper jacket) to detect interior vs exterior caissons
        const fndTopCoords = foundationMembers
            .map((item: any) => {
                const s = get3DVector(item, false);
                const e = get3DVector(item, true);
                return s[1] >= e[1] ? s : e;
            })
            .filter(c => isFinite(c[0]) && isFinite(c[2]));
        const hasPlatFootprint = fndTopCoords.length >= 2;
        const platMinX = hasPlatFootprint ? Math.min(...fndTopCoords.map(c => c[0])) : -Infinity;
        const platMaxX = hasPlatFootprint ? Math.max(...fndTopCoords.map(c => c[0])) : Infinity;
        const platMinZ = hasPlatFootprint ? Math.min(...fndTopCoords.map(c => c[2])) : -Infinity;
        const platMaxZ = hasPlatFootprint ? Math.max(...fndTopCoords.map(c => c[2])) : Infinity;

        const rawElvNumbers = new Set<number>();
        const mainElvSet = new Set<number>();
        if (Array.isArray(strElevations)) {
            strElevations.forEach((e) => {
                const val = typeof e === "number" ? sanitizeElevation(e) : sanitizeElevation(e?.elv);
                if (isFinite(val)) {
                    rawElvNumbers.add(val);
                    mainElvSet.add(Number(val.toFixed(2)));
                }
            });
        }
        rawElvNumbers.add(15.0);
        rawElvNumbers.add(0.0);
        rawElvNumbers.add(-waterDepth);
        mainElvSet.add(15.0);
        mainElvSet.add(0.0);
        mainElvSet.add(Number((-waterDepth).toFixed(2)));

        const topHalfWidth = 9.0;
        const bottomHalfWidth = topHalfWidth + (waterDepth + 15) * 0.10;
        const batterSlope = 0.10;

        // Determine left and right column labels from str_faces or member layout
        let resolvedLeftLeg = "A1";
        let resolvedRightLeg = "A2";

        const cleanSelected = selectedFace.toUpperCase().trim();
        const matchedFace = strFaces.find((f: any) =>
            (f.face || "").toString().toUpperCase().trim() === cleanSelected ||
            (f.face || "").toString().toUpperCase().replace(/^ROW\s*|^FACE\s*/i, "").trim() === cleanSelected.replace(/^ROW\s*|^FACE\s*/i, "").trim()
        );
        if (matchedFace?.face_from && matchedFace?.face_to) {
            resolvedLeftLeg = matchedFace.face_from.toUpperCase();
            resolvedRightLeg = matchedFace.face_to.toUpperCase();
        } else if (cleanSelected.includes("B") || cleanSelected === "ROW B") {
            resolvedLeftLeg = "B1"; resolvedRightLeg = "B2";
        } else if (cleanSelected.includes("1") || cleanSelected === "ROW 1") {
            resolvedLeftLeg = "A1"; resolvedRightLeg = "B1";
        } else if (cleanSelected.includes("2") || cleanSelected === "ROW 2") {
            resolvedLeftLeg = "A2"; resolvedRightLeg = "B2";
        } else if (cleanSelected.includes("3") || cleanSelected === "ROW 3") {
            resolvedLeftLeg = "A3"; resolvedRightLeg = "B3";
        } else if (cleanSelected.includes("4") || cleanSelected === "ROW 4") {
            resolvedLeftLeg = "A4"; resolvedRightLeg = "B4";
        }

        const members: StructuralMember[] = [];
        const legMembers: StructuralMember[] = [];
        const anodes: StructuralAnode[] = [];
        const clamps: StructuralClamp[] = [];
        const risersAndCaissons: Array<{
            id: string; label: string; code: string; x: number; topY: number; bottomY: number; color: string; member: StructuralMember;
            terminators: Array<{ id: string; label: string; y: number; color: string; member: StructuralMember }>;
        }> = [];
        const pendingTerminators: Array<{ id: string; label: string; parentQid: string; code: string; x: number; y: number | null; color: string; member: StructuralMember }> = [];
        const anomalies: StructuralAnomaly[] = [];
        const nodesMap = new Map<string, StructuralNode>();

        const isAnomalyRectified = (a: any): boolean => {
            if (!a) return false;
            if (a.rectified === true || a.is_rectified === true) return true;
            const st = String(a.status || a.anomaly_status || "").toUpperCase().trim();
            return st === "RECTIFIED" || st === "CLOSED" || st === "RESOLVED";
        };
        const filterActiveAnomalies = (list: any[] = []) =>
            includeRectifiedAnomalies ? list : list.filter(a => !isAnomalyRectified(a));

        const allPlatformAnomalies: any[] = [];
        const seenAnomalyIds = new Set<string>();

        const registerAnomaly = (a: any, sourceComp?: any) => {
            if (!includeRectifiedAnomalies && isAnomalyRectified(a)) return;
            const anomId = String(a.anomaly_id || a.id || a.display_ref_no || `${a.component_qid || "A"}-${Math.random()}`);
            if (seenAnomalyIds.has(anomId)) return;
            seenAnomalyIds.add(anomId);

            allPlatformAnomalies.push({
                ...a,
                sourceComp,
            });
        };

        rawComponents.forEach((comp: any) => {
            if (comp.anomalies && Array.isArray(comp.anomalies)) {
                comp.anomalies.forEach((a: any) => registerAnomaly(a, comp));
            }
        });

        directAnomalies.forEach((a: any) => {
            registerAnomaly(a);
        });

        if (Array.isArray(activeSummary?.anomalies)) {
            activeSummary.anomalies.forEach((a: any) => registerAnomaly(a));
        }

        // Foundation leg members are only added later as a fallback if rawComponents has no leg members on this face

        // Process all database structure components
        rawComponents.forEach((c: any) => {
            const cid = Number(c.id);
            const qid = String(c.q_id || c.name || "").toUpperCase().trim();
            const code = (c.code || "").toUpperCase().trim();
            const md = c.metadata || {};

            const w3d = w3dMapByCompId.get(cid) || w3dMapByQId.get(qid);
            const w3dS = w3d ? get3DVector(w3d, false) : null;
            const w3dE = w3d ? get3DVector(w3d, true) : null;

            const elv1 = sanitizeElevation(md.elv_1 ?? md.elevation1 ?? w3dS?.[1] ?? 0);
            const elv2 = sanitizeElevation(md.elv_2 ?? md.elevation2 ?? w3dE?.[1] ?? elv1);
            if (isFinite(elv1)) rawElvNumbers.add(elv1);
            if (isFinite(elv2)) rawElvNumbers.add(elv2);

            // A. SACRIFICIAL ANODES
            if (code === "AN" || qid.startsWith("BAN") || qid.startsWith("AN") || qid.includes("ANODE")) {
                const sLeg = (md.s_leg || md.leg || "").toString().toUpperCase().trim();
                const fLeg = (md.f_leg || "").toString().toUpperCase().trim();
                const targetLeg = sLeg || fLeg;
                const isOnFace = checkComponentOnFace(c, selectedFace, strFaces);

                if (isOnFace || selectedFace === "ALL 3D WIREFRAME") {
                    let y = isFinite(elv1) ? elv1 : -20.0;
                    const isLeftLeg = targetLeg ? (targetLeg === resolvedLeftLeg || targetLeg.includes("1") || targetLeg.startsWith("A")) : (anodes.length % 2 === 0);
                    let x = isLeftLeg ? -topHalfWidth - (Math.abs(y) * batterSlope) : topHalfWidth + (Math.abs(y) * batterSlope);
                    if (w3dS && w3dE) {
                        x = runsAlongX ? w3dS[0] : w3dS[2];
                        if (isFinite(w3dS[1]) && isFinite(w3dE[1])) {
                            y = (w3dS[1] + w3dE[1]) / 2;
                        }
                    } else if (!isFinite(y) || y === 0) {
                        y = -20.0;
                    }

                    const inspList: any[] = c.inspections || [];
                    const cpInsp = inspList.find((i: any) => i.inspection_type_code === "CP" || i.description?.toLowerCase().includes("potential")) || inspList[0];

                    let potentialMv = -950;
                    let depletionPercent = 30;

                    if (cpInsp?.inspection_data) {
                        const d = cpInsp.inspection_data;
                        if (d.potential) potentialMv = Number(d.potential);
                        if (d.potential_mv) potentialMv = Number(d.potential_mv);
                        if (d.depletion) depletionPercent = Number(d.depletion);
                        if (d.depletion_pct) depletionPercent = Number(d.depletion_pct);
                    } else if (cpInsp?.description) {
                        const matchPot = cpInsp.description.match(/-?\d{3,4}\s*m?V/i);
                        if (matchPot) potentialMv = parseInt(matchPot[0]);
                        const matchDep = cpInsp.description.match(/(\d{1,3})\s*%/);
                        if (matchDep) depletionPercent = parseInt(matchDep[1]);
                    }

                    const status: "OPTIMAL" | "MARGINAL" | "DEPLETED" =
                        depletionPercent >= 80 || potentialMv > -800 ? "DEPLETED" :
                        depletionPercent >= 50 || potentialMv > -900 ? "MARGINAL" : "OPTIMAL";

                    const rawDist = parseFloat(md.dist ?? md.distance ?? md.dist_from_s_node ?? "");
                    anodes.push({
                        id: String(c.id || qid),
                        label: qid || `ANODE-${c.id}`,
                        memberId: String(md.s_member || md.associated_member || md.parent_qid || ""),
                        x,
                        y,
                        z: 0,
                        face: selectedFace,
                        depletionPercent,
                        potentialMv,
                        status,
                        type: md.type || "ALUMINUM",
                        inspections: inspList,
                        sNode: String(md.s_node || md.start_node || "").trim().toUpperCase(),
                        fNode: String(md.f_node || md.end_node || "").trim().toUpperCase(),
                        sLeg,
                        fLeg,
                        elv: isFinite(elv1) ? elv1 : undefined,
                        dist: !isNaN(rawDist) && rawDist >= 0 ? rawDist : undefined,
                    } as any);
                }
                return;
            }

            // B. CLAMPS & GUIDES
            if (code === "CL" || code === "RC" || qid.includes("CLP") || qid.includes("SUPP") || qid.includes("CLAMP")) {
                const sLeg = (md.s_leg || md.leg || "").toString().toUpperCase();
                const isOnFace = checkComponentOnFace(c, selectedFace, strFaces) ||
                    (sLeg && (sLeg.includes(resolvedLeftLeg) || sLeg.includes(resolvedRightLeg)));

                if (isOnFace || selectedFace === "ALL 3D WIREFRAME") {
                    const y = elv1 || (w3d ? (w3d.start_y + w3d.end_y) / 2 : -15.0);
                    let x = -2.5;
                    if (w3d) {
                        const s = get3DVector(w3d, false);
                        x = runsAlongX ? s[0] : s[2];
                    }

                    const inspList: any[] = c.inspections || [];
                    const hasDefect = c.anomalies?.length > 0 || inspList.some((i: any) => i.has_anomaly);

                    clamps.push({
                        id: String(c.id || qid),
                        label: qid || `CLAMP-${c.id}`,
                        memberId: md.s_member || md.associated_member || "BRACE",
                        associatedPipe: md.associated_pipe || (qid.includes("RS") ? "RISER RS-1" : "CAISSON CS-1"),
                        x,
                        y,
                        z: 0,
                        face: selectedFace,
                        type: qid.includes("CS") ? "CAISSON_GUIDE" : "RISER_CLAMP",
                        boltsTotal: 4,
                        boltsIntact: hasDefect ? 3 : 4,
                        condition: hasDefect ? "LOOSE" : "TIGHT",
                    });
                }
                return;
            }

            // C. RISERS, CAISSONS, J-TUBES & I-TUBES (AND THEIR -TERM TERMINATORS)
            if (
                code === "RS" || code === "CS" || code === "JT" ||
                qid.startsWith("RS-") || qid.startsWith("CS-") || qid.startsWith("JT-") ||
                qid.includes("RISER") || qid.includes("CAISSON") || qid.includes("J-TUBE") || qid.includes("JTUBE") || qid.includes("I-TUBE") || qid.includes("ITUBE")
            ) {
                const isTerminator = qid.endsWith("-TERM") || /\bTERM\b/.test(qid);
                const onSelectedFace = checkComponentOnFace(c, selectedFace, strFaces);
                if (!isTerminator && !onSelectedFace) return;
                if (isTerminator && (md.face || c.face) && !onSelectedFace) return;

                // Interior caissons (inside platform leg footprint) only show in Elevation (Plan) View, not on Row/Column faces
                const isCaisson = code === "CS" || qid.startsWith("CS-") || qid.includes("CAISSON");
                if (isCaisson && !isTerminator && selectedFace !== "ALL 3D WIREFRAME" && hasPlatFootprint && w3d) {
                    const csVec = get3DVector(w3d, false);
                    const isInsidePlat =
                        csVec[0] > platMinX + 0.8 &&
                        csVec[0] < platMaxX - 0.8 &&
                        csVec[2] > platMinZ + 0.8 &&
                        csVec[2] < platMaxZ - 0.8;
                    if (isInsidePlat) return;
                }
                let x = code === "CS" || qid.includes("CS") ? 4.2 : (code === "JT" || qid.includes("TUBE") ? 2.5 : -2.5);
                let topY = isFinite(elv1) && elv1 !== 0 ? elv1 : 15.0;
                let bottomY = isFinite(elv2) && elv2 !== elv1 ? elv2 : -waterDepth;
                if (w3d) {
                    const s = get3DVector(w3d, false);
                    const e = get3DVector(w3d, true);
                    x = runsAlongX ? s[0] : s[2];
                    if (isFinite(s[1]) && isFinite(e[1]) && Math.abs(s[1] - e[1]) > 0.5) {
                        topY = Math.max(s[1], e[1]);
                        bottomY = Math.min(s[1], e[1]);
                    }
                }
                const compAnomalies = filterActiveAnomalies(c.anomalies || []);
                const hasAnomaly = compAnomalies.length > 0;
                const anomalyPriority: "P1" | "P2" | "P3" | "OBSERVATION" | undefined = hasAnomaly
                    ? (compAnomalies.some((a: any) => a.priority === "P1") ? "P1" : compAnomalies.some((a: any) => a.priority === "P2") ? "P2" : "P3")
                    : undefined;
                const condition: "NORMAL" | "ATTENTION" | "CRITICAL" | "FLOODED" =
                    anomalyPriority === "P1" ? "CRITICAL" :
                    compAnomalies.some((a: any) => a.defect_type?.toLowerCase().includes("flood") || a.description?.toLowerCase().includes("flood")) ? "FLOODED" :
                    anomalyPriority === "P2" ? "ATTENTION" : "NORMAL";

                const rcLabel = qid || (code === "CS" ? "CAISSON" : (code === "JT" || qid.includes("J-TUBE") || qid.includes("JTUBE")) ? "J-TUBE" : (qid.includes("I-TUBE") || qid.includes("ITUBE")) ? "I-TUBE" : "RISER");
                const rcColor = code === "RS" ? "#10b981" : code === "CS" ? "#a855f7" : "#06b6d4";
                const rcMember: StructuralMember = {
                    id: String(c.id || qid),
                    label: rcLabel,
                    code,
                    startNodeId: md.s_node || (isTerminator ? "TERMINATOR" : "TOPSIDE"),
                    endNodeId: md.f_node || "MUDLINE",
                    startX: x,
                    startY: topY,
                    startZ: 0,
                    endX: x,
                    endY: bottomY,
                    endZ: 0,
                    od: Number(md.od || md.diameter || md.outer_diameter || md.additionalInfo?.od || 324),
                    wt: Number(md.wt || md.wall_thk || md.wall_thickness || md.nominal_wt || md.nominal_thickness || md.nominal_wall_thickness || md.additionalInfo?.wall_thk || md.additionalInfo?.wt || 12),
                    length: Math.abs(topY - bottomY),
                    face: md.face || selectedFace,
                    elevationLevel: isTerminator ? (isFinite(elv1) ? elv1 : bottomY) : (topY + bottomY) / 2,
                    isLeg: false,
                    hasAnomaly,
                    anomalyPriority,
                    condition,
                    inspections: c.inspections || [],
                    anomalies: compAnomalies,
                    dbRecord: c,
                };

                if (isTerminator) {
                    const parentQid = rcLabel.replace(/[\-\s_]*TERM$/i, "").trim();
                    const termY = isFinite(elv1) && elv1 !== 0 ? elv1 : (w3d ? Math.min(get3DVector(w3d, false)[1], get3DVector(w3d, true)[1]) : null);
                    pendingTerminators.push({
                        id: String(c.id || qid),
                        label: rcLabel,
                        parentQid,
                        code,
                        x,
                        y: termY,
                        color: rcColor,
                        member: rcMember,
                    });
                } else {
                    risersAndCaissons.push({
                        id: String(c.id || qid),
                        label: rcLabel,
                        code,
                        x,
                        topY,
                        bottomY,
                        color: rcColor,
                        member: rcMember,
                        terminators: [],
                    });
                }
                return;
            }

            // D. STRUCTURAL STEEL MEMBERS (LEGS, HORIZONTALS, DIAGONALS, PILES)
            const isMember =
                code === "LG" || code === "HM" || code === "VD" || code === "HD" || code === "VM" ||
                code === "DM" || code === "BR" || code === "DK" || code === "PL" ||
                qid.startsWith("LG") || qid.startsWith("HM") || qid.startsWith("HOM") || qid.startsWith("VDM") || qid.startsWith("HDM");

            if (isMember) {
                if (!checkComponentOnFace(c, selectedFace, strFaces)) return;

                let sx = 0, sy = elv1, sz = 0;
                let ex = 0, ey = elv2, ez = 0;

                if (w3d) {
                    const s = get3DVector(w3d, false);
                    const e = get3DVector(w3d, true);
                    sx = runsAlongX ? s[0] : s[2];
                    sy = s[1];
                    sz = s[2];
                    ex = runsAlongX ? e[0] : e[2];
                    ey = e[1];
                    ez = e[2];
                } else {
                    const sLeg = (md.s_leg || "").toUpperCase();
                    const fLeg = (md.f_leg || "").toUpperCase();
                    const isLeftS = sLeg === resolvedLeftLeg || sLeg.includes("1");
                    const isLeftF = fLeg === resolvedLeftLeg || fLeg.includes("1");

                    const leftXs = -topHalfWidth - (Math.abs(sy) * batterSlope);
                    const rightXs = topHalfWidth + (Math.abs(sy) * batterSlope);
                    const leftXe = -topHalfWidth - (Math.abs(ey) * batterSlope);
                    const rightXe = topHalfWidth + (Math.abs(ey) * batterSlope);

                    if (code === "LG") {
                        const isLeft = isLeftS || qid.includes(resolvedLeftLeg);
                        const targetLegName = (sLeg && /^[A-Z]+\d+$/.test(sLeg)) ? sLeg : (isLeft ? resolvedLeftLeg : resolvedRightLeg);
                        const matchedFndLeg = faceFoundationForAxis.find((fm: any) => {
                            const fmId = String(fm.id || "").toUpperCase();
                            const fmLbl = String(fm.label || "").toUpperCase().trim();
                            return fmId === `LEG-${targetLegName}` || fmLbl === targetLegName;
                        });
                        if (matchedFndLeg) {
                            const fs = get3DVector(matchedFndLeg, false);
                            const fe = get3DVector(matchedFndLeg, true);
                            sx = runsAlongX ? fs[0] : fs[2];
                            sy = isFinite(elv1) && elv1 !== 0 ? elv1 : fs[1];
                            ex = runsAlongX ? fe[0] : fe[2];
                            ey = isFinite(elv2) && elv2 !== elv1 ? elv2 : fe[1];
                        } else {
                            sx = isLeft ? -topHalfWidth : topHalfWidth;
                            sy = isFinite(elv1) && elv1 !== 0 ? elv1 : 15.0;
                            ex = isLeft ? -bottomHalfWidth : bottomHalfWidth;
                            ey = isFinite(elv2) && elv2 !== elv1 ? elv2 : -waterDepth;
                        }
                    } else if (code === "HM" || Math.abs(sy - ey) < 0.5) {
                        sx = leftXs;
                        ex = rightXs;
                        ey = sy;
                    } else {
                        sx = isLeftS ? leftXs : rightXs;
                        ex = isLeftF ? leftXe : rightXe;
                    }
                }

                const isLeg = code === "LG" || qid.startsWith("LG") || qid.startsWith("LEG");
                const od = Number(md.od || md.diameter || md.outer_diameter || md.additionalInfo?.od || (isLeg ? 1200 : 610));
                const wt = Number(md.wt || md.wall_thk || md.wall_thickness || md.nominal_wt || md.nominal_thickness || md.nominal_wall_thickness || md.additionalInfo?.wall_thk || md.additionalInfo?.wt || (isLeg ? 32 : 16));
                const length = Math.hypot(ex - sx, ey - sy) || Number(md.dist || 12.0);

                const compAnomalies = filterActiveAnomalies(c.anomalies || []);
                const hasAnomaly = compAnomalies.length > 0;
                let anomalyPriority: "P1" | "P2" | "P3" | "OBSERVATION" | undefined;
                if (hasAnomaly) {
                    if (compAnomalies.some((a: any) => a.priority === "P1")) anomalyPriority = "P1";
                    else if (compAnomalies.some((a: any) => a.priority === "P2")) anomalyPriority = "P2";
                    else anomalyPriority = "P3";
                }

                const sNodeId = md.s_node || (isLeg ? resolvedLeftLeg : `N-${sy.toFixed(0)}L`);
                const fNodeId = md.f_node || (isLeg ? `ML-${resolvedLeftLeg}` : `N-${ey.toFixed(0)}R`);

                if (!isLeg) {
                    if (!nodesMap.has(sNodeId)) {
                        nodesMap.set(sNodeId, {
                            id: sNodeId,
                            label: sNodeId,
                            x: sx,
                            y: sy,
                            z: sz,
                            elevation: sy,
                            connectedMembers: [qid],
                            hasAnomaly,
                        });
                    } else {
                        nodesMap.get(sNodeId)!.connectedMembers.push(qid);
                    }

                    if (!nodesMap.has(fNodeId)) {
                        nodesMap.set(fNodeId, {
                            id: fNodeId,
                            label: fNodeId,
                            x: ex,
                            y: ey,
                            z: ez,
                            elevation: ey,
                            connectedMembers: [qid],
                            hasAnomaly,
                        });
                    } else {
                        nodesMap.get(fNodeId)!.connectedMembers.push(qid);
                    }
                }

                const condition: "NORMAL" | "ATTENTION" | "CRITICAL" | "FLOODED" =
                    anomalyPriority === "P1" ? "CRITICAL" :
                    compAnomalies.some((a: any) => a.defect_type?.toLowerCase().includes("flood") || a.description?.toLowerCase().includes("flood")) ? "FLOODED" :
                    anomalyPriority === "P2" ? "ATTENTION" : "NORMAL";

                const memberObj: StructuralMember = {
                    id: String(c.id || qid),
                    label: qid,
                    code,
                    startNodeId: sNodeId,
                    endNodeId: fNodeId,
                    startX: sx,
                    startY: sy,
                    startZ: sz,
                    endX: ex,
                    endY: ey,
                    endZ: ez,
                    od,
                    wt,
                    length,
                    face: selectedFace,
                    elevationLevel: (sy + ey) / 2,
                    isLeg,
                    hasAnomaly,
                    anomalyPriority,
                    condition,
                    inspections: c.inspections || [],
                    anomalies: compAnomalies,
                    dbRecord: c,
                };

                if (isLeg) {
                    legMembers.push(memberObj);
                } else {
                    members.push(memberObj);
                }
            }
        });

        // Attach caisson/riser terminators (-TERM) to the bottom of their parent caisson/riser
        pendingTerminators.forEach(term => {
            const parent = risersAndCaissons.find(rc =>
                rc.label === term.parentQid ||
                rc.label.startsWith(term.parentQid) ||
                term.parentQid.startsWith(rc.label)
            ) || risersAndCaissons.find(rc => rc.code === term.code);

            if (parent) {
                const finalY = term.y !== null && isFinite(term.y) ? term.y : parent.bottomY;
                if (term.y !== null && isFinite(term.y)) {
                    parent.bottomY = Math.min(parent.bottomY, term.y);
                }
                parent.terminators.push({
                    id: term.id,
                    label: term.label,
                    y: finalY,
                    color: term.color,
                    member: term.member,
                });
            }
        });

        // 2. SYNTHETIC FALLBACK JACKET FRAMING ONLY IF NO DB MEMBERS AT ALL
        if (members.length === 0) {
            members.push(
                {
                    id: "LG-LEFT",
                    label: `LEG ${resolvedLeftLeg}`,
                    code: "LG",
                    startNodeId: resolvedLeftLeg,
                    endNodeId: `ML-${resolvedLeftLeg}`,
                    startX: -topHalfWidth * 0.85,
                    startY: 15.0,
                    startZ: 0,
                    endX: -bottomHalfWidth,
                    endY: -waterDepth,
                    endZ: 0,
                    od: 1200,
                    wt: 32,
                    length: Math.hypot(bottomHalfWidth - topHalfWidth * 0.85, waterDepth + 15),
                    face: selectedFace,
                    elevationLevel: 0,
                    isLeg: true,
                    condition: "NORMAL",
                },
                {
                    id: "LG-RIGHT",
                    label: `LEG ${resolvedRightLeg}`,
                    code: "LG",
                    startNodeId: resolvedRightLeg,
                    endNodeId: `ML-${resolvedRightLeg}`,
                    startX: topHalfWidth * 0.85,
                    startY: 15.0,
                    startZ: 0,
                    endX: bottomHalfWidth,
                    endY: -waterDepth,
                    endZ: 0,
                    od: 1200,
                    wt: 32,
                    length: Math.hypot(bottomHalfWidth - topHalfWidth * 0.85, waterDepth + 15),
                    face: selectedFace,
                    elevationLevel: 0,
                    isLeg: true,
                    condition: "NORMAL",
                }
            );

            const tiers = [15.0, 1.5, -15.0, -30.0, -45.0, -waterDepth];
            tiers.forEach((elv, i) => {
                if (i < tiers.length - 1) {
                    const nextElv = tiers[i + 1];
                    const halfW1 = topHalfWidth + (Math.abs(elv) * batterSlope);
                    const halfW2 = topHalfWidth + (Math.abs(nextElv) * batterSlope);

                    members.push({
                        id: `HM-${elv}`,
                        label: `HM EL ${elv.toFixed(1)}M`,
                        code: "HM",
                        startNodeId: `N-${i}A`,
                        endNodeId: `N-${i}B`,
                        startX: -halfW1,
                        startY: elv,
                        startZ: 0,
                        endX: halfW1,
                        endY: elv,
                        endZ: 0,
                        od: 610,
                        wt: 16,
                        length: halfW1 * 2,
                        face: selectedFace,
                        elevationLevel: elv,
                        isLeg: false,
                        condition: "NORMAL",
                    });

                    members.push(
                        {
                            id: `VDM-${elv}-1`,
                            label: `VDM EL ${elv.toFixed(0)}-${nextElv.toFixed(0)} A`,
                            code: "VDM",
                            startNodeId: `N-${i}A`,
                            endNodeId: `N-${i + 1}B`,
                            startX: -halfW1,
                            startY: elv,
                            startZ: 0,
                            endX: halfW2,
                            endY: nextElv,
                            endZ: 0,
                            od: 508,
                            wt: 14,
                            length: Math.hypot(halfW1 + halfW2, elv - nextElv),
                            face: selectedFace,
                            elevationLevel: (elv + nextElv) / 2,
                            isLeg: false,
                            condition: "NORMAL",
                        },
                        {
                            id: `VDM-${elv}-2`,
                            label: `VDM EL ${elv.toFixed(0)}-${nextElv.toFixed(0)} B`,
                            code: "VDM",
                            startNodeId: `N-${i}B`,
                            endNodeId: `N-${i + 1}A`,
                            startX: halfW1,
                            startY: elv,
                            startZ: 0,
                            endX: -halfW2,
                            endY: nextElv,
                            endZ: 0,
                            od: 508,
                            wt: 14,
                            length: Math.hypot(halfW1 + halfW2, elv - nextElv),
                            face: selectedFace,
                            elevationLevel: (elv + nextElv) / 2,
                            isLeg: false,
                            condition: "NORMAL",
                        }
                    );
                }
            });
        }

        // (Anomalies are pinned after anode placement so anode coordinates are finalized)

        // Place Face View anodes onto their exact parent member (including legs) using s_node/f_node, elevation, s_leg/f_leg, and dist/member.length
        const allFaceMembers = [...members, ...legMembers];
        if (allFaceMembers.length > 0 && anodes.length > 0) {
            const normNode = (n?: string) => (n || "").trim().toUpperCase().replace(/^N/, "");
            const snapToMember = (px: number, py: number, m: StructuralMember) => {
                const dx = m.endX - m.startX;
                const dy = m.endY - m.startY;
                const lenSq = dx * dx + dy * dy;
                if (lenSq < 1e-6) return { x: m.startX, y: m.startY, dist: Math.hypot(px - m.startX, py - m.startY) };
                const t = Math.max(0.08, Math.min(0.92, ((px - m.startX) * dx + (py - m.startY) * dy) / lenSq));
                const sx = m.startX + t * dx;
                const sy = m.startY + t * dy;
                return { x: sx, y: sy, dist: Math.hypot(px - sx, py - sy) };
            };

            const byMember = new Map<string, Array<{ anode: any; member: StructuralMember; reversed: boolean }>>();

            anodes.forEach((anode: any) => {
                const aS = normNode(anode.sNode);
                const aF = normNode(anode.fNode);
                let targetMember: StructuralMember | undefined;
                let reversed = false;

                // 1. Match by start node & end node
                if (aS && aF && aS !== aF) {
                    targetMember = allFaceMembers.find(m => {
                        const mS = normNode(m.startNodeId);
                        const mF = normNode(m.endNodeId);
                        if (mS === aS && mF === aF) { reversed = false; return true; }
                        if (mS === aF && mF === aS) { reversed = true; return true; }
                        return false;
                    });
                }

                // 2. Match by explicit parent member label (exact first, then partial)
                if (!targetMember && anode.memberId) {
                    const mid = String(anode.memberId).toUpperCase().trim();
                    targetMember =
                        allFaceMembers.find(m => m.label.toUpperCase().trim() === mid) ||
                        allFaceMembers.find(m => m.label.toUpperCase().includes(mid) || mid.includes(m.label.toUpperCase()));
                }

                // 3. Match by elevation span + s_leg / f_leg
                if (!targetMember && anode.elv !== undefined && (anode.sLeg || anode.fLeg)) {
                    const hasTwoLegs = Boolean(anode.sLeg && anode.fLeg && anode.sLeg !== anode.fLeg);
                    const matchesElvAndLegs = (m: StructuralMember) => {
                        const minY = Math.min(m.startY, m.endY) - 1.5;
                        const maxY = Math.max(m.startY, m.endY) + 1.5;
                        if (anode.elv < minY || anode.elv > maxY) return false;
                        const mMd = m.dbRecord?.metadata || {};
                        const mSLeg = String(mMd.s_leg || "").toUpperCase().trim();
                        const mFLeg = String(mMd.f_leg || "").toUpperCase().trim();
                        if (hasTwoLegs) {
                            if (mSLeg === anode.sLeg && mFLeg === anode.fLeg) { reversed = false; return true; }
                            if (mSLeg === anode.fLeg && mFLeg === anode.sLeg) { reversed = true; return true; }
                            return false;
                        }
                        const targetL = anode.sLeg || anode.fLeg;
                        return mSLeg === targetL || mFLeg === targetL;
                    };
                    targetMember = hasTwoLegs
                        ? allFaceMembers.find(matchesElvAndLegs)
                        : (legMembers.find(matchesElvAndLegs) || allFaceMembers.find(matchesElvAndLegs));
                }

                // 4. Fallback: nearest member within 3.5 units
                if (!targetMember) {
                    let bestDist = Infinity;
                    for (const m of allFaceMembers) {
                        const proj = snapToMember(anode.x, anode.y, m);
                        if (proj.dist < bestDist) {
                            bestDist = proj.dist;
                            if (bestDist <= 3.5) targetMember = m;
                        }
                    }
                }

                if (targetMember) {
                    const list = byMember.get(targetMember.id) || [];
                    list.push({ anode, member: targetMember, reversed });
                    byMember.set(targetMember.id, list);
                }
            });

            byMember.forEach((items) => {
                items.sort((a, b) => {
                    const dA = a.anode.dist ?? Number.POSITIVE_INFINITY;
                    const dB = b.anode.dist ?? Number.POSITIVE_INFINITY;
                    if (dA !== dB) return dA - dB;
                    return String(a.anode.label || "").localeCompare(String(b.anode.label || ""));
                });

                const count = items.length;
                const m = items[0].member;

                // Full-height leg spanning multiple bays: position each anode at its own elevation
                if (m.isLeg && Math.abs(m.startY - m.endY) > 25 && items.every(it => it.anode.elv !== undefined)) {
                    const dy = m.endY - m.startY;
                    items.forEach((item) => {
                        const t = Math.max(0.04, Math.min(0.96, (item.anode.elv - m.startY) / dy));
                        item.anode.x = m.startX + (m.endX - m.startX) * t;
                        item.anode.y = m.startY + dy * t;
                    });
                    return;
                }

                const totalLen = m.length > 0 ? m.length : Math.hypot(m.endX - m.startX, m.endY - m.startY);
                const distinctDists = new Set(items.map(it => it.anode.dist).filter((d: any) => d !== undefined && d > 0));
                const maxDist = distinctDists.size > 0 ? Math.max(...Array.from(distinctDists) as number[]) : 0;
                const distScale = maxDist > totalLen * 1.15 && maxDist > 100 && maxDist / 1000 <= totalLen * 1.15 ? 0.001 : 1;
                const useExplicitDist =
                    distinctDists.size === count &&
                    totalLen > 0 &&
                    maxDist * distScale <= totalLen * 1.15;

                items.forEach((item, idx) => {
                    let t = (idx + 1) / (count + 1);
                    if (useExplicitDist && item.anode.dist !== undefined) {
                        t = Math.max(0.06, Math.min(0.94, (item.anode.dist * distScale) / totalLen));
                    }
                    if (item.reversed) t = 1 - t;
                    item.anode.x = m.startX + (m.endX - m.startX) * t;
                    item.anode.y = m.startY + (m.endY - m.startY) * t;
                });
            });
        }

        // Ensure skirt piles (PL) on outer face legs sit outside the leg rather than inside the jacket
        if (selectedFace !== "ALL 3D WIREFRAME" && legMembers.length >= 2) {
            const getLegKey = (lm: StructuralMember) => {
                const mMd = lm.dbRecord?.metadata || {};
                const sL = String(mMd.s_leg || "").toUpperCase().trim();
                if (/^[A-Z]+\d+$/.test(sL)) return sL;
                const match = lm.label.toUpperCase().match(/\b([A-Z]+\d+)\b/);
                return match ? match[1] : `X-${Math.round((lm.startX + lm.endX) / 2)}`;
            };
            const legGroups = new Map<string, StructuralMember[]>();
            legMembers.forEach(lm => {
                const key = getLegKey(lm);
                const arr = legGroups.get(key) || [];
                arr.push(lm);
                legGroups.set(key, arr);
            });
            if (legGroups.size >= 2) {
                const sortedGroups = Array.from(legGroups.entries()).sort((a, b) => {
                    const avgXa = a[1].reduce((s, m) => s + m.startX + m.endX, 0) / (2 * a[1].length);
                    const avgXb = b[1].reduce((s, m) => s + m.startX + m.endX, 0) / (2 * b[1].length);
                    return avgXa - avgXb;
                });
                const leftKey = sortedGroups[0][0];
                const leftSegs = sortedGroups[0][1];
                const rightKey = sortedGroups[sortedGroups.length - 1][0];
                const rightSegs = sortedGroups[sortedGroups.length - 1][1];

                const interpLegX = (segs: StructuralMember[], y: number) => {
                    let best = segs[0];
                    let bestDist = Infinity;
                    for (const s of segs) {
                        const lo = Math.min(s.startY, s.endY);
                        const hi = Math.max(s.startY, s.endY);
                        const d = y >= lo && y <= hi ? 0 : Math.min(Math.abs(y - lo), Math.abs(y - hi));
                        if (d < bestDist) { bestDist = d; best = s; }
                    }
                    const dy = best.endY - best.startY;
                    if (Math.abs(dy) < 0.01) return (best.startX + best.endX) / 2;
                    const t = Math.max(0, Math.min(1, (y - best.startY) / dy));
                    return best.startX + (best.endX - best.startX) * t;
                };

                const mirroredNodeX = new Map<string, number>();
                const normN = (n?: string) => (n || "").trim().toUpperCase().replace(/^N/, "");

                members.forEach(m => {
                    const isPile = m.code === "PL" || m.code === "SP" || /PILE|SKIRT|^SP[-_\s]/i.test(m.label);
                    if (!isPile) return;

                    const mMd = m.dbRecord?.metadata || {};
                    const pLeg = String(mMd.s_leg || mMd.f_leg || mMd.leg || "").toUpperCase().trim();
                    const midY = (m.startY + m.endY) / 2;
                    const midX = (m.startX + m.endX) / 2;
                    const lX = interpLegX(leftSegs, midY);
                    const rX = interpLegX(rightSegs, midY);

                    let onLeft = false;
                    let onRight = false;
                    if (pLeg && pLeg === leftKey) {
                        onLeft = true;
                    } else if (pLeg && pLeg === rightKey) {
                        onRight = true;
                    } else if (Math.abs(midX - lX) <= Math.abs(midX - rX)) {
                        onLeft = true;
                    } else {
                        onRight = true;
                    }

                    const lSX = interpLegX(leftSegs, m.startY);
                    const lEX = interpLegX(leftSegs, m.endY);
                    const rSX = interpLegX(rightSegs, m.startY);
                    const rEX = interpLegX(rightSegs, m.endY);

                    if (onLeft && (m.startX >= lSX - 0.5 || m.endX >= lEX - 0.5)) {
                        const offS = Math.max(1.8, Math.abs(m.startX - lSX));
                        const offE = Math.max(1.8, Math.abs(m.endX - lEX));
                        const newSX = lSX - offS;
                        const newEX = lEX - offE;
                        m.startX = newSX;
                        m.endX = newEX;
                        if (m.startNodeId) mirroredNodeX.set(normN(m.startNodeId), newSX);
                        if (m.endNodeId) mirroredNodeX.set(normN(m.endNodeId), newEX);
                    } else if (onRight && (m.startX <= rSX + 0.5 || m.endX <= rEX + 0.5)) {
                        const offS = Math.max(1.8, Math.abs(m.startX - rSX));
                        const offE = Math.max(1.8, Math.abs(m.endX - rEX));
                        const newSX = rSX + offS;
                        const newEX = rEX + offE;
                        m.startX = newSX;
                        m.endX = newEX;
                        if (m.startNodeId) mirroredNodeX.set(normN(m.startNodeId), newSX);
                        if (m.endNodeId) mirroredNodeX.set(normN(m.endNodeId), newEX);
                    }
                });

                if (mirroredNodeX.size > 0) {
                    members.forEach(m => {
                        const sKey = normN(m.startNodeId);
                        const fKey = normN(m.endNodeId);
                        if (mirroredNodeX.has(sKey)) m.startX = mirroredNodeX.get(sKey)!;
                        if (mirroredNodeX.has(fKey)) m.endX = mirroredNodeX.get(fKey)!;
                    });
                    nodesMap.forEach((node, key) => {
                        const nKey = normN(key);
                        if (mirroredNodeX.has(nKey)) {
                            node.x = mirroredNodeX.get(nKey)!;
                        }
                    });
                }
            }
        }

        // 3. PIN ACTUAL ANOMALIES TO THE 2D STRUCTURE (Members, Legs, Risers/Caissons/J-Tubes/I-Tubes, Clamps, Anodes)
        const allPinMembers: StructuralMember[] = [
            ...members,
            ...legMembers,
            ...risersAndCaissons.map(rc => rc.member),
        ];

        const resolveInspectionElevation = (a: any): number | null => {
            if (a.elevation !== undefined && a.elevation !== null && String(a.elevation).trim() !== "") {
                const v = sanitizeElevation(a.elevation);
                if (isFinite(v)) return v;
            }
            const insps: any[] = a.sourceComp?.inspections || [];
            const anomInsp = insps.find((i: any) => i.has_anomaly && i.elevation !== undefined && i.elevation !== null)
                || insps.find((i: any) => i.elevation !== undefined && i.elevation !== null);
            if (anomInsp) {
                const v = sanitizeElevation(anomInsp.elevation);
                if (isFinite(v)) return v;
            }
            return null;
        };

        allPlatformAnomalies.forEach((a: any) => {
            const qid = (a.component_qid || a.component_name || "").toUpperCase().trim();
            const cid = Number(a.component_id);

            const targetMember =
                allPinMembers.find(m => cid && m.id === String(cid)) ||
                allPinMembers.find(m => qid && m.label.toUpperCase().trim() === qid) ||
                allPinMembers.find(m => qid && (m.label.toUpperCase().includes(qid) || qid.includes(m.label.toUpperCase())));

            const targetAnode = !targetMember
                ? (anodes.find(an => cid && an.id === String(cid)) ||
                   anodes.find(an => qid && an.label.toUpperCase().trim() === qid) ||
                   anodes.find(an => qid && (an.label.toUpperCase().includes(qid) || qid.includes(an.label.toUpperCase()))))
                : undefined;

            const targetClamp = !targetMember && !targetAnode
                ? (clamps.find(cl => cid && cl.id === String(cid)) ||
                   clamps.find(cl => qid && cl.label.toUpperCase().trim() === qid))
                : undefined;

            let pinX = 0;
            const inspElv = resolveInspectionElevation(a);
            let pinY = inspElv !== null ? inspElv : sanitizeElevation(a.elevation);

            if (targetMember) {
                const minY = Math.min(targetMember.startY, targetMember.endY);
                const maxY = Math.max(targetMember.startY, targetMember.endY);
                const dy = targetMember.endY - targetMember.startY;
                if (inspElv !== null && Math.abs(dy) > 0.5) {
                    const clampedY = Math.max(minY, Math.min(maxY, inspElv));
                    const t = (clampedY - targetMember.startY) / dy;
                    pinX = targetMember.startX + (targetMember.endX - targetMember.startX) * t;
                    pinY = clampedY;
                } else {
                    pinX = (targetMember.startX + targetMember.endX) / 2;
                    pinY = (targetMember.startY + targetMember.endY) / 2;
                }
            } else if (targetAnode) {
                pinX = targetAnode.x;
                pinY = targetAnode.y;
            } else if (targetClamp) {
                pinX = targetClamp.x;
                pinY = targetClamp.y;
            } else {
                const belongsToFace = checkComponentOnFace(a, selectedFace, strFaces);
                if (!belongsToFace && selectedFace !== "ALL 3D WIREFRAME") return;

                pinY = inspElv !== null ? inspElv : (pinY || -15.0);
                pinX = 0;
            }

            const priority: "P1" | "P2" | "P3" | "OBSERVATION" =
                a.priority === "P1" ? "P1" :
                a.priority === "P2" ? "P2" :
                a.priority === "P3" ? "P3" : "OBSERVATION";

            anomalies.push({
                id: String(a.anomaly_id || a.id || a.display_ref_no),
                refNo: a.display_ref_no || a.anomaly_ref_no || `ANO-${structureName}-${a.anomaly_id || "001"}`,
                componentId: String(a.component_id || targetMember?.id || targetAnode?.id || targetClamp?.id || "COMP"),
                componentName: a.component_qid || targetMember?.label || targetAnode?.label || targetClamp?.label || "Structural Member",
                face: selectedFace,
                elevation: pinY,
                x: pinX,
                y: pinY,
                priority,
                defectType: a.defect_type || a.category || "Inspection Defect",
                description: a.description || a.defect_description || "Inspection finding logged during campaign.",
                dimensions: a.dimensions || a.defect_size || "N/A",
                mitigationPlan: a.recommended_action || a.mitigation_plan || "Integrity review scheduled.",
                status: a.status || "OPEN",
                inspectionDate: a.inspection_date ? new Date(a.inspection_date).toLocaleDateString("en-GB") : "RECENT",
                jobpackName: a.jobpack_name || "Integrity Campaign",
            });
        });

        // 4. SORT ELEVATIONS AND FILTER COLLIDING LABELS
        const sortedElevations = Array.from(rawElvNumbers)
            .filter(v => isFinite(v))
            .sort((a, b) => b - a)
            .map(elv => {
                const isMain = mainElvSet.has(Number(elv.toFixed(2))) || Math.abs(elv) < 0.01 || elv === 15.0 || elv <= -waterDepth;
                return {
                    elv,
                    isMain,
                    name: elv === 15.0 ? "TOPSIDE DECK (+15M)" :
                          Math.abs(elv) < 0.01 ? "MSL (WATERLINE)" :
                          elv === -3.0 ? "SPLASH ZONE (SZ)" :
                          elv <= -waterDepth ? `SEABED MUDLINE (-${waterDepth.toFixed(1)}M)` :
                          `EL ${elv >= 0 ? `(+) ${elv.toFixed(1)}M` : `(-) ${Math.abs(elv).toFixed(1)}M`}`,
                };
            });

        const filteredElevations: Array<{ elv: number; isMain: boolean; name: string }> = [];
        let lastElv: number | null = null;
        sortedElevations.forEach(e => {
            const isCritical = e.elv === 15.0 || Math.abs(e.elv) < 0.01 || e.elv === -3.0 || e.elv <= -waterDepth;
            if (isCritical || lastElv === null || Math.abs(lastElv - e.elv) >= 3.0) {
                filteredElevations.push(e);
                lastElv = e.elv;
            }
        });

        const nodes = Array.from(nodesMap.values());

        // ─── DERIVE LEG COLUMNS & LABELS FROM FACE + VERTICAL COLUMN MEMBERS ───
        const extractLegCode = (m: StructuralMember): string | null => {
            const md = m.dbRecord?.metadata || {};
            const sLeg = String(md.s_leg || "").trim().toUpperCase();
            const fLeg = String(md.f_leg || "").trim().toUpperCase();
            if (sLeg && /^[A-Z]+\d+$/.test(sLeg)) return sLeg;
            if (fLeg && /^[A-Z]+\d+$/.test(fLeg)) return fLeg;
            const lbl = (m.label || "").toUpperCase();
            const stripped = lbl.replace(/^(?:LEG|LG)[\-\s_]*/i, "");
            const match = stripped.match(/^([A-Z]+\d+)\b/) || lbl.match(/\b([A-Z]+\d+)\b/);
            if (match && !match[1].startsWith("LG")) return match[1];
            return null;
        };

        // Use vertical/battered structural column segments (or legMembers if no column members) to locate leg X positions
        const colSourceMembers = (() => {
            const verticalCols = members.filter(m => {
                const dx = Math.abs(m.startX - m.endX);
                const dy = Math.abs(m.startY - m.endY);
                return dy >= 2.0 && dx <= dy * 0.45;
            });
            if (verticalCols.length > 0) return verticalCols;
            return legMembers;
        })();

        const legSegs = colSourceMembers
            .map(m => {
                const startIsTop = m.startY >= m.endY;
                return {
                    topX: startIsTop ? m.startX : m.endX,
                    topY: startIsTop ? m.startY : m.endY,
                    bottomX: startIsTop ? m.endX : m.startX,
                    bottomY: startIsTop ? m.endY : m.startY,
                    legCode: extractLegCode(m),
                };
            })
            .sort((a, b) => b.topY - a.topY || a.topX - b.topX);

        let rawLegCols: Array<{ topX: number; topY: number; minY: number; lastBottomX: number; legCode: string | null }> = [];
        legSegs.forEach(seg => {
            // Cluster strictly by spatial X proximity so separate columns are never merged by a shared legCode
            const existing = rawLegCols.find(col =>
                Math.abs(col.topX - seg.topX) <= 1.5 ||
                Math.abs(col.lastBottomX - seg.topX) <= 1.5
            );
            if (existing) {
                existing.lastBottomX = seg.bottomX;
                existing.minY = Math.min(existing.minY, seg.bottomY);
                if (!existing.legCode && seg.legCode) existing.legCode = seg.legCode;
                if (seg.topY > existing.topY) {
                    existing.topY = seg.topY;
                    existing.topX = seg.topX;
                }
            } else {
                rawLegCols.push({
                    topX: seg.topX,
                    topY: seg.topY,
                    minY: seg.bottomY,
                    lastBottomX: seg.bottomX,
                    legCode: seg.legCode,
                });
            }
        });

        // Filter out short interior vertical braces (VM) so only true full-height jacket leg columns remain
        if (rawLegCols.length > 2) {
            const maxColTopY = Math.max(...rawLegCols.map(c => c.topY));
            const minColBotY = Math.min(...rawLegCols.map(c => c.minY));
            const fullHeight = Math.max(1, maxColTopY - minColBotY);
            const fullCols = rawLegCols.filter(c => c.topY >= maxColTopY - 3.5 && (c.topY - c.minY) >= fullHeight * 0.45);
            if (fullCols.length >= 2) {
                rawLegCols = fullCols;
            }
        }

        rawLegCols.sort((a, b) => a.topX - b.topX);

        // For numbered transverse rows (e.g. ROW 1, ROW 2, ROW 3, ROW 4), keep only the 2 outer legs (leftmost & rightmost)
        const isNumberedFace = /^(?:ROW|FACE)?\s*\d+$/i.test(cleanSelected);
        if (isNumberedFace && rawLegCols.length > 2) {
            rawLegCols = [rawLegCols[0], rawLegCols[rawLegCols.length - 1]];
        }

        const buildExpectedLegNames = (count: number): string[] => {
            if (count <= 0) return [];
            const fromMatch = resolvedLeftLeg.match(/^([A-Z]+)(\d+)$/);
            const toMatch = resolvedRightLeg.match(/^([A-Z]+)(\d+)$/);

            if (fromMatch && toMatch) {
                const [, fChar, fNumStr] = fromMatch;
                const [, tChar, tNumStr] = toMatch;
                const fNum = Number(fNumStr);
                const tNum = Number(tNumStr);

                // Same row letter, varying number (e.g. A1 -> A4)
                if (fChar === tChar) {
                    const step = fNum <= tNum ? 1 : -1;
                    return Array.from({ length: count }, (_, i) => `${fChar}${fNum + i * step}`);
                }
                // Same column number, varying letter (e.g. A1 -> B1)
                if (fNum === tNum && fChar.length === 1 && tChar.length === 1) {
                    const fCode = fChar.charCodeAt(0);
                    const tCode = tChar.charCodeAt(0);
                    const step = fCode <= tCode ? 1 : -1;
                    return Array.from({ length: count }, (_, i) => `${String.fromCharCode(fCode + i * step)}${fNum}`);
                }
            }

            const faceToken = cleanSelected.replace(/^ROW\s*|^FACE\s*/i, "").trim();
            if (/^[A-Z]+$/.test(faceToken) && faceToken !== "ALL 3D WIREFRAME") {
                return Array.from({ length: count }, (_, i) => `${faceToken}${i + 1}`);
            }
            if (/^\d+$/.test(faceToken)) {
                return Array.from({ length: count }, (_, i) => `${String.fromCharCode(65 + i)}${faceToken}`);
            }
            return Array.from({ length: count }, (_, i) => `L${i + 1}`);
        };

        const expectedLegNames = buildExpectedLegNames(rawLegCols.length);
        const faceToken = cleanSelected.replace(/^ROW\s*|^FACE\s*/i, "").trim();
        const isLegValidForFace = (code: string | null): boolean => {
            if (!code) return false;
            if (cleanSelected === "ALL" || cleanSelected === "ALL 3D WIREFRAME") return true;
            if (/^[A-Z]+$/.test(faceToken)) return code.startsWith(faceToken);
            if (/^\d+$/.test(faceToken)) return code.endsWith(faceToken);
            return true;
        };

        const findLegMemberForLabel = (label: string, idx: number, topX: number, topY: number): StructuralMember => {
            const matched = legMembers.find(lm => {
                const lmCode = extractLegCode(lm);
                return lmCode === label || lm.label.includes(label);
            }) || legMembers[idx];

            if (matched) {
                return matched;
            }
            return {
                id: `LEG-COL-${label}`,
                label: `LEG ${label}`,
                code: "LG",
                startNodeId: label,
                endNodeId: `ML-${label}`,
                startX: topX,
                startY: topY,
                startZ: 0,
                endX: topX,
                endY: -waterDepth,
                endZ: 0,
                od: 1200,
                wt: 32,
                length: topY + waterDepth,
                face: selectedFace,
                elevationLevel: (topY - waterDepth) / 2,
                isLeg: true,
                condition: "NORMAL",
            };
        };

        const legColumns = rawLegCols.length > 0
            ? rawLegCols.map((col, idx) => {
                const label = (isLegValidForFace(col.legCode) ? col.legCode : null) || expectedLegNames[idx] || `L${idx + 1}`;
                return {
                    label,
                    topX: col.topX,
                    topY: col.topY,
                    member: findLegMemberForLabel(label, idx, col.topX, col.topY),
                };
            })
            : [
                { label: resolvedLeftLeg, topX: -topHalfWidth * 0.85, topY: 15.0, member: findLegMemberForLabel(resolvedLeftLeg, 0, -topHalfWidth * 0.85, 15.0) },
                { label: resolvedRightLeg, topX: topHalfWidth * 0.85, topY: 15.0, member: findLegMemberForLabel(resolvedRightLeg, 1, topHalfWidth * 0.85, 15.0) },
            ];

        const deckMinX = legColumns.length > 0
            ? Math.min(...legColumns.map(l => l.topX), -topHalfWidth * 0.9) - 1.5
            : -topHalfWidth * 0.9;
        const deckMaxX = legColumns.length > 0
            ? Math.max(...legColumns.map(l => l.topX), topHalfWidth * 0.9) + 1.5
            : topHalfWidth * 0.9;

        return {
            members,
            nodes,
            anodes,
            clamps,
            risersAndCaissons,
            anomalies,
            elevations: filteredElevations,
            allPlatformAnomalies,
            topHalfWidth,
            bottomHalfWidth,
            deckMinX,
            deckMaxX,
            legColumns,
            colLeftLabel: legColumns[0]?.label || resolvedLeftLeg,
            colRightLabel: legColumns[legColumns.length - 1]?.label || resolvedRightLeg,
        };
    }, [
        rawComponents,
        webapp3dData,
        strFaces,
        strElevations,
        directAnomalies,
        activeSummary,
        selectedFace,
        waterDepth,
        structureName,
        includeRectifiedAnomalies,
    ]);

    // ─── FILTER MEMBERS, NODES, APPURTENANCES BY PHASE ───
    const filteredModel = useMemo(() => {
        let { nodes, members, anodes, clamps, risersAndCaissons, anomalies, elevations, allPlatformAnomalies, topHalfWidth, bottomHalfWidth, deckMinX, deckMaxX, legColumns, colLeftLabel, colRightLabel } = projectedStructure;

        if (selectedPhase === "PHASE_1") {
            // Topside & Splash Zone: +15m down to -5m
            nodes = nodes.filter(n => n.y >= -5.0);
            members = members.filter(m => Math.max(m.startY, m.endY) >= -5.0);
            anodes = anodes.filter(a => a.y >= -5.0);
            clamps = clamps.filter(c => c.y >= -5.0);
            anomalies = anomalies.filter(a => a.elevation >= -5.0);
        } else if (selectedPhase === "PHASE_2") {
            // Mid-Depth Subsea: -5m down to -40m
            nodes = nodes.filter(n => n.y <= 0 && n.y >= -40.0);
            members = members.filter(m => (m.startY <= 0 && m.startY >= -40.0) || (m.endY <= 0 && m.endY >= -40.0));
            anodes = anodes.filter(a => a.y <= 0 && a.y >= -40.0);
            clamps = clamps.filter(c => c.y <= 0 && c.y >= -40.0);
            anomalies = anomalies.filter(a => a.elevation <= 0 && a.elevation >= -40.0);
        } else if (selectedPhase === "PHASE_3") {
            // Deepwater & Mudline: -35m down to mudline
            nodes = nodes.filter(n => n.y <= -35.0);
            members = members.filter(m => Math.min(m.startY, m.endY) <= -35.0);
            anodes = anodes.filter(a => a.y <= -35.0);
            clamps = clamps.filter(c => c.y <= -35.0);
            anomalies = anomalies.filter(a => a.elevation <= -35.0);
        }

        return {
            nodes,
            members,
            anodes,
            clamps,
            risersAndCaissons,
            anomalies,
            elevations,
            allPlatformAnomalies,
            topHalfWidth,
            bottomHalfWidth,
            deckMinX,
            deckMaxX,
            legColumns,
            colLeftLabel,
            colRightLabel,
        };
    }, [projectedStructure, selectedPhase]);

    // ─── MAIN ELEVATION OPTIONS & PLAN VIEW DATA ───
    const mainElevationOptions = useMemo(() => {
        const set = new Set<number>();
        if (Array.isArray(strElevations) && strElevations.length > 0) {
            strElevations.forEach((e: any) => {
                const v = typeof e === "number" ? sanitizeElevation(e) : sanitizeElevation(e?.elv);
                if (isFinite(v)) set.add(Number(v.toFixed(2)));
            });
        } else {
            projectedStructure.elevations.filter(e => e.isMain).forEach(e => set.add(Number(e.elv.toFixed(2))));
        }
        return Array.from(set).sort((a, b) => b - a);
    }, [strElevations, projectedStructure.elevations]);

    useEffect(() => {
        if (mainElevationOptions.length > 0 && !mainElevationOptions.some(e => Math.abs(e - selectedElevation) < 0.05)) {
            setSelectedElevation(mainElevationOptions[0]);
        }
    }, [mainElevationOptions, selectedElevation]);

    const planViewData = useMemo(() => {
        if (viewMode !== "elevation") return null;

        const w3dMapByCompId = new Map<number, any>();
        const w3dMapByQId = new Map<string, any>();
        const w3dComponents: any[] = webapp3dData?.components || [];
        const foundationMembers: any[] = webapp3dData?.foundationMembers || [];

        const getVec = (item: any, isEnd: boolean = false): number[] => {
            const parseVec = (v: any) => {
                if (Array.isArray(v) && v.length >= 3) return [Number(v[0]), Number(v[1]), Number(v[2])];
                if (v && v.x !== undefined && v.y !== undefined && v.z !== undefined) return [Number(v.x), Number(v.y), Number(v.z)];
                return null;
            };
            if (isEnd) {
                const end = parseVec(item.end);
                if (end) return end;
                if (item.end_x !== undefined && item.end_y !== undefined && item.end_z !== undefined) return [Number(item.end_x), Number(item.end_y), Number(item.end_z)];
            } else {
                const start = parseVec(item.start);
                if (start) return start;
                if (item.start_x !== undefined && item.start_y !== undefined && item.start_z !== undefined) return [Number(item.start_x), Number(item.start_y), Number(item.start_z)];
            }
            return [0, 0, 0];
        };

        w3dComponents.forEach((w: any) => {
            const cid = Number(w.component_id || w.comp_id || w.custom_props?.comp_id || w.component?.id || w.id);
            if (cid && !isNaN(cid)) w3dMapByCompId.set(cid, w);
            const qid = String(w.q_id || w.custom_props?.q_id || w.component?.q_id || w.label || "").toUpperCase().trim();
            if (qid) w3dMapByQId.set(qid, w);
        });

        const tol = 1.6;
        const planMembers: StructuralMember[] = [];
        const planNodes = new Map<string, StructuralNode>();
        const planAnodes: Array<StructuralAnode & { angleDeg?: number }> = [];
        const planAnomalies: StructuralAnomaly[] = [];
        const planLegs: Array<{ label: string; x: number; z: number; member?: StructuralMember }> = [];
        const planRisers: Array<{ id: string; label: string; code: string; x: number; z: number; color: string; member: StructuralMember }> = [];
        const planConductors: Array<{ id: string; label: string; x: number; z: number; member: StructuralMember }> = [];
        const conductorRawList: any[] = [];
        const cgfRawList: any[] = [];

        // Extract leg cross-sections at selectedElevation from foundationMembers
        foundationMembers.forEach((fm: any) => {
            const fmId = String(fm.id || "").toUpperCase();
            if (!fmId.startsWith("LEG-")) return;
            const s = getVec(fm, false);
            const e = getVec(fm, true);
            const dy = e[1] - s[1];
            const t = Math.abs(dy) > 0.01 ? Math.max(0, Math.min(1, (selectedElevation - s[1]) / dy)) : 0;
            const lx = s[0] + (e[0] - s[0]) * t;
            const lz = s[2] + (e[2] - s[2]) * t;
            const rawLbl = String(fm.label || fmId.replace("LEG-", "")).toUpperCase().trim();
            const label = rawLbl.replace(/^LEG[\-\s_]*/i, "");
            planLegs.push({ label, x: lx, z: lz });
        });

        rawComponents.forEach((c: any) => {
            const cid = Number(c.id);
            const qid = String(c.q_id || c.name || "").toUpperCase().trim();
            const code = (c.code || "").toUpperCase().trim();
            const md = c.metadata || {};
            const w3d = w3dMapByCompId.get(cid) || w3dMapByQId.get(qid);
            const w3dS = w3d ? getVec(w3d, false) : null;
            const w3dE = w3d ? getVec(w3d, true) : null;

            const elv1 = sanitizeElevation(md.elv_1 ?? md.elevation1 ?? w3dS?.[1] ?? 0);
            const elv2 = sanitizeElevation(md.elv_2 ?? md.elevation2 ?? w3dE?.[1] ?? elv1);

            if (code === "LG" || qid.startsWith("LG") || qid.startsWith("LEG")) {
                const legMatch = planLegs.find(l => qid.includes(l.label) || String(md.s_leg || "").toUpperCase() === l.label);
                if (legMatch && !legMatch.member) {
                    legMatch.member = {
                        id: String(c.id || qid),
                        label: qid,
                        code,
                        startNodeId: md.s_node || legMatch.label,
                        endNodeId: md.f_node || `ML-${legMatch.label}`,
                        startX: legMatch.x,
                        startY: selectedElevation,
                        startZ: legMatch.z,
                        endX: legMatch.x,
                        endY: selectedElevation,
                        endZ: legMatch.z,
                        od: Number(md.od || md.diameter || md.outer_diameter || md.additionalInfo?.od || 1200),
                        wt: Number(md.wt || md.wall_thk || md.wall_thickness || md.nominal_wt || md.nominal_thickness || md.nominal_wall_thickness || md.additionalInfo?.wall_thk || md.additionalInfo?.wt || 32),
                        length: Number(md.dist || 12),
                        face: md.face || "PLAN",
                        elevationLevel: selectedElevation,
                        isLeg: true,
                        condition: (c.anomalies?.length > 0) ? "ATTENTION" : "NORMAL",
                        inspections: c.inspections || [],
                        anomalies: c.anomalies || [],
                        dbRecord: c,
                    };
                }
                return;
            }

            // Skip clamps/supports so they don't render as riser/caisson pipes
            if (code === "CL" || code === "RC" || qid.includes("CLP") || qid.includes("SUPP") || qid.includes("CLAMP")) {
                return;
            }

            if (code === "CF" || code === "CG" || code === "CB" || qid.includes("CGF") || qid.includes("GUIDE")) {
                cgfRawList.push(c);
                return;
            }

            if (code === "CD" || qid.startsWith("CD-") || qid.startsWith("CD ") || qid.startsWith("COND") || qid.includes("CONDUCTOR")) {
                conductorRawList.push(c);
                return;
            }

            if (code === "RS" || code === "CS" || qid.startsWith("RS-") || qid.startsWith("CS-")) {
                if (qid.endsWith("-TERM") || /\bTERM\b/.test(qid)) return;
                if (w3d) {
                    const s = getVec(w3d, false);
                    const e = getVec(w3d, true);
                    const minY = Math.min(s[1], e[1]);
                    const maxY = Math.max(s[1], e[1]);
                    const dy = e[1] - s[1];
                    const t = Math.abs(dy) > 0.01 ? Math.max(0, Math.min(1, (selectedElevation - s[1]) / dy)) : 0;
                    const rx = s[0] + (e[0] - s[0]) * t;
                    const rz = s[2] + (e[2] - s[2]) * t;
                    if (selectedElevation <= maxY + tol && selectedElevation >= minY - tol) {
                        const rcColor = code === "RS" ? "#10b981" : "#a855f7";
                        planRisers.push({
                            id: String(c.id || qid),
                            label: qid,
                            code,
                            x: rx,
                            z: rz,
                            color: rcColor,
                            member: {
                                id: String(c.id || qid),
                                label: qid,
                                code,
                                startNodeId: md.s_node || "TOPSIDE",
                                endNodeId: md.f_node || "MUDLINE",
                                startX: rx,
                                startY: selectedElevation,
                                startZ: rz,
                                endX: rx,
                                endY: selectedElevation,
                                endZ: rz,
                                od: Number(md.od || md.diameter || md.outer_diameter || md.additionalInfo?.od || 324),
                                wt: Number(md.wt || md.wall_thk || md.wall_thickness || md.nominal_wt || md.nominal_thickness || md.nominal_wall_thickness || md.additionalInfo?.wall_thk || md.additionalInfo?.wt || 12),
                                length: Math.abs(maxY - minY),
                                face: md.face || "PLAN",
                                elevationLevel: selectedElevation,
                                isLeg: false,
                                condition: c.anomalies?.length > 0 ? "ATTENTION" : "NORMAL",
                                inspections: c.inspections || [],
                                anomalies: c.anomalies || [],
                                dbRecord: c,
                            },
                        });
                    }
                }
                return;
            }

            if (code === "AN" || qid.startsWith("BAN") || qid.startsWith("AN")) {
                const anY = w3d ? Number(getVec(w3d, false)[1]) : elv1;
                const spansAwayFromElv = isFinite(elv1) && isFinite(elv2) && Math.abs(elv2 - elv1) > tol && (Math.abs(elv1 - selectedElevation) > tol || Math.abs(elv2 - selectedElevation) > tol);
                const isAtSelectedElv = !spansAwayFromElv && (Math.abs(elv1 - selectedElevation) <= tol || Math.abs(anY - selectedElevation) <= tol);
                if (isAtSelectedElv && w3d) {
                    const s = getVec(w3d, false);
                    const rawDist = parseFloat(md.dist ?? md.distance ?? md.dist_from_s_node ?? "");
                    planAnodes.push({
                        id: String(c.id || qid),
                        label: qid,
                        memberId: String(md.s_member || md.associated_member || md.parent_qid || ""),
                        x: s[0],
                        y: s[2],
                        z: selectedElevation,
                        depletionPct: 20,
                        condition: "GOOD",
                        potentialMv: -950,
                        status: "PROTECTED",
                        type: md.type || "ALUMINUM",
                        inspections: c.inspections || [],
                        sNode: String(md.s_node || md.start_node || "").trim().toUpperCase(),
                        fNode: String(md.f_node || md.end_node || "").trim().toUpperCase(),
                        sLeg: String(md.s_leg || md.leg || "").trim().toUpperCase(),
                        fLeg: String(md.f_leg || "").trim().toUpperCase(),
                        dist: !isNaN(rawDist) && rawDist >= 0 ? rawDist : undefined,
                    } as any);
                }
                return;
            }

            const isHorizMember = code === "HM" || code === "HD" || code === "BR" || code === "DK" || qid.startsWith("HM") || qid.startsWith("HOM") || qid.startsWith("HDM");
            if (isHorizMember && w3d) {
                const s = getVec(w3d, false);
                const e = getVec(w3d, true);
                if (Math.abs(s[1] - selectedElevation) <= tol && Math.abs(e[1] - selectedElevation) <= tol) {
                    const rawCompAnoms: any[] = c.anomalies || [];
                    const compAnomalies = includeRectifiedAnomalies
                        ? rawCompAnoms
                        : rawCompAnoms.filter((a: any) => {
                            if (a?.rectified === true || a?.is_rectified === true) return false;
                            const st = String(a?.status || a?.anomaly_status || "").toUpperCase().trim();
                            return st !== "RECTIFIED" && st !== "CLOSED" && st !== "RESOLVED";
                        });
                    const hasAnomaly = compAnomalies.length > 0;
                    const anomalyPriority: "P1" | "P2" | "P3" | "OBSERVATION" | undefined = hasAnomaly
                        ? (compAnomalies.some((a: any) => a.priority === "P1") ? "P1" : compAnomalies.some((a: any) => a.priority === "P2") ? "P2" : "P3")
                        : undefined;
                    const condition: "NORMAL" | "ATTENTION" | "CRITICAL" | "FLOODED" =
                        anomalyPriority === "P1" ? "CRITICAL" : anomalyPriority === "P2" ? "ATTENTION" : "NORMAL";

                    const sNodeId = md.s_node || `N-${s[0].toFixed(0)}-${s[2].toFixed(0)}`;
                    const fNodeId = md.f_node || `N-${e[0].toFixed(0)}-${e[2].toFixed(0)}`;
                    if (!planNodes.has(sNodeId)) {
                        planNodes.set(sNodeId, { id: sNodeId, label: sNodeId, x: s[0], y: s[2], z: selectedElevation, elevation: selectedElevation, connectedMembers: [qid], hasAnomaly });
                    }
                    if (!planNodes.has(fNodeId)) {
                        planNodes.set(fNodeId, { id: fNodeId, label: fNodeId, x: e[0], y: e[2], z: selectedElevation, elevation: selectedElevation, connectedMembers: [qid], hasAnomaly });
                    }

                    planMembers.push({
                        id: String(c.id || qid),
                        label: qid,
                        code,
                        startNodeId: sNodeId,
                        endNodeId: fNodeId,
                        startX: s[0],
                        startY: s[2],
                        startZ: selectedElevation,
                        endX: e[0],
                        endY: e[2],
                        endZ: selectedElevation,
                        od: Number(md.od || md.diameter || md.outer_diameter || md.additionalInfo?.od || 610),
                        wt: Number(md.wt || md.wall_thk || md.wall_thickness || md.nominal_wt || md.nominal_thickness || md.nominal_wall_thickness || md.additionalInfo?.wall_thk || md.additionalInfo?.wt || 16),
                        length: Math.hypot(e[0] - s[0], e[2] - s[2]) || Number(md.dist || 10),
                        face: md.face || "PLAN",
                        elevationLevel: selectedElevation,
                        isLeg: false,
                        hasAnomaly,
                        anomalyPriority,
                        condition,
                        inspections: c.inspections || [],
                        anomalies: compAnomalies,
                        dbRecord: c,
                    });

                    if (hasAnomaly) {
                        compAnomalies.forEach((aItem: any, aIdx: number) => {
                            const prio: "P1" | "P2" | "P3" | "OBSERVATION" =
                                aItem.priority === "P1" ? "P1" :
                                aItem.priority === "P2" ? "P2" :
                                aItem.priority === "P3" ? "P3" : "OBSERVATION";
                            const t = compAnomalies.length === 1 ? 0.5 : 0.25 + (aIdx / (compAnomalies.length - 1)) * 0.5;
                            planAnomalies.push({
                                id: String(aItem.anomaly_id || aItem.id || `ANOM-${c.id}-${aIdx}`),
                                refNo: aItem.display_ref_no || `ANM-${c.id}-${aIdx + 1}`,
                                componentId: qid,
                                componentName: aItem.component_qid || qid || "Structural Member",
                                face: aItem.face || md.face || "PLAN",
                                priority: prio,
                                defectType: aItem.defect_type || aItem.category || "ANOMALY",
                                description: aItem.description || "Structural anomaly",
                                x: s[0] + (e[0] - s[0]) * t,
                                y: s[2] + (e[2] - s[2]) * t,
                                elevation: selectedElevation,
                                mitigationPlan: aItem.recommended_action || aItem.mitigation_plan || "Integrity review scheduled.",
                                status: aItem.status || "OPEN",
                                inspectionDate: aItem.inspection_date ? new Date(aItem.inspection_date).toLocaleDateString("en-GB") : "RECENT",
                            });
                        });
                    }
                }
            }
        });

        // Resolve Conductors at selectedElevation using associated CGF / Conductor Guide (diagonal midpoint) first, then w3d segments
        const lookupPlanNode = (nodeName: any): StructuralNode | undefined => {
            if (!nodeName) return undefined;
            const norm = String(nodeName).trim().toUpperCase();
            if (planNodes.has(norm)) return planNodes.get(norm);
            const bare = norm.replace(/^N/, "");
            if (planNodes.has(bare)) return planNodes.get(bare);
            if (planNodes.has(`N${bare}`)) return planNodes.get(`N${bare}`);
            return undefined;
        };

        const extractIdx = (str: string): string | null => {
            const m = str.match(/(?:CGF|CF|CG|CB|COND|CONDUCTOR|CD)[-_ ]*0*(\d+)/i);
            if (m) return m[1];
            const parts = str.match(/\d+/g);
            return parts && parts.length > 0 ? String(Number(parts[parts.length - 1])) : null;
        };

        const cgfAtElv: Array<{
            qid: string;
            parentCompId: number | null;
            parentQid: string;
            idx: string | null;
            midX: number;
            midZ: number;
        }> = [];

        cgfRawList.forEach((cgf: any) => {
            const cgfMd = cgf.metadata || {};
            const cgfCid = Number(cgf.id);
            const cgfQid = String(cgf.q_id || cgf.name || "").toUpperCase().trim();
            const cgfW3d = w3dMapByCompId.get(cgfCid) || w3dMapByQId.get(cgfQid);

            const elv1 = sanitizeElevation(cgfMd.elv_1 ?? cgfMd.elevation1 ?? cgfW3d?.start_y ?? NaN);
            const elv2 = sanitizeElevation(cgfMd.elv_2 ?? cgfMd.elevation2 ?? cgfW3d?.end_y ?? elv1);
            const sNode = lookupPlanNode(cgfMd.s_node || cgfMd.start_node);
            const fNode = lookupPlanNode(cgfMd.f_node || cgfMd.end_node);

            const elvMatches =
                (isFinite(elv1) && Math.abs(elv1 - selectedElevation) <= tol) ||
                (isFinite(elv2) && Math.abs(elv2 - selectedElevation) <= tol) ||
                (!isFinite(elv1) && sNode !== undefined && fNode !== undefined);

            if (!elvMatches) return;

            let midX: number | null = null;
            let midZ: number | null = null;

            if (sNode && fNode) {
                midX = (sNode.x + fNode.x) / 2;
                midZ = (sNode.y + fNode.y) / 2;
            } else if (cgfW3d) {
                const gs = getVec(cgfW3d, false);
                const ge = getVec(cgfW3d, true);
                midX = (gs[0] + ge[0]) / 2;
                midZ = (gs[2] + ge[2]) / 2;
            } else if (sNode) {
                midX = sNode.x;
                midZ = sNode.y;
            } else if (fNode) {
                midX = fNode.x;
                midZ = fNode.y;
            }

            if (midX !== null && midZ !== null && isFinite(midX) && isFinite(midZ)) {
                const parentCompIdRaw = Number(cgfMd.associated_comp_id || cgf.associated_comp_id || cgfMd.parent_id || 0);
                const parentQid = String(
                    cgfMd.associated_qid || cgfMd.cgf_qid || cgfMd.s_member || cgfMd.associated_member || cgfMd.associated_pipe || cgfMd.parent_qid || ""
                ).toUpperCase().trim();
                cgfAtElv.push({
                    qid: cgfQid,
                    parentCompId: parentCompIdRaw > 0 ? parentCompIdRaw : null,
                    parentQid,
                    idx: extractIdx(cgfQid),
                    midX,
                    midZ,
                });
            }
        });

        conductorRawList.forEach((c: any) => {
            const cid = Number(c.id);
            const qid = String(c.q_id || c.name || "").toUpperCase().trim();
            const md = c.metadata || {};
            const condIdx = extractIdx(qid);

            let posX: number | null = null;
            let posZ: number | null = null;

            // 1. Prefer associated CGF / Conductor Guide diagonal midpoint at selectedElevation
            const matchedCgf =
                cgfAtElv.find(g => g.parentCompId !== null && cid > 0 && g.parentCompId === cid) ||
                cgfAtElv.find(g => g.parentQid && (g.parentQid === qid || qid.includes(g.parentQid) || g.parentQid.includes(qid))) ||
                cgfAtElv.find(g => condIdx && g.idx && g.idx === condIdx);

            if (matchedCgf) {
                posX = matchedCgf.midX;
                posZ = matchedCgf.midZ;
            }

            // 2. Fallback to w3d conductor segments spanning selectedElevation
            if (posX === null || posZ === null) {
                const matchingW3d = w3dComponents.filter((w: any) => {
                    const wCid = Number(w.component_id || w.comp_id || w.custom_props?.comp_id || w.component?.id || w.id);
                    const wQid = String(w.q_id || w.custom_props?.q_id || w.component?.q_id || w.label || "").toUpperCase().trim();
                    return (cid && !isNaN(cid) && wCid === cid) || (qid && wQid === qid);
                });
                for (const w of matchingW3d) {
                    const s = getVec(w, false);
                    const e = getVec(w, true);
                    const minY = Math.min(s[1], e[1]);
                    const maxY = Math.max(s[1], e[1]);
                    if ((Math.abs(maxY - minY) < 0.5) || (selectedElevation <= maxY + tol && selectedElevation >= minY - tol)) {
                        const dy = e[1] - s[1];
                        const t = Math.abs(dy) > 0.01 ? Math.max(0, Math.min(1, (selectedElevation - s[1]) / dy)) : 0;
                        posX = s[0] + (e[0] - s[0]) * t;
                        posZ = s[2] + (e[2] - s[2]) * t;
                        break;
                    }
                }
            }

            if (posX !== null && posZ !== null && isFinite(posX) && isFinite(posZ)) {
                const compAnomalies = c.anomalies || [];
                planConductors.push({
                    id: String(c.id || qid),
                    label: qid || `CD-${c.id}`,
                    x: posX,
                    z: posZ,
                    member: {
                        id: String(c.id || qid),
                        label: qid || `CD-${c.id}`,
                        code: "CD",
                        startNodeId: md.s_node || "TOPSIDE",
                        endNodeId: md.f_node || "MUDLINE",
                        startX: posX,
                        startY: selectedElevation,
                        startZ: posZ,
                        endX: posX,
                        endY: selectedElevation,
                        endZ: posZ,
                        od: Number(md.od || md.diameter || md.outer_diameter || md.additionalInfo?.od || 762),
                        wt: Number(md.wt || md.wall_thk || md.wall_thickness || md.nominal_wt || md.nominal_thickness || md.nominal_wall_thickness || md.additionalInfo?.wall_thk || md.additionalInfo?.wt || 25),
                        length: Number(md.dist || waterDepth + 15),
                        face: md.face || "PLAN",
                        elevationLevel: selectedElevation,
                        isLeg: false,
                        hasAnomaly: compAnomalies.length > 0,
                        condition: compAnomalies.length > 0 ? "ATTENTION" : "NORMAL",
                        inspections: c.inspections || [],
                        anomalies: compAnomalies,
                        dbRecord: c,
                    },
                });
            }
        });

        // Place Elevation (Plan) View anodes onto their parent HM member by s_node/f_node, s_leg/f_leg, and dist/member.length
        const projectPointToSegment = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
            const dx = x2 - x1;
            const dy = y2 - y1;
            const lenSq = dx * dx + dy * dy;
            if (lenSq < 1e-6) return { x: x1, y: y1, dist: Math.hypot(px - x1, py - y1) };
            const t = Math.max(0.08, Math.min(0.92, ((px - x1) * dx + (py - y1) * dy) / lenSq));
            const projX = x1 + t * dx;
            const projY = y1 + t * dy;
            return { x: projX, y: projY, dist: Math.hypot(px - projX, py - projY) };
        };

        if (planMembers.length > 0 && planAnodes.length > 0) {
            const normNode = (n?: string) => (n || "").trim().toUpperCase().replace(/^N/, "");
            const planByMember = new Map<string, Array<{ anode: any; member: StructuralMember; reversed: boolean }>>();

            planAnodes.forEach((anode: any) => {
                const aS = normNode(anode.sNode);
                const aF = normNode(anode.fNode);
                let targetMember: StructuralMember | undefined;
                let reversed = false;

                if (aS && aF && aS !== aF) {
                    targetMember = planMembers.find(m => {
                        const mS = normNode(m.startNodeId);
                        const mF = normNode(m.endNodeId);
                        if (mS === aS && mF === aF) { reversed = false; return true; }
                        if (mS === aF && mF === aS) { reversed = true; return true; }
                        return false;
                    });
                }
                if (!targetMember && anode.memberId) {
                    const mid = String(anode.memberId).toUpperCase().trim();
                    targetMember =
                        planMembers.find(m => m.label.toUpperCase().trim() === mid) ||
                        planMembers.find(m => m.label.toUpperCase().includes(mid) || mid.includes(m.label.toUpperCase()));
                }
                const hasTwoLegs = Boolean(anode.sLeg && anode.fLeg && anode.sLeg !== anode.fLeg);
                if (!targetMember && hasTwoLegs) {
                    targetMember = planMembers.find(m => {
                        const mMd = m.dbRecord?.metadata || {};
                        const mSLeg = String(mMd.s_leg || "").toUpperCase().trim();
                        const mFLeg = String(mMd.f_leg || "").toUpperCase().trim();
                        if (mSLeg === anode.sLeg && mFLeg === anode.fLeg) { reversed = false; return true; }
                        if (mSLeg === anode.fLeg && mFLeg === anode.sLeg) { reversed = true; return true; }
                        return false;
                    });
                }
                const hasExplicitSpan = Boolean((aS && aF && aS !== aF) || hasTwoLegs);
                if (!targetMember && !hasExplicitSpan) {
                    let bestDist = Infinity;
                    for (const m of planMembers) {
                        const proj = projectPointToSegment(anode.x, anode.y, m.startX, m.startY, m.endX, m.endY);
                        if (proj.dist < bestDist) {
                            bestDist = proj.dist;
                            if (bestDist <= 3.0) targetMember = m;
                        }
                    }
                }

                if (targetMember) {
                    const list = planByMember.get(targetMember.id) || [];
                    list.push({ anode, member: targetMember, reversed });
                    planByMember.set(targetMember.id, list);
                }
            });

            planByMember.forEach((items) => {
                items.sort((a, b) => {
                    const dA = a.anode.dist ?? Number.POSITIVE_INFINITY;
                    const dB = b.anode.dist ?? Number.POSITIVE_INFINITY;
                    if (dA !== dB) return dA - dB;
                    return String(a.anode.label || "").localeCompare(String(b.anode.label || ""));
                });

                const count = items.length;
                const m = items[0].member;
                const totalLen = m.length > 0 ? m.length : Math.hypot(m.endX - m.startX, m.endY - m.startY);
                const distinctDists = new Set(items.map(it => it.anode.dist).filter((d: any) => d !== undefined && d > 0));
                const maxDist = distinctDists.size > 0 ? Math.max(...Array.from(distinctDists) as number[]) : 0;
                const distScale = maxDist > totalLen * 1.15 && maxDist > 100 && maxDist / 1000 <= totalLen * 1.15 ? 0.001 : 1;
                const useExplicitDist =
                    distinctDists.size === count &&
                    totalLen > 0 &&
                    maxDist * distScale <= totalLen * 1.15;

                items.forEach((item, idx) => {
                    let t = (idx + 1) / (count + 1);
                    if (useExplicitDist && item.anode.dist !== undefined) {
                        t = Math.max(0.06, Math.min(0.94, (item.anode.dist * distScale) / totalLen));
                    }
                    if (item.reversed) t = 1 - t;
                    item.anode.x = m.startX + (m.endX - m.startX) * t;
                    item.anode.y = m.startY + (m.endY - m.startY) * t;
                });
            });
        }

        // Pin Plan View anomalies on Anodes, Risers/Caissons, Conductors, and Legs at selectedElevation
        const isPlanAnomActive = (a: any) => {
            if (includeRectifiedAnomalies) return true;
            if (a?.rectified === true || a?.is_rectified === true) return false;
            const st = String(a?.status || a?.anomaly_status || "").toUpperCase().trim();
            return st !== "RECTIFIED" && st !== "CLOSED" && st !== "RESOLVED";
        };
        const seenPlanAnomIds = new Set(planAnomalies.map(a => a.id));
        const pushPlanAnom = (aItem: any, compLabel: string, px: number, py: number) => {
            const aid = String(aItem.anomaly_id || aItem.id || aItem.display_ref_no || `${compLabel}-${px.toFixed(1)}-${py.toFixed(1)}`);
            if (seenPlanAnomIds.has(aid)) return;
            seenPlanAnomIds.add(aid);
            const prio: "P1" | "P2" | "P3" | "OBSERVATION" =
                aItem.priority === "P1" ? "P1" :
                aItem.priority === "P2" ? "P2" :
                aItem.priority === "P3" ? "P3" : "OBSERVATION";
            planAnomalies.push({
                id: aid,
                refNo: aItem.display_ref_no || `ANM-${compLabel}`,
                componentId: String(aItem.component_id || compLabel),
                componentName: aItem.component_qid || compLabel,
                face: aItem.face || "PLAN",
                priority: prio,
                defectType: aItem.defect_type || aItem.category || "ANOMALY",
                description: aItem.description || "Structural anomaly",
                x: px,
                y: py,
                elevation: selectedElevation,
                mitigationPlan: aItem.recommended_action || aItem.mitigation_plan || "Integrity review scheduled.",
                status: aItem.status || "OPEN",
                inspectionDate: aItem.inspection_date ? new Date(aItem.inspection_date).toLocaleDateString("en-GB") : "RECENT",
            });
        };

        planAnodes.forEach(an => {
            const rawC = rawComponents.find((c: any) => String(c.id) === an.id || String(c.q_id || "").toUpperCase().trim() === an.label);
            (rawC?.anomalies || []).filter(isPlanAnomActive).forEach((aItem: any) => {
                pushPlanAnom(aItem, an.label, an.x, an.y);
            });
        });

        planRisers.forEach(rc => {
            (rc.member.anomalies || []).filter(isPlanAnomActive).forEach((aItem: any) => {
                const aElv = aItem.elevation !== undefined && aItem.elevation !== null ? sanitizeElevation(aItem.elevation) : null;
                if (aElv === null || Math.abs(aElv - selectedElevation) <= tol) {
                    pushPlanAnom(aItem, rc.label, rc.x, rc.z);
                }
            });
        });

        planConductors.forEach(cd => {
            (cd.member.anomalies || []).filter(isPlanAnomActive).forEach((aItem: any) => {
                const aElv = aItem.elevation !== undefined && aItem.elevation !== null ? sanitizeElevation(aItem.elevation) : null;
                if (aElv === null || Math.abs(aElv - selectedElevation) <= tol) {
                    pushPlanAnom(aItem, cd.label, cd.x, cd.z);
                }
            });
        });

        planLegs.forEach(leg => {
            (leg.member?.anomalies || []).filter(isPlanAnomActive).forEach((aItem: any) => {
                const aElv = aItem.elevation !== undefined && aItem.elevation !== null ? sanitizeElevation(aItem.elevation) : null;
                if (aElv !== null && Math.abs(aElv - selectedElevation) <= tol) {
                    pushPlanAnom(aItem, leg.label, leg.x, leg.z);
                }
            });
        });

        // Align planLegs to the actual HM outer perimeter row/column intersections at selectedElevation
        // Group E-W HM segments by Z and N-S HM segments by X (summing split segments so subdivided edges still count 100%)
        const ewBuckets: Array<{ z: number; spanX: number; minX: number; maxX: number }> = [];
        const nsBuckets: Array<{ x: number; spanZ: number; minZ: number; maxZ: number }> = [];

        planMembers.forEach(m => {
            const dx = Math.abs(m.startX - m.endX);
            const dz = Math.abs(m.startY - m.endY);
            if (dz <= 1.0 && dx >= 2.0) {
                const avgZ = (m.startY + m.endY) / 2;
                const b = ewBuckets.find(item => Math.abs(item.z - avgZ) <= 1.0);
                const lo = Math.min(m.startX, m.endX);
                const hi = Math.max(m.startX, m.endX);
                if (b) {
                    b.spanX += dx;
                    b.minX = Math.min(b.minX, lo);
                    b.maxX = Math.max(b.maxX, hi);
                } else {
                    ewBuckets.push({ z: avgZ, spanX: dx, minX: lo, maxX: hi });
                }
            } else if (dx <= 1.0 && dz >= 1.5) {
                const avgX = (m.startX + m.endX) / 2;
                const b = nsBuckets.find(item => Math.abs(item.x - avgX) <= 1.0);
                const lo = Math.min(m.startY, m.endY);
                const hi = Math.max(m.startY, m.endY);
                if (b) {
                    b.spanZ += dz;
                    b.minZ = Math.min(b.minZ, lo);
                    b.maxZ = Math.max(b.maxZ, hi);
                } else {
                    nsBuckets.push({ x: avgX, spanZ: dz, minZ: lo, maxZ: hi });
                }
            }
        });

        const maxEwSpan = ewBuckets.length > 0 ? Math.max(...ewBuckets.map(b => b.spanX)) : 0;
        const mainEwRows = ewBuckets
            .filter(b => b.spanX >= maxEwSpan * 0.55)
            .sort((a, b) => a.z - b.z);

        const rawPerimZ = planMembers.flatMap(m => [m.startY, m.endY]).filter(isFinite);
        let hmMinZVal = mainEwRows.length >= 2 ? mainEwRows[0].z : (rawPerimZ.length > 0 ? Math.min(...rawPerimZ) : null);
        let hmMaxZVal = mainEwRows.length >= 2 ? mainEwRows[mainEwRows.length - 1].z : (rawPerimZ.length > 0 ? Math.max(...rawPerimZ) : null);
        if (hmMinZVal !== null && hmMaxZVal !== null && Math.abs(hmMaxZVal - hmMinZVal) < 2.0) {
            hmMinZVal = null;
            hmMaxZVal = null;
        }
        const zSpan = hmMinZVal !== null && hmMaxZVal !== null ? Math.abs(hmMaxZVal - hmMinZVal) : 0;

        // Full-span N-S transverse HM lines (Row 1, Row 2, Row 3, Row 4)
        const transverseXs = nsBuckets
            .filter(b => zSpan > 2.0 ? (b.maxZ - b.minZ) >= zSpan * 0.75 : b.spanZ >= 4.0)
            .map(b => b.x)
            .sort((a, b) => a - b);

        // If foundationMembers had no LEG-* entries, synthesize leg labels from transverseXs / perimeter
        if (planLegs.length === 0 && hmMinZVal !== null && hmMaxZVal !== null) {
            const perimX = planMembers.flatMap(m => [m.startX, m.endX]).filter(isFinite);
            const fallbackXs = transverseXs.length >= 2
                ? transverseXs
                : (perimX.length >= 2 ? [Math.min(...perimX), Math.max(...perimX)] : []);
            fallbackXs.forEach((x, idx) => {
                planLegs.push({ label: `A${idx + 1}`, x, z: hmMaxZVal! });
                planLegs.push({ label: `B${idx + 1}`, x, z: hmMinZVal! });
            });
        }

        const nodeList = Array.from(planNodes.values());
        const alignRowLegs = (rowLegs: typeof planLegs, targetZ: number | null) => {
            if (rowLegs.length === 0) return;
            rowLegs.sort((a, b) => a.x - b.x);

            if (targetZ !== null && transverseXs.length === rowLegs.length) {
                rowLegs.forEach((leg, idx) => {
                    leg.x = transverseXs[idx];
                    leg.z = targetZ;
                });
                return;
            }

            if (targetZ !== null && transverseXs.length > rowLegs.length) {
                // Pick the closest distinct transverseX for each leg
                const used = new Set<number>();
                rowLegs.forEach(leg => {
                    let bestIdx = -1;
                    let bestDist = Infinity;
                    transverseXs.forEach((tx, idx) => {
                        if (used.has(idx)) return;
                        const d = Math.abs(tx - leg.x);
                        if (d < bestDist) {
                            bestDist = d;
                            bestIdx = idx;
                        }
                    });
                    if (bestIdx !== -1) {
                        used.add(bestIdx);
                        leg.x = transverseXs[bestIdx];
                        leg.z = targetZ;
                    }
                });
                return;
            }

            if (nodeList.length > 0 && targetZ !== null) {
                const edgeNodes = nodeList.filter(n => Math.abs(n.y - targetZ) <= 1.5);
                const pool = edgeNodes.length > 0 ? edgeNodes : nodeList;
                const usedNodeIds = new Set<string>();
                rowLegs.forEach(leg => {
                    let bestNode: StructuralNode | null = null;
                    let bestDist = Infinity;
                    for (const n of pool) {
                        if (usedNodeIds.has(n.id)) continue;
                        const d = Math.hypot(n.x - leg.x, n.y - targetZ);
                        if (d < bestDist) {
                            bestDist = d;
                            bestNode = n;
                        }
                    }
                    if (bestNode) {
                        usedNodeIds.add(bestNode.id);
                        leg.x = bestNode.x;
                        leg.z = targetZ;
                    }
                });
            }
        };

        const rowALegs = planLegs.filter(l => l.label.startsWith("A"));
        const rowBLegs = planLegs.filter(l => l.label.startsWith("B"));
        const otherLegs = planLegs.filter(l => !l.label.startsWith("A") && !l.label.startsWith("B"));

        alignRowLegs(rowALegs, hmMaxZVal);
        alignRowLegs(rowBLegs, hmMinZVal);
        if (otherLegs.length > 0 && nodeList.length > 0) {
            otherLegs.forEach(leg => {
                let bestNode: StructuralNode | null = null;
                let bestDist = Infinity;
                for (const n of nodeList) {
                    const d = Math.hypot(n.x - leg.x, n.y - leg.z);
                    if (d < bestDist) {
                        bestDist = d;
                        bestNode = n;
                    }
                }
                if (bestNode && bestDist <= 10.0) {
                    leg.x = bestNode.x;
                    leg.z = bestNode.y;
                }
            });
        }

        // Ensure Risers (RS) are positioned outside the HM jacket perimeter at selectedElevation
        const perimX = [...planMembers.flatMap(m => [m.startX, m.endX]), ...planLegs.map(l => l.x)].filter(isFinite);
        const perimZ = [...planMembers.flatMap(m => [m.startY, m.endY]), ...planLegs.map(l => l.z)].filter(isFinite);
        if (perimX.length > 0 && perimZ.length > 0) {
            const hmMinX = Math.min(...perimX);
            const hmMaxX = Math.max(...perimX);
            const hmMinZ = Math.min(...perimZ);
            const hmMaxZ = Math.max(...perimZ);
            const riserOffset = Math.max(1.5, (hmMaxX - hmMinX) * 0.06);

            planRisers.forEach(rc => {
                if (rc.code !== "RS" && !rc.label.startsWith("RS-") && !rc.label.includes("RISER")) return;
                const insideX = rc.x >= hmMinX - 0.3 && rc.x <= hmMaxX + 0.3;
                const insideZ = rc.z >= hmMinZ - 0.3 && rc.z <= hmMaxZ + 0.3;
                if (!insideX || !insideZ) return;

                const faceUpper = String(rc.member.face || "").toUpperCase();
                if (faceUpper.includes("B") && !faceUpper.includes("A")) {
                    rc.z = hmMinZ - riserOffset;
                } else if (faceUpper.includes("A") && !faceUpper.includes("B")) {
                    rc.z = hmMaxZ + riserOffset;
                } else if (faceUpper.includes("1")) {
                    rc.x = hmMinX - riserOffset;
                } else if (faceUpper.includes("4") || faceUpper.includes("3") || faceUpper.includes("2")) {
                    // Check distance to nearest edge among minZ, maxZ, minX, maxX
                    const dMinZ = Math.abs(rc.z - hmMinZ);
                    const dMaxZ = Math.abs(hmMaxZ - rc.z);
                    const dMinX = Math.abs(rc.x - hmMinX);
                    const dMaxX = Math.abs(hmMaxX - rc.x);
                    const minD = Math.min(dMinZ, dMaxZ, dMinX, dMaxX);
                    if (minD === dMinZ) rc.z = hmMinZ - riserOffset;
                    else if (minD === dMaxZ) rc.z = hmMaxZ + riserOffset;
                    else if (minD === dMinX) rc.x = hmMinX - riserOffset;
                    else rc.x = hmMaxX + riserOffset;
                } else {
                    const dMinZ = Math.abs(rc.z - hmMinZ);
                    const dMaxZ = Math.abs(hmMaxZ - rc.z);
                    const dMinX = Math.abs(rc.x - hmMinX);
                    const dMaxX = Math.abs(hmMaxX - rc.x);
                    const minD = Math.min(dMinZ, dMaxZ, dMinX, dMaxX);
                    if (minD === dMinZ) rc.z = hmMinZ - riserOffset;
                    else if (minD === dMaxZ) rc.z = hmMaxZ + riserOffset;
                    else if (minD === dMinX) rc.x = hmMinX - riserOffset;
                    else rc.x = hmMaxX + riserOffset;
                }
                rc.member.startX = rc.x;
                rc.member.endX = rc.x;
                rc.member.startZ = rc.z;
                rc.member.endZ = rc.z;
            });
        }

        const allX = [...planMembers.flatMap(m => [m.startX, m.endX]), ...planLegs.map(l => l.x), ...planConductors.map(c => c.x), ...planRisers.map(r => r.x)].filter(isFinite);
        const allZ = [...planMembers.flatMap(m => [m.startY, m.endY]), ...planLegs.map(l => l.z), ...planConductors.map(c => c.z), ...planRisers.map(r => r.z)].filter(isFinite);
        const minX = allX.length > 0 ? Math.min(...allX) : -15;
        const maxX = allX.length > 0 ? Math.max(...allX) : 15;
        const minZ = allZ.length > 0 ? Math.min(...allZ) : -15;
        const maxZ = allZ.length > 0 ? Math.max(...allZ) : 15;
        const span = Math.max(maxX - minX, maxZ - minZ, 12);
        const cx = (minX + maxX) / 2;
        const cz = (minZ + maxZ) / 2;

        return {
            members: planMembers,
            nodes: Array.from(planNodes.values()),
            anodes: planAnodes,
            anomalies: planAnomalies,
            legs: planLegs,
            risers: planRisers,
            conductors: planConductors,
            bounds: {
                minX: cx - span * 0.65,
                maxX: cx + span * 0.65,
                minZ: cz - span * 0.65,
                maxZ: cz + span * 0.65,
            },
        };
    }, [viewMode, selectedElevation, rawComponents, webapp3dData, includeRectifiedAnomalies]);

    // ─── 2D COORDINATE PROJECTION SYSTEM ───
    const svgWidth = 840;
    const svgHeight = 780;
    const paddingLeft = 190;
    const paddingRight = 70;
    const paddingTop = 90;
    const paddingBottom = 70;

    const bounds = useMemo(() => {
        let minX = -projectedStructure.bottomHalfWidth * 1.25;
        let maxX = projectedStructure.bottomHalfWidth * 1.25;

        if (filteredModel.members.length > 0) {
            const allX = filteredModel.members.flatMap(m => [m.startX, m.endX]).filter(isFinite);
            if (allX.length > 0) {
                const observedMin = Math.min(...allX);
                const observedMax = Math.max(...allX);
                const span = Math.max(observedMax - observedMin, 15);
                minX = Math.min(minX, observedMin - span * 0.15);
                maxX = Math.max(maxX, observedMax + span * 0.15);
            }
        }

        const yMin = -waterDepth - 6;
        const yMax = 20.0;
        return { minX, maxX, minY: yMin, maxY: yMax };
    }, [filteredModel.members, projectedStructure.bottomHalfWidth, waterDepth]);

    const mapX = (x: number) => {
        const norm = (x - bounds.minX) / (bounds.maxX - bounds.minX || 1);
        return paddingLeft + norm * (svgWidth - paddingLeft - paddingRight);
    };

    const mapY = (y: number) => {
        const norm = (y - bounds.minY) / (bounds.maxY - bounds.minY || 1);
        return (svgHeight - paddingBottom) - norm * (svgHeight - paddingTop - paddingBottom);
    };

    // ─── ZOOM & PAN HANDLERS ───
    const handleZoomIn = () => setZoomLevel(prev => Math.min(prev + 0.25, 3.0));
    const handleZoomOut = () => setZoomLevel(prev => Math.max(prev - 0.25, 0.75));
    const handleResetZoom = () => {
        setZoomLevel(1);
        setPanOffset({ x: 0, y: 0 });
    };

    const handleMouseDown = (e: React.MouseEvent) => {
        if (e.button === 0) {
            setIsDragging(true);
            dragStartRef.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
        }
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (isDragging) {
            setPanOffset({
                x: e.clientX - dragStartRef.current.x,
                y: e.clientY - dragStartRef.current.y,
            });
        }
    };

    const handleMouseUp = () => setIsDragging(false);

    const triggerBrowserPrint = () => {
        window.print();
    };

    return (
        <div className={cn("space-y-4", className)}>
            {/* ═══ TOP CONTROLS & PHASE SWITCHER ═══ */}
            <div className="flex flex-col gap-3 p-4 rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    {/* Dynamic Face Selector */}
                    <div className="flex items-center gap-1.5 overflow-x-auto py-1 max-w-full">
                        <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-1 mr-1 shrink-0">
                            <Compass className="w-3.5 h-3.5 text-blue-500" />
                            Face:
                        </span>
                        {availableFaces.map(face => (
                            <button
                                key={face}
                                onClick={() => {
                                    setViewMode("face");
                                    setSelectedFace(face);
                                }}
                                className={cn(
                                    "px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-tight transition-all shrink-0",
                                    viewMode === "face" && selectedFace === face
                                        ? "bg-blue-600 text-white shadow-md shadow-blue-500/25"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                                )}
                            >
                                {face}
                            </button>
                        ))}
                    </div>

                    {/* Campaign Phase dropdown & Action buttons */}
                <div className="flex items-center gap-2">
                    {/* Phase selection */}
                    <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700">
                        <Filter className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Phase:</span>
                        <select
                            value={selectedPhase}
                            onChange={(e) => setSelectedPhase(e.target.value)}
                            className="bg-transparent text-xs font-black text-slate-800 dark:text-white outline-none cursor-pointer pr-1"
                        >
                            <option value="ALL">All Phases (Topside to Mudline)</option>
                            <option value="PHASE_1">Phase 1 (Topside & Splash Zone: +15m to -5m)</option>
                            <option value="PHASE_2">Phase 2 (Subsea Mid-Depth: -5m to -40m)</option>
                            <option value="PHASE_3">Phase 3 (Deepwater Mudline: -35m to Mudline)</option>
                        </select>
                    </div>

                    {/* View Theme Toggle (CAD Blueprint vs Dark Glass) */}
                    <button
                        onClick={() => setViewTheme(prev => prev === "dark" ? "cad" : "dark")}
                        className={cn(
                            "px-2.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all",
                            viewTheme === "cad"
                                ? "bg-amber-500/10 border-amber-500 text-amber-600 dark:text-amber-400"
                                : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        )}
                        title="Toggle CAD White Blueprint vs Dark Digital Twin"
                    >
                        <Sliders className="w-3.5 h-3.5" />
                        <span className="text-[10px] uppercase font-black">{viewTheme === "cad" ? "CAD White" : "Digital Twin"}</span>
                    </button>

                    {/* Expand / Wide View Toggle */}
                    {onToggleExpand && (
                        <button
                            onClick={onToggleExpand}
                            className={cn(
                                "px-2.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 border transition-all",
                                isExpanded
                                    ? "bg-indigo-500/10 border-indigo-500 text-indigo-600 dark:text-indigo-400"
                                    : "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-white"
                            )}
                            title={isExpanded ? "Collapse to Side-by-Side View" : "Expand to Full Width"}
                        >
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span className="text-[10px] uppercase font-black">{isExpanded ? "Side-by-Side" : "Wide View"}</span>
                        </button>
                    )}

                    {/* Print 2D Report Button */}
                    <Button
                        onClick={() => setIsPrintModalOpen(true)}
                        className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-blue-500/20 flex items-center gap-1.5 h-8 px-3"
                    >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Print 2D Report</span>
                    </Button>
                </div>
                </div>

                {/* Dynamic Elevation (Plan View) Selector */}
                {mainElevationOptions.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-100 dark:border-slate-800/80 max-w-full">
                        <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-1 mr-1 shrink-0">
                            <Layers className="w-3.5 h-3.5 text-emerald-500" />
                            Elevation (Plan):
                        </span>
                        {mainElevationOptions.map(elv => (
                            <button
                                key={`elv-tab-${elv}`}
                                onClick={() => {
                                    setViewMode("elevation");
                                    setSelectedElevation(elv);
                                }}
                                className={cn(
                                    "px-2.5 py-1 rounded-lg text-[11px] font-black uppercase tracking-tight transition-all shrink-0",
                                    viewMode === "elevation" && Math.abs(selectedElevation - elv) < 0.05
                                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-500/25"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                                )}
                            >
                                {elv >= 0 ? `EL (+) ${elv.toFixed(1)}M` : `EL (-) ${Math.abs(elv).toFixed(1)}M`}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* ═══ MAIN 2D SCHEMATIC CANVAS ═══ */}
            <div className="relative w-full rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-xl select-none group">
                {/* Floating Interactive Canvas Controls */}
                <div className="absolute top-4 right-4 z-20 flex flex-col gap-2">
                    {/* Zoom / Pan Bar */}
                    <div className="flex items-center gap-1 p-1 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg">
                        <button
                            onClick={handleZoomIn}
                            className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
                            title="Zoom In"
                        >
                            <ZoomIn className="w-4 h-4" />
                        </button>
                        <button
                            onClick={handleZoomOut}
                            className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
                            title="Zoom Out"
                        >
                            <ZoomOut className="w-4 h-4" />
                        </button>
                        <button
                            onClick={handleResetZoom}
                            className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors text-[10px] font-black"
                            title="Reset 100%"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    {/* Layer Visibility Filters */}
                    <div className="p-2.5 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg space-y-1.5 text-[10px] font-black text-slate-600 dark:text-slate-300">
                        <div className="text-[9px] uppercase tracking-wider text-slate-400 pb-1 border-b border-slate-200 dark:border-slate-800 font-extrabold">
                            Layers
                        </div>
                        <label className="flex items-center gap-1.5 cursor-pointer hover:text-blue-500">
                            <input type="checkbox" checked={showNodes} onChange={(e) => setShowNodes(e.target.checked)} className="rounded" />
                            <span>Nodes (Joints)</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer hover:text-blue-500">
                            <input type="checkbox" checked={showMemberLabels} onChange={(e) => setShowMemberLabels(e.target.checked)} className="rounded" />
                            <span>Member Specs</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer hover:text-rose-500">
                            <input type="checkbox" checked={showAnomalies} onChange={(e) => setShowAnomalies(e.target.checked)} className="rounded" />
                            <span className="text-rose-500 font-black">
                                Anomaly Flags ({viewMode === "elevation" && planViewData ? planViewData.anomalies.length : filteredModel.anomalies.length})
                            </span>
                        </label>
                        <label className="flex items-center gap-1.5 pl-4 cursor-pointer text-[9.5px] text-slate-500 dark:text-slate-400 hover:text-rose-500">
                            <input
                                type="checkbox"
                                checked={includeRectifiedAnomalies}
                                onChange={(e) => setIncludeRectifiedAnomalies(e.target.checked)}
                                className="rounded"
                            />
                            <span>Include Rectified</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer hover:text-amber-500">
                            <input type="checkbox" checked={showAnodes} onChange={(e) => setShowAnodes(e.target.checked)} className="rounded" />
                            <span className="text-amber-500 font-black">
                                Anodes CP ({viewMode === "elevation" && planViewData ? planViewData.anodes.length : filteredModel.anodes.length})
                            </span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer hover:text-indigo-500">
                            <input type="checkbox" checked={showClamps} onChange={(e) => setShowClamps(e.target.checked)} className="rounded" />
                            <span className="text-indigo-500 font-black">
                                Clamps &amp; Guides ({viewMode === "elevation" && planViewData ? 0 : filteredModel.clamps.length})
                            </span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer hover:text-emerald-500">
                            <input type="checkbox" checked={showAppurtenances} onChange={(e) => setShowAppurtenances(e.target.checked)} className="rounded" />
                            <span className="text-emerald-500 font-black">Risers &amp; Caissons</span>
                        </label>
                    </div>
                </div>

                {/* SVG Render Container */}
                <div
                    className={cn(
                        "relative w-full h-[620px] overflow-hidden transition-colors duration-500 cursor-grab active:cursor-grabbing flex items-center justify-center",
                        viewTheme === "cad"
                            ? "bg-[#ffffff] text-slate-900"
                            : "bg-gradient-to-b from-sky-950/40 via-slate-950 to-[#02050f] text-slate-100"
                    )}
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseUp}
                >
                    {isDrawingLoading ? (
                        <div className="flex flex-col items-center justify-center gap-3 text-center px-6 z-10">
                            <div className="w-12 h-12 border-4 border-slate-700 border-t-blue-500 rounded-full animate-spin" />
                            <div className="text-sm font-black uppercase tracking-wider text-blue-400">
                                Generating 2D Structural Drawing...
                            </div>
                            <p className="text-xs font-medium text-slate-400 max-w-sm">
                                Please wait while components, 3D geometry, faces, and elevations are plotted for <span className="font-bold text-slate-200">{structureName}</span>.
                            </p>
                        </div>
                    ) : (
                    <svg
                        className="w-full h-full max-w-[850px] transition-transform duration-75"
                        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                        style={{
                            transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomLevel})`,
                            transformOrigin: "center center"
                        }}
                    >
                        {viewTheme === "cad" && (
                            <defs>
                                <pattern id="cadGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                                    <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#f1f5f9" strokeWidth="1" />
                                </pattern>
                            </defs>
                        )}
                        {viewTheme === "cad" && <rect width={svgWidth} height={svgHeight} fill="url(#cadGrid)" />}

                        {/* ─── 1. ELEVATION DATUM AXIS (LEFT SIDE) ─── */}
                        {viewMode === "face" && showElevations && filteredModel.elevations.map(elv => {
                            const py = mapY(elv.elv);
                            const isMSL = Math.abs(elv.elv) < 0.01;
                            const isMain = elv.isMain || isMSL;
                            const strokeColor = viewTheme === "cad" ? "#0f172a" : "#38bdf8";

                            return (
                                <g key={`elv-${elv.elv}-${elv.name}`}>
                                    <line
                                        x1={paddingLeft - 30}
                                        y1={py}
                                        x2={svgWidth - paddingRight}
                                        y2={py}
                                        stroke={strokeColor}
                                        strokeWidth={isMSL ? "1.8" : isMain ? "1.3" : "0.8"}
                                        strokeDasharray={isMSL ? "none" : isMain ? "4,3" : "2,4"}
                                        opacity={isMSL ? 0.8 : isMain ? 0.45 : 0.18}
                                    />
                                    <text
                                        x={paddingLeft - 35}
                                        y={py - 4}
                                        textAnchor="end"
                                        fontFamily="monospace"
                                        fontSize={isMain ? "10.5" : "8.5"}
                                        fontWeight={isMain ? "900" : "600"}
                                        fill={
                                            isMSL
                                                ? (viewTheme === "cad" ? "#0284c7" : "#38bdf8")
                                                : isMain
                                                    ? (viewTheme === "cad" ? "#0f172a" : "#f8fafc")
                                                    : (viewTheme === "cad" ? "#64748b" : "#64748b")
                                        }
                                    >
                                        {elv.elv >= 0 ? `EL (+) ${elv.elv.toFixed(1)}M` : `EL (-) ${Math.abs(elv.elv).toFixed(1)}M`}
                                    </text>

                                    {isMSL && (
                                        <g transform={`translate(${paddingLeft - 18}, ${py})`}>
                                            <polygon points="-6,0 0,6 6,0" fill={viewTheme === "cad" ? "#0284c7" : "#38bdf8"} />
                                            <line x1="-12" y1="8" x2="12" y2="8" stroke={strokeColor} strokeWidth="1.2" />
                                            <line x1="-7" y1="11" x2="7" y2="11" stroke={strokeColor} strokeWidth="1" />
                                        </g>
                                    )}
                                </g>
                            );
                        })}

                        {/* ═══ ELEVATION (PLAN) VIEW RENDERING ═══ */}
                        {viewMode === "elevation" && planViewData && (() => {
                            const pMapX = (x: number) => {
                                const norm = (x - planViewData.bounds.minX) / (planViewData.bounds.maxX - planViewData.bounds.minX || 1);
                                return 110 + norm * (svgWidth - 220);
                            };
                            const pMapY = (z: number) => {
                                const norm = (z - planViewData.bounds.minZ) / (planViewData.bounds.maxZ - planViewData.bounds.minZ || 1);
                                return (svgHeight - 90) - norm * (svgHeight - 170);
                            };
                            const elvLabel = selectedElevation >= 0 ? `EL (+) ${selectedElevation.toFixed(1)}M` : `EL (-) ${Math.abs(selectedElevation).toFixed(1)}M`;
                            return (
                                <g>
                                    {/* Plan View Header */}
                                    <text x={svgWidth / 2} y={38} textAnchor="middle" fontSize="13" fontWeight="900" letterSpacing="0.1em" fill={viewTheme === "cad" ? "#0f172a" : "#38bdf8"}>
                                        PLAN VIEW &middot; {elvLabel} &middot; {structureName.toUpperCase()}
                                    </text>

                                    {/* Horizontal Structural Members */}
                                    {planViewData.members.map(member => {
                                        const sx = pMapX(member.startX);
                                        const sy = pMapY(member.startY);
                                        const ex = pMapX(member.endX);
                                        const ey = pMapY(member.endY);
                                        const isSelected = selectedMember?.id === member.id;
                                        let strokeColor = viewTheme === "cad" ? "#0f172a" : "#60a5fa";
                                        if (member.condition === "CRITICAL") strokeColor = "#ef4444";
                                        else if (member.condition === "ATTENTION") strokeColor = "#f59e0b";
                                        if (isSelected) strokeColor = "#38bdf8";

                                        return (
                                            <g key={`plan-m-${member.id}`} className="cursor-pointer" onClick={() => setSelectedMember(member)}>
                                                <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="transparent" strokeWidth="14" />
                                                <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={strokeColor} strokeWidth={isSelected ? "4.5" : "2.8"} strokeLinecap="round" />
                                                {showMemberLabels && (
                                                    <text
                                                        x={(sx + ex) / 2}
                                                        y={(sy + ey) / 2 - 5}
                                                        textAnchor="middle"
                                                        fontSize="7.5"
                                                        fontWeight="800"
                                                        fill={viewTheme === "cad" ? "#1e293b" : "#cbd5e1"}
                                                    >
                                                        &oslash;{member.od}x{member.wt}WT
                                                    </text>
                                                )}
                                            </g>
                                        );
                                    })}

                                    {/* Risers & Caissons Labels (rendered beneath objects, angled downward to avoid overlap) */}
                                    {showAppurtenances && planViewData.risers.map(rc => {
                                        const rx = pMapX(rc.x);
                                        const rz = pMapY(rc.z);
                                        const shortLbl = rc.label.replace(/-BODP-[A-Z0-9]+$/i, "").replace(/-JTUBE/i, "");
                                        return (
                                            <text
                                                key={`plan-rc-lbl-${rc.id}`}
                                                x={rx}
                                                y={rz + 13}
                                                transform={`rotate(55, ${rx}, ${rz + 13})`}
                                                fontSize="7.5"
                                                fontWeight="900"
                                                fill={rc.color}
                                                pointerEvents="none"
                                                style={{ paintOrder: "stroke", stroke: viewTheme === "cad" ? "#ffffff" : "#020817", strokeWidth: 2 }}
                                            >
                                                {shortLbl}
                                            </text>
                                        );
                                    })}

                                    {/* Risers & Caissons Cross-sections (rendered on top so every object is clickable) */}
                                    {showAppurtenances && planViewData.risers.map(rc => {
                                        const isRcSelected = selectedMember?.id === rc.member.id;
                                        const rx = pMapX(rc.x);
                                        const rz = pMapY(rc.z);
                                        return (
                                            <g
                                                key={`plan-rc-${rc.id}`}
                                                className="cursor-pointer"
                                                onClick={() => setSelectedMember(rc.member)}
                                                onMouseEnter={() => setHoveredElement({ type: rc.code === "RS" ? "Riser" : "Caisson", id: rc.id, label: rc.label })}
                                                onMouseLeave={() => setHoveredElement(null)}
                                            >
                                                <circle cx={rx} cy={rz} r="10" fill="transparent" />
                                                <circle
                                                    cx={rx}
                                                    cy={rz}
                                                    r={isRcSelected ? "8" : "6.5"}
                                                    fill={rc.color}
                                                    stroke={isRcSelected ? "#38bdf8" : "#ffffff"}
                                                    strokeWidth={isRcSelected ? "2.2" : "1.5"}
                                                />
                                            </g>
                                        );
                                    })}

                                    {/* Conductors Cross-sections (Elevation / Plan View Only) */}
                                    {showAppurtenances && planViewData.conductors.map(cd => {
                                        const isCdSelected = selectedMember?.id === cd.member.id;
                                        const cx = pMapX(cd.x);
                                        const cz = pMapY(cd.z);
                                        return (
                                            <g
                                                key={`plan-cd-${cd.id}`}
                                                transform={`translate(${cx}, ${cz})`}
                                                className="cursor-pointer"
                                                onClick={() => setSelectedMember(cd.member)}
                                                onMouseEnter={() => setHoveredElement({ type: "Conductor", id: cd.id, label: cd.label })}
                                                onMouseLeave={() => setHoveredElement(null)}
                                            >
                                                <circle cx="0" cy="0" r="9" fill="transparent" />
                                                <circle
                                                    cx="0"
                                                    cy="0"
                                                    r="5.5"
                                                    fill={isCdSelected ? "#38bdf8" : "#f59e0b"}
                                                    stroke="#ffffff"
                                                    strokeWidth="1.5"
                                                />
                                                <circle cx="0" cy="0" r="2" fill="#0f172a" />
                                            </g>
                                        );
                                    })}

                                    {/* Nodes */}
                                    {showNodes && planViewData.nodes.map(n => (
                                        <g key={`plan-node-${n.id}`} transform={`translate(${pMapX(n.x)}, ${pMapY(n.y)})`}>
                                            <circle cx="0" cy="0" r="3" fill={n.hasAnomaly ? "#ef4444" : "#38bdf8"} />
                                            <text x="5" y="-5" fontSize="7" fontWeight="800" fill={viewTheme === "cad" ? "#334155" : "#94a3b8"}>{n.label}</text>
                                        </g>
                                    ))}

                                    {/* Anodes (Amber markers centered directly on member) */}
                                    {showAnodes && planViewData.anodes.map(a => {
                                        const isAnSelected = selectedAnode?.id === a.id;
                                        const ax = pMapX(a.x);
                                        const ay = pMapY(a.y);
                                        return (
                                            <g
                                                key={`plan-an-${a.id}`}
                                                className="cursor-pointer"
                                                onClick={() => setSelectedAnode(a)}
                                                onMouseEnter={() => setHoveredElement({ type: "Anode", id: a.id, label: a.label })}
                                                onMouseLeave={() => setHoveredElement(null)}
                                            >
                                                <rect
                                                    x={ax - 4}
                                                    y={ay - 4}
                                                    width="8"
                                                    height="8"
                                                    rx="1.5"
                                                    fill={isAnSelected ? "#38bdf8" : "#f59e0b"}
                                                    stroke="#ffffff"
                                                    strokeWidth={isAnSelected ? "1.8" : "1"}
                                                />
                                            </g>
                                        );
                                    })}

                                    {/* Leg Cross-sections (rendered above framing & anodes so always visible) */}
                                    {planViewData.legs.map((leg, idx) => {
                                        const lx = pMapX(leg.x);
                                        const lz = pMapY(leg.z);
                                        const isSelected = leg.member && selectedMember?.id === leg.member.id;
                                        return (
                                            <g
                                                key={`plan-leg-${leg.label}-${idx}`}
                                                transform={`translate(${lx}, ${lz})`}
                                                className="cursor-pointer"
                                                onClick={() => leg.member && setSelectedMember(leg.member)}
                                            >
                                                <circle cx="0" cy="0" r="14" fill={isSelected ? "#0284c7" : (viewTheme === "cad" ? "#ffffff" : "#1e293b")} stroke={isSelected ? "#7dd3fc" : "#38bdf8"} strokeWidth="2.5" />
                                                <text x="0" y="4" textAnchor="middle" fontSize="10" fontWeight="900" fill={isSelected ? "#ffffff" : (viewTheme === "cad" ? "#0f172a" : "#ffffff")}>
                                                    {leg.label}
                                                </text>
                                            </g>
                                        );
                                    })}

                                    {/* Anomalies */}
                                    {showAnomalies && planViewData.anomalies.map(an => {
                                        const isAnomSelected = selectedAnomaly?.id === an.id;
                                        return (
                                            <g
                                                key={`plan-anom-${an.id}`}
                                                transform={`translate(${pMapX(an.x)}, ${pMapY(an.y)})`}
                                                className="cursor-pointer"
                                                onClick={() => setSelectedAnomaly(an)}
                                                onMouseEnter={() => setHoveredElement({ type: `Anomaly (${an.priority})`, id: an.id, label: `${an.refNo} · ${an.defectType}` })}
                                                onMouseLeave={() => setHoveredElement(null)}
                                            >
                                                <circle cx="0" cy="0" r="12" fill="transparent" />
                                                <circle
                                                    cx="0"
                                                    cy="0"
                                                    r={isAnomSelected ? "8" : "6"}
                                                    fill="#ef4444"
                                                    stroke={isAnomSelected ? "#38bdf8" : "#ffffff"}
                                                    strokeWidth={isAnomSelected ? "2.5" : "1.5"}
                                                />
                                                <text x="9" y="3" fontSize="8" fontWeight="900" fill="#ef4444">[{an.priority}] {getShortDefectCode(an.defectType)}</text>
                                            </g>
                                        );
                                    })}
                                </g>
                            );
                        })()}

                        {viewMode === "face" && (
                        <>

                        {/* ─── 2. SEABED BATHYMETRY & SCOUR PROFILE ─── */}
                        <g>
                            <path
                                d={`M ${paddingLeft - 20},${mapY(-waterDepth)} Q ${mapX(0)},${mapY(-waterDepth) + 15} ${svgWidth - paddingRight + 20},${mapY(-waterDepth)}`}
                                fill="none"
                                stroke="#eab308"
                                strokeWidth="2"
                                strokeDasharray="4,4"
                            />
                            <text
                                x={mapX(0)}
                                y={mapY(-waterDepth) + 30}
                                textAnchor="middle"
                                fontSize="9"
                                fontWeight="800"
                                fill="#eab308"
                            >
                                SEABED MUDLINE &middot; DEPTH: {waterDepth.toFixed(1)}M LAT
                            </text>
                        </g>

                        {/* ─── 3. TOPSIDE DECK BOX (+15M) ─── */}
                        <g>
                            <rect
                                x={mapX(filteredModel.deckMinX)}
                                y={mapY(18.0)}
                                width={mapX(filteredModel.deckMaxX) - mapX(filteredModel.deckMinX)}
                                height={mapY(15.0) - mapY(18.0)}
                                rx="4"
                                fill={viewTheme === "cad" ? "#f8fafc" : "#1e293b"}
                                stroke={viewTheme === "cad" ? "#0f172a" : "#64748b"}
                                strokeWidth="2"
                            />
                            <text
                                x={(mapX(filteredModel.deckMinX) + mapX(filteredModel.deckMaxX)) / 2}
                                y={(mapY(18.0) + mapY(15.0)) / 2 + 4}
                                textAnchor="middle"
                                fontSize="10"
                                fontWeight="900"
                                letterSpacing="0.1em"
                                fill={viewTheme === "cad" ? "#0f172a" : "#f8fafc"}
                            >
                                TOPSIDE DECK &middot; {structureName.toUpperCase()}
                            </text>
                        </g>

                        {/* ─── 4. RISERS & CAISSONS ─── */}
                        {showAppurtenances && filteredModel.risersAndCaissons.map(rc => {
                            const isSelected = selectedMember?.id === rc.member.id;
                            return (
                                <g key={rc.id}>
                                    <g
                                        className="cursor-pointer"
                                        onClick={() => setSelectedMember(rc.member)}
                                        onMouseEnter={() => setHoveredElement({ type: rc.code === "RS" ? "Riser" : "Caisson", id: rc.id, label: rc.label })}
                                        onMouseLeave={() => setHoveredElement(null)}
                                    >
                                        <line
                                            x1={mapX(rc.x)}
                                            y1={mapY(rc.topY)}
                                            x2={mapX(rc.x)}
                                            y2={mapY(rc.bottomY)}
                                            stroke="transparent"
                                            strokeWidth="14"
                                        />
                                        <line
                                            x1={mapX(rc.x)}
                                            y1={mapY(rc.topY)}
                                            x2={mapX(rc.x)}
                                            y2={mapY(rc.bottomY)}
                                            stroke={isSelected ? "#38bdf8" : rc.color}
                                            strokeWidth={isSelected ? "5.5" : "3.5"}
                                            strokeLinecap="round"
                                        />
                                        <text
                                            x={mapX(rc.x) + 6}
                                            y={mapY(-8.0)}
                                            fontSize="8"
                                            fontWeight="900"
                                            fill={isSelected ? "#38bdf8" : rc.color}
                                            style={{ paintOrder: "stroke", stroke: viewTheme === "cad" ? "#ffffff" : "#020817", strokeWidth: 2 }}
                                        >
                                            {rc.label}
                                        </text>
                                    </g>
                                    {rc.terminators.map(term => {
                                        const isTermSelected = selectedMember?.id === term.member.id;
                                        const tx = mapX(rc.x);
                                        const ty = mapY(term.y);
                                        return (
                                            <g
                                                key={term.id}
                                                transform={`translate(${tx}, ${ty})`}
                                                className="cursor-pointer"
                                                onClick={() => setSelectedMember(term.member)}
                                                onMouseEnter={() => setHoveredElement({ type: "Caisson Terminator", id: term.id, label: term.label })}
                                                onMouseLeave={() => setHoveredElement(null)}
                                            >
                                                <circle cx="0" cy="0" r="11" fill="transparent" />
                                                <polygon
                                                    points="-7,-3 7,-3 10,4 -10,4"
                                                    fill={isTermSelected ? "#38bdf8" : term.color}
                                                    stroke={viewTheme === "cad" ? "#0f172a" : "#ffffff"}
                                                    strokeWidth="1.2"
                                                />
                                                <text
                                                    x="13"
                                                    y="3"
                                                    fontSize="7.5"
                                                    fontWeight="900"
                                                    fill={isTermSelected ? "#38bdf8" : term.color}
                                                    style={{ paintOrder: "stroke", stroke: viewTheme === "cad" ? "#ffffff" : "#020817", strokeWidth: 2 }}
                                                >
                                                    {term.label}
                                                </text>
                                            </g>
                                        );
                                    })}
                                </g>
                            );
                        })}

                        {/* ─── 5. STRUCTURAL STEEL MEMBERS ─── */}
                        {filteredModel.members.map(member => {
                            const sx = mapX(member.startX);
                            const sy = mapY(member.startY);
                            const ex = mapX(member.endX);
                            const ey = mapY(member.endY);

                            const isSelected = selectedMember?.id === member.id;
                            let strokeColor = viewTheme === "cad" ? "#0f172a" : "#60a5fa";
                            let strokeWidth = member.isLeg ? 5 : 2.5;

                            if (member.condition === "CRITICAL") strokeColor = "#ef4444";
                            else if (member.condition === "FLOODED") strokeColor = "#06b6d4";
                            else if (member.condition === "ATTENTION") strokeColor = "#f59e0b";

                            if (isSelected) {
                                strokeColor = "#38bdf8";
                                strokeWidth += 2;
                            }

                            const mx = (sx + ex) / 2;
                            const my = (sy + ey) / 2;
                            let angleDeg = (Math.atan2(ey - sy, ex - sx) * 180) / Math.PI;
                            if (angleDeg > 90 || angleDeg < -90) angleDeg += 180;

                            return (
                                <g
                                    key={member.id}
                                    className="cursor-pointer transition-all"
                                    onClick={() => setSelectedMember(member)}
                                    onMouseEnter={() => setHoveredElement({ type: "MEMBER", id: member.id, label: `${member.label} (${member.isLeg ? "Leg" : "Brace"})` })}
                                    onMouseLeave={() => setHoveredElement(null)}
                                >
                                    <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="transparent" strokeWidth="18" />

                                    <line
                                        x1={sx}
                                        y1={sy}
                                        x2={ex}
                                        y2={ey}
                                        stroke={strokeColor}
                                        strokeWidth={strokeWidth}
                                        strokeLinecap="round"
                                    />

                                    {member.isLeg && viewTheme === "cad" && (
                                        <>
                                            <line x1={sx - 3} y1={sy} x2={ex - 3} y2={ey} stroke="#0f172a" strokeWidth="1.5" />
                                            <line x1={sx + 3} y1={sy} x2={ex + 3} y2={ey} stroke="#0f172a" strokeWidth="1.5" />
                                        </>
                                    )}

                                    {showMemberLabels && Math.hypot(ex - sx, ey - sy) > 40 && (
                                        <g transform={`translate(${mx}, ${my}) rotate(${angleDeg})`}>
                                            <text
                                                x="0"
                                                y="-5"
                                                textAnchor="middle"
                                                fontSize="7.5"
                                                fontWeight="800"
                                                fontFamily="sans-serif"
                                                fill={viewTheme === "cad" ? "#0f172a" : "#e2e8f0"}
                                                style={{
                                                    paintOrder: "stroke fill",
                                                    stroke: viewTheme === "cad" ? "#ffffff" : "#020817",
                                                    strokeWidth: "2.5px"
                                                }}
                                            >
                                                &oslash;{member.od}x{member.wt}WT
                                            </text>
                                        </g>
                                    )}
                                </g>
                            );
                        })}

                        {/* ─── 6. CLAMPS & GUIDES ─── */}
                        {showClamps && filteredModel.clamps.map(clamp => {
                            const cx = mapX(clamp.x);
                            const cy = mapY(clamp.y);
                            const isSelected = selectedClamp?.id === clamp.id;

                            return (
                                <g
                                    key={clamp.id}
                                    className="cursor-pointer transition-all"
                                    onClick={() => setSelectedClamp(clamp)}
                                    onMouseEnter={() => setHoveredElement({ type: "CLAMP", id: clamp.id, label: clamp.label })}
                                    onMouseLeave={() => setHoveredElement(null)}
                                >
                                    <rect
                                        x={cx - 7}
                                        y={cy - 4}
                                        width="14"
                                        height="8"
                                        rx="2"
                                        fill="#6366f1"
                                        stroke={isSelected ? "#ffffff" : "#312e81"}
                                        strokeWidth="1.5"
                                    />
                                    <circle cx={cx - 4} cy={cy} r="1" fill="#ffffff" />
                                    <circle cx={cx + 4} cy={cy} r="1" fill="#ffffff" />
                                    <text
                                        x={cx + 9}
                                        y={cy + 3}
                                        fontSize="7"
                                        fontWeight="800"
                                        fill="#818cf8"
                                        style={{ paintOrder: "stroke", stroke: viewTheme === "cad" ? "#ffffff" : "#020817", strokeWidth: 2 }}
                                    >
                                        CLP
                                    </text>
                                </g>
                            );
                        })}

                        {/* ─── 7. SACRIFICIAL ANODES (CP) ─── */}
                        {showAnodes && filteredModel.anodes.map((anode: any) => {
                            const ax = mapX(anode.x);
                            const ay = mapY(anode.y);
                            const isSelected = selectedAnode?.id === anode.id;

                            const anodeColor =
                                anode.depletionPercent >= 80 ? "#ef4444" :
                                anode.depletionPercent >= 50 ? "#f97316" : "#f59e0b";

                            return (
                                <g
                                    key={anode.id}
                                    className="cursor-pointer transition-all"
                                    onClick={() => setSelectedAnode(anode)}
                                    onMouseEnter={() => setHoveredElement({ type: "ANODE", id: anode.id, label: `${anode.label} (${anode.depletionPercent}% Depleted)` })}
                                    onMouseLeave={() => setHoveredElement(null)}
                                >
                                    <rect
                                        x={ax - 4}
                                        y={ay - 4}
                                        width="8"
                                        height="8"
                                        rx="1.5"
                                        fill={isSelected ? "#38bdf8" : anodeColor}
                                        stroke="#ffffff"
                                        strokeWidth={isSelected ? "1.8" : "1"}
                                    />
                                </g>
                            );
                        })}

                        {/* ─── 8. STRUCTURAL NODES (JOINTS) ─── */}
                        {showNodes && filteredModel.nodes.map(node => {
                            const nx = mapX(node.x);
                            const ny = mapY(node.y);
                            const isSelected = selectedNode?.id === node.id;

                            return (
                                <g
                                    key={node.id}
                                    className="cursor-pointer transition-all"
                                    onClick={() => setSelectedNode(node)}
                                    onMouseEnter={() => setHoveredElement({ type: "NODE", id: node.id, label: `Node ${node.label} (EL ${node.elevation.toFixed(1)}m)` })}
                                    onMouseLeave={() => setHoveredElement(null)}
                                >
                                    <circle
                                        cx={nx}
                                        cy={ny}
                                        r={isSelected ? "5" : "3.5"}
                                        fill={viewTheme === "cad" ? "#0f172a" : "#ffffff"}
                                        stroke={viewTheme === "cad" ? "#ffffff" : "#0284c7"}
                                        strokeWidth="1.5"
                                    />
                                    <text
                                        x={nx + (node.x > 0 ? 7 : -7)}
                                        y={ny - 5}
                                        textAnchor={node.x > 0 ? "start" : "end"}
                                        fontSize="8"
                                        fontWeight="900"
                                        fontFamily="monospace"
                                        fill={viewTheme === "cad" ? "#0f172a" : "#f8fafc"}
                                        style={{
                                            paintOrder: "stroke fill",
                                            stroke: viewTheme === "cad" ? "#ffffff" : "#020817",
                                            strokeWidth: "2.5px"
                                        }}
                                    >
                                        {node.label}
                                    </text>
                                </g>
                            );
                        })}

                        {/* ─── 9. ACTUAL ANOMALY FLAGS & CALLOUT BANNERS ─── */}
                        {showAnomalies && filteredModel.anomalies.map(anomaly => {
                            const ax = mapX(anomaly.x);
                            const ay = mapY(anomaly.y);
                            const isSelected = selectedAnomaly?.id === anomaly.id;

                            const isP1 = anomaly.priority === "P1";
                            const isP2 = anomaly.priority === "P2";
                            const badgeColor = isP1 ? "#ef4444" : isP2 ? "#f97316" : "#eab308";

                            return (
                                <g
                                    key={anomaly.id}
                                    className="cursor-pointer"
                                    onClick={() => setSelectedAnomaly(anomaly)}
                                    onMouseEnter={() => setHoveredElement({ type: "ANOMALY", id: anomaly.id, label: `${anomaly.priority} Anomaly: ${anomaly.defectType}` })}
                                    onMouseLeave={() => setHoveredElement(null)}
                                >
                                    <circle cx={ax} cy={ay} r="14" fill={badgeColor} opacity="0.25" className="animate-ping" />
                                    <circle cx={ax} cy={ay} r="5" fill={badgeColor} stroke="#ffffff" strokeWidth="1.5" />

                                    <polyline
                                        points={`${ax},${ay} ${ax + 20},${ay - 18} ${ax + 95},${ay - 18}`}
                                        fill="none"
                                        stroke={badgeColor}
                                        strokeWidth="1.5"
                                    />

                                    <rect
                                        x={ax + 20}
                                        y={ay - 30}
                                        width="85"
                                        height="20"
                                        rx="4"
                                        fill={badgeColor}
                                        stroke="#ffffff"
                                        strokeWidth="1"
                                        className="shadow-lg"
                                    />
                                    <text
                                        x={ax + 25}
                                        y={ay - 17}
                                        fontSize="7.5"
                                        fontWeight="900"
                                        fill="#ffffff"
                                        letterSpacing="0.05em"
                                    >
                                        [{anomaly.priority}] {getShortDefectCode(anomaly.defectType)}
                                    </text>
                                </g>
                            );
                        })}

                        {/* ─── 10. TOP COLUMN INDICATOR AXIS CIRCLES (CLICKABLE LEG SELECTORS) ─── */}
                        <g>
                            {filteredModel.legColumns.map((leg, idx) => {
                                const isLegSelected = selectedMember?.id === leg.member?.id;
                                return (
                                    <g
                                        key={`leg-axis-${leg.label}-${idx}`}
                                        transform={`translate(${mapX(leg.topX)}, ${paddingTop - 45})`}
                                        className="cursor-pointer"
                                        onClick={() => leg.member && setSelectedMember(leg.member)}
                                        onMouseEnter={() => leg.member && setHoveredElement({ type: "Jacket Leg", id: leg.member.id, label: `${leg.label} (${leg.member.label})` })}
                                        onMouseLeave={() => setHoveredElement(null)}
                                    >
                                        <line
                                            x1="0"
                                            y1="16"
                                            x2="0"
                                            y2={Math.max(16, mapY(leg.topY) - (paddingTop - 45))}
                                            stroke={isLegSelected ? "#38bdf8" : (viewTheme === "cad" ? "#0f172a" : "#64748b")}
                                            strokeWidth={isLegSelected ? "2" : "1.2"}
                                            strokeDasharray="3,3"
                                        />
                                        <circle
                                            cx="0"
                                            cy="0"
                                            r="14"
                                            fill={isLegSelected ? "#0284c7" : (viewTheme === "cad" ? "#ffffff" : "#1e293b")}
                                            stroke={isLegSelected ? "#7dd3fc" : (viewTheme === "cad" ? "#0f172a" : "#38bdf8")}
                                            strokeWidth={isLegSelected ? "3" : "2"}
                                        />
                                        <text
                                            x="0"
                                            y="4"
                                            textAnchor="middle"
                                            fontSize="10"
                                            fontWeight="900"
                                            fill={isLegSelected ? "#ffffff" : (viewTheme === "cad" ? "#0f172a" : "#ffffff")}
                                        >
                                            {leg.label}
                                        </text>
                                    </g>
                                );
                            })}
                        </g>

                        {/* Centered Drawing Title */}
                        <text
                            x={svgWidth / 2}
                            y={svgHeight - 15}
                            textAnchor="middle"
                            fontSize="12"
                            fontWeight="900"
                            letterSpacing="0.1em"
                            fill={viewTheme === "cad" ? "#0f172a" : "#94a3b8"}
                        >
                            ELEVATION {selectedFace} &middot; {structureName.toUpperCase()} PLATFORM
                        </text>
                        </>
                        )}
                    </svg>
                    )}

                    {/* Bottom Floating Hover Status Bar */}
                    <div className="absolute bottom-3 left-4 right-4 z-20 flex items-center justify-between pointer-events-none">
                        <div className="bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-800 text-[11px] font-bold text-slate-300 shadow-md">
                            {hoveredElement ? (
                                <span className="flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                                    <strong className="text-white">{hoveredElement.type}:</strong> {hoveredElement.label}
                                </span>
                            ) : (
                                <span className="text-slate-400">Hover or click any node, member, anode, clamp, or anomaly flag to inspect</span>
                            )}
                        </div>

                        <div className="bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-800 text-[10px] font-black text-slate-300 flex items-center gap-3">
                            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" /> Member</span>
                            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> Anomaly</span>
                            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> Anode</span>
                            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-indigo-500" /> Clamp</span>
                            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Riser</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* ═══ INTERACTIVE COMPONENT INSPECTION CARD (ON CLICK) ═══ */}
            {(selectedMember || selectedAnomaly || selectedNode || selectedAnode || selectedClamp) && (
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg animate-in fade-in duration-300 relative">
                    <button
                        onClick={() => {
                            setSelectedMember(null);
                            setSelectedAnomaly(null);
                            setSelectedNode(null);
                            setSelectedAnode(null);
                            setSelectedClamp(null);
                        }}
                        className="absolute top-4 right-4 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-white"
                    >
                        <X className="w-4 h-4" />
                    </button>

                    {/* Member Details */}
                    {selectedMember && (
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <span className={cn(
                                    "px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase",
                                    selectedMember.condition === "CRITICAL" ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400" :
                                    selectedMember.condition === "FLOODED" ? "bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-400" :
                                    selectedMember.condition === "ATTENTION" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400" :
                                    "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-400"
                                )}>
                                    {selectedMember.condition}
                                </span>
                                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                                    {selectedMember.label} ({selectedMember.isLeg ? "Tubular Jacket Leg" : "Bracing Tubular Member"})
                                </h3>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Dimensions</span>
                                    <span className="font-black text-slate-800 dark:text-white">&oslash;{selectedMember.od} mm &times; {selectedMember.wt} mm WT</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Member Length</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedMember.length.toFixed(1)} meters</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Connected Nodes</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedMember.startNodeId} &rarr; {selectedMember.endNodeId}</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Framing Face</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedMember.face}</span>
                                </div>
                            </div>

                            {/* Inspection history */}
                            {selectedMember.inspections && selectedMember.inspections.length > 0 && (
                                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1.5 flex items-center gap-1">
                                        <ClipboardList className="w-3.5 h-3.5 text-blue-500" />
                                        Inspection Records ({selectedMember.inspections.length})
                                    </span>
                                    <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                                        {selectedMember.inspections.slice(0, 3).map((insp: any, idx: number) => (
                                            <div key={idx} className="text-[11px] p-2 rounded-lg bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between">
                                                <div>
                                                    <span className="font-bold text-blue-600 dark:text-blue-400 mr-2">[{insp.inspection_type_code || "INSP"}]</span>
                                                    <span className="text-slate-700 dark:text-slate-300">{insp.description || "Routine inspection conducted"}</span>
                                                </div>
                                                <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                                                    {insp.inspection_date ? new Date(insp.inspection_date).toLocaleDateString("en-GB") : ""}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Anomaly Details */}
                    {selectedAnomaly && (
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <span className={cn(
                                    "px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase text-white",
                                    selectedAnomaly.priority === "P1" ? "bg-rose-600" :
                                    selectedAnomaly.priority === "P2" ? "bg-orange-500" : "bg-amber-500"
                                )}>
                                    PRIORITY {selectedAnomaly.priority}
                                </span>
                                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                                    {selectedAnomaly.refNo} &middot; {selectedAnomaly.defectType}
                                </h3>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                                {selectedAnomaly.description}
                            </p>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Component</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedAnomaly.componentName}</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Elevation</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedAnomaly.elevation.toFixed(1)}m</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 md:col-span-2">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Mitigation Action Plan</span>
                                    <span className="font-bold text-rose-600 dark:text-rose-400">{selectedAnomaly.mitigationPlan}</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Node Details */}
                    {selectedNode && (
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-400">
                                    STRUCTURAL NODE
                                </span>
                                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                                    Node Joint {selectedNode.label} (Elevation {selectedNode.elevation >= 0 ? `+${selectedNode.elevation.toFixed(1)}m` : `${selectedNode.elevation.toFixed(1)}m`})
                                </h3>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Framing Coordinates (X, Y)</span>
                                    <span className="font-black text-slate-800 dark:text-white font-mono">[{selectedNode.x.toFixed(1)}, {selectedNode.y.toFixed(1)}]</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 md:col-span-2">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Framing Member Connections</span>
                                    <span className="font-bold text-slate-800 dark:text-white">{selectedNode.connectedMembers.join(" &middot; ")}</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Anode Details */}
                    {selectedAnode && (
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <span className={cn(
                                    "px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase text-white",
                                    selectedAnode.status === "OPTIMAL" ? "bg-emerald-600" :
                                    selectedAnode.status === "MARGINAL" ? "bg-amber-500" : "bg-rose-600"
                                )}>
                                    {selectedAnode.status}
                                </span>
                                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                                    Sacrificial Anode {selectedAnode.label} &middot; {selectedAnode.depletionPercent}% Depleted
                                </h3>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">CP Potential (Ag/AgCl)</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedAnode.potentialMv} mV</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Anode Material</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedAnode.type} ALLOY</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Mounting Member / Leg</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedAnode.memberId}</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Elevation Level</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedAnode.y.toFixed(1)}m</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Clamp Details */}
                    {selectedClamp && (
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <span className={cn(
                                    "px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase",
                                    selectedClamp.condition === "TIGHT" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400" :
                                    "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400"
                                )}>
                                    {selectedClamp.condition}
                                </span>
                                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                                    {selectedClamp.label} &middot; {selectedClamp.type.replace("_", " ")}
                                </h3>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Supported Pipeline</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedClamp.associatedPipe}</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Bolt Integrity</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedClamp.boltsIntact} of {selectedClamp.boltsTotal} Tight</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Support Member</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedClamp.memberId}</span>
                                </div>
                                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                                    <span className="text-[10px] font-bold text-slate-400 block uppercase">Elevation</span>
                                    <span className="font-black text-slate-800 dark:text-white">{selectedClamp.y.toFixed(1)}m</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* ═══ PRINTABLE 2D REPORT MODAL WITH FORMAL HEADER & FOOTER ═══ */}
            <Dialog open={isPrintModalOpen} onOpenChange={setIsPrintModalOpen}>
                <DialogContent className="max-w-5xl bg-white text-slate-900 border-slate-300 p-0 overflow-y-auto max-h-[92vh] rounded-3xl shadow-2xl print:m-0 print:p-0 print:border-none print:shadow-none print:max-h-none print:overflow-visible">
                    <div className="flex items-center justify-between p-4 bg-slate-900 text-white border-b border-slate-800 print:hidden">
                        <div className="flex items-center gap-2">
                            <Printer className="w-5 h-5 text-blue-400" />
                            <div>
                                <DialogTitle className="text-sm font-black uppercase text-white">
                                    Print 2D Structural Elevation Report
                                </DialogTitle>
                                <DialogDescription className="text-[11px] text-slate-400">
                                    Official asset integrity drawing based on actual database components &amp; inspection findings for {structureName}.
                                </DialogDescription>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                onClick={triggerBrowserPrint}
                                className="bg-blue-600 hover:bg-blue-700 text-white font-black text-xs px-4 h-9 rounded-xl shadow-md flex items-center gap-2"
                            >
                                <Printer className="w-4 h-4" />
                                <span>Print / Save PDF</span>
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => setIsPrintModalOpen(false)}
                                className="border-slate-700 text-slate-300 hover:bg-slate-800 text-xs font-bold h-9 rounded-xl"
                            >
                                Close
                            </Button>
                        </div>
                    </div>

                    {(() => {
                        const isElevationPrint = viewMode === "elevation" && Boolean(planViewData);
                        const elvLabel = selectedElevation >= 0 ? `EL (+) ${selectedElevation.toFixed(1)}M` : `EL (-) ${Math.abs(selectedElevation).toFixed(1)}M`;
                        const printViewLabel = isElevationPrint ? `PLAN VIEW (${elvLabel})` : selectedFace;
                        const rawPrintAnomalies = isElevationPrint && planViewData ? planViewData.anomalies : filteredModel.anomalies;
                        const activePrintAnomalies = showAnomalies ? rawPrintAnomalies : [];
                        const printElevations = filteredModel.elevations.filter(elv => {
                            if (selectedPhase === "PHASE_1") return elv.elv >= -5.0;
                            if (selectedPhase === "PHASE_2") return elv.elv <= 0 && elv.elv >= -40.0;
                            if (selectedPhase === "PHASE_3") return elv.elv <= -35.0;
                            return true;
                        });

                        return (
                    <div id="print-area" className="p-8 space-y-6 bg-white text-black font-sans">
                        {/* ─── 1. FORMAL OFFSHORE HEADER ─── */}
                        <div className="border-2 border-black p-4 rounded-xl space-y-3">
                            <div className="flex items-center justify-between border-b-2 border-black pb-3">
                                <div className="flex items-center gap-3">
                                    <div className="h-12 w-12 bg-black text-white font-black flex items-center justify-center text-lg rounded-lg">
                                        PET
                                    </div>
                                    <div>
                                        <h1 className="text-lg font-black tracking-tight uppercase leading-none">
                                            OFFSHORE ASSET INTEGRITY MANAGEMENT SYSTEM
                                        </h1>
                                        <span className="text-[10px] font-bold text-slate-600 uppercase tracking-widest block mt-0.5">
                                            {isElevationPrint
                                                ? "STRUCTURAL 2D PLAN VIEW SCHEMATIC & INSPECTION REPORT"
                                                : "STRUCTURAL 2D ELEVATION SCHEMATIC & INSPECTION REPORT"}
                                        </span>
                                    </div>
                                </div>
                                <div className="text-right text-[10px] font-mono leading-tight">
                                    <div><strong>DOC REF:</strong> STR-2D-{structureName.toUpperCase()}-{(isElevationPrint ? `PLAN-${elvLabel}` : selectedFace).replace(/\s+/g, "")}</div>
                                    <div><strong>REV:</strong> 01 &middot; AS-INSPECTED</div>
                                    <div><strong>DATE:</strong> {new Date().toLocaleDateString("en-GB")}</div>
                                </div>
                            </div>

                            <div className="grid grid-cols-4 gap-2 text-[10px] pt-1">
                                <div><span className="text-slate-500 uppercase block font-bold">Platform:</span> <strong className="text-xs uppercase">{structureName}</strong></div>
                                <div><span className="text-slate-500 uppercase block font-bold">Field:</span> <strong className="text-xs uppercase">{fieldName}</strong></div>
                                <div><span className="text-slate-500 uppercase block font-bold">Water Depth:</span> <strong className="text-xs">{waterDepth.toFixed(1)}m LAT</strong></div>
                                <div><span className="text-slate-500 uppercase block font-bold">{isElevationPrint ? "Elevation Plan:" : "Framing Face:"}</span> <strong className="text-xs">{isElevationPrint ? elvLabel : `${selectedFace} (${selectedPhase.replace("_", " ")})`}</strong></div>
                            </div>
                        </div>

                        {/* ─── 2. HIGH-RES CAD 2D SCHEMATIC ─── */}
                        <div className="border-2 border-black rounded-xl p-4 flex flex-col items-center bg-white">
                            <div className="text-center pb-2 mb-2 border-b border-black w-full flex items-center justify-between">
                                <span className="text-[10px] font-black uppercase tracking-wider">
                                    {isElevationPrint
                                        ? `PLAN VIEW · ${elvLabel} · ACTUAL PLATFORM GEOMETRY`
                                        : `ELEVATION ${selectedFace} · ACTUAL PLATFORM GEOMETRY`}
                                </span>
                                <span className="text-[9px] font-mono text-slate-500">SCALE: 1:150 CAD PROJECTION</span>
                            </div>

                            {isElevationPrint && planViewData ? (() => {
                                const pMapX = (x: number) => {
                                    const norm = (x - planViewData.bounds.minX) / (planViewData.bounds.maxX - planViewData.bounds.minX || 1);
                                    return 110 + norm * (svgWidth - 220);
                                };
                                const pMapY = (z: number) => {
                                    const norm = (z - planViewData.bounds.minZ) / (planViewData.bounds.maxZ - planViewData.bounds.minZ || 1);
                                    return (svgHeight - 90) - norm * (svgHeight - 170);
                                };
                                return (
                                    <svg className="w-full h-auto max-w-[620px]" viewBox={`0 0 ${svgWidth} ${svgHeight}`}>
                                        {planViewData.members.map(member => {
                                            const sx = pMapX(member.startX);
                                            const sy = pMapY(member.startY);
                                            const ex = pMapX(member.endX);
                                            const ey = pMapY(member.endY);
                                            return (
                                                <g key={`print-plan-m-${member.id}`}>
                                                    <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#000000" strokeWidth="2" strokeLinecap="round" />
                                                    {showMemberLabels && (
                                                        <text x={(sx + ex) / 2} y={(sy + ey) / 2 - 4} textAnchor="middle" fontSize="7" fontWeight="bold" fill="#000000">
                                                            &oslash;{member.od}x{member.wt}WT
                                                        </text>
                                                    )}
                                                </g>
                                            );
                                        })}

                                        {showAppurtenances && planViewData.risers.map(rc => {
                                            const rx = pMapX(rc.x);
                                            const rz = pMapY(rc.z);
                                            const shortLbl = rc.label.replace(/-BODP-[A-Z0-9]+$/i, "").replace(/-JTUBE/i, "");
                                            return (
                                                <g key={`print-plan-rc-${rc.id}`}>
                                                    <circle cx={rx} cy={rz} r="6" fill="#ffffff" stroke="#000000" strokeWidth="1.8" />
                                                    <text x={rx} y={rz + 13} transform={`rotate(55, ${rx}, ${rz + 13})`} fontSize="7" fontWeight="bold" fill="#000000">
                                                        {shortLbl}
                                                    </text>
                                                </g>
                                            );
                                        })}

                                        {showAppurtenances && planViewData.conductors.map(cd => (
                                            <g key={`print-plan-cd-${cd.id}`} transform={`translate(${pMapX(cd.x)}, ${pMapY(cd.z)})`}>
                                                <circle cx="0" cy="0" r="5" fill="#ffffff" stroke="#000000" strokeWidth="1.5" />
                                                <circle cx="0" cy="0" r="1.8" fill="#000000" />
                                            </g>
                                        ))}

                                        {showNodes && planViewData.nodes.map(n => (
                                            <g key={`print-plan-n-${n.id}`} transform={`translate(${pMapX(n.x)}, ${pMapY(n.y)})`}>
                                                <circle cx="0" cy="0" r="2.5" fill="#000000" />
                                                <text x="5" y="-4" fontSize="6.5" fontWeight="bold" fill="#000000">{n.label}</text>
                                            </g>
                                        ))}

                                        {showAnodes && planViewData.anodes.map(a => (
                                            <rect
                                                key={`print-plan-an-${a.id}`}
                                                x={pMapX(a.x) - 3.5}
                                                y={pMapY(a.y) - 3.5}
                                                width="7"
                                                height="7"
                                                rx="1"
                                                fill="#f59e0b"
                                                stroke="#000000"
                                                strokeWidth="1"
                                            />
                                        ))}

                                        {planViewData.legs.map((leg, idx) => (
                                            <g key={`print-plan-leg-${leg.label}-${idx}`} transform={`translate(${pMapX(leg.x)}, ${pMapY(leg.z)})`}>
                                                <circle cx="0" cy="0" r="13" fill="#ffffff" stroke="#000000" strokeWidth="2" />
                                                <text x="0" y="4" textAnchor="middle" fontSize="9.5" fontWeight="bold" fill="#000000">
                                                    {leg.label}
                                                </text>
                                            </g>
                                        ))}

                                        {showAnomalies && planViewData.anomalies.map(anomaly => {
                                            const ax = pMapX(anomaly.x);
                                            const ay = pMapY(anomaly.y);
                                            return (
                                                <g key={`print-plan-a-${anomaly.id}`}>
                                                    <circle cx={ax} cy={ay} r="4.5" fill="#000000" />
                                                    <polyline points={`${ax},${ay} ${ax + 20},${ay - 16} ${ax + 90},${ay - 16}`} fill="none" stroke="#000000" strokeWidth="1.5" />
                                                    <rect x={ax + 20} y={ay - 28} width="75" height="18" fill="#ffffff" stroke="#000000" strokeWidth="1.5" />
                                                    <text x={ax + 24} y={ay - 16} fontSize="7" fontWeight="bold" fill="#000000">
                                                        [{anomaly.priority}] {anomaly.defectType.slice(0, 11)}..
                                                    </text>
                                                </g>
                                            );
                                        })}
                                    </svg>
                                );
                            })() : (
                            <svg className="w-full h-auto max-w-[620px]" viewBox={`0 0 ${svgWidth} ${svgHeight}`}>
                                {showElevations && printElevations.map(elv => {
                                    const py = mapY(elv.elv);
                                    const isMSL = Math.abs(elv.elv) < 0.01;
                                    return (
                                        <g key={`print-elv-${elv.elv}`}>
                                            <line x1={paddingLeft - 30} y1={py} x2={svgWidth - paddingRight} y2={py} stroke="#000000" strokeWidth="1" strokeDasharray="3,3" />
                                            <text x={paddingLeft - 35} y={py - 3} textAnchor="end" fontSize="9.5" fontWeight="bold" fill="#000000">
                                                {elv.elv >= 0 ? `EL (+) ${elv.elv.toFixed(1)}M` : `EL (-) ${Math.abs(elv.elv).toFixed(1)}M`}
                                            </text>
                                            {isMSL && (
                                                <polygon points={`${paddingLeft - 18},${py} ${paddingLeft - 12},${py + 6} ${paddingLeft - 6},${py}`} fill="#000000" />
                                            )}
                                        </g>
                                    );
                                })}

                                {(selectedPhase === "ALL" || selectedPhase === "PHASE_1") && (
                                    <>
                                        <rect
                                            x={mapX(filteredModel.deckMinX)}
                                            y={mapY(18.0)}
                                            width={mapX(filteredModel.deckMaxX) - mapX(filteredModel.deckMinX)}
                                            height={mapY(15.0) - mapY(18.0)}
                                            fill="#ffffff"
                                            stroke="#000000"
                                            strokeWidth="2"
                                        />
                                        <text x={(mapX(filteredModel.deckMinX) + mapX(filteredModel.deckMaxX)) / 2} y={(mapY(18.0) + mapY(15.0)) / 2 + 4} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#000000">
                                            TOPSIDE DECK &middot; {structureName.toUpperCase()}
                                        </text>
                                    </>
                                )}

                                {(selectedPhase === "ALL" || selectedPhase === "PHASE_3") && (
                                    <>
                                        <line x1={mapX(-projectedStructure.bottomHalfWidth * 1.1)} y1={mapY(-waterDepth)} x2={mapX(projectedStructure.bottomHalfWidth * 1.1)} y2={mapY(-waterDepth)} stroke="#000000" strokeWidth="2" strokeDasharray="4,4" />
                                        <text x={mapX(0)} y={mapY(-waterDepth) + 20} textAnchor="middle" fontSize="8" fontWeight="bold" fill="#000000">
                                            MUDLINE LEVEL (-{waterDepth.toFixed(1)}M)
                                        </text>
                                    </>
                                )}

                                {showAppurtenances && filteredModel.risersAndCaissons.map(rc => (
                                    <g key={`print-rc-${rc.id}`}>
                                        <line x1={mapX(rc.x)} y1={mapY(rc.topY)} x2={mapX(rc.x)} y2={mapY(rc.bottomY)} stroke="#000000" strokeWidth="2.5" />
                                        <text x={mapX(rc.x) + 5} y={mapY(-8.0)} fontSize="8" fontWeight="bold" fill="#000000">{rc.label}</text>
                                    </g>
                                ))}

                                {filteredModel.members.map(member => {
                                    const sx = mapX(member.startX);
                                    const sy = mapY(member.startY);
                                    const ex = mapX(member.endX);
                                    const ey = mapY(member.endY);

                                    return (
                                        <g key={`print-m-${member.id}`}>
                                            <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="#000000" strokeWidth={member.isLeg ? "4" : "2"} />
                                            {member.isLeg && (
                                                <>
                                                    <line x1={sx - 3} y1={sy} x2={ex - 3} y2={ey} stroke="#000000" strokeWidth="1" />
                                                    <line x1={sx + 3} y1={sy} x2={ex + 3} y2={ey} stroke="#000000" strokeWidth="1" />
                                                </>
                                            )}
                                            {showMemberLabels && (
                                                <text x={(sx + ex) / 2} y={(sy + ey) / 2 - 4} textAnchor="middle" fontSize="7" fontWeight="bold" fill="#000000">
                                                    &oslash;{member.od}x{member.wt}WT
                                                </text>
                                            )}
                                        </g>
                                    );
                                })}

                                {showClamps && filteredModel.clamps.map(clamp => (
                                    <g key={`print-cl-${clamp.id}`} transform={`translate(${mapX(clamp.x)}, ${mapY(clamp.y)})`}>
                                        <rect x="-7" y="-3.5" width="14" height="7" rx="1.5" fill="#ffffff" stroke="#000000" strokeWidth="1.5" />
                                        <text x="10" y="3" fontSize="7" fontWeight="bold" fill="#000000">CLP</text>
                                    </g>
                                ))}

                                {showAnodes && filteredModel.anodes.map(anode => (
                                    <rect
                                        key={`print-an-${anode.id}`}
                                        x={mapX(anode.x) - 3.5}
                                        y={mapY(anode.y) - 3.5}
                                        width="7"
                                        height="7"
                                        rx="1"
                                        fill="#f59e0b"
                                        stroke="#000000"
                                        strokeWidth="1"
                                    />
                                ))}

                                {showNodes && filteredModel.nodes.map(node => (
                                    <g key={`print-n-${node.id}`}>
                                        <circle cx={mapX(node.x)} cy={mapY(node.y)} r="3.5" fill="#000000" stroke="#ffffff" strokeWidth="1" />
                                        <text
                                            x={mapX(node.x) + (node.x > 0 ? 6 : -6)}
                                            y={mapY(node.y) - 4}
                                            textAnchor={node.x > 0 ? "start" : "end"}
                                            fontSize="8"
                                            fontWeight="bold"
                                            fill="#000000"
                                        >
                                            {node.label}
                                        </text>
                                    </g>
                                ))}

                                {showAnomalies && filteredModel.anomalies.map(anomaly => {
                                    const ax = mapX(anomaly.x);
                                    const ay = mapY(anomaly.y);
                                    return (
                                        <g key={`print-a-${anomaly.id}`}>
                                            <circle cx={ax} cy={ay} r="4" fill="#000000" />
                                            <polyline points={`${ax},${ay} ${ax + 20},${ay - 16} ${ax + 90},${ay - 16}`} fill="none" stroke="#000000" strokeWidth="1.5" />
                                            <rect x={ax + 20} y={ay - 28} width="75" height="18" fill="#ffffff" stroke="#000000" strokeWidth="1.5" />
                                            <text x={ax + 24} y={ay - 16} fontSize="7" fontWeight="bold" fill="#000000">
                                                [{anomaly.priority}] {anomaly.defectType.slice(0, 11)}..
                                            </text>
                                        </g>
                                    );
                                })}

                                {filteredModel.legColumns.map((leg, idx) => (
                                    <g key={`print-leg-axis-${leg.label}-${idx}`} transform={`translate(${mapX(leg.topX)}, ${paddingTop - 45})`}>
                                        <line x1="0" y1="16" x2="0" y2={Math.max(16, mapY(leg.topY) - (paddingTop - 45))} stroke="#000000" strokeWidth="1" strokeDasharray="3,3" />
                                        <circle cx="0" cy="0" r="14" fill="#ffffff" stroke="#000000" strokeWidth="2" />
                                        <text x="0" y="4" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#000000">{leg.label}</text>
                                    </g>
                                ))}
                            </svg>
                            )}
                        </div>

                        {/* ─── 3. ANOMALY REGISTER TABLE (SCOPED TO ACTIVE VIEW) ─── */}
                        <div className="border border-black rounded-xl overflow-hidden">
                            <div className="bg-black text-white p-2 text-xs font-black uppercase tracking-wider flex items-center justify-between">
                                <span>Active Structural Anomaly Register &middot; {printViewLabel}</span>
                                <span className="text-[10px] font-normal">
                                    {activePrintAnomalies.length} {isElevationPrint ? "Plan" : "Face"} {activePrintAnomalies.length === 1 ? "Anomaly" : "Anomalies"}
                                </span>
                            </div>
                            {activePrintAnomalies.length > 0 ? (
                                <table className="w-full text-left text-[10px] border-collapse">
                                    <thead>
                                        <tr className="border-b border-black bg-slate-100 font-bold">
                                            <th className="p-2 border-r border-black">Ref No</th>
                                            <th className="p-2 border-r border-black">Component</th>
                                            <th className="p-2 border-r border-black">Priority</th>
                                            <th className="p-2 border-r border-black">Elevation</th>
                                            <th className="p-2 border-r border-black">Defect Summary</th>
                                            <th className="p-2">Recommended Mitigation</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {activePrintAnomalies.map((anom, idx) => {
                                            const refNo = anom.refNo || anom.display_ref_no || anom.anomaly_ref_no || `ANO-${structureName}-${idx + 1}`;
                                            const compName = anom.componentName || anom.component_qid || anom.component_name || "Platform Member";
                                            const priority = (anom.priority || "P2").toUpperCase();
                                            const elvVal = anom.elevation !== undefined ? Number(anom.elevation).toFixed(1) : "N/A";
                                            const desc = anom.description || anom.defect_description || "Inspection finding";
                                            const action = anom.mitigationPlan || anom.recommended_action || anom.mitigation_plan || "Integrity review";

                                            return (
                                                <tr key={anom.id || idx} className={idx % 2 === 0 ? "bg-white" : "bg-slate-50"}>
                                                    <td className="p-2 border-r border-black font-mono font-bold">{refNo}</td>
                                                    <td className="p-2 border-r border-black font-bold">{compName}</td>
                                                    <td className="p-2 border-r border-black font-black">
                                                        <span className={cn(
                                                            "px-1.5 py-0.5 rounded text-[9px] font-black",
                                                            priority === "P1" ? "bg-rose-100 text-rose-700" :
                                                            priority === "P2" ? "bg-orange-100 text-orange-700" : "bg-amber-100 text-amber-700"
                                                        )}>
                                                            {priority}
                                                        </span>
                                                    </td>
                                                    <td className="p-2 border-r border-black">{elvVal}m</td>
                                                    <td className="p-2 border-r border-black">{desc}</td>
                                                    <td className="p-2 font-bold">{action}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            ) : (
                                <div className="p-4 text-center text-xs text-slate-500 italic">
                                    No active anomalies reported on {printViewLabel} for {structureName}. All components integrity verified.
                                </div>
                            )}
                        </div>

                        {/* ─── 4. FORMAL SIGN-OFF FOOTER ─── */}
                        <div className="border-2 border-black p-4 rounded-xl space-y-4">
                            <div className="grid grid-cols-3 gap-6 text-[10px]">
                                <div className="space-y-4">
                                    <span className="font-bold text-slate-500 uppercase block">Prepared By (Integrity Engineer):</span>
                                    <div className="h-8 border-b border-black flex items-end font-serif italic text-xs">
                                        Subsea Inspection Engineer
                                    </div>
                                    <div className="text-[9px] text-slate-500">Date: {new Date().toLocaleDateString("en-GB")}</div>
                                </div>
                                <div className="space-y-4">
                                    <span className="font-bold text-slate-500 uppercase block">Checked By (Senior Structural Lead):</span>
                                    <div className="h-8 border-b border-black flex items-end font-serif italic text-xs">
                                        Lead Structural Analyst
                                    </div>
                                    <div className="text-[9px] text-slate-500">Date: {new Date().toLocaleDateString("en-GB")}</div>
                                </div>
                                <div className="space-y-4">
                                    <span className="font-bold text-slate-500 uppercase block">Approved By (Asset Integrity OIM):</span>
                                    <div className="h-8 border-b border-black flex items-end font-serif italic text-xs">
                                        Asset Integrity Manager
                                    </div>
                                    <div className="text-[9px] text-slate-500">Date: {new Date().toLocaleDateString("en-GB")}</div>
                                </div>
                            </div>

                            <div className="border-t border-black pt-2 flex items-center justify-between text-[9px] text-slate-500 font-mono">
                                <span>CONFIDENTIALITY: STRICTLY FOR PETRONAS / OFFSHORE ASSET INTEGRITY USE</span>
                                <span>PAGE 1 OF 1</span>
                            </div>
                        </div>
                    </div>
                        );
                    })()}
                </DialogContent>
            </Dialog>
        </div>
    );
}
