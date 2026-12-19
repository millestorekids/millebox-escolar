-- Piloto V4.0. Nenhuma alteração nas bases, gestores ou políticas anteriores.
begin;
set local lock_timeout='3s';
do $$begin
 if not exists(select 1 from millebox_portal.managers) then raise exception 'Sem gestores na 002';end if;
end $$;
create schema mb_saas;
revoke all on schema mb_saas from public,anon,authenticated;
create table mb_saas.companies(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id),
 name text not null check(length(btrim(name)) between 1 and 80),
 created_at timestamptz not null default now(),
 revision bigint not null default 0, payload jsonb);
create unique index company_name_per_owner on mb_saas.companies(owner_id,lower(btrim(name)));
create table mb_saas.members(
 company uuid references mb_saas.companies(id) not null,
 member uuid references auth.users(id) not null,
 access text not null check(access in ('editor','viewer')),
 primary key(company,member));
create table mb_saas.events(
 id bigint generated always as identity primary key,
 company uuid not null references mb_saas.companies(id),
 actor uuid not null references auth.users(id), action text not null,
 target uuid, stamp timestamptz not null default now());
alter table mb_saas.companies enable row level security;
alter table mb_saas.members enable row level security;
alter table mb_saas.events enable row level security;
revoke all on all tables in schema mb_saas from public,anon,authenticated;
create function public.mb_workspace(op text, params jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); c mb_saas.companies; target uuid; level_name text;
 label text:=btrim(params->>'name'); result jsonb; doc jsonb:=params->'payload';
begin
 if actor is null then raise insufficient_privilege;end if;
 if op='capabilities' then
 return jsonb_build_object('version',10,'create',exists(select from millebox_portal.managers where user_id=actor));
 end if;
 if op='list' then
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'revision',x.revision,
 'role',case when x.owner_id=actor then 'owner' else m.access end,
 'lists',coalesce(jsonb_array_length(x.payload->'lists'),0),
 'suppliers',coalesce(jsonb_array_length(x.payload->'suppliers'),0),
 'deals',coalesce(jsonb_array_length(x.payload->'deals'),0)) order by x.created_at),'[]'::jsonb)
 into result from mb_saas.companies x left join mb_saas.members m on m.company=x.id and m.member=actor
 where x.owner_id=actor or m.member=actor;
 return result;
 elsif op='create' then
 if not exists(select from millebox_portal.managers where user_id=actor) then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtext(actor::text));
 if (select count(*) from mb_saas.companies where owner_id=actor)>=5 then raise exception 'Limite do piloto';end if;
 insert into mb_saas.companies(owner_id,name) values(actor,label) returning * into c;
 else
 select * into c from mb_saas.companies where id=(params->>'id')::uuid for update;
 if not found then raise insufficient_privilege;end if;
 if actor=c.owner_id then level_name:='owner';
 else select access into level_name from mb_saas.members where company=c.id and member=actor;
 end if;
 if level_name is null then raise insufficient_privilege;end if;
 if op in ('read','publish') and level_name in ('owner','editor') then
 if op='read' then return jsonb_build_object('revision',c.revision,'payload',c.payload,'name',c.name,'role',level_name);end if;
 if (params->>'revision')::bigint is distinct from c.revision then raise exception 'Revisão desatualizada' using errcode='40001';end if;
 if jsonb_typeof(doc) is distinct from 'object' or doc->'version' is distinct from '2'::jsonb
 or octet_length(doc::text)>4000000 or exists(select from unnest(array['lists','suppliers','schools','clients','deals','events','history']) k where jsonb_typeof(doc->k) is distinct from 'array')
 or jsonb_typeof(doc->'positions') is distinct from 'object' then raise exception 'Dados inválidos';end if;
 update mb_saas.companies set revision=revision+1,payload=doc where id=c.id returning * into c;
 elsif level_name='owner' then
 if op='team' then return jsonb_build_object('members',coalesce((select jsonb_agg(jsonb_build_object('member',member,'access',access)) from mb_saas.members where company=c.id),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id desc) from (select id,action,h.actor,h.target,stamp from mb_saas.events h where company=c.id order by id desc limit 30)e),'[]'::jsonb));end if;
 if op='rename' then update mb_saas.companies set name=label where id=c.id returning * into c;
 elsif op in ('grant','remove') then
 target:=(params->>'member')::uuid;
 if target is null or target=actor then raise insufficient_privilege;end if;
 if op='remove' then delete from mb_saas.members where company=c.id and member=target;
 else
 if not exists(select from mb_saas.members where company=c.id and member=target) and (select count(*) from mb_saas.members where company=c.id)>=10 then raise exception 'Limite de membros';end if;
 insert into mb_saas.members(company,member,access) values(c.id,target,params->>'access')
 on conflict(company,member) do update set access=excluded.access;
 end if;
 else raise insufficient_privilege;end if;
 else raise insufficient_privilege;end if;
 end if;
 insert into mb_saas.events(company,actor,action,target) values(c.id,actor,case when op='grant' then 'grant_'||(params->>'access') else op end,target);
 return jsonb_build_object('id',c.id,'revision',c.revision);
end $$;
revoke all on function public.mb_workspace(text,jsonb) from public,anon;
grant execute on function public.mb_workspace(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
select 'INSTALADA' as estado_010,count(*) as gestores from millebox_portal.managers;
