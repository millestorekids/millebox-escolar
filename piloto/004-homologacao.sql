-- 004 • SOMENTE HOMOLOGAÇÃO. Não executar a 004 de produção junto.
do $instalar$
declare etapa text:='pré-requisitos';
begin
 perform set_config('lock_timeout','3s',true);
 if to_regclass('millebox_portal.managers') is null or to_regprocedure('millebox_portal.consume(text,integer,integer)') is null
 or to_regprocedure('millebox_portal.peer()') is null then raise exception 'Confira a instalação da V2.2'; end if;
 if (select count(*) from millebox_portal.managers)<>1 then raise exception 'Necessário identificar o operador único';end if;
 if to_regclass('millebox_portal.piloto23_inbox') is not null or to_regclass('millebox_portal.piloto23_leads') is not null then
 raise exception 'Piloto já instalado. Não repetir a migração';end if;
 etapa:='tabelas e funções privadas do piloto';
 execute $ddl$

create table millebox_portal.piloto23_inbox (
 codigo_hash bytea not null, expira timestamptz not null, singleton boolean primary key default true check(singleton),
 owner_id uuid not null references millebox_portal.managers(user_id)
);
create table millebox_portal.piloto23_leads (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references millebox_portal.managers(user_id),
 created_at timestamptz not null default now(),
 consent_version text not null default '2026-12-14',
 contact jsonb not null,
 mime text not null,
 content bytea not null,
 checksum bytea not null,
 duplicate boolean not null,
 status int not null default 0 check(status between 0 and 8),
 revision integer not null default 1,
 attempts int not null default 0,
 quote_digest bytea unique,
 quote jsonb,
 valid_until timestamptz
);
create index piloto23_leads_owner on millebox_portal.piloto23_leads(owner_id,created_at desc);
create index piloto23_leads_hash on millebox_portal.piloto23_leads(checksum);
alter table millebox_portal.piloto23_inbox enable row level security;
alter table millebox_portal.piloto23_leads enable row level security;
revoke all on millebox_portal.piloto23_inbox,millebox_portal.piloto23_leads from public,anon,authenticated;

