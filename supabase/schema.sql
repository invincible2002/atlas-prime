-- ATLAS PRIME — Supabase Postgres Schema & Row-Level Security (RLS)
-- Run this SQL once in your Supabase Dashboard -> SQL Editor.

create extension if not exists "pgcrypto";

-- 1. User Profiles & Cloud-Synced Preferences / Alert Rules
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  preferences_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Saved Countries Watchlist
create table if not exists public.saved_countries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  country_code text not null,
  country_name text not null,
  created_at timestamptz not null default now(),
  unique (user_id, country_code)
);

alter table public.saved_countries enable row level security;

create policy "Users manage own saved countries"
  on public.saved_countries for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Bookmarked News Articles
create table if not exists public.bookmarked_articles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  article_url text not null,
  title text not null,
  source text,
  category text default 'World',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, article_url)
);

alter table public.bookmarked_articles enable row level security;

create policy "Users manage own bookmarked articles"
  on public.bookmarked_articles for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Saved Weather Cities
create table if not exists public.saved_weather_cities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  country text default '',
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

alter table public.saved_weather_cities enable row level security;

create policy "Users manage own saved weather cities"
  on public.saved_weather_cities for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Global Site Metrics (Visitor Counter)
create table if not exists public.site_metrics (
  key text primary key,
  value bigint not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.site_metrics (key, value)
values ('visitors', 0)
on conflict (key) do nothing;

alter table public.site_metrics enable row level security;

create policy "Public read access to site metrics"
  on public.site_metrics for select
  using (true);

create or replace function public.increment_site_visitors()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_val bigint;
begin
  insert into public.site_metrics (key, value, updated_at)
  values ('visitors', 1, now())
  on conflict (key) do update
    set value = public.site_metrics.value + 1,
        updated_at = now()
  returning value into next_val;
  return next_val;
end;
$$;

grant execute on function public.increment_site_visitors() to anon, authenticated;
