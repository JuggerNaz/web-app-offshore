export interface FormattedPatchBullet {
  module?: string;
  text: string;
}

/**
 * Curated, grammatically polished release notes keyed by short commit hash.
 * Covers existing production (main) commits and upcoming dev commits.
 * Any future commit not listed here is automatically cleaned and formatted
 * by `autoFormatPatchMessage`.
 */
const CURATED_PATCH_NOTES: Record<string, FormattedPatchBullet[]> = {
  // --- Current Production (main) ---
  a426ad7: [
    {
      module: "Stability",
      text: "Resolved TypeScript and lint issues following the branch merge.",
    },
  ],
  ce92b96: [
    {
      module: "Security",
      text: "Applied security fixes and access control improvements.",
    },
  ],
  beff07c: [
    {
      module: "User Data",
      text: "Added column sorting and distinct colour coding for inactive user IDs.",
    },
    {
      module: "Device Registration",
      text: "Added column sorting.",
    },
    {
      module: "Attachments",
      text: "Corrected the oil field name, added column sorting, displayed file details and file types, enabled file downloads, and allowed adding new attachments to existing records, structures, or components.",
    },
    {
      module: "Navigation",
      text: "Moved User Data from the Overview section to the Utilities section.",
    },
  ],
  "31e65bb": [
    {
      module: "Inspection Screen",
      text: "Fixed video log issues including chapter changes, opening log history on the wrong chapter, and the counter jumping to 8 hours.",
    },
    {
      module: "Video Log History",
      text: "Set default focus to the currently active tape and chapter number.",
    },
  ],
  edb55f9: [
    {
      module: "Report Template",
      text: "Updated the Final Datasheet Table of Contents: renamed Structure Summary, changed Defect to Anomaly, standardized Anode (RGANI/RSANI) to ROV, and updated Incomplete Inspection Summary.",
    },
    {
      module: "Report Template",
      text: "Added a Comment block label to the Structure Summary report.",
    },
    {
      module: "Report Template",
      text: "Fixed overlapping and duplicate elevation labels on Conductor, Caisson, and Riser sketch reports.",
    },
    {
      module: "Report Template",
      text: "Formatted Vessel and Oil Field names in proper case across all report templates.",
    },
    {
      module: "Report Wizard",
      text: "Added a Cancel button to immediately abort report generation.",
    },
  ],
  dace457: [
    {
      module: "User Management",
      text: "Added user deletion: performs a soft delete if the user has associated records, or a permanent delete otherwise.",
    },
  ],
  e9473fb: [
    {
      module: "Job Pack",
      text: "Fixed an issue preventing new structures from being added.",
    },
    {
      module: "User Management",
      text: "Granted management privileges to Company Admins, added schedule-date accessibility controls, added column sorting, and fixed registered-device login.",
    },
    {
      module: "Application",
      text: "Resolved a login issue affecting specific users.",
    },
  ],
  "160bc13": [
    {
      module: "General",
      text: "Applied maintenance updates and refinements.",
    },
  ],
  fb4eb06: [
    {
      module: "Executive Summary",
      text: "Added DOC/PDF import, rich table formatting, font size and colour controls, chart insertion, automated table data population, and table support in templates.",
    },
  ],
  f4a99ce: [
    {
      module: "Executive Summary",
      text: "Added PDF/DOC import, rich-text editing for section content, and new dynamic tags and variables.",
    },
  ],
  "04d924b": [
    {
      module: "Report Template",
      text: "Aligned the No. column in RGVI and GVI reports horizontally centred and vertically top-aligned.",
    },
    {
      module: "Report Template",
      text: "Appended Marine Growth coverage, Coating condition, and Component condition to Findings across all attachment component sketch reports.",
    },
  ],
  "3a83bbd": [
    {
      module: "Report Template",
      text: "Corrected spacing in RGVI and GVI reports and fixed split Elevation column headers across report templates.",
    },
  ],
  "74565c9": [
    {
      module: "Final Datasheet",
      text: "Added support to add, remove, and manage Table of Contents sections.",
    },
    {
      module: "Report Template",
      text: "Resized Selected Node Inspection boxes and added the MGI coverage column.",
    },
    {
      module: "Report Template",
      text: "Updated the Seabed Survey sketch report: removed the Face column, updated the report title, and renamed Dist to Distance.",
    },
    {
      module: "Report Template",
      text: "Updated the UT Thickness report title and added Hard and Soft MGI coverage columns.",
    },
    {
      module: "Report Template",
      text: "Updated the GVI report with Coating, Component Condition, and Marine Growth coverage columns, and moved Findings to the next row.",
    },
  ],
  bfd7589: [
    {
      module: "Report Template",
      text: "Added two MGI coverage columns and switched the MGI report from portrait to landscape to fit the new columns.",
    },
    {
      module: "Report Template",
      text: "Renamed the CP report title to Cathodic Protection Survey Report.",
    },
    {
      module: "Report Template",
      text: "Fixed colour coding on the MGI Graph report for non-anomaly maximum readings and updated the ROV MGI graph to use maximum Hard Marine Growth thickness.",
    },
  ],
  bb8a69e: [
    {
      module: "General",
      text: "Applied maintenance updates and refinements.",
    },
  ],
  "79ac9c1": [
    {
      module: "Security",
      text: "Removed hardcoded storage credentials and secured exposed API routes.",
    },
  ],
  "8c4e285": [
    {
      module: "Testing",
      text: "Aligned anomalies and findings tests with the updated data retrieval contract.",
    },
  ],
  af87332: [
    {
      module: "Report Template",
      text: "Corrected the Video Log Summary, Incomplete Summary, and Final Datasheet templates.",
    },
  ],
  add76c6: [
    {
      module: "Report Template",
      text: "Renamed the Item No. column header to No. across inspection reports and corrected Video Log and Incomplete summaries.",
    },
  ],
  bba3f4f: [
    {
      module: "Report Template",
      text: "Corrected the Final Datasheet main, section, and end cover pages, and added header summaries to the Video Log and Incomplete Task reports.",
    },
  ],

  // --- Upcoming Updates (dev-jitesh, ready for next main release) ---
  "68d1c56": [
    {
      module: "Report Template",
      text: "Filtered out MEASU inspection records from the ROV Caisson Sketch report.",
    },
  ],
  acad558: [
    {
      module: "Report Template",
      text: "Set the mudline/seabed line on ROV and Diving Riser Sketch reports based on the riser specification end elevation.",
    },
    {
      module: "Report Template",
      text: "Filtered out BSINS inspection records from Diving Riser reports.",
    },
    {
      module: "Report Template",
      text: "Redesigned the Diving BSINS inspection report layout and removed the Member CP2 field.",
    },
    {
      module: "Report Template",
      text: "Corrected the Diving Item Inspection report by removing the Hard and Soft Growth columns.",
    },
  ],
  "4d9856c": [
    {
      module: "Report Template",
      text: "Updated the Diving UT Calibration report template layout.",
    },
    {
      module: "Report Template",
      text: "Fixed the ROV Splash Zone report so Diving records are excluded.",
    },
    {
      module: "Report Template",
      text: "Fixed the Diving Item Maintenance report so Findings data prints correctly.",
    },
  ],
  d916894: [
    {
      module: "Component Spec",
      text: "Added an Anode Replacement History view to preserve previous anode specifications after replacement.",
    },
    {
      module: "Inspection Screen",
      text: "Split Anode Form (Bar, Bracelet, Collar, Sled) and Anode Depletion into separate fields with library pickers, rearranged Diving Anode fields, and filtered Captured Events strictly by Diving vs. ROV mode.",
    },
    {
      module: "Report Template",
      text: "Included the new Anode Form field in Anode inspection reports.",
    },
    {
      module: "Oracle Migration",
      text: "Updated migration logic to split and map Anode Form and Depletion values accurately.",
    },
  ],
  "71e82aa": [
    {
      module: "Smart Query",
      text: "Changed Component QID format from number to text and added the Deleted/Archive flag field.",
    },
    {
      module: "Platform Spec",
      text: "Improved new component save speed by disabling automatic 3D sync on creation (manual re-sync remains available in the 3D module).",
    },
  ],
  "038756c": [
    {
      module: "QA/QC",
      text: "Added a component inventory check against Platform Specifications.",
    },
    {
      module: "Report Template",
      text: "Corrected the Anode count in Inspection Summary graph and non-graph reports.",
    },
    {
      module: "Smart Query",
      text: "Corrected the Component QID field type on inspection records and added a Like operator for text conditions.",
    },
    {
      module: "Platform Spec",
      text: "Fixed an error when saving Slot entry modifications.",
    },
  ],
  a8c2c89: [
    {
      module: "Inspection Screen",
      text: "Updated BSINS field order, removed the CP2 field, corrected Clamp Type library codes, and displayed inspection type codes on components with inspection data.",
    },
    {
      module: "MGI Profile",
      text: "Added column sorting, delete functionality, and enforced a single active profile at a time.",
    },
  ],
  "3dfa31e": [
    {
      module: "Executive Summary",
      text: "Fixed rich-text table resizing and table export formatting, added a Cancel button during Final/Preliminary document generation, and added detailed progress indicators.",
    },
  ],
  "546d043": [
    {
      module: "Organization",
      text: "Re-enabled the Organization module and added column sorting.",
    },
    {
      module: "Riser Component",
      text: "Added the Pipeline association field.",
    },
    {
      module: "ROV Data String",
      text: "Added all inspection fields for data string assignment.",
    },
  ],
  "92a7d52": [
    {
      module: "Organization",
      text: "Restored the Organization module and added sorting for all columns.",
    },
  ],
};

