CREATE TABLE IF NOT EXISTS public.asset_change_history (
  id BIGSERIAL PRIMARY KEY,
  asset_type TEXT NOT NULL,
  asset_id INTEGER NOT NULL,
  action TEXT NOT NULL DEFAULT 'UPDATE',
  changed_by UUID,
  changed_by_name TEXT,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  changes JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary TEXT,
  company_id UUID
);

CREATE INDEX IF NOT EXISTS idx_asset_change_history_asset
  ON public.asset_change_history (asset_type, asset_id, changed_at DESC);

ALTER TABLE public.asset_change_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Enable read access for authenticated users" ON public.asset_change_history;
CREATE POLICY "Enable read access for authenticated users"
  ON public.asset_change_history FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Enable insert access for authenticated users" ON public.asset_change_history;
CREATE POLICY "Enable insert access for authenticated users"
  ON public.asset_change_history FOR INSERT TO authenticated WITH CHECK (true);
