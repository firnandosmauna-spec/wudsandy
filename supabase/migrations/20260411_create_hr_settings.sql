-- Tabel pengaturan global Absensi, WiFi Perusahaan, Gaji & Bonus
CREATE TABLE IF NOT EXISTS public.hr_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  work_start_time TEXT DEFAULT '08:00',
  work_end_time TEXT DEFAULT '17:00',
  late_tolerance_minutes INTEGER DEFAULT 15,
  require_selfie BOOLEAN DEFAULT true,
  require_company_wifi BOOLEAN DEFAULT false,
  company_wifi_name TEXT DEFAULT '',
  allowed_wifi_ips TEXT DEFAULT '',
  default_work_days INTEGER DEFAULT 26,
  default_base_salary NUMERIC DEFAULT 0,
  default_daily_allowance NUMERIC DEFAULT 0,
  late_deduction_amount NUMERIC DEFAULT 0,
  default_bonus_mode TEXT DEFAULT 'auto_commission',
  default_commission_rate NUMERIC DEFAULT 0,
  default_target_sales NUMERIC DEFAULT 0,
  default_target_bonus NUMERIC DEFAULT 0,
  default_fixed_bonus NUMERIC DEFAULT 0,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

INSERT INTO public.hr_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.hr_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read hr_settings" ON public.hr_settings;
CREATE POLICY "Authenticated users can read hr_settings" ON public.hr_settings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can manage hr_settings" ON public.hr_settings;
CREATE POLICY "Admins can manage hr_settings" ON public.hr_settings
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND (profiles.role = 'admin' OR profiles.role = 'owner')
    )
  );
