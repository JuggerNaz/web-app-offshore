import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { format } from "date-fns";
import {
    loadLogoWithTransparency,
    applyWatermarkAndSignaturesGlobal,
    formatPdfDate,
    normalizeReportRecords,
    getInspectionDateRange,
    formatReportFindingText,
    applyRecordCellStyling,
    REPORT_FOOTER_APP_TEXT,
    draw3SectionHeader,
    drawStandardContextRow,
} from "./shared-logo";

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
 * Diving Scour Inspection (SCOUR) Report Generator (Portrait)
 */
export const generateDivingScourReport = async (
    records: any[],
    headerData: any,
    companySettings: CompanySettings,
    config: ReportConfig
): Promise<Blob | void | null> => {
    records = normalizeReportRecords(records);
    const isBlank = !!config.isBlankReport;
    if (!isBlank && (!records || records.length === 0)) {
        return null;
    }

    try {
        const doc = new jsPDF({ orientation: "portrait" });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const margin = 10;
        const contentWidth = pageWidth - margin * 2;
        const isPF = !!config.printFriendly;

        const colors = {
            navy: [7, 78, 136] as [number, number, number],
            border: [203, 213, 225] as [number, number, number],
            text: [30, 41, 59] as [number, number, number],
        };

        let companyLogo: any = null;
        let contractorLogo: any = null;
        if (companySettings.logo_url) {
            try { companyLogo = await loadLogoWithTransparency(companySettings.logo_url); } catch (_) {}
        }
        if (headerData.contractorLogoUrl) {
            try { contractorLogo = await loadLogoWithTransparency(headerData.contractorLogoUrl); } catch (_) {}
        }

        const dateRangeStr = getInspectionDateRange(records, headerData, config);
        const headerH = 25;

        const drawHeader = (d: jsPDF, extraTitleInfo?: string) => {
            draw3SectionHeader(d, {
                reportTitle: extraTitleInfo
                    ? `Scour Inspection Report (Diving) - ${extraTitleInfo}`
                    : "Scour Inspection Report (Diving)",
                reportNo: (config?.reportNoPrefix || headerData?.sowReportNo) || "N/A",
                structureName: headerData.platformName
                    ? `${headerData.platformName}${headerData.jobpackName ? ` - ${headerData.jobpackName}` : ""}`
                    : headerData.jobpackName,
                companySettings,
                config,
                headerData,
                contractorLogoData: contractorLogo,
                clientLogoData: companyLogo,
                isPrintFriendly: isPF,
                margin,
                headerY: 7,
                headerH,
            });
        };

        const drawContext = (d: jsPDF, y: number) => {
            return drawStandardContextRow(
                d,
                y,
                {
                    structure: headerData.platformName,
                    vessel: headerData.vessel,
                    jobpack: headerData.jobpackName,
                    dateRange: dateRangeStr,
                },
                isPF,
                margin
            );
        };

        drawHeader(doc);
        const startY = drawContext(doc, margin + headerH + 2);

        const sortedRecords = isBlank
            ? []
            : [...records].sort((a, b) => {
                  const elevA = parseFloat(a.elevation ?? a.verification_depth ?? a.inspection_data?.verification_depth ?? 0) || 0;
                  const elevB = parseFloat(b.elevation ?? b.verification_depth ?? b.inspection_data?.verification_depth ?? 0) || 0;
                  if (elevB !== elevA) return elevB - elevA;
                  const qidA = String(a.structure_components?.q_id || a.q_id || a.component_qid || "");
                  const qidB = String(b.structure_components?.q_id || b.q_id || b.component_qid || "");
                  return qidA.localeCompare(qidB, undefined, { numeric: true, sensitivity: "base" });
              });

        const tableBody = isBlank
            ? Array.from({ length: 14 }, (_, i) => [String(i + 1), "", "", "", "", "", "", "", "", ""])
            : sortedRecords.map((r, idx) => {
                  const qid = r.structure_components?.q_id || r.component?.q_id || r.q_id || r.component_qid || "N/A";
                  const elevRaw =
                      r.elevation ??
                      r.verification_depth ??
                      r.inspection_data?.verification_depth ??
                      r.inspection_data?.elevation ??
                      r.structure_components?.metadata?.elevation ??
                      null;
                  const elevVal =
                      elevRaw != null && !isNaN(parseFloat(elevRaw))
                          ? `${parseFloat(elevRaw).toFixed(2)} m`
                          : elevRaw
                            ? `${elevRaw}`
                            : "—";

                  const diveNo =
                      r.insp_dive_jobs?.job_no ||
                      r.insp_dive_jobs?.name ||
                      r.insp_rov_jobs?.job_no ||
                      r.insp_rov_jobs?.name ||
                      r.dive_job_id ||
                      r.rov_job_id ||
                      r.inspection_data?.dive_no ||
                      "N/A";

                  const rd = r.inspection_data || {};
                  const locationStr = rd.scour_location || "—";

                  const rawBurial = rd.Burial_percent ?? rd.burial_percent ?? rd.burial;
                  const burialNum = parseFloat(String(rawBurial ?? "").replace(/[^0-9.-]/g, ""));
                  const hasBurial = !isNaN(burialNum) && burialNum > 0;

                  const rawDepth = rd.scour_depth ?? rd.scourDepth ?? rd.depth;
                  const hasDepth =
                      rawDepth !== undefined &&
                      rawDepth !== null &&
                      String(rawDepth).trim() !== "" &&
                      String(rawDepth).trim() !== "-" &&
                      String(rawDepth).trim() !== "—";

                  let depthDisplay = "—";
                  if (hasDepth) {
                      const s = String(rawDepth).trim();
                      depthDisplay = s.toLowerCase().includes("mm") || s.toLowerCase().includes("m") ? s : `${s} mm`;
                  } else if (hasBurial) {
                      depthDisplay = "0 mm";
                  }

                  const burialDisplay =
                      rawBurial !== undefined &&
                      rawBurial !== null &&
                      String(rawBurial).trim() !== "" &&
                      String(rawBurial).trim() !== "-" &&
                      String(rawBurial).trim() !== "—"
                          ? String(rawBurial).includes("%")
                              ? String(rawBurial).trim()
                              : `${rawBurial}%`
                          : "—";

                  const isExposed =
                      rd.Exposed_pile === "Yes" ||
                      rd.Exposed_pile === true ||
                      rd.Exposed_pile === 1 ||
                      rd.exposed_pile === "Yes" ||
                      rd.exposed_pile === true;
                  const exposedDisplay = isExposed ? "Yes" : "No";

                  const primaryCp = rd.cp_rdg ?? rd.cp_reading_mv ?? rd.cp ?? "";
                  const rawAddCp: any[] = Array.isArray(rd.cp_rdg_additional)
                      ? rd.cp_rdg_additional
                      : Array.isArray(rd.cp_additional)
                        ? rd.cp_additional
                        : Array.isArray(rd.cp_readings)
                          ? rd.cp_readings
                          : [];
                  const additionalCps = rawAddCp
                      .map((a: any) =>
                          typeof a === "object" && a !== null ? (a.reading ?? a.cp_rdg ?? a.value ?? "") : a
                      )
                      .filter(
                          (val: any) =>
                              val !== "" &&
                              val !== null &&
                              val !== undefined &&
                              String(val).trim() !== "-" &&
                              String(val).trim() !== "—"
                      );
                  const cpList = [primaryCp, ...additionalCps].filter(
                      (val: any) =>
                          val !== "" &&
                          val !== null &&
                          val !== undefined &&
                          String(val).trim() !== "-" &&
                          String(val).trim() !== "—"
                  );
                  const cpDisplay =
                      cpList.length > 0
                          ? cpList
                                .map((val: any) => {
                                    const s = String(val).trim();
                                    return s.toLowerCase().includes("mv") ? s : `${s} mV`;
                                })
                                .join("\n")
                          : "—";

                  const baseFinding = [r.description?.trim(), rd.comments?.trim()].filter(Boolean).join("\n");
                  const findings = formatReportFindingText(r, baseFinding);

                  return [
                      String(idx + 1),
                      qid,
                      elevVal,
                      String(diveNo),
                      locationStr,
                      depthDisplay,
                      burialDisplay,
                      exposedDisplay,
                      cpDisplay,
                      findings,
                  ];
              });

        autoTable(doc, {
            startY,
            margin: {
                left: margin,
                right: margin,
                top: margin + headerH + 4,
                bottom: config.showSignatures !== false ? 36 : 14,
            },
            head: [
                [
                    "No.",
                    "Component QID",
                    "Elevation (m)",
                    "Dive No.",
                    "Location",
                    "Scour Depth",
                    "Burial %",
                    "Exposed Pile",
                    "CP Reading",
                    "Findings",
                ],
            ],
            body: tableBody,
            theme: "grid",
            headStyles: {
                fillColor: isPF ? [255, 255, 255] : colors.navy,
                textColor: isPF ? colors.navy : [255, 255, 255],
                fontSize: 6.5,
                fontStyle: "bold",
                halign: "center",
                valign: "middle",
                minCellHeight: 8,
                lineColor: colors.border,
                lineWidth: 0.1,
            },
            styles: {
                fontSize: 6.5,
                cellPadding: 1.5,
                textColor: colors.text,
                lineColor: colors.border,
                overflow: "linebreak",
                minCellHeight: isBlank ? 8 : 6,
                lineWidth: 0.1,
            },
            columnStyles: {
                0: { cellWidth: 9, halign: "center" },
                1: { cellWidth: 24 },
                2: { cellWidth: 15, halign: "center" },
                3: { cellWidth: 16, halign: "center" },
                4: { cellWidth: 18, halign: "center" },
                5: { cellWidth: 15, halign: "center" },
                6: { cellWidth: 13, halign: "center" },
                7: { cellWidth: 13, halign: "center" },
                8: { cellWidth: 18, halign: "center" },
                9: { cellWidth: "auto" },
            },
            didDrawPage: (data) => {
                if (data.pageNumber > 1) drawHeader(doc);
            },
            didParseCell: (data) => {
                if (isBlank || data.section !== "body") return;
                const r = sortedRecords[data.row.index];
                if (!r) return;
                applyRecordCellStyling(data.cell, r, isPF);
            },
        });

        const sigY = pageHeight - 34;
        if (config.showSignatures !== false) {
            const sigW = contentWidth / 3;
            const drawSig = (label: string, lx: number, person?: { name?: string; date?: string }) => {
                doc.setDrawColor(...colors.navy);
                doc.setLineWidth(0.1);
                doc.rect(lx, sigY, sigW - 4, 18);
                if (!isPF) {
                    doc.setFillColor(...colors.navy);
                    doc.rect(lx, sigY, sigW - 4, 4.5, "F");
                    doc.setTextColor(255);
                } else {
                    doc.setTextColor(...colors.navy);
                }
                doc.setFontSize(7);
                doc.setFont("helvetica", "bold");
                doc.text(label, lx + 2, sigY + 3.5);
                doc.setTextColor(...colors.text);
                doc.setFont("helvetica", "normal");
                doc.setFontSize(6.5);
                doc.text("Name:", lx + 2, sigY + 9);
                if (person?.name) doc.text(person.name, lx + 16, sigY + 9);
                doc.text("Date:", lx + 2, sigY + 13);
                if (person?.date) doc.text(formatPdfDate(person.date), lx + 16, sigY + 13);
                doc.text("Signature:", lx + 2, sigY + 17);
            };
            drawSig("PREPARED BY", margin, config?.preparedBy);
            drawSig("REVIEWED BY", margin + sigW, config?.reviewedBy);
            drawSig("APPROVED BY", margin + sigW * 2, config?.approvedBy);
        }

        const totalPages = doc.getNumberOfPages();
        for (let j = 1; j <= totalPages; j++) {
            doc.setPage(j);
            const footerY = pageHeight - 6;
            doc.setDrawColor(...colors.border);
            doc.setLineWidth(0.1);
            doc.line(margin, footerY - 3, pageWidth - margin, footerY - 3);
            doc.setFontSize(7);
            doc.setTextColor(150, 150, 150);
            doc.setFont("helvetica", "normal");
            doc.text(REPORT_FOOTER_APP_TEXT, margin, footerY);
            if (config.showPageNumbers !== false) {
                doc.text(`Page ${j} of ${totalPages}`, pageWidth - margin, footerY, { align: "right" });
            }
        }

        applyWatermarkAndSignaturesGlobal(doc, { ...config, sigY });

        if (config.returnBlob) return doc.output("blob");
        const reportNo = (config?.reportNoPrefix || headerData?.sowReportNo) || "SCOUR";
        doc.save(`Diving_Scour_Inspection_Report_${reportNo}_${format(new Date(), "yyyyMMdd")}.pdf`);
        return;
    } catch (e) {
        console.error("Diving SCOUR Report Error", e);
        throw e;
    }
};
