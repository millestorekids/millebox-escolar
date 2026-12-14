begin;
alter table millebox_portal.requests
 add column shop text, add column label text, add column opened_at timestamptz,
 add column started_at timestamptz, add column terms jsonb;
create table millebox_portal.limits (
 bucket text primary key, starts timestamptz not null, hits int not null
);
alter table millebox_portal.limits enable row level security;
revoke all on millebox_portal.limits from public,anon,authenticated;
create function millebox_portal.consume(scope text, maximum integer, seconds integer)
returns boolean language plpgsql set search_path='' as $$
declare n integer;
begin
 insert into millebox_portal.limits as q values(scope,clock_timestamp(),1)
 on conflict(bucket) do update set
 hits=case when q.starts+make_interval(secs=>seconds)<=clock_timestamp() then 1 else least(maximum+1,q.hits+1) end,
 starts=case when q.starts+make_interval(secs=>seconds)<=clock_timestamp() then clock_timestamp() else q.starts end
 returning hits into n;
 return n<=maximum;
end $$;
create function millebox_portal.peer() returns text language sql stable set search_path='' as $$
 select encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'cf-connecting-ip',
 split_part(nullif(current_setting('request.headers',true),'')::jsonb->>'x-forwarded-for',',',1),'local'),'UTF8')),'hex')
$$;
alter function public.mb_admin_requests(text,text,text,uuid,text,jsonb,integer) set schema millebox_portal;
alter function public.mb_supplier_quote(text,jsonb) set schema millebox_portal;
revoke all on all functions in schema millebox_portal from public,anon,authenticated;

create function public.mb_admin_requests(action text, school_list text, supplier text,
 request_id uuid default null, fingerprint text default null, materials jsonb default null,
 days integer default 7, shop_name text default null, list_label text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare res jsonb;
begin
 if not exists(select 1 from millebox_portal.managers where user_id=auth.uid()) then
 raise exception 'Sem permissão' using errcode='42501';end if;
 if action='inbox' then
 select coalesce(jsonb_agg(to_jsonb(r)-'digest'-'owner_id' order by answered_at desc),'[]'::jsonb) into res
 from millebox_portal.requests r where owner_id=auth.uid() and answered_at is not null;
 return res;
 end if;
 if action='create' and not millebox_portal.consume('issue:'||auth.uid(),100,3600) then return '{"error":"limit"}'; end if;
 res:=millebox_portal.mb_admin_requests(action,school_list,supplier,request_id,fingerprint,materials,days);
 if action='create' then
 update millebox_portal.requests set shop=left(shop_name,150),label=left(list_label,150) where id=(res->>'id')::uuid;
 end if;
 return res;
end $$;

create function public.mb_supplier_quote(secret text,offers jsonb default null,
 conditions jsonb default null, started boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r millebox_portal.requests; line jsonb; result jsonb; answered int:=0;
begin
 if not millebox_portal.consume('all:supplier',1500,60) or not millebox_portal.consume('supplier:'||millebox_portal.peer(),120,60) then return '{"error":"limit"}'; end if;
 if secret is null or secret !~ '^[0-9a-f]{64}$' then return '{"error":"invalid"}';end if;
 select * into r from millebox_portal.requests where digest=sha256(convert_to(secret,'UTF8'))
 and revoked_at is null and expires_at>clock_timestamp() for update;
 if not found then return '{"error":"invalid"}'; end if;
 if not millebox_portal.consume('link:'||r.id,30,60) then return '{"error":"limit"}';end if;
 if r.answered_at is not null then
 if offers is not null and (offers<>r.answer or conditions is distinct from r.terms) then return '{"error":"closed"}'; end if;
 return '{"answered":true}'; end if;
 update millebox_portal.requests set opened_at=coalesce(opened_at,now()),
 started_at=case when started or offers is not null then coalesce(started_at,now()) else started_at end where id=r.id;
 if offers is null then
 result:=millebox_portal.mb_supplier_quote(secret,null);
 return result||jsonb_build_object('shop',r.shop,'label',r.label);
 end if;
 if conditions is null then
 -- Compatibilidade com convites anteriores à 003.
 if r.shop is not null then return '{"error":"terms"}'; end if;
 return millebox_portal.mb_supplier_quote(secret,offers);
 end if;
 if jsonb_typeof(conditions)<>'object' or not (conditions ?& array['mode','freight','discount','valid','lead'])
 or conditions-array['mode','freight','discount','valid','lead']<>'{}'
 or conditions->>'mode' not in ('Entrega','Retirada') or conditions->>'mode' is null
 or jsonb_typeof(conditions->'lead')<>'string' or length(btrim(conditions->>'lead')) not between 1 and 100
 or jsonb_typeof(conditions->'freight')<>'number' or conditions->>'freight' !~ '^[0-9]{1,8}$'
 or (conditions->>'mode'='Retirada' and conditions->>'freight'<>'0')
 or jsonb_typeof(conditions->'discount')<>'number' or conditions->>'discount' !~ '^[0-9]{1,5}$'
 or (conditions->>'discount')::int>10000
 or jsonb_typeof(conditions->'valid')<>'string' or conditions->>'valid' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 or (conditions->>'valid')::date < (now() at time zone 'America/Sao_Paulo')::date
 then return '{"error":"terms"}';end if;
 if jsonb_typeof(offers)<>'array' or jsonb_array_length(offers)<>jsonb_array_length(r.items)
 or octet_length(offers::text)>524288 then return '{"error":"invalid"}';end if;
 for line in select value from jsonb_array_elements(offers) loop
 if line='null'::jsonb then continue; end if;
 if jsonb_typeof(line)<>'object' or not(line ?& array['brand','note','alternative','cents'])
 or line-array['brand','note','alternative','cents']<>'{}'
 or jsonb_typeof(line->'brand')<>'string' or length(line->>'brand')>120
 or jsonb_typeof(line->'note')<>'string' or length(line->>'note')>500
 or jsonb_typeof(line->'alternative')<>'string' or length(line->>'alternative')>300
 or (line->'cents'<>'null'::jsonb and (jsonb_typeof(line->'cents')<>'number' or line->>'cents' !~ '^[1-9][0-9]{0,8}$'))
 then return '{"error":"invalid"}'; end if;
 answered:=answered+1;
 end loop;
 if answered=0 then return '{"error":"empty"}';end if;
 update millebox_portal.requests set answered_at=clock_timestamp(),answer=offers,terms=conditions
 where id=r.id and expires_at>clock_timestamp() and answered_at is null and revoked_at is null;
 if not found then return '{"error":"invalid"}';end if;
 return '{"answered":true}';
end $$;
revoke all on function public.mb_admin_requests(text,text,text,uuid,text,jsonb,integer,text,text) from public,anon,authenticated;
grant execute on function public.mb_admin_requests(text,text,text,uuid,text,jsonb,integer,text,text) to authenticated;
revoke all on function public.mb_supplier_quote(text,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.mb_supplier_quote(text,jsonb,jsonb,boolean) to anon;
commit;
