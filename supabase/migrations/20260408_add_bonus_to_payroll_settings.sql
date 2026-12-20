-- Tambahkan kolom target penjualan, skema bonus, dan pengaturan mode manual pada tabel payroll_settings
ALTER TABLE public.payroll_settings 
ADD COLUMN IF NOT EXISTS target_sales NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS target_bonus NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS fixed_bonus NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS bonus_mode TEXT DEFAULT 'auto_commission',
ADD COLUMN IF NOT EXISTS manual_bonus_note TEXT DEFAULT '';

COMMENT ON COLUMN public.payroll_settings.target_sales IS 'Target omset penjualan bulanan karyawan (IDR)';
COMMENT ON COLUMN public.payroll_settings.target_bonus IS 'Bonus nominal jika karyawan mencapai target omset (IDR)';
COMMENT ON COLUMN public.payroll_settings.fixed_bonus IS 'Bonus tetap / insentif rutin bulanan karyawan (IDR)';
COMMENT ON COLUMN public.payroll_settings.bonus_mode IS 'Mode perhitungan bonus: auto_commission (Otomatis dari POS), manual_fixed (Manual Tetap), atau hybrid (Kombinasi)';
COMMENT ON COLUMN public.payroll_settings.manual_bonus_note IS 'Keterangan atau rincian komponen bonus manual karyawan';
