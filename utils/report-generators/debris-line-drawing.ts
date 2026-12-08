import {
    SketchHeaderMeta,
    SketchMember,
    chooseDebrisSketchView,
    chooseElevationAxis,
    drawElevationView,
    drawPlanView,
    isAnodeMember,
    isPointMember,
    isWeldMember,
    memberLength,
    synthesizeFallbackMember
} from "./member-sketch";
import { buildDebrisItems, fetchStructureMembers, resolveRelevantElevations } from "./debris-location-report";
import { CanvasDoc } from "./canvas-doc";

/**
 * Line drawing (Debris Location sketch) for the inspection form.
 *
 * Re-uses the very same selection rules and renderers as the Debris Location report:
 *  - the record must carry a debris value (debris / debris_material / debris_desc), same filter as /api/reports/debris-location
 *  - seabed survey lines (code SD, QID S/BED..., types RSEAB / RSCOR) and gas / crater findings are excluded
 *  - the component must exist in the structure's 3D model (otherwise the report prints no sketch)
 *  - one view is chosen per component: 3D Face View or 3D Framing Plan (chooseDebrisSketchView)
 */

type StructureMember = SketchMember & { compId: number | null; isFoundation?: boolean };

const EMPTY_VALUE = /^(none|n\/a|na|no|nil|null|-)$/i;
const isFilled = (v: any) => v !== undefined && v !== null && String(v).trim() !== "" && !EMPTY_VALUE.test(String(v).trim());

const pick = (d: any, key: string): any => {
    if (!d || typeof d !== "object") return undefined;
    const lower = d[key];
    if (lower !== undefined && lower !== null && String(lower).trim() !== "") return lower;
    const upper = d[key.toUpperCase()];
    if (upper !== undefined && upper !== null && String(upper).trim() !== "") return upper;
    return undefined;
};

export interface DebrisLineDrawingInput {
    structureId: string | number | null | undefined;
    /** structure_components id of the inspected component */
    componentId?: number | string | null;
    componentQid?: string | null;
    componentCode?: string | null;
    /** inspection type code of the current form (e.g. GVI, RSEAB) */
    inspectionTypeCode?: string | null;
    /** live form values (dynamicProps) */
    formData: Record<string, any>;
    findingsText?: string;
    isAnomaly?: boolean;
    anomalyRefNo?: string;
    /** Skip the debris-field check (used by QAQC Missing Attachments so any 3D component can generate a sketch) */
    skipDebrisFilter?: boolean;
    meta?: SketchHeaderMeta;
}

/** Same "is this a debris record?" test the Debris Location report applies on the server */
export const isDebrisLineDrawingEligible = (input: Pick<DebrisLineDrawingInput, "componentQid" | "componentCode" | "inspectionTypeCode" | "formData">): boolean => {
    const d = input.formData || {};
    const category = String(pick(d, "category") || "").toLowerCase();
    if (category.includes("gas") || category.includes("crater")) return false;
    if (!(isFilled(pick(d, "debris")) || isFilled(pick(d, "debris_material")) || isFilled(pick(d, "debris_desc")))) return false;

    const code = String(input.componentCode || "").toUpperCase();
    const qid = String(input.componentQid || "").toUpperCase();
    const type = String(input.inspectionTypeCode || d.insp_type || "").toUpperCase();
    if (code === "SD" || qid.startsWith("S/BED") || type === "RSEAB" || type === "RSCOR") return false;
    return true;
};

const membersCache = new Map<string, Promise<StructureMember[]>>();
const resolvedMembersCache = new Map<string, StructureMember[]>();

const loadMembers = (structureId: string | number): Promise<StructureMember[]> => {
    const key = String(structureId);
    let p = membersCache.get(key);
    if (!p) {
        p = fetchStructureMembers(structureId).catch(() => [] as StructureMember[]);
        membersCache.set(key, p);
        // keep resolved members for instant synchronous lookup; do not cache failures / empty results
        p.then(r => {
            if (r && r.length > 0) {
                resolvedMembersCache.set(key, r);
            } else {
                membersCache.delete(key);
            }
        });
    }
    return p;
};

/** Returns cached 3D members synchronously if already fetched, or null if not yet loaded */
export const getCachedLineDrawingMembers = (structureId: string | number | null | undefined): StructureMember[] | null => {
    if (!structureId) return null;
    const raw = String(structureId);
    const id = raw.includes("-") ? raw.split("-")[1] : raw;
    if (!id || isNaN(Number(id)) || Number(id) === 0) return null;
    return resolvedMembersCache.get(String(Number(id))) || null;
};

