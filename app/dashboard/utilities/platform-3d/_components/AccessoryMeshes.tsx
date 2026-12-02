"use client";
import * as THREE from "three";
import React, { useMemo, useState } from "react";
import { Html } from "@react-three/drei";
import { getEffectiveClockAngle } from "@/utils/platform-3d-math";
import {
    getAccessoryKind,
    isAccessoryApproximate,
    parseClockPosition,
    type AccessoryKind,
} from "@/utils/platform-3d-accessories";

/**
 * Simple stylised 3D markers for components that have no exact CAD model:
 *  - Flood Valve (FV): valve stub + handwheel on its leg, rotated by clock position
 *  - Hose / Flexible Riser (HS): S-curve hose hanging off the platform
 *  - Riser Support Beam (RB): I-beam standing off the face between two legs
 * Guards (SG / CU) are not here: they reuse the RiserGuard model through ComponentMesh.
 */

type Vec3 = [number, number, number];

export interface AccessoryMeshProps {
    component: any;
    isSelected: boolean;
    onClick: () => void;
    onDoubleClick?: () => void;
    start: Vec3;
    end: Vec3;
    thickness?: number;
    /** Optional colour override (inspection / anomaly colouring). */
    overrideColor?: string | null;
}

const DEFAULT_COLORS: Record<string, string> = {
    FLOOD_VALVE: "#2563eb",
    FLEX_HOSE: "#c2410c",
    SUPPORT_BEAM: "#64748b",
};

const Y_AXIS = new THREE.Vector3(0, 1, 0);

function useAccessoryMaterial(kind: string, isSelected: boolean, hovered: boolean, overrideColor?: string | null) {
    const base = overrideColor || DEFAULT_COLORS[kind] || "#94a3b8";
    const color = isSelected ? "#f97316" : hovered ? "#60a5fa" : base;
    return useMemo(
        () =>
            new THREE.MeshStandardMaterial({
                color: new THREE.Color(color),
                metalness: 0.5,
                roughness: 0.45,
                emissive: new THREE.Color(isSelected ? "#ea580c" : "#000000"),
                emissiveIntensity: isSelected ? 0.6 : hovered ? 0.1 : 0,
            }),
        [color, isSelected, hovered]
    );
}

function AccessoryLabel({
    text,
    position,
    isSelected,
}: {
    text: string;
    position: Vec3;
    isSelected: boolean;
}) {
    return (
        <Html distanceFactor={15} position={position} center zIndexRange={[10, 0]}>
            <div
                className={`px-2 py-1 rounded text-[10px] font-black uppercase tracking-widest whitespace-nowrap border pointer-events-none transition-all shadow-xl ${
                    isSelected
                        ? "bg-orange-500 text-white border-orange-400 scale-110 opacity-100 font-bold shadow-[0_0_10px_rgba(249,115,22,0.4)]"
                        : "bg-white/90 text-blue-900 border-blue-200"
                }`}
            >
                {text}
            </div>
        </Html>
    );
}

function labelFor(component: any, kind: AccessoryKind) {
    const base = component?.q_id || component?.code || "Item";
    const md = component?.metadata || component || {};
    return isAccessoryApproximate(kind, md) ? `${base} (approx.)` : String(base);
}

function useHandlers(onClick: () => void, onDoubleClick: (() => void) | undefined, setHovered: (v: boolean) => void) {
    return {
        onClick: (e: any) => {
            e.stopPropagation();
            onClick();
        },
        onDoubleClick: (e: any) => {
            e.stopPropagation();
            if (onDoubleClick) onDoubleClick();
        },
        onPointerOver: (e: any) => {
            e.stopPropagation();
            setHovered(true);
        },
        onPointerOut: (e: any) => {
            e.stopPropagation();
            setHovered(false);
        },
    };
}

