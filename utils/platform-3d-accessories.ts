/**
 * Pure helpers for "accessory" components in the Platform 3D view:
 *   FV  Flood Valve            -> small valve marker on a leg
 *   SG  Caisson Guard          -> same frame model as the Riser Guard (RG)
 *   CU  Conductor Guard        -> same frame model as the Riser Guard (RG)
 *   HS  Hose / Flexible Riser  -> hanging S-curve hose
 *   RB  Riser Support Beam     -> I-beam spanning two legs
 *
 * Kept free of three.js / React so it can be unit-tested and shared by the
 * coordinate math (utils/platform-3d-math.ts) and the viewer.
 * To add another accessory (e.g. GP - Marine Growth Preventer) add a code to
 * ACCESSORY_CODE_KIND and handle the kind in the math + viewer.
 */

export type AccessoryKind = "FLOOD_VALVE" | "GUARD_FRAME" | "FLEX_HOSE" | "SUPPORT_BEAM";

/** Codes whose 3D model is the Riser-Guard style frame (RG is rendered by the legacy path). */
export const GUARD_FRAME_CODES = ["RG", "SG", "CU"];

/** Accessory codes resolved by the dedicated accessory placement pass. RG is intentionally absent. */
const ACCESSORY_CODE_KIND: Record<string, AccessoryKind> = {
    FV: "FLOOD_VALVE",
    SG: "GUARD_FRAME",
    CU: "GUARD_FRAME",
    HS: "FLEX_HOSE",
    RB: "SUPPORT_BEAM",
};

export function getAccessoryKind(code: string | null | undefined): AccessoryKind | null {
    const c = String(code || "").trim().toUpperCase();
    return ACCESSORY_CODE_KIND[c] ?? null;
}

/** Accessories drawn by the dedicated AccessoryMeshes (guard frames reuse ComponentMesh/RiserGuard). */
export function isStandaloneAccessoryCode(code: string | null | undefined): boolean {
    const kind = getAccessoryKind(code);
    return kind === "FLOOD_VALVE" || kind === "FLEX_HOSE" || kind === "SUPPORT_BEAM";
}

export function isGuardFrameCode(code: string | null | undefined): boolean {
    return GUARD_FRAME_CODES.includes(String(code || "").trim().toUpperCase());
}

function hasValue(v: any): boolean {
    return v !== undefined && v !== null && String(v).trim() !== "";
}

export { hasValue as hasMetadataValue };

/**
 * Parse clock position strings such as "7 O'CLOCK", "9 O' CLOCK", "12", 3.
 * Returns 1..12, or null when unknown ("", "N/A", 0, out of range).
 */
export function parseClockPosition(raw: any): number | null {
    if (!hasValue(raw)) return null;
    if (typeof raw === "number") {
        return Number.isFinite(raw) && raw >= 1 && raw <= 12 ? raw : null;
    }
    const m = String(raw).match(/(\d{1,2}(?:\.\d+)?)/);
    if (!m) return null;
    const n = parseFloat(m[1]);
    return Number.isFinite(n) && n >= 1 && n <= 12 ? n : null;
}

export interface SupportBeamNameInfo {
    legA: string;
    legB: string;
    /** Elevation magnitude in metres exactly as written in the name (e.g. 23 for "23M"). */
    elevation: number;
    /** "+" / "-" when explicitly written, otherwise null. */
    sign: "+" | "-" | null;
}

/**
 * Riser support beams migrated from legacy data encode their location in the Q ID:
 *   RB-B-A1-A2-23M, RIS-B-A1-B1-23M, RS-B-A1-A2-23M
 * i.e. <prefix>-B-<legA>-<legB>-<elevation>M ("B" = beam).
 */
export function parseSupportBeamQId(qId: string | null | undefined): SupportBeamNameInfo | null {
    const q = String(qId || "").trim().toUpperCase();
    const m = q.match(
        /^(?:RB|RIS|RS)[-_ ]*[A-Z0-9]+[-_ ]+([A-Z]{1,2}\d{1,2})[-_ ]+([A-Z]{1,2}\d{1,2})[-_ ]*(\+|-)?\s*(\d+(?:\.\d+)?)\s*M?$/
    );
    if (!m) return null;
    const elevation = parseFloat(m[4]);
    if (!Number.isFinite(elevation)) return null;
    return {
        legA: m[1],
        legB: m[2],
        elevation,
        sign: m[3] === "+" ? "+" : m[3] === "-" ? "-" : null,
    };
}

