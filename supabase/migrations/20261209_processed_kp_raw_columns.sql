-- ============================================================================
-- PROCESSED KP UTILITY: RAW BACKUP COLUMNS & EXPORT BATCH TRACKING
-- ============================================================================

-- 1. Add Raw backup columns to insp_records (nullable, only populated on first Processed KP import)
ALTER TABLE insp_records
  ADD COLUMN IF NOT EXISTS fp_kp_raw VARCHAR(50),
  ADD COLUMN IF NOT EXISTS northing_raw VARCHAR(50),
  ADD COLUMN IF NOT EXISTS easting_raw VARCHAR(50);

-- 2. Export batch tracking table for record-count verification during import
CREATE TABLE IF NOT EXISTS insp_kp_export_batches (
  batch_id BIGSERIAL PRIMARY KEY,
  company_id UUID,
  structure_id BIGINT NOT NULL,
  jobpack_id BIGINT NOT NULL,
  sow_report_no VARCHAR(100),
  exported_count INTEGER NOT NULL DEFAULT 0,
  exported_insp_ids JSONB NOT NULL DEFAULT '[]'::JSONB,
  format VARCHAR(20) NOT NULL DEFAULT 'xlsx',
  cr_user VARCHAR(100),
  cr_date TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_kp_export_batches_scope
  ON insp_kp_export_batches (structure_id, jobpack_id, sow_report_no, cr_date DESC);
