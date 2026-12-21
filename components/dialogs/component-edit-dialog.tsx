"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAtom } from "jotai";
import { urlId, urlType } from "@/utils/client-state";
import { fetcher } from "@/utils/utils";
import useSWR, { mutate } from "swr";
import { toast } from "sonner";
import specAdditionalDetails from "@/utils/spec-additional-details.json";
import specUiConfig from "@/utils/spec-ui-config.json";
import { getUnitOptions, getDefaultUnit } from "@/utils/unit-helpers";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable } from "@/components/data-table/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { comments, attachments } from "@/components/data-table/columns";
import { ComponentCommentDialog } from "./component-comment-dialog";
import { ComponentAttachmentDialog } from "./component-attachment-dialog";
import { AnodeHistoryView } from "@/components/component/anode-history-view";
import { Wrench, Settings2, Save, X, Plus, Link2, Unlink, Search as SearchIcon, CheckCircle2, AlertCircle, GitBranch } from "lucide-react";
import { cn } from "@/lib/utils";

// Keep in sync with other component types
export type EditableComponent = {
  id: number;
  comp_id: number;
  structure_id: number;
  q_id: string;
  id_no: string;
  code: string | null;
  metadata: any;
  created_at: string | null;
  updated_at: string | null;
  created_by: string | null;
  modified_by: string | null;
};

interface ComponentEditDialogProps {
  component: EditableComponent | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listKey?: string | null; // SWR key for revalidation
  typeName?: string | null;
  defaultTab?: string;
}

// Helper to build ID No
const padNumericStringEdit = (value: string | null | undefined, length: number) => {
  const digits = (value ?? "").toString().replace(/\D/g, "");
  const base = digits === "" ? "0" : digits;
  const padded = base.padStart(length, "0");
  return padded.slice(-length);
};

const buildIdNoEdit = (
  code: string | null | undefined,
  s_node: string,
  f_node: string,
  dist: string,
  clk_pos: string
): string => {
  if (!code) return "";
  const startNode = padNumericStringEdit(s_node, 6);
  const endNode = padNumericStringEdit(f_node, 6);
  const distance = padNumericStringEdit(dist, 5);
  const clockPos = padNumericStringEdit(clk_pos, 2);
  return `${code}/${startNode}-${endNode}/${distance}/${clockPos}`;
};

