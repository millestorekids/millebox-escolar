-- Executar uma vez após homologação. Nenhum usuário é vinculado automaticamente.
begin;
set local lock_timeout='3s';
create table public.mb_team_members (
 member_id uuid primary key references auth.users(id),
 owner_id uuid not null references auth.users(id),
 access_level text not null check(access_level in ('admin','editor')),
 enabled boolean not null default true,
 created_at timestamptz not null default now(),
 check (member_id<>owner_id)
);
alter table public.mb_team_members enable row level security;
revoke all on public.mb_team_members from public,anon,authenticated;
grant select on public.mb_team_members to authenticated;
create policy self_membership on public.mb_team_members for select to authenticated
 using(member_id=auth.uid() and enabled);
-- A empresa utiliza a sequência de revisões já existente do titular.
-- Só o administrador SQL concede acesso. Editor lê e grava a base operacional.
-- Admin, além disso, pode consultar a relação de membros pelo RPC abaixo.
alter table public.millebox_versions add column actor_id uuid references auth.users(id);
alter table public.millebox_versions alter column actor_id set default auth.uid();
create policy team_read on public.millebox_versions for select to authenticated
 using (exists(select 1 from public.mb_team_members m where m.member_id=auth.uid() and m.enabled and m.owner_id=user_id));
create policy team_append on public.millebox_versions for insert to authenticated
 with check (exists(select 1 from public.mb_team_members m where m.member_id=auth.uid() and m.enabled and m.owner_id=user_id));
create policy verified_actor on public.millebox_versions as restrictive for insert to authenticated
 with check(actor_id=auth.uid() and actor_id is not null);
create function public.mb_team_roster() returns table(member_id uuid,access_level text)
language sql stable security definer set search_path='' as $$
 select x.member_id,x.access_level from public.mb_team_members x
 where x.enabled and (x.owner_id=auth.uid() or exists(
 select 1 from public.mb_team_members m where m.member_id=auth.uid()
 and m.enabled and m.access_level='admin' and m.owner_id=x.owner_id))
$$;
revoke all on function public.mb_team_roster() from public,anon;
grant execute on function public.mb_team_roster() to authenticated;
commit;
