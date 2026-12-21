export type AssetType = "platform" | "pipeline";

export interface AssetFieldChange {
  field: string;
  label: string;
  oldValue: string | number | boolean | null;
  newValue: string | number | boolean | null;
}

export const PLATFORM_FIELD_LABELS: Record<string, string> = {
  title: "Platform / Structure Name",
  pdesc: "Description",
  pfield: "Oil Field",
  inst_date: "Installation Date",
  depth: "Water Depth (m)",
  desg_life: "Design Life",
  plat_status: "Platform Status",
  ptype: "Type",
  process: "Function",
  material: "Material",
  cp_system: "CP System",
  corr_ctg: "Corrosion Coating",
  inst_ctr: "Installation Contractor",
  conduct: "Conductors",
  pileint: "Internal Piles",
  cslot: "Slots",
  fender: "Boat Landing",
  riser: "Risers",
  sump: "Sumps",
  pileskt: "Skirt Piles",
  caisson: "Caissons",
  an_qty: "Anodes",
  crane: "Cranes",
  st_north: "Northing",
  st_east: "Easting",
  north_angle: "True North Angle",
  nleg_t1: "First Leg (North Side)",
  nleg_t2: "Last Leg (North Side)",
  dleg: "Max Leg Diameter",
  wall_thk: "Max Wall Thickness",
  helipad: "Helipad",
  manned: "Manned",
  plegs: "Total Active Legs",
  def_unit: "Default Unit System",
};

export const PIPELINE_FIELD_LABELS: Record<string, string> = {
  title: "Pipeline Name / ID",
  pdesc: "Description",
  pfield: "Oil Field",
  depth: "Water Depth (m)",
  ptype: "Transported Medium",
  desg_life: "Design Life",
  inst_date: "Installation Date",
  pipe_type: "Pipeline Type",
  pipe_status: "Pipeline Status",
  process: "Process / Service Function",
  st_loc: "Start Location",
  st_fp: "Start KP",
  st_x: "Start Easting",
  st_y: "Start Northing",
  end_loc: "End Location",
  end_fp: "End KP",
  end_x: "End Easting",
  end_y: "End Northing",
  coord_system: "Coordinate System",
  datum: "Datum",
  utm_zone: "UTM Zone",
  plength: "Length",
  line_diam: "Diameter",
  material: "Material",
  cp_system: "CP System",
  corr_ctg: "Corrosion Coating",
  conc_ctg: "Concrete Coating",
  conc_ctg_per: "Concrete Coating %",
  desg_press: "Design Pressure",
  oper_press: "Operating Pressure",
  burial: "Line Buried %",
  inst_ctr: "Installation Contractor",
  wall_thk: "Wall Thickness",
  def_unit: "Default Unit System",
};

const IGNORED_AUDIT_FIELDS = new Set([
  "plat_id",
  "pipe_id",
  "id",
  "cr_date",
  "cr_user",
  "company_id",
  "created_at",
  "updated_at",
  "sent",
  "workunit",
  "metadata",
  "cslota",
  "slots",
  "oilfield",
  "oil_field",
]);

export function getAssetFieldLabel(assetType: AssetType, field: string): string {
  const map = assetType === "platform" ? PLATFORM_FIELD_LABELS : PIPELINE_FIELD_LABELS;
  if (map[field]) return map[field];
  if (/^leg_t(\d+)$/.test(field)) {
    const num = field.replace("leg_t", "");
    return `Leg ${num}`;
  }
  return field
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function normalizeAuditValue(field: string, value: any): string | number | boolean | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    if (field === "inst_date" && /^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
    return trimmed;
  }
  if (typeof value === "number") {
    return Number.isNaN(value) ? null : value;
  }
  if (typeof value === "boolean") {
    return value;
  }
  return String(value);
}

function valuesEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  if (!Number.isNaN(Number(a)) && !Number.isNaN(Number(b)) && String(a).trim() !== "" && String(b).trim() !== "") {
    return Number(a) === Number(b);
  }
  return String(a) === String(b);
}

export function diffAssetChanges(
  assetType: AssetType,
  before: Record<string, any> | null | undefined,
  after: Record<string, any> | null | undefined
): AssetFieldChange[] {
  if (!after) return [];
  const prev = before || {};
  const keys = new Set([...Object.keys(prev), ...Object.keys(after)]);
  const changes: AssetFieldChange[] = [];

  for (const key of Array.from(keys)) {
    if (IGNORED_AUDIT_FIELDS.has(key)) continue;
    // Only consider keys present in the updated payload so omitted fields aren't logged as cleared
    if (!(key in after)) continue;

    const oldVal = normalizeAuditValue(key, prev[key]);
    const newVal = normalizeAuditValue(key, after[key]);

    if (!valuesEqual(oldVal, newVal)) {
      changes.push({
        field: key,
        label: getAssetFieldLabel(assetType, key),
        oldValue: oldVal,
        newValue: newVal,
      });
    }
  }

  return changes;
}

export async function recordAssetChange(
  supabase: any,
  params: {
    assetType: AssetType;
    assetId: number;
    action: "CREATE" | "UPDATE";
    before?: Record<string, any> | null;
    after?: Record<string, any> | null;
    user?: any;
    companyId?: string | null;
  }
): Promise<void> {
  try {
    const { assetType, assetId, action, before, after, user, companyId } = params;
    if (!assetId || Number.isNaN(assetId)) return;

    const changes =
      action === "CREATE"
        ? diffAssetChanges(assetType, {}, after)
        : diffAssetChanges(assetType, before, after);

    if (action === "UPDATE" && changes.length === 0) {
      return;
    }

    const changedBy = user?.id || null;
    const changedByName =
      user?.user_metadata?.full_name ||
      user?.user_metadata?.name ||
      user?.email ||
      "System";

    const summary =
      action === "CREATE"
        ? `Created ${assetType} record`
        : `Updated ${changes.length} field${changes.length === 1 ? "" : "s"}: ${changes
            .slice(0, 4)
            .map((c) => c.label)
            .join(", ")}${changes.length > 4 ? ` +${changes.length - 4} more` : ""}`;

    const { error } = await supabase.from("asset_change_history").insert({
      asset_type: assetType,
      asset_id: assetId,
      action,
      changed_by: changedBy,
      changed_by_name: changedByName,
      changes,
      summary,
      ...(companyId ? { company_id: companyId } : {}),
    });

    if (error) {
      console.warn("[recordAssetChange] Failed to write audit log:", error.message);
    }
  } catch (err) {
    console.warn("[recordAssetChange] Unexpected error:", err);
  }
}
