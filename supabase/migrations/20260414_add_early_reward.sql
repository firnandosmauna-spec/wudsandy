ALTER TABLE public.hr_settings
ADD COLUMN IF NOT EXISTS early_reward_amount NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS early_reward_min_minutes INTEGER DEFAULT 5;
