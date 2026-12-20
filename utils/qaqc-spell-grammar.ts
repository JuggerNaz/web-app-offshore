/**
 * Deterministic client-side Spelling, Grammar & Technical Wording analysis engine
 * tailored for offshore subsea inspection findings and engineering observations.
 */

export type IssueCategory = "Spelling" | "Grammar" | "Technical Wording" | "Punctuation & Style";

export interface TextIssue {
  id: string;
  category: IssueCategory;
  original: string;
  suggestion: string;
  reason: string;
  startIndex: number;
  endIndex: number;
}

export interface SentenceAnalysisResult {
  originalText: string;
  suggestedText: string;
  issues: TextIssue[];
  hasIssues: boolean;
}

// Comprehensive offshore & subsea inspection technical dictionary
// Valid domain terms here will never be flagged as spelling mistakes.
export const OFFSHORE_TERMS = new Set([
  // Abbreviations, NDT & Survey Codes
  "anom", "rov", "uwdl", "gvi", "cvi", "cp", "fmd", "acfm", "mpi", "ut", "dsvp",
  "lat", "msl", "elp", "kp", "el", "fw", "aft", "port", "stbd", "fwd", "mgi",
  "bop", "pvc", "hdpe", "ss", "cs", "sb", "sbs", "bl", "fd", "cl", "cg", "cu",
  "sg", "cf", "fv", "wp", "rg", "gp", "cd", "pl", "rs", "sm", "sl", "csl", "cr", "lg", "an",
  "haz", "ndt", "sow", "qid", "ag", "agcl", "mv", "mm", "cm", "kg", "rpm", "psi", "bar",
  "plem", "plet", "fpso", "tlp", "spar", "whp", "cpp", "lq", "oc", "id", "od", "wt",

  // Structural & Subsea Components
  "jacket", "riser", "risers", "clamp", "clamps", "caisson", "caissons", "j-tube", "jtube",
  "i-tube", "itube", "bellmouth", "conductor", "conductors", "anode", "anodes", "weld", "welds",
  "flange", "flanges", "bolt", "bolts", "nut", "nuts", "washer", "washers", "valve", "valves",
  "pipeline", "pipelines", "spool", "spools", "mattress", "mattresses", "grout", "grouted",
  "scour", "debris", "plegs", "dleg", "cslot", "pile", "piles", "cladding", "seam", "butt",
  "conical", "transition", "gusset", "gussets", "brace", "braces", "bracing", "diagonal",
  "horizontal", "vertical", "member", "members", "leg", "legs", "nodal", "node", "nodes",
  "platform", "deck", "topside", "subsea", "splash", "zone", "boat", "landing", "fender",
  "fenders", "ladder", "ladders", "structure", "structural", "sacrificial", "bracelet",
  "standoff", "mudmat", "mudmats", "skirt", "internal", "external", "sump", "sumps",
  "terminator", "termination", "bracket", "brackets", "underdeck", "framing", "appurtenance",
  "appurtenances", "stiffener", "stiffeners", "diaphragm", "padeye", "padeyes", "shackle",
  "turnbuckle", "bullhorn", "spreader", "manifold", "strake", "strakes", "vortex", "sleeve",
  "neoprene", "elastomer", "liner", "liners", "saddle", "trunnion", "u-bolt", "ubolt",

  // Marine Growth, Corrosion & Inspection Findings
  "marine", "growth", "hard", "soft", "barnacle", "barnacles", "mussel", "mussels",
  "tubeworm", "tubeworms", "hydrozoans", "bryozoans", "algae", "kelp", "oyster", "oysters",
  "calcareous", "fouling", "biofouling", "corrosion", "corroded", "pitting", "pitted",
  "coating", "coated", "uncoated", "delamination", "blistering", "flaking", "chalking",
  "crack", "cracks", "cracked", "cracking", "dent", "dents", "dented", "gouge", "gouges",
  "gouged", "leak", "leaks", "leaking", "leakage", "bubble", "bubbles", "bubbling",
  "seepage", "seeping", "wastage", "waste", "thickness", "nominal", "actual", "minimum",
  "maximum", "cathodic", "protection", "under-protected", "over-protected", "anodic",
  "galvanic", "continuity", "potential", "calibration", "calibrated", "general", "measured",
  "depth", "elevation", "orientation", "clockwise", "anticlockwise", "counterclockwise",
  "location", "criteria", "observation", "observations", "description", "report", "finding",
  "findings", "anomaly", "anomalies", "reference", "threshold", "inspection", "inspected",
  "observed", "intact", "satisfactory", "moderate", "severe", "minor", "major", "damage",
  "damaged", "undamaged", "deformation", "deformed", "distorted", "distortion", "buckled",
  "buckling", "bent", "broken", "missing", "loose", "tight", "secured", "secure", "detached",
  "depleted", "depletion", "consumed", "consumption", "bare", "metal", "exposed", "zinc",
  "aluminum", "aluminium", "indium", "unflooded", "flooded", "dry", "wet", "ingress",
  "free-span", "freespan", "burial", "buried", "unburied", "span", "spanning", "sediment",
  "sand", "silt", "clay", "rock", "boulder", "boulders", "gravel", "survey", "surveyed",
  "video", "photo", "still", "stills", "turbidity", "visibility", "current", "tide",
  "remedial", "recommendation", "recommended", "tolerance", "uniform", "localized",
  "localised", "widespread", "scattered", "filamentous", "oxidation", "staining",
  "scaling", "scale", "substrate", "linear", "indication", "indications", "undercut",
  "porosity", "slag", "spatter", "unobstructed", "obstruction", "snagging", "hazard",
  "soundings", "cardinal", "circumferential", "longitudinal", "axial", "radial", "o'clock",
  "nil", "none", "good", "fair", "poor", "clean", "cleaned", "cleaning", "waterjet",
  "brush", "brushing", "grinding", "acceptable", "unacceptable", "defective", "sound",
]);

