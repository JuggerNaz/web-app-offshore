ALTER TABLE public.platform
ADD COLUMN IF NOT EXISTS plat_status TEXT DEFAULT 'Active';
