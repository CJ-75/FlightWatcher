-- Manual apply in Supabase SQL editor (never npx supabase db push)
-- Fix: Google signup for NEW users fails with "Database error saving new user"
-- because handle_new_user INSERT hit RLS while auth.uid() is still null.
-- Existing users never hit this trigger → login works for them only.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  referral_code TEXT;
  has_email BOOLEAN;
  has_full_name BOOLEAN;
  has_avatar BOOLEAN;
BEGIN
  BEGIN
    referral_code := UPPER(SUBSTRING(MD5(RANDOM()::TEXT || NEW.id::TEXT) FROM 1 FOR 8));
    WHILE EXISTS (
      SELECT 1 FROM public.user_profiles up WHERE up.referral_code = referral_code
    ) LOOP
      referral_code := UPPER(
        SUBSTRING(MD5(RANDOM()::TEXT || NEW.id::TEXT || clock_timestamp()::TEXT) FROM 1 FOR 8)
      );
    END LOOP;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'email'
    ) INTO has_email;
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'full_name'
    ) INTO has_full_name;
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'avatar_url'
    ) INTO has_avatar;

    IF has_email AND has_full_name AND has_avatar THEN
      INSERT INTO public.user_profiles (
        id, email, full_name, avatar_url, referral_code, created_at, last_active
      )
      VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
        NEW.raw_user_meta_data->>'avatar_url',
        referral_code,
        NOW(),
        NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        email = COALESCE(EXCLUDED.email, public.user_profiles.email),
        full_name = COALESCE(EXCLUDED.full_name, public.user_profiles.full_name),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.user_profiles.avatar_url),
        last_active = NOW();
    ELSE
      INSERT INTO public.user_profiles (id, referral_code, created_at, last_active)
      VALUES (NEW.id, referral_code, NOW(), NOW())
      ON CONFLICT (id) DO UPDATE SET last_active = NOW();
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Never block auth.users insert — signup must succeed even if profile fails.
    RAISE WARNING 'handle_new_user failed for %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Ensure function runs with privileges that bypass RLS on user_profiles.
ALTER FUNCTION public.handle_new_user() OWNER TO postgres;
