import { describe, it, expect } from "vitest";
import {
  stripRefSpaces,
  buildAnomalyRefNo,
  normalizeBaseRefKey,
  resolveAnomalyCategory,
  extractSeqFromRef,
  getMaxSequenceForCategory,
  resolveUniqueAnomalyRef,
} from "./anomaly-ref";

describe("anomaly-ref helpers", () => {
  it("strips all spaces from reference numbers", () => {
    expect(stripRefSpaces("2026 / BODP-A / A-013")).toBe("2026/BODP-A/A-013");
    expect(stripRefSpaces("  2026 / Platform A / F-002 R ")).toBe("2026/PlatformA/F-002R");
  });

  it("builds space-free reference numbers", () => {
    expect(
      buildAnomalyRefNo({
        year: 2026,
        structureLabel: "BODP - A",
        prefix: "A",
        seq: 13,
      })
    ).toBe("2026/BODP-A/A-013");

    expect(
      buildAnomalyRefNo({
        year: 2026,
        structureLabel: "BODP-A",
        prefix: "F",
        seq: 4,
        isRectified: true,
      })
    ).toBe("2026/BODP-A/F-004R");
  });

  it("normalizes legacy spaced and new space-free refs to the same base key", () => {
    expect(normalizeBaseRefKey("2026 / BODP-A / A-013")).toBe("2026/BODP-A/A-013");
    expect(normalizeBaseRefKey("2026/BODP-A/A-013R")).toBe("2026/BODP-A/A-013");
    expect(normalizeBaseRefKey("2026/BODP-A/A-013A")).toBe("2026/BODP-A/A-013");
  });

  it("detects ANOMALY vs FINDING for both spaced and space-free formats", () => {
    expect(resolveAnomalyCategory({ anomaly_ref_no: "2026 / BODP-A / F-001" })).toBe("FINDING");
    expect(resolveAnomalyCategory({ anomaly_ref_no: "2026/BODP-A/F-002" })).toBe("FINDING");
    expect(resolveAnomalyCategory({ anomaly_ref_no: "2026/BODP-A/A-013" })).toBe("ANOMALY");
    expect(
      resolveAnomalyCategory({ record_category: "FINDING", anomaly_ref_no: "CUSTOM-1" })
    ).toBe("FINDING");
  });

  it("extracts sequence numbers even when sequence_no column is missing", () => {
    expect(extractSeqFromRef("2026 / BODP-A / A-013", "A")).toBe(13);
    expect(extractSeqFromRef("2026/BODP-A/A-016R", "A")).toBe(16);
    expect(extractSeqFromRef("2026/BODP-A/F-007", "F")).toBe(7);

    const maxAnom = getMaxSequenceForCategory(
      [
        { sequence_no: null, anomaly_ref_no: "2026 / BODP-A / A-013" },
        { sequence_no: 12, anomaly_ref_no: "2026/BODP-A/A-012" },
        { sequence_no: 99, anomaly_ref_no: "2026/BODP-A/F-099" },
      ],
      "ANOMALY"
    );
    expect(maxAnom).toBe(13);
  });

  it("auto-corrects duplicate or stale references to the next unique space-free ref", () => {
    const existingRows = [
      { anomaly_id: 1, inspection_id: 10, sequence_no: 12, anomaly_ref_no: "2026 / BODP-A / A-012" },
      { anomaly_id: 2, inspection_id: 11, sequence_no: 13, anomaly_ref_no: "2026 / BODP-A / A-013" },
      { anomaly_id: 3, inspection_id: 12, sequence_no: null, anomaly_ref_no: "2026/BODP-A/A-014" },
    ];

    // Stale/duplicate preferred ref with spaces -> auto-corrected to A-015 without spaces
    const resolved = resolveUniqueAnomalyRef({
      existingRows,
      preferredRef: "2026 / BODP-A / A-013",
      category: "ANOMALY",
      year: 2026,
      structureLabel: "BODP-A",
    });

    expect(resolved).toEqual({
      referenceNo: "2026/BODP-A/A-015",
      sequenceNo: 15,
      autoCorrected: true,
    });

    // Unique manual ref with spaces -> spaces stripped, NOT flagged as auto-corrected
    const uniqueManual = resolveUniqueAnomalyRef({
      existingRows,
      preferredRef: "2026 / BODP-A / A-020",
      category: "ANOMALY",
      year: 2026,
      structureLabel: "BODP-A",
    });

    expect(uniqueManual).toEqual({
      referenceNo: "2026/BODP-A/A-020",
      sequenceNo: 20,
      autoCorrected: false,
    });
  });

  it("keeps the existing record's own reference when updating it", () => {
    const existingRows = [
      { anomaly_id: 2, inspection_id: 11, sequence_no: 13, anomaly_ref_no: "2026/BODP-A/A-013" },
    ];

    const resolved = resolveUniqueAnomalyRef({
      existingRows,
      preferredRef: "2026/BODP-A/A-013R",
      category: "ANOMALY",
      year: 2026,
      structureLabel: "BODP-A",
      excludeAnomalyId: 2,
      excludeInspectionId: 11,
    });

    expect(resolved).toEqual({
      referenceNo: "2026/BODP-A/A-013R",
      sequenceNo: 13,
      autoCorrected: false,
    });
  });
});
