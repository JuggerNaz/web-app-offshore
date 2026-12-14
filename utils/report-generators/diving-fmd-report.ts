import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { format, min, max } from "date-fns";
import { loadLogoWithTransparency, drawLogo, applyWatermarkAndSignaturesGlobal, formatPdfDate, normalizeReportRecords, getInspectionDateRange, formatReportFindingText, applyRecordCellStyling, REPORT_FOOTER_APP_TEXT, draw3SectionHeader, drawStandardContextRow } from "./shared-logo";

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
    showSignatures?: boolean;
    showPageNumbers?: boolean;
    watermarkText?: string;
    isBlankReport?: boolean;
}

/**
 * Flooded Member Inspection Diving (FMD) Summary Report Generator
 */
export const generateDivingFMDReport = async (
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
        const contentWidth = pageWidth - (margin * 2);

        const colors = {
            navy: [7, 78, 136] as [number, number, number],
            teal: [20, 184, 166] as [number, number, number],
            lightGray: [248, 250, 252] as [number, number, number],
            border: [203, 213, 225] as [number, number, number],
            darkBorder: [148, 163, 184] as [number, number, number],
            text: [30, 41, 59] as [number, number, number],
            anomaly: [220, 38, 38] as [number, number, number],
            rectified: [22, 163, 74] as [number, number, number],
        };

        // --- 1. Logos Preparation ---
        let companyLogo: any = null;
        let contractorLogo: any = null;
        if (companySettings.logo_url) {
            try { companyLogo = await loadLogoWithTransparency(companySettings.logo_url); } catch (_) {}
        }
        if (headerData.contractorLogoUrl) {
            try { contractorLogo = await loadLogoWithTransparency(headerData.contractorLogoUrl); } catch (_) {}
        }

        // --- 2. Calculate Date Range ---
        const dateRangeStr = getInspectionDateRange(records, headerData, config);

        const headerH = 25;
        const drawHeader = (d: jsPDF, extraTitleInfo?: string) => {
            draw3SectionHeader(d, {
                reportTitle: extraTitleInfo ? `Flooded Member Inspection Report (Diving) - ${extraTitleInfo}` : "Flooded Member Inspection Report (Diving)",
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

        const drawContext = (d: jsPDF, y: number) => {
            return drawStandardContextRow(d, y, {
                structure: headerData.platformName,
                vessel: headerData.vessel,
                jobpack: headerData.jobpackName,
                dateRange: dateRangeStr,
            }, config.printFriendly, margin);
        };

        drawHeader(doc);
        const startY = drawContext(doc, margin + headerH + 2);
        const isPF = config.printFriendly;

        // Sort all records by elevation top to bottom (descending order)
        const sortedRecords = [...records].sort((a, b) => {
            const elevA = parseFloat(a.elevation || a.verification_depth || a.inspection_data?.verification_depth || 0) || 0;
            const elevB = parseFloat(b.elevation || b.verification_depth || b.inspection_data?.verification_depth || 0) || 0;
            return elevB - elevA;
        });

        autoTable(doc, {
            startY: startY,
            margin: { left: margin, right: margin, top: margin + headerH + 6, bottom: 20 },
            head: [
                ['No.', 'QID', 'Elevation (m)', 'Dive No.', 'Member Status', 'Findings']
            ],
            body: sortedRecords.map((r, idx) => {
                const itemNo = idx + 1;
                const qid = r.structure_components?.q_id || r.q_id || r.component_qid || 'N/A';
                
                const elevRaw = r.elevation ?? r.verification_depth ?? r.inspection_data?.verification_depth ?? r.inspection_data?.elevation ?? null;
                const elevVal = elevRaw != null && !isNaN(parseFloat(elevRaw)) ? `${parseFloat(elevRaw).toFixed(2)} m` : (elevRaw ? `${elevRaw} m` : 'N/A');

                const diveNo = r.insp_dive_jobs?.job_no || r.insp_dive_jobs?.name || 
                               r.insp_rov_jobs?.job_no || r.insp_rov_jobs?.name || 
                               r.dive_job_id || r.rov_job_id || r.inspection_data?.dive_no || 'N/A';

                const data = r.inspection_data || {};

                // Member Status resolution (supports member_status and legacy flooded/grout booleans)
                const isFlooded = data.flooded === true || data.flooded === 'true' || String(data.flooded || '').toLowerCase() === 'yes' || data.is_flooded === true;
                const isGrouted = data.grout === true || data.grout === 'true' || String(data.grout || '').toLowerCase() === 'yes' || data.grouted === true || data.grouted === 'true' || String(data.grouted || '').toLowerCase() === 'yes';

                let memberStatusStr = data.member_status ? String(data.member_status).trim() : '';
                if (!memberStatusStr) {
                    if (isFlooded) {
                        memberStatusStr = 'Flooded';
                    } else if (isGrouted) {
                        memberStatusStr = 'Grouted';
                    } else if (data.flooded !== undefined || data.grout !== undefined || data.grouted !== undefined) {
                        memberStatusStr = 'Dry';
                    } else {
                        memberStatusStr = 'N/A';
                    }
                }

                // Anomaly & Rectified details
                const linkedAnom = r.insp_anomalies && r.insp_anomalies.length > 0 ? r.insp_anomalies[0] : null;
                const isAnomaly = r.has_anomaly || !!linkedAnom || (r.description && r.description.toLowerCase().includes('anomaly'));
                const isRectified = linkedAnom ? linkedAnom.is_rectified : (r.rectified || (r.description && r.description.toLowerCase().includes('rectified')));
                const anomRef = linkedAnom?.anomaly_ref_no || r.anomaly_ref_no || '';
                const rectRem = linkedAnom?.rectified_remarks || r.rectified_comments || r.rectified_remarks || '';

                const baseFinding = (r.description && String(r.description).trim() !== '' && String(r.description).trim().toUpperCase() !== 'N/A') ? String(r.description).trim() : (data.remarks && String(data.remarks).trim() !== '' ? String(data.remarks).trim() : "");
                const findings = formatReportFindingText(r, baseFinding);

                return [
                    String(itemNo),
                    qid,
                    elevVal,
                    diveNo,
                    memberStatusStr,
                    findings
                ];
            }),
            theme: 'grid',
            headStyles: { 
                fillColor: config?.printFriendly ? [255, 255, 255] : colors.navy, 
                textColor: config?.printFriendly ? colors.navy : 255, 
                fontSize: 8, 
                fontStyle: 'bold', 
                halign: 'center',
                lineWidth: 0.3,
                lineColor: colors.border
            },
            styles: { 
                fontSize: 7.5, 
                cellPadding: 2.5, 
                textColor: colors.text, 
                lineColor: colors.border,
                lineWidth: 0.2
            },
            tableLineWidth: 0.1,
            tableLineColor: colors.darkBorder,
            didParseCell: (data) => {
                if (data.section !== "body") return;
                const r = sortedRecords[data.row.index];
                applyRecordCellStyling(data.cell, r, isPF);
            },
            columnStyles: {
                0: { cellWidth: 16, halign: 'center' },
                1: { cellWidth: 28, fontStyle: 'bold', halign: 'left' },
                2: { cellWidth: 22, halign: 'center' },
                3: { cellWidth: 22, halign: 'center' },
                4: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
                5: { cellWidth: 'auto', halign: 'left' }
            },
            didDrawPage: (data) => {
                if (data.pageNumber > 1) drawHeader(doc);

                // Bottom page footer bar
                doc.setFontSize(6.5); doc.setFont("helvetica", "normal");
                doc.setTextColor(...colors.text);
                doc.setDrawColor(...colors.darkBorder); doc.setLineWidth(0.2);
                doc.line(margin, pageHeight - 9, margin + contentWidth, pageHeight - 9);
                doc.text(
                    REPORT_FOOTER_APP_TEXT,
                    margin, pageHeight - 6
                );
                if (config.showPageNumbers !== false) {
                    doc.text(`Page ${data.pageNumber}`, margin + contentWidth, pageHeight - 6, { align: "right" });
                }
            }
        });

        // --- 4. Signatures Block ---
        const finalY = (doc as any).lastAutoTable?.finalY ?? (margin + 40);
        if (config.showSignatures !== false) {
            let sigY = pageHeight - 38;
            if (finalY > sigY - 10) {
                doc.addPage();
                drawHeader(doc);
                sigY = pageHeight - 38;
            }
            const sigW = contentWidth / 3;
            const drawSig = (label: string, lx: number, person?: { name?: string; date?: string }) => {
                doc.setDrawColor(...colors.navy); doc.setLineWidth(0.2);
                doc.rect(lx, sigY, sigW - 4, 18);
                if (!config.printFriendly) {
                    doc.setFillColor(...colors.navy);
                    doc.rect(lx, sigY, sigW - 4, 4.5, "FD");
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

        // --- 5. Apply Watermark & Signatures ---
        applyWatermarkAndSignaturesGlobal(doc, config);

        if (config.returnBlob) return doc.output("blob");

        doc.save(`Diving_FMD_Report_${(config?.reportNoPrefix || headerData?.sowReportNo) || 'Report'}_${format(new Date(), 'yyyyMMdd')}.pdf`);
        return;

    } catch (e) {
        console.error("Diving FMD Report Generation Error:", e);
        throw e;
    }
};
