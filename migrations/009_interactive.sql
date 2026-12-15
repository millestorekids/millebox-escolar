-- V3.1.1 depende da 005. Preserva ACLs e pedidos existentes.
begin;
create or replace function millebox_portal.choice_total(doc jsonb, picks jsonb) returns jsonb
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

create or replace function public.mb_choices(secret text, op text, payload jsonb default '{}') returns jsonb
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
  return jsonb_build_object('id',rec.id,'school',doc->>'school','group',doc->>'group','lines',result,'expires',rec.expires_at,'flexible',coalesce(doc->'flexible','false'::jsonb),'sale',doc->'sale');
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

revoke all on function millebox_portal.choice_total(jsonb,jsonb) from public,anon,authenticated;
commit;
