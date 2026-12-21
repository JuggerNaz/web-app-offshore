import inspectionTypesData from "@/utils/types/inspection-types.json";

export interface MissingFieldInfo {
  name: string;
  label: string;
  reason: string;
}

const sharedFields = ((inspectionTypesData as any)?.sharedFields || {}) as Record<string, any>;
const allSpecs = ((inspectionTypesData as any)?.inspectionTypes || []) as any[];

export function resolveInspectionSchemaFields(
  typeObj: any,
  iData: Record<string, any> = {},
  compCode?: string
): any[] {
  const typeCode = String(typeObj?.code || "").trim().toUpperCase();
  const normCompCode = String(compCode || "").trim().toUpperCase();
  const jsonSpec = allSpecs.find((s) => String(s.code || "").trim().toUpperCase() === typeCode);

  const resolveField = (prop: any): any => {
    if (!prop) return null;
    if (prop.$ref && sharedFields[prop.$ref]) {
      return {
        ...sharedFields[prop.$ref],
        ...prop,
        name: prop.name || sharedFields[prop.$ref].name || prop.$ref,
      };
    }
    const key = prop.name;
    if (key && sharedFields[key] && !prop.label) {
      return { ...sharedFields[key], ...prop };
    }
    return prop;
  };

  const findOverrideFields = (overrides: any): any[] | null => {
    if (!normCompCode || !Array.isArray(overrides)) return null;
    const match = overrides.find(
      (ov: any) =>
        Array.isArray(ov?.component_types) &&
        ov.component_types.some((ct: any) => String(ct || "").trim().toUpperCase() === normCompCode)
    );
    return match && Array.isArray(match.fields) && match.fields.length > 0 ? match.fields : null;
  };

  const defProps = typeObj?.default_properties;
  const dbOverrideFields = findOverrideFields(defProps?.component_overrides);
  const dataOverrideFields = findOverrideFields(iData?.component_overrides);
  const jsonOverrideFields = findOverrideFields(jsonSpec?.component_overrides);

  let rawFields: any[] = [];
  if (dbOverrideFields) {
    rawFields = dbOverrideFields;
  } else if (dataOverrideFields) {
    rawFields = dataOverrideFields;
  } else if (jsonOverrideFields) {
    rawFields = jsonOverrideFields;
  } else if (Array.isArray(defProps) && defProps.length > 0) {
    rawFields = defProps;
  } else if (defProps && Array.isArray(defProps.fields) && defProps.fields.length > 0) {
    rawFields = defProps.fields;
  } else if (Array.isArray(iData.fields) && iData.fields.length > 0) {
    rawFields = iData.fields;
  } else if (jsonSpec && Array.isArray(jsonSpec.fields)) {
    rawFields = jsonSpec.fields;
  }

  const specFieldByName = new Map<string, any>();
  const specSourceFields = jsonOverrideFields || jsonSpec?.fields;
  if (Array.isArray(specSourceFields)) {
    specSourceFields.forEach((f: any) => {
      const resolved = resolveField(f);
      if (resolved?.name) specFieldByName.set(resolved.name, resolved);
    });
  }

  const seen = new Set<string>();
  const fields: any[] = [];

  rawFields.forEach((rawProp: any) => {
    const resolved = resolveField(rawProp);
    const key = resolved?.name || resolved?.label;
    if (!key || key === "fields" || seen.has(key)) return;
    seen.add(key);
    const specMatch = specFieldByName.get(key);
    fields.push({
      ...specMatch,
      ...resolved,
      name: resolved.name || key,
      label: resolved.label || specMatch?.label || sharedFields[key]?.label || key,
    });
  });

  return fields;
}

function isBlank(val: any): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === "string") return val.trim() === "";
  if (Array.isArray(val)) return val.length === 0;
  return false;
}

export function isEligibleForRequiredFieldCheck(rec: any): boolean {
  const st = String(rec?.status || "").trim().toUpperCase();
  if (
    st === "COMPLETED" ||
    st === "COMPLETE" ||
    st === "ANOMALY" ||
    st === "HAS_ANOMALY" ||
    st === "FINDING" ||
    st === "FINDINGS"
  ) {
    return true;
  }
  return Boolean(rec?.has_anomaly);
}

const MGI_CLOCK_POSITION_KEYS = [
  "mgi_hard_thickness_at_12",
  "mgi_hard_thickness_at_3",
  "mgi_hard_thickness_at_6",
  "mgi_hard_thickness_at_9",
  "mgi_soft_thickness_at_12",
  "mgi_soft_thickness_at_3",
  "mgi_soft_thickness_at_6",
  "mgi_soft_thickness_at_9",
];

const MGROW_CIRCUMFERENCE_KEYS = [
  "circumferential_measurement_5m_above",
  "circumferential_measurement_0m",
  "circumferential_measurement_5m_below",
  "effective_thickness",
  "growth_circum",
];

const MGROW_SKIP_GENERIC_REQUIRED = new Set([
  ...MGI_CLOCK_POSITION_KEYS,
  ...MGROW_CIRCUMFERENCE_KEYS,
  "mgi_hard_growth",
  "mgi_soft_growth",
  "hard_circum",
  "soft_circum",
  "coating_damage",
  "nominal_diameter",
]);