/**
 * Pick the platform elevation that best matches a magnitude written in a name.
 * Mirrors the riser-clamp logic: candidate is -|v| (or the explicit sign) and the
 * closest known platform elevation of either sign wins (ties favour negative).
 * Snaps only when within `tolerance` metres, otherwise keeps the written value.
 */
export function resolveNamedElevation(
    magnitude: number,
    sign: "+" | "-" | null,
    knownElevations: number[],
    tolerance = 2.0
): number {
    const preferred = sign === "+" ? magnitude : -Math.abs(magnitude);
    const candidates = sign ? [preferred] : [-Math.abs(magnitude), Math.abs(magnitude)];
    let best = preferred;
    let bestDist = Infinity;
    for (const elv of knownElevations) {
        if (!Number.isFinite(elv)) continue;
        for (const cand of candidates) {
            const d = Math.abs(elv - cand);
            // strict "<" keeps the first (negative) candidate on ties
            if (d < bestDist) {
                bestDist = d;
                best = elv;
            }
        }
    }
    return bestDist <= tolerance ? best : preferred;
}

export interface LegPair {
    s: string;
    f: string;
    /** true when the legs came from a face lookup / fallback instead of the component's own data */
    approximate: boolean;
}

const norm = (v: any) => String(v ?? "").trim().toUpperCase();

/**
 * Resolve the two legs an accessory spans.
 * Order: component s_leg/f_leg -> legs written in the Q ID (beams) -> platform face (by name)
 *        -> (guards only) first available face, flagged approximate.
 * Returns null when no valid, distinct pair can be found.
 */
export function resolveSpanLegs(
    md: any,
    opts: {
        legExists: (name: string) => boolean;
        faces?: Array<{ face?: string; face_from?: string; face_to?: string }>;
        nameLegs?: { legA: string; legB: string } | null;
        allowFirstFaceFallback?: boolean;
    }
): LegPair | null {
    const { legExists, faces = [], nameLegs, allowFirstFaceFallback } = opts;
    const valid = (a: string, b: string) => a && b && a !== b && legExists(a) && legExists(b);

    const s = norm(md?.s_leg);
    const f = norm(md?.f_leg);
    if (valid(s, f)) return { s, f, approximate: false };

    if (nameLegs && valid(norm(nameLegs.legA), norm(nameLegs.legB))) {
        return { s: norm(nameLegs.legA), f: norm(nameLegs.legB), approximate: false };
    }

    const faceName = norm(md?.face);
    if (faceName) {
        const hit = faces.find((fc) => norm(fc.face) === faceName);
        if (hit && valid(norm(hit.face_from), norm(hit.face_to))) {
            return { s: norm(hit.face_from), f: norm(hit.face_to), approximate: true };
        }
    }

    if (allowFirstFaceFallback) {
        for (const fc of faces) {
            if (valid(norm(fc.face_from), norm(fc.face_to))) {
                return { s: norm(fc.face_from), f: norm(fc.face_to), approximate: true };
            }
        }
    }
    return null;
}

/** First valid single leg for point accessories (flood valve / hose hang-off). */
export function resolveSingleLeg(md: any, legExists: (name: string) => boolean): string | null {
    const s = norm(md?.s_leg);
    const f = norm(md?.f_leg);
    if (s && legExists(s)) return s;
    if (f && legExists(f)) return f;
    return null;
}

/** Hose length in metres from metadata, defaulting to 15 m and clamped to a sensible range. */
export function resolveHoseLength(md: any): number {
    const raw = [md?.length, md?.additionalInfo?.length, md?.hose_length].find(hasValue);
    const n = raw !== undefined ? parseFloat(String(raw)) : NaN;
    if (!Number.isFinite(n) || n <= 0) return 15;
    return Math.min(Math.max(n, 3), 60);
}

/** Whether the shown position is a prediction rather than fully described by the component data. */
export function isAccessoryApproximate(kind: AccessoryKind, md: any): boolean {
    const m = md || {};
    switch (kind) {
        case "FLOOD_VALVE":
            return !hasValue(m.elv_1) || parseClockPosition(m.clk_pos) === null || (!hasValue(m.s_leg) && !hasValue(m.f_leg));
        case "FLEX_HOSE":
            return !hasValue(m.elv_1) || parseClockPosition(m.clk_pos) === null;
        case "GUARD_FRAME": {
            const s = norm(m.s_leg);
            const f = norm(m.f_leg);
            return !s || !f || s === f || !hasValue(m.elv_1);
        }
        case "SUPPORT_BEAM":
            return false;
    }
}
