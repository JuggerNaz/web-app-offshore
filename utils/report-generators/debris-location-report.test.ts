import { describe, it, expect } from "vitest";
import { jsPDF } from "jspdf";
import {
    SketchMember,
    chooseDebrisSketchView,
    chooseElevationAxis,
    drawElevationView,
    drawFlagLegend,
    drawMemberDetail,
    drawPanelTitle,
    drawPlanView,
    filterElevationContextForElevations,
    filterPlanContextForElevations,
    findWeldNodeNearPoint,
    isAnodeMember,
    isLegMember,
    isMemberOnFace,
    isWeldMember,
    resolveFaceSubtitle,
    resolvePlatformNorthAngleRad,
    resolveTargetVariant,
    synthesizeFallbackMember
} from "./member-sketch";
import { buildDebrisItems, resolveRelevantElevations } from "./debris-location-report";

describe("Debris Location Report 3D Face View & 3D Framing Plan", () => {
    const contextMembers: SketchMember[] = [
        // 4 corner legs
        { qid: "A1", code: "LG", start: [15, 3, -10], end: [15, -35, -10], sLeg: "A1", fLeg: "A1", isFoundation: true },
        { qid: "B1", code: "LG", start: [15, 3, 10], end: [15, -35, 10], sLeg: "B1", fLeg: "B1", isFoundation: true },
        { qid: "A2", code: "LG", start: [-15, 3, -10], end: [-15, -35, -10], sLeg: "A2", fLeg: "A2", isFoundation: true },
        { qid: "B2", code: "LG", start: [-15, 3, 10], end: [-15, -35, 10], sLeg: "B2", fLeg: "B2", isFoundation: true },
        // Horizontal levels on Face A1-B1 (x = 15)
        { qid: "HM-A1-B1-3", code: "HM", start: [15, 3, -10], end: [15, 3, 10], sLeg: "A1", fLeg: "B1", sNode: "N1", fNode: "N2" },
        { qid: "HM-A1-B1-5", code: "HM", start: [15, -5, -10], end: [15, -5, 10], sLeg: "A1", fLeg: "B1", sNode: "N3", fNode: "N4" },
        { qid: "HM-A1-B1-15", code: "HM", start: [15, -15, -10], end: [15, -15, 10], sLeg: "A1", fLeg: "B1", sNode: "N5", fNode: "N6", hasAnomaly: true, anomalyLabel: "A-015" },
        { qid: "HM-A1-B1-25", code: "HM", start: [15, -25, -10], end: [15, -25, 10], sLeg: "A1", fLeg: "B1", sNode: "N7", fNode: "N8", compId: 1001 },
        { qid: "HM-A1-B1-35", code: "HM", start: [15, -35, -10], end: [15, -35, 10], sLeg: "A1", fLeg: "B1", sNode: "N9", fNode: "N10", compId: 1002 },
        // Diagonal braces on Face A1-B1
        { qid: "VDM-1", code: "VDM", start: [15, -5, -10], end: [15, 3, 10], sLeg: "A1", fLeg: "B1" },
        { qid: "VDM-2", code: "VDM", start: [15, -5, -10], end: [15, -15, 10], sLeg: "A1", fLeg: "B1" },
        { qid: "VDM-3", code: "VDM", start: [15, -25, -10], end: [15, -15, 10], sLeg: "A1", fLeg: "B1" },
        { qid: "A-002", code: "VDM", start: [15, -35, -10], end: [15, -25, 10], sLeg: "A1", fLeg: "B1" },
        // Anodes (AN) and Node Welds (WN) on Face A1-B1 and EL -35m
        { qid: "BAN102", code: "AN", start: [15, -25, 0], end: [15, -25, 0.8], sNode: "N7", fNode: "N8", associatedCompId: 1001 },
        { qid: "BAN169", code: "AN", start: [15, -35, -2], end: [15, -35, -1.2], sNode: "N9", fNode: "N10", associatedCompId: 1002, hasAnomaly: true, anomalyLabel: "A-006" },
        { qid: "WN N7", code: "WN", start: [15, -25, -9.9], end: [15, -25, -9.8], sNode: "N7", fNode: "N7", associatedCompId: 1001 },
        // Plan framing at EL -35m
        { qid: "HM-A2-A1-35", code: "HM", start: [-15, -35, -10], end: [15, -35, -10], sLeg: "A2", fLeg: "A1", sNode: "N2", fNode: "N1" },
        { qid: "A-027", code: "HM", start: [-15, -35, 10], end: [15, -35, 10], sLeg: "B2", fLeg: "B1", sNode: "N4", fNode: "N3", hasAnomaly: true },
        { qid: "HM-A2-B2-35", code: "HM", start: [-15, -35, -10], end: [-15, -35, 10], sLeg: "A2", fLeg: "B2", sNode: "N2", fNode: "N4" },
        { qid: "A-018", code: "HDM", start: [-15, -35, -10], end: [15, -35, 10], sLeg: "A2", fLeg: "B1", sNode: "N2", fNode: "N3" },
        { qid: "A-033", code: "HDM", start: [-15, -35, 10], end: [15, -35, -10], sLeg: "B2", fLeg: "A1", sNode: "N4", fNode: "N1" }
    ];

    it("includes horizontal levels, diagonal braces, anodes (AN), node welds (WN), and anomaly highlights in 3D Face View using 3D component face filter (ROW 1, ROW A, etc.)", () => {
        const target = contextMembers.find(m => m.qid === "HM-A1-B1-25")!;
        const axis = chooseElevationAxis(target, contextMembers);
        expect(axis).toBe("z");
        expect(resolveFaceSubtitle(target, contextMembers, axis)).toBe("ROW 1");

        const rowAMember = contextMembers.find(m => m.qid === "HM-A2-A1-35")!;
        expect(resolveFaceSubtitle(rowAMember, contextMembers, chooseElevationAxis(rowAMember, contextMembers))).toBe("ROW A");
        expect(isMemberOnFace(rowAMember, "ROW A")).toBe(true);
        expect(isMemberOnFace(rowAMember, "ROW 1")).toBe(false);
        expect(isMemberOnFace(target, "ROW 1")).toBe(true);
        expect(isMemberOnFace(target, "ROW A")).toBe(false);

        const { members, activeElevs } = filterElevationContextForElevations(contextMembers, target, [-25], axis);
        expect(activeElevs).toEqual([3, -5, -15, -25, -35]);
        // Should include diagonal braces as well as horizontals and legs on ROW 1
        expect(members.some(m => m.qid === "A-002")).toBe(true);
        expect(members.some(m => m.qid === "VDM-3")).toBe(true);
        // Should exclude members from ROW A / ROW B / ROW 2
        expect(members.some(m => m.qid === "HM-A2-A1-35")).toBe(false);
        expect(members.some(m => m.qid === "HM-A2-B2-35")).toBe(false);
        // Should include anodes (AN) and node welds (WN) on this face
        expect(members.some(m => isAnodeMember(m) && m.qid === "BAN102")).toBe(true);
        expect(members.some(m => isAnodeMember(m) && m.qid === "BAN169")).toBe(true);
        expect(members.some(m => isWeldMember(m) && m.qid === "WN N7")).toBe(true);
        // Host member HM-A1-B1-35 should inherit hasAnomaly from its anomalous anode BAN169
        const host35 = members.find(m => m.qid === "HM-A1-B1-35");
        expect(host35?.hasAnomaly).toBe(true);
    });

    it("includes anodes (AN), node welds (WN), and anomaly highlights in 3D Framing Plan", () => {
        const planFiltered = filterPlanContextForElevations(contextMembers, [-35]);
        expect(planFiltered.length).toBeGreaterThanOrEqual(8);
        expect(planFiltered.some(m => isAnodeMember(m) && m.qid === "BAN169")).toBe(true);
        const host35 = planFiltered.find(m => m.qid === "HM-A1-B1-35");
        expect(host35?.hasAnomaly).toBe(true);
    });

    it("renders 3D Face View, 3D Framing Plan, Member Detail, and Legend with anodes, node welds, and anomaly highlights", () => {
        const doc = new jsPDF();
        const target = contextMembers.find(m => m.qid === "A-018")!;
        const items = buildDebrisItems(
            [{ insp_id: 1, debris_type: "Scaffold Pipe", debris_material: "Metallic", debris_desc: "Resting on member", elevation: -35, clock_raw: "12" }],
            target
        );
        const flags = items.map(i => i.flag);
        const relevantElevs = resolveRelevantElevations(items.map(i => i.record), target, flags);
        const axis = chooseElevationAxis(target);

        const elevBox = { x: 10, y: 80, w: 93.5, h: 74 };
        const planBox = { x: 106.5, y: 80, w: 93.5, h: 74 };
        const detailBox = { x: 10, y: 157, w: 190, h: 38 };

        drawPanelTitle(doc, elevBox, "DEBRIS LOCATION - 3D FACE VIEW", false, {
            region: "SKA",
            field: "Betty",
            structure: "BEP-A",
            subtitle: resolveFaceSubtitle(target, contextMembers, axis)
        });
        drawElevationView(doc, elevBox, contextMembers, target, flags, axis, relevantElevs, contextMembers);

        drawPanelTitle(doc, planBox, "DEBRIS LOCATION - 3D FRAMING PLAN", false, {
            region: "SKA",
            field: "Betty",
            structure: "BEP-A",
            subtitle: "ELEVATION (-)35.000 m"
        });
        drawPlanView(doc, planBox, contextMembers, target, flags, relevantElevs, contextMembers);

        drawPanelTitle(doc, detailBox, "MEMBER DETAIL - FLAG LOCATIONS ALONG MEMBER AND AROUND ITS CIRCUMFERENCE", false);
        drawMemberDetail(doc, detailBox, target, flags);
        drawFlagLegend(doc, 10, 199.5);

        expect(doc.getNumberOfPages()).toBe(1);
    });

    it("plots at most one leg can per jacket leg at deep elevations (-70m) even when foundation leg stubs stop at -30m", () => {
        const octapodMembers: SketchMember[] = [
            // 8 foundation legs with default -30m bottom
            { qid: "B1", code: "LG", start: [-21.55, 8, -7.07], end: [-24.75, -30, -10.07], sLeg: "B1", fLeg: "B1", isFoundation: true },
            { qid: "B2", code: "LG", start: [-7.18, 8, -7.07], end: [-8.25, -30, -10.07], sLeg: "B2", fLeg: "B2", isFoundation: true },
            { qid: "B3", code: "LG", start: [7.18, 8, -7.07], end: [8.25, -30, -10.07], sLeg: "B3", fLeg: "B3", isFoundation: true },
            { qid: "B4", code: "LG", start: [21.55, 8, -7.07], end: [24.75, -30, -10.07], sLeg: "B4", fLeg: "B4", isFoundation: true },
            { qid: "A1", code: "LG", start: [-21.55, 8, 7.07], end: [-24.75, -30, 10.07], sLeg: "A1", fLeg: "A1", isFoundation: true },
            { qid: "A2", code: "LG", start: [-7.18, 8, 7.07], end: [-8.25, -30, 10.07], sLeg: "A2", fLeg: "A2", isFoundation: true },
            { qid: "A3", code: "LG", start: [7.18, 8, 7.07], end: [8.25, -30, 10.07], sLeg: "A3", fLeg: "A3", isFoundation: true },
            { qid: "A4", code: "LG", start: [21.55, 8, 7.07], end: [24.75, -30, 10.07], sLeg: "A4", fLeg: "A4", isFoundation: true },
            // Deep framing at -70m with internal sub-framing carrying sLeg/fLeg metadata
            { qid: "HOM N451-N452", code: "HM", start: [28.86, -70, -14.39], end: [9.62, -70, -14.39], sLeg: "B4", fLeg: "B3", sNode: "452", fNode: "451" },
            { qid: "HOM N466-N467", code: "HM", start: [-16.43, -70, -10.89], end: [-9.62, -70, -10.89], sLeg: "B1", fLeg: "B2", sNode: "466", fNode: "467" },
            { qid: "HOM N488-N491", code: "HM", start: [-22.0, -70, -5.56], end: [-9.62, -70, -5.59], sLeg: "B1", fLeg: "B2", sNode: "488", fNode: "491" },
            { qid: "VDM N355-N452", code: "VD", start: [8.91, -49, -12.25], end: [28.86, -70, -14.39], sLeg: "B3", fLeg: "B4", sNode: "355", fNode: "452" }
        ];

        const planAt70 = filterPlanContextForElevations(octapodMembers, [-70, -49]);
        const legsInPlan = planAt70.filter(m => isLegMember(m));
        expect(legsInPlan.length).toBe(8);
    });

    it("orients the Plan View compass rose according to Platform North Side from Platform Specs", () => {
        const cans = [
            { label: "B4", px: 20, py: 20 },
            { label: "B1", px: 80, py: 20 },
            { label: "A4", px: 20, py: 60 },
            { label: "A1", px: 80, py: 60 }
        ];
        // North side on left edge (A4 - B4) -> -pi/2
        expect(resolvePlatformNorthAngleRad({ nleg_t1: "A4", nleg_t2: "B4" }, cans)).toBeCloseTo(-Math.PI / 2);
        // North side on right edge (B1 - A1) -> +pi/2
        expect(resolvePlatformNorthAngleRad({ nleg_t1: "B1", nleg_t2: "A1" }, cans)).toBeCloseTo(Math.PI / 2);
        // North side on top edge (B4 - B1) -> 0
        expect(resolvePlatformNorthAngleRad({ nleg_t1: "B4", nleg_t2: "B1" }, cans)).toBeCloseTo(0);
        // North side on bottom edge (A4 - A1) -> pi
        expect(resolvePlatformNorthAngleRad({ nleg_t1: "A4", nleg_t2: "A1" }, cans)).toBeCloseTo(Math.PI);
    });

    it("synthesizes fallback 3D members for unindexed components (legs, span welds, CGF frames) so no component is left unplotted", () => {
        const legSynth = synthesizeFallbackMember("LEG A1", "LG", -25, contextMembers);
        expect(legSynth).not.toBeNull();
        expect(isLegMember(legSynth!)).toBe(true);

        const spanWeldSynth = synthesizeFallbackMember("WN N7-N8", "WN", -25, contextMembers);
        expect(spanWeldSynth).not.toBeNull();
        expect(spanWeldSynth!.start[1]).toBe(-25);

        const cgfSynth = synthesizeFallbackMember("CGF022-35M", "CF", -35, contextMembers);
        expect(cgfSynth).not.toBeNull();
        expect(cgfSynth!.start[1]).toBe(-35);
    });

    it("preserves all 4 ROW B jacket legs, VEM leg segments, Pile Legs (PL), Risers (RS), and Clamps (CL) without dropping legs via seenElevLegs", () => {
        const bodpaRowB: SketchMember[] = [
            // Foundation legs B1..B4
            { qid: "B1", code: "LG", start: [-21.55, 8, -7.07], end: [-28.86, -70, -14.39], sLeg: "B1", fLeg: "B1", isFoundation: true },
            { qid: "B2", code: "LG", start: [-7.18, 8, -7.07], end: [-9.62, -70, -14.39], sLeg: "B2", fLeg: "B2", isFoundation: true },
            { qid: "B3", code: "LG", start: [7.18, 8, -7.07], end: [9.62, -70, -14.39], sLeg: "B3", fLeg: "B3", isFoundation: true },
            { qid: "B4", code: "LG", start: [21.55, 8, -7.07], end: [28.86, -70, -14.39], sLeg: "B4", fLeg: "B4", isFoundation: true },
            // Pile legs and single-node pile stubs that previously collided with seenElevLegs
            { qid: "PILE LEG B2", code: "PL", start: [-9.62, -70, -14.39], end: [-9.69, -72, -14.59], sLeg: "B2", fLeg: "B2", sNode: "450", fNode: "450", face: "ROW B, ROW 2" },
            { qid: "PILE LEG B1-1", code: "PL", start: [-28.73, -49, -12.25], end: [-30.86, -70, -14.39], sLeg: "B1", fLeg: "B1", sNode: "711", fNode: "719", face: "ROW 1, ROW B" },
            { qid: "PILE LEG B2-1", code: "PL", start: [-10.64, -49, -11.25], end: [-11.35, -70, -13.39], sLeg: "B2", fLeg: "B2", sNode: "712", fNode: "720", face: "ROW 2, ROW B" },
            // Multi-bay VEM segments along B3
            { qid: "VEM N3-N116", code: "VM", start: [7.69, -12, -8.59], end: [7.18, 3, -7.07], sLeg: "B3", fLeg: "B3", face: "ROW 3, ROW B" },
            { qid: "VEM N116-N253", code: "VM", start: [8.25, -29, -10.07], end: [7.69, -12, -8.59], sLeg: "B3", fLeg: "B3", face: "ROW 3, ROW B" },
            { qid: "VEM N253-N355", code: "VM", start: [8.91, -49, -12.25], end: [8.25, -29, -10.07], sLeg: "B3", fLeg: "B3", face: "ROW 3, ROW B" },
            // Horizontal & Riser on ROW B
            { qid: "HOM N353-N354", code: "HM", start: [-26.73, -49, -12.25], end: [-8.91, -49, -12.25], sLeg: "B1", fLeg: "B2", face: "ROW B", compId: 500 },
            { qid: "R1-SK067-BODP-A", code: "RS", start: [-12.2, 3, -7.6], end: [-14.6, -70, -14.9], sLeg: "B2", fLeg: "B1", face: "ROW B" },
            { qid: "RIS-1-SUPP-29M", code: "CL", start: [-13.3, -29, -10.8], end: [-13.3, -29.4, -10.8], sLeg: "B1", fLeg: "B2", face: "ROW B" },
            { qid: "BAN001B", code: "AN", start: [-17.8, -49, -12.25], end: [-17.0, -49, -12.25], associatedCompId: 500, face: "ROW B" }
        ];

        const target = bodpaRowB.find(m => m.qid === "BAN001B")!;
        const axis = chooseElevationAxis(target, bodpaRowB);
        expect(axis).toBe("x");
        expect(resolveFaceSubtitle(target, bodpaRowB, axis)).toBe("ROW B");

        const { members } = filterElevationContextForElevations(bodpaRowB, target, [-49], axis);
        // All 4 foundation legs B1..B4 must be preserved
        expect(members.filter(m => isLegMember(m)).map(m => m.qid).sort()).toEqual(["B1", "B2", "B3", "B4"]);
        // All 3 VEM bay segments on B3 must be preserved (none dropped by seenElevLegs)
        expect(members.some(m => m.qid === "VEM N3-N116")).toBe(true);
        expect(members.some(m => m.qid === "VEM N116-N253")).toBe(true);
        expect(members.some(m => m.qid === "VEM N253-N355")).toBe(true);
        // Real multi-node Pile Legs and Risers are preserved; single-node 2m pile stub is excluded
        expect(members.some(m => m.qid === "PILE LEG B1-1")).toBe(true);
        expect(members.some(m => m.qid === "PILE LEG B2-1")).toBe(true);
        expect(members.some(m => m.qid === "PILE LEG B2")).toBe(false);
        expect(members.some(m => m.qid === "R1-SK067-BODP-A")).toBe(true);
    });

    it("prioritizes main jacket leg nodes over skirt pile sleeves, pile guides, mudmats, standoffs, and appurtenances across platforms", () => {
        // 1. Skirt pile / pile guide standoff scenario (e.g. BODP-A Leg A2 at EL -49m: 359 vs 716, and Leg A1 at EL +3m: 8 vs 783)
        // Intentionally place skirt pile welds/sleeves BEFORE main jacket framing in the array
        const skirtPileScenario: SketchMember[] = [
            { qid: "WN N716", code: "WN", start: [-8.91, -49, 14.2525], end: [-8.91, -49, 14.3525], sNode: "716", fNode: "716", sLeg: "A2", fLeg: "A2", dist: 2 },
            { qid: "PILE LEG A2-1", code: "PL", start: [-8.91, -49, 14.2525], end: [-9.62, -70, 16.386], sNode: "716", fNode: "724", sLeg: "A2", fLeg: "A2" },
            { qid: "PG N716", code: "PG", start: [-8.91, -49, 14.2525], end: [-8.91, -49, 14.2525], sNode: "716", fNode: "716", sLeg: "A2", fLeg: "A2" },
            { qid: "HOM N359-N716", code: "HM", start: [-8.91, -49, 12.2525], end: [-8.91, -49, 14.2525], sNode: "359", fNode: "716", sLeg: "A2", fLeg: "B2", dist: 2 },
            { qid: "WN N783", code: "WN", start: [-23.549, 3, 7.0705], end: [-23.649, 3, 7.0705], sNode: "783", fNode: "783", sLeg: "A2", fLeg: "A1" },
            { qid: "HOM N8-N783", code: "HM", start: [-21.549, 3, 7.0705], end: [-23.549, 3, 7.0705], sNode: "8", fNode: "783", sLeg: "A2", fLeg: "A1" },
            // Primary jacket members placed later in array
            { qid: "A2", code: "LG", start: [-7.18, 3, 7.0705], end: [-9.62, -70, 14.386], sLeg: "A2", fLeg: "A2", isFoundation: true },
            { qid: "A1", code: "LG", start: [-21.549, 3, 7.0705], end: [-28.864, -70, 14.386], sLeg: "A1", fLeg: "A1", isFoundation: true },
            { qid: "HOM N358-N359", code: "HM", start: [8.91, -49, 12.2525], end: [-8.91, -49, 12.2525], sNode: "358", fNode: "359", sLeg: "A3", fLeg: "A2" },
            { qid: "HOM N359-N360", code: "HM", start: [-8.91, -49, 12.2525], end: [-26.73, -49, 12.2525], sNode: "359", fNode: "360", sLeg: "A2", fLeg: "A1" },
            { qid: "HDM N359-N417", code: "HD", start: [-8.91, -49, 12.2525], end: [0.09, -49, 5.0475], sNode: "359", fNode: "417", sLeg: "A2", fLeg: "A3" },
            { qid: "VEM N359-N455", code: "VM", start: [-9.62, -70, 14.386], end: [-8.91, -49, 12.2525], sNode: "455", fNode: "359", sLeg: "A2", fLeg: "A2", elv1: -70, elv2: -49 },
            { qid: "WN N359", code: "WN", start: [-8.91, -49, 12.2525], end: [-8.91, -48.9, 12.2525], sNode: "359", fNode: "359", sLeg: "A2", fLeg: "A2", dist: 0 },
            { qid: "HOM N7-N8", code: "HM", start: [-7.18, 3, 7.0705], end: [-21.549, 3, 7.0705], sNode: "7", fNode: "8", sLeg: "A2", fLeg: "A1" },
            { qid: "VEM N8-N121", code: "VM", start: [-23.073, -12, 8.5945], end: [-21.549, 3, 7.0705], sNode: "121", fNode: "8", sLeg: "A1", fLeg: "A1", elv1: -12, elv2: 3 },
            // Interior node 1.9m from Leg A2 to ensure interior queries still resolve to the exact interior node
            { qid: "HOM N363-N370", code: "HM", start: [-8.91, -49, 10.35], end: [-8.91, -49, 4.0], sNode: "363", fNode: "370", sLeg: "A2", fLeg: "B2" }
        ];

        expect(findWeldNodeNearPoint([-8.91, -49, 12.2525], skirtPileScenario, 2.2, "A2")).toBe("359");
        expect(findWeldNodeNearPoint([-21.549, 3, 7.0705], skirtPileScenario, 2.2, "A1")).toBe("8");
        // Interior node query (no legHint) resolves to the exact interior node rather than jumping 1.9m to corner leg 359
        expect(findWeldNodeNearPoint([-8.91, -49, 10.35], skirtPileScenario, 2.2)).toBe("363");
        expect(findWeldNodeNearPoint([0.09, -49, 5.0475], skirtPileScenario, 2.2)).toBe("417");

        // 2. Coincident 3D coordinate scenario (e.g. PLAT-D Leg B2 at EL -103.473m: skirt pile S310, mudmat M012, J-tube JT58, and anode BAN411 at distance = 0)
        const coincidentPileScenario: SketchMember[] = [
            { qid: "PILE LEG B2-2", code: "PL", start: [-42.025, -103.473, -14.008], end: [-40.117, -92.87, -13.372], sNode: "S310", fNode: "R413", sLeg: "B2", fLeg: "B2", dist: 4.4 },
            { qid: "WN NS310", code: "WN", start: [-42.025, -103.473, -14.008], end: [-42.025, -103.373, -14.008], sNode: "S310", fNode: "S310", sLeg: "B2", fLeg: "B2", dist: 2.52 },
            { qid: "WN NM012", code: "WN", start: [-41.625, -103.473, -14.008], end: [-41.625, -103.373, -14.008], sNode: "M012", fNode: "M012", sLeg: "B2", fLeg: "B2", dist: 0.4 },
            { qid: "JT58", code: "JT", start: [-42.025, -103.473, -14.008], end: [-40.0, -59.453, -13.0], sNode: "JT58", fNode: "JT11", sLeg: "B2", fLeg: "B2" },
            { qid: "BAN411", code: "AN", start: [-42.025, -103.473, -14.008], end: [-41.325, -103.473, -14.008], sNode: "124", fNode: "138", sLeg: "B2", fLeg: "B2" },
            { qid: "LEG B2", code: "LG", start: [-42.025, -103.473, -14.008], end: [-26.218, -15.653, -8.739], sNode: "138", fNode: "554", sLeg: "B2", fLeg: "B2" },
            { qid: "HOM N124-N138", code: "HM", start: [-14.008, -103.473, -14.008], end: [-42.025, -103.473, -14.008], sNode: "124", fNode: "138", sLeg: "B4", fLeg: "B2" }
        ];
        expect(findWeldNodeNearPoint([-42.025, -103.473, -14.008], coincidentPileScenario, 2.2, "B2")).toBe("138");
        expect(findWeldNodeNearPoint([-42.025, -103.473, -14.008], coincidentPileScenario, 2.2)).toBe("138");

        // 3. Through-leg pile scenario (e.g. PLAT-A where PILE LEG A shares the main jacket leg node 13)
        const throughLegPileScenario: SketchMember[] = [
            { qid: "PILE LEG A", code: "PL", start: [0, -31, -10], end: [0, -33, -10], sNode: "13", fNode: "13", sLeg: "A", fLeg: "A", dist: 0 },
            { qid: "LEG A", code: "LG", start: [0, 3, -7], end: [0, -31, -10], sNode: "1", fNode: "13", sLeg: "A", fLeg: "A" },
            { qid: "HOM N13-N14", code: "HM", start: [0, -31, -10], end: [8.66, -31, 5], sNode: "13", fNode: "14", sLeg: "A", fLeg: "C" }
        ];
        expect(findWeldNodeNearPoint([0, -31, -10], throughLegPileScenario, 2.2, "A")).toBe("13");
    });

    it("differentiates anomaly vs non-anomaly debris (metallic & non-metallic), preserves anomaly ref no., and reserves red for anomalies / blue for non-anomalies", () => {
        const target = contextMembers.find(m => m.qid === "HM-A1-B1-25")!;
        const mixedItems = buildDebrisItems(
            [
                { insp_id: 101, has_anomaly: true, display_ref_no: "BODP-A/2026/A-014", debris_type: "Scaffold Pipe", debris_material: "Metallic", debris_desc: "Touching member", elevation: -25, clock_raw: "12" },
                { insp_id: 102, has_anomaly: true, anomaly_ref_no: "A-015", debris_type: "Fishing Net", debris_material: "Non-Metallic", debris_desc: "Entangled on member", elevation: -25, clock_raw: "6" },
                { insp_id: 103, has_anomaly: false, debris_type: "Wire Rope", debris_material: "Metallic", debris_desc: "Not in contact", elevation: -25, clock_raw: "3" },
                { insp_id: 104, has_anomaly: false, debris_type: "Rope", debris_material: "Non-Metallic", debris_desc: "Resting on member", elevation: -25, clock_raw: "9" }
            ],
            target
        );

        expect(mixedItems[0].isAnomaly).toBe(true);
        expect(mixedItems[0].anomalyRefNo).toBe("BODP-A/2026/A-014");
        expect(mixedItems[0].flag.isAnomaly).toBe(true);
        expect(mixedItems[0].flag.material).toBe("metallic");
        expect(mixedItems[0].flag.label).toBe("D-001");

        // Single anomaly item keeps the component QID as its 3D sketch callout label (ref no. stays in header)
        const singleAnom = buildDebrisItems(
            [{ insp_id: 201, has_anomaly: true, display_ref_no: "2026 / BODP-A / A-069", anomaly_priority: "Priority 2", anomaly_defect_type: "Debris Metallic In Contact", debris_type: "Pipe", debris_material: "Metallic", elevation: -25 }],
            target
        );
        expect(singleAnom[0].anomalyRefNo).toBe("2026 / BODP-A / A-069");
        expect(singleAnom[0].priorityText).toBe("Priority 2");
        expect(singleAnom[0].defectTypeText).toBe("Debris Metallic In Contact");
        expect(singleAnom[0].flag.label).toBe("HM-A1-B1-25");

        expect(mixedItems[1].isAnomaly).toBe(true);
        expect(mixedItems[1].anomalyRefNo).toBe("A-015");
        expect(mixedItems[1].flag.isAnomaly).toBe(true);
        expect(mixedItems[1].flag.material).toBe("non-metallic");

        expect(mixedItems[2].isAnomaly).toBe(false);
        expect(mixedItems[2].anomalyRefNo).toBe("");
        expect(mixedItems[2].flag.isAnomaly).toBe(false);
        expect(mixedItems[2].flag.material).toBe("metallic");

        expect(mixedItems[3].isAnomaly).toBe(false);
        expect(mixedItems[3].flag.isAnomaly).toBe(false);
        expect(mixedItems[3].flag.material).toBe("non-metallic");

        // Mixed (contains anomaly) -> target highlight stays red; non-anomaly-only -> target highlight switches to blue
        expect(resolveTargetVariant(mixedItems.map(i => i.flag))).toBe("red");
        expect(resolveTargetVariant(mixedItems.slice(2).map(i => i.flag))).toBe("blue");

        // Render both mixed (red target) and non-anomaly-only (blue target) sketches without errors
        const doc = new jsPDF();
        const elevBox = { x: 10, y: 80, w: 93.5, h: 74 };
        const planBox = { x: 106.5, y: 80, w: 93.5, h: 74 };
        const detailBox = { x: 10, y: 157, w: 190, h: 38 };
        drawElevationView(doc, elevBox, contextMembers, target, mixedItems.slice(2).map(i => i.flag), "z", [-25], contextMembers);
        drawPlanView(doc, planBox, contextMembers, target, mixedItems.slice(2).map(i => i.flag), [-25], contextMembers);
        drawMemberDetail(doc, detailBox, target, mixedItems.map(i => i.flag), contextMembers);
        drawFlagLegend(doc, 10, 199.5);
        expect(doc.getNumberOfPages()).toBe(1);
    });

    it("selects strictly one sketch view per component: Face View for VEM/VDM/vertical face members and Elevation View (Framing Plan) for HOM/HDM/horizontal members, with AN/WN following their host", () => {
        const pool: SketchMember[] = [
            { qid: "VEM N1-N2", code: "VM", start: [15, -5, -10], end: [15, -25, -10], compId: 10 },
            { qid: "VDM N2-N3", code: "VD", start: [15, -25, -10], end: [15, -5, 10], compId: 11 },
            { qid: "LEG A1", code: "LG", start: [15, 3, -10], end: [15, -35, -10], compId: 12 },
            { qid: "PILE LEG B2", code: "PL", start: [-15, -35, 10], end: [-15, -50, 10], compId: 13 },
            { qid: "R1-SK231-WLP-A", code: "RS", start: [15, 2, 0], end: [15, -29, 0], compId: 14 },
            { qid: "CL-R1-01", code: "CL", start: [15, -15, 0], end: [15, -15, 0], compId: 15 },
            { qid: "SKIRT PG B2-1", code: "PG", start: [-15, -35, 10], end: [-15, -35, 10], compId: 16 },
            { qid: "HOM N5-N6", code: "HM", start: [15, -15, -10], end: [15, -15, 10], compId: 20 },
            { qid: "HDM N7-N8", code: "HD", start: [-15, -25, -10], end: [15, -25, 10], compId: 21 },
            { qid: "CGF022-35M", code: "CF", start: [0, -35, 0], end: [2, -35, 0], compId: 22 },
            // Anodes & Welds attached to VEM vs HOM
            { qid: "BAN-VEM", code: "AN", start: [15, -15, -10], end: [15, -14.5, -10], associatedCompId: 10 },
            { qid: "WN-VDM", code: "WN", start: [15, -15, 0], end: [15, -15, 0], associatedCompId: 11 },
            { qid: "BAN-HOM", code: "AN", start: [15, -15, 0], end: [15, -15, 0.5], associatedCompId: 20 },
            { qid: "WN-HDM", code: "WN", start: [0, -25, 0], end: [0, -25, 0], associatedCompId: 21 }
        ];

        // Vertical / face components -> "face"
        expect(chooseDebrisSketchView(pool[0], pool)).toBe("face"); // VEM
        expect(chooseDebrisSketchView(pool[1], pool)).toBe("face"); // VDM
        expect(chooseDebrisSketchView(pool[2], pool)).toBe("face"); // LEG
        expect(chooseDebrisSketchView(pool[3], pool)).toBe("face"); // PILE LEG
        expect(chooseDebrisSketchView(pool[4], pool)).toBe("face"); // RISER
        expect(chooseDebrisSketchView(pool[5], pool)).toBe("face"); // CLAMP
        expect(chooseDebrisSketchView(pool[6], pool)).toBe("face"); // PILE GUIDE (PG)

        // Horizontal / framing components -> "plan"
        expect(chooseDebrisSketchView(pool[7], pool)).toBe("plan"); // HOM
        expect(chooseDebrisSketchView(pool[8], pool)).toBe("plan"); // HDM
        expect(chooseDebrisSketchView(pool[9], pool)).toBe("plan"); // CGF

        // Anodes & Node Welds follow their host member
        expect(chooseDebrisSketchView(pool[10], pool)).toBe("face"); // AN on VEM
        expect(chooseDebrisSketchView(pool[11], pool)).toBe("face"); // WN on VDM
        expect(chooseDebrisSketchView(pool[12], pool)).toBe("plan"); // AN on HOM
        expect(chooseDebrisSketchView(pool[13], pool)).toBe("plan"); // WN on HDM
    });
});

