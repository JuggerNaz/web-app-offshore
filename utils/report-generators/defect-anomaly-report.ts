


import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { createClient } from "@/utils/supabase/client";
import { loadLogoWithTransparency, drawLogo, draw3SectionHeader, applyWatermarkAndSignaturesGlobal , formatPdfDate, normalizeReportRecords , applyRecordCellStyling, formatReportFindingText , REPORT_FOOTER_APP_TEXT, extractRecordTapeNo, toProperCase, resolveOilFieldDescription } from "./shared-logo";

export interface CompanySettings {
    company_name: string;
    logo_url?: string;
    departmentName?: string;
    [key: string]: any;
}

export interface ReportConfig {
    reportNoPrefix?: string;
    reportYear: string;
    preparedBy: { name: string; date: string; position?: string };
    reviewedBy?: { name: string; date: string; position?: string };
    approvedBy?: { name: string; date: string; position?: string };
    watermark?: { enabled: boolean; text: string; transparency: number };
    showContractorLogo: boolean;
    showPageNumbers: boolean;
    returnBlob?: boolean;
    inspectionId?: number;
    anomalyId?: number;
    printFriendly?: boolean;
    prefix?: string;
    isFindingsReport?: boolean;
    showSignatures?: boolean;
    /** Adds the 3D Face View + 3D Framing Plan (as in the Debris Location report) to each anomaly page */
    show3DViews?: boolean;
    structureId?: string | number;
    jobPackId?: string | number;
    [key: string]: any;
}

interface LoadedImageData {
    data: string;
    width: number;
    height: number;
    aspect: number;
}

const reportImageCache = new Map<string, LoadedImageData>();

const loadImage = async (url: string): Promise<LoadedImageData | null> => {
    if (!url || typeof url !== 'string' || !url.trim()) return null;

    if (reportImageCache.has(url)) {
        return reportImageCache.get(url)!;
    }

    // Helper using standard Image element with generous timeout and robust fallback
    const tryLoadViaImage = (src: string): Promise<LoadedImageData | null> => {
        return new Promise((resolve) => {
            const img = new Image();
            if (!src.startsWith("data:")) {
                img.crossOrigin = "Anonymous";
            }
            const timeout = setTimeout(() => {
                img.onload = null;
                img.onerror = null;
                // If it's a data: URI and timed out on canvas, we can still resolve it with defaults!
                if (src.startsWith("data:")) {
                    resolve({ data: src, width: 800, height: 600, aspect: 1.333 });
                } else {
                    resolve(null);
                }
            }, 25000);

            img.onload = () => {
                clearTimeout(timeout);
                const w = img.naturalWidth || img.width || 800;
                const h = img.naturalHeight || img.height || 600;
                const aspect = h > 0 ? w / h : 1.333;

                try {
                    const origW = img.naturalWidth || img.width || 800;
                    const origH = img.naturalHeight || img.height || 600;
                    const aspect = origH > 0 ? origW / origH : 1.333;

                    // Bound dimensions to max 1000x750 for PDF rendering to avoid bloating memory
                    const MAX_WIDTH = 1000;
                    const MAX_HEIGHT = 750;
                    let targetW = origW;
                    let targetH = origH;
                    if (targetW > MAX_WIDTH || targetH > MAX_HEIGHT) {
                        const scale = Math.min(MAX_WIDTH / targetW, MAX_HEIGHT / targetH);
                        targetW = Math.max(1, Math.round(targetW * scale));
                        targetH = Math.max(1, Math.round(targetH * scale));
                    }

                    const canvas = document.createElement("canvas");
                    canvas.width = targetW;
                    canvas.height = targetH;
                    const ctx = canvas.getContext("2d");
                    if (ctx) {
                        ctx.imageSmoothingEnabled = true;
                        ctx.imageSmoothingQuality = "medium";
                        ctx.drawImage(img, 0, 0, targetW, targetH);
                        const optimizedData = canvas.toDataURL("image/jpeg", 0.78);
                        canvas.width = 0;
                        canvas.height = 0;
                        resolve({
                            data: optimizedData,
                            width: targetW,
                            height: targetH,
                            aspect
                        });
                        return;
                    }
                } catch {
                    // Canvas tainted or out of memory - fallback to original src
                }
                resolve({
                    data: src,
                    width: w,
                    height: h,
                    aspect
                });
            };

            img.onerror = () => {
                clearTimeout(timeout);
                if (src.startsWith("data:")) {
                    resolve({ data: src, width: 800, height: 600, aspect: 1.333 });
                } else {
                    resolve(null);
                }
            };

            img.src = src;
        });
    };

    // 1. Direct Data URI
    if (url.startsWith("data:")) {
        const directRes = await tryLoadViaImage(url);
        if (directRes) {
            reportImageCache.set(url, directRes);
            return directRes;
        }
    }

    // 2. Fetch as Blob and convert to Data URL (fastest for API endpoints, avoids canvas taint & CORS issues)
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        const response = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (response.ok) {
            const blob = await response.blob();
            const dataUrl = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });
            if (dataUrl) {
                const res = await tryLoadViaImage(dataUrl);
                if (res) {
                    reportImageCache.set(url, res);
                    return res;
                }
                const fallbackData: LoadedImageData = { data: dataUrl, width: 800, height: 600, aspect: 1.333 };
                reportImageCache.set(url, fallbackData);
                return fallbackData;
            }
        }
    } catch (err) {
        console.warn(`[DefectAnomalyReport] Fetch failed for ${url}:`, err);
    }

    // 3. Fallback: Image element direct
    const fallbackRes = await tryLoadViaImage(url);
    if (fallbackRes) {
        reportImageCache.set(url, fallbackRes);
        return fallbackRes;
    }

    return null;
};