/**
 * Common spelling, capitalization, and domain-term replacements applied automatically
 * to any future commit messages not listed in CURATED_PATCH_NOTES.
 */
const SPELLING_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\btempalte\b/gi, "template"],
  [/\btempaltes\b/gi, "templates"],
  [/\btempale\b/gi, "template"],
  [/\btemplae\b/gi, "template"],
  [/\breprot\b/gi, "report"],
  [/\bmoduel\b/gi, "module"],
  [/\bprivales\b/gi, "privileges"],
  [/\bacesssibility\b/gi, "accessibility"],
  [/\binacative\b/gi, "inactive"],
  [/\bdifferen\s+t\b/gi, "different"],
  [/\butilites\b/gi, "utilities"],
  [/\boile\s+field\b/gi, "Oil Field"],
  [/\battachmnet\b/gi, "attachment"],
  [/\bcondtion\b/gi, "condition"],
  [/\bcompnent\b/gi, "component"],
  [/\bremoe\b/gi, "remove"],
  [/\baccomodate\b/gi, "accommodate"],
  [/\banomlay\b/gi, "anomaly"],
  [/\bvidoe\b/gi, "video"],
  [/\bsummarty\b/gi, "summary"],
  [/\bincomplet\b/gi, "incomplete"],
  [/\bmmeber\b/gi, "member"],
  [/\bcorrrected\b/gi, "corrected"],
  [/\bnwew\b/gi, "new"],
  [/\banonde\b/gi, "anode"],
  [/\bdeatails\b/gi, "details"],
  [/\bdepeletion\b/gi, "depletion"],
  [/\bseperate\b/gi, "separate"],
  [/\binventroy\b/gi, "inventory"],
  [/\bliberary\b/gi, "library"],
  [/\bprelin\b/gi, "preliminary"],
  [/\boraginzation\b/gi, "organization"],
  [/\bvaribles\b/gi, "variables"],
  [/\bsplitted\b/gi, "split"],
  [/\bhorizonal\b/gi, "horizontal"],
  [/\bfro\b/gi, "for"],
  [/\bcant\b/gi, "cannot"],
  [/\bOVerview\b/g, "Overview"],
  [/\bPRovide\b/g, "Provide"],
  [/\bRIser\b/g, "Riser"],
  [/\bARchive\b/g, "Archive"],
  [/\bTEmplate\b/g, "Template"],
  [/\bInComplete\b/g, "Incomplete"],
  [/\bEdn\b/g, "End"],
  [/\brov\b/gi, "ROV"],
  [/\bpdf\b/gi, "PDF"],
  [/\bdoc\b/gi, "DOC"],
  [/\btoc\b/gi, "TOC"],
  [/\bcp\b/gi, "CP"],
  [/\bmgi\b/gi, "MGI"],
  [/\bqid\b/gi, "QID"],
  [/\bqaqc\b/gi, "QA/QC"],
];

