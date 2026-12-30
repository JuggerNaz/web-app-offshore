"use client";

// Next.js App Router pages may only export page-level items (default component, metadata, etc.).
// The editor lives in ./ExecutiveSummaryEditor so it can also be embedded elsewhere (e.g. QA-QC).
import { ExecutiveSummaryEditor } from "./ExecutiveSummaryEditor";

export default function ExecutiveSummaryPage() {
    return <ExecutiveSummaryEditor />;
}