export const generateDefectAnomalyReport = async (
    jobPack: any,
    structure: any,
    sowReportNo: string,
    companySettings: CompanySettings,
    config: ReportConfig
) => {
    const supabase = createClient();
    const doc = new jsPDF({ compress: true });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 10;
    const contentWidth = pageWidth - (margin * 2);

    let anomalies: any[] = [];
    try {
        let url = `/api/reports/anomaly-report?`;

        // If specific anomaly ID or inspection ID is requested, PRIORITIZE it and ignore broader filters 
        // to print strictly that single anomaly record!
        if (config.anomalyId) {
            url += `anomaly_id=${config.anomalyId}&`;
        } else if (config.inspectionId) {
            url += `inspection_id=${config.inspectionId}&`;
        } else {
            if (jobPack?.id && jobPack.id !== "0") url += `jobpack_id=${jobPack.id}&`;
            if (sowReportNo && sowReportNo !== "all" && sowReportNo !== "ALL" && sowReportNo !== "N/A") {
                url += `sow_report_no=${encodeURIComponent(sowReportNo)}&`;
            }
            // Use id OR str_id OR plat_id to ensure the structure filter is never silently omitted
            const structureIdVal = structure?.id || structure?.str_id || structure?.plat_id || (structure as any)?.structure_id || config?.structureId;
            if (structureIdVal && String(structureIdVal) !== "0") url += `structure_id=${structureIdVal}&`;
            if (config.prefix) url += `prefix=${config.prefix}&`;
            url += `_t=${Date.now()}&`;
        }

        const res = await fetch(url, { cache: "no-store" });
        const json = await res.json();
        if (json.data && json.data.length > 0) {
            anomalies = json.data;
        } else {
            console.warn("No anomaly records returned from API for query:", url);
        }
    } catch (e) {
        console.error("Error fetching anomaly data", e);
    }

    // Sort anomalies naturally by defect reference number
    if (anomalies && anomalies.length > 0) {
        anomalies.sort((a, b) => {
            const refA = (a.display_ref_no || a.anomaly_ref_no || a.ref_no || "").toString().trim();
            const refB = (b.display_ref_no || b.anomaly_ref_no || b.ref_no || "").toString().trim();
            if (refA && refB) {
                return refA.localeCompare(refB, undefined, { numeric: true, sensitivity: "base" });
            }
            return refA ? -1 : (refB ? 1 : 0);
        });
    }

    // Load Client Logo (Right Side)
    // Use the dedicated logo endpoint which reads logo_path directly from DB
    // and serves the binary - avoids all CORS/URL-parsing issues with canvas.
    let clientLogo: any = null;
    try {
        // Primary: clean dedicated endpoint (same-origin, no CORS, no URL parsing needed)
        const primaryLogo = await loadLogoWithTransparency("/api/company-settings/logo");
        if (primaryLogo) {
            clientLogo = primaryLogo;
        } else if (companySettings.logo_url) {
            // Fallback 1: proxy through attachment download API
            const logoUrl = companySettings.logo_url;
            const proxyUrl = `/api/attachment/download?path=${encodeURIComponent(logoUrl)}&bucket=company-assets`;
            const proxiedLogo = await loadLogoWithTransparency(proxyUrl);
            if (proxiedLogo) {
                clientLogo = proxiedLogo;
            } else {
                // Fallback 2: try direct URL (may work if CORS is configured on Supabase)
                clientLogo = await loadLogoWithTransparency(logoUrl);
            }
        }
    } catch (e) {
        console.warn("Failed to load company logo:", e);
    }

    // Load Contractor Logo (Left Side)
    let contractorLogo: any = null;
    let contractorName = "";

    if (config.showContractorLogo) {
        // 1. Try to get from View Data Details first (Efficient)
        if (anomalies.length > 0) {
            const first = anomalies[0];
            if (first.contractor_name) contractorName = first.contractor_name;

            if (first.logo_url) {
                try {
                    const loaded = await loadLogoWithTransparency(first.logo_url);
                    if (loaded) contractorLogo = loaded;
                } catch (e) {
                    console.warn("Failed to load logo from view url", e);
                }
            }
        }

        // 2. Fallback: Fetch manually if missing (e.g. no anomalies or view missing data)
        if (!contractorName || !contractorLogo) {
            // Ensure JobPack metadata is available (fetch if missing)
            if (!jobPack.metadata || !jobPack.metadata.contrac) {
                if (jobPack.id) {
                    try {
                        const { data: jpData } = await supabase.from('jobpack').select('metadata').eq('id', jobPack.id).single();
                        if (jpData) {
                            if (!jobPack.metadata) jobPack.metadata = {};
                            jobPack.metadata = { ...jobPack.metadata, ...jpData.metadata };
                        }
                    } catch (e) { console.error("Error fetching jobpack metadata", e); }
                }
            }

            // 'contrac' in metadata usually holds the library ID
            // Fallback to 'contractor_ref' from view if 'contrac' missing
            const contractorId = jobPack.metadata?.contrac ||
                (anomalies.length > 0 ? (anomalies[0].contractor_id || anomalies[0].contractor_ref) : null);

            if (contractorId) {
                try {
                    // Fetch logo_url and description (name) from u_lib_list
                    const cid = String(contractorId);
                    const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cid);

                    let query = supabase
                        .from('u_lib_list')
                        .select('logo_url, lib_desc')
                        .eq('lib_code', 'CONTR_NAM');

                    if (isUUID) {
                        query = query.or(`id.eq.${cid},lib_id.eq.${cid}`);
                    } else {
                        // For non-UUIDs (like 'AMSB'), query lib_id only to avoid type errors on 'id' column
                        query = query.eq('lib_id', cid);
                    }

                    const { data } = await query.maybeSingle();

                    if (data) {
                        if (data.logo_url && !contractorLogo) contractorLogo = await loadLogoWithTransparency(data.logo_url);
                        if (data.lib_desc && !contractorName) contractorName = data.lib_desc;
                    }
                } catch (e) {
                    console.error("Error fetching contractor logo", e);
                }
            }
        }
    }

    // Header Dimensions
    const headerH = 25;
    const isPrintFriendly = config.printFriendly === true;

    const drawHeader = (doc: jsPDF) => {
        const reportTitle = config.isFindingsReport ? "Findings Report" : "Anomaly Report";
        const reportNoDisplay = sowReportNo || (anomalies.length > 0 ? anomalies[0].sow_report_no : null) || (jobPack?.metadata && jobPack?.metadata?.report_no) || (config as any)?.reportNoPrefix || (config as any)?.headerData?.sowReportNo || "N/A";
        const structName = structure?.str_name ? `${structure.str_name}${structure.title ? ` - ${structure.title}` : ''}` : jobPack?.name;

        draw3SectionHeader(doc, {
            reportTitle,
            reportNo: reportNoDisplay,
            structureName: structName,
            companySettings,
            config,
            contractorLogoData: contractorLogo,
            clientLogoData: clientLogo,
            isPrintFriendly,
            margin: 10,
            headerY: 7,
            headerH: 25,
            orientation: "portrait"
        });
    };

    if (anomalies.length === 0) {
        if ((config as any).isBlankReport) {
            anomalies = [{
                priority: "PRIORITY 2",
                display_ref_no: "",
                field_name: "",
                structure_name: "",
                sow_report_no: config.reportNoPrefix || "",
                inspection_date: null,
                tape_no: "",
                video_ref: "",
                diver_name: "",
                rov_machine: "",
                rov_name: "",
                dive_no: "",
                deployment_no: "",
                supervisor: "",
                rov_supervisor: "",
                dive_supervisor: "",
                report_coordinator: "",
                rep_cord: "",
                component_qid: "",
                elevation: "",
                description: "",
                findings: "",
                rectified_remarks: "",
                rectified: false
            }];
        } else {
            console.warn("No defect / anomaly records found to generate report.");
            if (typeof window !== "undefined" && !config.returnBlob) {
                alert(config.isFindingsReport ? "No findings found to generate report." : "No defect / anomaly records found to generate report.");
            }
            return null;
        }
    }

    // Filter out completely invalid or empty ghost records
    if (!config.isBlankReport) {
        anomalies = anomalies.filter(a => a && (a.anomaly_id || a.id || a.insp_id || a.display_ref_no || a.anomaly_ref_no || a.ref_no || a.description || a.observations || a.findings));
        if (anomalies.length === 0) {
            console.warn("No valid defect / anomaly records found after filtering.");
            if (typeof window !== "undefined" && !config.returnBlob) {
                alert(config.isFindingsReport ? "No findings found to generate report." : "No defect / anomaly records found to generate report.");
            }
            return null;
        }
    }

    let globalPage = 1;
    const labelColWidth = 32;
    const valueColWidth = (contentWidth - (labelColWidth * 2)) / 2;
    const anomalyPageRanges: { start: number; end: number }[] = [];
    const pageNoCellCoordinates: { [anomalyIndex: number]: { x: number; y: number; w: number; h: number } } = {};

    // Optional 3D Face View / Framing Plan section (only loaded when switched on in the report configuration)
    const show3DViews = (config as any).show3DViews === true && !(config as any).isBlankReport;
    const anomaly3D = show3DViews ? await import("./anomaly-3d-views") : null;
    const anomaly3DContexts = new Map<string, Awaited<ReturnType<NonNullable<typeof anomaly3D>["loadAnomaly3DContext"]>>>();

    for (let i = 0; i < anomalies.length; i++) {
        const anomaly = anomalies[i];
        const record = anomaly;

        const anomalyDetails = {
            ...anomaly,
            priority: anomaly.priority,
            display_ref_no: anomaly.display_ref_no,
            description: anomaly.description
        };

        if (i > 0) doc.addPage();

        const startPage = doc.getNumberOfPages();

        drawHeader(doc);

        const priority = anomalyDetails.priority || "Normal";
        let priorityColor: any = [255, 255, 255]; // Default white

        // Check if DB provides a color (e.g. from u_lib_combo ANMLYCLR)
        const dbColor = (record as any).priority_color;
        if (dbColor && typeof dbColor === 'string') {
            // Handle "R,G,B" format (e.g. "255, 0, 0")
            if (dbColor.includes(',')) {
                const parts = dbColor.split(',').map(p => parseInt(p.trim()));
                if (parts.length === 3 && parts.every(n => !isNaN(n))) {
                    priorityColor = parts;
                }
            }
            // Handle Hex
            else if (dbColor.startsWith('#')) {
                priorityColor = dbColor;
            }
            // Handle named colors? (Not standard in RGB array requirement for pdf-autotable unless using hex)
            else {
                priorityColor = dbColor;
            }
        } else {
            // Fallback to hardcoded defaults
            if (priority === 'High' || priority === 'Critical' || priority === 'H') priorityColor = [249, 115, 22]; // Orange
            else if (priority === 'Observation' || priority === 'O') priorityColor = [237, 125, 49];
            else if (priority === 'Medium' || priority === 'M') priorityColor = [253, 224, 71]; // Yellow
        }

        // Determine vessel 
        // If jobpack metadata provides multiple vessels (comma separated), they should be displayed.
        // We prioritize explicit anomaly vessel if present, otherwise jobpack vessel.
        const rawVessel = record.main_vessel || record.dive_vessel || jobPack.metadata?.vessel || "N/A";
        const vessel = rawVessel !== "N/A" ? toProperCase(rawVessel) : "N/A";

        // Field/Install
        const rawField = record.field_name || structure.field_name || structure.pfield || "N/A";
        const field = rawField !== "N/A" ? await resolveOilFieldDescription(rawField) : "N/A";
        const install = record.structure_name || structure.str_name || "N/A";
        const ref = anomalyDetails.display_ref_no || "N/A";
        // Report No resolution
        // Change: Prioritize sowReportNo (passed from workstation context) over record.sow_report_no
        const reportNoDisplay = sowReportNo || record.sow_report_no || (jobPack.metadata && jobPack.metadata.report_no) || "N/A";
        // Format date to show time if needed? Usually just date.
        const inspDate = record.inspection_date ? new Date(record.inspection_date).toLocaleDateString("en-GB") : "N/A";

        // Format video_ref (tape_count_no) as time if it's a number (seconds -> HH:MM:SS)
        let videoRefTime = record.video_ref || "";
        if (videoRefTime && !isNaN(Number(videoRefTime))) {
            const totalSeconds = Number(videoRefTime);
            if (totalSeconds >= 0) {
                const h = Math.floor(totalSeconds / 3600);
                const m = Math.floor((totalSeconds % 3600) / 60);
                const s = Math.floor(totalSeconds % 60);

                const pad = (n: number) => n.toString().padStart(2, '0');
                videoRefTime = `${pad(h)}:${pad(m)}:${pad(s)}`;
            }
        }

        // Display format: TapeNo (Time)
        let recording = extractRecordTapeNo(record, "");
        if (videoRefTime) {
            recording += ` (${videoRefTime})`;
        }
        recording = recording.trim() || "N/A";

        // Diver / ROV Logic
        let rovDiverVal = "N/A";
        let rovDiverLabel = "ROV/Diver:";

        if (record.diver_name) {
            rovDiverVal = record.diver_name;
            rovDiverLabel = "Diver:";
        } else if (record.rov_name || record.rov_machine) {
            // ROV Job: ROV Name and Pilot Name
            const machine = record.rov_machine || "ROV";
            const pilot = record.rov_name || "Unknown";
            rovDiverVal = `${machine} / ${pilot}`; // "ROV Name / Pilot Name"
            rovDiverLabel = "ROV / Pilot:";
        } else if (record.deployment_no) {
            rovDiverVal = record.deployment_no;
            rovDiverLabel = "ROV Dep:";
        }

        const headStylesString = isPrintFriendly
            ? { fillColor: [255, 255, 255], textColor: [7, 78, 136], fontStyle: 'bold', lineWidth: 0.1, lineColor: [200, 200, 200] }
            : { fillColor: [7, 78, 136], textColor: [255, 255, 255], fontStyle: 'bold', lineWidth: 0.1, lineColor: [200, 200, 200] };


        // Component & Elevation Vals
        const isPipeline = (record.str_type || structure?.str_type || structure?.type || "").toString().toUpperCase().includes("PIPE");
        const compLabel = isPipeline ? "Component:" : "Component QID:";
        const compVal = record.component_qid || "";
        let elevVal = "";
        let elevLabel = "Elevation:";

        // Check if DB provides unit or assume meters
        const unit = "m"; // Default unit

        if (record.elevation) {
            const el = Number(record.elevation);
            if (!isNaN(el)) {
                if (el < 0) elevVal = `(-) ${Math.abs(el)}${unit}`;
                else elevVal = `(+) ${el}${unit}`;
            } else {
                elevVal = `${record.elevation}`;
            }
        } else if (record.fp_kp) {
            elevLabel = "KP:";
            elevVal = `${record.fp_kp}`;
        } else {
            elevVal = "N/A";
        }

        const d = (typeof record.inspection_data === "string" ? JSON.parse(record.inspection_data) : record.inspection_data) || {};

        // Dive no.
        const diveNoVal = (
            record.dive_no ||
            record.deployment_no ||
            record.insp_dive_jobs?.dive_no ||
            record.insp_rov_jobs?.deployment_no ||
            d.dive_no ||
            d.DIVE_NO ||
            d.deployment_no ||
            ""
        ).toString().trim() || "N/A";

        // Supervisor: info from anomaly event log; supervisor is same name as rov pilot if not specified
        const supervisorVal = (
            record.supervisor ||
            record.rov_supervisor ||
            record.dive_supervisor ||
            d.supervisor ||
            d.SUPERVISOR ||
            record.rov_name ||
            record.diver_name ||
            d.pilot ||
            d.PILOT ||
            ""
        ).toString().trim() || "N/A";

        // Rep. cord: coordinator name from anomaly event log / job setup
        const repCordVal = (
            record.report_coordinator ||
            record.rep_cord ||
            record.insp_rov_jobs?.report_coordinator ||
            record.insp_dive_jobs?.report_coordinator ||
            d.rep_cord ||
            d.REP_CORD ||
            d.report_coordinator ||
            d.REPORT_COORDINATOR ||
            ""
        ).toString().trim() || "N/A";

        const isRectified = Boolean(record.rectified || anomalyDetails.rectified || anomalyDetails.rectified_remarks);

        autoTable(doc, {
            startY: margin + headerH + 2,
            head: [],
            body: [
                [
                    { content: "Jobpack:", styles: headStylesString },
                    { content: record.jobpack_name || jobPack.name || "N/A" },
                    { content: "Priority:", styles: headStylesString },
                    { content: priority, styles: {fillColor: priorityColor, fontStyle: 'bold', halign: 'center', lineWidth: 0.1, lineColor: [200, 200, 200]} }
                ],
                [
                    { content: "Field:", styles: headStylesString }, { content: field },
                    { content: "Structure Title:", styles: headStylesString }, { content: install }
                ],
                [
                    { content: config.isFindingsReport ? "Findings Ref. No.:" : "Anomaly Ref. No.:", styles: headStylesString }, { content: ref },
                    { content: "Date:", styles: headStylesString }, { content: inspDate }
                ],
                [
                    { content: "Vessel:", styles: headStylesString }, { content: vessel },
                    { content: rovDiverLabel, styles: headStylesString }, { content: rovDiverVal }
                ],
                [
                    { content: "Dive no.:", styles: headStylesString }, { content: diveNoVal },
                    { content: "Supervisor:", styles: headStylesString }, { content: supervisorVal }
                ],
                [
                    { content: "Rep. cord:", styles: headStylesString }, { content: repCordVal },
                    { content: "Status:", styles: headStylesString }, { content: isRectified ? "RECTIFIED" : "OPEN" }
                ],
                [
                    { content: "DVD/Recording No.:", styles: headStylesString }, { content: recording },
                    { content: compLabel, styles: headStylesString }, { content: compVal || "N/A" }
                ],
                [
                    { content: elevLabel, styles: headStylesString }, { content: elevVal },
                    { content: "Page No.:", styles: headStylesString },
                    { content: "" }
                ]
            ] as any,
            theme: 'grid',
            tableLineWidth: 0.1,
            tableLineColor: [200, 200, 200],
            styles: { fontSize: 8, cellPadding: 2, lineColor: [200, 200, 200], lineWidth: 0.1, textColor: [0, 0, 0] },
            columnStyles: {
                0: { cellWidth: labelColWidth },
                1: { cellWidth: valueColWidth },
                2: { cellWidth: labelColWidth },
                3: { cellWidth: valueColWidth }
            },
            margin: { left: margin, right: margin, top: margin + headerH + 2 },
            didDrawCell: (data) => {
                if (data.row.index === 7 && data.column.index === 3 && !pageNoCellCoordinates[i]) {
                    pageNoCellCoordinates[i] = {
                        x: data.cell.x,
                        y: data.cell.y,
                        w: data.cell.width,
                        h: data.cell.height
                    };
                }
            },
            didDrawPage: (data) => {
                if (data.pageNumber > 1) drawHeader(doc);
            }
        });

        let lastY = (doc as any).lastAutoTable.finalY + 5;

        // --- Anomaly Description Box ---
        // 1. Prepare Content
        const defectTitle = anomalyDetails.defect_type || anomalyDetails.defect_type_code || "VARIATION TO SPECIFICATION";

        // 2. Centralized Inspection Findings
        const findings = (record.observations || "").toString().trim();

        // 3. Remarks (Defect Description) - without Legacy
        const rawDesc = (anomalyDetails.description || "").toString().trim();
        const defectDesc = rawDesc
            ? (findings && findings !== rawDesc ? `Anomaly Description: ${rawDesc}` : rawDesc)
            : "";

        // 4. Primary CP & Additional CP readings
        const primaryCp = record.cp_reading ?? record.cp_rdg ?? record.cp_reading_mv ?? record.cp ?? d.cp_reading ?? d.cp_rdg ?? d.cp_reading_mv ?? d.cp ?? d.cp_val ?? "";

        const cpLines: string[] = [];
        if (primaryCp !== "" && primaryCp !== null && primaryCp !== undefined && String(primaryCp).trim() !== "" && String(primaryCp).trim() !== "-") {
            const valStr = String(primaryCp).trim();
            const cpUnit = valStr.toLowerCase().includes("mv") ? "" : " mV";
            cpLines.push(`CP Reading: ${valStr}${cpUnit}`);
        }

        const rawAddCp = d.cp_rdg_additional ?? d.cp_additional ?? d.cp_readings ?? d.additional_cp ?? record.cp_rdg_additional ?? record.cp_additional ?? record.cp_readings ?? record.additional_cp;
        if (Array.isArray(rawAddCp)) {
            rawAddCp.forEach((item: any, idx: number) => {
                if (item === null || item === undefined) return;
                if (typeof item === "object") {
                    const val = item.reading ?? item.cp_rdg ?? item.value ?? item.cp ?? "";
                    if (val !== "" && val !== null && val !== undefined && String(val).trim() !== "" && String(val).trim() !== "-") {
                        const cpUnit = String(val).toLowerCase().includes("mv") ? "" : " mV";
                        const loc = item.location || item.position ? ` (${item.location || item.position})` : (rawAddCp.length > 1 ? ` #${idx + 1}` : "");
                        cpLines.push(`Additional CP${loc}: ${String(val).trim()}${cpUnit}`);
                    }
                } else if (String(item).trim() !== "" && String(item).trim() !== "-") {
                    const cpUnit = String(item).toLowerCase().includes("mv") ? "" : " mV";
                    const num = rawAddCp.length > 1 ? ` #${idx + 1}` : "";
                    cpLines.push(`Additional CP${num}: ${String(item).trim()}${cpUnit}`);
                }
            });
        } else if (rawAddCp && typeof rawAddCp === "object") {
            const val = rawAddCp.reading ?? rawAddCp.cp_rdg ?? rawAddCp.value ?? "";
            if (val !== "" && val !== null && String(val).trim() !== "" && String(val).trim() !== "-") {
                const cpUnit = String(val).toLowerCase().includes("mv") ? "" : " mV";
                const loc = rawAddCp.location || rawAddCp.position ? ` (${rawAddCp.location || rawAddCp.position})` : "";
                cpLines.push(`Additional CP${loc}: ${String(val).trim()}${cpUnit}`);
            }
        } else if (rawAddCp && String(rawAddCp).trim() !== "" && String(rawAddCp).trim() !== "-") {
            const cpUnit = String(rawAddCp).toLowerCase().includes("mv") ? "" : " mV";
            cpLines.push(`Additional CP: ${String(rawAddCp).trim()}${cpUnit}`);
        }

        const cpBlock = cpLines.length > 0 ? cpLines.join("\n") : "";

        // 5. Rectified Remarks (if any)
        const rectRemarks = (anomalyDetails.rectified_remarks || (isRectified ? record.rectified_remarks : ""))
            ? `Rectified Remarks: ${anomalyDetails.rectified_remarks || record.rectified_remarks}`
            : "";

        // Combine: Findings -> Anomaly Description -> CP Readings -> Rectified Remarks
        const fullText = [findings, defectDesc, cpBlock, rectRemarks].filter(Boolean).join("\n\n");

        // Set font BEFORE splitTextToSize so width calculation matches rendering
        let descFontSize = 8;
        let descLineHeight = 3.5; // ~line height for 8pt font
        const textPadding = 3; // padding from box edge
        const textAreaWidth = contentWidth - (textPadding * 2); // full usable width inside box

        doc.setFontSize(descFontSize);
        doc.setFont("helvetica", "normal");
        let descLines = doc.splitTextToSize(fullText || "No description provided.", textAreaWidth);

        // Pre-check raw images to know if we need to reserve space for the 1st photo on Page 1
        const rawImages = Array.isArray(record.attachments) && record.attachments.length > 0
            ? record.attachments
            : Array.isArray(record.photos) && record.photos.length > 0
            ? record.photos
            : Array.isArray(record.insp_attachments) && record.insp_attachments.length > 0
            ? record.insp_attachments
            : Array.isArray(record.insp_photos) && record.insp_photos.length > 0
            ? record.insp_photos
            : [];
        const hasPhotos = rawImages.length > 0;

        // Define Footer Height for Signatories Box
        const footerH = 22; // Compact signatory height (22mm)
        const footerY = pageHeight - margin - footerH; // 260mm
        const maxYForContent = footerY - 3; // 257mm max for content box before footer

        // Calculate Box Height
        const boxHeaderH = 7;
        let boxContentH = (descLines.length * descLineHeight) + 6; // padding
        let totalBoxH = boxHeaderH + boxContentH;

        // If photos exist, ensure description box leaves at least 50mm on Page 1 for the 1st photo
        if (hasPhotos) {
            const minSpaceForPhoto = 84 + 7 + 6 + 4; // fixed photo frame + title bar + caption + padding
            const maxDescBoxH = maxYForContent - lastY - minSpaceForPhoto - 5;
            if (totalBoxH > maxDescBoxH && maxDescBoxH > 30) {
                descFontSize = 7.5;
                descLineHeight = 3.1;
                doc.setFontSize(descFontSize);
                descLines = doc.splitTextToSize(fullText || "No description provided.", textAreaWidth);
                boxContentH = (descLines.length * descLineHeight) + 6;
                totalBoxH = boxHeaderH + boxContentH;
            }
        }

        // Draw background for Anomaly Description sub-header row
        if (isPrintFriendly) {
            doc.setFillColor(240, 240, 240);
            doc.rect(margin, lastY, contentWidth, boxHeaderH, 'F');
            doc.setTextColor(7, 78, 136);
        } else {
            doc.setFillColor(7, 78, 136);
            doc.rect(margin, lastY, contentWidth, boxHeaderH, 'F');
            doc.setTextColor(255, 255, 255);
        }
        // Re-draw border on top of fill
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.1);
        doc.rect(margin, lastY, contentWidth, totalBoxH);

        // Title
        doc.setFontSize(9);
        doc.setFont("helvetica", "bold");
        const descriptionTitle = config.isFindingsReport ? `Findings Description: ${defectTitle.toUpperCase()}` : `Anomaly Description: ${defectTitle.toUpperCase()}`;
        doc.text(descriptionTitle, margin + textPadding, lastY + 5);

        // Content - use same font size as splitTextToSize calculation
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(descFontSize);
        doc.setFont("helvetica", "normal");
        doc.text(descLines, margin + textPadding, lastY + boxHeaderH + 4);

        lastY += totalBoxH + 5;

        // --- Optional 3D Face View + 3D Framing Plan (same views as the Debris Location report) ---
        if (show3DViews && anomaly3D && !(config as any).isBlankReport) {
            try {
                const structIdFor3D = structure?.id || structure?.str_id || structure?.plat_id || (structure as any)?.structure_id || config?.structureId || record.structure_id;
                const cacheKey = String(structIdFor3D || "");
                if (!anomaly3DContexts.has(cacheKey)) {
                    anomaly3DContexts.set(cacheKey, await anomaly3D.loadAnomaly3DContext(structIdFor3D));
                }
                const prepared = anomaly3D.prepareAnomaly3D(anomaly3DContexts.get(cacheKey) || null, record);
                if (prepared) {
                    const panelH = anomaly3D.ANOMALY_3D_PANEL_H;
                    if (maxYForContent - lastY < panelH + 2) {
                        // Not enough room on this page: continue on a new page (same continuation layout as photos)
                        doc.addPage();
                        globalPage++;
                        drawHeader(doc);
                        const subBarH = 6;
                        const subBarY = margin + headerH + 2;
                        doc.setDrawColor(200, 200, 200);
                        doc.setLineWidth(0.1);
                        if (isPrintFriendly) {
                            doc.setFillColor(240, 240, 240);
                            doc.rect(margin, subBarY, contentWidth, subBarH, 'FD');
                            doc.setTextColor(7, 78, 136);
                        } else {
                            doc.setFillColor(7, 78, 136);
                            doc.rect(margin, subBarY, contentWidth, subBarH, 'FD');
                            doc.setTextColor(255, 255, 255);
                        }
                        doc.setFontSize(7.5);
                        doc.setFont("helvetica", "bold");
                        doc.text(`${config.isFindingsReport ? "Findings Ref:" : "Anomaly Ref:"} ${ref}  |  Structure: ${install}  |  Component: ${compVal || "N/A"}`, margin + 3, subBarY + 4.2);
                        doc.setTextColor(0, 0, 0);
                        lastY = margin + headerH + 10;
                    }

                    anomaly3D.drawAnomaly3DViews(
                        doc,
                        prepared,
                        { x: margin, y: lastY, w: contentWidth, h: panelH },
                        {
                            isPrintFriendly,
                            isFindingsReport: Boolean(config.isFindingsReport),
                            meta: {
                                region: structure?.region || structure?.area || jobPack?.metadata?.region || undefined,
                                field: (field && field !== "N/A") ? field : undefined,
                                structure: structure?.str_name || jobPack?.name || undefined
                            }
                        }
                    );
                    lastY += panelH + 5;
                }
            } catch (e) {
                console.warn("[DefectAnomalyReport] 3D views skipped for anomaly", ref, e);
            }
        }

        // Load all images for this record in parallel while maintaining association with metadata and aspect ratio
        const images = rawImages;
        const loadedImages = await Promise.all(
            images.map(async (rawAtt: any) => {
                const att = typeof rawAtt === 'string' ? { path: rawAtt, name: 'Photo' } : (rawAtt || {});
                const rawPath = att.path || att.file_path || att.file_url || att.url || att.storage_path;
                if (!rawPath && !att.id) return null;
                const bucket = att.bucket_id || att.bucket || "attachments";

                const urlCandidates: string[] = [];
                // 1. Server-side proxy with attachment ID (fastest, hits S3 SDK directly)
                if (att.id) {
                    urlCandidates.push(`/api/attachment/url?id=${encodeURIComponent(att.id)}`);
                }
                // 2. Server-side proxy with raw path / S3 URL
                if (rawPath) {
                    urlCandidates.push(`/api/attachment/url?path=${encodeURIComponent(rawPath)}`);
                    if (att.id) {
                        urlCandidates.push(`/api/attachment/url?id=${encodeURIComponent(att.id)}&path=${encodeURIComponent(rawPath)}`);
                    }
                    urlCandidates.push(`/api/attachment/download?path=${encodeURIComponent(rawPath)}&bucket=${bucket}`);
                }
                // 3. Direct URL fallback (only for public URLs, not private Backblaze that 401s)
                if (typeof rawPath === 'string' && (rawPath.startsWith('http://') || rawPath.startsWith('https://') || rawPath.startsWith('data:')) && !rawPath.includes('backblazeb2.com')) {
                    urlCandidates.push(rawPath);
                }

                let loadedImgRes: LoadedImageData | null = null;
                for (const testUrl of urlCandidates) {
                    try {
                        const imgRes = await loadImage(testUrl);
                        if (imgRes && imgRes.data) {
                            loadedImgRes = imgRes;
                            break;
                        }
                    } catch {
                        // Try next candidate
                    }
                }

                if (loadedImgRes && loadedImgRes.data) {
                    let meta = att.meta || {};
                    if (typeof meta === 'string') {
                        try { meta = JSON.parse(meta); } catch (e) { meta = {}; }
                    }
                    return { data: loadedImgRes.data, att: { ...att, meta }, aspect: loadedImgRes.aspect };
                } else {
                    console.warn("Failed to load image for report", att.name || rawPath || att.id);
                    return null;
                }
            })
        );
        const processedImages = loadedImages.filter((img): img is NonNullable<typeof img> => img !== null);

        // Order: Figures (drawings/sketches) first, then Photos. Within each group sort by the
        // number in the description ("Figure 1", "Photo 2"), falling back to stored sort order.
        const imgSortInfo = (p: any) => {
            const m = p.att?.meta || {};
            const label = `${m.description || ""} ${m.title || ""} ${p.att?.name || ""}`;
            const desc = String(m.description || "").trim();
            const isFigure = /^\s*(figure|fig\.?|drawing|sketch)\b/i.test(desc) || /\b(drawing|sketch)\b/i.test(String(m.type || ""));
            const numMatch = desc.match(/^\s*(?:figure|fig\.?|photo|drawing|sketch)\s*(\d+)/i);
            return {
                group: isFigure ? 0 : 1,
                num: numMatch ? parseInt(numMatch[1], 10) : Number.MAX_SAFE_INTEGER,
                order: typeof m.sort_order === "number" ? m.sort_order : 999999,
                label
            };
        };
        const originalIdx = new Map<any, number>(processedImages.map((p, idx) => [p, idx]));
        processedImages.sort((a, b) => {
            const ia = imgSortInfo(a);
            const ib = imgSortInfo(b);
            if (ia.group !== ib.group) return ia.group - ib.group;
            if (ia.num !== ib.num) return ia.num - ib.num;
            if (ia.order !== ib.order) return ia.order - ib.order;
            return (originalIdx.get(a) || 0) - (originalIdx.get(b) || 0);
        });

        // Standard fixed frame for every figure / photo
        const FIXED_PHOTO_W = 135;
        const FIXED_PHOTO_H = 84;

        if (processedImages.length > 0) {
            for (let j = 0; j < processedImages.length; j++) {
                const { data: imgData, att: attObj, aspect: imgAspect } = processedImages[j];
                const meta = attObj.meta || {};
                const title = meta.title || attObj.name || `Attachment ${j + 1}`;
                const description = meta.description || "";

                const headerH_box = 7;
                const splitDesc = doc.splitTextToSize(description || `Photo ${j + 1}`, contentWidth - 10);
                const footerH_box = description ? Math.min(14, (splitDesc.length * 3.5) + 4) : 6;
                const boxOverhead = headerH_box + footerH_box + 4;

                let availableH = maxYForContent - lastY;
                let maxPhotoSpace = availableH - boxOverhead;

                const aspect = imgAspect && imgAspect > 0 ? imgAspect : (4 / 3);

                // Fixed-size frame: if the remaining space cannot hold the full frame, start a new page
                if (maxPhotoSpace < FIXED_PHOTO_H) {
                    doc.addPage();
                    globalPage++;
                    drawHeader(doc);

                    // Continuation Sub-Header Bar on page 2+
                    const subBarH = 6;
                    const subBarY = margin + headerH + 2;
                    doc.setDrawColor(200, 200, 200);
                    doc.setLineWidth(0.1);
                    if (isPrintFriendly) {
                        doc.setFillColor(240, 240, 240);
                        doc.rect(margin, subBarY, contentWidth, subBarH, 'FD');
                        doc.setTextColor(7, 78, 136);
                    } else {
                        doc.setFillColor(7, 78, 136);
                        doc.rect(margin, subBarY, contentWidth, subBarH, 'FD');
                        doc.setTextColor(255, 255, 255);
                    }
                    doc.setFontSize(7.5);
                    doc.setFont("helvetica", "bold");
                    doc.text(`${config.isFindingsReport ? "Findings Ref:" : "Anomaly Ref:"} ${ref}  |  Structure: ${install}  |  Component: ${compVal || "N/A"}`, margin + 3, subBarY + 4.2);
                    doc.setTextColor(0, 0, 0);

                    lastY = margin + headerH + 10;
                    availableH = maxYForContent - lastY;
                    maxPhotoSpace = availableH - boxOverhead;
                }

                // Fixed frame dimensions (identical for every image); image is fitted inside, preserving aspect
                const frameW = FIXED_PHOTO_W;
                const frameH = FIXED_PHOTO_H;
                let photoW = frameW;
                let photoH = photoW / aspect;
                if (photoH > frameH) {
                    photoH = frameH;
                    photoW = photoH * aspect;
                }

                const totalBlockH = headerH_box + frameH + footerH_box + 4; // Total container box height

                // 1. Draw Container Box (Full width)
                doc.setDrawColor(200, 200, 200);
                doc.setLineWidth(0.2);
                doc.rect(margin, lastY, contentWidth, totalBlockH);

                // 2. Draw Header for Title (Centered)
                if (isPrintFriendly) {
                    doc.setFillColor(245, 245, 245);
                    doc.rect(margin, lastY, contentWidth, headerH_box, 'F');
                    doc.setTextColor(7, 78, 136);
                } else {
                    doc.setFillColor(7, 78, 136);
                    doc.rect(margin, lastY, contentWidth, headerH_box, 'F');
                    doc.setTextColor(255, 255, 255);
                }
                doc.setFontSize(8);
                doc.setFont("helvetica", "bold");
                doc.text(title.toUpperCase(), pageWidth / 2, lastY + 5, { align: "center" });

                // 3. Draw Image (Centered horizontally and vertically within the fixed frame)
                const imgX = margin + (contentWidth - photoW) / 2;
                const imgY = lastY + headerH_box + 2 + (frameH - photoH) / 2;
                const isPng = imgData.startsWith("data:image/png") || (attObj.meta?.file_type || "").includes("png") || (attObj.name || "").toLowerCase().endsWith(".png");
                const imgFormat = isPng ? "PNG" : "JPEG";
                doc.addImage(imgData, imgFormat, imgX, imgY, photoW, photoH, undefined, "FAST");

                // 4. Draw Footer for Description (Centered)
                const footerY_pos = lastY + headerH_box + frameH + 2;
                doc.setFontSize(7.5);
                doc.setTextColor(60, 60, 60);

                if (description) {
                    doc.setFont("helvetica", "normal");
                    doc.text(splitDesc, pageWidth / 2, footerY_pos + 3.5, { align: "center" });
                } else {
                    doc.setFont("helvetica", "italic");
                    doc.text(`Photo ${j + 1}`, pageWidth / 2, footerY_pos + 3.5, { align: "center" });
                }

                // Update Y for next photo
                lastY += totalBlockH + 3;
            }
        }
        // Draw Signatories at the bottom of the current page (or new page if no space)
        // Actually, usually "Sign off" is on the bottom of the report page.
        // We will assume a fixed footer height reserved at the bottom margin.

        // Define Signatory Footer function to be called on each page or just the last?
        // User requested "footer part". Usually implies on the report page.
        // Let's add it to the LAST page of the anomaly (where photos end).

        // Check if we need a new page for footer if content overlapped?
        // Photos logic uses availableH. We should reduce availableH to reserve space for footer.
        // But for now, let's just draw it at the bottom.

        const drawSignatories = () => {
            const gap = 2;
            const colW = (contentWidth - gap * 2) / 3;
            const names = [
                { title: "PREPARED BY", name: config.preparedBy?.name, position: config.preparedBy?.position, date: config.preparedBy?.date },
                { title: "REVIEWED BY", name: config.reviewedBy?.name, position: config.reviewedBy?.position, date: config.reviewedBy?.date },
                { title: "APPROVED BY", name: config.approvedBy?.name, position: config.approvedBy?.position, date: config.approvedBy?.date }
            ];

            const headerBarH = 4.5;
            const boxH = footerH;
            const y = footerY;

            names.forEach((p, idx) => {
                const x = margin + idx * (colW + gap);

                // 1. Box Outer Border - closed individual rectangle with no connecting lines across the gaps
                doc.setDrawColor(7, 78, 136);
                doc.setLineWidth(0.1);
                doc.rect(x, y, colW, boxH);

                // 2. Blue Column Header Bar (like in Pic 2)
                if (!isPrintFriendly) {
                    doc.setFillColor(7, 78, 136);
                    doc.rect(x, y, colW, headerBarH, "F");
                    doc.setTextColor(255, 255, 255);
                } else {
                    doc.setFillColor(240, 240, 240);
                    doc.rect(x, y, colW, headerBarH, "F");
                    doc.setTextColor(7, 78, 136);
                }

                doc.setFont("helvetica", "bold");
                doc.setFontSize(7);
                doc.text(p.title, x + 2.5, y + 3.2);

                // 3. Space for signature:
                // Dedicated blank signing space from (y + headerBarH) down to (nameY - 2)

                // 4. Content fields: Name, Position, Date moved lower with closer spacing
                doc.setTextColor(30, 41, 59);
                doc.setFont("helvetica", "normal");
                doc.setFontSize(6.5);

                const labelX = x + 2.5;

                const lineSpacing = 2.6;
                const dateY = y + boxH - 1.5;
                const posY = dateY - lineSpacing;
                const nameY = posY - lineSpacing;

                // Name:
                doc.text(p.name ? `Name: ${p.name}` : "Name:", labelX, nameY);

                // Position:
                doc.text(p.position ? `Position: ${p.position}` : "Position:", labelX, posY);

                // Date:
                doc.text(p.date ? `Date: ${formatPdfDate(p.date)}` : "Date:", labelX, dateY);
            });
        };

        // Draw Signatories at the bottom of the current page
        if (config.showSignatures !== false) {
            drawSignatories();
        }

        globalPage++;

        const endPage = doc.getNumberOfPages();
        anomalyPageRanges.push({ start: startPage, end: endPage });
    }

    // Add Page Numbers footer and Date to every page
    const totalPages = doc.getNumberOfPages();
    const printedDateStr = `Printed: ${new Date().toLocaleDateString("en-GB")}`;

    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setFont("helvetica", "normal");

        // Local Page Number (per anomaly) - ALWAYS draw in the defect report table & sub-bar
        const rangeIdx = anomalyPageRanges.findIndex(r => i >= r.start && i <= r.end);
        if (rangeIdx !== -1) {
            const range = anomalyPageRanges[rangeIdx];
            const localPage = i - range.start + 1;
            const localTotal = range.end - range.start + 1;

            // If on Page 1 of this anomaly, draw inside the dedicated Page No. table cell!
            if (i === range.start) {
                const cell = pageNoCellCoordinates[rangeIdx];
                const cellX = cell ? cell.x + 2 : (margin + (labelColWidth * 2) + valueColWidth + 2);
                const cellY = cell ? (cell.y + 4.8) : 82;
                doc.setFontSize(8);
                doc.setFont("helvetica", "normal");
                doc.setTextColor(0, 0, 0);
                doc.text(`Page ${localPage} of ${localTotal}`, cellX, cellY);
            } else if (i > range.start) {
                // On page 2+, draw Page X of Y on the right side of the continuation sub-bar!
                const subBarY = margin + headerH + 2;
                doc.setFontSize(7.5);
                doc.setFont("helvetica", "bold");
                doc.setTextColor(7, 78, 136);
                doc.text(`Page ${localPage} of ${localTotal}`, pageWidth - margin - 3, subBarY + 4.2, { align: "right" });
                doc.setTextColor(0, 0, 0);
            }
        }

        // ===== DOCUMENT PAGE FOOTER ===== (Controlled by showPageNumbers for compiled datasheet books)
        if (config.showPageNumbers !== false) {
            const footerLineY = pageHeight - 10;

            // Only draw horizontal divider line on pages that do NOT have the signatory boxes,
            // so the 3 signatory cards remain completely detached with no connecting lines across the bottom gaps
            const isSignatoryPage = config.showSignatures !== false && anomalyPageRanges.some(r => r.end === i);
            if (!isSignatoryPage) {
                doc.setDrawColor(180, 180, 180);
                doc.setLineWidth(0.3);
                doc.line(margin, footerLineY, pageWidth - margin, footerLineY);
            }

            // App Name & Version - left aligned
            doc.setFontSize(7);
            doc.setTextColor(100, 100, 100);
            doc.setFont("helvetica", "normal");
            doc.text(REPORT_FOOTER_APP_TEXT, margin, footerLineY + 4);

            // Page number - centered
            doc.setFontSize(7);
            doc.setTextColor(100, 100, 100);
            doc.text(`Page ${i} of ${totalPages}`, pageWidth / 2, footerLineY + 4, { align: "center" });

            // Printed date - right aligned
            doc.text(printedDateStr, pageWidth - margin, footerLineY + 4, { align: "right" });
        }
    }

    if (config.returnBlob) {
        applyWatermarkAndSignaturesGlobal(doc, config);
        try {
            return doc.output("blob");
        } catch (blobErr) {
            console.warn("defect report doc.output('blob') failed, using arraybuffer fallback:", blobErr);
            const buffer = doc.output("arraybuffer");
            return new Blob([buffer], { type: "application/pdf" });
        }
    } else {
        const fileNameSuffix = config.isFindingsReport ? "FindingsReport" : "AnomalyReport";
        applyWatermarkAndSignaturesGlobal(doc, config);
        doc.save(`${config.reportNoPrefix}_${fileNameSuffix}.pdf`);
    }
};

const logosPadding = 5;
