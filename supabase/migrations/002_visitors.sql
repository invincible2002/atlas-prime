-- ATLAS PRIME — Persistent Global Visitor Counter (Optional Supabase Backend)
-- Run in your Supabase SQL editor after 001_atlas_prime.sql.

create table if not exists public.site_metrics (
  key text primary key,
  value bigint not null default 0 check (value >= 0),
  updated_at timestamptz not null default now()
);

insert into public.site_metrics (key, value)
values ('visitors', 0)
on conflict (key) do nothing;

alter table public.site_metrics enable row level security;

create policy "Anyone can read site metrics"
  on public.site_metrics for select
  using (true);

create or replace function public.increment_site_visitors()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  new_total bigint;
begin
  insert into public.site_metrics (key, value, updated_at)
  values ('visitors', 1, now())
  on conflict (key)
  do update set
    value = public.site_metrics.value + 1,
    updated_at = now()
  returning value into new_total;

  return new_total;
end;
$$;

grant execute on function public.increment_site_visitors() to anon, authenticated;
