-- ATLAS PRIME — Supabase PostgreSQL Schema & Row-Level Security
-- Run this migration in your Supabase SQL editor.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  organization text check (char_length(organization) <= 120),
  preferred_region text default 'Global',
  units text default 'metric' check (units in ('metric', 'imperial')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.saved_countries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  country_code text not null check (char_length(country_code) between 2 and 3),
  country_name text not null check (char_length(country_name) <= 120),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  unique (user_id, country_code)
);

create table if not exists public.bookmarked_articles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  article_url text not null check (char_length(article_url) <= 1000),
  title text not null check (char_length(title) <= 300),
  source text not null check (char_length(source) <= 120),
  category text default 'World',
  published_at text,
  created_at timestamptz not null default now(),
  unique (user_id, article_url)
);

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pinned_widgets jsonb not null default '["overview","events","weather","iss"]'::jsonb,
  default_globe_layers jsonb not null default '{"clouds":true,"arcs":true,"nightLights":true,"events":true}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.saved_countries enable row level security;
alter table public.bookmarked_articles enable row level security;
alter table public.user_preferences enable row level security;

create policy "Users view own profile" on public.profiles for select using (auth.uid() = id);
create policy "Users update own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users insert own profile" on public.profiles for insert with check (auth.uid() = id);

create policy "Users manage own saved countries" on public.saved_countries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own bookmarks" on public.bookmarked_articles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users manage own preferences" on public.user_preferences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Automatically provision profile row when a new user signs up
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
