import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { format } from "date-fns";
import { loadLogoWithTransparency, drawLogo, applyWatermarkAndSignaturesGlobal, formatPdfDate, normalizeReportRecords, formatReportFindingText, applyRecordCellStyling, REPORT_FOOTER_APP_TEXT, draw3SectionHeader, drawStandardContextRow } from "./shared-logo";

interface CompanySettings {
    company_name?: string;
    department_name?: string;
    logo_url?: string;
}

interface ReportConfig {
    reportNoPrefix?: string;
    printFriendly?: boolean;
    jobPackId?: number;
    structureId?: number;
    sowReportNo?: string;
    preparedBy?: { name: string; date: string };
    reviewedBy?: { name: string; date: string };
    approvedBy?: { name: string; date: string };
    returnBlob?: boolean;
    showPageNumbers?: boolean;
    showSignatures?: boolean;
    isBlankReport?: boolean;
}

/**
 * Diving Bolted Support Inspection (BSINS) Report
 * Grouped by QID (one page per QID).
 */
export const generateDivingBSINSReport = async (
    records: any[],
    headerData: any,
    companySettings: CompanySettings,
    config: ReportConfig
): Promise<Blob | void | null> => {
    records = normalizeReportRecords(records);
    if (!config.isBlankReport && (!records || records.length === 0)) {
        return null;
    }
    try {
        const doc = new jsPDF({ orientation: "portrait" });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 10;
        const contentWidth = pageWidth - margin * 2;

        const colors = {
            navy: [7, 78, 136] as [number, number, number],
            teal: [20, 184, 166] as [number, number, number],
            lightGray: [248, 250, 252] as [number, number, number],
            border: [203, 213, 225] as [number, number, number],
            text: [30, 41, 59] as [number, number, number],
            anomaly: [220, 38, 38] as [number, number, number],
            rectified: [22, 163, 74] as [number, number, number],
            finding:   [217, 119, 6] as [number, number, number],
        };

        const HEADER_H = 25;

        // Pre-load logos
        let companyLogo: any = null;
        let contractorLogo: any = null;
        if (companySettings.logo_url) {
            try { companyLogo = await loadLogoWithTransparency(companySettings.logo_url); } catch (_) { }
        }
        if (headerData.contractorLogoUrl) {
            try { contractorLogo = await loadLogoWithTransparency(headerData.contractorLogoUrl); } catch (_) { }
        }

        const drawPageHeader = (d: jsPDF, extraTitleInfo?: string | number) => {
            draw3SectionHeader(d, {
                reportTitle: extraTitleInfo ? `Bolted Support Inspection Report (Diving) - ${extraTitleInfo}` : "Bolted Support Inspection Report (Diving)",
                reportNo: (config?.reportNoPrefix || headerData?.sowReportNo) || "N/A",
                structureName: headerData.platformName ? `${headerData.platformName}${headerData.jobpackName ? ` - ${headerData.jobpackName}` : ''}` : headerData.jobpackName,
                companySettings,
                config,
                headerData,
                contractorLogoData: contractorLogo,
                clientLogoData: companyLogo,
                isPrintFriendly: config.printFriendly,
                margin: 10,
                headerY: 7,
                headerH: 25,
            });
        };

        const drawPageFooter = (d: jsPDF, pageNo: number) => {
            d.setFontSize(6.5); d.setFont("helvetica", "normal");
            d.setTextColor(...colors.text);
            d.setDrawColor(...colors.border); d.setLineWidth(0.2);
            d.line(margin, pageHeight - 9, margin + contentWidth, pageHeight - 9);
            d.text(
                REPORT_FOOTER_APP_TEXT,
                margin, pageHeight - 6
            );
            if (config.showPageNumbers !== false) {
                d.text(`Page ${pageNo}`, margin + contentWidth, pageHeight - 6, { align: "right" });
            }
        };

        // Group records by QID
        const groupedByQid: Record<string, any[]> = {};
        for (const r of records) {
            const qid = r.structure_components?.q_id || r.component?.q_id || "UNKNOWN";
            if (!groupedByQid[qid]) groupedByQid[qid] = [];
            groupedByQid[qid].push(r);
        }

        const qids = Object.keys(groupedByQid).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

        if (qids.length === 0) {
            if (config.returnBlob && !config.isBlankReport) return null;
            // Empty report
            drawPageHeader(doc, 1);
            drawPageFooter(doc, 1);
            doc.setFontSize(10);
            doc.text("No records found for BSINS.", margin, margin + HEADER_H + 20);
        } else {
            let pageNum = 1;
            for (let i = 0; i < qids.length; i++) {
                const qid = qids[i];
                if (i > 0) {
                    doc.addPage();
                    pageNum++;
                }

                drawPageHeader(doc, pageNum);
                
                let currentY = margin + HEADER_H + 5;
                const isPF = config.printFriendly;

                // Context Box (Structure, Vessel, Job Pack, QID)
                doc.setDrawColor(...colors.border); doc.setLineWidth(0.1);
                if (!isPF) { doc.setFillColor(...colors.lightGray); doc.rect(margin, currentY, contentWidth, 14, "F"); }
                doc.rect(margin, currentY, contentWidth, 14, "S");
                doc.line(margin + contentWidth / 2, currentY, margin + contentWidth / 2, currentY + 14);
                doc.line(margin, currentY + 7, margin + contentWidth, currentY + 7);
                
                doc.setTextColor(...colors.text);
                doc.setFontSize(7.5); doc.setFont("helvetica", "bold");
                
                doc.text("Structure:", margin + 2, currentY + 5);
                doc.setFont("helvetica", "normal");
                doc.text(headerData.platformName || "N/A", margin + 25, currentY + 5);

                doc.setFont("helvetica", "bold");
                doc.text("Vessel:", margin + contentWidth / 2 + 2, currentY + 5);
                doc.setFont("helvetica", "normal");
                doc.text(headerData.vessel || "N/A", margin + contentWidth / 2 + 25, currentY + 5);

                doc.setFont("helvetica", "bold");
                doc.text("Job Pack:", margin + 2, currentY + 12);
                doc.setFont("helvetica", "normal");
                doc.text(headerData.jobpackName || "N/A", margin + 25, currentY + 12);

                doc.setFont("helvetica", "bold");
                doc.text("Component QID:", margin + contentWidth / 2 + 2, currentY + 12);
                doc.setFont("helvetica", "normal");
                doc.text(qid, margin + contentWidth / 2 + 25, currentY + 12);

                currentY += 18;

                const qidRecords = groupedByQid[qid].sort((a, b) => {
                    const elA = parseFloat(a.elevation ?? a.inspection_data?.elevation ?? 0) || 0;
                    const elB = parseFloat(b.elevation ?? b.inspection_data?.elevation ?? 0) || 0;
                    return elB - elA; // descending
                });

                for (let rIdx = 0; rIdx < qidRecords.length; rIdx++) {
                    const r = qidRecords[rIdx];
                    const d = r.inspection_data || {};
                    const elevation = r.elevation ?? d.elevation ?? "—";
                    const diveNo = r.insp_dive_jobs?.job_no || r.insp_dive_jobs?.name || r.dive_job_id || "—";
                    const inspDate = r.inspection_date ? format(new Date(r.inspection_date), 'dd MMM yyyy') : "—";
                    
                    const findingsText = formatReportFindingText(r, r.description);

                    const fmtVal = (val: any, unit: string) => {
                        if (val === undefined || val === null || val === "" || String(val).trim() === "—") return "—";
                        const s = String(val).trim();
                        return s.toLowerCase().includes(unit.toLowerCase()) ? s : `${s} ${unit}`;
                    };

                    const fmtCount = (val: any) => {
                        if (val === undefined || val === null || String(val).trim() === "") return "—";
                        return String(val).trim();
                    };

                    const fmtCheck = (val: any) => {
                        if (val === undefined || val === null || String(val).trim() === "") return "—";
                        if (val === true || String(val).toLowerCase() === "true") return "Yes";
                        if (val === false || String(val).toLowerCase() === "false") return "No";
                        return String(val).trim();
                    };

                    const clampType = fmtCount(d.appurtenance_clamp_type);
                    const labelFill: [number, number, number] = isPF ? [255, 255, 255] : colors.lightGray;
                    const subHeadFill: [number, number, number] = isPF ? [245, 247, 250] : [226, 236, 247];
                    const hdrFill: [number, number, number] = isPF ? [255, 255, 255] : colors.navy;
                    const hdrText: [number, number, number] = isPF ? colors.navy : [255, 255, 255];

                    // ── 1. Record Header Bar (Elevation | Dive No | Date | Clamp Type) ──
                    autoTable(doc, {
                        startY: currentY,
                        margin: { left: margin, right: margin },
                        body: [
                            [
                                { content: "Elevation", styles: { fontStyle: "bold", fillColor: labelFill, cellWidth: 20, halign: "left" } },
                                { content: elevation !== "—" ? (String(elevation).toLowerCase().includes("m") ? String(elevation) : `${elevation} m`) : "—", styles: { halign: "center", cellWidth: 24 } },
                                { content: "Dive No.", styles: { fontStyle: "bold", fillColor: labelFill, cellWidth: 18, halign: "left" } },
                                { content: String(diveNo), styles: { halign: "center", cellWidth: "auto" } },
                                { content: "Date", styles: { fontStyle: "bold", fillColor: labelFill, cellWidth: 14, halign: "left" } },
                                { content: String(inspDate), styles: { halign: "center", cellWidth: 28 } },
                                { content: "Clamp Type", styles: { fontStyle: "bold", fillColor: labelFill, cellWidth: 24, halign: "left" } },
                                { content: clampType, styles: { halign: "center", fontStyle: "bold", cellWidth: 22 } },
                            ]
                        ],
                        theme: "grid",
                        styles: {
                            fontSize: 7,
                            cellPadding: 2,
                            textColor: colors.text,
                            lineColor: colors.border,
                            valign: "middle",
                            lineWidth: 0.1,
                        },
                    });

                    currentY = (doc as any).lastAutoTable.finalY + 3.5;

                    // ── 2. Bolt & Flange Inspection (Side-by-Side: Member vs. Brace) ──
                    const boltFlangeRows = [
                        ["Bolts Present", fmtCount(d.no_bolts_pres_memb), fmtCount(d.no_bolts_pres_brace)],
                        ["Bolts Loose", fmtCount(d.no_bolts_loose_memb), fmtCount(d.no_bolts_loose_brace)],
                        ["Bolts Missing", fmtCount(d.no_bolts_miss_memb), fmtCount(d.no_bolts_miss_brace)],
                        ["Max Gap (Top)", fmtVal(d.max_gap_top_member, d.max_gap_top_member_unit || "mm"), fmtVal(d.max_gap_top_brace, d.max_gap_top_brace_unit || "mm")],
                        ["Max Gap (Bottom)", fmtVal(d.max_gap_bottom_member, d.max_gap_bottom_member_unit || "mm"), fmtVal(d.max_gap_bottom_brace, d.max_gap_bottom_brace_unit || "mm")],
                        ["Max Flange Misalignment", fmtVal(d.max_flange_misalign_member, d.max_flange_misalign_member_unit || "mm"), fmtVal(d.max_flange_misalign_brace, d.max_flange_misalign_brace_unit || "mm")],
                    ];

                    autoTable(doc, {
                        startY: currentY,
                        margin: { left: margin, right: margin },
                        head: [
                            [
                                { content: "BOLT & FLANGE INSPECTION", colSpan: 3, styles: { halign: "left", fillColor: hdrFill, textColor: hdrText, fontSize: 7.5, fontStyle: "bold" } },
                            ],
                            [
                                { content: "Inspection Parameter", styles: { halign: "left", fillColor: subHeadFill, textColor: colors.navy, fontStyle: "bold" } },
                                { content: "Member Clamp", styles: { halign: "center", fillColor: subHeadFill, textColor: colors.navy, fontStyle: "bold" } },
                                { content: "Brace Clamp", styles: { halign: "center", fillColor: subHeadFill, textColor: colors.navy, fontStyle: "bold" } },
                            ],
                        ],
                        body: boltFlangeRows,
                        theme: "grid",
                        styles: {
                            fontSize: 7,
                            cellPadding: 1.8,
                            textColor: colors.text,
                            lineColor: colors.border,
                            valign: "middle",
                            lineWidth: 0.1,
                        },
                        columnStyles: {
                            0: { cellWidth: 66, fontStyle: "bold", fillColor: labelFill, halign: "left" },
                            1: { cellWidth: "auto", halign: "center" },
                            2: { cellWidth: "auto", halign: "center" },
                        },
                        didParseCell: (data) => {
                            if (data.section !== "body" || data.column.index === 0) return;
                            const rowLabel = boltFlangeRows[data.row.index]?.[0] || "";
                            const valNum = parseFloat(String(data.cell.raw ?? ""));
                            if (!isNaN(valNum) && valNum > 0) {
                                if (rowLabel === "Bolts Missing") {
                                    data.cell.styles.textColor = colors.anomaly;
                                    data.cell.styles.fontStyle = "bold";
                                } else if (rowLabel === "Bolts Loose") {
                                    data.cell.styles.textColor = colors.finding;
                                    data.cell.styles.fontStyle = "bold";
                                }
                            }
                        },
                    });

                    currentY = (doc as any).lastAutoTable.finalY + 3.5;

                    // ── 3. Cathodic Protection (CP) Readings — All 5 CP Fields Grouped Together ──
                    autoTable(doc, {
                        startY: currentY,
                        margin: { left: margin, right: margin },
                        head: [
                            [
                                { content: "CATHODIC PROTECTION (CP) READINGS", colSpan: 5, styles: { halign: "left", fillColor: hdrFill, textColor: hdrText, fontSize: 7.5, fontStyle: "bold" } },
                            ],
                            [
                                { content: "Member Side", colSpan: 2, styles: { halign: "center", fillColor: subHeadFill, textColor: colors.navy, fontStyle: "bold" } },
                                { content: "Appurtenance Side", colSpan: 3, styles: { halign: "center", fillColor: subHeadFill, textColor: colors.navy, fontStyle: "bold" } },
                            ],
                            [
                                { content: "Clamp CP", styles: { halign: "center", fillColor: labelFill, textColor: colors.text, fontStyle: "bold" } },
                                { content: "Member CP", styles: { halign: "center", fillColor: labelFill, textColor: colors.text, fontStyle: "bold" } },
                                { content: "Appurtenance CP", styles: { halign: "center", fillColor: labelFill, textColor: colors.text, fontStyle: "bold" } },
                                { content: "Clamp CP", styles: { halign: "center", fillColor: labelFill, textColor: colors.text, fontStyle: "bold" } },
                                { content: "Stub CP", styles: { halign: "center", fillColor: labelFill, textColor: colors.text, fontStyle: "bold" } },
                            ],
                        ],
                        body: [[
                            fmtVal(d.member_clamp_cp, "mV"),
                            fmtVal(d.member_cp, "mV"),
                            fmtVal(d.appurtenance_cp, "mV"),
                            fmtVal(d.appurtenance_clamp_cp, "mV"),
                            fmtVal(d.stub_cp, "mV"),
                        ]],
                        theme: "grid",
                        styles: {
                            fontSize: 7,
                            cellPadding: 2,
                            textColor: colors.text,
                            lineColor: colors.border,
                            halign: "center",
                            valign: "middle",
                            lineWidth: 0.1,
                        },
                        bodyStyles: {
                            fontStyle: "bold",
                        },
                        columnStyles: {
                            0: { cellWidth: contentWidth / 5 },
                            1: { cellWidth: contentWidth / 5 },
                            2: { cellWidth: contentWidth / 5 },
                            3: { cellWidth: contentWidth / 5 },
                            4: { cellWidth: contentWidth / 5 },
                        },
                    });

                    currentY = (doc as any).lastAutoTable.finalY + 3.5;

                    // ── 4. Clamp Integrity & General Checklist (Compact 3-Pair Grid) ──
                    const checkCells = [
                        [
                            { content: "Coating Satisfactory", styles: { fontStyle: "bold", fillColor: labelFill, halign: "left" } },
                            { content: fmtCheck(d.clamp_coating_satisfactory), styles: { halign: "center", fontStyle: "bold" } },
                            { content: "Double Nutted", styles: { fontStyle: "bold", fillColor: labelFill, halign: "left" } },
                            { content: fmtCheck(d.all_bolts_double_nutted), styles: { halign: "center", fontStyle: "bold" } },
                            { content: "Washers Present", styles: { fontStyle: "bold", fillColor: labelFill, halign: "left" } },
                            { content: fmtCheck(d.washers_present_all_bolts), styles: { halign: "center", fontStyle: "bold" } },
                        ],
                        [
                            { content: "Liner @ Member", styles: { fontStyle: "bold", fillColor: labelFill, halign: "left" } },
                            { content: fmtCheck(d.liner_present_member_end), styles: { halign: "center", fontStyle: "bold" } },
                            { content: "Liner @ Component", styles: { fontStyle: "bold", fillColor: labelFill, halign: "left" } },
                            { content: fmtCheck(d.liner_present_component_end), styles: { halign: "center", fontStyle: "bold" } },
                            { content: "Earthing Wire / Bolt", styles: { fontStyle: "bold", fillColor: labelFill, halign: "left" } },
                            { content: fmtCheck(d.earthing_wire_or_bolt_present), styles: { halign: "center", fontStyle: "bold" } },
                        ],
                    ];

                    autoTable(doc, {
                        startY: currentY,
                        margin: { left: margin, right: margin },
                        head: [[
                            { content: "CLAMP INTEGRITY & GENERAL CHECKLIST", colSpan: 6, styles: { halign: "left", fillColor: hdrFill, textColor: hdrText, fontSize: 7.5, fontStyle: "bold" } },
                        ]],
                        body: checkCells as any,
                        theme: "grid",
                        styles: {
                            fontSize: 6.8,
                            cellPadding: 1.8,
                            textColor: colors.text,
                            lineColor: colors.border,
                            valign: "middle",
                            lineWidth: 0.1,
                        },
                        columnStyles: {
                            0: { cellWidth: 42 },
                            1: { cellWidth: 21 },
                            2: { cellWidth: 42 },
                            3: { cellWidth: 21 },
                            4: { cellWidth: 42 },
                            5: { cellWidth: "auto" },
                        },
                        didParseCell: (data) => {
                            if (data.section !== "body") return;
                            if (data.column.index === 1 || data.column.index === 3 || data.column.index === 5) {
                                const v = String(data.cell.raw ?? "").trim().toLowerCase();
                                if (v === "yes") data.cell.styles.textColor = colors.rectified;
                                else if (v === "no") data.cell.styles.textColor = colors.anomaly;
                            }
                        },
                    });

                    currentY = (doc as any).lastAutoTable.finalY + 3.5;

                    // ── 5. Findings & Remarks ──
                    autoTable(doc, {
                        startY: currentY,
                        margin: { left: margin, right: margin },
                        head: [[{ content: "FINDINGS & REMARKS", colSpan: 1, styles: { halign: "left", fillColor: hdrFill, textColor: hdrText, fontSize: 7.5, fontStyle: "bold", lineWidth: 0.1, lineColor: colors.border } }]],
                        body: [[{ content: findingsText || "—" }]],
                        theme: "grid",
                        styles: {
                            fontSize: 7,
                            cellPadding: 3,
                            textColor: colors.text,
                            lineColor: colors.border,
                            valign: "top",
                            lineWidth: 0.1,
                        },
                        didParseCell: (data) => {
                            if (data.section === "body") {
                                applyRecordCellStyling(data.cell, r, isPF);
                            }
                        },
                    });
                    
                    currentY = (doc as any).lastAutoTable.finalY + 6; // extra space between records

                    // Handle page break for multiple records manually if near end
                    if (rIdx < qidRecords.length - 1 && currentY > pageHeight - 60) {
                        drawPageFooter(doc, pageNum);
                        doc.addPage();
                        pageNum++;
                        drawPageHeader(doc, pageNum);
                        currentY = margin + HEADER_H + 5;
                    }
                }

                // Signatures at the end of the page for this QID
                if (config.showSignatures !== false) {
                    const sigH = 20;
                    const sigW = contentWidth / 3;
                    
                    if (currentY + sigH > pageHeight - 15) {
                        drawPageFooter(doc, pageNum);
                        doc.addPage();
                        pageNum++;
                        drawPageHeader(doc, pageNum);
                        currentY = margin + HEADER_H + 5;
                    }

                    const sigY = pageHeight - 35; 

                    const drawSig = (label: string, lx: number, person?: { name?: string; date?: string }) => {
                        doc.setDrawColor(...colors.navy); doc.setLineWidth(0.1);
                        doc.rect(lx, sigY, sigW - 4, 18);
                        if (!isPF) {
                            doc.setFillColor(...colors.navy);
                            doc.rect(lx, sigY, sigW - 4, 4.5, "F");
                            doc.setTextColor(255);
                        } else {
                            doc.setTextColor(...colors.navy);
                        }
                        doc.setFontSize(7); doc.setFont("helvetica", "bold");
                        doc.text(label, lx + 2, sigY + 3.5);
                        doc.setTextColor(...colors.text); doc.setFont("helvetica", "normal"); doc.setFontSize(6.5);
                        doc.text("Name:", lx + 2, sigY + 10);
                        if (person?.name) doc.text(person.name, lx + 14, sigY + 10);
                        doc.text("Date:", lx + 2, sigY + 13.5);
                        if (person?.date) doc.text(formatPdfDate(person.date), lx + 14, sigY + 13.5);
                        doc.text("Signature:", lx + 2, sigY + 17);
                    };

                    drawSig("PREPARED BY", margin, config?.preparedBy);
                    drawSig("REVIEWED BY", margin + sigW, config?.reviewedBy);
                    drawSig("APPROVED BY", margin + (sigW * 2), config?.approvedBy);
                }

                drawPageFooter(doc, pageNum);
            }
        }

        applyWatermarkAndSignaturesGlobal(doc, config);
        if (config.returnBlob) return doc.output("blob");
        doc.save(`Diving_BSINS_Report_${(config?.reportNoPrefix || headerData?.sowReportNo) || "NOSO"}_${format(new Date(), "yyyyMMdd")}.pdf`);
    } catch (err) {
        console.error("[Diving BSINS Report] Error:", err);
        throw err;
    }
};