/**
 * Evaluates an inspection record for missing mandatory / task-specific fields.
 */
export function getMissingRequiredFields(rec: any): MissingFieldInfo[] {
  if (!rec || !isEligibleForRequiredFieldCheck(rec)) return [];

  const iData = rec.inspection_data || {};
  const typeObj = Array.isArray(rec.inspection_type) ? rec.inspection_type[0] : rec.inspection_type;
  const compObj = Array.isArray(rec.component) ? rec.component[0] : rec.component;

  const typeCode = String(typeObj?.code || rec.inspection_type_code || "").trim().toUpperCase();
  const typeName = String(typeObj?.name || "").trim().toUpperCase();
  const compCode = String(compObj?.code || "").trim().toUpperCase();

  const schemaFields = resolveInspectionSchemaFields(typeObj, iData, compCode);
  const missing: MissingFieldInfo[] = [];
  const addedKeys = new Set<string>();

  const addMissing = (name: string, label: string, reason: string) => {
    if (addedKeys.has(name)) return;
    addedKeys.add(name);
    missing.push({ name, label, reason });
  };

  const isRmgi = typeCode === "RMGI";
  const isMgrow = typeCode === "MGROW";

  // 1. Any field explicitly marked required: true in the inspection schema
  // (Skip MGROW's mutually-exclusive circumference/clock fields here; handled by MGROW rule below)
  schemaFields.forEach((f) => {
    if (f.required === true) {
      if (isMgrow && MGROW_SKIP_GENERIC_REQUIRED.has(f.name)) return;
      const val = iData[f.name] ?? iData[f.label];
      if (isBlank(val)) {
        addMissing(f.name, f.label || f.name, "Mandatory field in inspection schema");
      }
    }
  });

  // 2. Anode inspection OR GVI/CVI on an Anode component (AN) -> Anode Depletion required
  const isAnodeInspection =
    typeCode.includes("ANODE") ||
    typeName.includes("ANODE") ||
    (compCode === "AN" && (typeCode.includes("GVI") || typeCode.includes("CVI") || typeCode === "GVINS" || typeCode === "CVINS"));

  if (isAnodeInspection) {
    const depVal =
      iData.anode_depletion ??
      iData.anode_depletion_percent ??
      iData.depletion ??
      iData.depletion_percent;
    if (isBlank(depVal)) {
      const targetKey = schemaFields.some((f) => f.name === "anode_depletion_percent")
        ? "anode_depletion_percent"
        : "anode_depletion";
      addMissing(targetKey, "Anode Depletion", "Required for Anode / GVI on Anode inspection");
    }
  }

  // 3. RMGI & MGROW Marine Growth Rules
  if (isRmgi) {
    // RMGI: if ALL MGI clock-position readings are missing, display as missing
    const hasAnyClockReading = MGI_CLOCK_POSITION_KEYS.some((k) => !isBlank(iData[k]));
    if (!hasAnyClockReading) {
      addMissing(
        "mgi_hard_thickness_at_12",
        "MGI Clock Position Readings",
        "All MGI clock position readings (12, 3, 6, 9 o'clock) are missing for RMGI"
      );
    }
  } else if (isMgrow) {
    // MGROW: if circumference reading exists, clock-position MGI reading can be neglected;
    // if BOTH circumference and clock-position readings are missing, list it down.
    const hasCircumReading = MGROW_CIRCUMFERENCE_KEYS.some((k) => !isBlank(iData[k]));
    const hasClockReading = MGI_CLOCK_POSITION_KEYS.some((k) => !isBlank(iData[k]));
    if (!hasCircumReading && !hasClockReading) {
      addMissing(
        "circumferential_measurement_0m",
        "Circumferential / Clock Position MGI Reading",
        "Both circumferential measurement and clock position MGI readings are missing for MGROW"
      );
    }
  } else if (["MGI", "MG"].includes(typeCode) || typeName.includes("MARINE GROWTH")) {
    const softVal = iData.marine_growth_soft ?? iData.soft_marine_growth;
    const hardVal = iData.marine_growth_hard ?? iData.hard_marine_growth;
    const genericVal = iData.marine_growth ?? iData.mgi;
    if (isBlank(softVal) && isBlank(hardVal) && isBlank(genericVal)) {
      addMissing("marine_growth_soft", "Soft Marine Growth", "Marine growth reading required");
      addMissing("marine_growth_hard", "Hard Marine Growth", "Marine growth reading required");
    }
  }

  // 4. Component Condition (when schema includes component_condition or for visual inspections)
  const hasCompCondInSchema = schemaFields.some((f) => f.name === "component_condition");
  const isVisualInspection =
    typeCode.includes("GVI") ||
    typeCode.includes("CVI") ||
    typeCode === "SZONE" ||
    typeName.includes("VISUAL");

  if (hasCompCondInSchema || isVisualInspection) {
    const condVal = iData.component_condition ?? iData.overall_condition;
    if (isBlank(condVal)) {
      addMissing("component_condition", "Component Condition", "Component condition is required");
    }
  }

  // 5. CP Survey -> CP Reading required
  if (typeCode === "CP" || typeCode === "CPS" || typeCode === "CP_SURVEY" || typeName.includes("CATHODIC")) {
    const cpVal = iData.cp_rdg ?? iData.cp_reading ?? iData["CP Rdg (mV)"] ?? iData.cp_reading_mv ?? iData.cp;
    if (isBlank(cpVal) && (!Array.isArray(iData.cp_readings) || iData.cp_readings.length === 0)) {
      addMissing("cp_rdg", "CP Rdg (mV)", "CP potential reading required for CP survey");
    }
  }

  // 6. UT Wall Thickness -> Nominal Thickness or UT reading required
  if (typeCode === "UT" || typeCode === "UTWT" || typeName.includes("WALL THICKNESS")) {
    const hasUtReading =
      !isBlank(iData.ut_3_o_clock) ||
      !isBlank(iData.ut_6_o_clock) ||
      !isBlank(iData.ut_9_o_clock) ||
      !isBlank(iData.ut_12_o_clock) ||
      !isBlank(iData.thickness) ||
      (Array.isArray(iData.ut_readings) && iData.ut_readings.length > 0) ||
      (Array.isArray(iData.ut_readings_additional) && iData.ut_readings_additional.length > 0);
    if (!hasUtReading) {
      addMissing("ut_readings", "UT Thickness Readings", "At least one UT thickness reading is required");
    }
  }

  // 7. Cleaning -> Cleaning Method required if in schema
  if (schemaFields.some((f) => f.name === "cleaning_method") && (typeCode.includes("CLEAN") || typeCode === "CLN")) {
    if (isBlank(iData.cleaning_method)) {
      addMissing("cleaning_method", "Cleaning Method", "Cleaning method is required for cleaning tasks");
    }
  }

  return missing;
}

