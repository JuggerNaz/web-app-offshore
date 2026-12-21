import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { withTenant } from "@/utils/tenant-auth";
import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

export interface ProcessedKpExportRow {
  "Inspection ID": number;
  "Structure ID": number;
  "Jobpack ID": number | null;
  "SOW Report No.": string;
  "Pipeline Title": string;
  "Inspection Type": string;
  "Inspection Date": string;
  "Inspection Time": string;
  "Event Name": string;
  "Event Type": string;
  "Event Position": string;
  "Findings": string;
  "FP or KP": string;
  "Northing": string;
  "Easting": string;
  "KP Unit": string;
  "Depth": string;
  "Tape No.": string;
  "Has Anomaly": string;
  "Anomaly Reference No.": string;
  "Anomaly Type": string;
  "Anomaly Code": string;
  "Anomaly Description": string;
}

function formatDateDDMMYYYY(val: any): string {
  if (val === null || val === undefined) return "";
  const s = String(val).trim();
  if (!s) return "";
  // Match YYYY-MM-DD (optionally followed by T... or space...)
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  }
  // Match DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = s.match(/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[1]}-${dmyMatch[2]}-${dmyMatch[3]}`;
  }
  return s;
}

async function resolvePipelineTitle(supabase: any, structureId: number): Promise<string> {
  const [{ data: strRows }, { data: pipeRows }] = await Promise.all([
    supabase.from("structure").select("*").eq("str_id", structureId).limit(1),
    supabase.from("u_pipeline").select("*"),
  ]);

  const strRow = strRows?.[0];
  const pipeRow = (pipeRows || []).find(
    (pl: any) =>
      Number(pl.pipe_id) === structureId ||
      Number(pl.str_id) === structureId ||
      Number(pl.id) === structureId
  );

  const title =
    pipeRow?.title ||
    pipeRow?.str_name ||
    pipeRow?.name ||
    pipeRow?.pipeline_name ||
    pipeRow?.pipe_name ||
    strRow?.str_name ||
    strRow?.title ||
    strRow?.name ||
    strRow?.str_title ||
    strRow?.str_desc;

  return title ? String(title).trim() : `Pipeline-${structureId}`;
}

