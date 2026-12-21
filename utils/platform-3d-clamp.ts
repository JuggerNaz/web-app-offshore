import * as THREE from 'three';

/** Member codes a riser clamp's back clamp can wrap (HM/HD/VM/VD plus legacy aliases). */
export const CLAMPABLE_MEMBER_CODES = ['HM', 'HOM', 'HD', 'HDM', 'VM', 'VD', 'VDM'];

export interface ClampMemberCandidate {
    code?: string | null;
    start: [number, number, number] | number[];
    end: [number, number, number] | number[];
    /** Member diameter (same convention the viewer uses for `thickness`). */
    thickness?: number;
}

export interface ClampBackMember {
    /** Point on the member axis the back clamp is centred on (world space). */
    point: THREE.Vector3;
    /** Unit direction of the member axis (world space). */
    direction: THREE.Vector3;
    /** Member radius (half of thickness). */
    radius: number;
    /** Index into the candidate array. */
    index: number;
    /** Distance from the point to the horizontal line straight behind the clamp. */
    lateralCost: number;
}

/** Members further than this from the "straight behind" line are ignored (fallback geometry is used). */
export const MAX_LATERAL_COST = 1.5;
/** Members further behind the riser than this are ignored. */
export const MAX_BEHIND_DISTANCE = 3.0;
const MIN_BEHIND_DISTANCE = 0.05;

/**
 * Pick the member directly behind a riser clamp.
 *
 * @param clampPoint  Clamp centre on the riser axis (world space).
 * @param outward     Horizontal unit vector pointing away from the structure.
 * @param members     Candidate members (any code; non-clampable codes are skipped).
 *
 * For every candidate the nearest point to the clamp is found:
 *  - inclined members (VM / VD): the point at the clamp elevation, snapped (clamped) to the member ends;
 *  - near-horizontal members (HM / HD): the point nearest the clamp in plan, snapped to the member ends.
 * The winner is the one closest to the horizontal line leaving the clamp towards the structure.
 */
export function findClampBackMember(
    clampPoint: THREE.Vector3,
    outward: THREE.Vector3,
    members: ClampMemberCandidate[]
): ClampBackMember | null {
    const n = outward.clone().setY(0);
    if (n.lengthSq() < 1e-9) return null;
    n.normalize();

    let best: ClampBackMember | null = null;
    let bestBehind = Infinity;

    members.forEach((m, index) => {
        const code = String(m.code || '').toUpperCase();
        if (!CLAMPABLE_MEMBER_CODES.includes(code)) return;
        if (!m.start || !m.end) return;

        const a = new THREE.Vector3(m.start[0], m.start[1], m.start[2]);
        const b = new THREE.Vector3(m.end[0], m.end[1], m.end[2]);
        if (![a.x, a.y, a.z, b.x, b.y, b.z].every(Number.isFinite)) return;

        const ab = b.clone().sub(a);
        const len = ab.length();
        if (len < 1e-3) return;
        const dir = ab.clone().divideScalar(len);

        // A member running along the rod direction cannot be wrapped by the back clamp.
        if (Math.abs(dir.dot(n)) > 0.8) return;

        let t: number;
        const nearlyHorizontal = Math.abs(ab.y) / len < 0.05;
        if (!nearlyHorizontal) {
            t = (clampPoint.y - a.y) / ab.y;
        } else {
            const abXZ = new THREE.Vector2(ab.x, ab.z);
            const l2 = abXZ.lengthSq();
            t = l2 > 1e-9 ? new THREE.Vector2(clampPoint.x - a.x, clampPoint.z - a.z).dot(abXZ) / l2 : 0;
        }
        t = Math.max(0, Math.min(1, t));
        const p = a.clone().addScaledVector(ab, t);

        const rel = p.clone().sub(clampPoint);
        const behind = -rel.dot(n);
        if (behind < MIN_BEHIND_DISTANCE || behind > MAX_BEHIND_DISTANCE) return;

        // Distance from p to the line {clampPoint + s * n}
        const lateral = rel.clone().addScaledVector(n, behind).length();
        if (lateral > MAX_LATERAL_COST) return;

        const better =
            !best ||
            lateral < best.lateralCost - 0.05 ||
            (Math.abs(lateral - best.lateralCost) <= 0.05 && behind < bestBehind);
        if (better) {
            best = {
                point: p,
                direction: dir,
                radius: Math.max((m.thickness ?? 0.2) / 2, 0.03),
                index,
                lateralCost: lateral,
            };
            bestBehind = behind;
        }
    });

    return best;
}
