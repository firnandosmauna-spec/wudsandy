CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.admin_update_user_password(target_user_id UUID, new_password TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF length(COALESCE(new_password, '')) < 6 THEN
    RAISE EXCEPTION 'Password minimal 6 karakter';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('admin', 'owner')
  ) THEN
    RAISE EXCEPTION 'Hanya admin atau owner yang dapat mengubah password pengguna';
  END IF;

  UPDATE auth.users
  SET encrypted_password = crypt(new_password, gen_salt('bf')),
      updated_at = now()
  WHERE id = target_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_user_password(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_user_password(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_sync_existing_user_by_email(
  target_email TEXT,
  new_password TEXT,
  new_full_name TEXT,
  new_role TEXT DEFAULT 'staff'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  found_user_id UUID;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('admin', 'owner')
  ) THEN
    RAISE EXCEPTION 'Hanya admin atau owner yang dapat mengelola akun pengguna';
  END IF;

  SELECT id INTO found_user_id
  FROM auth.users
  WHERE LOWER(TRIM(email)) = LOWER(TRIM(target_email))
  LIMIT 1;

  IF found_user_id IS NULL THEN
    RAISE EXCEPTION 'Akun dengan email % tidak ditemukan', target_email;
  END IF;

  IF length(COALESCE(new_password, '')) >= 6 THEN
    UPDATE auth.users
    SET encrypted_password = crypt(new_password, gen_salt('bf')),
        email_confirmed_at = COALESCE(email_confirmed_at, now()),
        updated_at = now()
    WHERE id = found_user_id;
  END IF;

  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    found_user_id,
    LOWER(TRIM(target_email)),
    COALESCE(NULLIF(TRIM(new_full_name), ''), SPLIT_PART(target_email, '@', 1)),
    COALESCE(NULLIF(TRIM(new_role), ''), 'staff')
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = COALESCE(NULLIF(TRIM(EXCLUDED.full_name), ''), public.profiles.full_name),
    role = COALESCE(NULLIF(TRIM(EXCLUDED.role), ''), public.profiles.role);

  RETURN found_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_sync_existing_user_by_email(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_sync_existing_user_by_email(TEXT, TEXT, TEXT, TEXT) TO authenticated;