/** Flood valve: a stub pipe leaving the leg at the clock position, ending in a valve body + handwheel. */
function FloodValveMesh({ component, isSelected, onClick, onDoubleClick, start, overrideColor }: AccessoryMeshProps) {
    const [hovered, setHovered] = useState(false);
    const material = useAccessoryMaterial("FLOOD_VALVE", isSelected, hovered, overrideColor);
    const handlers = useHandlers(onClick, onDoubleClick, setHovered);

    const md = component?.metadata || component || {};
    // Flood valves face the INTERNAL side of the structure (into the bay between rows, as on Row B).
    // Row B legs have z > 0 so inward is -Z (0, 0, -1); Row A legs (e.g. A1) have z < 0 so inward is +Z (0, 0, +1).
    let dir: THREE.Vector3;
    if (Math.abs(start[2]) > 0.5) {
        dir = new THREE.Vector3(0, 0, -Math.sign(start[2]));
    } else if (Math.abs(start[0]) > 0.5) {
        dir = new THREE.Vector3(-Math.sign(start[0]), 0, 0);
    } else {
        const clock = parseClockPosition(md.clk_pos ?? md.clockPosition) ?? 12;
        dir = new THREE.Vector3(0, 0, -1).applyAxisAngle(Y_AXIS, -getEffectiveClockAngle(clock));
    }
    // Group local +X must point along `dir`
    const yaw = Math.atan2(-dir.z, dir.x);

    const showLabel = hovered || isSelected;

    return (
        <group
            position={start}
            rotation={[0, yaw, 0]}
            scale={1.3}
            {...handlers}
        >
            {/* stub pipe from leg centre outward */}
            <mesh material={material} position={[0.5, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.08, 0.08, 1.0, 10]} />
            </mesh>
            {/* valve body */}
            <mesh material={material} position={[1.0, 0, 0]} castShadow>
                <sphereGeometry args={[0.2, 14, 12]} />
            </mesh>
            {/* stem */}
            <mesh material={material} position={[1.0, 0.3, 0]}>
                <cylinderGeometry args={[0.04, 0.04, 0.35, 8]} />
            </mesh>
            {/* handwheel */}
            <mesh material={material} position={[1.0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.18, 0.03, 8, 20]} />
            </mesh>
            {/* generous invisible click target */}
            <mesh>
                <sphereGeometry args={[0.8, 8, 8]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {showLabel && <AccessoryLabel text={labelFor(component, "FLOOD_VALVE")} position={[0.8, 1.1, 0]} isSelected={isSelected} />}
        </group>
    );
}

/** Hose / flexible riser: S-curve from the hang-off point (start) to the lower end (end). */
function FlexHoseMesh({ component, isSelected, onClick, onDoubleClick, start, end, thickness = 0.15, overrideColor }: AccessoryMeshProps) {
    const [hovered, setHovered] = useState(false);
    const material = useAccessoryMaterial("FLEX_HOSE", isSelected, hovered, overrideColor);
    const flangeMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#374151", metalness: 0.7, roughness: 0.4 }), []);
    const handlers = useHandlers(onClick, onDoubleClick, setHovered);

    const radius = Math.max(thickness, 0.12);
    const startKey = start.join(",");
    const endKey = end.join(",");

    const { curve, startTangent, endTangent } = useMemo(() => {
        const s = new THREE.Vector3(...start);
        const e = new THREE.Vector3(...end);
        const horiz = new THREE.Vector3(e.x - s.x, 0, e.z - s.z);
        const run = horiz.length();
        const out = run > 1e-6 ? horiz.clone().normalize() : new THREE.Vector3(0, 0, 1);
        const drop = Math.max(s.y - e.y, 0.1);
        const pts: THREE.Vector3[] = [];
        const steps = 10;
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const h = t * t * (3 - 2 * t); // smoothstep: S-shaped sag away from the structure
            pts.push(new THREE.Vector3(s.x + out.x * run * h, s.y - drop * t, s.z + out.z * run * h));
        }
        const c = new THREE.CatmullRomCurve3(pts);
        return { curve: c, startTangent: c.getTangent(0), endTangent: c.getTangent(1) };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [startKey, endKey]);

    const tubeGeometry = useMemo(() => new THREE.TubeGeometry(curve, 48, radius, 10, false), [curve, radius]);
    const startQuat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(Y_AXIS, startTangent.clone().normalize()), [startTangent]);
    const endQuat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(Y_AXIS, endTangent.clone().normalize()), [endTangent]);

    const labelPos = curve.getPoint(0.15);
    const showLabel = hovered || isSelected;

    return (
        <group {...handlers}>
            <mesh geometry={tubeGeometry} material={material} castShadow />
            {/* end flanges */}
            <mesh material={flangeMaterial} position={start} quaternion={startQuat}>
                <cylinderGeometry args={[radius * 1.6, radius * 1.6, 0.12, 12]} />
            </mesh>
            <mesh material={flangeMaterial} position={end} quaternion={endQuat}>
                <cylinderGeometry args={[radius * 1.6, radius * 1.6, 0.12, 12]} />
            </mesh>
            {showLabel && (
                <AccessoryLabel
                    text={labelFor(component, "FLEX_HOSE")}
                    position={[labelPos.x, labelPos.y + 0.8, labelPos.z]}
                    isSelected={isSelected}
                />
            )}
        </group>
    );
}

