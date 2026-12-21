"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";

const COMMON_LIB_CODES = [
  "MGI_SOFT",
  "MGI_HARD",
  "CCD",
  "CCO",
  "SURF_CND",
  "CLEANMET",
  "DEB_TYP",
  "DBMAT_TYP",
  "ANODE_TYPE",
  "ANODE_FORM",
  "ANODE_DEPLETION",
];

export function useLibOptions(fields: any[]) {
  const [libOptionsMap, setLibOptionsMap] = useState<Record<string, any[]>>({});

  useEffect(() => {
    const codes = Array.from(
      new Set([
        ...COMMON_LIB_CODES,
        ...(fields || []).map((f) => f?.lib_code).filter(Boolean),
      ])
    );

    if (codes.length === 0) return;

    let cancelled = false;
    const supabase = createClient();

    (async () => {
      try {
        const { data, error } = await supabase
          .from("u_lib_list")
          .select("lib_id, lib_code, lib_desc")
          .in("lib_code", codes);

        if (error || !data || cancelled) return;

        const map: Record<string, any[]> = {};
        data.forEach((row: any) => {
          if (!row.lib_code) return;
          if (!map[row.lib_code]) map[row.lib_code] = [];
          map[row.lib_code].push(row);
        });
        setLibOptionsMap(map);
      } catch (err) {
        console.warn("Failed to load library options:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fields]);

  return libOptionsMap;
}
