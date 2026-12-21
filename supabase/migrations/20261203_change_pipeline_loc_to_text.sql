-- Change u_pipeline.st_loc and u_pipeline.end_loc to text so alphanumeric
-- platform/location names can be stored instead of numeric values.
ALTER TABLE public.u_pipeline
  ALTER COLUMN st_loc TYPE text USING st_loc::text,
  ALTER COLUMN end_loc TYPE text USING end_loc::text;
