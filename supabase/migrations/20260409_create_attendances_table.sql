-- Buat tabel attendances untuk absensi karyawan (termasuk selfie foto)
CREATE TABLE IF NOT EXISTS public.attendances (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  check_in_time TIMESTAMP WITH TIME ZONE,
  check_in_photo TEXT,
  check_in_location JSONB,
  check_out_time TIMESTAMP WITH TIME ZONE,
  check_out_photo TEXT,
  check_out_location JSONB,
  status TEXT DEFAULT 'present', -- 'present', 'late', 'half_day', 'absent'
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT unique_user_attendance_date UNIQUE (user_id, date)
);

-- Enable RLS
ALTER TABLE public.attendances ENABLE ROW LEVEL SECURITY;

-- Policies
-- 1. Karyawan dapat melihat absensi miliknya sendiri, dan Admin dapat melihat semua absensi
DROP POLICY IF EXISTS "Users can view own attendances and Admins view all" ON public.attendances;
CREATE POLICY "Users can view own attendances and Admins view all" ON public.attendances
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id OR EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE profiles.id = auth.uid() AND (profiles.role = 'admin' OR profiles.role = 'owner')
    )
  );

-- 2. Karyawan dapat menginput absensi miliknya sendiri, dan Admin/Owner dapat menginput absensi karyawan mana pun
DROP POLICY IF EXISTS "Users can insert own attendances" ON public.attendances;
CREATE POLICY "Users can insert own attendances" ON public.attendances
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id OR EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE profiles.id = auth.uid() AND (profiles.role = 'admin' OR profiles.role = 'owner')
    )
  );

-- 3. Karyawan dapat mengupdate absensi miliknya sendiri (misal saat absen pulang)
DROP POLICY IF EXISTS "Users can update own attendances" ON public.attendances;
CREATE POLICY "Users can update own attendances" ON public.attendances
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id OR EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE profiles.id = auth.uid() AND (profiles.role = 'admin' OR profiles.role = 'owner')
    )
  );

-- 4. Admin dapat menghapus data absensi jika diperlukan
DROP POLICY IF EXISTS "Admins can delete attendances" ON public.attendances;
CREATE POLICY "Admins can delete attendances" ON public.attendances
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE profiles.id = auth.uid() AND (profiles.role = 'admin' OR profiles.role = 'owner')
    )
  );

-- Trigger updated_at
CREATE OR REPLACE FUNCTION update_attendances_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE 'plpgsql';

DROP TRIGGER IF EXISTS trigger_update_attendances_updated_at ON public.attendances;
CREATE TRIGGER trigger_update_attendances_updated_at
    BEFORE UPDATE ON public.attendances
    FOR EACH ROW
    EXECUTE PROCEDURE update_attendances_updated_at();