export function ComponentEditDialog({ component, open, onOpenChange, listKey, typeName, defaultTab }: ComponentEditDialogProps) {
  const [atomStructureId] = useAtom(urlId);
  const [atomPageType] = useAtom(urlType);
  
  const structureId = component?.structure_id || atomStructureId;
  const pageType = atomPageType || (component?.code?.toLowerCase() === 'pp' ? 'pipeline' : 'platform');
  
  const [isSaving, setIsSaving] = useState(false);

  // POSITION options
  const { data: positionLib } = useSWR(`/api/library/${"POSITION"}`, fetcher);
  // Structural group options
  const { data: compGroupLib } = useSWR(`/api/library/${"COMPGRP"}`, fetcher);
  // Boat Fender Types options (u_lib_list where lib_code = FEND_TYP)
  const { data: fenderTypeData } = useSWR(`/api/library/FEND_TYP`, fetcher);
  // Boat Bumper Types options (u_lib_list where lib_code = BBUM_TYP)
  const { data: bumperTypeData } = useSWR(`/api/library/BBUM_TYP`, fetcher);
  // Caisson specific options
  const { data: csumTypeData } = useSWR(`/api/library/CSUM_TYP`, fetcher);
  const { data: caisAtData } = useSWR(`/api/library/CAIS_AT`, fetcher);
  const { data: pileTypeData } = useSWR(`/api/library/PILE_TYP`, fetcher);
  const { data: pileMatData } = useSWR(`/api/library/PILE_MAT`, fetcher);
  const { data: pgudTypData } = useSWR(`/api/library/PGUD_TYP`, fetcher);
  const { data: pgudMatData } = useSWR(`/api/library/PGUD_MAT`, fetcher);
  const { data: pgudFasData } = useSWR(`/api/library/PGUD_FAS`, fetcher);

  const { data: corrCtgData } = useSWR(`/api/library/CORR_CTG`, fetcher);
  // Clamp specific options
  const { data: clamTypeData } = useSWR(`/api/library/CLAM_TYP`, fetcher);
  const { data: clamMatData } = useSWR(`/api/library/CLAM_MAT`, fetcher);
  const { data: linerReqData } = useSWR(`/api/library/LINER_REQ`, fetcher);
  const { data: sgudTypData } = useSWR(`/api/library/SGUD_TYP`, fetcher);
  const { data: nominalDiamData } = useSWR(`/api/library/NOM_DIAM`, fetcher);
  // Conductor specific options
  const { data: coatTypData } = useSWR(`/api/library/COAT_TYP`, fetcher);
  // Conductor Guide Frame specific options
  const { data: cgudTypData } = useSWR(`/api/library/CGUD_TYP`, fetcher);
  const { data: fitgTypData } = useSWR(`/api/library/FITG_TYP`, fetcher);
  // Cable Tray specific options
  const { data: ctryTypData } = useSWR(`/api/library/CTRY_TYP`, fetcher);
  const { data: ctryPosData } = useSWR(`/api/library/CTRY_POS`, fetcher);
  const { data: ctryMatData } = useSWR(`/api/library/CTRY_MAT`, fetcher);
  const { data: ctryFasData } = useSWR(`/api/library/CTRY_FAS`, fetcher);
  // Face specific options
  const { data: facePosData } = useSWR(`/api/library/FACE_POS`, fetcher);
  // Member Material options
  const { data: membMatData } = useSWR(`/api/library/mast/MEMB_MAT`, fetcher);
  const { data: stdMembMatData } = useSWR(`/api/library/MEMB_MAT`, fetcher);
  // Hose specific options
  const { data: hoseTypData } = useSWR(`/api/library/HOSE_TYP`, fetcher);
  const { data: hoseManData } = useSWR(`/api/library/HOSE_MAN`, fetcher);
  const { data: flanClsData } = useSWR(`/api/library/FLAN_CLS`, fetcher);
  const { data: hoseCntData } = useSWR(`/api/library/HOSE_CNT`, fetcher);
  // Weld specific options
  const { data: weldTypData } = useSWR(`/api/library/WELD_TYP`, fetcher);
  const { data: weldDesData } = useSWR(`/api/library/WELD_DES`, fetcher);
  const { data: weldMatData } = useSWR(`/api/library/WELD_MAT`, fetcher);
  const { data: weldCfgData } = useSWR(`/api/library/WELD_CFG`, fetcher);
  // Anode specific options
  const { data: anodeTypeData } = useSWR(`/api/library/ANOD_TYP`, fetcher);
  const { data: anodeMatData } = useSWR(`/api/library/ANOD_MAT`, fetcher);
  const { data: anodeFitData } = useSWR(`/api/library/FITTING`, fetcher);

  // Platform details for legs
  const { data: platformData } = useSWR(
    pageType === "platform" && structureId ? `/api/platform/${structureId}` : null,
    fetcher
  );

  const { data: pipelineData } = useSWR(
    pageType === "pipeline" && structureId ? `/api/pipeline/${structureId}` : null,
    fetcher
  );

  const legOptions = platformData?.data
    ? Array.from(new Map(Array.from({ length: 20 }, (_, i) => {
        const key = `leg_t${i + 1}`;
        const val = platformData.data[key];
        return val ? [val, { value: val, label: val }] : null;
      }).filter(Boolean) as [string, { value: string; label: string }][]).values())
    : [];

  // All components for association (slim projection via lookup endpoint)
  const allComponentsKey = structureId
    ? `/api/structure-components/lookup?structure_id=${structureId}&pageSize=1000`
    : null;
  const { data: allComponents } = useSWR(allComponentsKey, fetcher);

  // Global company settings for units
  const { data: companyData } = useSWR("/api/company-settings", fetcher);

  // Pipelines list for cross-structure Riser association (single pipeline per riser)
  const { data: pipelinesData } = useSWR("/api/pipeline?pageSize=1000", fetcher);
  const pipelinesList = (pipelinesData?.data || []) as any[];

  const [selectorOpen, setSelectorOpen] = useState(false);
  const [assocSearch, setAssocSearch] = useState("");

  // Level options
  const { data: levelData } = useSWR(
    pageType === "platform" && structureId ? `/api/platform/level/${structureId}` : null,
    fetcher
  );
  const levelOptions = levelData?.data
    ? levelData.data.map((x: any) => ({
        value: x.level_name,
        label: x.level_name,
      }))
    : [];

  // Face options
  const { data: faceData } = useSWR(
    pageType === "platform" && structureId ? `/api/platform/faces/${structureId}` : null,
    fetcher
  );
  const faceOptions = faceData?.data
    ? [
        { value: "N/A", label: "N/A" },
        ...faceData.data.map((x: any) => ({
          value: x.face,
          label: x.face,
        }))
      ]
    : [{ value: "N/A", label: "N/A" }];

  const defUnit = companyData?.data?.def_unit || "METRIC";
  const isImperial = defUnit === "IMPERIAL";

  const [formData, setFormData] = useState({
    q_id: "",
    id_no: "",
    code: "",
    description: "",
    s_node: "",
    f_node: "",
    s_leg: "",
    f_leg: "",
    dist: "",
    dist_unit: "",
    elv_1: "",
    elv_1_unit: "",
    elv_2: "",
    elv_2_unit: "",
    clk_pos: "",
    lvl: "",
    face: "",
    top_und: "",
    comp_group: "",
    associated_comp_id: null as number | null,
    associated_pipeline_id: null as number | null,
    associated_pipeline_title: "" as string,
    kp: "",
    kp_unit: "",
    start_kp: "",
    start_kp_unit: "",
    end_kp: "",
    end_kp_unit: "",
    easting: "",
    easting_unit: "",
    northing: "",
    northing_unit: "",
    depth: "",
    depth_unit: "",

    additionalInfo: {} as Record<string, any>,
  });

  // Library data fetching (moved here to ensure formData is defined)
  const { data: pipeMatData } = useSWR(
    open && formData.code?.toLowerCase() === "pp" ? `/api/library/PIPE_MAT` : null,
    fetcher
  );
  const { data: risrTypData } = useSWR(`/api/library/RISR_TYP`, fetcher);
  const { data: risrMatData } = useSWR(
    open && formData.code?.toLowerCase() === "rs" ? `/api/library/RISR_MAT` : null,
    fetcher
  );
  const { data: pipeRtgData } = useSWR(
    open &&
      (formData.code?.toLowerCase() === "rs" ||
        formData.code?.toLowerCase() === "cm" ||
        formData.code?.toLowerCase() === "pc")
      ? `/api/library/PIPE_RTG`
      : null,
    fetcher
  );
  const { data: plidTypData } = useSWR(
    open && formData.code?.toLowerCase() === "pc" ? `/api/library/PLID_TYP` : null,
    fetcher
  );
  const { data: risgTypData } = useSWR(
    open && (formData.code?.toLowerCase() === "rg" || formData.code?.toLowerCase() === "sg")
      ? `/api/library/RISG_TYP`
      : null,
    fetcher
  );
  const { data: risbTypData } = useSWR(
    open && formData.code?.toLowerCase() === "rb" ? `/api/library/RISB_TYP` : null,
    fetcher
  );
  const { data: stubMatData } = useSWR(
    open && formData.code?.toLowerCase() === "sd" ? `/api/library/STUB_MAT` : null,
    fetcher
  );
  const { data: wsupTypData } = useSWR(
    open && formData.code?.toLowerCase() === "wp" ? `/api/library/WSUP_TYP` : null,
    fetcher
  );
  const { data: supoTypData } = useSWR(
    open && formData.code?.toLowerCase() === "ss" ? `/api/library/SUPO_TYP` : null,
    fetcher
  );
  // Pipeline Tap Valve specific options
  const { data: tapvTypData } = useSWR(
    open && formData.code?.toLowerCase() === "pv" ? `/api/library/TAPV_TYP` : null,
    fetcher
  );
  const { data: pipeClsData } = useSWR(
    open && formData.code?.toLowerCase() === "pv" ? `/api/library/PIPE_CLS` : null,
    fetcher
  );
  const { data: cageTypData } = useSWR(
    open && formData.code?.toLowerCase() === "pv" ? `/api/library/CAGE_TYP` : null,
    fetcher
  );
  const { data: tapvMatData } = useSWR(
    open && formData.code?.toLowerCase() === "pv" ? `/api/library/TAPV_MAT` : null,
    fetcher
  );
  const { data: tapvCtgData } = useSWR(
    open && formData.code?.toLowerCase() === "pv" ? `/api/library/TAPV_CTG` : null,
    fetcher
  );
  const { data: cageAtcData } = useSWR(
    open && formData.code?.toLowerCase() === "pv" ? `/api/library/CAGE_ATC` : null,
    fetcher
  );
  const { data: valvManData } = useSWR(
    open && formData.code?.toLowerCase() === "pv" ? `/api/library/VALV_MAN` : null,
    fetcher
  );
  const { data: fjTypData } = useSWR(
    open && formData.code?.toLowerCase() === "pw" ? `/api/library/FJ_TYPE` : null,
    fetcher
  );
  const getTemplate = (code: string | null, type: string) => {
    if (!code) return {};
    const lowerCode = code.toLowerCase();
    let template = {};
    if (lowerCode === "an") {
      const compType = type === "platform" ? "an_comp_plat" : "an_comp_pipe";
      template =
        specAdditionalDetails.data.find((d: any) => d.componentType === compType)
          ?.additionalDataTemplate || {};
    } else {
      template =
        specAdditionalDetails.data.find((d: any) => d.code === lowerCode)?.additionalDataTemplate ||
        {};
    }

    const patchedTemplate: Record<string, any> = { ...template };
    if (lowerCode === "bb" && !("bumper_type" in patchedTemplate)) {
      patchedTemplate.bumper_type = "";
    }
    if (lowerCode === "fd" && !("fender_type" in patchedTemplate)) {
      patchedTemplate.fender_type = "";
    }
    if (lowerCode === "cs" && !("csum_typ" in patchedTemplate)) {
      patchedTemplate.csum_typ = "";
      patchedTemplate.cais_at = "";
      patchedTemplate.corr_ctg = "";
    }
    if (lowerCode === "cl" && !("clam_typ" in patchedTemplate)) {
      patchedTemplate.clam_typ = "";
      patchedTemplate.clam_mat = "";
    }
    if (lowerCode === "cd" && !("coat_typ" in patchedTemplate)) {
      patchedTemplate.coat_typ = "";
    }
    if ((lowerCode === "cf" || lowerCode === "cb") && !("cgud_typ" in patchedTemplate)) {
      patchedTemplate.cgud_typ = "";
      patchedTemplate.fitg_typ = "";
    }
    if (lowerCode === "ct" && !("ctry_typ" in patchedTemplate)) {
      patchedTemplate.ctry_typ = "";
      patchedTemplate.ctry_pos = "";
      patchedTemplate.ctry_mat = "";
      patchedTemplate.ctry_fas = "";
    }
    if (lowerCode === "fa" && !("face_pos" in patchedTemplate)) {
      patchedTemplate.face_pos = "";
    }
    if (
      (lowerCode === "hd" ||
        lowerCode === "vd" ||
        lowerCode === "vm" ||
        lowerCode === "hm" ||
        lowerCode === "lg") &&
      !("memb_mat" in patchedTemplate)
    ) {
      patchedTemplate.memb_mat = "";
      if (lowerCode !== "lg") patchedTemplate.corr_ctg = "";
    }
    if (lowerCode === "hs" && !("hose_typ" in patchedTemplate)) {
      patchedTemplate.hose_typ = "";
      patchedTemplate.hose_man = "";
      patchedTemplate.flan_cls = "";
      patchedTemplate.hose_cnt = "";
    }
    if (lowerCode === "wn" && !("weld_typ" in patchedTemplate)) {
      patchedTemplate.weld_typ = "";
      patchedTemplate.weld_des = "";
      patchedTemplate.weld_mat = "";
      patchedTemplate.weld_cfg = "";
    }
    if (lowerCode === "wp" && !("weld_typ" in patchedTemplate)) {
      patchedTemplate.weld_typ = "";
      patchedTemplate.weld_des = "";
      patchedTemplate.weld_mat = "";
      patchedTemplate.weld_cfg = "";
      patchedTemplate.wsup_typ = "";
    }
    if (lowerCode === "rs" && !("risr_typ" in patchedTemplate)) {
      patchedTemplate.risr_typ = "";
      patchedTemplate.risr_mat = "";
      patchedTemplate.corr_ctg = "";
      patchedTemplate.pipe_rtg = "";
    }
    if ((lowerCode === "rg" || lowerCode === "sg") && !("risg_typ" in patchedTemplate)) {
      patchedTemplate.risg_typ = "";
    }
    if (lowerCode === "rb" && !("risb_typ" in patchedTemplate)) {
      patchedTemplate.risb_typ = "";
    }
    if (lowerCode === "sd" && !("stub_mat" in patchedTemplate)) {
      patchedTemplate.stub_mat = "";
    }
    if (lowerCode === "pv" && !("tapv_typ" in patchedTemplate)) {
      patchedTemplate.tapv_typ = "";
      patchedTemplate.pipe_cls = "";
      patchedTemplate.cage_typ = "";
      patchedTemplate.tapv_mat = "";
      patchedTemplate.tapv_ctg = "";
      patchedTemplate.cage_atc = "";
      patchedTemplate.valv_man = "";
    }
    if (lowerCode === "pc" && !("plid_typ" in patchedTemplate)) {
      patchedTemplate.plid_typ = "";
      patchedTemplate.pipe_rtg = "";
    }
    if (lowerCode === "ss" && !("supo_typ" in patchedTemplate)) {
      patchedTemplate.supo_typ = "";
    }
    if (lowerCode === "pw" && !("weld_des" in patchedTemplate)) {
      patchedTemplate.weld_des = "";
      patchedTemplate.weld_typ = "";
      patchedTemplate.weld_mat = "";
      patchedTemplate.fj_typ = "";
    }

    return patchedTemplate;
  };

  // Dynamic unit defaults based on company settings
  useEffect(() => {
    const isImp = companyData?.data?.def_unit === "IMPERIAL";
    if (open) {
      setFormData((prev) => {
        let changed = false;
        const updates: any = {};

        const dUnit =
          getDefaultUnit("LENGTH", isImp, "dist", component?.code || undefined) ||
          (isImp ? "ft" : "m");
        const eUnit =
          getDefaultUnit("LENGTH", isImp, "elv", component?.code || undefined) ||
          (isImp ? "ft" : "m");
        const kpUnit =
          getDefaultUnit("DISTANCE", isImp, "kp", component?.code || undefined) ||
          (isImp ? "mile" : "km");
        const startKpUnit =
          getDefaultUnit("DISTANCE", isImp, "start_kp", component?.code || undefined) ||
          (isImp ? "mile" : "km");
        const endKpUnit =
          getDefaultUnit("DISTANCE", isImp, "end_kp", component?.code || undefined) ||
          (isImp ? "mile" : "km");
        const depthUnit =
          getDefaultUnit("LENGTH", isImp, "depth", component?.code || undefined) ||
          (isImp ? "ft" : "m");
        const eastUnit =
          getDefaultUnit("LENGTH", isImp, "easting", component?.code || undefined) ||
          (isImp ? "ft" : "m");
        const northUnit =
          getDefaultUnit("LENGTH", isImp, "northing", component?.code || undefined) ||
          (isImp ? "ft" : "m");

        if (prev.dist_unit !== dUnit) {
          updates.dist_unit = dUnit;
          changed = true;
        }
        if (prev.elv_1_unit !== eUnit) {
          updates.elv_1_unit = eUnit;
          changed = true;
        }
        if (prev.elv_2_unit !== eUnit) {
          updates.elv_2_unit = eUnit;
          changed = true;
        }
        if (prev.kp_unit !== kpUnit) {
          updates.kp_unit = kpUnit;
          changed = true;
        }
        if (prev.start_kp_unit !== startKpUnit) {
          updates.start_kp_unit = startKpUnit;
          changed = true;
        }
        if (prev.end_kp_unit !== endKpUnit) {
          updates.end_kp_unit = endKpUnit;
          changed = true;
        }
        if (prev.depth_unit !== depthUnit) {
          updates.depth_unit = depthUnit;
          changed = true;
        }
        if (prev.easting_unit !== eastUnit) {
          updates.easting_unit = eastUnit;
          changed = true;
        }
        if (prev.northing_unit !== northUnit) {
          updates.northing_unit = northUnit;
          changed = true;
        }

        if (prev.additionalInfo) {
          const newAdd = { ...prev.additionalInfo };
          let addChanged = false;
          const componentConfig = specUiConfig.components.find(
            (c: any) => c.code?.toLowerCase() === (component?.code || "").toLowerCase()
          );
          Object.keys(newAdd).forEach((k) => {
            if (k.endsWith("_unit")) {
              const fieldName = k.replace("_unit", "");
              const fieldConfig = componentConfig?.fields.find((f: any) => f.name === fieldName);
              const category = fieldConfig?.unitcategory || null;

              const resolvedCategory =
                category ||
                (fieldName.includes("weight") || fieldName.includes("wt") ? "weight" : "length");

              const newUnit = getDefaultUnit(
                resolvedCategory,
                isImp,
                fieldName,
                component?.code || undefined
              );
              if (newUnit && newAdd[k] !== newUnit) {
                newAdd[k] = newUnit;
                addChanged = true;
              }
            }
          });
          if (addChanged) {
            updates.additionalInfo = newAdd;
            changed = true;
          }
        }

        return changed ? { ...prev, ...updates } : prev;
      });
    }
  }, [companyData?.data?.def_unit, open, component?.code]);

  useEffect(() => {
    if (open && component) {
      const template = getTemplate(component.code, pageType);
      setFormData({
        q_id: component.q_id || "",
        id_no: component.id_no || "",
        code: component.code || "",
        description: component.metadata?.description ?? "",
        s_node: component.metadata?.s_node ?? "",
        f_node: component.metadata?.f_node ?? "",
        s_leg: component.metadata?.s_leg ?? "",
        f_leg: component.metadata?.f_leg ?? "",
        dist: component.metadata?.dist ?? "",
        dist_unit: component.metadata?.dist_unit ?? "",
        elv_1: component.metadata?.elv_1 ?? "",
        elv_1_unit: component.metadata?.elv_1_unit ?? "",
        elv_2: component.metadata?.elv_2 ?? "",
        elv_2_unit: component.metadata?.elv_2_unit ?? "",
        clk_pos: component.metadata?.clk_pos ?? "",
        lvl: component.metadata?.lvl ?? "",
        face: component.metadata?.face ?? "",
        top_und: component.metadata?.top_und ?? "",
        comp_group: component.metadata?.comp_group ?? "",
        associated_comp_id: component.metadata?.associated_comp_id ?? null,
        associated_pipeline_id: component.metadata?.associated_pipeline_id ?? null,
        associated_pipeline_title: component.metadata?.associated_pipeline_title ?? "",
        kp:
          component.metadata?.kp ??
          (component.metadata?.end_kp !== undefined
            ? `${component.metadata?.start_kp ?? 0} - ${component.metadata?.end_kp}`
            : component.metadata?.kp_end !== undefined
            ? `${component.metadata?.kp_start ?? 0} - ${component.metadata?.kp_end}`
            : ""),
        kp_unit: component.metadata?.kp_unit ?? component.metadata?.kp_u ?? "km",
        start_kp: component.metadata?.start_kp ?? component.metadata?.kp_start ?? "0",
        start_kp_unit: component.metadata?.start_kp_unit ?? component.metadata?.kp_u ?? "km",
        end_kp: component.metadata?.end_kp ?? component.metadata?.kp_end ?? "",
        end_kp_unit: component.metadata?.end_kp_unit ?? component.metadata?.kp_u ?? "km",
        easting: component.metadata?.easting ?? component.metadata?.st_x ?? "",
        easting_unit: component.metadata?.easting_unit ?? "m",
        northing: component.metadata?.northing ?? component.metadata?.st_y ?? "",
        northing_unit: component.metadata?.northing_unit ?? "m",
        depth: component.metadata?.depth ?? "",
        depth_unit: component.metadata?.depth_unit ?? "m",

        additionalInfo: (() => {
          const info = {
            ...template,
            ...component.metadata?.additionalInfo,
          };

          const code = component.code?.trim().toLowerCase();
          const isSpecialComp = [
            "pp",
            "fd",
            "an",
            "cs",
            "cl",
            "cd",
            "fa",
            "hd",
            "hm",
            "vd",
            "vm",
            "hs",
            "pl",
            "pg",
            "bb",
            "sg",
            "cu",
            "cf",
            "cb",
            "it",
            "lg",
            "wn",
            "wp",
            "rs",
            "rg",
            "rb",
            "ct",
            "gp",
            "gs",
            "bl",
            "fv",
            "ce",
            "sd",
            "yp",
            "pv",
            "pc",
            "ss",
            "pw",
          ].includes(code || "");

          if (isSpecialComp) {
            if (code === "ct") {
              delete info.id_chk;
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
            } else if (["fd", "an", "cs", "fv"].includes(code || "")) {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.id_chk;
              if (code === "fd") delete info.thetype;
              if (code === "an") {
                delete info.last_inspno;
                if (pageType === "pipeline") {
                  delete info.x_cord;
                  delete info.y_cord;
                  delete info.fp;
                }
              }
              if (code === "cs") delete info.thetype;
            } else if (code === "cl") {
              delete info.depth;
              delete info.id_chk;
              delete info.thetype;
              delete info.material;
            } else if (code === "cd") {
              delete info.depth;
              delete info.diameter;
              delete info.id_chk;
              delete info.coating;
              info.wall_thk = component.metadata?.additionalInfo?.wall_thk ?? "";
            } else if (code === "fa") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.position;
              delete info.id_chk;
            } else if (code === "cf" || code === "cb") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.id_chk;
              delete info.thetype;
              delete info.attach_method;
              delete info.top_und;
              delete info.comp_group;
            } else if (code === "sd") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.id_chk;
              delete info.dist_leg;
              delete info.stub_mat;
            } else if (code === "pp") {
              delete info.depth;
            } else if (code === "it") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.x_cord;
              delete info.y_cord;
              delete info.fp;
            } else if (code === "pl") {
              delete info.id_chk;
            } else if (code === "pg") {
              delete info.wall_thk;
              delete info.depth;
              delete info.id_chk;
              delete info.thetype;
              delete info.pile;
              delete info.weight;
              delete info.no_undattach;
              delete info.no_topattach;
            } else if (code === "bb") {
              delete info.wall_thk;
              delete info.depth;
              delete info.id_chk;
              delete info.thetype;
            } else if (code === "lg") {
              delete info.thetype;
              delete info.id_chk;
              delete info.depth;
            } else if (code === "sg" || code === "cu") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.no_risers;
              delete info.riser_wt;
              delete info.id_chk;
              delete info.risg_typ;
            } else if (["hd", "hm", "vd", "vm"].includes(code || "")) {
              delete info.depth;
              delete info.diameter;
              delete info.material;
              delete info.designation;
              delete info.beam_desig;
              delete info.vertical_ch_desig;
              delete info.angle_desig;
              delete info.nominal_size;
              delete info.channel_desg;
              delete info.horiz_chan_desg;
              delete info.flange_thk;
              delete info.flange_avg_thk;
              delete info.flange_width;
              delete info.web_thk;
              delete info.stem_thk;
              delete info.web_depth;
              delete info.id_chk;
              delete info.coating;
              info.wall_thk = component.metadata?.additionalInfo?.wall_thk ?? "";
            } else if (code === "hs") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.hose_type;
              delete info.hose_contents;
              delete info.manufacturer;
              delete info.assoc_str;
              delete info.id_chk;
            } else if (code === "wn") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.id_chk;
              delete info.weld_confg;
              delete info.weld_type;
              delete info.desg_code;
              delete info.material;
            } else if (code === "wp") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.weld_confg;
              delete info.weld_type;
              delete info.thetype;
              delete info.desg_code;
              delete info.material;
              delete info.id_chk;
            } else if (code === "gs") {
              delete info.wall_thk;
            } else if (code === "gp") {
              delete info.wall_thk;
              delete info.diameter;
              delete info.depth;
            } else if (code === "bl") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
              delete info.thetype;
              delete info.id_chk;
              delete info.width;
            } else if (code === "ce") {
              delete info.wall_thk;
              delete info.id_chk;
            } else if (code === "pp") {
              delete info.depth;
            } else if (code === "pv") {
              delete info.wall_thk;
              delete info.depth;
            } else if (code === "pc") {
              delete info.wall_thk;
              delete info.depth;
            } else if (code === "ss") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
            } else if (code === "pw") {
              delete info.wall_thk;
              delete info.depth;
              delete info.diameter;
            }
          } else {
            info.wall_thk = component.metadata?.additionalInfo?.wall_thk ?? "";
            info.depth = component.metadata?.additionalInfo?.depth ?? "";
            info.diameter = component.metadata?.additionalInfo?.diameter ?? "";
          }

          if (info.electrically_cont !== undefined) {
            info.electrically_cont =
              info.electrically_cont === true || info.electrically_cont === "true";
          }

          return info;
        })(),
      });
    }
  }, [open, component]);

  const handleChange = (field: keyof typeof formData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleFaceToggle = (faceVal: string) => {
    const currentVal = formData.face;
    const currentFaces = currentVal ? currentVal.split(',').map((f: string) => f.trim()).filter(Boolean) : [];
    
    let newFaces = [...currentFaces];
    if (faceVal === "N/A") {
      newFaces = currentFaces.includes("N/A") ? [] : ["N/A"];
    } else {
      if (newFaces.includes("N/A")) {
        newFaces = newFaces.filter((f) => f !== "N/A");
      }
      if (newFaces.includes(faceVal)) {
        newFaces = newFaces.filter((f) => f !== faceVal);
      } else {
        newFaces.push(faceVal);
      }
    }
    handleChange("face", newFaces.join(", "));
  };

  const handleAdditionalInfoChange = (field: string, value: any) => {
    setFormData((prev) => ({
      ...prev,
      additionalInfo: {
        ...prev.additionalInfo,
        [field]: value,
      },
    }));
  };

  const generatedIdNo = buildIdNoEdit(
    formData.code || component?.code || "",
    formData.s_node,
    formData.f_node,
    formData.dist,
    formData.clk_pos
  );

  const handleSave = async () => {
    if (!component) return;

    if (!generatedIdNo) {
      toast("ID No is invalid. Please ensure component type is set.");
      return;
    }

    setIsSaving(true);
    try {
      const metadata = {
        description: formData.description,
        s_node: formData.s_node,
        f_node: formData.f_node,
        s_leg: formData.s_leg,
        f_leg: formData.f_leg,
        dist: formData.dist,
        dist_unit: formData.dist_unit,
        elv_1: formData.elv_1,
        elv_1_unit: formData.elv_1_unit,
        elv_2: formData.elv_2,
        elv_2_unit: formData.elv_2_unit,
        clk_pos: formData.clk_pos,
        lvl: formData.lvl,
        face: formData.face,
        top_und: formData.top_und,
        comp_group: formData.comp_group,
        associated_comp_id: formData.associated_comp_id,
        associated_pipeline_id: formData.associated_pipeline_id,
        associated_pipeline_title: formData.associated_pipeline_title,
        kp: formData.kp,
        kp_unit: formData.kp_unit,
        start_kp: formData.start_kp,
        start_kp_unit: formData.start_kp_unit,
        end_kp: formData.end_kp,
        end_kp_unit: formData.end_kp_unit,
        easting: formData.easting,
        easting_unit: formData.easting_unit,
        northing: formData.northing,
        northing_unit: formData.northing_unit,
        depth: formData.depth,
        depth_unit: formData.depth_unit,
        additionalInfo: formData.additionalInfo,
      };

      const updateData = {
        id_no: generatedIdNo,
        q_id: formData.q_id,
        code: formData.code,
        metadata,
      };

      await fetcher(`/api/structure-components/item/${component.id}`, {
        method: "PATCH",
        body: JSON.stringify(updateData),
      });

      if (listKey) {
        mutate(listKey);
      }
      if (structureId) {
        mutate(`/api/structure-components/${structureId}`);
        mutate(`/api/platform/${structureId}`);
      }
      if (allComponentsKey) {
        mutate(allComponentsKey);
      }

      toast("Component updated successfully", { position: "bottom-right" });
      onOpenChange(false);
    } catch (error) {
      console.error("Failed to update component", error);
      toast("Failed to update component");
    } finally {
      setIsSaving(false);
    }
  };

  const { data: commentsData, isLoading: commentsLoading } = useSWR(
    component && component.id ? `/api/comment/component/${component.id}` : null,
    fetcher
  );

  const { data: attachmentsData, isLoading: attachmentsLoading } = useSWR(
    component && component.id ? `/api/attachment/component/${component.id}` : null,
    fetcher
  );

  if (!open || !component) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl rounded-[2rem] p-0 overflow-hidden border-none shadow-2xl max-h-[95vh] flex flex-col">
        <DialogHeader className="p-8 bg-slate-50/50 dark:bg-slate-900/50 border-b relative overflow-hidden shrink-0">
          <div className="absolute top-0 right-0 p-8 opacity-5">
            <Wrench className="h-24 w-24 -rotate-12" />
          </div>
          <div className="flex items-center gap-4 mb-2">
            <div className="h-12 w-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
              <Wrench className="h-6 w-6" />
            </div>
            <div>
              <DialogTitle className="text-2xl font-black uppercase tracking-tight">
                Edit Component Spec
              </DialogTitle>
              <DialogDescription className="text-[10px] font-bold uppercase tracking-widest text-slate-500 flex flex-col gap-1">
                <span className="flex items-center gap-2">
                  <span className="text-blue-600 font-black">{component?.id_no}</span>
                  {component?.updated_at && (
                    <>
                      <span className="opacity-20 text-slate-400">|</span>
                      <span>Updated: {new Date(component.updated_at).toLocaleDateString()}</span>
                    </>
                  )}
                </span>
                {typeName && (
                  <span className="text-blue-600 dark:text-blue-400 font-black mt-1">
                    {typeName}
                  </span>
                )}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-8 pt-6">
          <Tabs defaultValue={defaultTab || "specifications"} className="w-full">
            <TabsList
              className={cn(
                "grid w-full mb-8 bg-slate-100/50 dark:bg-slate-800/50 p-1 rounded-2xl h-12",
                (component?.code || "").toUpperCase() === "AN" ? "grid-cols-5" : "grid-cols-4"
              )}
            >
              <TabsTrigger
                value="specifications"
                className="rounded-xl font-bold uppercase text-[10px] tracking-widest data-[state=active]:bg-white dark:data-[state=active]:bg-slate-950 data-[state=active]:shadow-sm"
              >
                Specifications
              </TabsTrigger>
              <TabsTrigger
                value="specifications2"
                className="rounded-xl font-bold uppercase text-[10px] tracking-widest data-[state=active]:bg-white dark:data-[state=active]:bg-slate-950 data-[state=active]:shadow-sm"
              >
                Association
              </TabsTrigger>
              <TabsTrigger
                value="comments"
                className="rounded-xl font-bold uppercase text-[10px] tracking-widest data-[state=active]:bg-white dark:data-[state=active]:bg-slate-950 data-[state=active]:shadow-sm"
              >
                Comments
              </TabsTrigger>
              <TabsTrigger
                value="attachments"
                className="rounded-xl font-bold uppercase text-[10px] tracking-widest data-[state=active]:bg-white dark:data-[state=active]:bg-slate-950 data-[state=active]:shadow-sm"
              >
                Attachments
              </TabsTrigger>
              {(component?.code || "").toUpperCase() === "AN" && (
                <TabsTrigger
                  value="anode-history"
                  className="rounded-xl font-bold uppercase text-[10px] tracking-widest data-[state=active]:bg-white dark:data-[state=active]:bg-slate-950 data-[state=active]:shadow-sm text-blue-600 dark:text-blue-400"
                >
                  Anode History
                </TabsTrigger>
              )}
            </TabsList>

            {/* Specifications Tab */}
            <TabsContent value="specifications" className="space-y-8 mt-0 outline-none">
              <div className="grid grid-cols-12 gap-6 bg-slate-50/50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/60 rounded-[1.5rem] p-8">
                {/* Row 1: Q ID, Description, Code */}
                <div className="col-span-3 space-y-2">
                  <Label
                    htmlFor="edit-qId"
                    className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                  >
                    Q Id
                  </Label>
                  <Input
                    id="edit-qId"
                    className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11"
                    value={formData.q_id}
                    onChange={(e) => handleChange("q_id", e.target.value)}
                  />
                  <p className="text-[9px] font-mono font-bold text-slate-400 ml-1 truncate">
                    ID No: {generatedIdNo || component?.id_no || "-"}
                  </p>
                </div>

                <div className="col-span-7 space-y-2">
                  <Label
                    htmlFor="edit-description"
                    className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                  >
                    Description
                  </Label>
                  <Input
                    id="edit-description"
                    className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 h-11"
                    value={formData.description}
                    onChange={(e) => handleChange("description", e.target.value)}
                  />
                </div>

                <div className="col-span-2 space-y-2">
                  <Label
                    htmlFor="edit-code"
                    className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                  >
                    Code
                  </Label>
                  <Input
                    id="edit-code"
                    className="rounded-xl border-slate-200 dark:border-slate-800 bg-slate-100/50 dark:bg-slate-800/20 font-black h-11"
                    value={formData.code}
                    onChange={(e) => handleChange("code", e.target.value)}
                  />
                </div>

                {pageType === "platform" && (
                  <>
                    {/* Col 1: Start/End Node */}
                    <div className="col-span-4 space-y-6">
                      <div className="space-y-2 text-blue-600">
                        <Label
                          htmlFor="edit-sNode"
                          className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                        >
                          Start Node
                        </Label>
                        <Input
                          id="edit-sNode"
                          className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11"
                          value={formData.s_node}
                          onChange={(e) => handleChange("s_node", e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label
                          htmlFor="edit-eNode"
                          className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                        >
                          End Node
                        </Label>
                        <Input
                          id="edit-eNode"
                          className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11"
                          value={formData.f_node}
                          onChange={(e) => handleChange("f_node", e.target.value)}
                        />
                      </div>
                    </div>

                    {/* Col 2: Start/End Leg */}
                    <div className="col-span-4 space-y-6">
                      <div className="space-y-2">
                        <Label
                          htmlFor="edit-sLeg"
                          className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                        >
                          Start Leg
                        </Label>
                        <Select
                          value={formData.s_leg || ""}
                          onValueChange={(val) => handleChange("s_leg", val)}
                        >
                          <SelectTrigger
                            id="edit-sLeg"
                            className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                          >
                            <SelectValue placeholder="Select start leg" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {(() => {
                              const opts = [...legOptions];
                              if (formData.s_leg && !opts.some((o: any) => o.value === formData.s_leg)) {
                                opts.unshift({ value: formData.s_leg, label: formData.s_leg });
                              }
                              return opts.map((opt: any) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.label}
                                </SelectItem>
                              ));
                            })()}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label
                          htmlFor="edit-eLeg"
                          className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                        >
                          End Leg
                        </Label>
                        <Select
                          value={formData.f_leg || ""}
                          onValueChange={(val) => handleChange("f_leg", val)}
                        >
                          <SelectTrigger
                            id="edit-eLeg"
                            className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                          >
                            <SelectValue placeholder="Select end leg" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl">
                            {(() => {
                              const opts = [...legOptions];
                              if (formData.f_leg && !opts.some((o: any) => o.value === formData.f_leg)) {
                                opts.unshift({ value: formData.f_leg, label: formData.f_leg });
                              }
                              return opts.map((opt: any) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.label}
                                </SelectItem>
                              ));
                            })()}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Col 3: Elevation 1/2 */}
                    <div className="col-span-4 space-y-6">
                      <div className="space-y-2">
                        <Label
                          htmlFor="edit-elv1"
                          className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                        >
                          Elevation 1
                        </Label>
                        <div className="relative">
                          <Input
                            id="edit-elv1"
                            className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                            value={formData.elv_1}
                            onChange={(e) => handleChange("elv_1", e.target.value)}
                          />
                          <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                            <Select
                              value={
                                formData.elv_1_unit ||
                                getDefaultUnit(
                                  "LENGTH",
                                  isImperial,
                                  "elv_1",
                                  component?.code || undefined
                                )
                              }
                              onValueChange={(val) => handleChange("elv_1_unit", val)}
                            >
                              <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="rounded-xl">
                                {getUnitOptions("LENGTH", isImperial).map((u) => (
                                  <SelectItem key={u} value={u} className="lowercase">
                                    {u}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label
                          htmlFor="edit-elv2"
                          className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                        >
                          Elevation 2
                        </Label>
                        <div className="relative">
                          <Input
                            id="edit-elv2"
                            className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                            value={formData.elv_2}
                            onChange={(e) => handleChange("elv_2", e.target.value)}
                          />
                          <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                            <Select
                              value={
                                formData.elv_2_unit ||
                                getDefaultUnit(
                                  "LENGTH",
                                  isImperial,
                                  "elv_2",
                                  component?.code || undefined
                                )
                              }
                              onValueChange={(val) => handleChange("elv_2_unit", val)}
                            >
                              <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="rounded-xl">
                                {getUnitOptions("LENGTH", isImperial).map((u) => (
                                  <SelectItem key={u} value={u} className="lowercase">
                                    {u}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}
                {/* Row 3/4: Context & Measurables */}
                {pageType === "platform" ? (
                  <>
                    {/* Platform Row: Distance, Clock Pos, Level, Face */}
                    <div className="col-span-3 space-y-2">
                      <Label
                        htmlFor="edit-dist"
                        className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                      >
                        Distance
                      </Label>
                      <div className="relative">
                        <Input
                          id="edit-dist"
                          className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                          value={formData.dist}
                          onChange={(e) => handleChange("dist", e.target.value)}
                        />
                        <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                          <Select
                            value={
                              formData.dist_unit ||
                              getDefaultUnit(
                                "LENGTH",
                                isImperial,
                                "dist",
                                component?.code || undefined
                              ) || ""
                            }
                            onValueChange={(val) => handleChange("dist_unit", val)}
                          >
                            <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {getUnitOptions("LENGTH", isImperial).map((u) => (
                                <SelectItem key={u} value={u} className="lowercase">
                                  {u}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                    <div className="col-span-3 space-y-2">
                      <Label
                        htmlFor="edit-clockPos"
                        className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                      >
                        Clock Position
                      </Label>
                      <Select
                        value={formData.clk_pos || ""}
                        onValueChange={(val) => handleChange("clk_pos", val)}
                        disabled={!positionLib}
                      >
                        <SelectTrigger
                          id="edit-clockPos"
                          className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                        >
                          <SelectValue placeholder="Select position" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          {Array.from(new Map(positionLib?.data
                            ?.filter((x: any) => x.lib_code === "POSITION")
                            .map((x: any) => [x.lib_id, x]) || []).values())
                            .map((x: any) => (
                              <SelectItem key={x.lib_id} value={String(x.lib_id)}>
                                {x.lib_id}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-3 space-y-2">
                      <Label
                        htmlFor="edit-level"
                        className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                      >
                        Level
                      </Label>
                      <Select
                        value={formData.lvl || ""}
                        onValueChange={(val) => handleChange("lvl", val)}
                        disabled={levelOptions.length === 0}
                      >
                        <SelectTrigger
                          id="edit-level"
                          className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                        >
                          <SelectValue placeholder="Select level" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl">
                          {levelOptions.map((opt: any) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-3 space-y-2 flex flex-col">
                      <Label
                        htmlFor="edit-face"
                        className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-white ml-1"
                      >
                        Face
                      </Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            id="edit-face"
                            disabled={faceOptions.length === 0}
                            className={cn(
                              "w-full justify-between rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold",
                              formData.face ? "dark:text-white" : "dark:text-slate-500 font-normal"
                            )}
                          >
                            <span className="truncate">
                              {formData.face || "Select face"}
                            </span>
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-[200px] p-0 rounded-xl max-h-[300px] overflow-y-auto z-[9999]" align="start">
                          <div className="p-2 flex flex-col gap-1">
                            {faceOptions.map((opt: any) => {
                              const currentVal = formData.face;
                              const currentFaces = currentVal ? currentVal.split(',').map((f: string) => f.trim()) : [];
                              const isChecked = currentFaces.includes(opt.value);
                              return (
                                <div
                                  key={opt.value}
                                  className="flex items-center space-x-2 rounded hover:bg-slate-100 dark:hover:bg-slate-800 p-2 cursor-pointer"
                                  onClick={() => handleFaceToggle(opt.value)}
                                >
                                  <Checkbox checked={isChecked} />
                                  <span className="text-sm">{opt.label}</span>
                                </div>
                              );
                            })}
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>

                    {/* Platform Row: Part, Structural Group (Identity) */}
                    <div className="col-span-6 space-y-2">
                      <Label
                        htmlFor="edit-part"
                        className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                      >
                        Part
                      </Label>
                      <Select
                        value={formData.top_und}
                        onValueChange={(val) => handleChange("top_und", val)}
                      >
                        <SelectTrigger
                          id="edit-part"
                          className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                        >
                          <SelectValue placeholder="Select part" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl z-[9999]">
                          <SelectItem value="TOPSIDE">TOPSIDE</SelectItem>
                          <SelectItem value="SUBSEA">SUBSEA</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="col-span-6 space-y-2">
                      <Label
                        htmlFor="edit-group"
                        className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                      >
                        Structural Group
                      </Label>
                      <Select
                        value={formData.comp_group}
                        onValueChange={(val) => handleChange("comp_group", val)}
                      >
                        <SelectTrigger
                          id="edit-group"
                          className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                        >
                          <SelectValue placeholder="Select structural group" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl z-[9999]">
                          {Array.from(new Map(compGroupLib?.data
                            ?.filter((x: any) => x.lib_code === "COMPGRP")
                            .map((x: any) => [x.lib_id, x]) || []).values())
                            .map((x: any) => (
                              <SelectItem key={x.lib_id} value={String(x.lib_id)}>
                                {x.lib_desc}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Cross-structure association for Riser (RS) components (Main Property Sheet) */}
                    {(formData.code?.toLowerCase() === "rs" || component?.code?.toLowerCase() === "rs" || typeName?.trim().toLowerCase() === "riser") && (
                      <div className="col-span-12 space-y-2 p-5 rounded-2xl bg-blue-50/60 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-800/50 shadow-sm transition-all mt-2">
                        <div className="flex items-center justify-between">
                          <Label
                            htmlFor="edit-associatedPipeline"
                            className="text-[11px] font-black uppercase tracking-widest text-blue-700 dark:text-blue-300 ml-1 flex items-center gap-2"
                          >
                            <GitBranch className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                            Associated Pipeline Structure (Connected Pipeline)
                          </Label>
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 px-2.5 py-0.5 rounded-full border border-blue-200/50 dark:border-blue-800/40">
                            Single Pipeline Association Only
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 ml-1">
                          Select the pipeline structure connected to this riser. The linked riser will be inspected and included in the pipeline datasheet reports.
                        </p>
                        <Select
                          value={
                            formData.associated_pipeline_id
                              ? String(formData.associated_pipeline_id)
                              : (component?.metadata?.associated_pipeline_id ? String(component.metadata.associated_pipeline_id) : "none")
                          }
                          onValueChange={(val) => {
                            if (val === "none") {
                              handleChange("associated_pipeline_id", null);
                              handleChange("associated_pipeline_title", "");
                            } else {
                              const selectedPipe = pipelinesList.find((p: any) => String(p.pipe_id) === String(val));
                              handleChange("associated_pipeline_id", Number(val));
                              handleChange("associated_pipeline_title", selectedPipe?.title || `Pipeline #${val}`);
                            }
                          }}
                        >
                          <SelectTrigger
                            id="edit-associatedPipeline"
                            className={cn(
                              "rounded-xl border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-950 h-11 font-bold",
                              (formData.associated_pipeline_id || component?.metadata?.associated_pipeline_id)
                                ? "text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/20"
                                : "text-slate-500"
                            )}
                          >
                            <SelectValue placeholder="-- Select Connected Pipeline Structure --" />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl max-h-[300px] z-[9999]">
                            <SelectItem value="none">-- None (Not Connected) --</SelectItem>
                            {pipelinesList.map((p: any) => (
                              <SelectItem key={p.pipe_id} value={String(p.pipe_id)}>
                                {p.title} {p.field_name || p.pfield ? `(${p.field_name || p.pfield})` : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {pageType !== "pipeline" && (
                      <>
                        {/* Non-Platform Row 3: Distance, Elevation 1, Elevation 2 */}
                        <div className="col-span-4 space-y-2">
                          <Label
                            htmlFor="edit-dist"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Distance
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-dist"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.dist}
                              onChange={(e) => handleChange("dist", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.dist_unit ||
                                  getDefaultUnit(
                                    "LENGTH",
                                    isImperial,
                                    "dist",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("dist_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl">
                                  {getUnitOptions("LENGTH", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>
                        <div className="col-span-4 space-y-2">
                          <Label
                            htmlFor="edit-elv1"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Elevation 1
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-elv1"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.elv_1}
                              onChange={(e) => handleChange("elv_1", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.elv_1_unit ||
                                  getDefaultUnit(
                                    "LENGTH",
                                    isImperial,
                                    "elv_1",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("elv_1_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl">
                                  {getUnitOptions("LENGTH", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>
                        <div className="col-span-4 space-y-2">
                          <Label
                            htmlFor="edit-elv2"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Elevation 2
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-elv2"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.elv_2}
                              onChange={(e) => handleChange("elv_2", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.elv_2_unit ||
                                  getDefaultUnit(
                                    "LENGTH",
                                    isImperial,
                                    "elv_2",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("elv_2_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl">
                                  {getUnitOptions("LENGTH", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        {/* Non-Platform Row 4: Clock Position, Level, Face */}
                        <div className="col-span-4 space-y-2">
                          <Label
                            htmlFor="edit-clockPos"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Clock Position
                          </Label>
                          <Select
                            value={formData.clk_pos}
                            onValueChange={(val) => handleChange("clk_pos", val)}
                            disabled={!positionLib}
                          >
                            <SelectTrigger
                              id="edit-clockPos"
                              className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                            >
                              <SelectValue placeholder="Select position" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {Array.from(new Map(positionLib?.data
                                ?.filter((x: any) => x.lib_code === "POSITION")
                                .map((x: any) => [x.lib_id, x]) || []).values())
                                .map((x: any) => (
                                  <SelectItem key={x.lib_id} value={String(x.lib_id)}>
                                    {x.lib_id}
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="col-span-4 space-y-2">
                          <Label
                            htmlFor="edit-level"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Level
                          </Label>
                          <Select
                            value={formData.lvl}
                            onValueChange={(val) => handleChange("lvl", val)}
                            disabled={levelOptions.length === 0}
                          >
                            <SelectTrigger
                              id="edit-level"
                              className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                            >
                              <SelectValue placeholder="Select level" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl">
                              {levelOptions.map((opt: any) => (
                                <SelectItem key={opt.value} value={opt.value}>
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="col-span-4 space-y-2 flex flex-col">
                          <Label
                            htmlFor="edit-face"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-white ml-1"
                          >
                            Face
                          </Label>
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                id="edit-face"
                                disabled={faceOptions.length === 0}
                                className={cn(
                                  "w-full justify-between rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold",
                                  formData.face ? "dark:text-white" : "dark:text-slate-500 font-normal"
                                )}
                              >
                                <span className="truncate">
                                  {formData.face || "Select face"}
                                </span>
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-[200px] p-0 rounded-xl max-h-[300px] overflow-y-auto z-[9999]" align="start">
                              <div className="p-2 flex flex-col gap-1">
                                {faceOptions.map((opt: any) => {
                                  const currentVal = formData.face;
                                  const currentFaces = currentVal ? currentVal.split(',').map((f: string) => f.trim()) : [];
                                  const isChecked = currentFaces.includes(opt.value);
                                  return (
                                    <div
                                      key={opt.value}
                                      className="flex items-center space-x-2 rounded hover:bg-slate-100 dark:hover:bg-slate-800 p-2 cursor-pointer"
                                      onClick={() => handleFaceToggle(opt.value)}
                                    >
                                      <Checkbox checked={isChecked} />
                                      <span className="text-sm">{opt.label}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </PopoverContent>
                          </Popover>
                        </div>

                        {/* Row 5: Part, Structural Group (Identity) */}
                        <div className="col-span-6 space-y-2">
                          <Label
                            htmlFor="edit-part"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Part
                          </Label>
                          <Select
                            value={formData.top_und}
                            onValueChange={(val) => handleChange("top_und", val)}
                          >
                            <SelectTrigger
                              id="edit-part"
                              className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                            >
                              <SelectValue placeholder="Select part" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl z-[9999]">
                              <SelectItem value="TOPSIDE">TOPSIDE</SelectItem>
                              <SelectItem value="SUBSEA">SUBSEA</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="col-span-6 space-y-2">
                          <Label
                            htmlFor="edit-group"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Structural Group
                          </Label>
                          <Select
                            value={formData.comp_group}
                            onValueChange={(val) => handleChange("comp_group", val)}
                          >
                            <SelectTrigger
                              id="edit-group"
                              className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 h-11 font-bold"
                            >
                              <SelectValue placeholder="Select structural group" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl z-[9999]">
                              {Array.from(new Map(compGroupLib?.data
                                ?.filter((x: any) => x.lib_code === "COMPGRP")
                                .map((x: any) => [x.lib_id, x]) || []).values())
                                .map((x: any) => (
                                  <SelectItem key={x.lib_id} value={String(x.lib_id)}>
                                    {x.lib_desc}
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </>
                    )}
                  </>
                )}

                {pageType === "pipeline" && (
                  <>
                    {["pp", "pipe", "pl"].includes(component?.code?.toLowerCase() || "") ? (
                      <div className="col-span-12 grid grid-cols-5 gap-6">
                        <div className="space-y-2">
                          <Label
                            htmlFor="edit-start-kp"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Start KP
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-start-kp"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.start_kp}
                              onChange={(e) => handleChange("start_kp", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.start_kp_unit ||
                                  getDefaultUnit(
                                    "DISTANCE",
                                    isImperial,
                                    "start_kp",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("start_kp_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>

                                <SelectContent className="rounded-xl z-[9999]">
                                  {getUnitOptions("DISTANCE", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <Label
                            htmlFor="edit-end-kp"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            End KP
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-end-kp"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.end_kp}
                              onChange={(e) => handleChange("end_kp", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.end_kp_unit ||
                                  getDefaultUnit(
                                    "DISTANCE",
                                    isImperial,
                                    "end_kp",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("end_kp_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>

                                <SelectContent className="rounded-xl z-[9999]">
                                  {getUnitOptions("DISTANCE", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <Label
                            htmlFor="edit-easting"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Easting
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-easting"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.easting}
                              onChange={(e) => handleChange("easting", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.easting_unit ||
                                  getDefaultUnit(
                                    "LENGTH",
                                    isImperial,
                                    "easting",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("easting_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>

                                <SelectContent className="rounded-xl z-[9999]">
                                  {getUnitOptions("LENGTH", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <Label
                            htmlFor="edit-northing"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Northing
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-northing"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.northing}
                              onChange={(e) => handleChange("northing", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.northing_unit ||
                                  getDefaultUnit(
                                    "LENGTH",
                                    isImperial,
                                    "northing",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("northing_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>

                                <SelectContent className="rounded-xl z-[9999]">
                                  {getUnitOptions("LENGTH", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <Label
                            htmlFor="edit-depth"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Depth
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-depth"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.depth}
                              onChange={(e) => handleChange("depth", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.depth_unit ||
                                  getDefaultUnit(
                                    "LENGTH",
                                    isImperial,
                                    "depth",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("depth_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>

                                <SelectContent className="rounded-xl z-[9999]">
                                  {getUnitOptions("LENGTH", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="col-span-3 space-y-2">
                          <Label
                            htmlFor="edit-kp"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            KP
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-kp"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.kp}
                              onChange={(e) => handleChange("kp", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.kp_unit ||
                                  getDefaultUnit(
                                    "DISTANCE",
                                    isImperial,
                                    "kp",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("kp_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>

                                <SelectContent className="rounded-xl z-[9999]">
                                  {getUnitOptions("DISTANCE", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        <div className="col-span-3 space-y-2">
                          <Label
                            htmlFor="edit-easting"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Easting
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-easting"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.easting}
                              onChange={(e) => handleChange("easting", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.easting_unit ||
                                  getDefaultUnit(
                                    "LENGTH",
                                    isImperial,
                                    "easting",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("easting_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>

                                <SelectContent className="rounded-xl z-[9999]">
                                  {getUnitOptions("LENGTH", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        <div className="col-span-3 space-y-2">
                          <Label
                            htmlFor="edit-northing"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Northing
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-northing"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.northing}
                              onChange={(e) => handleChange("northing", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.northing_unit ||
                                  getDefaultUnit(
                                    "LENGTH",
                                    isImperial,
                                    "northing",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("northing_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>

                                <SelectContent className="rounded-xl z-[9999]">
                                  {getUnitOptions("LENGTH", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        <div className="col-span-3 space-y-2">
                          <Label
                            htmlFor="edit-depth"
                            className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                          >
                            Depth
                          </Label>
                          <div className="relative">
                            <Input
                              id="edit-depth"
                              className="rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-bold h-11 pr-20"
                              value={formData.depth}
                              onChange={(e) => handleChange("depth", e.target.value)}
                            />
                            <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                              <Select
                                value={
                                  formData.depth_unit ||
                                  getDefaultUnit(
                                    "LENGTH",
                                    isImperial,
                                    "depth",
                                    component?.code || undefined
                                  ) || ""
                                }
                                onValueChange={(val) => handleChange("depth_unit", val)}
                              >
                                <SelectTrigger className="h-8 min-w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-black rounded-lg w-auto px-2">
                                  <SelectValue />
                                </SelectTrigger>

                                <SelectContent className="rounded-xl z-[9999]">
                                  {getUnitOptions("LENGTH", isImperial).map((u) => (
                                    <SelectItem key={u} value={u} className="lowercase">
                                      {u}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* Additional Details */}
                {Object.keys(formData.additionalInfo).length > 0 && (
                  <div className="col-span-12 pt-8 border-t border-slate-200/60 dark:border-slate-800/60 space-y-6">
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                        <Settings2 className="h-4 w-4 text-slate-500" />
                      </div>
                      <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">
                        Additional Specifications
                      </h3>
                    </div>
                    <div className="grid grid-cols-2 gap-x-12 gap-y-6 px-1">
                      {Object.entries(formData.additionalInfo).map(([key, value]) => {
                        if (key === "del") return null;
                        if (key.endsWith("_unit")) return null;
                        if (key === "length_unit" || key === "diameter_unit") return null;

                        const structuralFields = [
                          "desig",
                          "beam_desig",
                          "chan_desig",
                          "ang_desig",
                          "v_chan_desig",
                          "h_chan_desig",
                          "nom_size",
                          "wall_thk",
                          "out_diam",
                          "flan_wid",
                          "flan_thk",
                          "flan_avg_thk",
                          "depth",
                          "web_thk",
                          "stem_thk",
                        ];

                        const lowerCode = (formData.code || component?.code || "")
                          .trim()
                          .toLowerCase();

                        if (
                          ["hd", "hm", "vd", "vm"].includes(lowerCode) &&
                          structuralFields.includes(key)
                        ) {
                          const selectedType = formData.additionalInfo.thetype;
                          const allowedFields: Record<string, string[]> = {
                            "Steel Pipe": ["nom_size", "wall_thk", "out_diam"],
                            "I Beam": ["desig", "flan_wid", "flan_thk", "depth", "web_thk"],
                            "H Column": ["desig", "flan_wid", "flan_thk", "depth", "web_thk"],
                            Channel: ["desig", "flan_wid", "flan_avg_thk", "depth", "web_thk"],
                            "Equal Angle": ["desig"],
                            "Unequal Angle": ["desig"],
                            "Double Angles": ["desig"],
                            "Structural Tee": ["desig", "flan_wid", "flan_thk", "depth", "stem_thk"],
                            "Beam and ChannelIn": ["beam_desig", "chan_desig"],
                            "Two Channels": ["v_chan_desig", "h_chan_desig"],
                            "Channel and Angle": ["chan_desig", "ang_desig"],
                            "Box Section": ["nom_size", "wall_thk"],
                            "Rectangular Section": ["nom_size", "wall_thk"],
                            "Welded Plate Girders": ["desig", "flan_wid", "flan_thk", "depth", "web_thk"],
                          };
                          if (!selectedType || !allowedFields[selectedType]?.includes(key)) {
                            return null;
                          }
                        }
                        let label = key
                          .split("_")
                          .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
                          .join(" ");

                        if (key === "wall_thk")
                          label = lowerCode === "cl" ? "Attach Stub Length" : "Wall Thickness";
                        if (key === "fender_type") label = "Boat Fender Types";
                        if (key === "no_subsea") label = "No. Subsea Attachments";
                        if (key === "no_topside") label = "No. Topside Attachments";
                        if (key === "no_undattach")
                          label = lowerCode === "bb" ? "No. Subsea Attach." : "No Undattach";
                        if (key === "no_topattach")
                          label = lowerCode === "bb" ? "No. Subsea Attach." : "No Topattach";
                        if (key === "type" && lowerCode === "an") label = "Installed Type";
                        if (key === "thetype" && lowerCode === "an") label = "Anode Types";
                        if (key === "position" && lowerCode === "an") label = "Anode Position";
                        if (key === "material" && lowerCode === "an")
                          label = "Anode Material Types";
                        if (key === "fitting" && lowerCode === "an") label = "Anode Fitting Types";
                        if (key === "termination_p" && lowerCode === "cs")
                          label = "Termination Depth";
                        if (key === "injection_line" && lowerCode === "cs")
                          label = "Injection Line Fitted";
                        if (key === "bumper_type") label = "Boat Bumper Types";
                        if (key === "nc_wall_thk") label = "node can wall thickness";
                        if (key === "memb_wall_thk") label = "member wall thickness";
                        if (key === "node_diam") label = "node diameter";
                        if (key === "memb_diam") label = "member diameter";
                        if (key === "supp_wt") label = "support wall thickness";
                        if (key === "memb_wt") label = "member wall thickness";
                        if (key === "supp_diam") label = "support diameter";
                        if (key === "csum_typ") label = "Caisson Type";
                        if (key === "cais_at") label = "Caisson Attachment Type";
                        if (key === "corr_ctg") label = "Corrosion Coating Type";
                        if (key === "clam_typ") label = "Clamp Types";
                        if (key === "clam_mat") label = "Clamp Materials";
                        if (key === "liner_reqd") label = "Liner Required";
                        if (key === "bolt_diam") label = "Bolt Diameter";
                        if (key === "out_diam") label = "Outside Diameter";
                        if (key === "in_diam") label = "Inside Diameter";
                        if (key === "coat_typ") label = "Coating Type";
                        if (key === "cgud_typ") label = "Conductor Guide Frame Types";
                        if (key === "fitg_typ") label = "Fitting Type";
                        if (key === "no_caissons") label = "No. Protected Caissons";
                        if (key === "no_conductors") label = "No. Protected Conductor";

                        if (key === "pipe_mat") label = "Pipeline Material";
                        if (key === "spool_piece") label = "Spool Piece?";
                        if (key === "cons_span") label = "Constructional Span";
                        if (key === "oper_span") label = "Operational Span";
                        if (key === "coat_cond") label = "Coating Condition";
                        if (key === "gen_cond") label = "General Condition";

                        if (key === "easting") label = "Easting";
                        if (key === "northing") label = "Northing";
                        if (key === "equipment") label = "Equipment";
                        if (key === "location_no") label = "Location No.";

                        if (key === "int_stiff") label = "Internal Stiffening";
                        if (key === "ext_stiff") label = "External Stiffening";

                        if (key === "nominal_diam") label = "Nominal Diameter";
                        if (key === "purch_date") label = "Purchase Date";
                        if (key === "electrically_cont") label = "Electrically Continuous";
                        if (key === "pile_typ") label = "Pile Types";
                        if (key === "pile_mat") label = "Pile Materials";
                        if (key === "pgud_typ") label = "Pile Guide Frame Types";
                        if (key === "pgud_mat") label = "Pile Guide Materials";
                        if (key === "pgud_fas") label = "Pile Guide Attachment Methods";
                        if (key === "pile_present") label = "Pile Present in Guide Frame";
                        if (key === "desig") label = "Designation";
                        if (key === "beam_desig") label = "Beam Designation";
                        if (key === "chan_desig") label = "Channel Designation";
                        if (key === "ang_desig") label = "Angle Designation";
                        if (key === "v_chan_desig") label = "Vertical Channel Designation";
                        if (key === "h_chan_desig") label = "Horizontal Channel Designation";
                        if (key === "nom_size") label = "Nominal Size";
                        if (key === "flan_wid") label = "Flange Width";
                        if (key === "flan_thk") label = "Flange Thickness";
                        if (key === "flan_avg_thk") label = "Flange Avg. Thickness";
                        if (key === "web_thk") label = "Web Thickness";
                        if (key === "stem_thk") label = "Stem Thickness";
                        if (key === "depth") label = "Depth";
                        if (
                          key === "thetype" &&
                          (lowerCode === "hd" ||
                            lowerCode === "hm" ||
                            lowerCode === "vd" ||
                            lowerCode === "vm" ||
                            lowerCode === "sg" ||
                            lowerCode === "cu")
                        )
                          label = "Type";

                        if (key === "ctry_typ") label = "Cable Tray Type";
                        if (key === "ctry_pos") label = "Cable Tray Position";
                        if (key === "ctry_mat") label = "Cable Tray Material";
                        if (key === "ctry_fas") label = "Cable Tray Attachment";
                        if (key === "face_pos") label = "Face Orientation/Position";
                        if (key === "memb_mat") label = "Member Material";
                        if (key === "corr_ctg") label = "Corrosion Coating Type";
                        if (key === "hose_typ") label = "Hose Types";
                        if (key === "hose_man") label = "Hose (all Hose types) Manuf.";
                        if (key === "flan_cls") label = "Flange Classes";
                        if (key === "hose_cnt") label = "Hose Contents";
                        if (key === "weld_typ") label = "Weld Types";
                        if (key === "weld_des") label = "Weld Design Code";
                        if (key === "weld_mat") label = "Weld Materials";
                        if (key === "weld_cfg") label = "Weld Configurations";
                        if (key === "risr_typ") label = "Riser Type";
                        if (key === "risr_mat") label = "Pipeline End/Riser Material";
                        if (key === "pipe_rtg") label = "Pipeline/Riser/Clamp Rating";
                        if (key === "risg_typ") label = "Riser Guard Types";
                        if (key === "risb_typ") label = "Support Beam Types";
                        if (key === "stub_mat") label = "Conical Stub Material";
                        if (key === "wsup_typ") label = "Weld-Supported Component Types";
                        if (key === "has_gas_seepage") label = "Has Gas Seepage?";
                        if (key === "qid_member_attached") label = "QID Member Attached To";
                        if (key === "boatlanding_types") label = "Boatlanding Types";
                        if (key === "valve_status") label = "Status of the Valve";
                        if (key === "dist_from_legs") label = "dist. from legs";
                        if (key === "tapv_typ") label = "Pipeline Tap Valve Type";
                        if (key === "pipe_cls") label = "Pipe Class";
                        if (key === "cage_typ") label = "Cage Type";
                        if (key === "tapv_mat") label = "Pipeline Tap Valve Material";
                        if (key === "tapv_ctg") label = "Pipeline Tap Valve Coating";
                        if (key === "cage_atc") label = "Cage Attachment Type";
                        if (key === "valv_man") label = "Valve Manufacturers";
                        if (key === "blind_flange") label = "Blind Flange?";
                        if (key === "diameter") label = "Diameter";
                        if (key === "desg_press") label = "Design Pressure";
                        if (key === "op_press") label = "Operating Pressure";
                        if (key === "no_supports") label = "No. of Supports";
                        if (key === "plid_typ") label = "Repair Clamp Type";
                        if (key === "pipe_rtg") label = "Pipeline/Riser/Clamp Rating";
                        if (key === "no_bolts") label = "No. Bolts";
                        if (key === "bolt_tension") label = "Bolt Tension";
                        if (key === "seal_welded") label = "Seal Welded";
                        if (key === "perm_clamp") label = "Permanent Clamp";
                        if (key === "supo_typ") label = "Support Type";
                        if (key === "fj_typ") label = "Field Joint Wrappings";

                        let unit: string | null = null;
                        let unitOptions: string[] = [];
                        const k = key.toLowerCase();
                        const isImperial = platformData?.data?.def_unit === "IMPERIAL";

                        // Get category from config
                        const componentConfig = specUiConfig.components.find(
                          (c: any) => c.code?.toLowerCase() === lowerCode
                        );
                        const fieldConfig = componentConfig?.fields.find(
                          (f: any) => f.name === key
                        );
                        const category = fieldConfig?.unitcategory || null;

                        // Fallback logic if category is missing in config
                        const resolvedCategory =
                          category ||
                          (k.includes("weight") || k.includes("wt")
                            ? "weight"
                            : k.includes("length") ||
                                k.includes("width") ||
                                k.includes("diameter") ||
                                k.includes("depth") ||
                                k.includes("dim") ||
                                k.includes("span")
                              ? "length"
                              : null);

                        const options = getUnitOptions(resolvedCategory, isImperial);
                        if (options.length > 0) {
                          unitOptions = options;
                          unit =
                            formData.additionalInfo[`${key}_unit`] ||
                            getDefaultUnit(resolvedCategory, isImperial, key, lowerCode);
                        } else {
                          // Special cases for fields without a direct category in config
                          if (key === "angle" && lowerCode === "yp") {
                            unit = "deg.";
                            unitOptions = ["deg."];
                          } else if (key === "life" && lowerCode === "an") {
                            unit = "years";
                            unitOptions = ["years"];
                          } else if (
                            (key === "desg_press" || key === "op_press") &&
                            lowerCode === "rs"
                          ) {
                            unit = "bars";
                            unitOptions = ["bars", "psi"];
                          } else {
                            // Default fallback - no unit
                            unit = null;
                            unitOptions = [];
                          }
                        }

                        // Override with existing unit if available
                        if (formData.additionalInfo[`${key}_unit`]) {
                          unit = formData.additionalInfo[`${key}_unit`];
                          if (unit && !unitOptions.includes(unit)) unitOptions.push(unit);
                        }

                        const renderSelect = (
                          fieldKey: string,
                          placeholder: string,
                          data: any,
                          extraLabel?: string
                        ) => (
                          <div key={fieldKey} className="space-y-2">
                            <Label
                              htmlFor={`edit-${fieldKey}`}
                              className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                            >
                              {extraLabel || label}
                            </Label>
                            <Select
                              value={value || ""}
                              onValueChange={(val) => handleAdditionalInfoChange(fieldKey, val)}
                              disabled={!data}
                            >
                              <SelectTrigger
                                id={`edit-${fieldKey}`}
                                className="h-11 rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-bold"
                              >
                                <SelectValue placeholder={placeholder} />
                              </SelectTrigger>
                              <SelectContent className="rounded-xl">
                                {data?.data?.map((x: any) => (
                                  <SelectItem key={x.lib_id} value={String(x.lib_id)}>
                                    {x.lib_desc}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        );

                        if (key === "fender_type" && lowerCode === "fd")
                          return renderSelect(key, "Select boat fender type", fenderTypeData);
                        if (key === "bumper_type" && lowerCode === "bb")
                          return renderSelect(key, "Select boat bumper type", bumperTypeData);
                        if (key === "boatlanding_types" && lowerCode === "bl")
                          return renderSelect(key, "Select boatlanding type", fenderTypeData);
                        if (key === "valve_status" && lowerCode === "fv")
                          return (
                            <div key={key} className="space-y-2">
                              <Label
                                htmlFor={`edit-${key}`}
                                className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                              >
                                Status of the Valve
                              </Label>
                              <Select
                                value={value || ""}
                                onValueChange={(val) => handleAdditionalInfoChange(key, val)}
                              >
                                <SelectTrigger
                                  id={`edit-${key}`}
                                  className="h-11 rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-bold"
                                >
                                  <SelectValue placeholder="Select valve status" />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl">
                                  <SelectItem value="Open">Open</SelectItem>
                                  <SelectItem value="Close">Close</SelectItem>
                                  <SelectItem value="Unable to verify">Unable to verify</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          );

                        if (key === "csum_typ" && lowerCode === "cs")
                          return renderSelect(key, "Select caisson type", csumTypeData);
                        if (key === "cais_at" && lowerCode === "cs")
                          return renderSelect(key, "Select attachment type", caisAtData);
                        if (key === "pile_typ" && lowerCode === "pl")
                          return renderSelect(key, "Select pile type", pileTypeData);
                        if (key === "pile_mat" && lowerCode === "pl")
                          return renderSelect(key, "Select pile material", pileMatData);
                        if (key === "pipe_mat" && lowerCode === "pp")
                          return renderSelect(key, "Select material", pipeMatData);
                        if (key === "thetype" && lowerCode === "an")
                          return renderSelect(key, "Select anode type", anodeTypeData);
                        if (key === "thetype" && (lowerCode === "hd" || lowerCode === "hm" || lowerCode === "vd" || lowerCode === "vm"))
                          return (
                            <div key={key} className="space-y-2">
                              <Label
                                htmlFor={`edit-${key}`}
                                className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                              >
                                {label}
                              </Label>
                              <Select
                                value={value || ""}
                                onValueChange={(val) => handleAdditionalInfoChange(key, val)}
                              >
                                <SelectTrigger
                                  id={`edit-${key}`}
                                  className="h-11 rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-bold"
                                >
                                  <SelectValue placeholder="Select type" />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl">
                                  {[
                                    "Steel Pipe",
                                    "I Beam",
                                    "H Column",
                                    "Channel",
                                    "Equal Angle",
                                    "Unequal Angle",
                                    "Double Angles",
                                    "Structural Tee",
                                    "Beam and ChannelIn",
                                    "Two Channels",
                                    "Channel and Angle",
                                    "Box Section",
                                    "Rectangular Section",
                                    "Welded Plate Girders",
                                  ].map((opt) => (
                                    <SelectItem key={opt} value={opt}>
                                      {opt}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          );
                        if (key === "position" && lowerCode === "an")
                          return renderSelect(key, "Select anode position", positionLib);
                        if (key === "material" && lowerCode === "an")
                          return renderSelect(key, "Select anode material type", anodeMatData);
                        if (key === "fitting" && lowerCode === "an")
                          return renderSelect(key, "Select anode fitting type", anodeFitData);

                        if (
                          ["pgud_typ", "pgud_mat", "pgud_fas"].includes(key) &&
                          lowerCode === "pg"
                        ) {
                          const dataMap: Record<string, { data: any; placeholder: string }> = {
                            pgud_typ: { data: pgudTypData, placeholder: "Select guide type" },
                            pgud_mat: { data: pgudMatData, placeholder: "Select guide material" },
                            pgud_fas: {
                              data: pgudFasData,
                              placeholder: "Select attachment method",
                            },
                          };
                          const { data, placeholder } = dataMap[key];
                          return (
                            <div key={key} className="space-y-2">
                              <Label
                                htmlFor={`edit-${key}`}
                                className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                              >
                                {label}
                              </Label>
                              <Select
                                value={value || ""}
                                onValueChange={(val) => handleAdditionalInfoChange(key, val)}
                                disabled={!data}
                              >
                                <SelectTrigger
                                  id={`edit-${key}`}
                                  className="h-11 rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-bold"
                                >
                                  <SelectValue placeholder={placeholder} />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl">
                                  {data?.data?.map((x: any) => (
                                    <SelectItem key={x.lib_id} value={String(x.lib_id)}>
                                      {x.lib_name || x.lib_desc}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          );
                        }
                        if (
                          key === "corr_ctg" &&
                          (lowerCode === "pp" ||
                            lowerCode === "cs" ||
                            lowerCode === "hd" ||
                            lowerCode === "vd" ||
                            lowerCode === "vm" ||
                            lowerCode === "hm" ||
                            lowerCode === "rs")
                        )
                          return renderSelect(key, "Select coating type", corrCtgData);
                        if (key === "clam_typ" && lowerCode === "cl")
                          return renderSelect(key, "Select clamp type", clamTypeData);
                        if (key === "clam_mat" && lowerCode === "cl")
                          return renderSelect(key, "Select clamp material", clamMatData);
                        if (key === "coat_typ" && lowerCode === "cd")
                          return renderSelect(key, "Select coating type", coatTypData);
                        if (key === "cgud_typ" && (lowerCode === "cf" || lowerCode === "cb"))
                          return renderSelect(key, "Select guide type", cgudTypData);
                        if (key === "fitg_typ" && (lowerCode === "cf" || lowerCode === "cb"))
                          return renderSelect(key, "Select fitting type", fitgTypData);
                        if (key === "sgud_typ" && lowerCode === "sg")
                          return renderSelect(key, "Select guard type", sgudTypData);
                        if (key === "memb_mat" && ["hd", "hm", "vd", "vm"].includes(lowerCode))
                          return renderSelect(key, "Select member material", stdMembMatData);
                        if (key === "memb_mat" && lowerCode === "lg")
                          return (
                            <div key={key} className="space-y-2">
                              <Label
                                htmlFor={`edit-${key}`}
                                className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                              >
                                {label}
                              </Label>
                              <Select
                                value={value || ""}
                                onValueChange={(val) => handleAdditionalInfoChange(key, val)}
                                disabled={!membMatData}
                              >
                                <SelectTrigger
                                  id={`edit-${key}`}
                                  className="h-11 rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 font-bold"
                                >
                                  <SelectValue placeholder="Select member material" />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl">
                                  {membMatData?.data?.map((x: any, index: number) => (
                                    <SelectItem
                                      key={x.lib_id || x.lib_name || String(index)}
                                      value={x.lib_name}
                                    >
                                      {x.lib_name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          );
                        if (key === "nominal_diam" && lowerCode === "an")
                          return renderSelect(key, "Select diameter", nominalDiamData);
                        if (key === "ctry_typ" && lowerCode === "ct")
                          return renderSelect(key, "Select tray type", ctryTypData);
                        if (key === "ctry_pos" && lowerCode === "ct")
                          return renderSelect(key, "Select position", ctryPosData);
                        if (key === "ctry_mat" && lowerCode === "ct")
                          return renderSelect(key, "Select material", ctryMatData);
                        if (key === "ctry_fas" && lowerCode === "ct")
                          return renderSelect(key, "Select attachment", ctryFasData);
                        if (key === "hose_typ" && lowerCode === "hs")
                          return renderSelect(key, "Select hose type", hoseTypData);
                        if (key === "hose_cnt" && lowerCode === "hs")
                          return renderSelect(key, "Select contents", hoseCntData);
                        if (key === "flan_cls" && lowerCode === "hs")
                          return renderSelect(key, "Select flange class", flanClsData);
                        if (
                          key === "weld_typ" &&
                          (lowerCode === "wn" || lowerCode === "wp" || lowerCode === "pw")
                        )
                          return renderSelect(key, "Select weld type", weldTypData);
                        if (
                          key === "weld_des" &&
                          (lowerCode === "wn" || lowerCode === "wp" || lowerCode === "pw")
                        )
                          return renderSelect(key, "Select design code", weldDesData);
                        if (
                          key === "weld_mat" &&
                          (lowerCode === "wn" || lowerCode === "wp" || lowerCode === "pw")
                        )
                          return renderSelect(key, "Select material", weldMatData);
                        if (key === "weld_cfg" && (lowerCode === "wn" || lowerCode === "wp"))
                          return renderSelect(key, "Select configuration", weldCfgData);
                        if (key === "risr_typ" && lowerCode === "rs")
                          return renderSelect(key, "Select riser type", risrTypData);
                        if (key === "risr_mat" && lowerCode === "rs")
                          return renderSelect(key, "Select material", risrMatData);
                        if (key === "pipe_rtg" && lowerCode === "rs")
                          return renderSelect(key, "Select rating", pipeRtgData);
                        if (key === "risg_typ" && lowerCode === "rg")
                          return renderSelect(key, "Select riser guard type", risgTypData);
                        if (key === "risb_typ" && lowerCode === "rb")
                          return renderSelect(key, "Select beam type", risbTypData);
                        if (key === "wsup_typ" && lowerCode === "wp")
                          return renderSelect(key, "Select component type", wsupTypData);
                        if (key === "tapv_typ" && lowerCode === "pv")
                          return renderSelect(key, "Select tap valve type", tapvTypData);
                        if (key === "pipe_cls" && lowerCode === "pv")
                          return renderSelect(key, "Select pipe class", pipeClsData);
                        if (key === "cage_typ" && lowerCode === "pv")
                          return renderSelect(key, "Select cage type", cageTypData);
                        if (key === "tapv_mat" && lowerCode === "pv")
                          return renderSelect(key, "Select material", tapvMatData);
                        if (key === "tapv_ctg" && lowerCode === "pv")
                          return renderSelect(key, "Select coating", tapvCtgData);
                        if (key === "cage_atc" && lowerCode === "pv")
                          return renderSelect(key, "Select attachment", cageAtcData);
                        if (key === "valv_man" && lowerCode === "pv")
                          return renderSelect(key, "Select manufacturer", valvManData);
                        if (key === "plid_typ" && lowerCode === "pc")
                          return renderSelect(key, "Select clamp type", plidTypData);
                        if (key === "pipe_rtg" && lowerCode === "pc")
                          return renderSelect(key, "Select rating", pipeRtgData);
                        if (key === "supo_typ" && lowerCode === "ss")
                          return renderSelect(key, "Select support type", supoTypData);
                        if (key === "fj_typ" && lowerCode === "pw")
                          return renderSelect(key, "Select field joint wrapping", fjTypData);

                        return (
                          <div
                            key={key}
                            className={cn("space-y-2", key === "has_gas_seepage" && "col-span-2")}
                          >
                            <Label
                              htmlFor={`edit-${key}`}
                              className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                            >
                              {label}
                            </Label>
                            {typeof value === "boolean" ? (
                              <div className="flex items-center h-11">
                                <Checkbox
                                  id={`edit-${key}`}
                                  checked={!!value}
                                  onCheckedChange={(checked: boolean) =>
                                    handleAdditionalInfoChange(key, checked)
                                  }
                                  className="h-5 w-5 rounded-md border-slate-300 dark:border-slate-700"
                                />
                              </div>
                            ) : (
                              <div className="relative">
                                <Input
                                  id={`edit-${key}`}
                                  value={value || ""}
                                  onChange={(e) => handleAdditionalInfoChange(key, e.target.value)}
                                  className={cn(
                                    "h-11 rounded-xl border-slate-200 dark:border-slate-800 focus:ring-blue-500/20 bg-white dark:bg-slate-950 font-mono text-xs text-cyan-600 dark:text-cyan-400",
                                    unit && (unitOptions.length > 0 ? "pr-20" : "pr-10")
                                  )}
                                />
                                {unit &&
                                  (unitOptions.length > 0 ? (
                                    <div className="absolute right-0 top-0 h-full flex items-center pr-1.5 pt-0.5">
                                      <Select
                                        value={unit}
                                        onValueChange={(val) =>
                                          handleAdditionalInfoChange(`${key}_unit`, val)
                                        }
                                      >
                                        <SelectTrigger className="h-8 w-[68px] bg-slate-50 dark:bg-slate-900 border-none focus:ring-0 text-[10px] font-bold lowercase rounded-lg">
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-xl">
                                          {unitOptions.map((opt) => (
                                            <SelectItem
                                              key={opt}
                                              value={opt}
                                              className="text-[10px] font-medium lowercase"
                                            >
                                              {opt}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  ) : (
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400 tracking-tighter lowercase">
                                      {unit}
                                    </span>
                                  ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Metadata */}
                {component?.metadata && (
                  <div className="col-span-12 space-y-2 mt-4 pt-4 border-t border-slate-200/60 dark:border-slate-800/60">
                    <Label
                      htmlFor="metadata"
                      className="text-[10px] font-black uppercase tracking-widest text-slate-500 ml-1"
                    >
                      Metadata RAW
                    </Label>
                    <textarea
                      id="metadata"
                      value={JSON.stringify(component.metadata, null, 2)}
                      readOnly
                      className="w-full p-4 border border-slate-200 dark:border-slate-800 rounded-xl font-mono text-[10px] bg-slate-100/30 dark:bg-slate-900/30 min-h-[100px]"
                    />
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="specifications2" className="mt-0 outline-none">
              {(() => {
                const currentAssocId = formData.associated_comp_id;
                const numAssoc = Number(currentAssocId);
                const strAssoc = String(currentAssocId);
                const associatedComp = allComponents?.data?.find(
                  (c: any) =>
                    Boolean(currentAssocId) && (
                      (!isNaN(numAssoc) && c.id === numAssoc) ||
                      (!isNaN(numAssoc) && c.comp_id === numAssoc) ||
                      String(c.id) === strAssoc ||
                      c.q_id === strAssoc
                    )
                );
                const candidates: any[] = (allComponents?.data || []).filter((c: any) => c.id !== component?.id);
                const trimmed = assocSearch.trim().toLowerCase();
                const filtered = trimmed
                  ? candidates.filter((c: any) => {
                      const m = c.metadata || {};
                      return [
                        c.q_id, c.id_no, c.code, m.description,
                        m.s_node, m.f_node, m.s_leg, m.f_leg,
                        m.elv_1 !== undefined ? String(m.elv_1) : null,
                        m.elv_2 !== undefined ? String(m.elv_2) : null,
                        m.lvl, m.face,
                        m.kp !== undefined ? String(m.kp) : null,
                      ].filter(Boolean).some((v: any) => String(v).toLowerCase().includes(trimmed));
                    })
                  : candidates;

                return (
                  <div className="space-y-6">
                    {/* Current Association Card */}
                    <div className="bg-white dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60 rounded-[1.5rem] p-6 shadow-sm">
                      <div className="flex items-center gap-3 mb-5">
                        <div className="h-9 w-9 rounded-xl bg-blue-600 flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
                          <Link2 className="h-4 w-4 text-white" />
                        </div>
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Current Association</p>
                        </div>
                      </div>

                      {associatedComp ? (
                        <div className="flex items-center gap-4">
                          <div className="flex-1 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30 border border-blue-200/60 dark:border-blue-800/40 rounded-2xl p-4">
                            <div className="flex items-start gap-4">
                              <div className="h-10 w-10 rounded-xl bg-blue-600/10 dark:bg-blue-400/10 flex items-center justify-center shrink-0">
                                <CheckCircle2 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-lg font-black text-blue-700 dark:text-blue-300 tracking-tight">{associatedComp.q_id}</span>
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                                    {associatedComp.code || "---"}
                                  </span>
                                </div>
                                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">{associatedComp.id_no}</p>
                                {associatedComp.metadata?.description && (
                                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{associatedComp.metadata.description}</p>
                                )}
                                <div className="flex flex-wrap gap-3 mt-2">
                                  {associatedComp.metadata?.s_node && (
                                    <span className="text-[10px] text-slate-400"><span className="font-bold text-slate-600 dark:text-slate-300">Nodes:</span> {associatedComp.metadata.s_node} → {associatedComp.metadata.f_node || "?"}</span>
                                  )}
                                  {associatedComp.metadata?.s_leg && (
                                    <span className="text-[10px] text-slate-400"><span className="font-bold text-slate-600 dark:text-slate-300">Legs:</span> {associatedComp.metadata.s_leg} → {associatedComp.metadata.f_leg || "?"}</span>
                                  )}
                                  {associatedComp.metadata?.elv_1 !== undefined && (
                                    <span className="text-[10px] text-slate-400"><span className="font-bold text-slate-600 dark:text-slate-300">Elv:</span> {associatedComp.metadata.elv_1} / {associatedComp.metadata.elv_2 ?? "-"} m</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleChange("associated_comp_id", null)}
                            className="h-10 w-10 rounded-xl flex items-center justify-center shrink-0 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 text-red-500 border border-red-200/60 dark:border-red-800/40 transition-all"
                            title="Clear association"
                          >
                            <Unlink className="h-4 w-4" />
                          </button>
                        </div>
                      ) : currentAssocId ? (
                        <div className="flex items-center justify-between gap-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/40 rounded-2xl p-4">
                          <div className="flex items-center gap-3">
                            <AlertCircle className="h-5 w-5 text-amber-500 shrink-0" />
                            <div>
                              <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                                Target Component Not Found (#{currentAssocId})
                              </p>
                              <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                                The referenced parent component ID does not exist on this platform. Please search and select a parent below.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleChange("associated_comp_id", null)}
                            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 shrink-0 transition-colors"
                          >
                            Clear Link
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-4">
                          <AlertCircle className="h-5 w-5 text-slate-400 shrink-0" />
                          <span className="text-sm text-slate-400 font-medium">No component associated. Use the search below to link one.</span>
                        </div>
                      )}
                    </div>

                    {/* Smart Search Panel */}
                    <div className="bg-white dark:bg-slate-950 border border-slate-200/60 dark:border-slate-800/60 rounded-[1.5rem] overflow-hidden shadow-sm">
                      <div className="p-5 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-3 mb-4">
                          <div className="h-9 w-9 rounded-xl bg-slate-900 dark:bg-slate-100 flex items-center justify-center shrink-0">
                            <SearchIcon className="h-4 w-4 text-white dark:text-slate-900" />
                          </div>
                          <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">Smart Component Search</p>
                            <p className="text-xs text-slate-400">Search by Q ID, code, nodes, legs, elevations, or description</p>
                          </div>
                        </div>
                        <div className="relative">
                          <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                          <input
                            type="text"
                            value={assocSearch}
                            onChange={(e) => setAssocSearch(e.target.value)}
                            placeholder="Type Q ID, leg name, node, elevation..."
                            className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                          />
                          {assocSearch && (
                            <button
                              type="button"
                              onClick={() => setAssocSearch("")}
                              className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="max-h-[280px] overflow-y-auto custom-scrollbar">
                        {filtered.length === 0 ? (
                          <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                            <SearchIcon className="h-8 w-8 mb-2 opacity-30" />
                            <p className="text-xs font-bold uppercase tracking-widest">No components found</p>
                            <p className="text-xs mt-1">{assocSearch ? "Try a different search term" : "No other components available"}</p>
                          </div>
                        ) : (
                          filtered.map((c: any) => {
                            const isSelected = c.id === currentAssocId;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => handleChange("associated_comp_id", c.id)}
                                className={`w-full text-left px-5 py-3.5 border-b border-slate-100 dark:border-slate-800/60 last:border-0 transition-all flex items-center gap-4 group ${
                                  isSelected ? "bg-blue-50 dark:bg-blue-950/30" : "hover:bg-slate-50 dark:hover:bg-slate-900/50"
                                }`}
                              >
                                <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 text-[10px] font-black uppercase ${
                                  isSelected ? "bg-blue-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-500 group-hover:bg-slate-200 dark:group-hover:bg-slate-700"
                                }`}>
                                  {c.code || "?"}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className={`font-black text-sm ${ isSelected ? "text-blue-700 dark:text-blue-300" : "text-slate-900 dark:text-white" }`}>{c.q_id}</span>
                                    {isSelected && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                                        <CheckCircle2 className="h-2.5 w-2.5" /> Selected
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                                    <span className="text-[10px] text-slate-400 font-mono">{c.id_no}</span>
                                    {c.metadata?.s_node && <span className="text-[10px] text-slate-400">N: {c.metadata.s_node}{c.metadata.f_node ? `→${c.metadata.f_node}` : ""}</span>}
                                    {c.metadata?.s_leg && <span className="text-[10px] text-slate-400">L: {c.metadata.s_leg}{c.metadata.f_leg ? `→${c.metadata.f_leg}` : ""}</span>}
                                    {(c.metadata?.elv_1 !== undefined || c.metadata?.elv_2 !== undefined) && (
                                      <span className="text-[10px] text-slate-400">Elv: {c.metadata.elv_1 ?? "-"}/{c.metadata.elv_2 ?? "-"}m</span>
                                    )}
                                    {c.metadata?.description && <span className="text-[10px] text-slate-400 truncate max-w-[200px]">{c.metadata.description}</span>}
                                  </div>
                                </div>
                                {!isSelected && (
                                  <div className="shrink-0 text-[9px] font-black uppercase tracking-widest text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity">Link</div>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>

                      {filtered.length > 0 && (
                        <div className="px-5 py-2.5 bg-slate-50/50 dark:bg-slate-900/30 border-t border-slate-100 dark:border-slate-800">
                          <p className="text-[10px] text-slate-400 font-bold">
                            Showing {filtered.length} of {candidates.length} components
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </TabsContent>

            <TabsContent value="comments" className="mt-0 outline-none">
              <div className="bg-slate-50/50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/60 rounded-[1.5rem] p-8">
                {commentsLoading ? (
                  <div className="h-[200px] flex items-center justify-center text-slate-400 font-bold animate-pulse uppercase tracking-widest text-xs">
                    Loading comments...
                  </div>
                ) : (
                  <div className="border border-slate-200/60 dark:border-slate-800/60 rounded-2xl overflow-hidden shadow-sm">
                    <DataTable
                      columns={comments}
                      data={commentsData?.data || []}
                      disableRowClick={true}
                      toolbarActions={<ComponentCommentDialog componentId={component?.id || 0} />}
                    />
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="attachments" className="mt-0 outline-none">
              <div className="bg-slate-50/50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/60 rounded-[1.5rem] p-8">
                {attachmentsLoading ? (
                  <div className="h-[200px] flex items-center justify-center text-slate-400 font-bold animate-pulse uppercase tracking-widest text-xs">
                    Loading attachments...
                  </div>
                ) : (
                  <div className="border border-slate-200/60 dark:border-slate-800/60 rounded-2xl overflow-hidden shadow-sm">
                    <DataTable
                      columns={attachments}
                      data={attachmentsData?.data || []}
                      disableRowClick={true}
                      toolbarActions={
                        <ComponentAttachmentDialog componentId={component?.id || 0} />
                      }
                    />
                  </div>
                )}
              </div>
            </TabsContent>

            {(component?.code || "").toUpperCase() === "AN" && component?.id && (
              <TabsContent value="anode-history" className="mt-0 outline-none">
                <div className="bg-slate-50/50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800/60 rounded-[1.5rem] p-6">
                  <AnodeHistoryView
                    componentId={component.id}
                    qId={component.q_id}
                    onSpecUpdated={(updatedComponent) => {
                      const newAddInfo = updatedComponent?.metadata?.additionalInfo;
                      if (newAddInfo && typeof newAddInfo === "object") {
                        setFormData((prev: any) => ({
                          ...prev,
                          additionalInfo: {
                            ...(prev.additionalInfo || {}),
                            ...newAddInfo,
                          },
                        }));
                      }
                      if (listKey) {
                        mutate(listKey);
                      }
                      if (structureId) {
                        mutate((key: any) => typeof key === "string" && key.includes(`/api/structure-components/${structureId}`));
                      }
                    }}
                  />
                </div>
              </TabsContent>
            )}
          </Tabs>
        </div>

        <DialogFooter className="p-8 bg-slate-50/50 dark:bg-slate-900/50 border-t shrink-0">
          <div className="flex justify-end gap-3 w-full">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="rounded-xl font-bold px-6 h-11 transition-all"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={isSaving}
              className="rounded-xl font-black px-10 h-11 bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/20 gap-2 uppercase tracking-widest text-[10px]"
            >
              {isSaving ? (
                <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {isSaving ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
