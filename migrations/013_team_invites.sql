begin;
set local lock_timeout='3s';
create table mb_saas.invites(
 id uuid primary key default gen_random_uuid(),
 company uuid not null references mb_saas.companies(id),
 email text not null check(length(email)<=254 and email ~ '^[a-z0-9._+-]+@[a-z0-9.-]+[.][a-z]+$'),
 access text not null check(access in ('editor','viewer')),
 expires timestamptz not null default now()+interval '7 days',
 unique(company,email)
);
alter table mb_saas.invites enable row level security;
revoke all on mb_saas.invites from public,anon,authenticated;

-- Um acesso manual também encerra o convite para a mesma pessoa.
create function mb_saas.close_invite() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from mb_saas.invites where company=new.company and email=(select lower(u.email) from auth.users u where u.id=new.member);
 return new;
end $$;
revoke all on function mb_saas.close_invite() from public,anon,authenticated;
create trigger close_invite after insert or update on mb_saas.members for each row execute function mb_saas.close_invite();

create function public.mb_invites(op text,params jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 who uuid:=auth.uid();
 me text;
 dest text:=lower(btrim(params->>'email'));
 org mb_saas.companies;
 inv mb_saas.invites;
begin
 select lower(email) into me from auth.users where id=who and email_confirmed_at is not null;
 if me is null then raise insufficient_privilege; end if;
 if op='inbox' then
 return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',c.name,'access',i.access,'expires',i.expires)),'[]')
 from mb_saas.invites i join mb_saas.companies c on c.id=i.company where i.email=me and i.expires>now());
 end if;
 if op in ('create','list') then
 select * into org from mb_saas.companies where id=(params->>'company')::uuid and owner_id=who for update;
 if not found then raise insufficient_privilege;end if;
 if op='list' then
 return (select coalesce(jsonb_agg(to_jsonb(i)),'[]') from mb_saas.invites i where i.company=org.id and expires>now());
 end if;
 delete from mb_saas.invites where company=org.id and expires<=now();
 if dest=me or (select count(*) from mb_saas.invites where company=org.id)>=10
 or exists(select from mb_saas.members m join auth.users u on u.id=m.member where company=org.id and lower(u.email)=dest)
 then raise insufficient_privilege; end if;
 insert into mb_saas.invites(company,email,access) values(org.id,dest,params->>'access') returning * into inv;
 elsif op in ('accept','decline','cancel') then
 select c.* into org from mb_saas.companies c join mb_saas.invites i on i.company=c.id
 where i.id=(params->>'id')::uuid and (case when op='cancel' then c.owner_id=who else i.email=me end) for update of c;
 if not found then raise insufficient_privilege;end if;
 delete from mb_saas.invites where id=(params->>'id')::uuid and company=org.id and expires>clock_timestamp() returning * into inv;
 if not found then raise insufficient_privilege;end if;
 if op='accept' then
 if who=org.owner_id or (select count(*) from mb_saas.members where company=org.id)>=10 then raise insufficient_privilege;end if;
 insert into mb_saas.members(company,member,access) values(org.id,who,inv.access);
 end if;
 else raise insufficient_privilege;
 end if;
 insert into mb_saas.events(company,actor,action,target) values(org.id,who,'invite_'||op,inv.id);
 return jsonb_build_object('id',inv.id);
end $$;
revoke all on function public.mb_invites(text,jsonb) from public,anon;
grant execute on function public.mb_invites(text,jsonb) to authenticated;
commit;
