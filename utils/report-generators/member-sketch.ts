/**
 * member-sketch.ts
 *
 * Reusable vector drawing helpers that plot a structural member (from webapp_3d
 * start/end coordinates) and flag inspection findings on it, using jsPDF only.
 *
 * Coordinate convention (matches the 3D viewer): x / z are horizontal, y is
 * vertical (y = elevation in metres, MSL = 0).
 *
 * Views:
 *  - Elevation view (3D Face View)   : horizontal axis = x or z, vertical axis = y
 *  - Plan view (3D Framing Plan)     : horizontal axis = x, page-down axis = z (looking down)
 *  - Member detail                   : the member "unrolled" along its own axis, plus a clock
 *                                      cross-section showing the circumferential position
 */
import type { jsPDF } from "jspdf";

export type Vec3 = [number, number, number];
export type RGB = [number, number, number];

export interface SketchMember {
    qid: string;
    code?: string;
    start: Vec3;
    end: Vec3;
    sNode?: string;
    fNode?: string;
    sLeg?: string;
    fLeg?: string;
    face?: string;
    isFoundation?: boolean;
    compId?: number | null;
    associatedCompId?: number | null;
    hasAnomaly?: boolean;
    anomalyLabel?: string;
    clkPos?: string | number | null;
    dist?: number | null;
    elv1?: number | null;
    elv2?: number | null;
    thickness?: number | null;
}

export type MaterialClass = "metallic" | "non-metallic" | "unknown";

export interface DebrisFlag {
    /** Number printed inside the marker (1-based) */
    n: number;
    /** Position along the member, 0 = start node, 1 = end node */
    t: number;
    /** Clock angle in degrees. 0 = 12 o'clock (top), 90 = 3 o'clock, 180 = 6 o'clock */
    clockDeg: number;
    material: MaterialClass;
    /** Filled marker = touching / in contact with the member */
    touching: boolean;
    hazardous: boolean;
    /** True when position along / around the member was assumed (dashed outline) */
    approx: boolean;
    /** Optional callout tag text for 3D Face / Framing Plan views */
    label?: string;
    /**
     * Whether this finding is a raised anomaly (red) or non-anomaly observation (blue).
     * Defaults to true when omitted so anomaly-only callers keep red highlighting.
     */
    isAnomaly?: boolean;
}

export interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface SketchHeaderMeta {
    region?: string;
    field?: string;
    structure?: string;
    subtitle?: string;
}

export interface PlatformNorthSpec {
    nleg_t1?: string | null;
    nleg_t2?: string | null;
    north_side?: string | null;
    north_angle?: number | string | null;
    [key: string]: any;
}

export const FLAG_COLORS: Record<MaterialClass, RGB> = {
    metallic: [220, 38, 38],
    "non-metallic": [245, 158, 11],
    unknown: [100, 116, 139]
};

const BRAND: RGB = [7, 78, 136];
const HEADER_NAVY: RGB = [10, 48, 108];
const HEADER_BLUE: RGB = [18, 74, 150];
const GRID: RGB = [200, 200, 200];
const NODE_BORDER_BLUE: RGB = [59, 115, 185];
const LEG_BADGE_GREY: RGB = [112, 116, 124];
const CALLOUT_RED: RGB = [225, 24, 24];
const CALLOUT_BLUE: RGB = [29, 78, 216];
export const ANOMALY_FLAG_COLOR: RGB = [220, 38, 38];
export const NON_ANOMALY_FLAG_COLOR: RGB = [37, 99, 235];
export const NON_METALLIC_BORDER_COLOR: RGB = [245, 158, 11];

// ---------------------------------------------------------------- geometry --

export const toNum = (v: any, fallback = 0): number => {
    const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
    return Number.isFinite(n) ? n : fallback;
};

export const memberLength = (m: SketchMember): number =>
    Math.sqrt(
        (m.end[0] - m.start[0]) ** 2 +
        (m.end[1] - m.start[1]) ** 2 +
        (m.end[2] - m.start[2]) ** 2
    );

export const isPointMember = (m: SketchMember): boolean => memberLength(m) < 0.05;

/** A member is "horizontal" when its vertical change is small relative to its length */
export const isHorizontalMember = (m: SketchMember): boolean => {
    const len = memberLength(m);
    return len > 0 && Math.abs(m.end[1] - m.start[1]) < Math.max(0.05, len * 0.02);
};

export const isVerticalMember = (m: SketchMember): boolean => {
    const len = memberLength(m);
    if (len <= 0) return false;
    const horiz = Math.sqrt((m.end[0] - m.start[0]) ** 2 + (m.end[2] - m.start[2]) ** 2);
    return horiz < Math.max(0.05, len * 0.02);
};

/** True for vertical or battered columns/pipes (legs, piles, risers, conductors, caissons) */
export const isColumnOrPipeMember = (m: SketchMember): boolean => {
    const vert = Math.abs(m.end[1] - m.start[1]);
    if (vert < 1.0) return false;
    const horiz = Math.hypot(m.end[0] - m.start[0], m.end[2] - m.start[2]);
    const code = (m.code || "").toUpperCase();
    const qid = (m.qid || "").toUpperCase();
    if (["LG", "LEG", "PL", "PILE", "RS", "CS", "CA", "CD", "CON", "JT", "IT"].includes(code)) return true;
    if (/^(LG|LEG|PL|PILE|RS|RISER|CS|CAIS|CD|COND|JT|IT)\b/.test(qid)) return true;
    return horiz / vert < 0.3;
};

export const isLegMember = (m: SketchMember): boolean => {
    const code = (m.code || "").toUpperCase();
    const qid = (m.qid || "").toUpperCase();
    return code === "LG" || code === "LEG" || /^(LG|LEG)\b/.test(qid);
};

export const isAnodeMember = (m: SketchMember): boolean => {
    const code = (m.code || "").toUpperCase();
    const qid = (m.qid || "").trim().toUpperCase();
    return code === "AN" || code.includes("ANOD") || /^(AN|BAN|ANODE)\b/.test(qid);
};

export const isWeldMember = (m: SketchMember): boolean => {
    const code = (m.code || "").toUpperCase();
    const qid = (m.qid || "").trim().toUpperCase();
    return ["WN", "WP", "ND"].includes(code) || /^(WN|WP|ND|NODE)\b/.test(qid);
};

export const isHomMember = (m: SketchMember): boolean => {
    const code = (m.code || "").toUpperCase();
    const qid = (m.qid || "").trim().toUpperCase();
    return ["HM", "HOM"].includes(code) || /^(HM|HOM)\b/.test(qid);
};

export const isPileMember = (m: SketchMember): boolean => {
    const code = (m.code || "").toUpperCase();
    const qid = (m.qid || "").trim().toUpperCase();
    return ["PL", "PILE"].includes(code) || /^(PL|PILE)\b/.test(qid);
};

/** True for skirt/pile sleeves, pile guides, yoke plates, mudmat/seabed foundation items (secondary to main jacket leg nodes) */
const isPileOrSkirtComponent = (m: SketchMember): boolean => {
    const code = (m.code || "").trim().toUpperCase();
    const qid = (m.qid || "").trim().toUpperCase();
    if (["PL", "PILE", "PG", "YP", "PC", "SD"].includes(code)) return true;
    if (/^(?:PL|PILE|PG|SKIRT|SLEEVE|YOKE|YP|MUDMAT|S\/BED)\b/.test(qid)) return true;
    if (/\b(?:PILE\s*LEG|SKIRT\s*PG|YOKE\s*PLT)\b/.test(qid)) return true;
    return false;
};

export const isRiserMember = (m: SketchMember): boolean => {
    const code = (m.code || "").toUpperCase();
    const qid = (m.qid || "").trim().toUpperCase();
    return code === "RS" || /^(RS|RISER|R\d+[-_])\b/.test(qid);
};

export const isClampMember = (m: SketchMember): boolean => {
    const code = (m.code || "").toUpperCase();
    const qid = (m.qid || "").trim().toUpperCase();
    return (code === "CL" || code === "RC" || /\b(SUPP|CLP|CLAMP)\b/.test(qid)) && !isWeldMember(m);
};

/** True for non-structural internal appurtenances that shouldn't clutter the primary jacket framing sketch */
const isAppurtenanceMember = (m: SketchMember): boolean => {
    const code = (m.code || "").toUpperCase();
    const qid = (m.qid || "").toUpperCase();
    if (["RS", "CS", "CA", "CD", "CON", "JT", "IT", "AN", "CL", "WP", "WN", "ND", "CF", "CG", "PG", "FV", "YP", "FA"].includes(code)) return true;
    if (/^(RS|RISER|CS|CAIS|CD|COND|JT|IT|AN|BAN|ANODE|WN|WP|ND|CGF|PG|FV|YOKE|FACE)\b/.test(qid)) return true;
    return false;
};

/**
 * Decides whether a debris target component should be shown in the 3D Face View ("face")
 * or the 3D Framing Plan / Elevation View ("plan"):
 *  - Anodes (AN) and Node Welds (WN) follow their host structural member.
 *  - Horizontal framing & interior components (HOM/HM, HDM/HD, CGF/CF) -> "plan".
 *  - Vertical / inclined face components (VEM/VM, VDM/VD, Legs, Pile Legs, Risers,
 *    Caissons, J-Tubes, Clamps, Guards, Boat Landings, or any non-horizontal member) -> "face".
 */
export const chooseDebrisSketchView = (
    target: SketchMember,
    allMembers?: SketchMember[]
): "face" | "plan" => {
    let effective = target;
    if ((isAnodeMember(target) || isWeldMember(target)) && allMembers && allMembers.length > 0) {
        const structuralPool = allMembers.filter(m => !isAnodeMember(m) && !isWeldMember(m) && !isPointMember(m));
        const host = findHostStructuralMember(target, structuralPool);
        if (host) effective = host;
    }

    const code = (effective.code || "").trim().toUpperCase();
    const qid = (effective.qid || "").trim().toUpperCase();

    // Explicit horizontal / elevation framing components -> 3D Framing Plan (Elevation View)
    if (
        isHomMember(effective) ||
        ["HD", "HDM", "CF", "CG"].includes(code) ||
        /^(HD|HDM|CGF)\b/.test(qid)
    ) {
        return "plan";
    }

    // Explicit vertical / inclined face components -> 3D Face View
    if (
        ["VM", "VEM", "VD", "VDM", "PG", "BL", "RG", "SG", "CU", "CS", "CA", "JT", "IT", "RC", "CL"].includes(code) ||
        /^(VM|VEM|VD|VDM|PG|BL|RG|SG|CU|CS|CAIS|JT|IT)\b/.test(qid) ||
        /\b(?:PILE\s*GUIDE|SKIRT\s*PG)\b/.test(qid) ||
        isLegMember(effective) ||
        isPileMember(effective) ||
        isRiserMember(effective) ||
        isClampMember(effective) ||
        isColumnOrPipeMember(effective)
    ) {
        return "face";
    }

    // Geometry fallback: vertical or inclined members -> "face", horizontal / point -> "plan"
    if (!isPointMember(effective) && !isHorizontalMember(effective)) {
        return "face";
    }
    return "plan";
};

export const cleanNodeLabel = (raw?: string): string => {
    if (!raw) return "";
    let s = String(raw).trim();
    if (!s || /^(none|n\/a|na|null|-|leg|lg|hm|hom|vdm|hdm|fa|sd)$/i.test(s)) return "";
    s = s.replace(/^(?:WN|WP|NODE|ND)\s*[-_]?\s*/i, "").replace(/_[A-Z0-9]+$/i, "").trim();
    if (!s || /^(none|n\/a|na|null|-)$/i.test(s)) return "";
    return s.toUpperCase();
};

const normalizeNodeToken = (raw?: string): string => {
    const c = cleanNodeLabel(raw);
    if (!c) return "";
    return c.replace(/^N(?=\d)/i, "").toUpperCase();
};

export const formatWeldNodeLabel = (raw?: string): string => {
    // Node labels are shown as the bare node number, e.g. "378" (no "WN N" prefix)
    const cleaned = cleanNodeLabel(raw);
    if (!cleaned) return "";
    return cleaned.replace(/^N(?=\d)/i, "");
};

export const cleanLegLabel = (raw?: string): string => {
    if (!raw) return "";
    let s = String(raw).trim();
    if (!s || /^(none|n\/a|na|null|-)$/i.test(s)) return "";
    s = s.replace(/^(?:LEG|LG)[\s\-_]+/i, "").trim().toUpperCase();
    if (!/^[A-Z]{1,3}\d{0,2}$|^\d{1,2}[A-Z]{1,2}$/.test(s)) return "";
    return s;
};

/** Format elevation as e.g. "(+)3.000 m" or "(-)35.000 m" */
export const formatElev3D = (el: number): string => {
    const sign = el < -1e-4 ? "(-)" : "(+)";
    return `${sign}${Math.abs(el).toFixed(3)} m`;
};

const distPointToSegment3D = (p: Vec3, a: Vec3, b: Vec3): { dist: number; t: number; closest: Vec3 } => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const lenSq = dx * dx + dy * dy + dz * dz;
    if (lenSq < 1e-8) {
        return { dist: Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]), t: 0.5, closest: a };
    }
    const rawT = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy + (p[2] - a[2]) * dz) / lenSq;
    const t = Math.max(0, Math.min(1, rawT));
    const closest: Vec3 = [a[0] + dx * t, a[1] + dy * t, a[2] + dz * t];
    const dist = Math.hypot(p[0] - closest[0], p[1] - closest[1], p[2] - closest[2]);
    return { dist, t, closest };
};

/**
 * Finds the host/parent structural member for an anode (`AN`) or node weld (`WN`)
 * using `associatedCompId`, matching `(sNode, fNode)` span, single-node endpoint match,
 * or 3D proximity to a structural member segment.
 */
export const findHostStructuralMember = (
    comp: SketchMember,
    structuralMembers: SketchMember[],
    maxDist = 1.6
): SketchMember | null => {
    if (structuralMembers.length === 0) return null;

    // 1. Direct associatedCompId match
    if (comp.associatedCompId) {
        const byId = structuralMembers.find(m => m.compId && m.compId === comp.associatedCompId);
        if (byId) return byId;
    }

    // 2. Span node pair match (sNode + fNode)
    const cS = normalizeNodeToken(comp.sNode);
    const cF = normalizeNodeToken(comp.fNode);
    if (cS && cF && cS !== cF) {
        const bySpan = structuralMembers.find(m => {
            const mS = normalizeNodeToken(m.sNode);
            const mF = normalizeNodeToken(m.fNode);
            return (mS === cS && mF === cF) || (mS === cF && mF === cS);
        });
        if (bySpan) return bySpan;
    }

    // 3. Single node match for a weld (`WN N347`)
    if (isWeldMember(comp) && (cS || cF)) {
        const nodeTok = cS || cF;
        const candidates = structuralMembers.filter(m => {
            const mS = normalizeNodeToken(m.sNode);
            const mF = normalizeNodeToken(m.fNode);
            return mS === nodeTok || mF === nodeTok;
        });
        if (candidates.length > 0) {
            // Prefer non-leg framing member (e.g. HOM) at that node
            return candidates.find(m => !isLegMember(m)) || candidates[0];
        }
    }

    // 4. 3D geometric proximity to a structural segment
    const mid: Vec3 = [
        (comp.start[0] + comp.end[0]) / 2,
        (comp.start[1] + comp.end[1]) / 2,
        (comp.start[2] + comp.end[2]) / 2
    ];
    const isZero = Math.abs(mid[0]) < 1e-4 && Math.abs(mid[1]) < 1e-4 && Math.abs(mid[2]) < 1e-4;
    if (!isZero) {
        let best: SketchMember | null = null;
        let bestD = maxDist;
        for (const m of structuralMembers) {
            if (isPointMember(m)) continue;
            const { dist } = distPointToSegment3D(mid, m.start, m.end);
            if (dist <= bestD) {
                bestD = dist;
                best = m;
            }
        }
        if (best) return best;
    }

    return null;
};

/**
 * Synthesizes a 3D SketchMember for any component that wasn't directly stored in `webapp_3d`
 * (e.g. `LEG A1..B4`, `CGF022-49M`, `CON022/023`, `WN N6-N119`, `FV A3-70M`) using known nodes,
 * foundation legs, and elevations from `allMembers` so no component is left unplotted.
 */
export const synthesizeFallbackMember = (
    qidRaw: string,
    codeRaw: string | undefined,
    elevationRaw: number | string | null | undefined,
    allMembers: SketchMember[]
): SketchMember | null => {
    if (!allMembers || allMembers.length === 0) return null;
    const qid = String(qidRaw || "").trim();
    const qUpper = qid.toUpperCase();
    const code = String(codeRaw || "").trim().toUpperCase();

    // 1. Direct leg match (e.g. "LEG B3", "LG A1")
    const legClean = cleanLegLabel(qUpper);
    if (legClean) {
        const legMem = allMembers.find(m => isLegMember(m) && cleanLegLabel(m.sLeg || m.fLeg || m.qid) === legClean);
        if (legMem) return { ...legMem, qid: qid || legMem.qid };
    }

    // Parse elevation from record or QID suffix (e.g. "CGF022-49M", "FV A3-70M")
    let elev: number | null =
        elevationRaw !== null && elevationRaw !== undefined && String(elevationRaw).trim() !== "" && Number.isFinite(Number(elevationRaw))
            ? Number(elevationRaw)
            : null;
    if (elev === null) {
        const elMatch = qUpper.match(/([+-]?\d+(?:\.\d+)?)\s*M\b/i);
        if (elMatch) {
            const rawVal = parseFloat(elMatch[1]);
            if (Number.isFinite(rawVal)) {
                elev = elMatch[1].startsWith("+") ? Math.abs(rawVal) : -Math.abs(rawVal);
            }
        }
    }

    const findNodePt = (nodeTokRaw: string): Vec3 | null => {
        const tok = normalizeNodeToken(nodeTokRaw);
        if (!tok) return null;
        for (const m of allMembers) {
            if (isAnodeMember(m) || isClampMember(m)) continue;
            if (isWeldMember(m) && normalizeNodeToken(m.sNode) !== normalizeNodeToken(m.fNode) && memberLength(m) < 2.0) continue;
            if (normalizeNodeToken(m.sNode) === tok) return [...m.start] as Vec3;
            if (normalizeNodeToken(m.fNode) === tok) return [...m.end] as Vec3;
        }
        for (const m of allMembers) {
            if (normalizeNodeToken(m.sNode) === tok) return [...m.start] as Vec3;
            if (normalizeNodeToken(m.fNode) === tok) return [...m.end] as Vec3;
        }
        return null;
    };

    // 2. Node pair in QID (e.g. "WN N6-N119", "HOM N488-N489")
    const pairMatch = qUpper.match(/\b(N?\d+[A-Z]?)\s*-\s*(N?\d+[A-Z]?)\b/i);
    if (pairMatch) {
        const p1 = findNodePt(pairMatch[1]);
        const p2 = findNodePt(pairMatch[2]);
        if (p1 && p2) {
            return {
                qid,
                code: code || (qUpper.startsWith("WN") ? "WN" : "HM"),
                start: p1,
                end: p2,
                sNode: pairMatch[1],
                fNode: pairMatch[2]
            };
        }
        if (p1 || p2) {
            const p = (p1 || p2)!;
            return {
                qid,
                code: code || "WN",
                start: [p[0] - 0.15, p[1], p[2]],
                end: [p[0] + 0.15, p[1], p[2]],
                sNode: pairMatch[1],
                fNode: pairMatch[2]
            };
        }
    }

    // 3. Single node in QID (e.g. "WN N768-SUPP-49M", "PG N698")
    const singleNodeMatch = qUpper.match(/(?:WN|WP|ND|NODE|PG)\s*[-_]?\s*(N?\d+[A-Z]?)\b/i);
    if (singleNodeMatch) {
        const p = findNodePt(singleNodeMatch[1]);
        if (p) {
            return {
                qid,
                code: code || "WN",
                start: [p[0] - 0.15, p[1], p[2]],
                end: [p[0] + 0.15, p[1], p[2]],
                sNode: singleNodeMatch[1],
                fNode: singleNodeMatch[1]
            };
        }
    }

    // 4. Leg token in QID (e.g. "FV A3-70M", "PILE LEG A2-1", "YOKE PLT A2-1-49M")
    const legTokens = qUpper.match(/\b([A-Z]\d+)\b/g);
    const legs = allMembers.filter(m => isLegMember(m));
    if (legTokens && legTokens.length >= 1 && legs.length > 0) {
        const tok = cleanLegLabel(legTokens[0]);
        const legMem = legs.find(l => cleanLegLabel(l.sLeg || l.fLeg || l.qid) === tok) || legs[0];
        const targetY = elev ?? (legMem.start[1] + legMem.end[1]) / 2;
        const dy = legMem.end[1] - legMem.start[1];
        const t = Math.abs(dy) > 1e-6 ? (targetY - legMem.start[1]) / dy : 0.5;
        const pt = lerp3(legMem.start, legMem.end, t);
        return {
            qid,
            code: code || "CL",
            start: [pt[0] - 0.25, targetY, pt[2]],
            end: [pt[0] + 0.25, targetY, pt[2]],
            sLeg: tok,
            fLeg: tok
        };
    }

    // 5. Fallback by elevation or conductor/guide-frame level (e.g. "CGF022-49M", "CON022")
    const targetY = elev ?? -49;
    const sameLevel = allMembers.filter(
        m => !isPointMember(m) && Math.abs((m.start[1] + m.end[1]) / 2 - targetY) <= 3.0
    );
    const pool = sameLevel.length > 0 ? sameLevel : allMembers.filter(m => !isPointMember(m));
    if (pool.length > 0) {
        const cx = pool.reduce((acc, m) => acc + (m.start[0] + m.end[0]) / 2, 0) / pool.length;
        const cz = pool.reduce((acc, m) => acc + (m.start[2] + m.end[2]) / 2, 0) / pool.length;
        if (code === "CD" || qUpper.startsWith("CON")) {
            return {
                qid,
                code: "CD",
                start: [cx, 3, cz],
                end: [cx, targetY, cz]
            };
        }
        return {
            qid,
            code: code || "HM",
            start: [cx - 1.2, targetY, cz],
            end: [cx + 1.2, targetY, cz]
        };
    }

    return null;
};

