-- Apenas homologação V3.1.1. Não substitui as funções da operação.
begin;
set local lock_timeout='3s';
create table if not exists millebox_portal.pilot009_orders (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id), fingerprint bytea unique not null,
 created_at timestamptz not null default now(), expires_at timestamptz not null,
 revoked_at timestamptz, opened_at timestamptz, accepted_at timestamptz,
 snapshot jsonb not null, response jsonb, status int not null default 1
);
alter table millebox_portal.pilot009_orders enable row level security;
revoke all on millebox_portal.pilot009_orders from public,anon,authenticated;
create or replace function millebox_portal.pilot009_total(doc jsonb, picks jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare line jsonb; opt jsonb; sel jsonb; n int:=0; j int; q int; units bigint; flexible boolean:=coalesce(doc->'flexible'='true'::jsonb,false);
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
  if (not flexible and units<>(line->>'qty')::int) or (flexible and units>greatest(999,(line->>'qty')::int)) then raise exception 'Quantidade inválida';end if;
 end loop;
 if sums='{}'::jsonb then raise exception 'Selecione um material';end if;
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

create or replace function public.mb_pilot009(secret text, op text, payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare rec millebox_portal.pilot009_orders; doc jsonb; result jsonb; totals jsonb; stamp timestamptz; pic text;
begin
 if not millebox_portal.consume('pilot009:'||millebox_portal.peer(),600,60)
 or secret is null or secret !~ '^[0-9a-f]{64}$' or octet_length(payload::text)>500000 then return '{"error":"invalid"}';end if;
 select * into rec from millebox_portal.pilot009_orders where fingerprint=sha256(convert_to(secret,'UTF8'))
 and revoked_at is null and expires_at>now() for update;
 if not found then return '{"error":"invalid"}';end if;
 doc:=rec.snapshot;
 if rec.accepted_at is not null then return jsonb_build_object('accepted',rec.accepted_at,'sale',rec.response->'sale');end if;
 if op='open' then
  if rec.status=1 then update millebox_portal.pilot009_orders set status=2,opened_at=now() where id=rec.id;end if;
  select jsonb_agg(jsonb_build_object('name',l->>'name','qty',l->'qty','options',
    (select jsonb_agg(jsonb_build_object('name',o->>'name','sale',o->'sale','photos',o->'photos') order by j)
     from jsonb_array_elements(l->'options') with ordinality v(o,j))) order by n)
  into result from jsonb_array_elements(doc->'lines') with ordinality x(l,n);
  return jsonb_build_object('id',rec.id,'school',doc->>'school','group',doc->>'group','lines',result,'expires',rec.expires_at,'flexible',coalesce(doc->'flexible','false'::jsonb),'sale',doc->'sale');
 elsif op in ('price','accept') then
  if jsonb_typeof(payload) is distinct from 'object' or (payload?'note' and jsonb_typeof(payload->'note')<>'string') or payload-array['picks','note','expected']<>'{}' or length(coalesce(payload->>'note',''))>1000 then raise exception 'Dados inválidos';end if;
  totals:=millebox_portal.pilot009_total(doc,payload->'picks');
  if op='price' then return totals-'cost';end if;
  if payload->'expected' is distinct from totals->'sale' then raise exception 'Confira total';end if;
  stamp:=clock_timestamp();
  update millebox_portal.pilot009_orders set accepted_at=stamp,status=3,response=totals||jsonb_build_object('picks',payload->'picks','note',payload->>'note') where id=rec.id;
  return jsonb_build_object('accepted',stamp,'sale',totals->'sale');
 end if;
 return '{"error":"invalid"}';
end $$;

create or replace function public.mb_pilot009_admin(op text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); doc jsonb:=payload->'doc'; result jsonb;
begin
 if not exists(select 1 from millebox_portal.managers where user_id=actor) then raise exception 'Acesso negado'; end if;
 if op='issue' then
  if doc->'flexible' is distinct from 'true'::jsonb or coalesce(payload->>'hash','') !~ '^[a-f0-9]{64}$'
    or octet_length(doc::text)>1000000 or doc ?| array['person','client','dealId','list']
    or exists(select 1 from jsonb_array_elements(doc->'lines') l cross join lateral jsonb_array_elements(l->'options') o where o->'photos' is distinct from '[]'::jsonb)
    then raise exception 'Confira o teste';end if;
  if (millebox_portal.pilot009_total(doc,doc->'initial')->'sale') is distinct from doc->'sale' then raise exception 'Total divergente';end if;
  insert into millebox_portal.pilot009_orders(owner_id,fingerprint,snapshot,expires_at)
  values(actor,decode(payload->>'hash','hex'),doc,now()+interval '24 hours') returning jsonb_build_object('id',id,'expires',expires_at) into result;
 elsif op='list' then
  select coalesce(jsonb_agg(to_jsonb(r)-'fingerprint'-'owner_id' order by created_at desc),'[]'::jsonb) into result
    from millebox_portal.pilot009_orders r where owner_id=actor;
 elsif op='remove' then
  delete from millebox_portal.pilot009_orders where owner_id=actor and id=(payload->>'id')::uuid;
  return to_jsonb(found);
 else raise exception 'Operação inválida'; end if;
 return result;
end $$;
revoke all on function millebox_portal.pilot009_total(jsonb,jsonb), public.mb_pilot009(text,text,jsonb),public.mb_pilot009_admin(text,jsonb) from public,anon,authenticated;
grant execute on function public.mb_pilot009(text,text,jsonb) to anon;
grant execute on function public.mb_pilot009_admin(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;

select case when c.relrowsecurity and not has_table_privilege('anon',c.oid,'SELECT')
 and not has_table_privilege('authenticated',c.oid,'SELECT')
 and not has_function_privilege('anon','public.mb_pilot009_admin(text,jsonb)','EXECUTE')
 and has_function_privilege('authenticated','public.mb_pilot009_admin(text,jsonb)','EXECUTE')
 and has_function_privilege('anon','public.mb_pilot009(text,text,jsonb)','EXECUTE')
 then 'INSTALADA' else 'REVISAR' end as estado_009_homologacao,
 (select count(*) from millebox_portal.managers) as gestores
from pg_class c where c.oid='millebox_portal.pilot009_orders'::regclass;
