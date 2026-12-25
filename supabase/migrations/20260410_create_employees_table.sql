CREATE TABLE IF NOT EXISTS public.employees (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL UNIQUE,
  employee_code TEXT,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  position TEXT DEFAULT 'Staff',
  department TEXT DEFAULT 'Operasional',
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  employment_status TEXT DEFAULT 'active', -- 'active', 'probation', 'leave', 'resigned'
  employment_type TEXT DEFAULT 'full_time', -- 'full_time', 'part_time', 'contract', 'internship'
  join_date DATE DEFAULT CURRENT_DATE,
  address TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;

-- Policies
DROP POLICY IF EXISTS "Authenticated users can view employees" ON public.employees;
CREATE POLICY "Authenticated users can view employees" ON public.employees
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can manage employees" ON public.employees;
CREATE POLICY "Admins can manage employees" ON public.employees
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND (profiles.role = 'admin' OR profiles.role = 'owner')
    )
  );

-- Trigger updated_at
CREATE OR REPLACE FUNCTION update_employees_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE 'plpgsql';

DROP TRIGGER IF EXISTS trigger_update_employees_updated_at ON public.employees;
CREATE TRIGGER trigger_update_employees_updated_at
    BEFORE UPDATE ON public.employees
    FOR EACH ROW
    EXECUTE PROCEDURE update_employees_updated_at();

-- Sinkronisasi Otomatis: Setiap kali user baru dibuat / diubah di profiles, otomatis sinkron ke tabel employees
CREATE OR REPLACE FUNCTION public.sync_profile_to_employee()
RETURNS TRIGGER AS $$
DECLARE
  mapped_position TEXT;
  mapped_dept TEXT;
  existing_unlinked_id UUID;
BEGIN
  mapped_position := CASE
    WHEN NEW.role = 'admin' OR NEW.role = 'owner' THEN 'Admin'
    WHEN NEW.role = 'waiter' THEN 'Pelayan / Waiter'
    ELSE 'Kasir'
  END;
  mapped_dept := CASE
    WHEN NEW.role = 'admin' OR NEW.role = 'owner' THEN 'Manajemen'
    ELSE 'Operasional'
  END;

  -- Jika sudah ada baris karyawan tanpa user_id dengan email atau nama yang sama, hubungkan saja (jangan buat duplikat)
  IF NOT EXISTS (SELECT 1 FROM public.employees WHERE user_id = NEW.id) THEN
    SELECT id INTO existing_unlinked_id
    FROM public.employees
    WHERE user_id IS NULL
      AND (
        (NEW.email IS NOT NULL AND LOWER(TRIM(email)) = LOWER(TRIM(NEW.email)))
        OR (NEW.full_name IS NOT NULL AND LOWER(TRIM(full_name)) = LOWER(TRIM(NEW.full_name)))
      )
    LIMIT 1;

    IF existing_unlinked_id IS NOT NULL THEN
      UPDATE public.employees
      SET user_id = NEW.id,
          email = COALESCE(email, NEW.email),
          full_name = COALESCE(NULLIF(TRIM(full_name), ''), NEW.full_name)
      WHERE id = existing_unlinked_id;
      RETURN NEW;
    END IF;
  END IF;

  INSERT INTO public.employees (
    user_id,
    employee_code,
    full_name,
    email,
    position,
    department,
    employment_status,
    employment_type,
    join_date
  )
  VALUES (
    NEW.id,
    'KRY-' || UPPER(SUBSTRING(NEW.id::text, 1, 5)),
    COALESCE(NULLIF(TRIM(NEW.full_name), ''), SPLIT_PART(COALESCE(NEW.email, 'karyawan'), '@', 1)),
    NEW.email,
    mapped_position,
    mapped_dept,
    'active',
    'full_time',
    COALESCE(NEW.created_at::date, CURRENT_DATE)
  )
  ON CONFLICT (user_id) DO UPDATE SET
    full_name = COALESCE(NULLIF(TRIM(EXCLUDED.full_name), ''), public.employees.full_name),
    email = COALESCE(EXCLUDED.email, public.employees.email);

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trigger_sync_profile_to_employee ON public.profiles;
CREATE TRIGGER trigger_sync_profile_to_employee
    AFTER INSERT OR UPDATE OF full_name, email, role ON public.profiles
    FOR EACH ROW
    EXECUTE PROCEDURE public.sync_profile_to_employee();

-- Backfill: Sinkronkan seluruh akun pengguna (profiles) yang sudah ada ke tabel employees
INSERT INTO public.employees (
  user_id,
  employee_code,
  full_name,
  email,
  position,
  department,
  employment_status,
  employment_type,
  join_date
)
SELECT
  p.id,
  'KRY-' || LPAD(ROW_NUMBER() OVER (ORDER BY p.created_at, p.id)::text, 3, '0'),
  COALESCE(NULLIF(TRIM(p.full_name), ''), SPLIT_PART(COALESCE(p.email, 'karyawan'), '@', 1)),
  p.email,
  CASE
    WHEN p.role = 'admin' OR p.role = 'owner' THEN 'Admin'
    WHEN p.role = 'waiter' THEN 'Pelayan / Waiter'
    ELSE 'Kasir'
  END,
  CASE
    WHEN p.role = 'admin' OR p.role = 'owner' THEN 'Manajemen'
    ELSE 'Operasional'
  END,
  'active',
  'full_time',
  COALESCE(p.created_at::date, CURRENT_DATE)
FROM public.profiles p
ON CONFLICT (user_id) DO UPDATE SET
  full_name = COALESCE(NULLIF(TRIM(EXCLUDED.full_name), ''), public.employees.full_name),
  email = COALESCE(EXCLUDED.email, public.employees.email);