/**
 * Resolves 3D start/end coordinates for attached anodes (`AN`) and node welds (`WN`)
 * along their host structural members and propagates anomaly flags to host members.
 */
const resolveAndAttachAnodesAndWelds = (
    structuralMembers: SketchMember[],
    candidates: SketchMember[],
    checkInView: (m: SketchMember, host: SketchMember | null) => boolean
): SketchMember[] => {
    const matchedByHost = new Map<SketchMember, SketchMember[]>();
    const standalone: { comp: SketchMember; host: SketchMember | null }[] = [];
    const seenQids = new Set<string>();

    for (const c of candidates) {
        if (!isAnodeMember(c) && !isWeldMember(c)) continue;
        const qKey = `${(c.code || "").toUpperCase()}:${(c.qid || "").toUpperCase()}`;
        if (qKey !== ":" && seenQids.has(qKey)) continue;

        const host = findHostStructuralMember(c, structuralMembers);
        if (!checkInView(c, host)) continue;

        if (qKey !== ":") seenQids.add(qKey);

        if (c.hasAnomaly && host) {
            host.hasAnomaly = true;
            if (!host.anomalyLabel && (c.anomalyLabel || c.qid)) {
                host.anomalyLabel = c.anomalyLabel || c.qid;
            }
        }

        const mid: Vec3 = [
            (c.start[0] + c.end[0]) / 2,
            (c.start[1] + c.end[1]) / 2,
            (c.start[2] + c.end[2]) / 2
        ];
        const isZero = Math.abs(mid[0]) < 1e-4 && Math.abs(mid[1]) < 1e-4 && Math.abs(mid[2]) < 1e-4;
        if (isAnodeMember(c) && host && (isZero || isPointMember(c))) {
            if (!matchedByHost.has(host)) matchedByHost.set(host, []);
            matchedByHost.get(host)!.push(c);
        } else {
            standalone.push({ comp: c, host });
        }
    }

    const resolved: SketchMember[] = [];

    // Space attached anodes along their host member and orient along host axis
    matchedByHost.forEach((anodes, host) => {
        anodes.sort((a, b) => (a.qid || "").localeCompare(b.qid || "", undefined, { numeric: true }));
        const dx = host.end[0] - host.start[0];
        const dy = host.end[1] - host.start[1];
        const dz = host.end[2] - host.start[2];
        const len = Math.hypot(dx, dy, dz) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const uz = dz / len;
        const count = anodes.length;

        anodes.forEach((an, idx) => {
            const mid: Vec3 = [
                (an.start[0] + an.end[0]) / 2,
                (an.start[1] + an.end[1]) / 2,
                (an.start[2] + an.end[2]) / 2
            ];
            const isZero = Math.abs(mid[0]) < 1e-4 && Math.abs(mid[1]) < 1e-4 && Math.abs(mid[2]) < 1e-4;
            const { dist, closest } = distPointToSegment3D(mid, host.start, host.end);
            const t = (idx + 1) / (count + 1);
            const center: Vec3 = !isZero && dist < 1.2 ? closest : lerp3(host.start, host.end, t);
            const halfSpan = Math.min(0.35, len * 0.15);
            resolved.push({
                ...an,
                start: [center[0] - ux * halfSpan, center[1] - uy * halfSpan, center[2] - uz * halfSpan],
                end: [center[0] + ux * halfSpan, center[1] + uy * halfSpan, center[2] + uz * halfSpan]
            });
        });
    });

    standalone.forEach(({ comp, host }) => {
        if (host && !isPointMember(host)) {
            const dx = host.end[0] - host.start[0];
            const dy = host.end[1] - host.start[1];
            const dz = host.end[2] - host.start[2];
            const len = Math.hypot(dx, dy, dz) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const uz = dz / len;

            let center: Vec3 = [
                (comp.start[0] + comp.end[0]) / 2,
                (comp.start[1] + comp.end[1]) / 2,
                (comp.start[2] + comp.end[2]) / 2
            ];
            const isZero = Math.abs(center[0]) < 1e-4 && Math.abs(center[1]) < 1e-4 && Math.abs(center[2]) < 1e-4;
            if (isZero) {
                const cTok = normalizeNodeToken(comp.sNode || comp.fNode || comp.qid);
                if (cTok && normalizeNodeToken(host.sNode) === cTok) center = [...host.start] as Vec3;
                else if (cTok && normalizeNodeToken(host.fNode) === cTok) center = [...host.end] as Vec3;
                else center = lerp3(host.start, host.end, 0.5);
            } else if (isWeldMember(comp)) {
                const cTok = normalizeNodeToken(comp.sNode || comp.fNode || comp.qid);
                if (cTok && normalizeNodeToken(host.sNode) === cTok) {
                    // Offset slightly inward from node so weld collar on member is visible next to leg/joint
                    const inset = Math.min(0.65, len * 0.14);
                    center = [host.start[0] + ux * inset, host.start[1] + uy * inset, host.start[2] + uz * inset];
                } else if (cTok && normalizeNodeToken(host.fNode) === cTok) {
                    const inset = Math.min(0.65, len * 0.14);
                    center = [host.end[0] - ux * inset, host.end[1] - uy * inset, host.end[2] - uz * inset];
                }
            }

            const halfSpan = isAnodeMember(comp) ? 0.35 : 0.15;
            resolved.push({
                ...comp,
                start: [center[0] - ux * halfSpan, center[1] - uy * halfSpan, center[2] - uz * halfSpan],
                end: [center[0] + ux * halfSpan, center[1] + uy * halfSpan, center[2] + uz * halfSpan]
            });
        } else {
            resolved.push(comp);
        }
    });

    return resolved;
};

const extractDistinctFramingElevations = (horizontals: SketchMember[], clusterTol = 1.2): number[] => {
    const rawYs = horizontals
        .map(m => (m.start[1] + m.end[1]) / 2)
        .filter(y => Number.isFinite(y))
        .sort((a, b) => b - a); // descending (top to bottom)

    const clusters: { sum: number; count: number; avg: number }[] = [];
    for (const y of rawYs) {
        const found = clusters.find(c => Math.abs(c.avg - y) <= clusterTol);
        if (found) {
            found.sum += y;
            found.count += 1;
            found.avg = found.sum / found.count;
        } else {
            clusters.push({ sum: y, count: 1, avg: y });
        }
    }
    return clusters.map(c => Math.round(c.avg * 1000) / 1000).sort((a, b) => b - a);
};

const resolveActiveFramingElevs = (
    horizontals: SketchMember[],
    validElevs: number[],
    tolerance = 1.5
): number[] => {
    const activeFramingElevs: number[] = [];
    for (const elv of validElevs) {
        const directMatches = horizontals.filter(
            m => Math.abs(m.start[1] - elv) <= tolerance && Math.abs(m.end[1] - elv) <= tolerance
        );
        if (directMatches.length > 0) {
            const avgY = directMatches.reduce((acc, m) => acc + (m.start[1] + m.end[1]) / 2, 0) / directMatches.length;
            activeFramingElevs.push(Math.round(avgY * 100) / 100);
        } else if (horizontals.length > 0) {
            let bestY = (horizontals[0].start[1] + horizontals[0].end[1]) / 2;
            let bestDist = Math.abs(bestY - elv);
            for (const m of horizontals) {
                const y = (m.start[1] + m.end[1]) / 2;
                const d = Math.abs(y - elv);
                if (d < bestDist) {
                    bestDist = d;
                    bestY = y;
                }
            }
            activeFramingElevs.push(Math.round(bestY * 100) / 100);
        } else {
            activeFramingElevs.push(elv);
        }
    }
    return activeFramingElevs;
};

/**
 * Filters 3D structure context members down to the relevant elevation(s) for a Plan View:
 *  - Keeps only horizontal framing members & plan braces at the target elevation(s) (within tolerance).
 *    If no horizontal framing exists right at a mid-bay elevation, snaps to the nearest
 *    horizontal framing elevation so the plan view still shows a single relevant level.
 *  - Slices vertical/battered legs at the target elevation(s) so they render as
 *    3D corner leg cans at that elevation rather than full-height batter lines.
 *  - Includes anodes (`AN`) and node welds (`WN`) attached to the plan framing or at the active elevation.
 */
export const filterPlanContextForElevations = (
    context: SketchMember[],
    elevations: number[],
    tolerance = 1.5,
    extraComponents?: SketchMember[]
): SketchMember[] => {
    const validElevs = elevations.filter(e => Number.isFinite(e));
    if (validElevs.length === 0) return context;

    const structuralHorizontals = context.filter(
        m => !isPointMember(m) && !isAppurtenanceMember(m) && Math.abs(m.start[1] - m.end[1]) < 1.0
    );
    const fallbackHorizontals = structuralHorizontals.length > 0
        ? structuralHorizontals
        : context.filter(m => !isPointMember(m) && !isAnodeMember(m) && !isWeldMember(m) && Math.abs(m.start[1] - m.end[1]) < 1.0);

    const activeFramingElevs = resolveActiveFramingElevs(fallbackHorizontals, validElevs, tolerance);
    // Use the single primary framing level closest to the target/debris so battered jackets
    // never superimpose multiple concentric framing levels or duplicate leg cans in Plan View.
    const primaryPlanElevs = activeFramingElevs.length > 0 ? [activeFramingElevs[0]] : [validElevs[0]];

    const out: SketchMember[] = [];

    // 1. Horizontal perimeter & plan X-brace members at the primary framing elevation
    for (const m of fallbackHorizontals) {
        const matches = primaryPlanElevs.some(
            elv => Math.abs(m.start[1] - elv) <= tolerance && Math.abs(m.end[1] - elv) <= tolerance
        );
        if (matches) out.push({ ...m });
    }

    // 2. Cross-sections of vertical / battered jacket legs at the primary framing elevation (at most 1 per leg ID)
    const columnCandidates = context.filter(m => isLegMember(m));
    const jacketVmCandidates = columnCandidates.length > 0
        ? []
        : context.filter(m => {
            const code = (m.code || "").toUpperCase();
            const qid = (m.qid || "").toUpperCase();
            const sL = cleanLegLabel(m.sLeg);
            const fL = cleanLegLabel(m.fLeg);
            return (code === "VM" || code === "VEM" || /^VEM\b/.test(qid))
                && !isPileOrSkirtComponent(m)
                && memberLength(m) >= 2.5
                && (!sL || !fL || sL === fL);
        });
    const nonPileColumns = columnCandidates.length > 0 || jacketVmCandidates.length > 0
        ? []
        : context.filter(m => isColumnOrPipeMember(m) && !isPileOrSkirtComponent(m) && !isRiserMember(m) && !isAppurtenanceMember(m));
    const colsToUse = columnCandidates.length > 0
        ? columnCandidates
        : jacketVmCandidates.length > 0
            ? jacketVmCandidates
            : nonPileColumns.length > 0
                ? nonPileColumns
                : context.filter(m => isColumnOrPipeMember(m));
    const seenLegLabels = new Set<string>();

    for (const m of colsToUse) {
        const minY = Math.min(m.start[1], m.end[1]);
        const maxY = Math.max(m.start[1], m.end[1]);
        const dy = m.end[1] - m.start[1];
        const legLbl = cleanLegLabel(m.sLeg || m.fLeg || (isLegMember(m) ? m.qid : ""));
        if (legLbl && seenLegLabels.has(legLbl)) continue;

        for (const elv of primaryPlanElevs) {
            // True jacket legs (isLegMember) always span the full jacket height; extrapolate along their
            // batter line even if foundationMembers had a shorter default Y range than the deepest level.
            if (!isLegMember(m) && (elv < minY - 2.0 || elv > maxY + 2.0)) continue;
            const rawT = Math.abs(dy) > 1e-6 ? (elv - m.start[1]) / dy : 0.5;
            const t = isLegMember(m) ? rawT : Math.min(1, Math.max(0, rawT));
            const pt = lerp3(m.start, m.end, t);
            if (legLbl) seenLegLabels.add(legLbl);
            out.push({
                ...m,
                qid: m.qid,
                code: m.code,
                start: [pt[0], elv - 0.1, pt[2]],
                end: [pt[0], elv + 0.1, pt[2]],
                sLeg: legLbl || m.sLeg,
                fLeg: legLbl || m.fLeg,
                isFoundation: m.isFoundation
            });
        }
    }

    // 3. Include Anodes (AN) and Node Welds (WN) on this framing level
    const allCandidates = extraComponents ? [...context, ...extraComponents] : context;
    const framingOnly = out.filter(m => !isLegMember(m) && !isColumnOrPipeMember(m));
    const attachedItems = resolveAndAttachAnodesAndWelds(
        framingOnly,
        allCandidates,
        (c, host) => {
            if (host) return true;
            const midY = (c.start[1] + c.end[1]) / 2;
            const isZero = Math.abs(c.start[0]) < 1e-4 && Math.abs(c.start[1]) < 1e-4 && Math.abs(c.start[2]) < 1e-4;
            if (!isZero && primaryPlanElevs.some(elv => Math.abs(midY - elv) <= tolerance)) {
                return true;
            }
            if (c.elv1 !== undefined && c.elv1 !== null && primaryPlanElevs.some(elv => Math.abs(Number(c.elv1) - elv) <= tolerance)) {
                return !isZero;
            }
            return false;
        }
    );
    out.push(...attachedItems);

    return out;
};

/** Interpolate a member's depth coordinate (`perpIdx`) at elevation `y` (handles battered legs/columns). */
const depthAtElevation = (m: SketchMember, y: number, perpIdx: 0 | 2): number => {
    const dy = m.end[1] - m.start[1];
    if (Math.abs(dy) > 1.0) {
        const t = (y - m.start[1]) / dy;
        return m.start[perpIdx] + (m.end[perpIdx] - m.start[perpIdx]) * t;
    }
    return (m.start[perpIdx] + m.end[perpIdx]) / 2;
};

/**
 * Extracts `sLeg`, `fLeg`, `compFace`, and `qId` for a SketchMember using the exact same rules
 * as `getLegEndpoints` in `Structural3DViewer.tsx`.
 */
export const getMemberLegEndpoints = (m: SketchMember) => {
    let sLeg = cleanLegLabel(m.sLeg);
    let fLeg = cleanLegLabel(m.fLeg);

    if (!sLeg && m.sNode) {
        const match = String(m.sNode).toUpperCase().trim().match(/([A-Z]+\d+)/);
        if (match) sLeg = cleanLegLabel(match[1]);
    }
    if (!fLeg && m.fNode) {
        const match = String(m.fNode).toUpperCase().trim().match(/([A-Z]+\d+)/);
        if (match) fLeg = cleanLegLabel(match[1]);
    }

    const qId = String(m.qid || "").toUpperCase().trim();
    if (!sLeg || !fLeg) {
        const legsInQId = qId.match(/\b([A-Z]+\d+)\b/g);
        if (legsInQId && legsInQId.length >= 1) {
            if (!sLeg) sLeg = cleanLegLabel(legsInQId[0]);
            if (!fLeg && legsInQId.length >= 2) fLeg = cleanLegLabel(legsInQId[1]);
        }
    }

    const compFace = (m.isFoundation && (m.code || "").toUpperCase() === "FA")
        ? ""
        : String(m.face || "").toUpperCase().trim();

    return { sLeg, fLeg, compFace, qId };
};

/**
 * Checks whether a SketchMember belongs to `faceName` (e.g. "ROW A", "ROW B", "ROW 1", "ROW 2")
 * using the exact same face filter rules as `isComponentOnFace` in `Structural3DViewer.tsx`.
 */
