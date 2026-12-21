"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { PipelineSchema } from "@/utils/schemas/zod";
import { FormFieldWrap } from "./form-field-wrap";
import { fetcher } from "@/utils/utils";
import useSWR, { mutate } from "swr";
import { toast } from "sonner";
import { useRouter, useParams } from "next/navigation";
import { Save, Info, Settings, MapPin, Ruler, Layers, Package, Globe, Activity, Calculator } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getUnitOptions, getDefaultUnit } from "@/utils/unit-helpers";
import { getAssetFieldLabel } from "@/utils/asset-audit";
import { useEffect, useMemo, useState } from "react";

type Props = {
  data?: any; //TODO: use real type rather than any
  onDirtyChange?: (isDirty: boolean) => void;
};

export default function Spec1Pipeline({ data, onDirtyChange }: Props) {
  const router = useRouter();
  const params = useParams();
  const structureId = params?.id !== "new" ? params?.id : null;

  const {
    data: libData,
    error: libError,
    isLoading: libLoading,
  } = useSWR(`/api/library/${"OILFIELD,PIPE_FUN"}`, fetcher);

  const {
    data: settingsData,
    error: settingsError,
    isLoading: settingsLoading,
  } = useSWR("/api/company-settings", fetcher);

  const {
    data: componentsData,
  } = useSWR(structureId ? `/api/structure-components/${structureId}` : null, fetcher);

  const normalizeDate = (value: string | null | undefined) => {
    if (!value) return "";
    if (typeof value === "string") {
      const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
      if (match) return match[1];
    }
    const d = new Date(value);
    if (isNaN(d.getTime())) return "";
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, "0");
    const da = String(d.getDate()).padStart(2, "0");
    return `${yr}-${mo}-${da}`;
  };

  const initialData = data
    ? {
        ...data,
        inst_date: normalizeDate((data as any).inst_date),
        pipe_type: (data as any).pipe_type ?? undefined,
        pipe_status: (data as any).pipe_status ?? undefined,
        process: (data as any).process ?? undefined,
        coord_system: (data as any).coord_system ?? "",
        datum: (data as any).datum ?? "",
        utm_zone: (data as any).utm_zone ?? "",
      }
    : data;

  const form = useForm<z.infer<typeof PipelineSchema>>({
    resolver: zodResolver(PipelineSchema),
    defaultValues: initialData,
  });

  // Re-sync form state when SWR data loads or changes
  useEffect(() => {
    if (data) {
      form.reset({
        ...data,
        inst_date: normalizeDate((data as any).inst_date),
        pipe_type: (data as any).pipe_type ?? undefined,
        pipe_status: (data as any).pipe_status ?? undefined,
        process: (data as any).process ?? undefined,
        coord_system: (data as any).coord_system ?? "",
        datum: (data as any).datum ?? "",
        utm_zone: (data as any).utm_zone ?? "",
      });
    }
  }, [data, form]);

  const currentProcessValue = form.watch("process");
  const processOptions = useMemo(() => {
    const excludedStatusCodes = new Set(["ABANDONED", "SHUTDOWN", "UNDER REPAIR"]);
    const libOptions = (libData?.data || [])
      .filter(
        (x: any) =>
          x.lib_code === "PIPE_FUN" &&
          x.lib_id &&
          !excludedStatusCodes.has(String(x.lib_id).trim().toUpperCase())
      )
      .map((x: any) => ({
        label: x.lib_desc ? `${x.lib_desc} (${x.lib_id})` : x.lib_id,
        value: String(x.lib_id),
      }));

    const baseOptions =
      libOptions.length > 0
        ? libOptions
        : [
            { label: "Flowline", value: "FLOWLINE" },
            { label: "Export Pipeline", value: "EXPORT" },
            { label: "Oil Gathering Line", value: "OIL GATHER" },
            { label: "Gas Gathering Line", value: "GAS GATHER" },
            { label: "Gas Lift Line", value: "GAS LIFT" },
            { label: "Gas Injection Line", value: "GAS INJECT" },
            { label: "Water Injection Line", value: "WATER INJECT" },
            { label: "Test Flow Line", value: "TF" },
            { label: "Vent Line", value: "VENT LINE" },
            { label: "Effluent Line", value: "EFFLUENT" },
          ];

    const seen = new Set(baseOptions.map((o: { value: string }) => o.value));
    if (currentProcessValue && !seen.has(currentProcessValue)) {
      return [{ label: currentProcessValue, value: currentProcessValue }, ...baseOptions];
    }
    return baseOptions;
  }, [libData, currentProcessValue]);

  const defUnit = form.watch("def_unit") || settingsData?.data?.def_unit || "METRIC";
  const isImperial = defUnit === "IMPERIAL";

  // Sync the form's def_unit field with company settings if not already set (e.g. for new assets)
  useEffect(() => {
    if (!settingsLoading && settingsData?.data) {
      const currentVal = form.getValues("def_unit");
      if (!currentVal) {
        form.setValue("def_unit", settingsData.data.def_unit || "METRIC");
      }
    }
  }, [settingsData, settingsLoading, form]);

  // Transient unit state
  const [units, setUnits] = useState({
    depth: "m",
    desg_life: "years",
    st_fp: "km",
    st_x: "m",
    st_y: "m",
    end_fp: "km",
    end_x: "m",
    end_y: "m",
    plength: "km",
    line_diam: "mm",
    wall_thk: "mm",

    conc_ctg_per: "%",
    desg_press: "bar",
    oper_press: "bar",
    burial: "%",
    span_cons: "m",
    span_oper: "m"
  });

  const watchedStartKp = form.watch("st_fp");
  const watchedEndKp = form.watch("end_fp");
  const [isManualLength, setIsManualLength] = useState<boolean>(false);

  const kpCalculatedLength = useMemo(() => {
    const hasStart = watchedStartKp !== null && watchedStartKp !== undefined && String(watchedStartKp).trim() !== "";
    const hasEnd = watchedEndKp !== null && watchedEndKp !== undefined && String(watchedEndKp).trim() !== "";
    if (!hasStart || !hasEnd) return null;

    const startNum = Number(watchedStartKp);
    const endNum = Number(watchedEndKp);
    if (Number.isNaN(startNum) || Number.isNaN(endNum)) return null;

    const toMeters = (val: number, unit: string) => {
      switch (String(unit || "km").toLowerCase()) {
        case "km": return val * 1000;
        case "m": return val;
        case "mi":
        case "mile":
        case "miles": return val * 1609.344;
        case "nm": return val * 1852;
        case "ft": return val * 0.3048;
        default: return val * 1000;
      }
    };
    const fromMeters = (meters: number, unit: string) => {
      switch (String(unit || "km").toLowerCase()) {
        case "km": return meters / 1000;
        case "m": return meters;
        case "mi":
        case "mile":
        case "miles": return meters / 1609.344;
        case "nm": return meters / 1852;
        case "ft": return meters / 0.3048;
        default: return meters / 1000;
      }
    };

    const diffMeters = Math.abs(toMeters(endNum, units.end_fp) - toMeters(startNum, units.st_fp));
    const converted = fromMeters(diffMeters, units.plength);
    return Number(converted.toFixed(3));
  }, [watchedStartKp, watchedEndKp, units.st_fp, units.end_fp, units.plength]);

  // If the user hasn't manually overridden length, auto-update plength when KP values change
  useEffect(() => {
    if (isManualLength || kpCalculatedLength === null) return;
    const isKpDirty = Boolean(form.formState.dirtyFields.st_fp || form.formState.dirtyFields.end_fp);
    const currentLen = form.getValues("plength");
    const isLenEmpty = currentLen === null || currentLen === undefined || String(currentLen).trim() === "";
    if ((isKpDirty || isLenEmpty) && Number(currentLen) !== kpCalculatedLength) {
      form.setValue("plength", kpCalculatedLength, { shouldDirty: isKpDirty });
    }
  }, [kpCalculatedLength, isManualLength, form]);

  const handleCalculateLengthFromKp = () => {
    if (kpCalculatedLength === null) return;
    setIsManualLength(false);
    form.setValue("plength", kpCalculatedLength, { shouldDirty: true });
    toast.success(`Pipeline length calculated from KP: ${kpCalculatedLength} ${units.plength}`);
  };

  useEffect(() => {
    if (!settingsLoading && settingsData?.data) {
      setUnits({
        depth: getDefaultUnit("LENGTH", isImperial, "depth") || "m",
        desg_life: getDefaultUnit("TIME", isImperial) || "years",
        st_fp: getDefaultUnit("DISTANCE", isImperial, "st_fp") || "km",
        st_x: getDefaultUnit("LENGTH", isImperial, "st_x") || "m",
        st_y: getDefaultUnit("LENGTH", isImperial, "st_y") || "m",
        end_fp: getDefaultUnit("DISTANCE", isImperial, "end_fp") || "km",
        end_x: getDefaultUnit("LENGTH", isImperial, "end_x") || "m",
        end_y: getDefaultUnit("LENGTH", isImperial, "end_y") || "m",
        plength: getDefaultUnit("DISTANCE", isImperial, "plength") || "km",
        line_diam: getDefaultUnit("LENGTH", isImperial, "line_diam") || "mm",
        wall_thk: getDefaultUnit("LENGTH", isImperial, "wall_thk") || "mm",

        conc_ctg_per: getDefaultUnit("PERCENT", isImperial) || "%",
        desg_press: getDefaultUnit("PRESSURE", isImperial) || "bar",
        oper_press: getDefaultUnit("PRESSURE", isImperial) || "bar",
        burial: getDefaultUnit("PERCENT", isImperial) || "%",
        span_cons: getDefaultUnit("LENGTH", isImperial, "span_cons") || "m",
        span_oper: getDefaultUnit("LENGTH", isImperial, "span_oper") || "m"
      });
    }
  }, [isImperial, settingsLoading, settingsData]);

  const renderUnitSelect = (fieldName: keyof typeof units, category: string) => {
    if (category.toUpperCase() === "PERCENT") {
      return <span className="mb-2 text-[10px] text-muted-foreground font-black lowercase">{units[fieldName]}</span>;
    }
    const options = getUnitOptions(category, isImperial);
    if (!options || options.length === 0) return <span className="mb-2 text-[10px] text-muted-foreground font-black lowercase">{units[fieldName]}</span>;

    return (
      <div className="mb-1.5 min-w-[50px]">
        <Select 
          value={units[fieldName]} 
          onValueChange={(val) => setUnits(prev => ({ ...prev, [fieldName]: val }))}
        >
          <SelectTrigger className="h-7 border-none bg-slate-100/50 dark:bg-slate-900/50 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 transition-colors text-[10px] font-black tracking-tighter rounded-lg px-2 shadow-none focus:ring-0 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between w-full gap-1">
              <span className="truncate">{units[fieldName] || options[0]}</span>
            </div>
          </SelectTrigger>
          <SelectContent className="rounded-xl border-slate-200 dark:border-slate-800">
            {options.map((opt) => (
              <SelectItem key={opt} value={opt} className="text-[10px] font-bold">
                {opt}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };

  // Report dirty state to parent for unsaved changes guard
  useEffect(() => {
    onDirtyChange?.(form.formState.isDirty);
  }, [form.formState.isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const onInvalid = (errors: Record<string, any>) => {
    const errorFields = Object.keys(errors).map((key) => getAssetFieldLabel("pipeline", key));
    const firstKey = Object.keys(errors)[0];
    const firstMsg = firstKey ? errors[firstKey]?.message : "";
    toast.error(
      `Please fix errors in: ${errorFields.join(", ")}${firstMsg ? ` (${firstMsg})` : ""}`
    );
    if (firstKey) {
      const el = document.querySelector(`[name="${firstKey}"]`) as HTMLElement | null;
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus?.();
    }
  };

  const onSubmit = async (values: z.infer<typeof PipelineSchema>) => {
    if (values.pipe_id === 0) {
      const res = await fetch("/api/pipeline", {
        method: "POST",
        body: JSON.stringify(values),
        headers: {
          "Content-Type": "application/json",
        },
      });
      if (res.ok) {
        const data = await res.json();
        toast.success("Pipeline created successfully");
        form.reset(values);
        onDirtyChange?.(false);
        mutate(`/api/pipeline/${values.pipe_id}`);
        router.push(`/dashboard/field/pipeline/${data.data.pipe_id}`);
      } else {
        const errData = await res.json().catch(() => null);
        const errMsg = errData?.error ? `: ${errData.error}` : "";
        toast.error(`Failed to create pipeline${errMsg}`);
      }
    } else {
      const res = await fetch(`/api/pipeline/${values.pipe_id}`, {
        method: "PUT",
        body: JSON.stringify(values),
        headers: {
          "Content-Type": "application/json",
        },
      });
      if (res.ok) {
        toast.success("Pipeline updated successfully");
        form.reset(values);
        onDirtyChange?.(false);
        mutate(`/api/pipeline/${values.pipe_id}`);
        mutate(`/api/asset-history/pipeline/${values.pipe_id}`);
      } else {
        const errData = await res.json().catch(() => null);
        const errMsg = errData?.error ? `: ${errData.error}` : "";
        toast.error(`Failed to update pipeline${errMsg}`);
      }
    }
  };

  if (libError || settingsError) return <div>failed to load library data</div>;
  if (libLoading || settingsLoading) return <div>loading...</div>;

  // Compute Span Table Rows
  const ppComponents = componentsData?.data
    ?.filter((c: any) => c.code?.toLowerCase() === "pp" && (c.metadata?.start_kp != null || c.metadata?.end_kp != null))
    .sort((a: any, b: any) => Number(a.metadata?.start_kp || 0) - Number(b.metadata?.start_kp || 0)) || [];

  const spanRows: any[] = [];
  for (const comp of ppComponents) {
    const startKP = comp.metadata?.start_kp !== undefined ? comp.metadata.start_kp : 0;
    const endKP = comp.metadata?.end_kp !== undefined ? comp.metadata.end_kp : 0;
    spanRows.push({
      range: `${startKP} - ${endKP}`,
      cons_span: comp.metadata?.additionalInfo?.cons_span || "N/A",
      oper_span: comp.metadata?.additionalInfo?.oper_span || "N/A",
      wall_thk: comp.metadata?.additionalInfo?.wall_thk || "N/A",
      pipe_mat: comp.metadata?.additionalInfo?.pipe_mat || "N/A",
      corr_ctg: comp.metadata?.additionalInfo?.corr_ctg || "N/A",
      kp_unit: comp.metadata?.start_kp_unit || comp.metadata?.end_kp_unit || comp.metadata?.kp_unit || "km",
      id: comp.id
    });
  }

  return (
    <Form {...form}>
      <form
        id="asset-form"
        onSubmit={form.handleSubmit(onSubmit, onInvalid)}
        className="space-y-6 max-w-7xl mx-auto p-4 sm:p-6"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-12 space-y-6">
            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center gap-2 space-y-0 py-4">
                <Info className="h-5 w-5 text-blue-500" />
                <CardTitle className="text-lg">General Information</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 pt-2">
                <FormFieldWrap label="Pipeline Name / ID" name="title" form={form} placeholder="Enter pipeline name or ID" />
                <FormFieldWrap label="Description" name="pdesc" form={form} placeholder="Detailed pipeline description" />
                
                <FormFieldWrap
                  label="Oil Field"
                  name="pfield"
                  options={libData.data
                    .filter((x: any) => x.lib_code == "OILFIELD")
                    .map((x: any) => ({ label: x.lib_desc, value: x.lib_id }))}
                  form={form}
                  ftype="select"
                />
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <FormFieldWrap label="Water Depth (m)" name="depth" form={form} type="number" />
                  </div>
                  {renderUnitSelect("depth", "LENGTH")}
                </div>

                <FormFieldWrap label="Transported Medium" name="ptype" form={form} placeholder="e.g. Crude Oil, Natural Gas, Water" />
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <FormFieldWrap label="Design Life" name="desg_life" form={form} type="number" />
                  </div>
                  {renderUnitSelect("desg_life", "TIME")}
                </div>

                <FormFieldWrap
                  label="Installation Date"
                  name="inst_date"
                  form={form}
                  type="date"
                />
                <FormFieldWrap
                  label="Pipeline Type"
                  name="pipe_type"
                  options={[
                    { label: "Oil", value: "Oil" },
                    { label: "Gas", value: "Gas" },
                    { label: "Water Injection", value: "Water Injection" },
                    { label: "Multiphase", value: "Multiphase" },
                  ]}
                  form={form}
                  ftype="select"
                />

                <FormFieldWrap
                  label="Pipeline Status"
                  name="pipe_status"
                  options={[
                    { label: "Operational", value: "Operational" },
                    { label: "Shut Down", value: "Shut Down" },
                    { label: "Abandoned", value: "Abandoned" },
                    { label: "Decommissioned", value: "Decommissioned" },
                  ]}
                  form={form}
                  ftype="select"
                />
                <FormFieldWrap
                  label="Process / Service Function"
                  name="process"
                  options={processOptions}
                  form={form}
                  ftype="select"
                />
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center gap-2 space-y-0 py-4">
                <MapPin className="h-5 w-5 text-red-500" />
                <CardTitle className="text-lg">Location & Path Coordinates</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6 pt-2">
                <div className="space-y-4">
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Pipeline Start Point</h4>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <FormFieldWrap label="Location" name="st_loc" form={form} />
                    <div className="flex items-end gap-1">
                      <div className="flex-1">
                        <FormFieldWrap label="KP" name="st_fp" form={form} type="number" />
                      </div>
                      {renderUnitSelect("st_fp", "DISTANCE")}
                    </div>
                    <div className="flex items-end gap-1">
                      <div className="flex-1">
                        <FormFieldWrap label="Easting" name="st_x" form={form} />
                      </div>
                      {renderUnitSelect("st_x", "LENGTH")}
                    </div>
                    <div className="flex items-end gap-1">
                      <div className="flex-1">
                        <FormFieldWrap label="Northing" name="st_y" form={form} />
                      </div>
                      {renderUnitSelect("st_y", "LENGTH")}
                    </div>
                  </div>
                </div>
                <Separator />
                <div className="space-y-4">
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Pipeline End Point</h4>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <FormFieldWrap label="Location" name="end_loc" form={form} />
                    <div className="flex items-end gap-1">
                      <div className="flex-1">
                        <FormFieldWrap label="KP" name="end_fp" form={form} type="number" />
                      </div>
                      {renderUnitSelect("end_fp", "DISTANCE")}
                    </div>
                    <div className="flex items-end gap-1">
                      <div className="flex-1">
                        <FormFieldWrap label="Easting" name="end_x" form={form} />
                      </div>
                      {renderUnitSelect("end_x", "LENGTH")}
                    </div>
                    <div className="flex items-end gap-1">
                      <div className="flex-1">
                        <FormFieldWrap label="Northing" name="end_y" form={form} />
                      </div>
                      {renderUnitSelect("end_y", "LENGTH")}
                    </div>
                  </div>
                </div>
                <Separator />
                <div className="space-y-4">
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Coordinate Reference System</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <FormFieldWrap label="Coordinate System" name="coord_system" form={form} placeholder="e.g. UTM, WGS 84, RSO" />
                    <FormFieldWrap label="Datum" name="datum" form={form} placeholder="e.g. WGS 84, Timbalai 1948" />
                    <FormFieldWrap label="UTM Zone" name="utm_zone" form={form} placeholder="e.g. 50N, 49N" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="flex flex-row items-center gap-2 space-y-0 py-4">
                <Ruler className="h-5 w-5 text-emerald-500" />
                <CardTitle className="text-lg">Technical Parameters</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6 pt-2">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-4">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <FormField
                        control={form.control}
                        name="plength"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Length</FormLabel>
                            <div className="relative flex-1">
                              <FormControl>
                                <Input
                                  placeholder="N/A"
                                  {...field}
                                  value={field.value ?? ""}
                                  type="number"
                                  onChange={(e) => {
                                    setIsManualLength(true);
                                    field.onChange(e);
                                  }}
                                  className={kpCalculatedLength !== null ? "pr-24" : ""}
                                />
                              </FormControl>
                              {kpCalculatedLength !== null && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={handleCalculateLengthFromKp}
                                  title={`Calculate from KP (Δ ${kpCalculatedLength} ${units.plength})`}
                                  className="absolute right-1 top-1/2 -translate-y-1/2 h-7 px-2 text-xs font-medium text-blue-500 hover:text-blue-600"
                                >
                                  <Calculator className="h-3.5 w-3.5 mr-1" />
                                  Calculate
                                </Button>
                              )}
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    {renderUnitSelect("plength", "DISTANCE")}
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <FormFieldWrap label="Diameter" name="line_diam" form={form} type="number" />
                    </div>
                    {renderUnitSelect("line_diam", "LENGTH")}
                  </div>

                  <FormFieldWrap label="Material" name="material" form={form} placeholder="e.g. API 5L G X65" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-4">
                  <FormFieldWrap label="Cp System" name="cp_system" form={form} placeholder="e.g. SACRIFICIAL" />
                  <FormFieldWrap label="Corrosion Coating" name="corr_ctg" form={form} placeholder="e.g. ASPHALT+3CPP" />
                  <div className="flex items-end gap-2">
                    <div className="flex-[2]">
                      <FormFieldWrap label="Concrete Coating" name="conc_ctg" form={form} placeholder="e.g. 3044KG/M3" />
                    </div>
                    <div className="flex-1 flex items-end gap-1">
                      <div className="flex-1">
                        <FormFieldWrap label="%" name="conc_ctg_per" form={form} type="number" />
                      </div>
                      {renderUnitSelect("conc_ctg_per", "PERCENT")}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <FormFieldWrap label="Design Pressure" name="desg_press" form={form} type="number" />
                    </div>
                    {renderUnitSelect("desg_press", "PRESSURE")}
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <FormFieldWrap label="Operating Pressure" name="oper_press" form={form} type="number" />
                    </div>
                    {renderUnitSelect("oper_press", "PRESSURE")}
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <FormFieldWrap label="Line Burried" name="burial" form={form} type="number" />
                    </div>
                    {renderUnitSelect("burial", "PERCENT")}
                  </div>
                  <FormFieldWrap label="Installation Contractor" name="inst_ctr" form={form} placeholder="N/A" />
                </div>

                {/* Span Tables section */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/50 dark:bg-slate-900/50">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-slate-100/50 dark:bg-slate-800/50 hover:bg-slate-100/50 dark:hover:bg-slate-800/50 border-b-slate-200 dark:border-b-slate-800">
                          <TableHead className="font-bold text-xs uppercase tracking-wider text-slate-500 text-center">KP Range <span className="lowercase">({spanRows[0]?.kp_unit || units.st_fp})</span></TableHead>
                          <TableHead className="font-bold text-xs uppercase tracking-wider text-slate-500 text-center">Construction Span <span className="lowercase">({units.span_cons})</span></TableHead>
                          <TableHead className="font-bold text-xs uppercase tracking-wider text-slate-500 text-center">Operational Span <span className="lowercase">({units.span_oper})</span></TableHead>
                          <TableHead className="font-bold text-xs uppercase tracking-wider text-slate-500 text-center">Wall Thickness <span className="lowercase">({units.wall_thk})</span></TableHead>
                          <TableHead className="font-bold text-xs uppercase tracking-wider text-slate-500 text-center">Pipeline Material</TableHead>
                          <TableHead className="font-bold text-xs uppercase tracking-wider text-slate-500 text-center">Corrosion Coating</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {spanRows.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={6} className="text-center py-8 text-slate-500 text-xs font-medium italic border-0">
                              No PP components found. Add Pipeline (PP) components to automatically calculate span ranges.
                            </TableCell>
                          </TableRow>
                        ) : (
                          spanRows.map((row) => (
                            <TableRow key={row.id} className="border-b-slate-100 dark:border-b-slate-800 hover:bg-slate-50/80 dark:hover:bg-slate-800/80">
                              <TableCell className="font-medium text-xs text-center">{row.range}</TableCell>
                              <TableCell className="text-center text-xs">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300 shadow-sm">
                                  {row.cons_span}
                                </span>
                              </TableCell>
                              <TableCell className="text-center text-xs">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-300 shadow-sm">
                                  {row.oper_span}
                                </span>
                              </TableCell>
                              <TableCell className="text-center text-xs text-slate-600 dark:text-slate-400 font-medium">{row.wall_thk}</TableCell>
                              <TableCell className="text-center text-xs text-slate-600 dark:text-slate-400 font-medium">{row.pipe_mat}</TableCell>
                              <TableCell className="text-center text-xs text-slate-600 dark:text-slate-400 font-medium">{row.corr_ctg}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </CardContent>
            </Card>

          </div>
        </div>

        {/* Floating Mobile Submit Area */}
        <div className="fixed bottom-6 right-6 lg:hidden z-50">
          <Button type="submit" size="lg" className="rounded-full h-14 w-14 shadow-2xl">
            <Save className="h-6 w-6" />
          </Button>
        </div>
      </form>
    </Form>
  );
}
