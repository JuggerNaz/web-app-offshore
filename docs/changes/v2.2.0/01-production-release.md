---
date: "2026-10-19"
type: "Enhancement"
version: "v2.2.0"
status: "Completed"
author: "Development Team"
commit: "7ec0b28"
---

# Production Release v2.2.0 — Scroll-to-Load Performance, SOW Sync & Report Templates

## Overview

Production release deployed to `main` (PR #71, commit `7ec0b28`). This release rolls out scroll-to-load pagination across major data screens, removes the 1,000-record SOW sync limit, introduces new Inspection Summary templates, and delivers significant improvements to Dive/Tape logs, Defect Criteria, and Final/Preliminary DOC generation.

## Key Changes

### Performance & Scroll-to-Load Pagination
- Implemented shared **scroll-to-load pagination** across Anomalies/Findings, Field Lists, Structure Pickers, Job Pack, Planning, MGI Jobwise, Attachments, and User List screens.
- Slimmed structure-component lookup queries and added ROV/Dive log windowing for faster workspace loading.
- Prevented redundant duplicate image fetches during Final DOC generation and improved attachment retrieval speed.

### Inspection Screen & SOW Module
- **Dive & Tape Logs**: Consolidated Calibration and Historical Dive number selection inside the Dive Log panel, fixed errors when creating new ROV/Dive log entries, and resolved mismatches when switching Dive or Tape numbers between the Inspection Form and Event List.
- **Form Usability**: Removed spinner up/down stepper buttons from numeric inputs and fixed summary counts so archived QIDs are no longer displayed as pending.
- **Scope of Work (SOW)**: Fixed SOW Sync, removed the 1,000-record limit, and switched SOW status matching from component QID to component ID for accuracy.

### Report Templates, Executive Summary & Defect Criteria
- **New Templates**: Created dedicated *Inspection Summary* and *Inspection Summary with Graph* report templates, and added a new *Incomplete List* report.
- **Final & Preliminary DOC**: Added new dynamic tags, corrected tag rendering, centred report images, and fixed Conductor Sketch and RGANI report printing.
- **Platform Summary & Reports**: Rearranged Platform Summary layout boxes, renamed *Fender* to *Boatlanding*, expanded the visual Platform Summary page, corrected Dive Log and Photography templates, fixed Splash Zone reports, and filtered Fender components out of GVI reports.
- **Defect Criteria**: Added the `LIKE` operator, enabled multi-structure group selection, and included MGI profiles in the Defect Criteria report template.
