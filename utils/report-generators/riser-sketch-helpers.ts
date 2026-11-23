/**
 * Shared elevation, seabed/mudline, and Riser Bend geometry resolver
 * for both ROV (`rov-rrisi-report.ts`) and Diving (`diving-rrisi-report.ts`)
 * Riser Sketch reports.
 */

const parseFiniteNum = (val: any): number | null => {
    if (val === null || val === undefined) return null;
    const s = String(val).trim();
    if (s === "" || s === "-" || s.toUpperCase() === "N/A") return null;
    const n = parseFloat(s.replace(/[^\d.\-+]/g, ""));
    return !isNaN(n) && isFinite(n) ? n : null;
};

export const isRiserClampRecord = (r: any): boolean => {
    const c = r?.structure_components || r?.component || {};
    const d = r?.inspection_data || {};
    const code = String(c.code || r?.component_code || "").toUpperCase();
    const qid = String(c.q_id || r?.q_id || r?.component_qid || "").toUpperCase();
    const name = String(c.name || "").toLowerCase();
    const desc = String(r?.description || "").toLowerCase();
    return (
        code === "CL" ||
        code === "CLP" ||
        code === "CLAMP" ||
        Boolean(d.clamp_type) ||
        qid.includes("SUPP") ||
        qid.includes("CLP") ||
        qid.includes("CLAMP") ||
        name.includes("clamp") ||
        desc.includes("clamp")
    );
};

export const isRiserBendRecord = (r: any): boolean => {
    const c = r?.structure_components || r?.component || {};
    const d = r?.inspection_data || {};
    const code = String(c.code || r?.component_code || "").toUpperCase();
    const qid = String(c.q_id || r?.q_id || r?.component_qid || "").toUpperCase();
    const item = String(d.riser_item || d.location || d.component_part || "").toLowerCase();
    const desc = String(r?.description || "").toLowerCase();
    return (
        code === "RB" ||
        code === "BEND" ||
        qid.includes("BEND") ||
        item.includes("bend") ||
        desc.includes("riser bend")
    );
};

export interface RiserSketchGeometry {
    designStart: number;
    seabedElev: number;
    mudlineElev: number;
    pipeElev: number;
    suspGap: number;
    mudTouchDist: number;
    sMax: number;
    sMin: number;
    eRange: number;
    hasRecordedBend: boolean;
    bendRecord: any | null;
    bendElev: number | null;
    bendTopElev: number;
}

