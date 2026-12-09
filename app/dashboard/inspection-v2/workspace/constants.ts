export const AIR_DIVE_ACTIONS = [
    { label: "Left Surface", value: "LEAVING_SURFACE", location: "Surface" },
    { label: "Arrived Bottom", value: "AT_WORKSITE", location: "Bottom" },
    { label: "Diver at Worksite", value: "AT_WORKSITE", location: "Worksite" },
    { label: "Diver Left Worksite", value: "LEAVING_WORKSITE", location: "Worksite" },
    { label: "Left Bottom", value: "LEAVING_WORKSITE", location: "Bottom" },
    { label: "Arrived Surface", value: "BACK_TO_SURFACE", location: "Surface" }
];

export const BELL_DIVE_ACTIONS = [
    { label: "Left Surface", value: "BELL_LAUNCHED", location: "Surface" },
    { label: "Bell at Working Depth", value: "BELL_AT_DEPTH", location: "Bottom" },
    { label: "Diver Locked Out", value: "DIVER_EXITING_BELL", location: "Worksite" },
    { label: "Diver Locked In", value: "DIVER_RETURNING_TO_BELL", location: "Bell" },
    { label: "Bell Left Bottom", value: "BELL_ASCENDING", location: "Bottom" },
    { label: "Bell on Surface", value: "BELL_AT_SURFACE", location: "Surface" },
    { label: "TUP Complete", value: "BELL_MATED_TO_CHAMBER", location: "Deck" }
];

export const BELL_MOVEMENT_BRANCHES: Record<string, string[]> = {
    'Awaiting Deployment': ['Left Surface'],
    'Left Surface': ['Bell at Working Depth'],
    'BELL_LAUNCHED': ['Bell at Working Depth'],
    'Bell at Working Depth': ['Diver Locked Out'],
    'BELL_AT_DEPTH': ['Diver Locked Out'],
    'Diver Locked Out': ['Diver Locked In'],
    'DIVER_EXITING_BELL': ['Diver Locked In'],
    'Diver Left Bell': ['Diver Locked In'],
    'Diver Locked In': ['Diver Locked Out', 'Bell Left Bottom'],
    'DIVER_RETURNING_TO_BELL': ['Diver Locked Out', 'Bell Left Bottom'],
    'Diver Return Bell': ['Diver Locked Out', 'Bell Left Bottom'],
    'Bell Left Bottom': ['Bell on Surface'],
    'BELL_ASCENDING': ['Bell on Surface'],
    'Left Bottom': ['Bell on Surface'],
    'Bell on Surface': ['TUP Complete'],
    'BELL_AT_SURFACE': ['TUP Complete'],
    'TUP Complete': [],
    'BELL_MATED_TO_CHAMBER': []
};

export const MARINE_GROWTH_LIST = [
    "0-20%", "20-40%", "40-60%", "60-80%", "80-100%", "All Over"
];

export const COATING_CONDITION_LIST = [
    "Good", "Satisfactory", "Bare Metal Showing", "Coating Cracked", "Coating Cracked Longitudinally",
    "Coating Cracked Circumferentially", "Superficial Damage", "Other Defect", "None", "N/A"
];

export const COMPONENT_CONDITION_LIST = [
    "Good", "Satisfactory", "None", "N/A",
    "Dent: At 3 'O Clock", "Dent: At 6 'O Clock", "Dent: At 9 'O Clock", "Dent: At 12 'O Clock",
    "Ruptured", "Fittings", "Missing", "Additional", "Wrong Configuration", "Other Defect"
];

export const DEBRIS_LIST = [
    "Scaffolding Pole", "Wire Rope", "Tyre", "Drill Pipe / String", "Anode Sled", "Grout Bag", 
    "Chain / Shackle", "Steel Scrap", "Synthetic Sling", "Wood / Timber", "Metal Drum / Barrel", 
    "Rope / Line", "Plastic Debris", "Concrete Block", "None"
];

export const DEBRIS_MATERIAL_LIST = [
    "Metallic", "Steel", "Aluminium", "Plastic / Synthetic", "Rubber", "Concrete / Grout", 
    "Wood / Timber", "Textile / Rope", "Non-Metallic", "Unknown"
];

export const ANODE_TYPE_LIST = [
    "Zn - Zinc", "Al - Aluminum", "Mg - Magnesium", "Other"
];

export const ANODE_FORM_LIST = [
    "Bar",
    "Bracelet",
    "Collar",
    "Sled"
];

export const ANODE_DEPLETION_LIST = [
    "0 - 25%",
    "25 - 50%",
    "50 - 75%",
    "75 - 100%",
    "Unable to Estimate"
];

// Kept empty for backward compatibility (Anode Form and Anode Depletion are now separate fields)
export const ANODE_DEPLETION_GROUPS: { type: string; options: string[] }[] = [];


export const ROV_MOVEMENT_BRANCHES: Record<string, string[]> = {
    'Awaiting Deployment': ['Rov On Hire', 'Rov Launched'],
    'Rov On Hire': ['Rov Launched'],
    'Rov Launched': ['Rov at the Worksite'],
    'ROV_DEPLOYED': ['Rov at the Worksite'],
    'ROV_TRANSITING': ['Rov at the Worksite'],
    'Rov at the Worksite': ['Rov Leaving the Worksite'],
    'ROV_AT_WORKSITE': ['Rov Leaving the Worksite'],
    'ROV_WORKING': ['Rov Leaving the Worksite'],
    'Rov Leaving the Worksite': ['Rov Recovered', 'Rov Back to TMS'],
    'ROV_LEAVING_WORKSITE': ['Rov Recovered', 'Rov Back to TMS'],
    'Rov Back to TMS': ['Rov Launched', 'Rov Recovered'],
    'Rov Recovered': ['Rov Off Hire'],
    'ROV_RECOVERED': ['Rov Off Hire'],
    'Rov Off Hire': []
};

export const INITIAL_VIDEO_EVENTS = [
    { id: 1, time: "00:00:00", action: "Start Tape", diveLogId: "DIVE-02" },
    { id: 2, time: "00:15:20", action: "Pause", diveLogId: "DIVE-02" },
    { id: 3, time: "00:16:05", action: "Resume", diveLogId: "DIVE-02" },
];

export const COMPONENTS_SOW = [
    { id: "LEG_B2", name: "LEG B2", depth: "-12m", tasks: ["GVINS", "HSTAT"] },
    { id: "BAN_001", name: "BAN001", depth: "-8m", tasks: ["CVINS"] },
];

export const COMPONENTS_NON_SOW = [
    { id: "NODE_X", name: "NODE X", depth: "-15m", tasks: ["GVINS"] },
    { id: "RISER_A", name: "RISER A", depth: "-22m", tasks: ["CVINS"] },
];

export const HISTORICAL_DATA = [
    { year: 2024, type: "GVINS", status: "Anomaly", finding: "Minor marine growth", inspector: "Alex" },
    { year: 2022, type: "CVINS", status: "Complete", finding: "Clear", inspector: "Jitesh" },
];

export const CURRENT_RECORDS = [
    { id: 1, time: "10:57", type: "GVINS", comp: "LEG B2", status: "Complete", timer: "00:15:10", hasPhoto: true },
    { id: 2, time: "11:20", type: "HSTAT", comp: "LEG B2", status: "Anomaly", timer: "00:30:45", hasPhoto: false },
];
