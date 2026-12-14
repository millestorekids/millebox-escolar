-- Aplicar primeiro em homologação. A tabela da versão 1 permanece intacta.
begin;
create table public.millebox_versions (
 user_id uuid not null default auth.uid() references auth.users(id),
 revision bigint not null check (revision > 0),
 token uuid not null,
 payload jsonb not null check (jsonb_typeof(payload) = 'object' and payload @> '{"version":2}'::jsonb),
 created_at timestamptz not null default now(),
 primary key (user_id, revision),
 unique(user_id,token)
);
alter table public.millebox_versions enable row level security;
revoke all on public.millebox_versions from public, anon, authenticated;
grant select,insert on public.millebox_versions to authenticated;
create policy own_read on public.millebox_versions for select to authenticated using (auth.uid()=user_id);
create policy own_insert on public.millebox_versions for insert to authenticated with check (auth.uid()=user_id);
commit;
