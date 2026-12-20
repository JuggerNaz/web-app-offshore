import { generateROVRSCORReport } from "./rov-rscor-report";
import { generateROVRSCORV2Report } from "./rov-rscor-v2-report";

/**
 * Diving Scour Survey Sketch Report (SCOUR) Generator
 * Uses the same graphical mudline/pile sketch rendering, CP Reading column,
 * and findings/anomaly logic as ROV RSCOR Sketch Report, tailored for Diving mode.
 */
export const generateDivingScourSketchReport = async (
    records: any[],
    headerData: any,
    companySettings: any,
    config: any
): Promise<Blob | void | null> => {
    return await generateROVRSCORReport(
        records,
        { ...headerData, inspMethod: "DIVING" },
        companySettings,
        config
    );
};

/**
 * Diving Scour Survey Sketch Report v2 (SCOUR) Generator
 */
export const generateDivingScourSketchV2Report = async (
    records: any[],
    headerData: any,
    companySettings: any,
    config: any
): Promise<Blob | void | null> => {
    return await generateROVRSCORV2Report(
        records,
        { ...headerData, inspMethod: "DIVING" },
        companySettings,
        config
    );
};
