---
date: "2026-10-08"
type: "Feature Implementation"
version: "v2.1.0"
status: "Completed"
author: "Development Team"
commit: "6d83555"
---

# Production Release v2.1.0 — Performance Pass, SIC Interface & Report Branding

## Overview

Production release deployed to `main` (PR #69, commit `6d83555`). This release delivers major navigation and data-retrieval optimizations, expands the SIC Interface suite, adds the `BOTTM` diving inspection type, improves Tape/Video log timezone handling, and standardizes branding and anomaly highlighting across all report templates.

## Key Changes

### Performance & Architecture
- Completed navigation and data-retrieval optimization passes, including stable user profile identity, SWR-cached company settings in the sidebar, bounded Supabase authentication checks, and trimmed workspace queries.
- Added database indexes for `jobpack_id` and handled presence heartbeat timeouts gracefully.

### SIC Interface & Inspection Types
- Added SIC interface support for `PGS`, `CPS`, `DBS`, `ANS`, `SCS`, `AFS`, `ACFM`, `CVINS`, `BSINS`, `RISER`, `CPCLB`, `MPINS`, `PHOTO`, `VIDEO`, `UTWTK`, and `FLOOD`.
- Updated `PGS` tape number and counter columns, corrected Component QID mapping, interface filters, and column values (Anode Type, Depletion, Scour Depth, Marine Growth), and displayed the selected structure header.
- Added the new `BOTTM` diving inspection type and registered the new interface module in User Access permissions.

### Inspection Screen, Video Logs & Attachments
- Added a **12-hour / 24-hour time format** preference and corrected timezone handling across Video and Tape logs.
- Fixed automatic tape counter calculation (including historical data entries) based on tape number, chapter number, and date/time.
- Added Dive Number and Tape Number selection directly on the Inspection Form, displayed Dive/Tape/Chapter numbers in the form header and event list, and allowed updating inspection dates, times, and counters directly from the Video Log list.
- Enabled close buttons on all workspace panels, fixed ROV Movement Log time editing and Video Log event saving, and added in-place attachment replacement with live preview updates.

### Report Templates & Branding
- Added the application name and version footer across all report templates, automatically scaled dual contractor logos, removed transparent logo backgrounds, and refined header/sub-header background contrast and table borders.
- Standardized Anomaly report colours, highlighted incomplete inspection records in orange (using incomplete remarks in Findings), added spacing around anomaly references and descriptions, and fixed red anomaly highlighting on ROV Anode reports.
- Improved Photography report footer spacing and duplicate attachment handling, filtered CP Survey ROV reports to records with CP readings, added Coating and Component Condition columns to ROV Splash Zone reports, filtered guard components out of ROV GVI reports, printed only active criteria in Defect Criteria reports, and added advanced search and selection to the Final Datasheet TOC.