create function public.piloto23_mb_submit_list(person jsonb, file_type text, encoded text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 manager uuid; bytes bytea; h bytea; k text; possible_duplicate boolean;
begin
 if not exists(select 1 from millebox_portal.piloto23_inbox
   where expira>clock_timestamp() and codigo_hash=sha256(convert_to(person->>'codigo','UTF8'))) then
   return '{"error":"codigo"}'; end if;
 person:=person-'codigo';
 if not millebox_portal.consume('piloto23:lead:global',100,86400) or not millebox_portal.consume('piloto23:lead:'||millebox_portal.peer(),5,3600)
 then return '{"error":"limit"}'; end if;
 select owner_id into manager from millebox_portal.piloto23_inbox;
 if manager is null then return '{"error":"disabled"}'; end if;
 if jsonb_typeof(person) is distinct from 'object' or octet_length(person::text)>8192
 or person-array['name','whatsapp','email','school','city','grade','notes','mode','consent']<>'{}'
 or person->'consent' is distinct from 'true'::jsonb then return '{"error":"invalid"}';end if;
 foreach k in array array['name','whatsapp','email','school','city','grade','notes','mode'] loop
 if jsonb_typeof(person->k) is distinct from 'string' or length(person->>k)>(case when k='notes' then 1500 else 200 end)
 or (k not in ('email','notes') and btrim(person->>k)='') then return '{"error":"invalid"}';end if;
 end loop;
 if person->>'whatsapp' !~ '^(55)?[1-9][0-9]{9,10}$'
 or (person->>'email'<>'' and person->>'email' !~ '^[^ @]+@[^ @]+[.][^ @]+$')
 or person->>'mode' not in ('Entrega','Retirada')
 or encoded is null or octet_length(encoded)>5592408 or file_type is null
 then return '{"error":"invalid"}';end if;
 begin bytes:=decode(encoded,'base64');exception when others then return '{"error":"file"}';end;
 if octet_length(bytes) not between 16 and 4194304 or not (
 (file_type='application/pdf' and substring(bytes from 1 for 5)=decode('255044462d','hex')) or
 (file_type='image/png' and substring(bytes from 1 for 8)=decode('89504e470d0a1a0a','hex')) or
 (file_type='image/jpeg' and substring(bytes from 1 for 3)=decode('ffd8ff','hex')))
 then return '{"error":"file"}';end if;
 h:=sha256(bytes);
 perform pg_advisory_xact_lock(hashtext(encode(h,'hex')));
 select exists(select 1 from millebox_portal.piloto23_leads where checksum=h or
 (lower(contact->>'school')=lower(person->>'school') and lower(contact->>'grade')=lower(person->>'grade')
 and lower(contact->>'city')=lower(person->>'city') and created_at>now()-interval '120 days')) into possible_duplicate;
 if not exists(select 1 from millebox_portal.piloto23_leads where checksum=h and contact=person and created_at>now()-interval '24 hours') then
 insert into millebox_portal.piloto23_leads(owner_id,contact,mime,content,checksum,duplicate)
 values(manager,person,file_type,bytes,h,possible_duplicate);
 end if;
 return '{"received":true}';
end $$;

create function public.piloto23_mb_manage_lists(action text, lead uuid default null, expected integer default null,
 next_status integer default null, fingerprint text default null, proposal jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r millebox_portal.piloto23_leads; result jsonb; actor uuid:=auth.uid(); line jsonb;
begin
 if not exists(select 1 from millebox_portal.managers where user_id=actor) then raise exception 'Sem permissão' using errcode='42501';end if;
 if action='list' then
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'created',created_at,'contact',contact,'duplicate',duplicate,
 'status',status,'revision',revision,'mime',mime,'attempts',attempts,'valid_until',valid_until) order by created_at desc),'[]')
 into result from millebox_portal.piloto23_leads where owner_id=actor;
 return result;
 end if;
 select * into r from millebox_portal.piloto23_leads where owner_id=actor and id=lead for update;
 if not found or expected is distinct from r.revision then return '{"error":"stale"}';end if;
 if action in ('file','interpret') then
 if not millebox_portal.consume('piloto23:read:'||actor,60,3600) then return '{"error":"limit"}';end if;
 if action='interpret' then
 if r.status>2 or r.attempts>=3 or not millebox_portal.consume('piloto23:interpret:'||actor,40,86400)
 then return '{"error":"limit"}';end if;
 update millebox_portal.piloto23_leads set attempts=attempts+1,revision=revision+1,status=1 where id=lead returning * into r;
 end if;
 return jsonb_build_object('mime',r.mime,'data',replace(encode(r.content,'base64'),E'\n',''),'revision',r.revision);
 elsif action='status' and next_status between 0 and 8 then
 update millebox_portal.piloto23_leads set status=next_status,revision=revision+1,
 quote_digest=case when next_status between 4 and 7 then quote_digest else null end where id=lead returning * into r;
 elsif action='quote' then
 if r.status not between 3 and 5 or fingerprint is null or fingerprint !~ '^[0-9a-f]{64}$'
 or jsonb_typeof(proposal->'total') is distinct from 'number' or proposal->>'total' !~ '^[0-9]{1,13}$'
 or jsonb_typeof(proposal->'lines') is distinct from 'array' or jsonb_array_length(proposal->'lines') not between 1 and 500
 or octet_length(proposal::text)>262144 then return '{"error":"invalid"}'; end if;
 for line in select value from jsonb_array_elements(proposal->'lines') loop
 if jsonb_typeof(line) is distinct from 'object' or line-array['name','qty']<>'{}'
 or jsonb_typeof(line->'name') is distinct from 'string' or length(line->>'name') not between 1 and 500
 or jsonb_typeof(line->'qty') is distinct from 'number' or line->>'qty' !~ '^[1-9][0-9]{0,6}$'
 then return '{"error":"invalid"}';end if;
 end loop;
 update millebox_portal.piloto23_leads set quote_digest=decode(fingerprint,'hex'),status=4,revision=revision+1,
 valid_until=now()+interval '7 days',quote=jsonb_build_object('lines',proposal->'lines','total',proposal->'total')
 where id=lead returning * into r;
 else return '{"error":"invalid"}';end if;
 return jsonb_build_object('revision',r.revision,'status',r.status,'valid_until',r.valid_until);
end $$;

create function public.piloto23_mb_view_estimate(secret text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not millebox_portal.consume('piloto23:estimate:global',1200,60) or not millebox_portal.consume('piloto23:estimate:'||millebox_portal.peer(),30,60)
 then return '{"error":"limit"}';end if;
 if secret ~ '^[0-9a-f]{64}$' then
 select quote||jsonb_build_object('valid_until',valid_until) into result from millebox_portal.piloto23_leads
 where quote_digest=sha256(convert_to(secret,'UTF8')) and valid_until>now() and status between 4 and 7;
 end if;
 return coalesce(result,'{"error":"invalid"}'::jsonb);
end $$;
revoke all on function public.piloto23_mb_submit_list(jsonb,text,text),public.piloto23_mb_manage_lists(text,uuid,integer,integer,text,jsonb),public.piloto23_mb_view_estimate(text) from public,anon,authenticated;
grant execute on function public.piloto23_mb_submit_list(jsonb,text,text),public.piloto23_mb_view_estimate(text) to anon;
grant execute on function public.piloto23_mb_manage_lists(text,uuid,integer,integer,text,jsonb) to authenticated;

$ddl$;
 etapa:='destinatário';
 insert into millebox_portal.piloto23_inbox(owner_id,codigo_hash,expira)
 select user_id,sha256(convert_to(gen_random_uuid()::text,'UTF8')),now() from millebox_portal.managers;
exception when others then
 raise exception 'Piloto 004 [%] % %',etapa,sqlstate,sqlerrm;
end $instalar$;
select count(*) as operadores_piloto from millebox_portal.piloto23_inbox;
