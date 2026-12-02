---
date: "2026-11-16"
type: "Feature Implementation"
version: "v2.4.0"
status: "Completed"
author: "Development Team"
commit: "9c84056"
---

# Production Release v2.4.0 — Executive Summary, User Management & Report Templates

## Overview

Production release deployed to `main` (PR #73, commit `9c84056`). This release introduces DOC/PDF import and rich-text table formatting in Executive Summary, comprehensive User Management enhancements, Video Log chapter focus fixes, security updates, and wide-ranging Report Template improvements across Final Datasheet, MGI, GVI, UT Thickness, Seabed Survey, and Sketch reports.

## Key Changes

### Executive Summary
- Added **DOC and PDF file import** directly into Executive Summary sections.
- Added **rich-text editing**, font size and colour controls, **table formatting**, **chart insertion**, automated table data population, and table support within saved templates.
- Added new dynamic **tags and variables** for automated report generation.

### Report Templates & Report Wizard
- **Final Datasheet Table of Contents**: Added controls to add, remove, and reorder sections; renamed *Structure Summary*, changed *Defect* to *Anomaly*, standardized Anode (`RGANI`/`RSANI`) labels to *ROV*, and updated *Incomplete Inspection Summary*.
- **Structure Summary**: Added a dedicated *Comment* block label.
- **Sketch Reports (Conductor, Caisson & Riser)**: Fixed overlapping and duplicate elevation labels and inspection flag elevations; appended Marine Growth coverage, Coating condition, and Component condition to Findings across attachment component sketch reports.
- **MGI Reports**: Added two new MGI coverage columns, switched the MGI report layout from portrait to landscape to accommodate the new columns, fixed colour coding on the MGI Graph report for non-anomaly maximum readings, and updated the ROV MGI graph to plot maximum Hard Marine Growth thickness.
- **GVI & RGVI Reports**: Added Coating condition, Component condition, and Marine Growth coverage columns, moved Findings to the next row, aligned the `No.` column horizontally centred and vertically top-aligned, and corrected table spacing.
- **UT Thickness & Selected Node Inspection**: Updated the UT Thickness report title, added Hard and Soft MGI coverage columns, resized Selected Node Inspection boxes, and added the MGI coverage column.
- **Seabed Survey & CP Reports**: Removed the `Face` column from the Seabed Survey sketch report, renamed `Dist` to `Distance`, updated the report title, and renamed the CP report to *Cathodic Protection Survey Report*.
- **Global Formatting & Controls**: Formatted Vessel and Oil Field names in proper case across all report templates, fixed split *Elevation* column headers, and added a **Cancel** button in the Report Wizard to abort report generation immediately.

### Inspection Screen & Video Log
- Fixed Video Log issues including chapter switching, opening log history on the wrong chapter, and the tape counter jumping to 8 hours.
- Set Video Log History to focus automatically on the currently active tape and chapter number.

### User Management, Attachments & Navigation
- **User Deletion**: Added user deletion that performs a **soft delete** when historical data exists for the user, or a **permanent delete** otherwise.
- **User Permissions & Access**: Granted management privileges to Company Admins, added schedule-date accessibility controls, fixed registered-device login, and resolved login issues affecting specific users.
- **Sorting & Status Indicators**: Added column sorting across User Data, User Management, Device Registration, and Attachments, and added distinct colour coding for inactive user IDs.
- **Attachments Module**: Corrected the Oil Field name, displayed file details and file types, enabled direct file downloads, and allowed adding new attachments to existing records, structures, or components.
- **Job Pack & Navigation**: Fixed an issue preventing new structures from being added in Job Pack, and moved *User Data* from the *Overview* section to *Utilities*.

### Security & Stability
- Applied security fixes and resolved TypeScript and lint issues following the branch merge.