export const isMemberOnFace = (m: SketchMember, faceName: string, faces: any[] = []): boolean => {
    if (m.isFoundation && (m.code || "").toUpperCase() === "FA") return false;

    const fUpper = String(faceName || "").toUpperCase().trim();
    if (!fUpper) return false;
    const cleanFace = fUpper.replace(/^ROW\s*|^FACE\s*/i, "").trim();

    const { sLeg, fLeg, compFace, qId } = getMemberLegEndpoints(m);

    // 1. Explicit Component Specifications FACE Field Check (if specified)
    if (compFace) {
        if (compFace === "N/A" || compFace === "NA" || compFace === "NONE") {
            return fUpper === compFace;
        }

        const compFacesArray = compFace.split(",").map(f => f.trim()).filter(Boolean);
        const isMatch = compFacesArray.some(cf => {
            const cleanCompFace = cf.replace(/^ROW\s*|^FACE\s*/i, "").trim();
            return cf === fUpper || cleanCompFace === cleanFace || cf.includes(cleanFace) || fUpper.includes(cleanCompFace);
        });

        return isMatch;
    }

    // 2. Strict Row Letter match (e.g. "ROW A", "FACE A", "A") for unassigned components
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

    // 3. Strict Column Number match (e.g. "ROW 1", "FACE 1", "1") for unassigned components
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

    // 4. Check platform_faces object definition from DB
    const faceObj = faces.find(
        f => (f?.face || "").toUpperCase().trim() === fUpper || (f?.face || "").toUpperCase().trim() === cleanFace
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

    // 5. Composite leg pair face (e.g., "A1A3", "A1-A3", "A2B2", "FACE A1-B1")
    const pairTokens = cleanFace.split(/[\s\-]+/).filter(Boolean);
    if (pairTokens.length >= 2) {
        if (sLeg && fLeg && sLeg !== fLeg) {
            if (pairTokens.includes(sLeg) && pairTokens.includes(fLeg)) return true;
        } else {
            if (pairTokens.includes(sLeg) || pairTokens.includes(fLeg)) return true;
        }
    }

    // 6. Foundation leg member check (e.g. leg-A1 or code === "LG")
    if (isLegMember(m)) {
        const legName = cleanLegLabel(sLeg || fLeg || qId);
        if (rowMatch && legName.startsWith(rowMatch[1].toUpperCase())) return true;
        if (colMatch && legName.endsWith(colMatch[1].toUpperCase())) return true;
    }

    return false;
};

const extractPlatformFaces = (context: SketchMember[], extraComponents?: SketchMember[]): any[] => {
    const rawFaces = (extraComponents as any)?.platformFaces || (context as any)?.platformFaces;
    if (Array.isArray(rawFaces) && rawFaces.length > 0) return rawFaces;
    return [];
};

const extractAvailableFaceNames = (context: SketchMember[], extraComponents?: SketchMember[]): string[] => {
    const faces = extractPlatformFaces(context, extraComponents);
    const set = new Set<string>();
    faces.forEach((f: any) => {
        const name = typeof f === "string" ? f : f?.face;
        if (name) set.add(String(name).toUpperCase().trim());
    });
    const pool = extraComponents ? [...context, ...extraComponents] : context;
    pool.forEach(m => {
        if (m.isFoundation && (m.code || "").toUpperCase() === "FA" && (m.face || m.qid)) {
            set.add(String(m.face || m.qid).toUpperCase().trim());
        } else if (m.face && !/^(N\/A|NA|NONE|-)$/i.test(m.face.trim())) {
            m.face.split(",").forEach(part => {
                const p = part.trim().toUpperCase();
                if (p) set.add(p);
            });
        }
    });
    return Array.from(set);
};

const matchCanonicalFaceName = (candidate: string, availableFaces: string[]): string => {
    const candUpper = String(candidate || "").toUpperCase().trim();
    if (!candUpper) return "";
    const cleanCand = candUpper.replace(/^ROW\s*|^FACE\s*/i, "").trim();

    if (availableFaces.length > 0) {
        const exact = availableFaces.find(f => f === candUpper);
        if (exact) return exact;
        const byClean = availableFaces.find(f => f.replace(/^ROW\s*|^FACE\s*/i, "").trim() === cleanCand);
        if (byClean) return byClean;
    }

    if (/^[A-Z]+$/i.test(cleanCand) || /^\d+$/i.test(cleanCand)) {
        return `ROW ${cleanCand}`;
    }
    if (candUpper.startsWith("ROW ") || candUpper.startsWith("FACE ")) {
        return candUpper;
    }
    return `ROW ${cleanCand}`;
};

/**
 * Filters 3D structure context members to the target member's jacket face (using the same
 * `isMemberOnFace` face filter as the 3D component, e.g. ROW A, ROW B, ROW 1, ROW 2)
 * and multi-bay elevation window for the 3D Face View (Elevation View):
 *  - Filters to the target member's 3D component face ("ROW A", "ROW 1", etc.) so front/back rows don't overlap.
 *  - Includes horizontal framing levels AND diagonal/K/X braces on that face so the truss bay structure
 *    matches the 3D Face View.
 *  - Clips vertical/battered legs to the displayed bay window.
 *  - Includes anodes (`AN`) and node welds (`WN`) on the active face & elevation window.
 */
export const filterElevationContextForElevations = (
    context: SketchMember[],
    target: SketchMember,
    elevations: number[],
    axis: "x" | "z",
    tolerance = 1.5,
    extraComponents?: SketchMember[]
): { members: SketchMember[]; activeElevs: number[]; clipMinY: number; clipMaxY: number } => {
    const validElevs = elevations.filter(e => Number.isFinite(e));
    const perpIdx: 0 | 2 = axis === "x" ? 2 : 0; // depth coordinate perpendicular to elevation view plane
    const targetDepthSpan = Math.abs(target.start[perpIdx] - target.end[perpIdx]);
    const targetMidY = (target.start[1] + target.end[1]) / 2;
    const targetDepth = (target.start[perpIdx] + target.end[perpIdx]) / 2;
    const depthTol = 4.2;
    let activePlaneDepth = targetDepth;

    const faces = extractPlatformFaces(context, extraComponents);
    const activeFaceName = resolveFaceSubtitle(target, context, axis, extraComponents);

    let planeContext = context.filter(m => !isPointMember(m) && !(m.isFoundation && (m.code || "").toUpperCase() === "FA"));
    const allLegs = planeContext.filter(m => isLegMember(m));

    // Primary filter: use the exact 3D component face filter (ROW A, ROW B, ROW 1, ROW 2, etc.)
    const onFaceBy3DFilter = activeFaceName
        ? planeContext.filter(m => isMemberOnFace(m, activeFaceName, faces))
        : [];
    const hasStructuralOnFace = onFaceBy3DFilter.some(m => !isLegMember(m) && !isAppurtenanceMember(m));

    if (hasStructuralOnFace) {
        planeContext = onFaceBy3DFilter;
        const faceLegs = planeContext.filter(m => isLegMember(m));
        if (faceLegs.length > 0) {
            activePlaneDepth = depthAtElevation(faceLegs[0], targetMidY, perpIdx);
        }
    } else if (targetDepthSpan < depthTol) {
        // Fallback only when components have no face/leg metadata at all
        const matchingLegs = allLegs.filter(l => Math.abs(depthAtElevation(l, targetMidY, perpIdx) - targetDepth) <= depthTol);
        const refLeg = matchingLegs[0] || null;
        const planeDepthAtY = (y: number) => (refLeg ? depthAtElevation(refLeg, y, perpIdx) : targetDepth);
        const faceTol = refLeg ? 2.8 : depthTol;
        const onPlane = planeContext.filter(m => {
            if (isLegMember(m)) return matchingLegs.includes(m);
            return (
                Math.abs(m.start[perpIdx] - planeDepthAtY(m.start[1])) <= faceTol &&
                Math.abs(m.end[perpIdx] - planeDepthAtY(m.end[1])) <= faceTol
            );
        });
        const hasLegsOnPlane = onPlane.some(m => isLegMember(m));
        if (onPlane.length > 0 && (hasLegsOnPlane || allLegs.length === 0)) {
            planeContext = onPlane;
        }
    } else {
        if (allLegs.length > 0) {
            const nearestLeg = allLegs.reduce((best, l) =>
                Math.abs(depthAtElevation(l, targetMidY, perpIdx) - target.start[perpIdx]) <
                Math.abs(depthAtElevation(best, targetMidY, perpIdx) - target.start[perpIdx])
                    ? l
                    : best
            , allLegs[0]);
            const nearestDepthAtMid = depthAtElevation(nearestLeg, targetMidY, perpIdx);
            activePlaneDepth = nearestDepthAtMid;
            const matchingLegs = allLegs.filter(
                l => Math.abs(depthAtElevation(l, targetMidY, perpIdx) - nearestDepthAtMid) <= depthTol
            );
            const planeDepthAtY = (y: number) => depthAtElevation(nearestLeg, y, perpIdx);
            const onNearestPlane = planeContext.filter(m => {
                if (isLegMember(m)) return matchingLegs.includes(m);
                return (
                    Math.abs(m.start[perpIdx] - planeDepthAtY(m.start[1])) <= 2.8 &&
                    Math.abs(m.end[perpIdx] - planeDepthAtY(m.end[1])) <= 2.8
                );
            });
            if (onNearestPlane.length > 0) planeContext = onNearestPlane;
        }
    }

    const structuralPlane = planeContext.filter(m => {
        // Keep Pile Legs (multi-node spans like PILE LEG B1-1..B4-1), Risers (RS), and Riser Clamps (CL) on the face
        if (isPileMember(m)) {
            const singleNodePile = Boolean(m.sNode && m.fNode && m.sNode === m.fNode) || Math.abs(memberLength(m) - 2.0) < 0.05;
            return !singleNodePile;
        }
        if (isRiserMember(m) || isClampMember(m)) return true;
        return !isAppurtenanceMember(m);
    });
    const workingPlane = structuralPlane.length > 0 ? structuralPlane : planeContext.filter(m => !isAnodeMember(m) && !isWeldMember(m));

    const horizontals = workingPlane.filter(
        m => !isPileMember(m) && !isRiserMember(m) && !isClampMember(m) && Math.abs(m.start[1] - m.end[1]) < 1.0
    );
    let allFaceElevs = extractDistinctFramingElevations(horizontals);
    if (allFaceElevs.length <= 1) {
        const braceEndpointAsHorizontals: SketchMember[] = workingPlane
            .filter(m => !isLegMember(m) && !isPileMember(m) && !isRiserMember(m) && !isClampMember(m))
            .flatMap(m => [
                { ...m, start: m.start, end: m.start },
                { ...m, start: m.end, end: m.end }
            ]);
        const fromEndpoints = extractDistinctFramingElevations(braceEndpointAsHorizontals);
        if (fromEndpoints.length > allFaceElevs.length) {
            allFaceElevs = fromEndpoints;
        }
    }

    const primaryElevs = validElevs.length > 0
        ? resolveActiveFramingElevs(horizontals, validElevs, tolerance)
        : [Math.round(((target.start[1] + target.end[1]) / 2) * 100) / 100];

    const targetMinY = Math.min(target.start[1], target.end[1], ...primaryElevs);
    const targetMaxY = Math.max(target.start[1], target.end[1], ...primaryElevs);

    // Select a multi-bay window of framing elevations around the target so the face truss looks complete
    let displayElevs: number[] = [];
    if (allFaceElevs.length > 0) {
        if (allFaceElevs.length <= 8) {
            displayElevs = [...allFaceElevs];
        } else {
            // Find indices covering [targetMinY, targetMaxY] and include neighbor framing levels above & below
            let firstIdx = allFaceElevs.findIndex(e => e <= targetMaxY + 1.5);
            if (firstIdx < 0) firstIdx = 0;
            let lastIdx = firstIdx;
            for (let i = firstIdx; i < allFaceElevs.length; i++) {
                if (allFaceElevs[i] >= targetMinY - 1.5) lastIdx = i;
            }
            const startIdx = Math.max(0, firstIdx - 2);
            const endIdx = Math.min(allFaceElevs.length - 1, Math.max(lastIdx + 1, startIdx + 4));
            displayElevs = allFaceElevs.slice(startIdx, endIdx + 1);
        }
    } else {
        displayElevs = primaryElevs;
    }

    const minE = Math.min(...displayElevs, targetMinY);
    const maxE = Math.max(...displayElevs, targetMaxY);
    const bayPad = 2.8;
    const clipMinY = minE - bayPad;
    const clipMaxY = maxE + bayPad;

    // Overall structure Y extent so battered jacket legs can be extrapolated cleanly across [clipMinY, clipMaxY]
    let structMinY = minE;
    let structMaxY = maxE;
    for (const m of context) {
        if (m.start[1] < structMinY) structMinY = m.start[1];
        if (m.end[1] < structMinY) structMinY = m.end[1];
        if (m.start[1] > structMaxY) structMaxY = m.start[1];
        if (m.end[1] > structMaxY) structMaxY = m.end[1];
    }

    const out: SketchMember[] = [];
    const horizIdx: 0 | 2 = axis === "x" ? 0 : 2;

    // 1. Horizontal, diagonal, and VEM vertical framing segments within [clipMinY, clipMaxY]
    //    (Never skip VEM bay segments here: only full-height LG foundation legs are handled in step 2)
    for (const m of workingPlane) {
        if (isLegMember(m) || isPileMember(m) || isRiserMember(m) || isClampMember(m)) continue;
        const mMinY = Math.min(m.start[1], m.end[1]);
        const mMaxY = Math.max(m.start[1], m.end[1]);
        if (mMinY >= clipMinY - tolerance && mMaxY <= clipMaxY + tolerance) {
            out.push({ ...m });
        }
    }

    // 2. Full-height vertical / battered jacket legs clipped to [clipMinY, clipMaxY] (deduplicated per leg ID)
    const seenElevLegs = new Set<string>();
    for (const m of workingPlane) {
        if (!isLegMember(m)) continue;
        const mMinY = Math.min(m.start[1], m.end[1], structMinY);
        const mMaxY = Math.max(m.start[1], m.end[1], structMaxY);
        if (mMaxY < clipMinY || mMinY > clipMaxY) continue;
        const y0 = Math.max(mMinY, clipMinY);
        const y1 = Math.min(mMaxY, clipMaxY);
        if (y1 - y0 < 0.2) continue;
        const dy = m.end[1] - m.start[1];
        const t0 = Math.abs(dy) > 1e-6 ? (y0 - m.start[1]) / dy : 0;
        const t1 = Math.abs(dy) > 1e-6 ? (y1 - m.start[1]) / dy : 1;
        const legLbl = cleanLegLabel(m.sLeg || m.fLeg || m.qid);
        if (legLbl && seenElevLegs.has(legLbl)) continue;
        if (legLbl) seenElevLegs.add(legLbl);
        out.push({
            ...m,
            qid: m.qid,
            code: m.code,
            start: lerp3(m.start, m.end, t0),
            end: lerp3(m.start, m.end, t1),
            sLeg: legLbl || m.sLeg,
            fLeg: legLbl || m.fLeg,
            isFoundation: m.isFoundation
        });
    }

    // 2b. Pile Legs (PL), Risers (RS), and Riser Clamps (CL) on this face
    const activeRisers: SketchMember[] = [];
    for (const m of workingPlane) {
        if (isPileMember(m)) {
            const mMinY = Math.min(m.start[1], m.end[1]);
            const mMaxY = Math.max(m.start[1], m.end[1]);
            if (mMaxY < clipMinY || mMinY > clipMaxY) continue;
            out.push({ ...m });
        } else if (isRiserMember(m)) {
            const mMinY = Math.min(m.start[1], m.end[1]);
            const mMaxY = Math.max(m.start[1], m.end[1]);
            if (mMaxY < clipMinY || mMinY > clipMaxY) continue;
            const y0 = Math.max(mMinY, clipMinY);
            const y1 = Math.min(mMaxY, clipMaxY);
            if (y1 - y0 < 0.2) continue;
            // Match computeRiserOffsetEndpoints in Structural3DViewer: keep horizontal position fixed to topVec
            const topVec = m.start[1] >= m.end[1] ? m.start : m.end;
            const botVec = m.start[1] >= m.end[1] ? m.end : m.start;
            const alignedBot: Vec3 = [...botVec] as Vec3;
            alignedBot[horizIdx] = topVec[horizIdx];
            const dy = alignedBot[1] - topVec[1];
            const t0 = Math.abs(dy) > 1e-6 ? Math.min(1, Math.max(0, (y1 - topVec[1]) / dy)) : 0;
            const t1 = Math.abs(dy) > 1e-6 ? Math.min(1, Math.max(0, (y0 - topVec[1]) / dy)) : 1;
            const riserMem: SketchMember = {
                ...m,
                start: lerp3(topVec, alignedBot, t0),
                end: lerp3(topVec, alignedBot, t1)
            };
            activeRisers.push(riserMem);
            out.push(riserMem);
        }
    }
    for (const m of workingPlane) {
        if (!isClampMember(m)) continue;
        const midY = (m.start[1] + m.end[1]) / 2;
        if (midY < clipMinY - tolerance || midY > clipMaxY + tolerance) continue;
        // Snap riser clamp horizontally to its matching parent riser if present (e.g. RIS-1-SUPP-29M -> R1)
        const rMatch = (m.qid || "").toUpperCase().match(/RIS[-_]?(\d+)/);
        let parentRiser: SketchMember | undefined;
        if (rMatch) {
            const rNum = rMatch[1];
            parentRiser = activeRisers.find(r => new RegExp(`^(?:R|RIS|RISER)[-_]?0*${rNum}\\b`, "i").test(r.qid || ""));
        }
        if (parentRiser) {
            const pHoriz = parentRiser.start[horizIdx];
            const pDepth = (parentRiser.start[perpIdx] + parentRiser.end[perpIdx]) / 2;
            const s: Vec3 = [0, midY + 0.2, 0];
            const e: Vec3 = [0, midY - 0.2, 0];
            s[horizIdx] = pHoriz;
            e[horizIdx] = pHoriz;
            s[perpIdx] = pDepth;
            e[perpIdx] = pDepth;
            out.push({ ...m, start: s, end: e });
        } else {
            out.push({ ...m });
        }
    }

    // 3. Include Anodes (AN) and Node Welds (WN) on this face & elevation window
    const allCandidates = extraComponents ? [...context, ...extraComponents] : context;
    const attachedItems = resolveAndAttachAnodesAndWelds(
        out,
        allCandidates,
        (c, host) => {
            if (hasStructuralOnFace && activeFaceName) {
                const { sLeg, fLeg, compFace } = getMemberLegEndpoints(c);
                const hasOwnFaceMeta = Boolean(compFace || sLeg || fLeg);
                if (hasOwnFaceMeta && !isMemberOnFace(c, activeFaceName, faces) && !host) {
                    return false;
                }
            }
            if (host) {
                const hMinY = Math.min(host.start[1], host.end[1]);
                const hMaxY = Math.max(host.start[1], host.end[1]);
                return hMaxY >= clipMinY - tolerance && hMinY <= clipMaxY + tolerance;
            }
            if (hasStructuralOnFace && activeFaceName && isMemberOnFace(c, activeFaceName, faces)) {
                const midY = (c.start[1] + c.end[1]) / 2;
                return midY >= clipMinY - tolerance && midY <= clipMaxY + tolerance;
            }
            const midY = (c.start[1] + c.end[1]) / 2;
            const midDepth = (c.start[perpIdx] + c.end[perpIdx]) / 2;
            const isZero = Math.abs(c.start[0]) < 1e-4 && Math.abs(c.start[1]) < 1e-4 && Math.abs(c.start[2]) < 1e-4;
            if (!isZero && Math.abs(midDepth - activePlaneDepth) <= depthTol && midY >= clipMinY - tolerance && midY <= clipMaxY + tolerance) {
                return true;
            }
            return false;
        }
    );
    out.push(...attachedItems);

    return { members: out, activeElevs: displayElevs, clipMinY, clipMaxY };
};

export const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
];

/** Pick the horizontal axis that shows the target member's 3D face best in elevation */
export const chooseElevationAxis = (m: SketchMember, context?: SketchMember[]): "x" | "z" => {
    const dx = Math.abs(m.end[0] - m.start[0]);
    const dz = Math.abs(m.end[2] - m.start[2]);
    const baseAxis: "x" | "z" = dz > dx ? "z" : "x";

    if (context && context.length > 0) {
        const faces = extractPlatformFaces(context);
        const faceName = resolveFaceSubtitle(m, context, baseAxis);
        if (faceName) {
            const faceLegs = context.filter(l => isLegMember(l) && isMemberOnFace(l, faceName, faces));
            const pool = faceLegs.length >= 2
                ? faceLegs
                : context.filter(c => !isPointMember(c) && !isAppurtenanceMember(c) && isMemberOnFace(c, faceName, faces));
            if (pool.length > 0) {
                const xs = pool.flatMap(p => [p.start[0], p.end[0]]);
                const zs = pool.flatMap(p => [p.start[2], p.end[2]]);
                const xSpan = Math.max(...xs) - Math.min(...xs);
                const zSpan = Math.max(...zs) - Math.min(...zs);
                if (xSpan > 0.5 || zSpan > 0.5) {
                    return xSpan >= zSpan ? "x" : "z";
                }
            }
        }
    }

    return baseAxis;
};

type Pt2 = [number, number];

const projectElevation = (p: Vec3, axis: "x" | "z"): Pt2 => [axis === "x" ? p[0] : p[2], p[1]];
const projectPlan = (p: Vec3): Pt2 => [p[0], p[2]];

interface Bounds {
    minU: number;
    maxU: number;
    minV: number;
    maxV: number;
}

const boundsOf = (pts: Pt2[]): Bounds => {
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const [u, v] of pts) {
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
    }
    if (!Number.isFinite(minU)) return { minU: 0, maxU: 1, minV: 0, maxV: 1 };
    if (maxU - minU < 1) { minU -= 0.5; maxU += 0.5; }
    if (maxV - minV < 1) { minV -= 0.5; maxV += 0.5; }
    return { minU, maxU, minV, maxV };
};

interface View {
    toPage: (u: number, v: number) => Pt2;
    scale: number;
    bounds: Bounds;
    inner: Box;
}

