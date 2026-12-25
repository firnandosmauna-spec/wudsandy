ALTER TABLE public.employees
ADD COLUMN IF NOT EXISTS work_start_time TEXT,
ADD COLUMN IF NOT EXISTS work_end_time TEXT;
