ALTER TABLE public.u_pipeline
ADD COLUMN IF NOT EXISTS pipe_type TEXT,
ADD COLUMN IF NOT EXISTS pipe_status TEXT DEFAULT 'Operational';
