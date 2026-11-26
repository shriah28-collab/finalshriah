-- Remembers every Google file the sheet sync has used, so switching months is one tap (no pasting links).
create table if not exists public.gs_month_files (id uuid primary key default gen_random_uuid(), user_id uuid not null, month text, spreadsheet_id text not null, title text, created_at timestamptz not null default now(), unique (user_id, spreadsheet_id));
alter table public.gs_month_files enable row level security;
revoke all on public.gs_month_files from anon, authenticated;

-- server functions use service_role; it needs table privileges
grant select, insert, update, delete on public.gs_month_files to service_role;
