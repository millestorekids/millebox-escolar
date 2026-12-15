-- Aplicar uma vez após 002. Ativar MB_SCHOOL_RELEASE somente após homologação.
begin;
create table millebox_portal.school_invitations(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references millebox_portal.managers(user_id),
 school text not null check(length(school) between 1 and 100),
 title text not null check(length(trim(title)) between 1 and 160),
 fingerprint text unique not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 expires timestamptz not null default now()+interval '7 days',
 revoked boolean not null default false,
 submission jsonb,
 created timestamptz not null default now()
);
alter table millebox_portal.school_invitations enable row level security;
revoke all on millebox_portal.school_invitations from public,anon,authenticated;
create function public.mb_school_admin(op text,sid text,params jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if not exists(select from millebox_portal.managers where user_id=actor) then raise insufficient_privilege; end if;
 if op='create' then
   insert into millebox_portal.school_invitations(owner_id,school,title,fingerprint)
   values(actor,sid,params->>'title',params->>'fingerprint');
 elsif op='revoke' then
   update millebox_portal.school_invitations set revoked=true where owner_id=actor and school=sid
    and id=(params->>'id')::uuid and submission is null;
 elsif op='list' then
   return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'expires',expires,'revoked',revoked,'submission',submission) order by created desc),'[]')
     from millebox_portal.school_invitations where owner_id=actor and school=sid);
 else raise invalid_parameter_value;
 end if;
 return '{"ok":true}';
end $$;
create function public.mb_school_submit(secret text,doc jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare inv millebox_portal.school_invitations; item jsonb;
begin
 if secret is null or secret !~ '^[a-f0-9]{64}$' then return null; end if;
 select * into inv from millebox_portal.school_invitations where
 fingerprint=encode(sha256(convert_to(secret,'UTF8')),'hex') and not revoked
 and submission is null and expires>clock_timestamp() for update;
 if not found then return null; end if;
 if doc is null then return jsonb_build_object('title',inv.title); end if;
 if octet_length(doc::text)>250000 or jsonb_typeof(doc)<>'object'
 or doc-array['grade','year','group','items']<>'{}'
 or jsonb_typeof(doc->'grade') is distinct from 'string' or length(trim(doc->>'grade')) not between 1 and 80
 or jsonb_typeof(doc->'group') is distinct from 'string' or length(doc->>'group')>40
 or jsonb_typeof(doc->'year') is distinct from 'string' or doc->>'year' !~ '^20[0-9]{2}$'
 or jsonb_typeof(doc->'items') is distinct from 'array' or jsonb_array_length(doc->'items') not between 1 and 500 then return null; end if;
 for item in select value from jsonb_array_elements(doc->'items') loop
   if jsonb_typeof(item)<>'object' or item-array['name','qty']<>'{}'
   or jsonb_typeof(item->'name') is distinct from 'string' or length(trim(item->>'name')) not between 1 and 240
   or jsonb_typeof(item->'qty') is distinct from 'number' or item->>'qty' !~ '^[1-9][0-9]{0,3}$' then return null; end if;
 end loop;
 update millebox_portal.school_invitations set submission=doc where id=inv.id;
 return '{"ok":true}';
end $$;
revoke all on function public.mb_school_admin(text,text,jsonb), public.mb_school_submit(text,jsonb) from public,anon,authenticated;
grant execute on function public.mb_school_admin(text,text,jsonb) to authenticated;
grant execute on function public.mb_school_submit(text,jsonb) to anon;
commit;
