-- Manual apply in Supabase SQL editor (never npx supabase db push)
-- City chosen during onboarding — used by admin inscrits.

alter table public.user_profiles
  add column if not exists home_city_slug text;

comment on column public.user_profiles.home_city_slug is
  'Ville de départ (slug) — onboarding / admin inscrits';