/** Fit bounds into a box with uniform scale, centred. flipV = true for elevation (v up). */
const makeView = (
    box: Box,
    bounds: Bounds,
    flipV: boolean,
    padLeft = 0,
    padRight = 0,
    padTop = 0,
    padBottom = 0,
    flipU = false
): View => {
    const pad = 3.5;
    const inner: Box = {
        x: box.x + pad + padLeft,
        y: box.y + pad + padTop,
        w: Math.max(10, box.w - pad * 2 - padLeft - padRight),
        h: Math.max(10, box.h - pad * 2 - padTop - padBottom)
    };
    const du = bounds.maxU - bounds.minU;
    const dv = bounds.maxV - bounds.minV;
    const scale = Math.min(inner.w / du, inner.h / dv);
    const offX = inner.x + (inner.w - du * scale) / 2;
    const offY = inner.y + (inner.h - dv * scale) / 2;
    const toPage = (u: number, v: number): Pt2 => {
        const px = flipU
            ? offX + (bounds.maxU - u) * scale
            : offX + (u - bounds.minU) * scale;
        const py = flipV
            ? offY + (bounds.maxV - v) * scale
            : offY + (v - bounds.minV) * scale;
        return [px, py];
    };
    return { toPage, scale, bounds, inner };
};

const niceStep = (range: number, targetTicks = 6): number => {
    const raw = range / targetTicks;
    const pow = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const f = raw / pow;
    const nice = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
    return nice * pow;
};

// ----------------------------------------------------------------- drawing --

/**
 * Draws the panel header bar.
 * When `meta` is provided (for 3D Face View / 3D Framing Plan), renders the two-line dark-blue
 * banner with title + subtitle on the left and Region / Field / Structure metadata on the right.
 */
export const drawPanelTitle = (
    doc: jsPDF,
    box: Box,
    title: string,
    printFriendly: boolean,
    meta?: SketchHeaderMeta
) => {
    const hasTwoLines = Boolean(meta?.subtitle || meta?.region || meta?.field || meta?.structure);
    const h = hasTwoLines ? 8.2 : 5.2;

    doc.setDrawColor(...GRID);
    doc.setLineWidth(0.1);
    if (printFriendly) {
        doc.setFillColor(238, 242, 247);
        doc.rect(box.x, box.y, box.w, h, "FD");
    } else {
        doc.setFillColor(...HEADER_NAVY);
        doc.rect(box.x, box.y, box.w, h, "F");
        // Subtle lighter blue top accent band for the 3D banner look
        doc.setFillColor(...HEADER_BLUE);
        doc.rect(box.x, box.y, box.w, h * 0.48, "F");
    }

    const primaryTextColor: RGB = printFriendly ? BRAND : [255, 255, 255];
    const secondaryTextColor: RGB = printFriendly ? [51, 65, 85] : [224, 238, 255];

    if (hasTwoLines) {
        // Main Title (Top-Left)
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.2);
        doc.setTextColor(...primaryTextColor);
        doc.text(title, box.x + 2.2, box.y + 3.4);

        // Subtitle (Bottom-Left: e.g. "FACE A1-B1" or "ELEVATION (-)35.000 m")
        if (meta?.subtitle) {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(4.9);
            doc.setTextColor(...secondaryTextColor);
            doc.text(meta.subtitle, box.x + 2.2, box.y + 6.7);
        }

        // Metadata (Right-aligned: Region / Field / Structure)
        const metaParts: string[] = [];
        if (meta?.region) metaParts.push(`Region : ${meta.region}`);
        if (meta?.field) metaParts.push(`Field : ${meta.field}`);
        if (meta?.structure) metaParts.push(`Structure : ${meta.structure}`);
        if (metaParts.length > 0) {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(4.5);
            doc.setTextColor(...primaryTextColor);
            doc.text(metaParts.join("   "), box.x + box.w - 2.2, box.y + 6.6, { align: "right" });
        }
    } else {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.8);
        doc.setTextColor(...primaryTextColor);
        doc.text(title, box.x + 2.2, box.y + 3.6);
    }

    doc.setTextColor(0, 0, 0);
    doc.setDrawColor(...GRID);
    doc.setLineWidth(0.12);
    doc.rect(box.x, box.y, box.w, box.h);
};

/**
 * Renders a 3D-shaded cylindrical tube between (x1, y1) and (x2, y2) using layered strokes
 * to simulate metallic silver, anomaly-highlighted amber-orange, or target bright red 3D tubular pipes.
 */
const drawShadedTube = (
    doc: jsPDF,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    radiusMm: number,
    variant: "silver" | "red" | "blue" | "amber" | "gold" | "charcoal"
) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.05) return;

    // Perpendicular unit vector oriented toward upper-left light source
    let nx = -dy / len;
    let ny = dx / len;
    if (nx + ny > 0) {
        nx = -nx;
        ny = -ny;
    }

    const w = radiusMm * 2;
    // Use butt caps so members terminate crisply at nodes and never balloon into oval blobs
    (doc as any).setLineCap("butt");

    if (variant === "silver") {
        // 1. Dark outer shadow edge
        doc.setDrawColor(82, 92, 106);
        doc.setLineWidth(w);
        doc.line(x1, y1, x2, y2);

        // 2. Base metallic grey cylinder
        doc.setDrawColor(138, 148, 160);
        doc.setLineWidth(w * 0.80);
        doc.line(x1, y1, x2, y2);

        // 3. Mid silver body
        const off1 = radiusMm * 0.12;
        doc.setDrawColor(184, 192, 204);
        doc.setLineWidth(w * 0.56);
        doc.line(x1 + nx * off1, y1 + ny * off1, x2 + nx * off1, y2 + ny * off1);

        // 4. Soft sheen band
        const off2 = radiusMm * 0.22;
        doc.setDrawColor(222, 228, 236);
        doc.setLineWidth(w * 0.34);
        doc.line(x1 + nx * off2, y1 + ny * off2, x2 + nx * off2, y2 + ny * off2);

        // 5. Specular highlight core
        const off3 = radiusMm * 0.26;
        doc.setDrawColor(248, 250, 253);
        doc.setLineWidth(w * 0.14);
        doc.line(x1 + nx * off3, y1 + ny * off3, x2 + nx * off3, y2 + ny * off3);
    } else if (variant === "gold") {
        // Pile Leg metallic yellow-gold cylinder (matches 3D viewer PileLeg "#facc15" / "#ca8a04")
        doc.setDrawColor(133, 77, 14);
        doc.setLineWidth(w);
        doc.line(x1, y1, x2, y2);

        doc.setDrawColor(180, 118, 14);
        doc.setLineWidth(w * 0.80);
        doc.line(x1, y1, x2, y2);

        const off1 = radiusMm * 0.12;
        doc.setDrawColor(218, 158, 20);
        doc.setLineWidth(w * 0.56);
        doc.line(x1 + nx * off1, y1 + ny * off1, x2 + nx * off1, y2 + ny * off1);

        const off2 = radiusMm * 0.22;
        doc.setDrawColor(250, 204, 21);
        doc.setLineWidth(w * 0.34);
        doc.line(x1 + nx * off2, y1 + ny * off2, x2 + nx * off2, y2 + ny * off2);

        const off3 = radiusMm * 0.26;
        doc.setDrawColor(254, 240, 138);
        doc.setLineWidth(w * 0.14);
        doc.line(x1 + nx * off3, y1 + ny * off3, x2 + nx * off3, y2 + ny * off3);
    } else if (variant === "charcoal") {
        // Riser dark slate/black pipe (matches 3D viewer Riser "#1e293b" / "#334155")
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(w);
        doc.line(x1, y1, x2, y2);

        doc.setDrawColor(30, 41, 59);
        doc.setLineWidth(w * 0.78);
        doc.line(x1, y1, x2, y2);

        const off1 = radiusMm * 0.14;
        doc.setDrawColor(51, 65, 85);
        doc.setLineWidth(w * 0.48);
        doc.line(x1 + nx * off1, y1 + ny * off1, x2 + nx * off1, y2 + ny * off1);

        const off2 = radiusMm * 0.22;
        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(w * 0.20);
        doc.line(x1 + nx * off2, y1 + ny * off2, x2 + nx * off2, y2 + ny * off2);
    } else if (variant === "amber") {
        // 1. Dark burnt-orange outer edge
        doc.setDrawColor(164, 58, 8);
        doc.setLineWidth(w);
        doc.line(x1, y1, x2, y2);

        // 2. Rich amber-orange body
        doc.setDrawColor(234, 88, 12);
        doc.setLineWidth(w * 0.82);
        doc.line(x1, y1, x2, y2);

        // 3. Bright orange-amber mid-core
        const off1 = radiusMm * 0.12;
        doc.setDrawColor(249, 115, 22);
        doc.setLineWidth(w * 0.56);
        doc.line(x1 + nx * off1, y1 + ny * off1, x2 + nx * off1, y2 + ny * off1);

        // 4. Warm gold highlight
        const off2 = radiusMm * 0.22;
        doc.setDrawColor(253, 186, 116);
        doc.setLineWidth(w * 0.32);
        doc.line(x1 + nx * off2, y1 + ny * off2, x2 + nx * off2, y2 + ny * off2);

        // 5. Specular pale-gold streak
        const off3 = radiusMm * 0.26;
        doc.setDrawColor(255, 237, 213);
        doc.setLineWidth(w * 0.13);
        doc.line(x1 + nx * off3, y1 + ny * off3, x2 + nx * off3, y2 + ny * off3);
    } else if (variant === "blue") {
        // 1. Deep royal-blue outer edge
        doc.setDrawColor(23, 62, 165);
        doc.setLineWidth(w);
        doc.line(x1, y1, x2, y2);

        // 2. Rich cobalt-blue body
        doc.setDrawColor(37, 99, 235);
        doc.setLineWidth(w * 0.82);
        doc.line(x1, y1, x2, y2);

        // 3. Bright royal-blue mid-core
        const off1 = radiusMm * 0.12;
        doc.setDrawColor(59, 130, 246);
        doc.setLineWidth(w * 0.56);
        doc.line(x1 + nx * off1, y1 + ny * off1, x2 + nx * off1, y2 + ny * off1);

        // 4. Soft sky-blue highlight
        const off2 = radiusMm * 0.22;
        doc.setDrawColor(147, 197, 253);
        doc.setLineWidth(w * 0.32);
        doc.line(x1 + nx * off2, y1 + ny * off2, x2 + nx * off2, y2 + ny * off2);

        // 5. Specular ice-white streak
        const off3 = radiusMm * 0.26;
        doc.setDrawColor(219, 234, 254);
        doc.setLineWidth(w * 0.13);
        doc.line(x1 + nx * off3, y1 + ny * off3, x2 + nx * off3, y2 + ny * off3);
    } else {
        // 1. Dark crimson outer edge
        doc.setDrawColor(148, 14, 14);
        doc.setLineWidth(w);
        doc.line(x1, y1, x2, y2);

        // 2. Rich red body
        doc.setDrawColor(212, 22, 22);
        doc.setLineWidth(w * 0.82);
        doc.line(x1, y1, x2, y2);

        // 3. Bright red mid-core
        const off1 = radiusMm * 0.12;
        doc.setDrawColor(242, 46, 46);
        doc.setLineWidth(w * 0.56);
        doc.line(x1 + nx * off1, y1 + ny * off1, x2 + nx * off1, y2 + ny * off1);

        // 4. Soft coral highlight
        const off2 = radiusMm * 0.22;
        doc.setDrawColor(254, 118, 118);
        doc.setLineWidth(w * 0.32);
        doc.line(x1 + nx * off2, y1 + ny * off2, x2 + nx * off2, y2 + ny * off2);

        // 5. Specular pink-white streak
        const off3 = radiusMm * 0.26;
        doc.setDrawColor(255, 195, 195);
        doc.setLineWidth(w * 0.13);
        doc.line(x1 + nx * off3, y1 + ny * off3, x2 + nx * off3, y2 + ny * off3);
    }

    (doc as any).setLineCap("butt");
};

/**
 * Draws a small, simple Node Weld (`WN` / `WP`) ring band at (cx, cy) along (ux, uy).
 * Kept compact and clean (no perpendicular flange or grid lines) so dense framing bays stay easy to read.
 */
const drawJointCollar = (
    doc: jsPDF,
    cx: number,
    cy: number,
    ux: number,
    uy: number,
    radiusMm: number,
    halfLenMm = 0.20,
    variant: "silver" | "red" | "blue" | "amber" = "silver"
) => {
    const collarR = Math.max(radiusMm * 1.16, radiusMm + 0.07);
    const x1 = cx - ux * halfLenMm;
    const y1 = cy - uy * halfLenMm;
    const x2 = cx + ux * halfLenMm;
    const y2 = cy + uy * halfLenMm;

    (doc as any).setLineCap("butt");
    if (variant === "silver") {
        doc.setDrawColor(59, 115, 185);
        doc.setLineWidth(collarR * 2);
        doc.line(x1, y1, x2, y2);
    } else if (variant === "amber") {
        doc.setDrawColor(234, 88, 12);
        doc.setLineWidth(collarR * 2);
        doc.line(x1, y1, x2, y2);
    } else if (variant === "blue") {
        doc.setDrawColor(37, 99, 235);
        doc.setLineWidth(collarR * 2);
        doc.line(x1, y1, x2, y2);
    } else {
        doc.setDrawColor(212, 22, 22);
        doc.setLineWidth(collarR * 2);
        doc.line(x1, y1, x2, y2);
    }
};

/**
 * Draws a sacrificial Standoff Anode (`AN` / `BAN...`) attached to a member at (cx, cy) along (ux, uy).
 * Renders two perpendicular standoff brackets offsetting a compact sacrificial anode bar from the pipe wall
 * in bright cyan-zinc (or amber/red/blue when anomalous or targeted) so it is clearly distinguishable from HOM members and node welds.
 */
const drawAnodeSymbol = (
    doc: jsPDF,
    cx: number,
    cy: number,
    ux: number,
    uy: number,
    hostRadiusMm = 0.36,
    variant: "cyan" | "amber" | "red" | "blue" = "cyan",
    label?: string
) => {
    // Normal pointing toward upper-left / outward from the host member
    let nx = -uy;
    let ny = ux;
    if (nx + ny > 0) {
        nx = -nx;
        ny = -ny;
    }

    const barHalfLen = 0.78;
    const barRadius = 0.22;
    const standoffDist = hostRadiusMm + 0.44;

    // 1. Two perpendicular standoff legs/straps connecting pipe wall to anode bar
    const legOffsets = [-barHalfLen * 0.58, barHalfLen * 0.58];
    const strapColor: RGB = variant === "red"
        ? [153, 27, 27]
        : variant === "blue"
            ? [23, 62, 165]
            : variant === "amber"
                ? [164, 58, 8]
                : [14, 116, 144];
    doc.setDrawColor(...strapColor);
    doc.setLineWidth(0.22);
    (doc as any).setLineCap("butt");
    legOffsets.forEach(s => {
        const bx = cx + ux * s;
        const by = cy + uy * s;
        doc.line(
            bx + nx * (hostRadiusMm * 0.65),
            by + ny * (hostRadiusMm * 0.65),
            bx + nx * standoffDist,
            by + ny * standoffDist
        );
    });

    // 2. Parallel sacrificial anode bar at standoffDist
    const barCx = cx + nx * standoffDist;
    const barCy = cy + ny * standoffDist;
    const ax1 = barCx - ux * barHalfLen;
    const ay1 = barCy - uy * barHalfLen;
    const ax2 = barCx + ux * barHalfLen;
    const ay2 = barCy + uy * barHalfLen;

    const outerColor: RGB = variant === "red"
        ? [153, 27, 27]
        : variant === "blue"
            ? [23, 62, 165]
            : variant === "amber"
                ? [164, 58, 8]
                : [3, 105, 161];
    const bodyColor: RGB = variant === "red"
        ? [225, 24, 24]
        : variant === "blue"
            ? [37, 99, 235]
            : variant === "amber"
                ? [249, 115, 22]
                : [14, 165, 233];
    const coreColor: RGB = variant === "red"
        ? [254, 202, 202]
        : variant === "blue"
            ? [191, 219, 254]
            : variant === "amber"
                ? [254, 215, 170]
                : [186, 230, 253];

    // Outer border of anode bar
    doc.setDrawColor(...outerColor);
    doc.setLineWidth(barRadius * 2);
    doc.line(ax1, ay1, ax2, ay2);

    // Metallic sacrificial body
    doc.setDrawColor(...bodyColor);
    doc.setLineWidth(barRadius * 1.52);
    doc.line(ax1, ay1, ax2, ay2);

    // Specular core highlight
    doc.setDrawColor(...coreColor);
    doc.setLineWidth(barRadius * 0.72);
    doc.line(ax1, ay1, ax2, ay2);
    // Anode names are not printed on the symbol (keeps the drawing clean);
    // anomalous anodes get a placed callout instead.
};

/**
 * Draws a compact top-view circular leg node / can at (cx, cy) for the 3D Framing Plan view.
 * Viewed straight down from the top (no foreshortened ellipse or vertical drop wall).
 */
const drawPlanLegCan = (
    doc: jsPDF,
    cx: number,
    cy: number,
    rMm: number,
    variant: "silver" | "red" | "blue" | "amber" = "silver"
) => {
    // 1. Outer circular pipe wall edge (top view)
    if (variant === "silver") {
        doc.setFillColor(115, 125, 138);
        doc.setDrawColor(72, 82, 96);
    } else if (variant === "amber") {
        doc.setFillColor(194, 65, 12);
        doc.setDrawColor(146, 48, 6);
    } else if (variant === "blue") {
        doc.setFillColor(29, 78, 216);
        doc.setDrawColor(23, 62, 165);
    } else {
        doc.setFillColor(175, 20, 20);
        doc.setDrawColor(135, 12, 12);
    }
    doc.setLineWidth(0.16);
    doc.circle(cx, cy, rMm, "FD");

    // 2. Metallic pipe wall bevel ring
    if (variant === "silver") {
        doc.setFillColor(166, 176, 190);
    } else if (variant === "amber") {
        doc.setFillColor(234, 88, 12);
    } else if (variant === "blue") {
        doc.setFillColor(59, 130, 246);
    } else {
        doc.setFillColor(218, 38, 38);
    }
    doc.circle(cx, cy, rMm * 0.82, "F");

    // 3. Top rim highlight (slightly shifted toward upper-left light source)
    if (variant === "silver") {
        doc.setFillColor(212, 220, 230);
    } else if (variant === "amber") {
        doc.setFillColor(251, 146, 60);
    } else if (variant === "blue") {
        doc.setFillColor(147, 197, 253);
    } else {
        doc.setFillColor(248, 95, 95);
    }
    doc.circle(cx - rMm * 0.06, cy - rMm * 0.06, rMm * 0.65, "F");

    // 4. Inner circular bore / top cap center
    if (variant === "silver") {
        doc.setFillColor(238, 242, 247);
        doc.setDrawColor(128, 138, 152);
    } else if (variant === "amber") {
        doc.setFillColor(254, 215, 170);
        doc.setDrawColor(180, 83, 9);
    } else if (variant === "blue") {
        doc.setFillColor(219, 234, 254);
        doc.setDrawColor(29, 78, 216);
    } else {
        doc.setFillColor(254, 202, 202);
        doc.setDrawColor(153, 27, 27);
    }
    doc.setLineWidth(0.10);
    doc.circle(cx, cy, rMm * 0.45, "FD");
};

/**
 * Draws a two-tier Leg + Weld Node callout badge (grey Leg header box on top, white WN box below)
 * with a leader line and anchor dot, matching the 3D Framing Plan & 3D Face View style.
 */
const drawLegAndNodeBadge = (
    doc: jsPDF,
    anchorX: number,
    anchorY: number,
    badgeCenterX: number,
    badgeCenterY: number,
    legText: string,
    nodeText?: string
) => {
    const cleanLeg = legText.trim();
    const cleanNode = (nodeText || "").trim();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.8);
    const legW = cleanLeg ? doc.getTextWidth(cleanLeg) + 3.2 : 0;
    doc.setFontSize(4.4);
    const nodeW = cleanNode ? doc.getTextWidth(cleanNode) + 3.0 : 0;
    const boxW = Math.max(cleanLeg ? 9.5 : 6.6, legW, nodeW);
    const rowH = 2.85;
    const gap = 0.35;
    const totalH = cleanLeg && cleanNode ? rowH * 2 + gap : rowH;

    const x0 = badgeCenterX - boxW / 2;
    const y0 = badgeCenterY - totalH / 2;

    // Leader line from badge edge nearest to anchor point
    const nearX = anchorX < x0 ? x0 : anchorX > x0 + boxW ? x0 + boxW : badgeCenterX;
    const nearY = badgeCenterY;
    doc.setDrawColor(30, 64, 120);
    doc.setLineWidth(0.22);
    doc.line(nearX, nearY, anchorX, anchorY);

    // Anchor dot on the leg / joint
    doc.setFillColor(20, 30, 48);
    doc.circle(anchorX, anchorY, 0.42, "F");

    let curY = y0;
    if (cleanLeg) {
        doc.setFillColor(...LEG_BADGE_GREY);
        doc.setDrawColor(85, 90, 98);
        doc.setLineWidth(0.14);
        doc.roundedRect(x0, curY, boxW, rowH, 0.45, 0.45, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(4.8);
        doc.setTextColor(255, 255, 255);
        doc.text(cleanLeg, badgeCenterX, curY + 2.0, { align: "center" });
        curY += rowH + gap;
    }

    if (cleanNode) {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...NODE_BORDER_BLUE);
        doc.setLineWidth(0.18);
        doc.roundedRect(x0, curY, boxW, rowH, 0.35, 0.35, "FD");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(4.3);
        doc.setTextColor(22, 48, 96);
        doc.text(cleanNode, badgeCenterX, curY + 1.95, { align: "center" });
    }
    doc.setTextColor(0, 0, 0);
};

