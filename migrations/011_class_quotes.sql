-- V4.0.1. Executar uma vez após 005 e 009 definitiva.
begin;
set local lock_timeout='3s';
create table millebox_portal.class_links(
 fingerprint bytea primary key,
 template uuid unique not null references millebox_portal.choice_orders(id),
 private_token text not null
);
alter table millebox_portal.class_links enable row level security;
revoke all on millebox_portal.class_links from public,anon,authenticated;

create function public.mb_class_issue(payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 issued jsonb;
 doc jsonb:=(payload->'doc')-array['client','person','dealId','classId','student','contact'];
begin
 if not exists(select from millebox_portal.managers where user_id=auth.uid())
 or coalesce(payload->>'hash','') !~ '^[a-f0-9]{64}$'
 or coalesce(btrim(doc->>'school'),'')='' or coalesce(btrim(doc->>'group'),'')=''
 then raise insufficient_privilege;end if;
 issued:=public.mb_choices_admin('issue',jsonb_build_object(
 'doc',doc||'{"collective":true,"flexible":true,"person":"Turma"}'::jsonb,
 'days',payload->'days','hash',encode(sha256(convert_to(token,'UTF8')),'hex')));
 insert into millebox_portal.class_links values(decode(payload->>'hash','hex'),(issued->>'id')::uuid,token);
 return jsonb_build_object('id',issued->'id','expires_at',issued->'expires_at');
end $$;

create function public.mb_class_choices(secret text,op text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 link millebox_portal.class_links;
 src millebox_portal.choice_orders;
 totals jsonb; stamp timestamptz;
 adult text:=btrim(payload->>'adult'); student text:=btrim(payload->>'student');
 phone text:=payload->>'phone'; email text:=btrim(coalesce(payload->>'email',''));
 note text:=coalesce(payload->>'note','');
begin
 if coalesce(secret,'') !~ '^[a-f0-9]{64}$' or octet_length(payload::text)>500000
 or jsonb_typeof(payload) is distinct from 'object' then return '{"error":"invalid"}';end if;
 select * into link from millebox_portal.class_links where fingerprint=sha256(convert_to(secret,'UTF8'));
 if not found then return '{"error":"invalid"}';end if;
 if op in ('open','photo','price') then
 return public.mb_choices(link.private_token,op,payload);
 end if;
 if op is distinct from 'accept' or jsonb_typeof(payload->'adult') is distinct from 'string'
 or jsonb_typeof(payload->'student') is distinct from 'string'
 or jsonb_typeof(payload->'phone') is distinct from 'string'
 or (payload?'email' and jsonb_typeof(payload->'email') is distinct from 'string')
 or (payload?'note' and jsonb_typeof(payload->'note') is distinct from 'string')
 or not millebox_portal.consume('class:'||millebox_portal.peer(),60,60)
 or length(coalesce(adult,'')) not between 2 and 100 or length(coalesce(student,'')) not between 2 and 100
 or coalesce(phone,'') !~ '^[1-9]{2}9[0-9]{8}$' or length(note)>1000
 or length(email)>180 or (email<>'' and email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')
 or (adult||student||email) ~ '[<>[:cntrl:]]'
 then return '{"error":"invalid"}';end if;
 -- Serializa aprovações da mesma turma e o encerramento pelo gestor.
 select * into src from millebox_portal.choice_orders where id=link.template for update;
 if not found or src.revoked_at is not null or src.expires_at<=clock_timestamp()
 or src.accepted_at is not null then return '{"error":"invalid"}';end if;
 totals:=millebox_portal.choice_total(src.snapshot,payload->'picks');
 if totals->'sale' is distinct from payload->'expected' or (totals->>'sale')::bigint<=0
 then return '{"error":"invalid"}';end if;
 if exists(select from millebox_portal.choice_orders o where o.owner_id=src.owner_id
 and o.snapshot->>'classId'=src.id::text and o.snapshot->'contact'->>'phone'=phone
 and lower(regexp_replace(o.snapshot->>'student','[[:space:]]+',' ','g'))=lower(regexp_replace(student,'[[:space:]]+',' ','g')))
 then return '{"error":"invalid"}';end if;
 stamp:=clock_timestamp();
 insert into millebox_portal.choice_orders(owner_id,fingerprint,expires_at,accepted_at,snapshot,response,status)
 values(src.owner_id,sha256(convert_to(gen_random_uuid()::text,'UTF8')),src.expires_at,stamp,
 (src.snapshot-'collective')||jsonb_build_object('classId',src.id,'student',student,'person',adult,
 'contact',jsonb_build_object('phone',phone,'email',email)),
 totals||jsonb_build_object('picks',payload->'picks','note',note),3);
 return jsonb_build_object('accepted',stamp,'sale',totals->'sale');
end $$;
revoke all on function public.mb_class_issue(jsonb) from public,anon;
grant execute on function public.mb_class_issue(jsonb) to authenticated;
revoke all on function public.mb_class_choices(text,text,jsonb) from public;
grant execute on function public.mb_class_choices(text,text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'INSTALADA' as estado_011,count(*) as gestores from millebox_portal.managers;
