-- Executar uma vez após 004 definitiva, em projeto de testes primeiro.
begin;
set local lock_timeout='3s';
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mb-products','mb-products',false,400000,array['image/jpeg']);
create policy mb_products_read on storage.objects for select to authenticated
 using(bucket_id='mb-products' and split_part(name,'/',1)=auth.uid()::text);
create policy mb_products_add on storage.objects for insert to authenticated
 with check(bucket_id='mb-products' and split_part(name,'/',1)=auth.uid()::text
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');

create table millebox_portal.choice_photos(
 owner_id uuid references auth.users, photo uuid, preview text not null
 check(length(preview) between 31 and 120000 and preview ~ '^data:image/jpeg;base64,/9j/[a-zA-Z0-9+/=]+$'),
 primary key(owner_id,photo));
create table millebox_portal.choice_orders(
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users,
 fingerprint bytea unique not null, created_at timestamptz not null default now(), expires_at timestamptz not null,
 revoked_at timestamptz, opened_at timestamptz, accepted_at timestamptz, snapshot jsonb not null,
 response jsonb, status int not null default 1 check(status between 1 and 6));
create index choice_owner on millebox_portal.choice_orders(owner_id,created_at desc);
create table millebox_portal.choice_proposals(request_id uuid primary key references millebox_portal.requests, proposals jsonb not null);
alter table millebox_portal.choice_photos enable row level security;
alter table millebox_portal.choice_orders enable row level security;
alter table millebox_portal.choice_proposals enable row level security;
revoke all on millebox_portal.choice_photos,millebox_portal.choice_orders,millebox_portal.choice_proposals from public,anon,authenticated;

-- Somente quantidades vêm do responsável. Custos, condições e preços são congelados.
create function millebox_portal.choice_total(doc jsonb, picks jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare line jsonb; opt jsonb; sel jsonb; n int:=0; j int; q int; units int;
 sums jsonb:='{}'; k text; subtotal numeric; goods numeric:=0; extra numeric:=(doc->>'extra')::numeric;
 policy jsonb; sale numeric; base numeric:=0;
begin
 if jsonb_typeof(doc->'lines') is distinct from 'array' or jsonb_array_length(doc->'lines') not between 1 and 500
 or jsonb_typeof(picks) is distinct from 'array' or jsonb_array_length(picks)<>jsonb_array_length(doc->'lines')
 or extra is null or extra<0 or coalesce(doc->>'margin','') !~ '^[0-9]{1,4}([.][0-9]{1,4})?$'
 then raise exception 'Documento inválido'; end if;
 for line in select value from jsonb_array_elements(doc->'lines') loop
  sel:=picks->n; n:=n+1; j:=0; units:=0;
  if coalesce(line->>'qty','') !~ '^[1-9][0-9]{0,6}$' or jsonb_typeof(sel)<>'array'
   or jsonb_typeof(line->'options') is distinct from 'array'
   or jsonb_array_length(sel)<>jsonb_array_length(line->'options') then raise exception 'Linha inválida';end if;
  for opt in select value from jsonb_array_elements(line->'options') loop
   if jsonb_typeof(sel->j)<>'number' or sel->>j !~ '^[0-9]{1,7}$'
    or coalesce(opt->>'cost','') !~ '^[1-9][0-9]{0,9}$'
    or (opt->>'sale')::numeric is distinct from round((opt->>'cost')::numeric*(1+(doc->>'margin')::numeric/100))
    then raise exception 'Opção inválida';end if;
   q:=(sel->>j)::int; j:=j+1; units:=units+q;
   if q=0 then continue;end if;
   k:=opt->>'vendor';
   if k is null or not (doc->'vendors' ? k) then raise exception 'Fornecedor inválido';end if;
   base:=base+q*(opt->>'sale')::numeric;
   sums:=sums||jsonb_build_object(k,coalesce((sums->>k)::numeric,0)+q*(opt->>'cost')::numeric);
  end loop;
  if units<>(line->>'qty')::int then raise exception 'Quantidade inválida';end if;
 end loop;
 for k,subtotal in select key,value::numeric from jsonb_each_text(sums) loop
  policy:=doc->'vendors'->k;
  if subtotal<(policy->>'minimum')::numeric then raise exception 'Mínimo não atingido';end if;
  if subtotal>=(policy->>'threshold')::numeric then subtotal:=subtotal-round(subtotal*(policy->>'discount')::numeric/100);end if;
  goods:=goods+subtotal;
  extra:=extra+(policy->>'freight')::numeric;
 end loop;
 sale:=goods+extra+round(goods*(doc->>'margin')::numeric/100)+(doc->>'fixed')::numeric-(doc->>'discount')::numeric;
 if sale is null or sale<=0 or sale>9007199254740991 or sale<>round(sale) then raise exception 'Total inválido';end if;
 return jsonb_build_object('cost',goods+extra,'sale',sale,'adjust',sale-base);
end $$;

create function public.mb_choices_admin(op text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb; doc jsonb; days int; rec millebox_portal.choice_orders;
begin
 if not exists(select 1 from millebox_portal.managers where user_id=actor) then raise exception 'Acesso negado';end if;
 if op='photo' then
  insert into millebox_portal.choice_photos values(actor,(payload->>'id')::uuid,payload->>'image') on conflict do nothing;
  return 'true';
 elsif op='proposals' then
  select coalesce(jsonb_agg(jsonb_build_object('request',r.id,'supplier',r.supplier_id,'items',r.items,'created',r.answered_at,'valid',r.terms->>'valid','proposals',v.proposals)),'[]') into result
  from millebox_portal.choice_proposals v join millebox_portal.requests r on r.id=v.request_id
  where r.owner_id=actor and r.list_id=payload->>'list' and r.answer is not null;
  return result;
 elsif op='issue' then
  doc:=payload->'doc';days:=(payload->>'days')::int;
  if days is null or days not between 1 and 30 or coalesce(payload->>'hash','') !~ '^[0-9a-f]{64}$'
   or octet_length(doc::text)>2000000 then raise exception 'Link inválido';end if;
  if (millebox_portal.choice_total(doc,doc->'initial')->'sale') is distinct from doc->'sale' then raise exception 'Total inicial divergente';end if;
  if exists(select 1 from jsonb_array_elements(doc->'lines') l cross join lateral jsonb_array_elements(l->'options') o
    cross join lateral jsonb_array_elements_text(o->'photos') f(id)
    where not exists(select 1 from millebox_portal.choice_photos where owner_id=actor and photo=f.id::uuid))
    then raise exception 'Foto pendente';end if;
  insert into millebox_portal.choice_orders(owner_id,fingerprint,snapshot,expires_at)
   values(actor,decode(payload->>'hash','hex'),doc,now()+make_interval(days=>days)) returning to_jsonb(choice_orders)-'fingerprint' into result;
  return result;
 elsif op='list' then
  select coalesce(jsonb_agg(to_jsonb(o)-'fingerprint' order by created_at desc),'[]') into result from millebox_portal.choice_orders o where owner_id=actor;
  return result;
 end if;
 select * into strict rec from millebox_portal.choice_orders where owner_id=actor and id=(payload->>'id')::uuid for update;
 if op='revoke' and rec.revoked_at is null then
  update millebox_portal.choice_orders set revoked_at=now() where id=rec.id;
 elsif op='advance' and rec.status between 3 and 5 and rec.status=(payload->>'status')::int then
  update millebox_portal.choice_orders set status=status+1 where id=rec.id;
 else raise exception 'Etapa inválida';end if;
 return 'true';
end $$;

create function public.mb_choices(secret text, op text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare rec millebox_portal.choice_orders; doc jsonb; result jsonb; totals jsonb; stamp timestamptz; pic text;
begin
 if not millebox_portal.consume('choices:'||millebox_portal.peer(),600,60)
 or secret is null or secret !~ '^[0-9a-f]{64}$' or octet_length(payload::text)>500000 then return '{"error":"invalid"}';end if;
 select * into rec from millebox_portal.choice_orders where fingerprint=sha256(convert_to(secret,'UTF8'))
 and revoked_at is null and expires_at>now() for update;
 if not found then return '{"error":"invalid"}';end if;
 doc:=rec.snapshot;
 if rec.accepted_at is not null then return jsonb_build_object('accepted',rec.accepted_at,'sale',rec.response->'sale');end if;
 if op='photo' then
  if exists(select 1 from jsonb_array_elements(doc->'lines') l cross join lateral jsonb_array_elements(l->'options') o
    where o->'photos' ? (payload->>'id')) then
   select preview into pic from millebox_portal.choice_photos where owner_id=rec.owner_id and photo=(payload->>'id')::uuid;
  end if;
  return jsonb_build_object('photo',pic);
 elsif op='open' then
  if rec.status=1 then update millebox_portal.choice_orders set status=2,opened_at=now() where id=rec.id;end if;
  select jsonb_agg(jsonb_build_object('name',l->>'name','qty',l->'qty','options',
    (select jsonb_agg(jsonb_build_object('name',o->>'name','sale',o->'sale','photos',o->'photos') order by j)
     from jsonb_array_elements(l->'options') with ordinality v(o,j))) order by n)
  into result from jsonb_array_elements(doc->'lines') with ordinality x(l,n);
  return jsonb_build_object('id',rec.id,'school',doc->>'school','group',doc->>'group','lines',result,'expires',rec.expires_at);
 elsif op in ('price','accept') then
  if jsonb_typeof(payload) is distinct from 'object' or (payload?'note' and jsonb_typeof(payload->'note')<>'string') or payload-array['picks','note','expected']<>'{}' or length(coalesce(payload->>'note',''))>1000 then raise exception 'Dados inválidos';end if;
  totals:=millebox_portal.choice_total(doc,payload->'picks');
  if op='price' then return totals-'cost';end if;
  if payload->'expected' is distinct from totals->'sale' then raise exception 'Confira total';end if;
  stamp:=clock_timestamp();
  update millebox_portal.choice_orders set accepted_at=stamp,status=3,response=totals||jsonb_build_object('picks',payload->'picks','note',payload->>'note') where id=rec.id;
  return jsonb_build_object('accepted',stamp,'sale',totals->'sale');
 end if;
 return '{"error":"invalid"}';
end $$;

create function public.mb_supplier_options(secret text,offers jsonb,conditions jsonb,proposals jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; r millebox_portal.requests; v jsonb; pic text;
begin
 if not millebox_portal.consume('proposals:'||millebox_portal.peer(),60,60) or secret is null or secret !~ '^[0-9a-f]{64}$' or jsonb_typeof(proposals) is distinct from 'array'
  or octet_length(proposals::text)>4000000 then raise exception 'Propostas inválidas';end if;
 select * into r from millebox_portal.requests where digest=sha256(convert_to(secret,'UTF8')) and revoked_at is null and expires_at>now() for update;
 if not found or r.answer is not null then return '{"error":"invalid"}';end if;
 for v in select value from jsonb_array_elements(proposals) loop
  if jsonb_typeof(v)<>'object' or v-array['index','name','cost','available','photos','brand','model','color','theme']<>'{}'
    or exists(select 1 from jsonb_each(v) where key in ('name','brand','model','color','theme') and (jsonb_typeof(value)<>'string' or length(value::text)>310))
    or jsonb_typeof(v->'index') is distinct from 'number' or jsonb_typeof(v->'cost') is distinct from 'number'
    or not (v ?& array['index','name','cost','available','photos','brand','model','color','theme'])
    or v->>'index' !~ '^[0-9]{1,3}$' or (v->>'index')::int>=jsonb_array_length(r.items)
    or coalesce(v->>'cost','') !~ '^[1-9][0-9]{0,8}$' or length(trim(coalesce(v->>'name',''))) not between 1 and 150
    or jsonb_typeof(v->'photos')<>'array' or jsonb_array_length(v->'photos')>3
    or jsonb_typeof(v->'available')<>'boolean' then raise exception 'Variação inválida';end if;
  for pic in select jsonb_array_elements_text(v->'photos') loop
    if pic is null or length(pic)>120000 or pic !~ '^data:image/jpeg;base64,/9j/[a-zA-Z0-9+/=]+$' then raise exception 'Imagem inválida';end if;
  end loop;
 end loop;
 result:=public.mb_supplier_quote(secret,offers,conditions,false);
 if result->>'answered'='true' then insert into millebox_portal.choice_proposals values(r.id,proposals);end if;
 return result;
end $$;
revoke all on function public.mb_choices_admin(text,jsonb),public.mb_choices(text,text,jsonb),public.mb_supplier_options(text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.mb_choices_admin(text,jsonb) to authenticated;
grant execute on function public.mb_choices(text,text,jsonb),public.mb_supplier_options(text,jsonb,jsonb,jsonb) to anon;
commit;
