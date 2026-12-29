import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { GET } from "./route";

// Bypass auth: both wrappers become identity so GET is the raw handler.
vi.mock("@/utils/with-auth", () => ({
  withAuth: (handler: any) => handler,
  withOptionalAuth: (handler: any) => handler,
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

type Row = Record<string, any>;
type DbResult = { data: Row[] | Row | null; error: any; count?: number };

/**
 * Minimal thenable chainable Supabase query builder mock.
 * `spec` maps table name -> ordered list of results, one per `.from(table)` call.
 */
function makeQuery(result: DbResult) {
  const query: any = {};
  for (const method of ["select", "eq", "ilike", "or", "in", "is", "not", "order", "range", "limit"]) {
    query[method] = vi.fn().mockReturnValue(query);
  }
  query.maybeSingle = vi.fn().mockResolvedValue(result);
  query.then = (onFulfilled: any, onRejected: any) =>
    Promise.resolve(result).then(onFulfilled, onRejected);
  return query;
}

function makeSupabase(spec: Record<string, DbResult[]>) {
  const calls: { table: string; query: any }[] = [];
  const from = vi.fn((table: string) => {
    const queue = spec[table] ?? [];
    const result = queue.shift() ?? { data: null, error: null };
    const query = makeQuery(result);
    calls.push({ table, query });
    return query;
  });
  return { from, calls };
}

function setupSupabase(spec: Record<string, DbResult[]>) {
  const supabase = makeSupabase(spec);
  vi.mocked(createClient).mockReturnValue(supabase as any);
  return supabase;
}

function makeRequest(query: string) {
  return new NextRequest(`http://localhost:3000/api/anomalies-findings?${query}`);
}

const ANOMALIES = [
  { anomaly_id: 102, anomaly_ref_no: "AN-102" },
  { anomaly_id: 101, anomaly_ref_no: "AN-101" },
];

const FINDINGS = [
  { insp_id: 55, description: "coating breakdown" },
  { insp_id: 54, description: "metal loss" },
];

describe("GET /api/anomalies-findings (items mode)", () => {
  it("returns a paged anomalies window with pagination meta the scroll-to-load hook consumes", async () => {
    const supabase = setupSupabase({
      insp_anomalies: [{ data: ANOMALIES, error: null, count: 102 }],
    });

    const response = await GET(
      makeRequest("view=anomalies&structure_id=7&page=2&pageSize=50"),
      { params: Promise.resolve({}) }
    );
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(json.data).toEqual(ANOMALIES);
    expect(json.pagination).toEqual({
      page: 2,
      pageSize: 50,
      totalItems: 102,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });

    const query = supabase.calls.find((c) => c.table === "insp_anomalies")!.query;
    expect(query.select).toHaveBeenCalledWith(expect.stringContaining("insp_records"), {
      count: "exact",
    });
    // Anomaly rows always join their inspection (inner join).
    expect(query.select).toHaveBeenCalledWith(expect.stringContaining("insp_records!inner"), {
      count: "exact",
    });
    // Scoped to the selected structure (via the joined inspection).
    expect(query.eq).toHaveBeenCalledWith("inspection.structure_id", 7);
    // Deterministic ordering keeps the paged windows stable.
    expect(query.order).toHaveBeenCalledWith("anomaly_id", { ascending: false });
    // Page 2 of 50 -> offset window 50..99.
    expect(query.range).toHaveBeenCalledWith(50, 99);
  });

  it("filters findings to registered FINDING / F-postfix rows in insp_anomalies", async () => {
    const supabase = setupSupabase({
      insp_anomalies: [{ data: FINDINGS, error: null, count: 60 }],
    });

    const response = await GET(
      makeRequest("view=findings&structure_id=7&page=1&pageSize=50"),
      { params: Promise.resolve({}) }
    );
    const json = await response.json();

    expect(json.data).toEqual(FINDINGS);
    expect(json.pagination).toMatchObject({
      page: 1,
      pageSize: 50,
      totalItems: 60,
      totalPages: 2,
      hasNextPage: true,
    });

    const query = supabase.calls.find((c) => c.table === "insp_anomalies")!.query;
    expect(query.or).toHaveBeenCalledWith(
      "record_category.eq.FINDING,anomaly_ref_no.ilike.%/ F-%,anomaly_ref_no.ilike.%/F-%,anomaly_ref_no.ilike.F-%"
    );
    expect(query.eq).toHaveBeenCalledWith("inspection.structure_id", 7);
    expect(query.order).toHaveBeenCalledWith("anomaly_id", { ascending: false });
    expect(query.range).toHaveBeenCalledWith(0, 49);
  });

  it("applies smart ?q= multi-column search across all columns including QID, SOW, priority, and status", async () => {
    const richRows = [
      {
        anomaly_id: 1,
        anomaly_ref_no: "2026 / BEP-A / A-001",
        defect_description: "Fishing net entangled",
        defect_type_code: "DEB",
        defect_category_code: "Debris",
        priority_code: "PRIORITY 2",
        status: "OPEN",
        is_rectified: false,
        inspection: {
          sow_report_no: "SOW-2026-01",
          inspection_type_code: "GVI",
          structure_components: { q_id: "HOM N34-N36", code: "MEMB-01" },
        },
      },
      {
        anomaly_id: 2,
        anomaly_ref_no: "2026 / BEP-A / A-002R",
        defect_description: "Anode depletion",
        defect_type_code: "ANO",
        defect_category_code: "Anode",
        priority_code: "Observation",
        status: "CLOSED",
        is_rectified: true,
        inspection: {
          sow_report_no: "SOW-2026-09",
          inspection_type_code: "CP",
          structure_components: { q_id: "BAN001", code: "ANODE-05" },
        },
      },
    ];

    setupSupabase({
      insp_anomalies: [{ data: richRows, error: null }],
    });

    // Search by QID + status token
    const res1 = await GET(makeRequest("view=anomalies&structure_id=7&q=HOM+open"), {
      params: Promise.resolve({}),
    });
    const json1 = await res1.json();
    expect(json1.data).toHaveLength(1);
    expect(json1.data[0].anomaly_id).toBe(1);

    setupSupabase({
      insp_anomalies: [{ data: richRows, error: null }],
    });

    // Search by SOW report no. + rectified status
    const res2 = await GET(makeRequest("view=anomalies&structure_id=7&q=SOW-2026-09+rectified"), {
      params: Promise.resolve({}),
    });
    const json2 = await res2.json();
    expect(json2.data).toHaveLength(1);
    expect(json2.data[0].anomaly_id).toBe(2);
  });

  it("rejects items requests without a structure_id", async () => {
    setupSupabase({});

    const response = await GET(makeRequest("view=anomalies"), {
      params: Promise.resolve({}),
    });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.success).toBe(false);
  });

  it("returns an error response when the items query fails", async () => {
    setupSupabase({
      insp_anomalies: [{ data: null, error: { message: "db down", code: "XX000" } }],
    });

    const response = await GET(makeRequest("view=anomalies&structure_id=7"), {
      params: Promise.resolve({}),
    });

    expect(response.status).toBe(500);
  });
});

describe("GET /api/anomalies-findings?mode=counts", () => {
  it("aggregates per-structure anomaly/finding counts from insp_anomalies", async () => {
    const supabase = setupSupabase({
      insp_anomalies: [
        {
          data: [
            { record_category: "ANOMALY", anomaly_ref_no: "2026 / BEP-A / A-001", insp_records: { structure_id: 7 } },
            { record_category: "ANOMALY", anomaly_ref_no: "2026 / BEP-A / A-002", insp_records: { structure_id: 7 } },
            { record_category: "FINDING", anomaly_ref_no: "2026 / BEP-A / F-001", insp_records: { structure_id: 7 } },
            { record_category: null, anomaly_ref_no: "2026 / BEP-A / F-002", insp_records: { structure_id: 7 } },
            { record_category: "ANOMALY", anomaly_ref_no: "2026 / BEP-B / A-001", insp_records: { structure_id: 9 } },
            { record_category: "FINDING", anomaly_ref_no: "2026 / BEP-B / F-001", insp_records: { structure_id: 9 } },
            // Null structure -> ignored entirely.
            { record_category: "ANOMALY", anomaly_ref_no: "A-003", insp_records: { structure_id: null } },
          ],
          error: null,
        },
      ],
    });

    const response = await GET(makeRequest("mode=counts"), {
      params: Promise.resolve({}),
    });
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(json.data).toEqual([
      { structure_id: 7, anomalies: 2, findings: 2 },
      { structure_id: 9, anomalies: 1, findings: 1 },
    ]);

    expect(supabase.calls.map((c) => c.table)).toEqual(["insp_anomalies"]);
  });
});

describe("GET /api/anomalies-findings?mode=summary", () => {
  it("aggregates split total/open/rectified counts by structure and jobpack using record_category and F/A ref", async () => {
    setupSupabase({
      insp_anomalies: [
        {
          data: [
            { anomaly_id: 1, status: "OPEN", is_rectified: false, record_category: "ANOMALY", anomaly_ref_no: "2026 / BEP-A / A-001", insp_records: { structure_id: 7, jobpack_id: 10 } },
            { anomaly_id: 2, status: "CLOSED", is_rectified: true, record_category: "ANOMALY", anomaly_ref_no: "2026 / BEP-A / A-002R", insp_records: { structure_id: 7, jobpack_id: 10 } },
            { anomaly_id: 3, status: "OPEN", is_rectified: false, record_category: null, anomaly_ref_no: "2026 / BEP-A / A-003", insp_records: { structure_id: 7, jobpack_id: null } },
            { anomaly_id: 4, status: "OPEN", is_rectified: false, record_category: "FINDING", anomaly_ref_no: "2026 / BEP-A / F-001", insp_records: { structure_id: 7, jobpack_id: 10 } },
            { anomaly_id: 5, status: "CLOSED", is_rectified: true, record_category: null, anomaly_ref_no: "2026 / BEP-A / F-002R", insp_records: { structure_id: 7, jobpack_id: 10 } },
          ],
          error: null,
        },
      ],
    });

    const response = await GET(makeRequest("mode=summary"), {
      params: Promise.resolve({}),
    });
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(json.data).toEqual([
      {
        structure_id: 7,
        jobpack_id: 10,
        anomalies: { total: 2, open: 1, rectified: 1 },
        findings: { total: 2, open: 1, rectified: 1 },
      },
      {
        structure_id: 7,
        jobpack_id: null,
        anomalies: { total: 1, open: 1, rectified: 0 },
        findings: { total: 0, open: 0, rectified: 0 },
      },
    ]);
  });
});

describe("GET /api/anomalies-findings?id= (deep link)", () => {
  it("fetches a single record by primary key without pagination", async () => {
    const supabase = setupSupabase({
      insp_anomalies: [{ data: [ANOMALIES[1]], error: null }],
    });

    const response = await GET(makeRequest("view=anomalies&structure_id=7&id=101"), {
      params: Promise.resolve({}),
    });
    const json = await response.json();

    // Plain apiSuccess envelope (no pagination) — the view treats this as a
    // single deep-linked record, not a scroll-to-load page.
    expect(json.success).toBe(true);
    expect(json.data).toEqual(ANOMALIES[1]);
    expect(json.pagination).toBeUndefined();

    const query = supabase.calls.find((c) => c.table === "insp_anomalies")!.query;
    expect(query.eq).toHaveBeenCalledWith("anomaly_id", 101);
    expect(query.limit).toHaveBeenCalledWith(1);
  });

  it("rejects a non-numeric id", async () => {
    setupSupabase({});

    const response = await GET(makeRequest("view=anomalies&structure_id=7&id=abc"), {
      params: Promise.resolve({}),
    });

    expect(response.status).toBe(400);
  });
});

describe("GET /api/anomalies-findings?mode=history", () => {
  it("returns cross-campaign history for a QID sorted latest-first including findings and rectified records", async () => {
    const supabase = setupSupabase({
      structure_components: [
        {
          data: [
            { id: 11, q_id: "LEG-A1" },
            { id: 22, q_id: "LEG-A1" },
          ],
          error: null,
        },
      ],
      insp_anomalies: [
        {
          data: [
            {
              anomaly_id: 200,
              anomaly_ref_no: "2024 / JP-24 / F-001",
              record_category: "FINDING",
              status: "CLOSED",
              is_rectified: true,
              inspection: { insp_id: 1, component_id: 11, inspection_date: "2024-06-10" },
            },
            {
              anomaly_id: 300,
              anomaly_ref_no: "2026 / JP-26 / A-005",
              record_category: "ANOMALY",
              status: "OPEN",
              is_rectified: false,
              inspection: { insp_id: 2, component_id: 22, inspection_date: "2026-03-15" },
            },
            {
              anomaly_id: 250,
              anomaly_ref_no: "2025 / JP-25 / A-002R",
              record_category: "ANOMALY",
              status: "CLOSED",
              is_rectified: true,
              inspection: { insp_id: 3, component_id: 11, inspection_date: "2025-05-01" },
            },
          ],
          error: null,
        },
      ],
      attachment: [{ data: [], error: null }],
      insp_media: [
        { data: [], error: null },
        { data: [], error: null },
      ],
    });

    const response = await GET(
      makeRequest("mode=history&structure_id=7&q_id=LEG-A1&include_findings=1&include_evidence=1"),
      { params: Promise.resolve({}) }
    );
    const json = await response.json();

    expect(json.success).toBe(true);
    expect(json.data.map((r: any) => r.anomaly_id)).toEqual([300, 250, 200]);
    expect(json.data.map((r: any) => r.normalized_category)).toEqual([
      "ANOMALY",
      "ANOMALY",
      "FINDING",
    ]);

    const anomQuery = supabase.calls.find((c) => c.table === "insp_anomalies")!.query;
    expect(anomQuery.in).toHaveBeenCalledWith("inspection.component_id", [11, 22]);
  });

  it("rejects history requests missing structure_id or q_id/component_id", async () => {
    setupSupabase({});

    const res1 = await GET(makeRequest("mode=history&q_id=LEG-A1"), {
      params: Promise.resolve({}),
    });
    expect(res1.status).toBe(400);

    const res2 = await GET(makeRequest("mode=history&structure_id=7"), {
      params: Promise.resolve({}),
    });
    expect(res2.status).toBe(400);
  });
});
