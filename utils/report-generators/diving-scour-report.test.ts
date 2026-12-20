import { describe, it, expect } from "vitest";
import { jsPDF } from "jspdf";
import { generateDivingScourReport } from "./diving-scour-report";

describe("generateDivingScourReport", () => {
    const sampleHeader = {
        platformName: "BODP-A",
        vessel: "MEO RESOLUTION",
        jobpackName: "UIMC2026/SKA/PLAT01",
        sowReportNo: "AM26-016-02",
    };

    const sampleCompany = {
        company_name: "Subsea Worldwide Solutions",
        department_name: "Technical Services Department",
    };

    it("renders Diving SCOUR report with CP Reading column and Additional CP postfix in findings", async () => {
        const recordedTexts: string[] = [];
        const initHook = [
            "initialized",
            function (this: any) {
                const origText = this.text;
                this.text = function (...args: any[]) {
                    if (Array.isArray(args[0])) {
                        recordedTexts.push(...args[0].map(String));
                    } else {
                        recordedTexts.push(String(args[0]));
                    }
                    return origText.apply(this, args);
                };
            },
        ];
        (jsPDF.API as any).events.push(initHook);

        try {
            const sampleRecords = [
                {
                    inspection_type_code: "SCOUR",
                    elevation: -18.5,
                    structure_components: { q_id: "HOM N454-N455" },
                    insp_dive_jobs: { job_no: "DIVE-01" },
                    inspection_data: {
                        scour_location: "Leg : A3",
                        scour_depth: "250",
                        Burial_percent: "60",
                        Exposed_pile: "Yes",
                        cp_rdg: "-950",
                        cp_rdg_additional: [
                            { location: "6 o'clock", reading: "-920" },
                        ],
                    },
                    description: "Local scour observed",
                },
            ];

            const result = await generateDivingScourReport(
                sampleRecords,
                sampleHeader,
                sampleCompany,
                { returnBlob: true, showSignatures: true, sowReportNo: "AM26-016-02" }
            );

            expect(result).toBeInstanceOf(Blob);
            expect((result as Blob).size).toBeGreaterThan(1000);
            expect(recordedTexts).toContain("Scour Inspection Report (Diving)");
            expect(recordedTexts).toContain("CP Reading");
            expect(recordedTexts).toContain("250 mm");
            expect(recordedTexts).toContain("60%");
            expect(recordedTexts).toContain("Yes");
            expect(recordedTexts).toContain("-950 mV");
            expect(recordedTexts).toContain("-920 mV");
            expect(recordedTexts.some((t) => t.includes("Additional CP (6 o'clock): -920 mV"))).toBe(true);
        } finally {
            const idx = (jsPDF.API as any).events.indexOf(initHook);
            if (idx !== -1) {
                (jsPDF.API as any).events.splice(idx, 1);
            }
        }
    });

    it("handles blank report mode gracefully", async () => {
        const result = await generateDivingScourReport(
            [],
            sampleHeader,
            sampleCompany,
            { returnBlob: true, isBlankReport: true, sowReportNo: "AM26-016-02" }
        );
        expect(result).toBeInstanceOf(Blob);
        expect((result as Blob).size).toBeGreaterThan(1000);
    });
});