// Explicit typo -> correction dictionary
export const TYPO_CORRECTIONS: Record<string, string> = {
  "rier": "riser",
  "risre": "riser",
  "anomly": "anomaly",
  "anomlies": "anomalies",
  "anomalie": "anomaly",
  "anomally": "anomaly",
  "desct": "descent",
  "testng": "testing",
  "tsting": "testing",
  "clmap": "clamp",
  "clmps": "clamps",
  "flang": "flange",
  "pittin": "pitting",
  "piting": "pitting",
  "corr": "corrosion",
  "corosion": "corrosion",
  "corossion": "corrosion",
  "corrsion": "corrosion",
  "corrodedd": "corroded",
  "remov": "remove",
  "installa": "installation",
  "instalation": "installation",
  "observ": "observed",
  "observd": "observed",
  "obsered": "observed",
  "obsevred": "observed",
  "observated": "observed",
  "inspectd": "inspected",
  "inspcted": "inspected",
  "inspeciton": "inspection",
  "inspction": "inspection",
  "inspecton": "inspection",
  "conditon": "condition",
  "condtion": "condition",
  "condiiton": "condition",
  "structual": "structural",
  "structral": "structural",
  "strutural": "structural",
  "structur": "structure",
  "barnicles": "barnacles",
  "barnicle": "barnacle",
  "barncale": "barnacle",
  "marne": "marine",
  "marien": "marine",
  "growht": "growth",
  "groth": "growth",
  "coatng": "coating",
  "coatin": "coating",
  "damged": "damaged",
  "damge": "damage",
  "dammage": "damage",
  "defromation": "deformation",
  "deformtion": "deformation",
  "deformaiton": "deformation",
  "andode": "anode",
  "anod": "anode",
  "weldd": "weld",
  "memebr": "member",
  "mebmer": "member",
  "membere": "member",
  "jackt": "jacket",
  "jaket": "jacket",
  "platfom": "platform",
  "platfrom": "platform",
  "pipelin": "pipeline",
  "pipline": "pipeline",
  "caison": "caisson",
  "caision": "caisson",
  "condutor": "conductor",
  "conducter": "conductor",
  "cathodc": "cathodic",
  "protecton": "protection",
  "protecction": "protection",
  "potenital": "potential",
  "potentail": "potential",
  "elevaton": "elevation",
  "elvation": "elevation",
  "orientaton": "orientation",
  "orientaion": "orientation",
  "locaton": "location",
  "refernce": "reference",
  "threshld": "threshold",
  "seabde": "seabed",
  "debri": "debris",
  "debirs": "debris",
  "scoure": "scour",
  "recieved": "received",
  "recieve": "receive",
  "seperate": "separate",
  "occured": "occurred",
  "occurr": "occur",
  "definately": "definitely",
  "untill": "until",
  "begining": "beginning",
  "teh": "the",
  "adn": "and",
  "nad": "and",
  "wiht": "with",
  "htat": "that",
  "thier": "their",
  "reprot": "report",
  "suface": "surface",
  "surfce": "surface",
  "generl": "general",
  "visul": "visual",
  "foudn": "found",
  "intcat": "intact",
  "satisfactry": "satisfactory",
  "satisfactoy": "satisfactory",
  "modrate": "moderate",
  "moderat": "moderate",
  "sevear": "severe",
  "minr": "minor",
  "majr": "major",
  "apearance": "appearance",
  "apperance": "appearance",
  "significnt": "significant",
  "signifcant": "significant",
  "wasnt": "was not",
  "isnt": "is not",
  "wer": "were",
  "wheere": "where",
  "betwen": "between",
  "aroud": "around",
  "aproximately": "approximately",
  "approxiamtely": "approximately",
  "aprox": "approx.",
  "thicknes": "thickness",
  "measurd": "measured",
  "measrued": "measured",
  "conection": "connection",
  "connetion": "connection",
  "attachd": "attached",
  "missng": "missing",
  "missig": "missing",
  "mising": "missing",
  "brokn": "broken",
  "crakced": "cracked",
  "crak": "crack",
  "dentd": "dented",
  "buble": "bubble",
  "bubles": "bubbles",
  "sepage": "seepage",
  "depletd": "depleted",
  "consumd": "consumed",
  "observaton": "observation",
  "findingss": "findings",
  "findng": "finding",
  "remakrs": "remarks",
  "remrks": "remarks",
  "calibraton": "calibration",
  "certifcate": "certificate",
  "equipement": "equipment",
  "maintenace": "maintenance",
  "recomendation": "recommendation",
  "acess": "access",
  "surounding": "surrounding",
  "visability": "visibility",
  "visiblity": "visibility",
  "turbidty": "turbidity",
  "groutting": "grouting",
  "boltts": "bolts",
};

