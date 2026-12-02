---
date: "2026-10-29"
type: "Enhancement"
version: "v2.3.0"
status: "Completed"
author: "Development Team"
commit: "6f283a7"
---

# Production Release v2.3.0 — Security Hardening, Final Datasheet & Inspection Module

## Overview

Production release deployed to `main` (PR #72, commit `6f283a7`). This release hardens storage and API security, expands Final Datasheet cover sheets and Photography print ordering, standardizes Anomaly reporting terminology, and resolves key workflow issues in the Inspection and Attachment modules.

## Key Changes

### Security
- Removed hardcoded Backblaze B2 storage credentials and gated exposed API routes behind authentication checks.

### Final Datasheet & Report Templates
- **Cover Pages & TOC**: Added a Table of Contents, End Cover sheet, and Inspection Summary cover sheet to the Final Datasheet, and refined Main and Section cover page layouts.
- **Photography & Attachment Ordering**: Added image print-order controls in the Inspection Screen attachment module, ordered Photography reports by inspection date, inspection ID, and attachment order, grouped sections into Normal, Anomaly, and Findings attachments, and fixed missing photos when file extensions were absent by resolving via MIME type.
- **Anomaly & Defect Reporting**: Renamed *Defect Summary* to *Anomaly Summary Report* and *Defect Report* to *Anomaly Report*, updated sub-header `#` labels to `No.`, added measurement units to Defect Criteria values, removed the extra *Order* column, included the contractor logo in Final Datasheet Defect Criteria and Structure Summary headers, and hid the signatory block when printing Defect Criteria inside the Final Datasheet.
- **Inspection Summary & Incomplete Tasks**: Added the Inspection Summary Graph report to the Final Datasheet, auto-resized summary blocks, added the MGI thickness graph, corrected the Anode Depletion graph and completion percentage calculation, filtered the Incomplete Task list strictly to incomplete items, and added header summaries to Video Log and Incomplete Task reports.
- **Additional Report Fixes**: Fixed Caisson Sketch parent/terminator QID printing in Final DOC, added Marine Growth and Elevation columns to Splash Zone and Anode reports, set Scour Survey depth to `0` when burial percentage is recorded, added Boat Fender components to Boatlanding reports, fixed the 4-leg Scour Survey sketch, removed Scour Survey V2 from the Final Datasheet TOC, and standardized *Item No.* column headers to *No.* across all inspection reports.

### Inspection Module, Attachments & Overview
- Added new database views and indexes to speed up inspection queries.
- Fixed delete actions, QID changes, inspection type changes, and captured-event attachment icons on the Inspection Form.
- Displayed inspection counts and statuses directly on the Component List and its inspection tasks.
- Fixed attachment replacement, saving, file name/type display, and remote domain retrieval.
- Updated the Manager Overview UI, fixed Anomaly/Finding data retrieval, added a print report option, and added a backend cleanup script for orphaned records.
