import * as XLSX from "xlsx";

export interface ExportRow {
  "Reference No.": string;
  QID: string;
  "SOW Report No.": string;
  "Component Spec": string;
  Jobpack: string;
  "Inspection Type": string;
  "Anomaly Code": string;
  "Anomaly Type": string;
  "Anomaly Findings": string;
  Priority: string;
  Status: string;
  "Photos Count": number;
  "Videos Count": number;
  "Rectified Date": string;
}

export function exportAnomaliesFindingsToXls(
  rows: ExportRow[],
  options: {
    viewMode: "anomalies" | "findings";
    structureName?: string;
    jobpackName?: string;
  }
) {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet["!cols"] = [
    { wch: 16 }, // Reference No.
    { wch: 18 }, // QID
    { wch: 20 }, // SOW Report No.
    { wch: 24 }, // Component Spec
    { wch: 26 }, // Jobpack
    { wch: 22 }, // Inspection Type
    { wch: 18 }, // Anomaly Code
    { wch: 22 }, // Anomaly Type
    { wch: 48 }, // Anomaly Findings
    { wch: 14 }, // Priority
    { wch: 12 }, // Status
    { wch: 13 }, // Photos Count
    { wch: 13 }, // Videos Count
    { wch: 16 }, // Rectified Date
  ];

  const workbook = XLSX.utils.book_new();
  const sheetName = options.viewMode === "anomalies" ? "Anomalies" : "Findings";
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  const safeStructure = (options.structureName || "Structure")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `${safeStructure}_${sheetName}_${dateStamp}.xls`;

  XLSX.writeFile(workbook, fileName, { bookType: "biff8" });
  return fileName;
}