/**
 * Draws a standalone Weld Node (`WN N5`) white callout box with blue outline and leader line.
 */
const drawWeldNodeCallout = (
    doc: jsPDF,
    anchorX: number,
    anchorY: number,
    boxCenterX: number,
    boxCenterY: number,
    nodeText: string
) => {
    const txt = nodeText.trim();
    if (!txt) return;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.3);
    const boxW = Math.max(6.2, doc.getTextWidth(txt) + 2.8);
    const boxH = 2.75;
    const x0 = boxCenterX - boxW / 2;
    const y0 = boxCenterY - boxH / 2;

    // Leader line
    doc.setDrawColor(...NODE_BORDER_BLUE);
    doc.setLineWidth(0.22);
    doc.line(boxCenterX, y0 < anchorY ? y0 + boxH : y0, anchorX, anchorY);

    // Small joint dot
    doc.setFillColor(20, 30, 48);
    doc.circle(anchorX, anchorY, 0.42, "F");

    // White box with blue border
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...NODE_BORDER_BLUE);
    doc.setLineWidth(0.18);
    doc.roundedRect(x0, y0, boxW, boxH, 0.35, 0.35, "FD");
    doc.setTextColor(22, 48, 96);
    doc.text(txt, boxCenterX, y0 + 1.9, { align: "center" });
    doc.setTextColor(0, 0, 0);
};

/**
 * Draws a red (anomaly) or blue (non-anomaly) callout tag pointing to a white-ringed circle on the target member.
 */
const drawRedMemberCallout = (
    doc: jsPDF,
    px: number,
    py: number,
    tagCenterX: number,
    tagCenterY: number,
    labelText: string,
    inner: Box,
    variant: "red" | "blue" = "red"
) => {
    const txt = cleanMemberLabel(labelText);
    if (!txt) return;
    const fillRgb: RGB = variant === "blue" ? CALLOUT_BLUE : CALLOUT_RED;
    const borderRgb: RGB = variant === "blue" ? [23, 62, 165] : [165, 14, 14];
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.6);
    const boxW = Math.max(9.2, doc.getTextWidth(txt) + 3.2);
    const boxH = 3.0;

    const cx = Math.min(Math.max(tagCenterX, inner.x + boxW / 2 + 0.5), inner.x + inner.w - boxW / 2 - 0.5);
    const cy = Math.min(Math.max(tagCenterY, inner.y + boxH / 2 + 0.5), inner.y + inner.h - boxH / 2 - 0.5);
    const x0 = cx - boxW / 2;
    const y0 = cy - boxH / 2;

    // Leader line from point on member to tag
    doc.setDrawColor(...fillRgb);
    doc.setLineWidth(0.28);
    doc.line(px, py, cx, cy);

    // White-outlined circle marker on the target member
    doc.setFillColor(...fillRgb);
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.32);
    doc.circle(px, py, 0.85, "FD");

    // Rectangular callout badge with bold white text
    doc.setFillColor(...fillRgb);
    doc.setDrawColor(...borderRgb);
    doc.setLineWidth(0.15);
    doc.roundedRect(x0, y0, boxW, boxH, 0.4, 0.4, "FD");
    doc.setTextColor(255, 255, 255);
    doc.text(txt, cx, y0 + 2.1, { align: "center" });
    doc.setTextColor(0, 0, 0);
};

/** Strip the "N" prefix from node numbers in member names: "HOM N449-N450" -> "HOM 449-450" */
export const cleanMemberLabel = (raw?: string): string =>
    String(raw ?? "").replace(/\bN(?=\d)/gi, "").replace(/\s+/g, " ").trim();

const redTagSize = (doc: jsPDF, txt: string): { w: number; h: number } => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.6);
    return { w: Math.max(9.2, doc.getTextWidth(cleanMemberLabel(txt)) + 3.2), h: 3.0 };
};

const anomalyTagSize = (doc: jsPDF, lines: string[]): { w: number; h: number } => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.0);
    const maxW = Math.max(...lines.map(l => doc.getTextWidth(l)));
    return { w: Math.max(8.0, maxW + 2.6), h: 1.0 + lines.length * 2.0 };
};

interface LabelPlacer {
    reserve: (r: Box) => void;
    place: (ax: number, ay: number, w: number, h: number, prefAngle?: number) => Pt2;
}

/**
 * Greedy label layout: tries positions on growing rings around the anchor (starting at the preferred
 * direction) and picks the first one that stays inside the drawing area and overlaps no other label.
 */
const createLabelPlacer = (inner: Box): LabelPlacer => {
    const rects: Box[] = [];
    const gap = 0.5;
    const hit = (r: Box) =>
        rects.some(o => r.x < o.x + o.w + gap && r.x + r.w + gap > o.x && r.y < o.y + o.h + gap && r.y + r.h + gap > o.y);
    return {
        reserve: r => { rects.push(r); },
        place: (ax, ay, w, h, prefAngle = -Math.PI / 2) => {
            const clampC = (cx: number, cy: number): Pt2 => [
                Math.min(Math.max(cx, inner.x + w / 2 + 0.5), inner.x + inner.w - w / 2 - 0.5),
                Math.min(Math.max(cy, inner.y + h / 2 + 0.5), inner.y + inner.h - h / 2 - 0.5)
            ];
            let first: Pt2 | null = null;
            for (const rad of [4.5, 7, 9.5, 12.5, 16, 21]) {
                for (let k = 0; k < 12; k++) {
                    const off = k === 0 ? 0 : (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
                    const a = prefAngle + off;
                    const [cx, cy] = clampC(
                        ax + Math.cos(a) * (rad + (w / 2) * Math.abs(Math.cos(a))),
                        ay + Math.sin(a) * (rad + (h / 2) * Math.abs(Math.sin(a)))
                    );
                    if (!first) first = [cx, cy];
                    const rect: Box = { x: cx - w / 2, y: cy - h / 2, w, h };
                    if (!hit(rect)) {
                        rects.push(rect);
                        return [cx, cy];
                    }
                }
            }
            const [fx, fy] = first || [ax, ay];
            rects.push({ x: fx - w / 2, y: fy - h / 2, w, h });
            return [fx, fy];
        }
    };
};

/**
 * Draws an amber anomaly callout (1-2 lines: member name + anomaly ref) centred at (cx, cy)
 * with a leader line to the anomalous member at (px, py).
 */
const drawAnomalyMemberCallout = (
    doc: jsPDF,
    px: number,
    py: number,
    cx: number,
    cy: number,
    lines: string[],
    inner: Box
) => {
    if (lines.length === 0) return;
    const { w, h } = anomalyTagSize(doc, lines);
    const x0 = Math.min(Math.max(cx - w / 2, inner.x + 0.3), inner.x + inner.w - w - 0.3);
    const y0 = Math.min(Math.max(cy - h / 2, inner.y + 0.3), inner.y + inner.h - h - 0.3);

    // Amber-orange leader line (to nearest edge centre of the tag)
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.2);
    doc.line(px, py, x0 + w / 2, y0 + h / 2);

    // White-outlined amber dot on the anomalous member
    doc.setFillColor(234, 88, 12);
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.26);
    doc.circle(px, py, 0.68, "FD");

    // Amber badge (drawn after the leader so the line tucks under it)
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.18);
    doc.roundedRect(x0, y0, w, h, 0.35, 0.35, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.0);
    lines.forEach((ln, i) => {
        doc.setTextColor(i === 0 ? 120 : 180, i === 0 ? 53 : 83, i === 0 ? 15 : 9);
        doc.text(ln, x0 + w / 2, y0 + 1.9 + i * 2.0, { align: "center" });
    });
    doc.setTextColor(0, 0, 0);
};

/** Places and draws amber callouts for every anomaly-highlighted member / weld / anode in the view */
const drawAnomalyCallouts = (
    doc: jsPDF,
    items: SketchMember[],
    project: (p: Vec3) => Pt2,
    view: View,
    placer: LabelPlacer
) => {
    const seen = new Set<string>();
    items.forEach(m => {
        const key = (m.qid || "").toUpperCase();
        if (!key || seen.has(key) || seen.size >= 8) return;
        seen.add(key);
        const [px, py] = view.toPage(...project(lerp3(m.start, m.end, 0.5)));
        const a = view.toPage(...project(m.start));
        const b = view.toPage(...project(m.end));
        const { perp } = dirAndPerp(a, b);
        const name = cleanMemberLabel(m.qid);
        const ref = cleanMemberLabel(m.anomalyLabel);
        const lines = ref && ref !== name ? [name, ref] : [name];
        const { w, h } = anomalyTagSize(doc, lines);
        const [cx, cy] = placer.place(px, py, w, h, Math.atan2(perp[1], perp[0]));
        drawAnomalyMemberCallout(doc, px, py, cx, cy, lines, view.inner);
    });
};

/**
 * Resolves the Platform North direction angle (in radians, where 0 = UP, +π/2 = RIGHT, π = DOWN, -π/2 = LEFT)
 * from the Platform Spec Details (`nleg_t1` First Leg, `nleg_t2` Last Leg, `north_side`, `north_angle`)
 * relative to the plotted leg coordinates in the 3D Framing Plan.
 */
export const resolvePlatformNorthAngleRad = (
    spec: PlatformNorthSpec | null | undefined,
    legCans: { label: string; px: number; py: number }[]
): number => {
    const parseSideKeyword = (sideRaw?: any): number | null => {
        const s = String(sideRaw ?? "").trim().toUpperCase();
        if (!s) return null;
        if (s === "LEFT" || s === "WEST" || s === "W") return -Math.PI / 2;
        if (s === "RIGHT" || s === "EAST" || s === "E") return Math.PI / 2;
        if (s === "BOTTOM" || s === "DOWN" || s === "SOUTH" || s === "S") return Math.PI;
        if (s === "TOP" || s === "UP" || s === "NORTH" || s === "N") return 0;
        return null;
    };

    const snapCardinalIfClose = (vx: number, vy: number): number => {
        if (Math.abs(vx) > Math.abs(vy) * 2.2) return vx >= 0 ? Math.PI / 2 : -Math.PI / 2;
        if (Math.abs(vy) > Math.abs(vx) * 2.2) return vy >= 0 ? Math.PI : 0;
        return Math.atan2(vx, -vy);
    };

    if (spec && legCans.length >= 2) {
        const cx = legCans.reduce((acc, c) => acc + c.px, 0) / legCans.length;
        const cy = legCans.reduce((acc, c) => acc + c.py, 0) / legCans.length;

        const leg1 = cleanLegLabel(spec.nleg_t1 || "");
        const leg2 = cleanLegLabel(spec.nleg_t2 || "");
        const can1 = leg1 ? legCans.find(c => c.label.toUpperCase() === leg1) : undefined;
        const can2 = leg2 ? legCans.find(c => c.label.toUpperCase() === leg2) : undefined;

        if (can1 && can2 && can1 !== can2) {
            const mx = (can1.px + can2.px) / 2;
            const my = (can1.py + can2.py) / 2;
            const vx = mx - cx;
            const vy = my - cy;
            // Same edge / side of the platform (midpoint is offset from the platform centroid)
            if (Math.hypot(vx, vy) > 1.5) {
                return snapCardinalIfClose(vx, vy);
            }
            // Diagonal pair (e.g. auto-populated firstLeg = leg_t1 and lastLeg = leg_tN):
            // check explicit north_side keyword first, otherwise use the row containing First Leg (nleg_t1)
            const kw = parseSideKeyword(spec.north_side);
            if (kw !== null) return kw;
            const rowLegs = legCans.filter(c => Math.abs(c.py - can1.py) < 2.5);
            if (rowLegs.length >= 2) {
                const rmy = rowLegs.reduce((acc, c) => acc + c.py, 0) / rowLegs.length;
                if (Math.abs(rmy - cy) > 1.0) return rmy <= cy ? 0 : Math.PI;
            }
        } else if (can1) {
            const kw = parseSideKeyword(spec.north_side);
            if (kw !== null) return kw;
            const rowLegs = legCans.filter(c => Math.abs(c.py - can1.py) < 2.5);
            if (rowLegs.length >= 2) {
                const rmy = rowLegs.reduce((acc, c) => acc + c.py, 0) / rowLegs.length;
                if (Math.abs(rmy - cy) > 1.0) return rmy <= cy ? 0 : Math.PI;
            }
        }
    }

    if (spec) {
        const kw = parseSideKeyword(spec.north_side);
        if (kw !== null) return kw;
        const ang = Number(spec.north_angle);
        if (spec.north_angle !== null && spec.north_angle !== undefined && String(spec.north_angle).trim() !== "" && Number.isFinite(ang)) {
            return (ang * Math.PI) / 180;
        }
    }

    return 0;
};

/**
 * Draws a 4-point compass rose in the bottom-left corner of the Plan View,
 * oriented according to the Platform North Side (`northAngleRad`, where 0 = North Up).
 */
const drawCompassRose = (doc: jsPDF, cx: number, cy: number, r = 2.6, northAngleRad = 0) => {
    const ri = r * 0.34;
    // Outer ring
    doc.setDrawColor(180, 190, 205);
    doc.setLineWidth(0.12);
    doc.circle(cx, cy, r * 0.82, "S");

    const cardinals: { label: string; offsetRad: number; fill: RGB }[] = [
        { label: "N", offsetRad: 0, fill: HEADER_BLUE },
        { label: "E", offsetRad: Math.PI / 2, fill: HEADER_NAVY },
        { label: "S", offsetRad: Math.PI, fill: [180, 192, 208] },
        { label: "W", offsetRad: -Math.PI / 2, fill: [205, 214, 226] }
    ];

    doc.setFont("helvetica", "bold");
    doc.setFontSize(3.6);
    doc.setTextColor(30, 41, 59);

    cardinals.forEach(({ label, offsetRad, fill }) => {
        const a = northAngleRad + offsetRad;
        const ux = Math.sin(a);
        const uy = -Math.cos(a);
        const px = -uy; // perpendicular right
        const py = ux;

        const tipX = cx + ux * r;
        const tipY = cy + uy * r;
        const b1x = cx - px * ri;
        const b1y = cy - py * ri;
        const b2x = cx + px * ri;
        const b2y = cy + py * ri;

        doc.setFillColor(...fill);
        doc.triangle(tipX, tipY, b1x, b1y, b2x, b2y, "F");

        const lblDist = r + 1.15;
        const lx = cx + ux * lblDist;
        const ly = cy + uy * lblDist + 0.45;
        doc.text(label, lx, ly, { align: "center" });
    });

    doc.setTextColor(0, 0, 0);
};

/**
 * Draw a single numbered marker (used in Member Detail & Flag Legend).
 * Color scheme:
 *  - Red = Anomaly, Blue = Non-Anomaly
 *  - Non-Metallic = contrasting amber/gold border around the circle
 *  - Filled = touching / in contact, Hollow = not touching, Dashed = assumed position
 */
export const drawFlagMarker = (doc: jsPDF, x: number, y: number, flag: DebrisFlag, r = 2.1) => {
    const isAnom = flag.isAnomaly !== false;
    const baseColor: RGB = isAnom ? ANOMALY_FLAG_COLOR : NON_ANOMALY_FLAG_COLOR;
    const isNonMetallic = flag.material === "non-metallic";
    const borderColor: RGB = isNonMetallic ? NON_METALLIC_BORDER_COLOR : baseColor;
    const borderWidth = isNonMetallic ? 0.62 : (flag.hazardous ? 0.55 : 0.32);

    doc.setDrawColor(...borderColor);
    doc.setLineWidth(borderWidth);
    if (flag.approx) (doc as any).setLineDashPattern([0.6, 0.45], 0);
    if (flag.touching) {
        doc.setFillColor(...baseColor);
        doc.circle(x, y, r, "FD");
    } else {
        doc.setFillColor(255, 255, 255);
        doc.circle(x, y, r, "FD");
    }
    (doc as any).setLineDashPattern([], 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(r > 2 ? 5.5 : 5);
    if (flag.touching) doc.setTextColor(255, 255, 255);
    else doc.setTextColor(...baseColor);
    doc.text(String(flag.n), x, y + 0.75, { align: "center" });
    doc.setTextColor(0, 0, 0);
};

/** Page-space unit direction and an "up-ish" perpendicular for a member line */
const dirAndPerp = (a: Pt2, b: Pt2): { dir: Pt2; perp: Pt2 } => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-6) return { dir: [1, 0], perp: [0, -1] };
    const dir: Pt2 = [dx / len, dy / len];
    let perp: Pt2 = [dir[1], -dir[0]];
    if (Math.abs(perp[1]) < 1e-3) perp = [perp[0] >= 0 ? 1 : -1, 0];
    else if (perp[1] > 0) perp = [-perp[0], -perp[1]];
    return { dir, perp };
};

const deriveElevs = (target: SketchMember, flags: DebrisFlag[], relevantElevations?: number[]): number[] => {
    const rawElevs = (relevantElevations && relevantElevations.length > 0)
        ? relevantElevations.filter(e => Number.isFinite(e))
        : (flags.length > 0
            ? flags.map(f => lerp3(target.start, target.end, f.t)[1])
            : [(target.start[1] + target.end[1]) / 2]);
    const elevs: number[] = [];
    for (const e of rawElevs) {
        if (!elevs.some(existing => Math.abs(existing - e) < 0.5)) {
            elevs.push(e);
        }
    }
    return elevs;
};

/**
 * Resolves the 3D component Face name (e.g. "ROW A", "ROW B", "ROW 1", "ROW 2") for a member
 * in the 3D Face View using the same face filter conventions as `Structural3DViewer.tsx`.
 */