/** Warms the 3D geometry cache so the "Add Line Drawing" button can appear instantly later */
export const prefetchLineDrawingGeometry = (structureId: string | number | null | undefined) => {
    if (!structureId) return;
    const raw = String(structureId);
    const id = raw.includes("-") ? raw.split("-")[1] : raw;
    if (!id || isNaN(Number(id)) || Number(id) === 0) return;
    void loadMembers(String(Number(id)));
};

/** Ensures the 3D geometry for `structureId` is loaded and returns true if any 3D members exist */
export const ensureLineDrawingGeometry = async (structureId: string | number | null | undefined): Promise<boolean> => {
    if (!structureId) return false;
    const raw = String(structureId);
    const id = raw.includes("-") ? raw.split("-")[1] : raw;
    if (!id || isNaN(Number(id)) || Number(id) === 0) return false;
    const members = await loadMembers(String(Number(id)));
    return Boolean(members && members.length > 0);
};

const resolvedIndexCache = new Map<string, { byCompId: Set<number>; byQid: Set<string>; members: StructureMember[] }>();

const getResolvedIndex = (structureId: string | number | null | undefined) => {
    if (!structureId) return null;
    const raw = String(structureId);
    const id = raw.includes("-") ? raw.split("-")[1] : raw;
    if (!id || isNaN(Number(id)) || Number(id) === 0) return null;
    const key = String(Number(id));
    const members = resolvedMembersCache.get(key);
    if (!members || members.length === 0) return null;
    let idx = resolvedIndexCache.get(key);
    if (!idx || idx.members !== members) {
        const byCompId = new Set<number>();
        const byQid = new Set<string>();
        members.forEach(m => {
            if (m.compId) byCompId.add(m.compId);
            const q = m.qid.toUpperCase();
            if (q && !m.isFoundation) byQid.add(q);
            else if (q && m.isFoundation && m.code === "LG") {
                byQid.add(q);
                byQid.add(`LEG ${q}`);
                byQid.add(`LG ${q}`);
            }
        });
        idx = { byCompId, byQid, members };
        resolvedIndexCache.set(key, idx);
    }
    return idx;
};

/** Fast check (no full clone) for whether a component can be drawn in the 3D sketch once geometry is loaded */
export const canBuildLineDrawingSync = (
    structureId: string | number | null | undefined,
    componentId?: number | string | null,
    componentQid?: string | null,
    componentCode?: string | null,
    elevation?: number | string | null
): boolean => {
    const idx = getResolvedIndex(structureId);
    if (!idx) return false;
    const code = String(componentCode || "").toUpperCase();
    const qid = String(componentQid || "").trim();
    if (code === "SD" || qid.toUpperCase().startsWith("S/BED")) return false;
    const cid = Number(componentId);
    if (Number.isFinite(cid) && cid > 0 && idx.byCompId.has(cid)) return true;
    if (qid && idx.byQid.has(qid.toUpperCase())) return true;
    if (qid && synthesizeFallbackMember(qid, code, elevation ?? null, idx.members)) return true;
    return false;
};

export interface DebrisLineDrawingPrepared {
    member: SketchMember;
    contextMembers: SketchMember[];
    allMembers: SketchMember[];
    flags: ReturnType<typeof buildDebrisItems>[number]["flag"][];
    relevantElevs: number[];
    viewMode: "face" | "plan";
    meta: SketchHeaderMeta;
}