export function resolveRiserSketchGeometry(
    riserComp: any,
    recordsInGroup: any[],
    platformDepth: number
): RiserSketchGeometry {
    // 1. Extract Riser component elevations (elv_1, elv_2, start_elevation, end_elevation)
    const candidateMetas: any[] = [];
    if (riserComp) {
        const m = typeof riserComp.metadata === "string"
            ? (() => { try { return JSON.parse(riserComp.metadata); } catch { return {}; } })()
            : (riserComp.metadata || {});
        candidateMetas.push(m, m?.additionalInfo, riserComp);
    }
    for (const r of recordsInGroup || []) {
        if (isRiserClampRecord(r)) continue;
        const sc = r?.structure_components || r?.component;
        if (sc) {
            const m = typeof sc.metadata === "string"
                ? (() => { try { return JSON.parse(sc.metadata); } catch { return {}; } })()
                : (sc.metadata || {});
            candidateMetas.push(m, m?.additionalInfo, sc);
        }
    }

    let elv1: number | null = null;
    let elv2: number | null = null;

    for (const src of candidateMetas) {
        if (!src || typeof src !== "object") continue;
        if (elv1 === null) {
            elv1 = parseFiniteNum(src.elv_1 ?? src.ELV_1 ?? src.start_elevation ?? src.start_elev ?? src.startElev ?? src.top_elevation);
        }
        if (elv2 === null) {
            elv2 = parseFiniteNum(src.elv_2 ?? src.ELV_2 ?? src.end_elevation ?? src.end_elev ?? src.endElev ?? src.lowestElev ?? src.bottom_elevation);
        }
        if (elv1 !== null && elv2 !== null) break;
    }

    // Collect numeric elevations from inspection records as fallback
    const recordElevs: number[] = [];
    const clampElevs: number[] = [];
    for (const r of recordsInGroup || []) {
        const d = r?.inspection_data || {};
        const el = parseFiniteNum(r?.elevation ?? r?.verification_depth ?? d.verification_depth ?? d.elevation ?? d.depth);
        if (el !== null) {
            recordElevs.push(el);
            if (isRiserClampRecord(r)) clampElevs.push(el);
        }
    }

    // Lowest elevation specified in the Riser component (elv_2 or min(elv_1, elv_2))
    let seabedElev: number;
    if (elv1 !== null && elv2 !== null) {
        seabedElev = Math.min(elv1, elv2);
    } else if (elv2 !== null) {
        seabedElev = elv2;
    } else if (elv1 !== null && elv1 < 0) {
        seabedElev = elv1;
    } else if (recordElevs.length > 0) {
        seabedElev = Math.min(...recordElevs, platformDepth);
    } else {
        seabedElev = platformDepth;
    }

    // Top elevation of the Riser
    let designStart: number;
    if (elv1 !== null && elv2 !== null) {
        designStart = Math.max(elv1, elv2);
    } else if (elv1 !== null) {
        designStart = elv1;
    } else if (recordElevs.length > 0) {
        designStart = Math.max(...recordElevs, 5);
    } else {
        designStart = 5;
    }

    // Suspension gap (if any)
    const suspRec = (recordsInGroup || []).find(
        (r) => r?.inspection_data?.suspension_gap || r?.description?.toLowerCase().includes("suspension")
    );
    const suspGap = suspRec ? (parseFiniteNum(suspRec.inspection_data?.suspension_gap) ?? 0) : 0;
    const mudTouchDist = suspRec ? (parseFiniteNum(suspRec.inspection_data?.mud_touch_distance) ?? 15) : 0;
    const mudlineElev = seabedElev - suspGap;

    // Scale bounds
    const maxRecElev = recordElevs.length > 0 ? Math.max(...recordElevs) : designStart;
    const minRecElev = recordElevs.length > 0 ? Math.min(...recordElevs) : mudlineElev;
    const sMax = Math.max(designStart + 2, maxRecElev + 2, 5);
    const sMin = Math.min(mudlineElev - 5, minRecElev - 3, -10);
    const eRange = Math.max(1, sMax - sMin);

    // 2. Detect Riser Bend inspection record (if specified)
    const bendRecord = (recordsInGroup || []).find((r) => isRiserBendRecord(r)) || null;
    const bendElev = bendRecord
        ? parseFiniteNum(
              bendRecord.elevation ??
                  bendRecord.verification_depth ??
                  bendRecord.inspection_data?.verification_depth ??
                  bendRecord.inspection_data?.elevation ??
                  bendRecord.inspection_data?.depth
          )
        : null;

    // Default bend radius/height in elevation meters (clean 2m–4.5m elbow)
    const defaultBendSpan = Math.min(4.5, Math.max(2.0, (sMax - seabedElev) * 0.1));

    // Seabed / mudline ALWAYS stays at the Riser component's elevation (seabedElev / mudlineElev).
    // If Riser Bend inspection specifies an elevation, plot the Riser Bend (and exiting horizontal leg)
    // at that inspected elevation (pipeElev = bendElev); otherwise default to seabedElev.
    const pipeElev = bendElev !== null ? bendElev : seabedElev;
    let bendTopElev = pipeElev + defaultBendSpan;

    // Keep the vertical riser straight through any clamps positioned above the bend
    const clampsAboveBend = clampElevs.filter((ce) => ce > pipeElev + 1.5);
    if (clampsAboveBend.length > 0) {
        const lowestClamp = Math.min(...clampsAboveBend);
        if (lowestClamp - 1.0 < bendTopElev) {
            bendTopElev = Math.max(pipeElev + 1.5, lowestClamp - 1.0);
        }
    }

    return {
        designStart,
        seabedElev,
        mudlineElev,
        pipeElev,
        suspGap,
        mudTouchDist,
        sMax,
        sMin,
        eRange,
        hasRecordedBend: bendRecord !== null,
        bendRecord,
        bendElev,
        bendTopElev,
    };
}