export const resolveFaceSubtitle = (
    target: SketchMember,
    context: SketchMember[],
    axis: "x" | "z",
    allMembers?: SketchMember[]
): string => {
    const availableFaces = extractAvailableFaceNames(context, allMembers);
    const faces = extractPlatformFaces(context, allMembers);
    const pool = allMembers && allMembers.length > 0 ? allMembers : context;
    const structuralPool = pool.filter(m => !isAnodeMember(m) && !isWeldMember(m) && !isPointMember(m) && !isAppurtenanceMember(m));

    const resolveFromMember = (m: SketchMember): string | null => {
        const { sLeg, fLeg, compFace } = getMemberLegEndpoints(m);

        // 1. Explicit component `face` metadata (e.g. "ROW A", "ROW 1")
        if (compFace && !/^(N\/A|NA|NONE|-)$/i.test(compFace)) {
            const firstFace = compFace.split(",")[0].trim();
            if (firstFace) return matchCanonicalFaceName(firstFace, availableFaces);
        }

        // 2. Derive from sLeg and fLeg (matching Structural3DViewer row letter / column number rules)
        if (sLeg && fLeg && sLeg !== fLeg) {
            const sMatch = sLeg.match(/^([A-Z]+)(\d+)$/i);
            const fMatch = fLeg.match(/^([A-Z]+)(\d+)$/i);
            if (sMatch && fMatch) {
                const sRow = sMatch[1].toUpperCase();
                const fRow = fMatch[1].toUpperCase();
                const sCol = sMatch[2];
                const fCol = fMatch[2];

                if (sRow === fRow) {
                    return matchCanonicalFaceName(`ROW ${sRow}`, availableFaces);
                }
                if (sCol === fCol) {
                    return matchCanonicalFaceName(`ROW ${sCol}`, availableFaces);
                }

                // Diagonal across both row and column (e.g. plan X-brace A2-B1):
                // pick the candidate face from its endpoint legs that has the richest elevation truss in context
                const candidates = [
                    matchCanonicalFaceName(`ROW ${sCol}`, availableFaces),
                    matchCanonicalFaceName(`ROW ${fCol}`, availableFaces),
                    matchCanonicalFaceName(`ROW ${sRow}`, availableFaces),
                    matchCanonicalFaceName(`ROW ${fRow}`, availableFaces)
                ];
                // Prefer column faces when axis === "z", row faces when axis === "x" as tie-breaker
                const ordered = axis === "x"
                    ? [candidates[2], candidates[3], candidates[0], candidates[1]]
                    : [candidates[0], candidates[1], candidates[2], candidates[3]];
                let bestFace = ordered[0];
                let bestCount = -1;
                for (const cand of ordered) {
                    const count = structuralPool.filter(sm => !isLegMember(sm) && isMemberOnFace(sm, cand, faces)).length;
                    if (count > bestCount) {
                        bestCount = count;
                        bestFace = cand;
                    }
                }
                return bestFace;
            }

            // Check DB platform_faces (face_from, face_to)
            const dbFace = faces.find((f: any) => {
                const from = String(f?.face_from || "").toUpperCase().trim();
                const to = String(f?.face_to || "").toUpperCase().trim();
                return (from === sLeg && to === fLeg) || (from === fLeg && to === sLeg);
            });
            if (dbFace?.face) return String(dbFace.face).toUpperCase().trim();
        } else if (sLeg || fLeg) {
            const singleLeg = sLeg || fLeg;
            const mLeg = singleLeg.match(/^([A-Z]+)(\d+)$/i);
            if (mLeg) {
                const rowFace = matchCanonicalFaceName(`ROW ${mLeg[1].toUpperCase()}`, availableFaces);
                const colFace = matchCanonicalFaceName(`ROW ${mLeg[2]}`, availableFaces);
                const rowCount = structuralPool.filter(sm => !isLegMember(sm) && isMemberOnFace(sm, rowFace, faces)).length;
                const colCount = structuralPool.filter(sm => !isLegMember(sm) && isMemberOnFace(sm, colFace, faces)).length;
                if (rowCount !== colCount) {
                    return rowCount > colCount ? rowFace : colFace;
                }
                return axis === "x" ? rowFace : colFace;
            }
        }
        return null;
    };

    const direct = resolveFromMember(target);
    if (direct) return direct;

    // If target is an attached anode (AN), node weld (WN), or point item, check its host structural member
    const host = findHostStructuralMember(target, structuralPool);
    if (host) {
        const fromHost = resolveFromMember(host);
        if (fromHost) return fromHost;
    }

    // Fallback: check legs on the same elevation face plane (evaluating battered legs at targetMidY)
    const perpIdx: 0 | 2 = axis === "x" ? 2 : 0;
    const horizIdx: 0 | 2 = axis === "x" ? 0 : 2;
    const targetMidY = (target.start[1] + target.end[1]) / 2;
    const targetDepth = (target.start[perpIdx] + target.end[perpIdx]) / 2;
    const planeLegs = context
        .filter(m => isLegMember(m) && Math.abs(depthAtElevation(m, targetMidY, perpIdx) - targetDepth) <= 4.5)
        .map(m => ({
            leg: cleanLegLabel(m.sLeg || m.fLeg || m.qid),
            u: depthAtElevation(m, targetMidY, horizIdx)
        }))
        .filter(x => Boolean(x.leg))
        .sort((a, b) => a.u - b.u);

    const uniquePlaneLegs: string[] = [];
    for (const pl of planeLegs) {
        if (!uniquePlaneLegs.includes(pl.leg)) uniquePlaneLegs.push(pl.leg);
    }
    if (uniquePlaneLegs.length >= 2) {
        const firstMatch = uniquePlaneLegs[0].match(/^([A-Z]+)(\d+)$/i);
        const lastMatch = uniquePlaneLegs[uniquePlaneLegs.length - 1].match(/^([A-Z]+)(\d+)$/i);
        if (firstMatch && lastMatch) {
            if (firstMatch[1].toUpperCase() === lastMatch[1].toUpperCase()) {
                return matchCanonicalFaceName(`ROW ${firstMatch[1].toUpperCase()}`, availableFaces);
            }
            if (firstMatch[2] === lastMatch[2]) {
                return matchCanonicalFaceName(`ROW ${firstMatch[2]}`, availableFaces);
            }
        }
        return `ROW ${uniquePlaneLegs[0]}-${uniquePlaneLegs[uniquePlaneLegs.length - 1]}`;
    }
    if (uniquePlaneLegs.length === 1) {
        const mLeg = uniquePlaneLegs[0].match(/^([A-Z]+)(\d+)$/i);
        if (mLeg) {
            return matchCanonicalFaceName(axis === "x" ? `ROW ${mLeg[1].toUpperCase()}` : `ROW ${mLeg[2]}`, availableFaces);
        }
    }
    return `ROW ${axis === "x" ? "A" : "1"}`;
};

interface NodeAuthority {
    tok: string;
    label: string;
    primaryFramingCount: number;
    mainLegColumnCount: number;
    shortFramingCount: number;
    secondaryCount: number;
    minPointWeldOffset: number | null;
    legs: Set<string>;
}

const nodeAuthorityCache = new WeakMap<SketchMember[], Map<string, NodeAuthority>>();

const getNodeAuthorityMap = (members: SketchMember[]): Map<string, NodeAuthority> => {
    const cached = nodeAuthorityCache.get(members);
    if (cached) return cached;

    const map = new Map<string, NodeAuthority>();
    const ensure = (raw?: string): NodeAuthority | null => {
        const tok = normalizeNodeToken(raw);
        const label = formatWeldNodeLabel(raw);
        if (!tok || !label) return null;
        let rec = map.get(tok);
        if (!rec) {
            rec = {
                tok,
                label,
                primaryFramingCount: 0,
                mainLegColumnCount: 0,
                shortFramingCount: 0,
                secondaryCount: 0,
                minPointWeldOffset: null,
                legs: new Set<string>()
            };
            map.set(tok, rec);
        }
        return rec;
    };

    for (const m of members) {
        if (isAnodeMember(m) || isClampMember(m)) continue;
        const code = (m.code || "").trim().toUpperCase();
        const qid = (m.qid || "").trim().toUpperCase();
        const len = memberLength(m);

        if (isWeldMember(m)) {
            const sTok = normalizeNodeToken(m.sNode);
            const fTok = normalizeNodeToken(m.fNode);
            if (!sTok || !fTok || sTok === fTok) {
                const rec = ensure(m.sNode || m.fNode || (/^(WN|WP|ND|NODE)\b/i.test(m.qid) ? m.qid : ""));
                if (rec) {
                    if (m.dist !== null && m.dist !== undefined && Number.isFinite(Number(m.dist))) {
                        const d = Math.abs(Number(m.dist));
                        rec.minPointWeldOffset = rec.minPointWeldOffset === null ? d : Math.min(rec.minPointWeldOffset, d);
                    }
                    const sL = cleanLegLabel(m.sLeg);
                    const fL = cleanLegLabel(m.fLeg);
                    if (sL && (!fL || sL === fL)) rec.legs.add(sL);
                }
            }
            continue;
        }

        const isPile = isPileOrSkirtComponent(m);
        const isApp = isAppurtenanceMember(m) || isRiserMember(m);
        const isSecondary = isPile || isApp;
        const sL = cleanLegLabel(m.sLeg);
        const fL = cleanLegLabel(m.fLeg);
        const isMainCol = !isSecondary && (
            isLegMember(m) ||
            ((["VM", "VEM"].includes(code) || /^VEM\b/.test(qid)) && len >= 2.5 && (!sL || !fL || sL === fL))
        );
        const isPrimaryBrace = !isSecondary && (isMainCol || len >= 3.2);
        const isShortBrace = !isSecondary && !isPrimaryBrace && len >= 0.25;

        const addEndpoint = (nodeRaw?: string, legRaw?: string) => {
            const rec = ensure(nodeRaw);
            if (!rec) return;
            if (isSecondary) {
                rec.secondaryCount++;
            } else if (isPrimaryBrace) {
                rec.primaryFramingCount++;
                if (isMainCol) rec.mainLegColumnCount++;
                const l = cleanLegLabel(legRaw);
                if (l) rec.legs.add(l);
            } else if (isShortBrace) {
                rec.shortFramingCount++;
            }
        };

        addEndpoint(m.sNode, m.sLeg);
        if (normalizeNodeToken(m.fNode) !== normalizeNodeToken(m.sNode) || !isSecondary) {
            addEndpoint(m.fNode, m.fLeg);
        }
    }

    nodeAuthorityCache.set(members, map);
    return map;
};

/**
 * Find the authoritative structural node label near a 3D point (within tolerance).
 * Prioritizes primary jacket structural joint nodes (where bay-spanning framing & jacket legs meet)
 * over nearby skirt pile sleeves, pile guides, yoke plates, mudmats, standoffs, or appurtenances.
 */
export const findWeldNodeNearPoint = (
    pt: Vec3,
    members: SketchMember[],
    tol = 2.2,
    legHint?: string
): string => {
    if (!members || members.length === 0) return "";
    const authMap = getNodeAuthorityMap(members);
    const cleanLeg = cleanLegLabel(legHint);
    const isLegQuery = Boolean(cleanLeg);

    const cands = new Map<string, { tok: string; lbl: string; minDist: number; matchedLeg: boolean }>();
    const recordCand = (rawNode: string | undefined, dist: number, rawLeg?: string) => {
        const tok = normalizeNodeToken(rawNode);
        const lbl = formatWeldNodeLabel(rawNode);
        if (!tok || !lbl) return;
        let c = cands.get(tok);
        if (!c) {
            c = { tok, lbl, minDist: dist, matchedLeg: false };
            cands.set(tok, c);
        } else if (dist < c.minDist) {
            c.minDist = dist;
        }
        if (cleanLeg && cleanLegLabel(rawLeg) === cleanLeg) {
            c.matchedLeg = true;
        }
    };

    for (const m of members) {
        // Anodes and clamps carry host-member span nodes while sitting mid-span; never treat their symbol ends as node coordinates
        if (isAnodeMember(m) || isClampMember(m)) continue;

        const dStart = Math.hypot(m.start[0] - pt[0], m.start[1] - pt[1], m.start[2] - pt[2]);
        const dEnd = Math.hypot(m.end[0] - pt[0], m.end[1] - pt[1], m.end[2] - pt[2]);

        if (isWeldMember(m)) {
            const sTok = normalizeNodeToken(m.sNode);
            const fTok = normalizeNodeToken(m.fNode);
            // Skip short intermediate span-weld symbols whose sNode !== fNode
            if (sTok && fTok && sTok !== fTok && memberLength(m) < 2.0) continue;
            if (!sTok || !fTok || sTok === fTok) {
                if (dStart <= tol) {
                    recordCand(
                        m.sNode || m.fNode || (/^(WN|WP|ND|NODE)\b/i.test(m.qid) ? m.qid : ""),
                        dStart,
                        m.sLeg || m.fLeg
                    );
                }
                continue;
            }
        }

        const isSwappedVert =
            m.elv1 !== null && m.elv1 !== undefined &&
            m.elv2 !== null && m.elv2 !== undefined &&
            Math.abs(m.elv1 - m.elv2) > 1.5 &&
            Math.abs(m.start[1] - m.elv2) < Math.abs(m.start[1] - m.elv1) - 0.5;

        if (dStart <= tol) {
            recordCand(isSwappedVert ? m.fNode : m.sNode, dStart, isSwappedVert ? m.fLeg : m.sLeg);
        }
        if (dEnd <= tol) {
            recordCand(isSwappedVert ? m.sNode : m.fNode, dEnd, isSwappedVert ? m.sLeg : m.fLeg);
        }
    }

    let bestLabel = "";
    let bestScore = -Infinity;

    cands.forEach(c => {
        const auth = authMap.get(c.tok);
        const primaryFramingCount = auth?.primaryFramingCount ?? 0;
        const mainLegColumnCount = auth?.mainLegColumnCount ?? 0;
        const shortFramingCount = auth?.shortFramingCount ?? 0;
        const secondaryCount = auth?.secondaryCount ?? 0;
        const minPointWeldOffset = auth?.minPointWeldOffset ?? null;

        const isSecondaryNode =
            primaryFramingCount === 0 && (
                secondaryCount > 0 ||
                (minPointWeldOffset !== null && minPointWeldOffset > 0.35) ||
                /^[SMCR]\d+$/i.test(c.tok)
            );

        let score = 0;
        if (isLegQuery) {
            score += Math.min(primaryFramingCount, 8) * 20;
            if (mainLegColumnCount > 0) score += 35;
            if (c.matchedLeg || auth?.legs.has(cleanLeg)) score += 35;
            if (isSecondaryNode) score -= 140;
            score += -c.minDist * 45 + (c.minDist <= 0.35 ? 25 : 0);
        } else {
            score += -c.minDist * 90 + (c.minDist <= 0.35 ? 40 : 0);
            score += Math.min(primaryFramingCount, 4) * 12 + (shortFramingCount > 0 ? 4 : 0);
            if (isSecondaryNode) score -= 140;
        }

        if (score > bestScore) {
            bestScore = score;
            bestLabel = c.lbl;
        }
    });

    return bestLabel;
};

/**
 * 3D Face View (Elevation View):
 *  - Shows the multi-bay jacket truss face with resized 3D-shaded silver tubular members (`HOM`, diagonals, legs)
 *  - Clearly distinguishes Node Welds (`WN` stepped weld collar rings), `HOM` members, and Anodes (`AN` cyan standoff bars)
 *  - Highlights members where anomalies have been identified in vibrant AMBER-ORANGE and the target member in bright RED
 *  - Shows elevation datum lines on the left with `EL (+)3.000 m` and downward black triangles
 *  - Shows `Leg A1` / `Leg B1` badges at the top of each leg and `WN N1..N10` node badges along both legs
 */
