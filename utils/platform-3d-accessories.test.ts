import { describe, it, expect } from "vitest";
import {
    getAccessoryKind,
    isGuardFrameCode,
    isStandaloneAccessoryCode,
    parseClockPosition,
    parseSupportBeamQId,
    resolveNamedElevation,
    resolveSpanLegs,
    resolveSingleLeg,
    resolveHoseLength,
    isAccessoryApproximate,
} from "./platform-3d-accessories";
import { generatePlatform3DCoordinates } from "./platform-3d-math";

describe("accessory kinds", () => {
    it("maps codes to kinds", () => {
        expect(getAccessoryKind("FV")).toBe("FLOOD_VALVE");
        expect(getAccessoryKind("sg")).toBe("GUARD_FRAME");
        expect(getAccessoryKind("CU")).toBe("GUARD_FRAME");
        expect(getAccessoryKind("HS")).toBe("FLEX_HOSE");
        expect(getAccessoryKind("RB")).toBe("SUPPORT_BEAM");
        expect(getAccessoryKind("RG")).toBeNull(); // legacy riser-guard path
        expect(getAccessoryKind("GP")).toBeNull(); // deferred
        expect(getAccessoryKind(undefined)).toBeNull();
    });

    it("splits standalone accessories from guard frames", () => {
        expect(isStandaloneAccessoryCode("FV")).toBe(true);
        expect(isStandaloneAccessoryCode("SG")).toBe(false);
        expect(isGuardFrameCode("RG")).toBe(true);
        expect(isGuardFrameCode("SG")).toBe(true);
        expect(isGuardFrameCode("CU")).toBe(true);
        expect(isGuardFrameCode("FV")).toBe(false);
    });
});

describe("parseClockPosition", () => {
    it("parses legacy strings", () => {
        expect(parseClockPosition("7 O'CLOCK")).toBe(7);
        expect(parseClockPosition("9 O' CLOCK")).toBe(9);
        expect(parseClockPosition("12")).toBe(12);
        expect(parseClockPosition(3)).toBe(3);
    });
    it("returns null for unknown values", () => {
        expect(parseClockPosition("")).toBeNull();
        expect(parseClockPosition("N/A")).toBeNull();
        expect(parseClockPosition(0)).toBeNull();
        expect(parseClockPosition(null)).toBeNull();
        expect(parseClockPosition("25")).toBeNull();
    });
});

describe("parseSupportBeamQId", () => {
    it("parses the migrated naming patterns", () => {
        expect(parseSupportBeamQId("RB-B-A1-A2-23M")).toEqual({ legA: "A1", legB: "A2", elevation: 23, sign: null });
        expect(parseSupportBeamQId("RIS-B-A1-B1-23M")).toMatchObject({ legA: "A1", legB: "B1", elevation: 23 });
        expect(parseSupportBeamQId("RS-B-A1-A2-23M")).toMatchObject({ legA: "A1", legB: "A2" });
        expect(parseSupportBeamQId("RB-B-B1-B2-11M")).toMatchObject({ legA: "B1", legB: "B2", elevation: 11 });
    });
    it("rejects names without location", () => {
        expect(parseSupportBeamQId("RS SUPP. BEAM")).toBeNull();
        expect(parseSupportBeamQId("RSB")).toBeNull();
        expect(parseSupportBeamQId("")).toBeNull();
    });
});

describe("resolveNamedElevation", () => {
    it("defaults to negative and snaps to the nearest platform elevation", () => {
        expect(resolveNamedElevation(23, null, [5, 0, -22.5, -40])).toBe(-22.5);
        expect(resolveNamedElevation(23, null, [])).toBe(-23);
    });
    it("honours an explicit plus sign", () => {
        expect(resolveNamedElevation(3, "+", [])).toBe(3);
    });
    it("keeps the written value when nothing is close", () => {
        expect(resolveNamedElevation(23, null, [5, -40])).toBe(-23);
    });
});

describe("resolveSpanLegs / resolveSingleLeg / resolveHoseLength", () => {
    const legs = new Set(["A1", "A2", "B1", "B2"]);
    const legExists = (n: string) => legs.has(n);
    const faces = [
        { face: "ROW A", face_from: "A1", face_to: "A2" },
        { face: "ROW B", face_from: "B1", face_to: "B2" },
    ];

    it("uses component legs first", () => {
        expect(resolveSpanLegs({ s_leg: "b1", f_leg: "a1" }, { legExists, faces })).toEqual({ s: "B1", f: "A1", approximate: false });
    });
    it("falls back to legs in the name, then the named face", () => {
        expect(resolveSpanLegs({}, { legExists, faces, nameLegs: { legA: "A1", legB: "A2" } })).toMatchObject({ s: "A1", f: "A2", approximate: false });
        expect(resolveSpanLegs({ face: "ROW B" }, { legExists, faces })).toEqual({ s: "B1", f: "B2", approximate: true });
    });
    it("only falls back to the first face when allowed", () => {
        expect(resolveSpanLegs({}, { legExists, faces })).toBeNull();
        expect(resolveSpanLegs({ s_leg: "0", f_leg: "0" }, { legExists, faces })).toBeNull();
        expect(resolveSpanLegs({}, { legExists, faces, allowFirstFaceFallback: true })).toEqual({ s: "A1", f: "A2", approximate: true });
    });
    it("rejects identical or unknown legs", () => {
        expect(resolveSpanLegs({ s_leg: "A1", f_leg: "A1" }, { legExists })).toBeNull();
        expect(resolveSpanLegs({ s_leg: "Z9", f_leg: "A1" }, { legExists })).toBeNull();
    });
    it("resolves a single leg", () => {
        expect(resolveSingleLeg({ s_leg: "A2", f_leg: "B2" }, legExists)).toBe("A2");
        expect(resolveSingleLeg({ s_leg: "0", f_leg: "B2" }, legExists)).toBe("B2");
        expect(resolveSingleLeg({ s_leg: "0", f_leg: "0" }, legExists)).toBeNull();
    });
    it("defaults and clamps hose length", () => {
        expect(resolveHoseLength({})).toBe(15);
        expect(resolveHoseLength({ length: "12" })).toBe(12);
        expect(resolveHoseLength({ additionalInfo: { length: "40" } })).toBe(40);
        expect(resolveHoseLength({ length: "1" })).toBe(3);
        expect(resolveHoseLength({ length: "500" })).toBe(60);
        expect(resolveHoseLength({ length: "abc" })).toBe(15);
    });
});