const buildPreparedFromMembers = (input: DebrisLineDrawingInput, source: StructureMember[]): DebrisLineDrawingPrepared | null => {
    if (!source || source.length === 0) return null;

    // Clone so highlighting never leaks between drawings
    const clones: StructureMember[] = source.map(m => ({ ...m }));
    if ((source as any).platformSpec) (clones as any).platformSpec = (source as any).platformSpec;
    if ((source as any).platformFaces) (clones as any).platformFaces = (source as any).platformFaces;

    const byCompId = new Map<number, StructureMember>();
    const byQid = new Map<string, StructureMember>();
    clones.forEach(m => {
        if (m.compId && !byCompId.has(m.compId)) byCompId.set(m.compId, m);
        else if (m.compId && memberLength(byCompId.get(m.compId)!) < 0.05 && memberLength(m) >= 0.05) byCompId.set(m.compId, m);
        const key = m.qid.toUpperCase();
        if (key && !m.isFoundation && !byQid.has(key)) byQid.set(key, m);
        else if (key && m.isFoundation && m.code === "LG") {
            if (!byQid.has(key)) byQid.set(key, m);
            if (!byQid.has(`LEG ${key}`)) byQid.set(`LEG ${key}`, m);
            if (!byQid.has(`LG ${key}`)) byQid.set(`LG ${key}`, m);
        }
    });

    const d = input.formData || {};
    const compId = Number(input.componentId);
    const qid = String(input.componentQid || "").trim();
    const elevRaw = pick(d, "elevation");
    const elevation = elevRaw !== undefined && Number.isFinite(Number(elevRaw)) ? Number(elevRaw) : null;

    const member =
        (Number.isFinite(compId) && compId > 0 ? byCompId.get(compId) : undefined) ||
        (qid ? byQid.get(qid.toUpperCase()) : undefined) ||
        synthesizeFallbackMember(qid, input.componentCode || "", elevation, clones) ||
        null;
    if (!member) return null;

    const isAnomaly = Boolean(input.isAnomaly);
    member.hasAnomaly = isAnomaly;

    const record = {
        debris_type: pick(d, "debris") ?? "",
        debris_material: pick(d, "debris_material") ?? pick(d, "material") ?? "",
        debris_desc: pick(d, "debris_desc") ?? "",
        findings: input.findingsText || pick(d, "findings") || "",
        elevation,
        clock_raw: pick(d, "clock_position") ?? pick(d, "clk_pos") ?? pick(d, "clock_pos") ?? pick(d, "o_clock") ?? pick(d, "clock") ?? null,
        face: pick(d, "face") ?? "",
        component_qid: member.qid || qid,
        has_anomaly: isAnomaly,
        display_ref_no: isAnomaly ? (input.anomalyRefNo || "") : ""
    };
    const flags = buildDebrisItems([record], member).map(i => i.flag);
    const relevantElevs = resolveRelevantElevations([record], member, flags);

    const contextMembers: SketchMember[] = clones
        .filter(m => !isPointMember(m) || isAnodeMember(m) || isWeldMember(m))
        .slice(0, 5000);
    const spec = { ...((clones as any).platformSpec || {}) };
    (clones as any).platformSpec = spec;
    (contextMembers as any).platformSpec = spec;
    if ((clones as any).platformFaces) (contextMembers as any).platformFaces = (clones as any).platformFaces;

    return {
        member,
        contextMembers,
        allMembers: clones,
        flags,
        relevantElevs,
        viewMode: chooseDebrisSketchView(member, clones),
        meta: input.meta || {}
    };
};

/** Synchronous preparation when 3D geometry is already cached (returns undefined if cache is cold) */
export const prepareDebrisLineDrawingSync = (input: DebrisLineDrawingInput): DebrisLineDrawingPrepared | null | undefined => {
    if (!input.skipDebrisFilter && !isDebrisLineDrawingEligible(input)) return null;
    if (!input.structureId || String(input.structureId) === "0") return null;
    const cached = getCachedLineDrawingMembers(input.structureId);
    if (!cached) return undefined;
    return buildPreparedFromMembers(input, cached);
};

/** Locates the component in the 3D model and builds the debris flag. Returns null when no sketch should be shown. */
export const prepareDebrisLineDrawing = async (input: DebrisLineDrawingInput): Promise<DebrisLineDrawingPrepared | null> => {
    if (!input.skipDebrisFilter && !isDebrisLineDrawingEligible(input)) return null;
    if (!input.structureId || String(input.structureId) === "0") return null;

    const source = await loadMembers(input.structureId);
    return buildPreparedFromMembers(input, source);
};

/** Clean sketch-only geometry (no report header, compass, or legend footer) */
export const LINE_DRAWING_PANEL = { w: 190, h: 100, legendH: 0 };
export const LINE_DRAWING_PX_PER_MM = 8;

export const createLineDrawingCanvas = (): HTMLCanvasElement => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(LINE_DRAWING_PANEL.w * LINE_DRAWING_PX_PER_MM);
    canvas.height = Math.round((LINE_DRAWING_PANEL.h + LINE_DRAWING_PANEL.legendH) * LINE_DRAWING_PX_PER_MM);
    return canvas;
};

/** Renders only the clean 3D sketch onto a white canvas (no header banner, compass, or footer legend) */
export const renderDebrisLineDrawing = (prepared: DebrisLineDrawingPrepared, canvas: HTMLCanvasElement, _isPrintFriendly = false) => {
    const ctx = canvas.getContext("2d");
    if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const canvasDoc = new CanvasDoc(canvas, LINE_DRAWING_PX_PER_MM);
    const doc = canvasDoc.asJsPdf();
    const { member, contextMembers, allMembers, flags, relevantElevs, viewMode } = prepared;
    const panelBox = { x: 0, y: 0, w: LINE_DRAWING_PANEL.w, h: LINE_DRAWING_PANEL.h };

    if (viewMode === "face") {
        const axis = chooseElevationAxis(member, contextMembers);
        drawElevationView(doc, panelBox, contextMembers, member, flags, axis, relevantElevs, allMembers, { headerH: 0 });
    } else {
        drawPlanView(doc, panelBox, contextMembers, member, flags, relevantElevs, allMembers, null, { headerH: 0, hideCompass: true });
    }
};