export const drawElevationView = (
    doc: jsPDF,
    box: Box,
    context: SketchMember[],
    target: SketchMember,
    flags: DebrisFlag[],
    axis: "x" | "z",
    relevantElevations?: number[],
    allMembers?: SketchMember[],
    opts?: { headerH?: number }
) => {
    const elevs = deriveElevs(target, flags, relevantElevations);
    const { members: elevContext, activeElevs, clipMinY, clipMaxY } = filterElevationContextForElevations(
        context,
        target,
        elevs,
        axis,
        1.5,
        allMembers
    );

    const structuralInView = elevContext.filter(m => !isAnodeMember(m) && !isWeldMember(m));

    // If the target itself is an Anode (AN) or Node Weld (WN), highlight its host structural member too
    if (isAnodeMember(target) || isWeldMember(target)) {
        const host = findHostStructuralMember(target, structuralInView);
        if (host) {
            host.hasAnomaly = true;
            if (!host.anomalyLabel) host.anomalyLabel = target.qid;
        }
    }

    // Slice vertical / battered column or pipe target to the local elevation window
    let drawnTarget: SketchMember = target;
    if (isColumnOrPipeMember(target) && !isAnodeMember(target) && !isWeldMember(target)) {
        const mMinY = Math.min(target.start[1], target.end[1]);
        const mMaxY = Math.max(target.start[1], target.end[1]);
        const y0 = Math.max(mMinY, clipMinY);
        const y1 = Math.min(mMaxY, clipMaxY);
        const dy = target.end[1] - target.start[1];
        const t0 = Math.abs(dy) > 1e-6 ? Math.min(1, Math.max(0, (y0 - target.start[1]) / dy)) : 0;
        const t1 = Math.abs(dy) > 1e-6 ? Math.min(1, Math.max(0, (y1 - target.start[1]) / dy)) : 1;
        drawnTarget = {
            ...target,
            start: lerp3(target.start, target.end, t0),
            end: lerp3(target.start, target.end, t1)
        };
    } else if (isAnodeMember(target) || isWeldMember(target)) {
        const matchingResolved = elevContext.find(
            m => m.qid && target.qid && m.qid.toUpperCase() === target.qid.toUpperCase()
        );
        if (matchingResolved) drawnTarget = matchingResolved;
    }

    const pts: Pt2[] = [];
    [...structuralInView, drawnTarget].forEach(m => {
        pts.push(projectElevation(m.start, axis), projectElevation(m.end, axis));
    });
    const bounds = boundsOf(pts);

    // Orient the horizontal axis as viewed from OUTSIDE the jacket face in 3D:
    //  - axis === "x" at z < -0.5 (e.g. ROW B): camera at -Z looking +Z puts +X (B4) on left, -X (B1) on right
    //  - axis === "z" at x > +0.5 (e.g. ROW 4): camera at +X looking -X puts +Z (A4) on left, -Z (B4) on right
    const perpIdx: 0 | 2 = axis === "x" ? 2 : 0;
    const depthRefPool = structuralInView.filter(m => !isClampMember(m) && !isRiserMember(m));
    const avgDepth = depthRefPool.length > 0
        ? depthRefPool.reduce((acc, m) => acc + (m.start[perpIdx] + m.end[perpIdx]) / 2, 0) / depthRefPool.length
        : (target.start[perpIdx] + target.end[perpIdx]) / 2;
    const flipU = axis === "x" ? avgDepth < -0.5 : avgDepth > 0.5;

    // Reserve left space for "EL (-)25.000 m" + "WN N1" badges, right space for "WN N2" badges, top for "Leg A1"
    const headerH = opts?.headerH ?? 8.2;
    const contentBox: Box = { x: box.x, y: box.y + headerH, w: box.w, h: box.h - headerH };
    const view = makeView(contentBox, bounds, true, 24.5, 13.5, 4.5, 1.5, flipU);

    const displayElevs = (activeElevs.length > 0 ? activeElevs : elevs)
        .filter(v => v >= bounds.minV - 1.5 && v <= bounds.maxV + 1.5)
        .sort((a, b) => b - a);

    // Identify left and right leg columns in page space
    const legMembers = structuralInView.filter(m => isLegMember(m));
    const legColsRaw: { label: string; member: SketchMember; topPx: number; topPy: number }[] = [];
    legMembers.forEach(m => {
        const lbl = cleanLegLabel(m.sLeg || m.fLeg || m.qid);
        const topPt = m.start[1] >= m.end[1] ? m.start : m.end;
        const [px, py] = view.toPage(...projectElevation(topPt, axis));
        const existing = legColsRaw.find(c => Math.abs(c.topPx - px) < 5.0);
        if (!existing) {
            legColsRaw.push({ label: lbl, member: m, topPx: px, topPy: py });
        } else if (lbl && !existing.label) {
            existing.label = lbl;
        }
    });
    legColsRaw.sort((a, b) => a.topPx - b.topPx);

    // Helper to interpolate X of a leg at elevation v
    const getLegPageXAtElev = (legMem: SketchMember, v: number): Pt2 => {
        const dy = legMem.end[1] - legMem.start[1];
        const t = Math.abs(dy) > 1e-6 ? Math.min(1, Math.max(0, (v - legMem.start[1]) / dy)) : 0.5;
        const p3 = lerp3(legMem.start, legMem.end, t);
        return view.toPage(...projectElevation(p3, axis));
    };

    const leftLegCol = legColsRaw[0] || null;
    const rightLegCol = legColsRaw.length > 1 ? legColsRaw[legColsRaw.length - 1] : null;

    // 1. Draw left-side Elevation Datum Lines + black downward triangle + "EL (-)25.000 m"
    const datumStartX = box.x + 2.2;
    displayElevs.forEach(v => {
        const [minPageX, py] = view.toPage(flipU ? bounds.maxU : bounds.minU, v);
        const stopX = leftLegCol ? getLegPageXAtElev(leftLegCol.member, v)[0] : minPageX;

        // Dashed horizontal datum line from left margin to left leg
        doc.setDrawColor(145, 160, 180);
        doc.setLineWidth(0.14);
        (doc as any).setLineDashPattern([0.8, 0.6], 0);
        doc.line(datumStartX, py, stopX, py);
        (doc as any).setLineDashPattern([], 0);

        // Downward black triangle marker sitting on the datum line
        const triX = datumStartX + 1.6;
        doc.setFillColor(20, 24, 32);
        doc.triangle(triX - 0.85, py - 1.15, triX + 0.85, py - 1.15, triX, py - 0.05, "F");

        // Elevation text above datum line
        doc.setFont("helvetica", "bold");
        doc.setFontSize(4.4);
        doc.setTextColor(20, 24, 32);
        doc.text(`EL ${formatElev3D(v)}`, datumStartX, py - 1.55);
    });

    // 2. Draw 3D-shaded framing braces (resized so HOM members, diagonals, node welds, and anodes are clearly distinct)
    const isSameAsTarget = (m: SketchMember) =>
        Boolean(target.qid && m.qid && m.qid.toUpperCase() === target.qid.toUpperCase());

    const pileMembers = structuralInView.filter(m => isPileMember(m) && !isSameAsTarget(m));
    const riserMembers = structuralInView.filter(m => isRiserMember(m) && !isSameAsTarget(m));
    const clampMembers = structuralInView.filter(m => isClampMember(m) && !isSameAsTarget(m));
    const braces = structuralInView.filter(
        m => !isPointMember(m) && !isLegMember(m) && !isPileMember(m) && !isRiserMember(m) && !isClampMember(m) && !isSameAsTarget(m)
    );
    const diagonals = braces.filter(m => !isHorizontalMember(m));
    const horizontals = braces.filter(m => isHorizontalMember(m));

    const tubeRadiusForMember = (m: SketchMember): number => {
        const len = memberLength(m);
        if (len < 2.5) return 0.22;
        if (len < 6.0) return 0.30;
        return 0.40;
    };

    // Draw all non-target diagonals & horizontals in silver
    diagonals.forEach(m => {
        const a = view.toPage(...projectElevation(m.start, axis));
        const b = view.toPage(...projectElevation(m.end, axis));
        drawShadedTube(doc, a[0], a[1], b[0], b[1], tubeRadiusForMember(m), "silver");
    });

    horizontals.forEach(m => {
        const a = view.toPage(...projectElevation(m.start, axis));
        const b = view.toPage(...projectElevation(m.end, axis));
        drawShadedTube(doc, a[0], a[1], b[0], b[1], tubeRadiusForMember(m), "silver");
    });

    // 2a. Draw Pile Legs (PL) in yellow-gold (matching the 3D viewer's yellow PileLeg cylinders)
    pileMembers.forEach(m => {
        const a = view.toPage(...projectElevation(m.start, axis));
        const b = view.toPage(...projectElevation(m.end, axis));
        drawShadedTube(doc, a[0], a[1], b[0], b[1], 0.56, "gold");
        // Top crown collar on pile leg
        const topPt = a[1] <= b[1] ? a : b;
        const botPt = a[1] <= b[1] ? b : a;
        const dx = botPt[0] - topPt[0];
        const dy = botPt[1] - topPt[1];
        const len = Math.hypot(dx, dy) || 1;
        drawJointCollar(doc, topPt[0], topPt[1], dx / len, dy / len, 0.62, 0.28, "amber");
    });

    // 2b. Non-target Node Weld (`WN` / `WP`) bands in silver (thinned so they never crowd)
    const weldComps = elevContext.filter(m => isWeldMember(m) && !isSameAsTarget(m));
    const targetElevMid = view.toPage(...projectElevation(lerp3(drawnTarget.start, drawnTarget.end, 0.5), axis));
    const placedElevWelds: Pt2[] = [];
    weldComps.forEach(w => {
        const a = view.toPage(...projectElevation(w.start, axis));
        const b = view.toPage(...projectElevation(w.end, axis));
        const cx = (a[0] + b[0]) / 2;
        const cy = (a[1] + b[1]) / 2;
        if (Math.hypot(cx - targetElevMid[0], cy - targetElevMid[1]) < 2.0) return;
        if (placedElevWelds.some(p => Math.hypot(p[0] - cx, p[1] - cy) < 2.4)) return;
        placedElevWelds.push([cx, cy]);
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        const ux = len > 1e-4 ? dx / len : 1;
        const uy = len > 1e-4 ? dy / len : 0;
        drawJointCollar(doc, cx, cy, ux, uy, 0.28, 0.18, "silver");
    });

    // Draw main vertical/battered legs as 3D-shaded silver cylinders (0.76mm radius)
    legMembers.forEach(m => {
        if (isSameAsTarget(m)) return;
        const a = view.toPage(...projectElevation(m.start, axis));
        const b = view.toPage(...projectElevation(m.end, axis));
        drawShadedTube(doc, a[0], a[1], b[0], b[1], 0.76, "silver");

        // Compact weld ring at each horizontal framing elevation along the leg
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        displayElevs.forEach(v => {
            const [jx, jy] = getLegPageXAtElev(m, v);
            drawJointCollar(doc, jx, jy, ux, uy, 0.68, 0.22, "silver");
        });
    });

    // 2b-ii. Draw Risers (RS) in dark charcoal/black and Riser Clamps (CL) in yellow-amber (matching the 3D viewer)
    riserMembers.forEach(m => {
        const a = view.toPage(...projectElevation(m.start, axis));
        const b = view.toPage(...projectElevation(m.end, axis));
        drawShadedTube(doc, a[0], a[1], b[0], b[1], 0.26, "charcoal");
    });
    clampMembers.forEach(m => {
        const a = view.toPage(...projectElevation(m.start, axis));
        const b = view.toPage(...projectElevation(m.end, axis));
        const cx = (a[0] + b[0]) / 2;
        const cy = (a[1] + b[1]) / 2;
        drawJointCollar(doc, cx, cy, 0, 1, 0.36, 0.24, "amber");
    });

    // 2c. Draw Sacrificial Standoff Anodes (`AN` / `BAN...`) on the face in cyan (thinned when closely packed)
    const anodeComps = elevContext.filter(m => isAnodeMember(m) && !isSameAsTarget(m));
    const placedElevAnodes: Pt2[] = [];
    anodeComps.forEach(an => {
        const a = view.toPage(...projectElevation(an.start, axis));
        const b = view.toPage(...projectElevation(an.end, axis));
        const cx = (a[0] + b[0]) / 2;
        const cy = (a[1] + b[1]) / 2;
        if (placedElevAnodes.some(p => Math.hypot(p[0] - cx, p[1] - cy) < 2.8)) return;
        placedElevAnodes.push([cx, cy]);
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        const ux = len > 1e-4 ? dx / len : 1;
        const uy = len > 1e-4 ? dy / len : 0;
        drawAnodeSymbol(
            doc,
            cx,
            cy,
            ux,
            uy,
            0.34,
            "cyan"
        );
    });

    // Layout pass: reserve the fixed badges first so callouts are placed around them, never on top
    const placer = createLabelPlacer(view.inner);
    const nodeSource = allMembers || context;
    const nodeBadges: { jx: number; jy: number; side: -1 | 1; text: string }[] = [];
    displayElevs.forEach(v => {
        ([[leftLegCol, -1], [rightLegCol, 1]] as [typeof leftLegCol, -1 | 1][]).forEach(([col, side]) => {
            if (!col) return;
            const dyL = col.member.end[1] - col.member.start[1];
            const t = Math.abs(dyL) > 1e-6 ? Math.min(1, Math.max(0, (v - col.member.start[1]) / dyL)) : 0.5;
            const p3 = lerp3(col.member.start, col.member.end, t);
            const [jx, jy] = view.toPage(...projectElevation(p3, axis));
            if (nodeBadges.some(nb => nb.side === side && Math.abs(nb.jy - jy) < 3.4)) return;
            const text = findWeldNodeNearPoint(p3, nodeSource, 2.2, col.label);
            if (!text) return;
            doc.setFont("helvetica", "bold");
            doc.setFontSize(4.4);
            const bw = Math.max(6.6, doc.getTextWidth(text) + 3.0);
            placer.reserve({ x: jx + side * 6.8 - bw / 2, y: jy - 1.43, w: bw, h: 2.85 });
            nodeBadges.push({ jx, jy, side, text });
        });
    });
    legColsRaw.forEach(col => {
        if (col.label) placer.reserve({ x: col.topPx - 6, y: contentBox.y + 1.0, w: 12, h: 2.8 });
    });

    // 3. Draw Target Member / Component in 3D-shaded bright RED on top of context
    drawTarget3D(doc, view, target, flags, (p) => projectElevation(p, axis), "elevation", drawnTarget, false, placer);

    // 3b. Anomaly callouts of OTHER members are intentionally not drawn: each page only labels
    // its own section's anomaly/debris (the red target callout above).

    // 4. Draw Top Leg Badges ("Leg A1", "Leg B1") and Side Node Badges (node numbers only, e.g. "378")
    legColsRaw.forEach((col) => {
        if (!col.label) return;
        const topBadgeY = contentBox.y + 2.4;
        const legTitle = `Leg ${col.label}`;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(4.5);
        const bw = Math.max(9.5, doc.getTextWidth(legTitle) + 2.8);
        const bh = 2.7;
        doc.setFillColor(...LEG_BADGE_GREY);
        doc.setDrawColor(85, 90, 98);
        doc.setLineWidth(0.14);
        doc.roundedRect(col.topPx - bw / 2, topBadgeY - bh / 2, bw, bh, 0.4, 0.4, "FD");
        doc.setTextColor(255, 255, 255);
        doc.text(legTitle, col.topPx, topBadgeY + 0.65, { align: "center" });
    });
    doc.setTextColor(0, 0, 0);

    // Side node badges (node number only) at each framing elevation along the left / right legs
    nodeBadges.forEach(b => {
        drawLegAndNodeBadge(doc, b.jx + b.side * 0.8, b.jy, b.jx + b.side * 6.8, b.jy, "", b.text);
    });
};

/**
 * 3D Framing Plan (Plan View):
 *  - Shows horizontal perimeter & X-brace framing at the relevant elevation as resized 3D-shaded tubes
 *  - Clearly distinguishes Node Welds (`WN` stepped collar rings), `HOM` members, and Anodes (`AN` cyan standoff bars)
 *  - Highlights members where anomalies have been identified in vibrant AMBER-ORANGE and the target member in bright RED
 *  - Renders 3D cylindrical leg cans at each corner leg with two-tier Leg + WN callout badges (`A2 / WN N2`)
 *  - Includes a 4-point compass rose in the bottom-left corner
 */
export const drawPlanView = (
    doc: jsPDF,
    box: Box,
    context: SketchMember[],
    target: SketchMember,
    flags: DebrisFlag[],
    relevantElevations?: number[],
    allMembers?: SketchMember[],
    platformSpec?: PlatformNorthSpec | null,
    opts?: { headerH?: number; hideCompass?: boolean }
) => {
    const elevs = deriveElevs(target, flags, relevantElevations);
    const planContext = filterPlanContextForElevations(context, elevs, 1.5, allMembers);

    const structuralInPlan = planContext.filter(m => !isAnodeMember(m) && !isWeldMember(m));

    // If the target itself is an Anode (AN) or Node Weld (WN), highlight its host structural member too
    if (isAnodeMember(target) || isWeldMember(target)) {
        const host = findHostStructuralMember(target, structuralInPlan);
        if (host) {
            host.hasAnomaly = true;
            if (!host.anomalyLabel) host.anomalyLabel = target.qid;
        }
    }

    // Slice vertical / battered column or pipe target to the relevant elevation range for Plan View
    let drawnTarget: SketchMember = target;
    if (isColumnOrPipeMember(target) && !isAnodeMember(target) && !isWeldMember(target) && elevs.length > 0) {
        const dy = target.end[1] - target.start[1];
        const minE = Math.min(...elevs);
        const maxE = Math.max(...elevs);
        const t0 = Math.abs(dy) > 1e-6 ? Math.min(1, Math.max(0, (minE - target.start[1]) / dy)) : 0.5;
        const t1 = Math.abs(dy) > 1e-6 ? Math.min(1, Math.max(0, (maxE - target.start[1]) / dy)) : 0.5;
        drawnTarget = {
            ...target,
            start: lerp3(target.start, target.end, t0),
            end: lerp3(target.start, target.end, t1)
        };
    } else if (isAnodeMember(target) || isWeldMember(target)) {
        const matchingResolved = planContext.find(
            m => m.qid && target.qid && m.qid.toUpperCase() === target.qid.toUpperCase()
        );
        if (matchingResolved) drawnTarget = matchingResolved;
    }

    const pts: Pt2[] = [];
    [...structuralInPlan, drawnTarget].forEach(m => pts.push(projectPlan(m.start), projectPlan(m.end)));
    const bounds = boundsOf(pts);

    const headerH = opts?.headerH ?? 8.2;
    const contentBox: Box = { x: box.x, y: box.y + headerH, w: box.w, h: box.h - headerH };
    // Reserve horizontal & vertical margin around the framing rectangle for the corner leg badges
    const view = makeView(contentBox, bounds, false, 13.5, 13.5, 5.5, 6.0);

    const isSameAsTarget = (m: SketchMember) =>
        Boolean(target.qid && m.qid && m.qid.toUpperCase() === target.qid.toUpperCase());

    const legCans: { label: string; pos3: Vec3; px: number; py: number; isTarget: boolean; hasAnomaly: boolean }[] = [];
    const framingLines: { m: SketchMember; a: Pt2; b: Pt2 }[] = [];

    const hasTrueLegSlices = structuralInPlan.some(
        m => !isPointMember(m) && isLegMember(m)
    );

    structuralInPlan.forEach(m => {
        if (isPointMember(m)) return;
        const a = view.toPage(...projectPlan(m.start));
        const b = view.toPage(...projectPlan(m.end));
        const isEligibleLegSlice = isLegMember(m) || (
            !hasTrueLegSlices &&
            isColumnOrPipeMember(m) &&
            !isPileOrSkirtComponent(m) &&
            !isRiserMember(m) &&
            !isAppurtenanceMember(m)
        );
        if (isEligibleLegSlice && Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.35) {
            const lbl = cleanLegLabel(m.sLeg || m.fLeg || m.qid);
            const existing = legCans.find(
                c => (lbl && c.label && c.label === lbl) || Math.hypot(c.px - a[0], c.py - a[1]) < 3.5
            );
            if (!existing) {
                legCans.push({
                    label: lbl,
                    pos3: m.start,
                    px: a[0],
                    py: a[1],
                    isTarget: isSameAsTarget(m),
                    hasAnomaly: Boolean(m.hasAnomaly)
                });
            } else {
                if (lbl && !existing.label) existing.label = lbl;
                if (m.hasAnomaly) existing.hasAnomaly = true;
            }
        } else if (!isSameAsTarget(m)) {
            framingLines.push({ m, a, b });
        }
    });

    // Fallback only if no leg members were present in context: infer at most ONE leg can per unique leg ID,
    // picking the outermost primary jacket framing endpoint (ignoring short <=3m pile-guide standoffs when bay framing exists).
    if (legCans.length === 0) {
        const midX = (bounds.minU + bounds.maxU) / 2;
        const midZ = (bounds.minV + bounds.maxV) / 2;
        const primaryPlanBraces = structuralInPlan.filter(m => !isPileOrSkirtComponent(m) && memberLength(m) >= 3.2);
        const legEndpointPool = primaryPlanBraces.length > 0 ? primaryPlanBraces : structuralInPlan;
        const candidatesByLeg = new Map<string, { pos3: Vec3; px: number; py: number; score: number }>();
        const considerEndpoint = (lblRaw: string | undefined, pt: Vec3) => {
            const lbl = cleanLegLabel(lblRaw);
            if (!lbl) return;
            const [px, py] = view.toPage(...projectPlan(pt));
            const score = Math.hypot(pt[0] - midX, pt[2] - midZ);
            const prev = candidatesByLeg.get(lbl);
            if (!prev || score > prev.score) {
                candidatesByLeg.set(lbl, { pos3: pt, px, py, score });
            }
        };
        legEndpointPool.forEach(m => {
            considerEndpoint(m.sLeg, m.start);
            considerEndpoint(m.fLeg, m.end);
        });
        candidatesByLeg.forEach((cand, lbl) => {
            if (!legCans.some(c => c.label === lbl || Math.hypot(c.px - cand.px, c.py - cand.py) < 3.5)) {
                legCans.push({ label: lbl, pos3: cand.pos3, px: cand.px, py: cand.py, isTarget: false, hasAnomaly: false });
            }
        });
    }

    const planTubeRadius = (m: SketchMember): number => {
        const len = memberLength(m);
        if (len < 2.5) return 0.22;
        if (len < 6.0) return 0.30;
        return 0.42;
    };

    // 1. Draw all non-target 3D-shaded framing members in silver
    framingLines.forEach(({ m, a, b }) => {
        drawShadedTube(doc, a[0], a[1], b[0], b[1], planTubeRadius(m), "silver");
    });

    // Detect interior X-brace / K-brace center node intersection (only for primary diagonal braces >= 6m, never short CGF sub-members)
    const centerX = view.inner.x + view.inner.w / 2;
    const centerY = view.inner.y + view.inner.h / 2;
    const interiorJoints: { pos3: Vec3; px: number; py: number; dirX: number; dirY: number }[] = [];

    const allFramingWithTarget = [
        ...framingLines.map(f => f.m),
        ...(isColumnOrPipeMember(target) || isAnodeMember(target) || isWeldMember(target) ? [] : [drawnTarget])
    ].filter(m => memberLength(m) >= 6.0);
    for (let i = 0; i < allFramingWithTarget.length; i++) {
        for (let j = i + 1; j < allFramingWithTarget.length; j++) {
            const m1 = allFramingWithTarget[i];
            const m2 = allFramingWithTarget[j];
            const mid1: Vec3 = lerp3(m1.start, m1.end, 0.5);
            const mid2: Vec3 = lerp3(m2.start, m2.end, 0.5);
            if (Math.hypot(mid1[0] - mid2[0], mid1[2] - mid2[2]) < 0.8) {
                const [px, py] = view.toPage(...projectPlan(mid1));
                const nearCorner = legCans.some(c => Math.hypot(c.px - px, c.py - py) < 5.0);
                if (!nearCorner && !interiorJoints.some(ij => Math.hypot(ij.px - px, ij.py - py) < 4.5)) {
                    const a1 = view.toPage(...projectPlan(m1.start));
                    const b1 = view.toPage(...projectPlan(m1.end));
                    const len1 = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]) || 1;
                    interiorJoints.push({
                        pos3: mid1,
                        px,
                        py,
                        dirX: (b1[0] - a1[0]) / len1,
                        dirY: (b1[1] - a1[1]) / len1
                    });
                }
            }
        }
    }

    // Draw small simple weld ring at primary interior X-brace intersection
    interiorJoints.forEach(ij => {
        drawJointCollar(doc, ij.px, ij.py, ij.dirX, ij.dirY, 0.34, 0.20, "silver");
    });

    // 1b. Non-target Node Weld (`WN` / `WP`) bands in silver (thinned so dense CGF bays stay clear)
    const weldComps = planContext.filter(m => isWeldMember(m) && !isSameAsTarget(m));
    const targetPlanMid = view.toPage(...projectPlan(lerp3(drawnTarget.start, drawnTarget.end, 0.5)));
    const placedPlanWelds: Pt2[] = [];
    weldComps.forEach(w => {
        const a = view.toPage(...projectPlan(w.start));
        const b = view.toPage(...projectPlan(w.end));
        const cx = (a[0] + b[0]) / 2;
        const cy = (a[1] + b[1]) / 2;
        if (legCans.some(c => Math.hypot(c.px - cx, c.py - cy) < 2.4)) return;
        if (Math.hypot(cx - targetPlanMid[0], cy - targetPlanMid[1]) < 2.2) return;
        if (placedPlanWelds.some(p => Math.hypot(p[0] - cx, p[1] - cy) < 2.6)) return;
        placedPlanWelds.push([cx, cy]);
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        const ux = len > 1e-4 ? dx / len : 1;
        const uy = len > 1e-4 ? dy / len : 0;
        drawJointCollar(doc, cx, cy, ux, uy, 0.28, 0.18, "silver");
    });

    // 1c. Draw Sacrificial Standoff Anodes (`AN` / `BAN...`) on this plan level in cyan (thinned when closely packed)
    const anodeComps = planContext.filter(m => isAnodeMember(m) && !isSameAsTarget(m));
    const placedPlanAnodes: Pt2[] = [];
    anodeComps.forEach(an => {
        const a = view.toPage(...projectPlan(an.start));
        const b = view.toPage(...projectPlan(an.end));
        const cx = (a[0] + b[0]) / 2;
        const cy = (a[1] + b[1]) / 2;
        if (placedPlanAnodes.some(p => Math.hypot(p[0] - cx, p[1] - cy) < 2.8)) return;
        placedPlanAnodes.push([cx, cy]);
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        const ux = len > 1e-4 ? dx / len : 1;
        const uy = len > 1e-4 ? dy / len : 0;
        drawAnodeSymbol(
            doc,
            cx,
            cy,
            ux,
            uy,
            0.34,
            "cyan"
        );
    });

    // Layout pass: reserve the corner Leg / node badges first so callouts are placed around them
    const allSource = allMembers || context;
    const placer = createLabelPlacer(view.inner);
    const sortedCans = [...legCans].sort((a, b) => (Math.abs(a.py - b.py) > 4 ? a.py - b.py : a.px - b.px));
    const minCanX = sortedCans.length > 0 ? Math.min(...sortedCans.map(c => c.px)) : centerX;
    const maxCanX = sortedCans.length > 0 ? Math.max(...sortedCans.map(c => c.px)) : centerX;
    const xSpan = maxCanX - minCanX;
    const legBadges = sortedCans.map((can, idx) => {
        const isLeft = can.px <= centerX;
        const isTop = can.py <= centerY;
        const isOuterCol = sortedCans.length <= 4 || xSpan < 8 || Math.abs(can.px - minCanX) < 3.0 || Math.abs(can.px - maxCanX) < 3.0;
        const nodeText = findWeldNodeNearPoint(can.pos3, allSource, 2.2, can.label);
        const legText = can.label || `L${idx + 1}`;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(4.8);
        const w = Math.max(9.5, doc.getTextWidth(legText) + 3.2);
        const h = nodeText ? 2.85 * 2 + 0.35 : 2.85;
        const badgeX = isOuterCol ? can.px + (isLeft ? -8.6 : 8.6) : can.px;
        const badgeY = isOuterCol ? can.py + (isTop ? -1.2 : 1.2) : can.py + (isTop ? -4.8 : 5.2);
        const anchorX = isOuterCol ? can.px + (isLeft ? -0.85 : 0.85) : can.px;
        const anchorY = isOuterCol ? can.py : can.py + (isTop ? -0.85 : 0.85);
        placer.reserve({ x: badgeX - w / 2, y: badgeY - h / 2, w, h });
        return {
            anchorX,
            anchorY,
            badgeX,
            badgeY,
            legText,
            nodeText
        };
    });

    // 2. Draw Target Member in 3D-shaded bright RED (before corner leg cans so cans cap the ends cleanly)
    const targetIsLegCan = legCans.some(c => c.isTarget);
    if (!targetIsLegCan) {
        drawTarget3D(doc, view, target, flags, projectPlan, "plan", drawnTarget, false);
    }

    // 3. Draw reduced top-view circular corner leg nodes (0.95mm radius) on top of framing ends
    const targetVariant = resolveTargetVariant(flags);
    legCans.forEach(can => {
        const variant = can.isTarget ? targetVariant : "silver";
        drawPlanLegCan(doc, can.px, can.py, can.isTarget ? 1.05 : 0.95, variant);
    });

    // 4. Draw Red Callout Tag(s) on the target member on top of everything
    drawTarget3D(doc, view, target, flags, projectPlan, "plan", drawnTarget, true, placer);

    // 4b. Anomaly callouts of OTHER members are intentionally not drawn (only this section's own callout).

    // 5. Corner Leg badges with node number (e.g. "A2" over "378")
    legBadges.forEach(b => {
        drawLegAndNodeBadge(doc, b.anchorX, b.anchorY, b.badgeX, b.badgeY, b.legText, b.nodeText);
    });

    // 6. Interior node callouts (node number only), only where a real primary X-brace node number is known
    // and never crowding the target member
    let interiorShown = 0;
    interiorJoints.forEach(ij => {
        if (interiorShown >= 4) return;
        if (Math.hypot(ij.px - targetPlanMid[0], ij.py - targetPlanMid[1]) < 6.0) return;
        const nodeText = findWeldNodeNearPoint(ij.pos3, allSource);
        if (!nodeText) return;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(4.3);
        const w = Math.max(6.2, doc.getTextWidth(nodeText) + 2.8);
        const [cx, cy] = placer.place(ij.px, ij.py, w, 2.75, Math.PI / 2);
        if (Math.hypot(cx - ij.px, cy - ij.py) > 9.5) return;
        drawWeldNodeCallout(doc, ij.px, ij.py, cx, cy, nodeText);
        interiorShown++;
    });

    // 7. Draw 4-point Compass Rose in the bottom-left corner oriented by Platform North Side from Platform Specs
    if (!opts?.hideCompass) {
        const effectivePlatformSpec: PlatformNorthSpec | null =
            platformSpec ||
            (allMembers as any)?.platformSpec ||
            (context as any)?.platformSpec ||
            null;
        const northAngleRad = resolvePlatformNorthAngleRad(effectivePlatformSpec, legCans);
        drawCompassRose(doc, box.x + 5.2, box.y + box.h - 4.8, 2.3, northAngleRad);
    }
};