function cleanText(input: string): string {
  let s = input.trim();

  for (const [pattern, replacement] of SPELLING_REPLACEMENTS) {
    s = s.replace(pattern, replacement);
  }

  // Normalize punctuation & whitespace
  s = s
    .replace(/\s+,/g, ",")
    .replace(/,(?!\s|$)/g, ", ")
    .replace(/\.{2,}/g, ".")
    .replace(/\s+\./g, ".")
    .replace(/\s{2,}/g, " ")
    .replace(/^[-–—:,.\s]+/, "")
    .trim();

  if (!s) return "";

  // Capitalize first letter
  s = s.charAt(0).toUpperCase() + s.slice(1);

  // Ensure clean trailing period
  if (!/[.!?]$/.test(s)) {
    s += ".";
  }
  return s;
}

function titleCaseModule(mod: string): string {
  const cleaned = cleanText(mod).replace(/\.$/, "");
  // Preserve known acronyms
  return cleaned
    .split(/\s+/)
    .map((word) => {
      if (/^(ROV|PDF|DOC|TOC|CP|MGI|QID|QA\/QC|UT|GVI|RGVI|BSINS|API|3D)$/i.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

/**
 * Automatically splits and cleans a raw commit subject into structured bullets.
 */
function autoFormatPatchMessage(rawMessage: string): FormattedPatchBullet[] {
  const trimmed = rawMessage.trim();
  if (!trimmed) return [];

  // Handle conventional commits like "fix(scope): message" or "feat: message"
  const conventional = trimmed.match(/^(feat|fix|perf|refactor|security|chore|test|docs)(?:\(([^)]+)\))?:\s*(.+)$/i);
  if (conventional) {
    const [, type, scope, body] = conventional;
    const labelMap: Record<string, string> = {
      feat: "Feature",
      fix: "Fix",
      perf: "Performance",
      refactor: "Improvement",
      security: "Security",
      chore: "Maintenance",
      test: "Testing",
      docs: "Documentation",
    };
    const moduleLabel = scope
      ? titleCaseModule(scope)
      : labelMap[type.toLowerCase()] || "Update";
    return [{ module: moduleLabel, text: cleanText(body) }];
  }

  // Split multi-item commits separated by "- Module -" patterns (even with missing spaces like "corrected- Inspection")
  const normalized = trimmed.replace(/^-\s*/, "");
  const parts = normalized.split(
    /(?:^|\s|(?<=[a-z]))-\s+(?=(?:Report\s+Temp\w+|Inspection(?:\s+Screen|\s+Type)?|User\s+(?:Management|Data)|Device\s+Registration|Attachment\s+module|Menu|Jobpack|Application|Executive\s+Summary|Final\s+Datasheet|Smart\s+Query|Platform\s+Spec|Component\s+Spec|Oracle\s+Data|QAQC|MGI\s+Profile|Organization|Oraginzation|Riser\s+Component|ROV\s+Data|Report\s+Wizard))/i
  );

  const results: FormattedPatchBullet[] = [];
  for (const rawPart of parts) {
    const part = rawPart.trim().replace(/^-\s*/, "");
    if (!part) continue;

    // Try to extract leading "Module - description"
    const dashMatch = part.match(/^([A-Za-z0-9/ ]{2,28}?)\s*[-–—]\s+(.+)$/);
    if (dashMatch) {
      const mod = titleCaseModule(dashMatch[1]);
      const text = cleanText(dashMatch[2]);
      if (text) results.push({ module: mod, text });
    } else {
      const text = cleanText(part);
      if (text) results.push({ text });
    }
  }

  return results.length > 0 ? results : [{ text: cleanText(trimmed) }];
}

/**
 * Returns grammatically corrected, spell-checked, structured patch bullets
 * for any commit hash + raw git message.
 */
export function formatPatchNotes(
  hash: string,
  rawMessage: string
): FormattedPatchBullet[] {
  const key = (hash || "").trim().slice(0, 7).toLowerCase();
  if (key && CURATED_PATCH_NOTES[key]) {
    return CURATED_PATCH_NOTES[key];
  }
  return autoFormatPatchMessage(rawMessage);
}
