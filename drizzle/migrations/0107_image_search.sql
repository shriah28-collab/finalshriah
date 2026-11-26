-- Find Image: search sources (API keys stay server-side), cache, settings and a library of saved pictures.
-- All tables are reachable only by the server (service_role); the browser never reads them.
create table if not exists public.image_search_providers (
  provider text primary key check (provider in ('serper','serpapi','brave','duckduckgo','bing')),
  enabled boolean not null default false,
  api_key text,
  priority int not null default 99,
  credit_limit int,
  used_month text,
  used_count int not null default 0,
  balance int,
  balance_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);
create table if not exists public.image_search_cache (
  query_key text primary key,
  provider text,
  results jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists public.image_search_settings (
  id int primary key default 1 check (id = 1),
  auto_fallback boolean not null default false,
  cache_days int not null default 30,
  results_per_search int not null default 10 check (results_per_search between 3 and 20)
);
create table if not exists public.image_library (
  id uuid primary key default gen_random_uuid(),
  query_key text not null,
  title text,
  url text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists image_library_query_key_idx on public.image_library (query_key);

alter table public.image_search_providers enable row level security;
alter table public.image_search_cache enable row level security;
alter table public.image_search_settings enable row level security;
alter table public.image_library enable row level security;
revoke all on public.image_search_providers, public.image_search_cache, public.image_search_settings, public.image_library from anon, authenticated;
grant select, insert, update, delete on public.image_search_providers, public.image_search_cache, public.image_search_settings, public.image_library to service_role;

insert into public.image_search_providers (provider, enabled, priority) values
  ('serper', true, 1), ('serpapi', false, 2), ('brave', false, 3), ('duckduckgo', false, 4), ('bing', true, 5)
on conflict (provider) do nothing;
insert into public.image_search_settings (id) values (1) on conflict (id) do nothing;