describe("isAccessoryApproximate", () => {
    it("flags missing clock position / elevation", () => {
        expect(isAccessoryApproximate("FLOOD_VALVE", { s_leg: "A3", elv_1: "-70", clk_pos: "" })).toBe(true);
        expect(isAccessoryApproximate("FLOOD_VALVE", { s_leg: "A3", elv_1: "-70", clk_pos: "7 O'CLOCK" })).toBe(false);
        expect(isAccessoryApproximate("GUARD_FRAME", { s_leg: "A1", f_leg: "A2", elv_1: "2" })).toBe(false);
        expect(isAccessoryApproximate("GUARD_FRAME", { elv_1: "-1" })).toBe(true);
    });
});

// ---------------------------------------------------------------------------
// Integration: placement through generatePlatform3DCoordinates
// ---------------------------------------------------------------------------
describe("generatePlatform3DCoordinates accessory placement", () => {
    const platformDetails = { plat_id: 1, title: "TEST", plegs: 4, leg_t1: "A1", leg_t2: "A2", leg_t3: "B1", leg_t4: "B2" };
    const elevations = [{ elv: 5 }, { elv: 0 }, { elv: -23 }, { elv: -40 }];
    const faces = [
        { face: "ROW A", face_from: "A1", face_to: "A2" },
        { face: "ROW B", face_from: "B1", face_to: "B2" },
    ];
    const mk = (id: number, code: string, q_id: string, metadata: any) => ({ id, code, q_id, metadata, structure_id: 1 });

    const run = (components: any[]) => {
        const res = generatePlatform3DCoordinates(platformDetails, elevations, faces, components);
        const byId = new Map<number, any>();
        res.componentLayouts.forEach((l: any) => byId.set(l.component.id, l));
        return byId;
    };

    const comps = [
        mk(1, "FV", "FV A1-70M", { s_leg: "A1", f_leg: "A1", elv_1: "-23", clk_pos: "7 O'CLOCK" }),
        mk(2, "FV", "FV-NOLEG", {}),
        mk(3, "SG", "CS_GUARD01", { s_leg: "A1", f_leg: "A2", elv_1: "2" }),
        mk(4, "CU", "CONG 1", { elv_1: "-1" }),
        mk(5, "RB", "RB-B-A1-A2-23M", {}),
        mk(6, "RB", "RS SUPP. BEAM", {}),
        mk(7, "HS", "HSS", { s_leg: "A1", f_leg: "B1", elv_1: "3", length: "12", clk_pos: "8 O'CLOCK" }),
        mk(8, "HS", "SSH 106A-1", { s_leg: "0", f_leg: "0", elv_1: 0 }),
    ];

    it("places a flood valve at its leg and elevation", () => {
        const l = run(comps).get(1);
        expect(l).toBeDefined();
        expect(l.start[1]).toBeCloseTo(-23, 5);
        expect(l.start).toEqual(l.end);
        // leg A1 centre in this 2x2 footprint
        expect(Math.abs(l.start[0])).toBeGreaterThan(1);
    });

    it("does not draw a flood valve with no location data", () => {
        expect(run(comps).has(2)).toBe(false);
    });

    it("places SG on its leg pair at the elevation", () => {
        const l = run(comps).get(3);
        expect(l).toBeDefined();
        expect(l.start[1]).toBeCloseTo(2, 5);
        expect(l.end[1]).toBeCloseTo(2, 5);
        expect(l.start[0]).not.toBeCloseTo(l.end[0], 3);
    });

    it("places a leg-less CU on the first face at its elevation instead of as a conductor", () => {
        const l = run(comps).get(4);
        expect(l).toBeDefined();
        expect(l.start[1]).toBeCloseTo(-1, 5);
        expect(l.end[1]).toBeCloseTo(-1, 5);
        expect(l.start[2]).toBeCloseTo(l.end[2], 5);
    });

    it("places a riser support beam from its name and snaps to the platform elevation", () => {
        const l = run(comps).get(5);
        expect(l).toBeDefined();
        expect(l.start[1]).toBeCloseTo(-23, 5);
        expect(l.end[1]).toBeCloseTo(-23, 5);
    });

    it("does not draw a riser support beam with no location data", () => {
        expect(run(comps).has(6)).toBe(false);
    });

    it("hangs a hose below its hang-off elevation and does not draw all-zero hoses", () => {
        const map = run(comps);
        const l = map.get(7);
        expect(l).toBeDefined();
        expect(l.start[1]).toBeCloseTo(3, 5);
        expect(l.end[1]).toBeLessThan(l.start[1]);
        expect(map.has(8)).toBe(false);
    });
});