const COMMON_ENGLISH_AND_OFFSHORE = Array.from(
  new Set([
    ...Array.from(OFFSHORE_TERMS),
    ...Object.values(TYPO_CORRECTIONS),
    "the", "and", "was", "were", "are", "is", "be", "been", "being", "have", "has", "had",
    "in", "on", "at", "to", "for", "of", "with", "from", "by", "as", "or", "not", "no",
    "there", "this", "that", "these", "those", "all", "any", "some", "both", "each",
    "above", "below", "between", "around", "near", "along", "through", "across", "within",
    "found", "noted", "recorded", "checked", "verified", "confirmed", "appeared", "remained",
    "showed", "exhibited", "indicated", "present", "absent", "visible", "normal", "typical",
    "overall", "surface", "section", "area", "areas", "point", "points", "length",
    "width", "height", "diameter", "level", "depth", "reading", "readings", "value", "values",
    "percentage", "percent", "approximate", "approximately", "estimated", "uniform", "scattered",
    "localized", "localised", "widespread", "heavy", "light", "medium", "thin", "thick",
    "slight", "excessive", "significant", "minimal", "negligible", "satisfactory",
    "acceptable", "unacceptable", "defective", "damaged", "undamaged", "sound", "unobstructed",
  ])
);

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function findClosestWord(word: string): string | null {
  const lower = word.toLowerCase();
  if (TYPO_CORRECTIONS[lower]) return TYPO_CORRECTIONS[lower];

  let bestWord: string | null = null;
  let bestDist = Infinity;
  const maxDist = lower.length <= 4 ? 1 : 2;

  for (const candidate of COMMON_ENGLISH_AND_OFFSHORE) {
    if (Math.abs(candidate.length - lower.length) > maxDist) continue;
    const dist = levenshtein(lower, candidate);
    if (dist > 0 && dist <= maxDist && dist < bestDist) {
      bestDist = dist;
      bestWord = candidate;
    }
  }
  return bestWord;
}