/** Red is reserved for anomalies; blue is used when all flags on the target component are non-anomaly. */
export const resolveTargetVariant = (flags: DebrisFlag[]): "red" | "blue" =>
    flags.length > 0 && flags.every(f => f.isAnomaly === false) ? "blue" : "red";

function drawTarget3D(
    doc: jsPDF,
    view: View,
    target: SketchMember,
    flags: DebrisFlag[],
    project: (p: Vec3) => Pt2,
    mode: "elevation" | "plan",
    drawnTarget: SketchMember = target,
    calloutsOnly = false,
    placer?: LabelPlacer
) {
    const a = view.toPage(...project(drawnTarget.start));
    const b = view.toPage(...project(drawnTarget.end));
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const pointLike = len < 0.5;
    const cx = (a[0] + b[0]) / 2;
    const cy = (a[1] + b[1]) / 2;
    const ux = len > 1e-4 ? dx / len : 1;
    const uy = len > 1e-4 ? dy / len : 0;
    const targetVariant = resolveTargetVariant(flags);

    if (!calloutsOnly) {
        if (isAnodeMember(target)) {
            drawAnodeSymbol(doc, cx, cy, ux, uy, 0.36, targetVariant);
        } else if (isWeldMember(target)) {
            drawJointCollar(doc, cx, cy, ux, uy, 0.42, 0.26, targetVariant);
        } else if (pointLike && (isLegMember(target) || isColumnOrPipeMember(target))) {
            drawPlanLegCan(doc, cx, cy, 1.05, targetVariant);
        } else if (pointLike) {
            drawJointCollar(doc, cx, cy, ux, uy, 0.42, 0.26, targetVariant);
        } else {
            const targetR = isLegMember(target) ? 0.86 : mode === "plan" ? 0.56 : 0.54;
            drawShadedTube(doc, a[0], a[1], b[0], b[1], targetR, targetVariant);
        }
    }

    if (mode === "plan" && !calloutsOnly) return;

    const { perp } = dirAndPerp(a, b);
    const calloutItems = flags.length > 0
        ? flags
        : [{ n: 1, t: 0.5, clockDeg: 0, material: "metallic" as MaterialClass, touching: true, hazardous: false, approx: false, label: target.qid, isAnomaly: true }];

    calloutItems.forEach((f, idx) => {
        const p3 = lerp3(drawnTarget.start, drawnTarget.end, f.t);
        const [px, py] = view.toPage(...project(p3));
        const stagger = idx % 2 === 0 ? 1 : -1;
        const dist = 5.2 + (idx % 3) * 1.4;
        const ox = pointLike ? (idx % 2 === 0 ? 6.5 : -6.5) : perp[0] * dist * stagger + (perp[1] !== 0 ? 2.2 : 0);
        const oy = pointLike ? -5.0 - idx * 3.5 : perp[1] * dist * stagger;

        const tagText = f.label
            ? f.label
            : calloutItems.length === 1
                ? (target.qid || `#${f.n}`)
                : `#${f.n} ${target.qid || ""}`.trim();

        let tcx = px + ox;
        let tcy = py + oy;
        if (placer) {
            const { w, h } = redTagSize(doc, tagText);
            [tcx, tcy] = placer.place(px, py, w, h, Math.atan2(oy, ox));
        }
        const calloutVariant: "red" | "blue" = f.isAnomaly === false ? "blue" : "red";
        drawRedMemberCallout(doc, px, py, tcx, tcy, tagText, view.inner, calloutVariant);
    });
}

const fmtM = (v: number) => `${Math.round(v * 100) / 100}`;

/**
 * Member detail: the member unrolled along its own axis (start -> end) with a
 * length scale, start/end node & leg names, and numbered flags, plus a clock cross-section on the right.
 */
export const drawMemberDetail = (
    doc: jsPDF,
    box: Box,
    target: SketchMember,
    flags: DebrisFlag[],
    allMembers?: SketchMember[]
) => {
    const len = memberLength(target);
    const crossW = 46;
    const stripBox: Box = { x: box.x, y: box.y + 5, w: box.w - crossW, h: box.h - 5 };

    // Resolve start/end nodes and legs from target, its host member (for anodes/welds), or nearby 3D nodes
    const endpoints = getMemberLegEndpoints(target);
    let rawSNode = formatWeldNodeLabel(target.sNode);
    let rawFNode = formatWeldNodeLabel(target.fNode);
    let rawSLeg = cleanLegLabel(endpoints.sLeg);
    let rawFLeg = cleanLegLabel(endpoints.fLeg);

    if (allMembers && allMembers.length > 0 && (!rawSNode || !rawFNode || !rawSLeg || !rawFLeg)) {
        const structuralPool = allMembers.filter(m => !isAnodeMember(m) && !isWeldMember(m) && !isPointMember(m));
        const host = findHostStructuralMember(target, structuralPool);
        if (host) {
            const hostEp = getMemberLegEndpoints(host);
            if (!rawSNode) rawSNode = formatWeldNodeLabel(host.sNode);
            if (!rawFNode) rawFNode = formatWeldNodeLabel(host.fNode);
            if (!rawSLeg) rawSLeg = cleanLegLabel(hostEp.sLeg);
            if (!rawFLeg) rawFLeg = cleanLegLabel(hostEp.fLeg);
        }
        if (!rawSNode) rawSNode = findWeldNodeNearPoint(target.start, allMembers, 2.2, rawSLeg);
        if (!rawFNode) rawFNode = findWeldNodeNearPoint(target.end, allMembers, 2.2, rawFLeg);
    }

    // Show the higher end on the left so "top" reads left to right
    const swap = target.end[1] > target.start[1] + 0.05;
    const left = swap ? target.end : target.start;
    const right = swap ? target.start : target.end;
    const leftNode = swap ? rawFNode : rawSNode;
    const rightNode = swap ? rawSNode : rawFNode;
    const leftLeg = swap ? rawFLeg : rawSLeg;
    const rightLeg = swap ? rawSLeg : rawFLeg;
    const dispT = (t: number) => (swap ? 1 - t : t);

    const hasEndBadges = Boolean(leftLeg || leftNode || rightLeg || rightNode);
    const barPadX = hasEndBadges ? 16.5 : 14;
    const barX0 = stripBox.x + barPadX;
    const barX1 = stripBox.x + stripBox.w - barPadX;
    const barY = stripBox.y + stripBox.h * 0.55;
    const barH = 5;

    // 3D-shaded member bar
    drawShadedTube(doc, barX0, barY, barX1, barY, barH / 2, "silver");
    doc.setDrawColor(...BRAND);
    doc.setLineWidth(0.25);
    doc.rect(barX0, barY - barH / 2, barX1 - barX0, barH, "S");

    // Two-tier Leg + Node badges on the left (start) and right (end) ends of the member bar
    if (leftLeg || leftNode) {
        drawLegAndNodeBadge(doc, barX0, barY, barX0 - 8.2, barY, leftLeg, leftNode);
    }
    if (rightLeg || rightNode) {
        drawLegAndNodeBadge(doc, barX1, barY, barX1 + 8.2, barY, rightLeg, rightNode);
    }

    // scale ticks along the member
    if (len > 0.05) {
        const step = niceStep(len, 6);
        doc.setFontSize(5.5);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(90, 90, 90);
        doc.setDrawColor(130, 130, 130);
        doc.setLineWidth(0.1);
        for (let d = 0; d <= len + 1e-9; d += step) {
            const x = barX0 + (d / len) * (barX1 - barX0);
            doc.line(x, barY + barH / 2, x, barY + barH / 2 + 1.2);
            doc.text(`${fmtM(d)}m`, x, barY + barH / 2 + 4, { align: "center" });
        }
        doc.setTextColor(0, 0, 0);
    }

    // end labels (Elevation + Leg + Start/End Node above both ends of the bar)
    const leftMetaParts = [
        leftLeg ? `Leg ${leftLeg}` : "",
        leftNode ? `Node ${leftNode}` : ""
    ].filter(Boolean);
    const rightMetaParts = [
        rightLeg ? `Leg ${rightLeg}` : "",
        rightNode ? `Node ${rightNode}` : ""
    ].filter(Boolean);
    const leftEndLabel = leftMetaParts.length > 0
        ? `EL ${fmtM(left[1])}m  (${leftMetaParts.join(" / ")})`
        : `EL ${fmtM(left[1])}m`;
    const rightEndLabel = rightMetaParts.length > 0
        ? `(${rightMetaParts.join(" / ")})  EL ${fmtM(right[1])}m`
        : `EL ${fmtM(right[1])}m`;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.4);
    doc.setTextColor(...BRAND);
    doc.text(leftEndLabel, barX0, barY - barH / 2 - 1.5, { align: "left" });
    doc.text(rightEndLabel, barX1, barY - barH / 2 - 1.5, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.5);
    doc.setTextColor(90, 90, 90);
    doc.text(`Length ${fmtM(len)} m`, (barX0 + barX1) / 2, stripBox.y + stripBox.h - 2, { align: "center" });
    doc.setTextColor(0, 0, 0);

    // flags above the bar, staggered when close together
    const sorted = [...flags].sort((p, q) => dispT(p.t) - dispT(q.t));
    let lastX = -999;
    let lastLevel = 1;
    sorted.forEach(f => {
        const x = barX0 + dispT(f.t) * (barX1 - barX0);
        const level = x - lastX < 6 ? (lastLevel + 1) % 3 : 0;
        lastX = x;
        lastLevel = level;
        const fy = barY - barH / 2 - 5.5 - level * 4.8;
        doc.setDrawColor(120, 120, 120);
        doc.setLineWidth(0.1);
        doc.line(x, barY - barH / 2, x, fy + 2);
        drawFlagMarker(doc, x, fy, f, 2.0);
    });

    // clock cross-section
    const cx = box.x + box.w - crossW / 2;
    const cy = box.y + 5 + (box.h - 5) / 2 - 1;
    const R = 10.5;
    doc.setDrawColor(...BRAND);
    doc.setLineWidth(0.5);
    doc.setFillColor(226, 232, 240);
    doc.circle(cx, cy, R * 0.55, "FD");
    doc.setLineWidth(0.15);
    doc.setDrawColor(140, 140, 140);
    doc.circle(cx, cy, R, "S");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.setTextColor(90, 90, 90);
    ([["12", 0], ["3", 90], ["6", 180], ["9", 270]] as [string, number][]).forEach(([lbl, deg]) => {
        const rad = (deg * Math.PI) / 180;
        const tx = cx + Math.sin(rad) * (R + 4.8);
        const ty = cy - Math.cos(rad) * (R + 4.8) + (deg === 0 ? -0.2 : deg === 180 ? 2.0 : 0.8);
        doc.line(cx + Math.sin(rad) * (R - 1.0), cy - Math.cos(rad) * (R - 1.0), cx + Math.sin(rad) * (R + 1.0), cy - Math.cos(rad) * (R + 1.0));
        doc.text(lbl, tx, ty, { align: "center" });
    });
    doc.setFontSize(5.3);
    doc.text("Clock position", cx, box.y + box.h - 2, { align: "center" });
    doc.setTextColor(0, 0, 0);
    flags.forEach(f => {
        const rad = (f.clockDeg * Math.PI) / 180;
        drawFlagMarker(doc, cx + Math.sin(rad) * R, cy - Math.cos(rad) * R, f, 2.0);
    });
};

/** Legend explaining debris marker styles and/or 3D component symbols */
export const drawFlagLegend = (doc: jsPDF, x: number, y: number, showFlagMarkers = true) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.4);
    doc.setTextColor(60, 60, 60);

    let ySym = y;
    if (showFlagMarkers) {
        const sample = (isAnomaly: boolean, material: MaterialClass, touching: boolean, approx: boolean): DebrisFlag => ({
            n: 0, t: 0, clockDeg: 0, material, touching, hazardous: false, approx, isAnomaly
        });
        const drawMarkerSample = (cx: number, cy: number, flag: DebrisFlag, text: string): number => {
            drawFlagMarker(doc, cx + 1.4, cy - 0.8, { ...flag, n: 0 }, 1.35);
            // Remove the "0" glyph by overdrawing just the inner core
            const baseColor: RGB = flag.isAnomaly !== false ? ANOMALY_FLAG_COLOR : NON_ANOMALY_FLAG_COLOR;
            doc.setFillColor(...(flag.touching ? baseColor : ([255, 255, 255] as RGB)));
            doc.circle(cx + 1.4, cy - 0.8, 0.82, "F");
            doc.setFont("helvetica", "normal");
            doc.setFontSize(5.4);
            doc.setTextColor(60, 60, 60);
            doc.text(text, cx + 3.4, cy);
            return cx + 3.4 + doc.getTextWidth(text) + 2.4;
        };

        // Row 1: Debris flag markers (Metallic vs Non-Metallic + contact/position styles)
        let cx = x;
        cx = drawMarkerSample(cx, y, sample(true, "metallic", true, false), "Metallic");
        cx = drawMarkerSample(cx, y, sample(true, "non-metallic", true, false), "Non-Metallic (contrast border)");
        cx = drawMarkerSample(cx, y, sample(true, "metallic", true, false), "Filled = touching");
        cx = drawMarkerSample(cx, y, sample(true, "metallic", false, false), "Hollow = not touching");
        drawMarkerSample(cx, y, sample(true, "metallic", false, true), "Dashed = assumed");
        ySym = y + 3.8;
    }

    // 3D Sketch component symbols & target highlight color
    let cx = x;
    // HOM Member sample
    drawShadedTube(doc, cx, ySym - 0.8, cx + 3.6, ySym - 0.8, 0.42, "silver");
    doc.text("HOM / Brace", cx + 4.4, ySym);
    cx += 4.4 + doc.getTextWidth("HOM / Brace") + 3.2;

    // Node Weld (WN) sample
    drawShadedTube(doc, cx, ySym - 0.8, cx + 3.4, ySym - 0.8, 0.30, "silver");
    drawJointCollar(doc, cx + 1.7, ySym - 0.8, 1, 0, 0.30, 0.22, "silver");
    doc.text("Node Weld (WN)", cx + 4.2, ySym);
    cx += 4.2 + doc.getTextWidth("Node Weld (WN)") + 3.2;

    // Anode (AN) sample
    drawShadedTube(doc, cx, ySym - 0.4, cx + 3.4, ySym - 0.4, 0.32, "silver");
    drawAnodeSymbol(doc, cx + 1.7, ySym - 0.4, 1, 0, 0.32, "cyan");
    doc.text("Anode (AN)", cx + 4.2, ySym);
    cx += 4.2 + doc.getTextWidth("Anode (AN)") + 3.2;

    // Target highlight (Red)
    drawShadedTube(doc, cx, ySym - 0.8, cx + 3.6, ySym - 0.8, 0.48, "red");
    doc.text("Target Component", cx + 4.4, ySym);

    doc.setTextColor(0, 0, 0);
};
