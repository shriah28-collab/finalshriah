-- Company Vault notes: optional "copy fields" [{name, value}] (meter / account numbers).
alter table public.vault_notes add column if not exists fields jsonb not null default '[]'::jsonb
  constraint vault_notes_fields_ok check (case when jsonb_typeof(fields) = 'array' then jsonb_array_length(fields) <= 30 else false end);