function preserveCase(original: string, replacement: string): string {
  if (!original) return replacement;
  if (original === original.toUpperCase() && original.length > 1) {
    return replacement.toUpperCase();
  }
  if (original[0] === original[0].toUpperCase() && original[0] !== original[0].toLowerCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

interface GrammarRule {
  id: string;
  category: IssueCategory;
  regex: RegExp;
  getSuggestion: (match: RegExpExecArray) => string;
  reason: string;
}

const GRAMMAR_AND_WORDING_RULES: GrammarRule[] = [
  // Uncountable nouns frequently pluralized incorrectly in offshore reports
  {
    id: "uncountable-damages",
    category: "Grammar",
    regex: /\bdamages\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "damage"),
    reason: '"Damage" is uncountable in physical condition descriptions.',
  },
  {
    id: "uncountable-deformations",
    category: "Grammar",
    regex: /\bdeformations\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "deformation"),
    reason: '"Deformation" is preferred in singular uncountable form.',
  },
  {
    id: "uncountable-corrosions",
    category: "Grammar",
    regex: /\bcorrosions\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "corrosion"),
    reason: '"Corrosion" is an uncountable noun.',
  },
  {
    id: "uncountable-pittings",
    category: "Grammar",
    regex: /\bpittings\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "pitting"),
    reason: '"Pitting" is an uncountable noun.',
  },
  {
    id: "uncountable-growths",
    category: "Grammar",
    regex: /\bgrowths\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "growth"),
    reason: '"Marine growth" is uncountable.',
  },
  {
    id: "uncountable-debrises",
    category: "Grammar",
    regex: /\bdebrises\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "debris"),
    reason: '"Debris" is already plural/uncountable.',
  },
  {
    id: "uncountable-evidences",
    category: "Grammar",
    regex: /\bevidences\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "evidence"),
    reason: '"Evidence" is an uncountable noun.',
  },

  // Subject-Verb Agreement
  {
    id: "sv-plural-was",
    category: "Grammar",
    regex: /\b(members|anodes|bolts|clamps|welds|findings|dents|cracks|areas|readings|risers|conductors|caissons|piles|flanges|valves|pipes|braces|legs|guides|brackets|observations)\s+was\b/gi,
    getSuggestion: (m) => `${m[1]} were`,
    reason: "Plural subject requires plural verb 'were' instead of 'was'.",
  },
  {
    id: "sv-singular-were",
    category: "Grammar",
    regex: /\b(member|anode|bolt|clamp|weld|finding|coating|condition|jacket|riser|caisson|conductor|pile|flange|valve|pipeline|brace|leg|surface|structure|area|reading|damage|corrosion|growth)\s+were\b/gi,
    getSuggestion: (m) => `${m[1]} was`,
    reason: "Singular subject requires singular verb 'was' instead of 'were'.",
  },
  {
    id: "there-is-plural",
    category: "Grammar",
    regex: /\b(there)\s+is\s+(no\s+)?(cracks|dents|anomalies|defects|leaks|bubbles|bolts|anodes|findings|issues|damages)\b/gi,
    getSuggestion: (m) => `${m[1]} are ${m[2] || ""}${m[3]}`,
    reason: "Plural noun following 'there' should use 'are'.",
  },
  {
    id: "there-are-singular",
    category: "Grammar",
    regex: /\b(there)\s+are\s+(no\s+)?(damage|corrosion|pitting|growth|debris|scour|leakage|seepage|deformation)\b/gi,
    getSuggestion: (m) => `${m[1]} is ${m[2] || ""}${m[3]}`,
    reason: "Uncountable/singular noun following 'there' should use 'is'.",
  },

  // Passive voice participle errors
  {
    id: "passive-participle",
    category: "Grammar",
    regex: /\b(was|were|is|are|been)\s+(not\s+)?(observe|inspect|note|record|measure|find|locate|check|verify|confirm|detect|cover)\b/gi,
    getSuggestion: (m) => {
      const map: Record<string, string> = {
        observe: "observed",
        inspect: "inspected",
        note: "noted",
        record: "recorded",
        measure: "measured",
        find: "found",
        locate: "located",
        check: "checked",
        verify: "verified",
        confirm: "confirmed",
        detect: "detected",
        cover: "covered",
      };
      const past = map[m[3].toLowerCase()] || `${m[3]}ed`;
      return `${m[1]} ${m[2] || ""}${past}`;
    },
    reason: "Passive construction requires past participle form.",
  },
  {
    id: "did-not-past",
    category: "Grammar",
    regex: /\bdid\s+not\s+(observed|inspected|noted|recorded|measured|found|checked|detected)\b/gi,
    getSuggestion: (m) => {
      const base: Record<string, string> = {
        observed: "observe",
        inspected: "inspect",
        noted: "note",
        recorded: "record",
        measured: "measure",
        found: "find",
        checked: "check",
        detected: "detect",
      };
      return `did not ${base[m[1].toLowerCase()] || m[1]}`;
    },
    reason: "Use base verb form after 'did not'.",
  },

  // Article agreement (a vs an)
  {
    id: "article-a-vowel",
    category: "Grammar",
    regex: /\ba\s+(anode|anomalies|anomaly|inspection|elevation|orientation|area|ultrasonic|underwater|obstruction|opening|external|internal|overall|abnormal)\b/gi,
    getSuggestion: (m) => `${m[0][0] === "A" ? "An" : "an"} ${m[1]}`,
    reason: "Use 'an' before words beginning with a vowel sound.",
  },
  {
    id: "article-an-consonant",
    category: "Grammar",
    regex: /\ban\s+(jacket|riser|clamp|dent|crack|member|weld|flange|visual|pipeline|caisson|conductor|brace|leg|bolt|nut|valve|coating|surface|finding|general)\b/gi,
    getSuggestion: (m) => `${m[0][0] === "A" ? "A" : "a"} ${m[1]}`,
    reason: "Use 'a' before words beginning with a consonant sound.",
  },

  // Preposition pairing & determiners
  {
    id: "between-to",
    category: "Grammar",
    regex: /\bbetween\s+(\d+(?:\.\d+)?\s*[a-z%]*)\s+to\s+(\d+(?:\.\d+)?\s*[a-z%]*)/gi,
    getSuggestion: (m) => `between ${m[1]} and ${m[2]}`,
    reason: "Use 'between X and Y' instead of 'between X to Y'.",
  },
  {
    id: "wording-no-any",
    category: "Grammar",
    regex: /\bno\s+any\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "no"),
    reason: "Redundant double determiner 'no any'; use 'no'.",
  },
  {
    id: "wording-in-a-good-condition",
    category: "Grammar",
    regex: /\bin\s+a\s+(good|fair|poor|satisfactory)\s+condition\b/gi,
    getSuggestion: (m) => `in ${m[1].toLowerCase()} condition`,
    reason: "'Condition' in this phrase does not take the article 'a'.",
  },
  {
    id: "duplicate-word",
    category: "Grammar",
    regex: /\b([a-z]{2,})\s+\1\b/gi,
    getSuggestion: (m) => m[1],
    reason: "Repeated consecutive word.",
  },

  // Technical Wording Consistency (Offshore Inspection Standards)
  {
    id: "wording-inspected-to-be",
    category: "Technical Wording",
    regex: /\bwas\s+inspected\s+to\s+be\s+in\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "was inspected and found to be in"),
    reason: "Standard offshore wording: 'was inspected and found to be in'.",
  },
  {
    id: "wording-cp-dots",
    category: "Technical Wording",
    regex: /\bc\.p\.\b/gi,
    getSuggestion: () => "CP",
    reason: "Use standard uppercase acronym 'CP' instead of 'c.p.'.",
  },
  {
    id: "wording-seabed",
    category: "Technical Wording",
    regex: /\bsea[\s-]bed\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "seabed"),
    reason: "Standardize technical spelling to 'seabed'.",
  },
  {
    id: "wording-boatlanding",
    category: "Technical Wording",
    regex: /\bboat[\s-]landing\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "boatlanding"),
    reason: "Standardize structural term to 'boatlanding'.",
  },
  {
    id: "wording-mudmat",
    category: "Technical Wording",
    regex: /\bmud[\s-]mat\b/gi,
    getSuggestion: (m) => preserveCase(m[0], "mudmat"),
    reason: "Standardize structural term to 'mudmat'.",
  },
  {
    id: "wording-oclock",
    category: "Technical Wording",
    regex: /\b(\d{1,2})\s+o\s*clock\b/gi,
    getSuggestion: (m) => `${m[1]} o'clock`,
    reason: "Standard clock orientation format is 'o'clock'.",
  },
  {
    id: "wording-informal-ok",
    category: "Technical Wording",
    regex: /\b(looks\s+good|looks\s+ok|seems\s+fine|in\s+ok\s+condition|in\s+okay\s+condition)\b/gi,
    getSuggestion: () => "appears to be in satisfactory condition",
    reason: "Replace informal phrasing with formal inspection terminology.",
  },
  {
    id: "wording-informal-qty",
    category: "Technical Wording",
    regex: /\b(a\s+lot\s+of|lots\s+of)\b/gi,
    getSuggestion: () => "extensive",
    reason: "Use quantitative or formal engineering phrasing instead of 'a lot of'.",
  },

  // Punctuation & spacing
  {
    id: "space-before-punct",
    category: "Punctuation & Style",
    regex: /\s+([.,;:])/g,
    getSuggestion: (m) => m[1],
    reason: "Remove extra space before punctuation.",
  },
  {
    id: "missing-space-after-punct",
    category: "Punctuation & Style",
    regex: /([,;:])([A-Za-z])/g,
    getSuggestion: (m) => `${m[1]} ${m[2]}`,
    reason: "Insert space after punctuation.",
  },
  {
    id: "double-space",
    category: "Punctuation & Style",
    regex: / {2,}/g,
    getSuggestion: () => " ",
    reason: "Multiple consecutive spaces.",
  },
];