async function fetchScopedRecords(
  supabase: any,
  structureId: number,
  jobpackId: number,
  sowReportNo: string | null
) {
  const allRows: any[] = [];
  const PAGE_SIZE = 1000;
  let from = 0;

  while (true) {
    let query = supabase
      .from("insp_records")
      .select(`
        *,
        insp_video_tapes:tape_id!left(tape_no),
        insp_anomalies(
          anomaly_id,
          anomaly_ref_no,
          defect_type_code,
          defect_category_code,
          priority_code,
          defect_description
        )
      `)
      .eq("structure_id", structureId)
      .eq("jobpack_id", jobpackId)
      .order("inspection_date", { ascending: true })
      .order("inspection_time", { ascending: true })
      .order("insp_id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (sowReportNo && sowReportNo !== "ALL") {
      query = query.eq("sow_report_no", sowReportNo);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(error.message);
    }
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

function mapRecordToExportRow(r: any, pipelineTitle: string): ProcessedKpExportRow {
  const d = r.inspection_data || {};
  const fpKp = r.fp_kp ?? d.fp_kp ?? d.kp ?? "";
  const northing = d.northing ?? d.location_northing ?? "";
  const easting = d.easting ?? d.location_easting ?? "";
  const tapeNo = r.insp_video_tapes?.tape_no ?? d.tape_no ?? "";

  const anomalies: any[] = Array.isArray(r.insp_anomalies)
    ? r.insp_anomalies
    : r.insp_anomalies
    ? [r.insp_anomalies]
    : [];

  const hasAnomaly = Boolean(r.has_anomaly) || anomalies.length > 0;

  const anomalyRefNo =
    anomalies
      .map((a) => a.anomaly_ref_no)
      .filter(Boolean)
      .join("; ") ||
    d.anomaly_ref_no ||
    "";

  const anomalyType =
    anomalies
      .map((a) => a.defect_type_code)
      .filter(Boolean)
      .join("; ") ||
    d.defect_type_code ||
    d.anomaly_type ||
    "";

  const anomalyCode =
    anomalies
      .map((a) => a.defect_category_code || a.priority_code)
      .filter(Boolean)
      .join("; ") ||
    d.defect_category_code ||
    d.anomaly_code ||
    "";

  const anomalyDesc =
    anomalies
      .map((a) => a.defect_description)
      .filter(Boolean)
      .join("; ") ||
    d.defect_description ||
    d.anomaly_description ||
    "";

  return {
    "Inspection ID": r.insp_id,
    "Structure ID": r.structure_id,
    "Jobpack ID": r.jobpack_id ?? null,
    "SOW Report No.": r.sow_report_no ?? "",
    "Pipeline Title": pipelineTitle,
    "Inspection Type": r.inspection_type_code ?? "",
    "Inspection Date": formatDateDDMMYYYY(r.inspection_date),
    "Inspection Time": r.inspection_time ?? "",
    "Event Name": d.event_name ?? d.eventName ?? "",
    "Event Type": d.event_type ?? d.eventType ?? d.eventCategory ?? "",
    "Event Position": d.event_position ?? d.eventPosition ?? "",
    "Findings": d.findings ?? d.findings_summary ?? r.description ?? "",
    "FP or KP": fpKp !== null && fpKp !== undefined ? String(fpKp) : "",
    "Northing": northing !== null && northing !== undefined ? String(northing) : "",
    "Easting": easting !== null && easting !== undefined ? String(easting) : "",
    "KP Unit": d.fp_kp_unit ?? "km",
    "Depth": d.depth !== undefined && d.depth !== null ? String(d.depth) : (d.verification_depth !== undefined && d.verification_depth !== null ? String(d.verification_depth) : ""),
    "Tape No.": tapeNo ? String(tapeNo) : "",
    "Has Anomaly": hasAnomaly ? "Yes" : "No",
    "Anomaly Reference No.": String(anomalyRefNo),
    "Anomaly Type": String(anomalyType),
    "Anomaly Code": String(anomalyCode),
    "Anomaly Description": String(anomalyDesc),
  };
}

export const GET = withTenant(async (request: NextRequest) => {
  try {
    const supabase = await createClient();
    const { searchParams } = new URL(request.url);

    const structureId = Number(searchParams.get("structure_id"));
    const jobpackId = Number(searchParams.get("jobpack_id"));
    const sowReportNo = searchParams.get("sow_report_no")?.trim() || null;

    if (!structureId || isNaN(structureId) || !jobpackId || isNaN(jobpackId)) {
      return NextResponse.json(
        { error: "structure_id and jobpack_id are required" },
        { status: 400 }
      );
    }

    const [pipelineTitle, records] = await Promise.all([
      resolvePipelineTitle(supabase, structureId),
      fetchScopedRecords(supabase, structureId, jobpackId, sowReportNo),
    ]);

    const rows = records.map((r) => ({
      ...mapRecordToExportRow(r, pipelineTitle),
      _raw: {
        fp_kp_raw: r.fp_kp_raw ?? r.inspection_data?.fp_kp_raw ?? null,
        northing_raw: r.northing_raw ?? r.inspection_data?.northing_raw ?? null,
        easting_raw: r.easting_raw ?? r.inspection_data?.easting_raw ?? null,
      },
    }));

    return NextResponse.json({
      pipelineTitle,
      totalCount: rows.length,
      data: rows,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load pipeline inspection records" },
      { status: 500 }
    );
  }
});

export const POST = withTenant(async (request: NextRequest, { companyId, user }) => {
  try {
    const supabase = await createClient();
    const body = await request.json();

    const structureId = Number(body.structure_id);
    const jobpackId = Number(body.jobpack_id);
    const sowReportNo: string | null = body.sow_report_no ? String(body.sow_report_no).trim() : null;
    const format: "xlsx" | "txt" = body.format === "txt" ? "txt" : "xlsx";

    if (!structureId || isNaN(structureId) || !jobpackId || isNaN(jobpackId)) {
      return NextResponse.json(
        { error: "structure_id and jobpack_id are required" },
        { status: 400 }
      );
    }

    const [pipelineTitle, records] = await Promise.all([
      resolvePipelineTitle(supabase, structureId),
      fetchScopedRecords(supabase, structureId, jobpackId, sowReportNo),
    ]);

    if (records.length === 0) {
      return NextResponse.json(
        { error: "No pipeline inspection records found for the selected Pipeline, Jobpack, and SOW Report No." },
        { status: 404 }
      );
    }

    const exportRows = records.map((r) => mapRecordToExportRow(r, pipelineTitle));
    const inspIds = records.map((r) => r.insp_id);

    // Record export batch for record-count verification on import (best-effort)
    let batchId: number | null = null;
    try {
      const { data: batchData } = await (supabase as any)
        .from("insp_kp_export_batches")
        .insert({
          company_id: companyId || null,
          structure_id: structureId,
          jobpack_id: jobpackId,
          sow_report_no: sowReportNo && sowReportNo !== "ALL" ? sowReportNo : null,
          exported_count: exportRows.length,
          exported_insp_ids: inspIds,
          format,
          cr_user: user?.email || user?.id || "system",
        })
        .select("batch_id")
        .maybeSingle();
      batchId = batchData?.batch_id ?? null;
    } catch {
      // Non-fatal if migration hasn't been applied yet
    }

    const safeTitle = pipelineTitle.replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeSow = (sowReportNo && sowReportNo !== "ALL" ? sowReportNo : "ALL_SOW").replace(/[^a-zA-Z0-9_-]/g, "_");
    const timestamp = new Date().toISOString().slice(0, 10);
    const baseFilename = `ProcessedKP_${safeTitle}_JP${jobpackId}_${safeSow}_${timestamp}`;

    if (format === "txt") {
      const headers = Object.keys(exportRows[0]) as (keyof ProcessedKpExportRow)[];
      const sanitizeCell = (val: any) =>
        String(val ?? "")
          .replace(/[\t\r\n]+/g, " ")
          .trim();

      const lines = [
        headers.join("\t"),
        ...exportRows.map((row) => headers.map((h) => sanitizeCell(row[h])).join("\t")),
      ];
      const txtContent = lines.join("\r\n");

      return new NextResponse(txtContent, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseFilename}.txt"`,
          "X-Exported-Count": String(exportRows.length),
          ...(batchId ? { "X-Export-Batch-Id": String(batchId) } : {}),
        },
      });
    }

    // Excel (.xlsx)
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(exportRows);

    // Set readable column widths
    ws["!cols"] = [
      { wch: 14 }, // Inspection ID
      { wch: 12 }, // Structure ID
      { wch: 12 }, // Jobpack ID
      { wch: 18 }, // SOW Report No.
      { wch: 24 }, // Pipeline Title
      { wch: 16 }, // Inspection Type
      { wch: 14 }, // Inspection Date
      { wch: 14 }, // Inspection Time
      { wch: 20 }, // Event Name
      { wch: 18 }, // Event Type
      { wch: 16 }, // Event Position
      { wch: 36 }, // Findings
      { wch: 14 }, // FP or KP
      { wch: 16 }, // Northing
      { wch: 16 }, // Easting
      { wch: 10 }, // KP Unit
      { wch: 12 }, // Depth
      { wch: 16 }, // Tape No.
      { wch: 12 }, // Has Anomaly
      { wch: 22 }, // Anomaly Reference No.
      { wch: 18 }, // Anomaly Type
      { wch: 18 }, // Anomaly Code
      { wch: 36 }, // Anomaly Description
    ];

    XLSX.utils.book_append_sheet(wb, ws, "Pipeline_KP_Export");

    const metaRows = [
      { Field: "Batch ID", Value: batchId ?? "N/A" },
      { Field: "Pipeline Title", Value: pipelineTitle },
      { Field: "Structure ID", Value: structureId },
      { Field: "Jobpack ID", Value: jobpackId },
      { Field: "SOW Report No.", Value: sowReportNo || "ALL" },
      { Field: "Exported Record Count", Value: exportRows.length },
      { Field: "Exported At", Value: new Date().toISOString() },
      { Field: "Exported By", Value: user?.email || user?.id || "system" },
    ];
    const wsMeta = XLSX.utils.json_to_sheet(metaRows);
    XLSX.utils.book_append_sheet(wb, wsMeta, "Export_Metadata");

    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${baseFilename}.xlsx"`,
        "X-Exported-Count": String(exportRows.length),
        ...(batchId ? { "X-Export-Batch-Id": String(batchId) } : {}),
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to export pipeline inspection data" },
      { status: 500 }
    );
  }
});
