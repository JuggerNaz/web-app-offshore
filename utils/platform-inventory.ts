export interface StructureInventoryCounts {
  conduct: number;
  pileint: number;
  pileskt: number;
  fender: number; // Boat Landing
  riser: number;
  sump: number;
  caisson: number;
  an_qty: number;
  crane: number;
  riser_guards: number;
  flood_valves: number;
  clamps_supports: number;
  cgf: number;
}

export const EMPTY_INVENTORY_COUNTS: StructureInventoryCounts = {
  conduct: 0,
  pileint: 0,
  pileskt: 0,
  fender: 0,
  riser: 0,
  sump: 0,
  caisson: 0,
  an_qty: 0,
  crane: 0,
  riser_guards: 0,
  flood_valves: 0,
  clamps_supports: 0,
  cgf: 0,
};

function parseMetadata(meta: any): Record<string, any> {
  if (!meta) return {};
  if (typeof meta === "string") {
    try {
      return JSON.parse(meta);
    } catch {
      return {};
    }
  }
  if (typeof meta === "object" && !Array.isArray(meta)) {
    return meta;
  }
  return {};
}

export function isComponentActive(comp: any): boolean {
  if (!comp) return false;
  if (comp.is_deleted === true || comp.is_deleted === 1) return false;
  const md = parseMetadata(comp.metadata);
  if (md.del === 1 || md.del === "1" || md.is_deleted === true || md.deleted === true) {
    return false;
  }
  return true;
}

function getSearchableText(comp: any, md: Record<string, any>): string {
  return [
    comp.q_id,
    comp.id_no,
    md.description,
    md.desc,
    md.type,
    md.sub_type,
    md.pile_type,
    md.comp_type,
    md.name,
  ]
    .filter(Boolean)
    .join(" ")
    .toUpperCase();
}

export function computeStructureInventoryCounts(components: any[] | null | undefined): StructureInventoryCounts {
  const counts: StructureInventoryCounts = { ...EMPTY_INVENTORY_COUNTS };
  if (!Array.isArray(components) || components.length === 0) {
    return counts;
  }

  for (const comp of components) {
    if (!isComponentActive(comp)) continue;

    const code = String(comp.code || "").trim().toUpperCase();
    const md = parseMetadata(comp.metadata);
    const text = getSearchableText(comp, md);

    switch (code) {
      case "CD":
        counts.conduct += 1;
        break;
      case "PL":
        if (text.includes("SKIRT") || /\bSKT\b/.test(text)) {
          counts.pileskt += 1;
        } else {
          counts.pileint += 1;
        }
        break;
      case "BL":
      case "BO":
      case "FD":
      case "BB":
        counts.fender += 1;
        break;
      case "RS":
      case "HS":
        counts.riser += 1;
        break;
      case "SU":
      case "SM":
        counts.sump += 1;
        break;
      case "CS":
      case "CA":
        if (text.includes("SUMP")) {
          counts.sump += 1;
        } else {
          counts.caisson += 1;
        }
        break;
      case "AN":
      case "IA":
        counts.an_qty += 1;
        break;
      case "CR":
      case "PE":
        counts.crane += 1;
        break;
      case "RG":
      case "RGUARD":
      case "RISER_GUARD":
      case "RISERGUARD":
        counts.riser_guards += 1;
        break;
      case "FV":
        counts.flood_valves += 1;
        break;
      case "CL":
      case "PC":
      case "RB":
      case "SS":
        counts.clamps_supports += 1;
        break;
      case "CF":
      case "CGF":
        counts.cgf += 1;
        break;
      default:
        break;
    }
  }

  return counts;
}

/**
 * Recompute component inventory counts from structure_components and persist
 * the platform table's inventory columns so all consumers stay synchronized.
 */
export async function syncPlatformInventory(
  supabase: any,
  structureId: number | null | undefined
): Promise<StructureInventoryCounts | null> {
  const sid = Number(structureId);
  if (!sid || Number.isNaN(sid)) return null;

  try {
    const allRows: any[] = [];
    let page = 0;
    const pageSize = 1000;
    let hasMore = true;

    while (hasMore) {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      const { data, error } = await supabase
        .from("structure_components")
        .select("id, code, q_id, id_no, metadata, is_deleted")
        .eq("structure_id", sid)
        .or("is_deleted.is.null,is_deleted.eq.false")
        .range(from, to);

      if (error) {
        console.warn("[syncPlatformInventory] Failed to fetch components:", error.message);
        return null;
      }

      if (!data || data.length === 0) {
        hasMore = false;
      } else {
        allRows.push(...data);
        if (data.length < pageSize) {
          hasMore = false;
        } else {
          page++;
        }
      }
    }

    const counts = computeStructureInventoryCounts(allRows);

    const { error: updateError } = await supabase
      .from("platform")
      .update({
        conduct: counts.conduct,
        pileint: counts.pileint,
        pileskt: counts.pileskt,
        fender: counts.fender,
        riser: counts.riser,
        sump: counts.sump,
        caisson: counts.caisson,
        an_qty: counts.an_qty,
        crane: counts.crane,
      })
      .eq("plat_id", sid);

    if (updateError) {
      console.warn("[syncPlatformInventory] Failed to update platform counts:", updateError.message);
    }

    return counts;
  } catch (err) {
    console.warn("[syncPlatformInventory] Unexpected error:", err);
    return null;
  }
}