/**
 * Analyze a single inspection finding sentence/paragraph for spelling, grammar,
 * technical wording consistency, and punctuation/style issues.
 */
export function analyzeSentence(
  text: string,
  customDictionary?: Set<string>
): SentenceAnalysisResult {
  if (!text || !text.trim()) {
    return {
      originalText: text || "",
      suggestedText: text || "",
      issues: [],
      hasIssues: false,
    };
  }

  const issues: TextIssue[] = [];
  const occupiedRanges: Array<{ start: number; end: number }> = [];

  const overlaps = (start: number, end: number) =>
    occupiedRanges.some((r) => start < r.end && end > r.start);

  // 1. Run Grammar, Technical Wording & Style rules
  for (const rule of GRAMMAR_AND_WORDING_RULES) {
    const regex = new RegExp(rule.regex.source, rule.regex.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (overlaps(start, end)) continue;

      const suggestion = rule.getSuggestion(match);
      if (suggestion !== match[0]) {
        occupiedRanges.push({ start, end });
        issues.push({
          id: `${rule.id}-${start}`,
          category: rule.category,
          original: match[0],
          suggestion,
          reason: rule.reason,
          startIndex: start,
          endIndex: end,
        });
      }
    }
  }

  // 2. Run Spelling checks word-by-word
  const wordRegex = /\b[A-Za-z][A-Za-z'-]{1,}\b/g;
  let wordMatch: RegExpExecArray | null;
  while ((wordMatch = wordRegex.exec(text)) !== null) {
    const rawWord = wordMatch[0];
    const start = wordMatch.index;
    const end = start + rawWord.length;

    if (overlaps(start, end)) continue;

    const clean = rawWord.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, "");
    if (clean.length < 3) continue;
    if (OFFSHORE_TERMS.has(clean)) continue;
    if (customDictionary?.has(clean)) continue;

    // Skip all-caps technical acronyms (e.g. GVI, CVI, CP, ROV, FMD, QID)
    if (rawWord === rawWord.toUpperCase() && rawWord.length <= 6) continue;

    if (TYPO_CORRECTIONS[clean]) {
      const corrected = preserveCase(rawWord, TYPO_CORRECTIONS[clean]);
      occupiedRanges.push({ start, end });
      issues.push({
        id: `spell-${start}`,
        category: "Spelling",
        original: rawWord,
        suggestion: corrected,
        reason: `Misspelled word ("${rawWord}" → "${corrected}").`,
        startIndex: start,
        endIndex: end,
      });
      continue;
    }

    const vowelCount = (clean.match(/[aeiouy]/g) || []).length;
    const ratio = vowelCount / clean.length;
    const hasLongConsonantCluster = /[bcdfghjklmnpqrstvwxz]{5,}/i.test(clean);
    const isSuspicious =
      vowelCount === 0 ||
      (clean.length >= 4 && ratio < 0.25) ||
      hasLongConsonantCluster ||
      clean.length > 20;

    if (isSuspicious) {
      const closest = findClosestWord(clean);
      const suggestion = closest ? preserveCase(rawWord, closest) : rawWord;
      occupiedRanges.push({ start, end });
      issues.push({
        id: `spell-${start}`,
        category: "Spelling",
        original: rawWord,
        suggestion,
        reason: closest
          ? `Possible misspelling; suggested "${suggestion}".`
          : "Unusual term or potential typo — verify or add to technical dictionary.",
        startIndex: start,
        endIndex: end,
      });
    }
  }

  // 3. Check leading capitalization of the sentence
  const trimmedStart = text.search(/\S/);
  if (trimmedStart !== -1 && /[a-z]/.test(text[trimmedStart])) {
    const firstWordMatch = text.slice(trimmedStart).match(/^[a-z]+/);
    if (firstWordMatch && !overlaps(trimmedStart, trimmedStart + firstWordMatch[0].length)) {
      const orig = firstWordMatch[0];
      const cap = orig.charAt(0).toUpperCase() + orig.slice(1);
      issues.push({
        id: `cap-start-${trimmedStart}`,
        category: "Punctuation & Style",
        original: orig,
        suggestion: cap,
        reason: "Sentence should start with a capital letter.",
        startIndex: trimmedStart,
        endIndex: trimmedStart + orig.length,
      });
    }
  }

  issues.sort((a, b) => a.startIndex - b.startIndex);

  let suggestedText = text;
  if (issues.length > 0) {
    let result = "";
    let cursor = 0;
    for (const issue of issues) {
      if (issue.startIndex < cursor) continue;
      result += text.slice(cursor, issue.startIndex) + issue.suggestion;
      cursor = issue.endIndex;
    }
    result += text.slice(cursor);
    suggestedText = result.trim();
  }

  return {
    originalText: text,
    suggestedText,
    issues,
    hasIssues: issues.length > 0,
  };
}