/** Riser support beam: I-beam standing off the face between two legs, with short brackets back to the legs. */
function SupportBeamMesh({ component, isSelected, onClick, onDoubleClick, start, end, overrideColor }: AccessoryMeshProps) {
    const [hovered, setHovered] = useState(false);
    const material = useAccessoryMaterial("SUPPORT_BEAM", isSelected, hovered, overrideColor);
    const handlers = useHandlers(onClick, onDoubleClick, setHovered);

    const geo = useMemo(() => {
        const s = new THREE.Vector3(...start);
        const e = new THREE.Vector3(...end);
        const mid = s.clone().add(e).multiplyScalar(0.5);
        const span = new THREE.Vector3(e.x - s.x, 0, e.z - s.z);
        const length = span.length();
        const spanDir = length > 1e-6 ? span.clone().normalize() : new THREE.Vector3(1, 0, 0);
        const normal1 = new THREE.Vector3(-spanDir.z, 0, spanDir.x);
        const radial = new THREE.Vector3(mid.x, 0, mid.z);
        // Local +Z of the group is normal1; stand off on the side that points away from the platform centre
        const sign = normal1.dot(radial) >= 0 ? 1 : -1;
        const yaw = Math.atan2(-spanDir.z, spanDir.x);
        return { mid, length, yaw, sign };
    }, [start, end]);

    const standoff = 1.1;
    const beamLength = Math.max(geo.length - 0.9, 0.5);
    const z = geo.sign * standoff;
    const showLabel = hovered || isSelected;

    if (geo.length < 0.1) return null;

    return (
        <group position={[geo.mid.x, geo.mid.y, geo.mid.z]} rotation={[0, geo.yaw, 0]} {...handlers}>
            {/* web */}
            <mesh material={material} position={[0, 0, z]} castShadow>
                <boxGeometry args={[beamLength, 0.5, 0.06]} />
            </mesh>
            {/* flanges */}
            <mesh material={material} position={[0, 0.25, z]} castShadow>
                <boxGeometry args={[beamLength, 0.06, 0.28]} />
            </mesh>
            <mesh material={material} position={[0, -0.25, z]} castShadow>
                <boxGeometry args={[beamLength, 0.06, 0.28]} />
            </mesh>
            {/* brackets back to the legs */}
            {[-1, 1].map((side) => (
                <mesh
                    key={side}
                    material={material}
                    position={[side * (beamLength / 2), 0, z / 2]}
                    rotation={[Math.PI / 2, 0, 0]}
                >
                    <cylinderGeometry args={[0.07, 0.07, Math.abs(z), 8]} />
                </mesh>
            ))}
            {/* generous invisible click target */}
            <mesh position={[0, 0, z]}>
                <boxGeometry args={[beamLength, 0.8, 0.6]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {showLabel && <AccessoryLabel text={labelFor(component, "SUPPORT_BEAM")} position={[0, 1.0, z]} isSelected={isSelected} />}
        </group>
    );
}

export function AccessoryMesh(props: AccessoryMeshProps) {
    const kind = getAccessoryKind(props.component?.code);
    switch (kind) {
        case "FLOOD_VALVE":
            return <FloodValveMesh {...props} />;
        case "FLEX_HOSE":
            return <FlexHoseMesh {...props} />;
        case "SUPPORT_BEAM":
            return <SupportBeamMesh {...props} />;
        default:
            return null;
    }
}