export function isDepletion50OrAbove(val: any): boolean {
  if (val === null || val === undefined || val === "") return false;
  const str = String(val).trim();
  if (/^(50\s*-\s*75|75\s*-\s*100|>\s*50|50\+|100)/i.test(str)) return true;
  if (/^(0\s*-\s*25|25\s*-\s*50|<\s*25|<\s*50)/i.test(str)) return false;
  const num = parseFloat(str.replace(/[^0-9.-]/g, ""));
  return !isNaN(num) && num >= 50;
}

export function isAnodeReplaced(props: Record<string, any> | null | undefined): boolean {
  if (!props) return false;
  const rep = props.replaced ?? props.anode_replaced ?? props.is_replaced;
  if (rep === true || String(rep).toLowerCase() === "true" || String(rep).toLowerCase() === "yes") {
    return true;
  }
  return false;
}

export function isReplacedAnodeDepletionInvalid(val: any, props: Record<string, any> | null | undefined): boolean {
  return isAnodeReplaced(props) && isDepletion50OrAbove(val);
}

export interface DetectedAnomalyAlert {
  field: string;
  label: string;
  value: string;
  reason: string;
}

/**
 * Evaluates entered inspection_data values against standard offshore anomaly thresholds.
 */
export function detectPotentialAnomalies(formValues: Record<string, any>): DetectedAnomalyAlert[] {
  const alerts: DetectedAnomalyAlert[] = [];
  if (!formValues) return alerts;

  const depVal = formValues.anode_depletion ?? formValues.anode_depletion_percent;
  if (!isBlank(depVal) && isDepletion50OrAbove(depVal) && !isAnodeReplaced(formValues)) {
    alerts.push({
      field: "anode_depletion",
      label: "Anode Depletion",
      value: String(depVal),
      reason: "Anode depletion is 50% or above, which typically constitutes an anode anomaly.",
    });
  }

  const cpVal = formValues.cp_rdg ?? formValues.cp_reading ?? formValues["CP Rdg (mV)"];
  if (!isBlank(cpVal)) {
    const num = parseFloat(String(cpVal));
    if (!isNaN(num) && num > -800) {
      alerts.push({
        field: "cp_rdg",
        label: "CP Reading",
        value: `${cpVal} mV`,
        reason: "CP potential is less negative than -800 mV (potential under-protection).",
      });
    }
  }

  const condVal = formValues.component_condition ?? formValues.overall_condition;
  if (!isBlank(condVal)) {
    const upper = String(condVal).toUpperCase();
    if (/(POOR|DAMAG|SEVERE|BROKEN|CRACK|MISSING|BUCKL|CORROD|DETACH|DEFECT)/.test(upper)) {
      alerts.push({
        field: "component_condition",
        label: "Component Condition",
        value: String(condVal),
        reason: "Adverse component condition selected.",
      });
    }
  }

  const fmdVal = formValues.fmd_reading ?? formValues.flooded_status ?? formValues.result;
  if (!isBlank(fmdVal) && /\bFLOODED\b/i.test(String(fmdVal)) && !/\bUNFLOODED\b/i.test(String(fmdVal))) {
    alerts.push({
      field: "fmd_reading",
      label: "FMD Status",
      value: String(fmdVal),
      reason: "Flooded member condition detected.",
    });
  }

  return alerts;
}
