-- Executar uma vez após a 011. A troca das funções é atômica.
begin;
set local lock_timeout='3s';
create table millebox_portal.quote_access(
 quote uuid primary key references millebox_portal.choice_orders(id),
 link_token text check(link_token ~ '^[0-9a-f]{64}$'),
 hidden boolean not null default false
);
alter table millebox_portal.quote_access enable row level security;
revoke all on millebox_portal.quote_access from public,anon,authenticated;

create function public.mb_quote_manage(op text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); r millebox_portal.choice_orders; result jsonb;
 token text:=payload->>'token'; doc jsonb:=payload->'doc'; fp bytea;
begin
 if not exists(select from millebox_portal.managers where user_id=actor) then raise insufficient_privilege;end if;
 if op='list' then
 select coalesce(jsonb_agg((to_jsonb(o)-'fingerprint')||jsonb_build_object('canCopy',a.link_token is not null) order by o.created_at desc),'[]') into result
 from millebox_portal.choice_orders o left join millebox_portal.quote_access a on a.quote=o.id
 where o.owner_id=actor and not coalesce(a.hidden,false);
 return result;
 end if;
 if op in ('issue','remember') then
 if coalesce(token,'') !~ '^[0-9a-f]{64}$' then raise invalid_parameter_value;end if;
 fp:=sha256(convert_to(token,'UTF8'));
 end if;
 if op='issue' then
 payload:=(payload-'token')||jsonb_build_object('hash',encode(fp,'hex'),'doc',doc||jsonb_build_object('edition',1));
 if payload->>'collective'='true' then result:=public.mb_class_issue(payload);
 else result:=public.mb_choices_admin('issue',payload);end if;
 insert into millebox_portal.quote_access(quote,link_token) values((result->>'id')::uuid,token);
 return result;
 end if;
 select * into strict r from millebox_portal.choice_orders where id=(payload->>'id')::uuid and owner_id=actor for update;
 if r.accepted_at is not null or r.status>=3 then raise exception 'Já aprovado';end if;
 if op='delete' then
 update millebox_portal.choice_orders set revoked_at=coalesce(revoked_at,now()) where id=r.id;
 insert into millebox_portal.quote_access(quote,hidden) values(r.id,true)
 on conflict(quote) do update set hidden=true,link_token=null;
 return 'true';
 end if;
 if r.revoked_at is not null or r.expires_at<=now() then raise exception 'Link encerrado';end if;
 if op='remember' then
 if r.snapshot->>'collective'='true' then
 if not exists(select from millebox_portal.class_links where template=r.id and fingerprint=fp) then raise invalid_parameter_value;end if;
 elsif r.fingerprint<>fp then raise invalid_parameter_value;end if;
 insert into millebox_portal.quote_access(quote,link_token) values(r.id,token)
 on conflict(quote) do update set link_token=excluded.link_token;
 return 'true';
 elsif op='copy' then
 return (select jsonb_build_object('token',link_token) from millebox_portal.quote_access where quote=r.id and not hidden);
 elsif op='refresh' then
 if (r.snapshot->'edition') is distinct from (payload->'edition')
 or r.snapshot->'list' is distinct from doc->'list' or r.snapshot->'dealId' is distinct from doc->'dealId'
 or r.snapshot->'collective' is distinct from doc->'collective'
 or jsonb_typeof(doc) is distinct from 'object' or octet_length(doc::text)>2000000 then raise invalid_parameter_value;end if;
 if doc->>'paused' is distinct from 'true' then
 if (millebox_portal.choice_total(doc,doc->'initial')->'sale') is distinct from doc->'sale' then raise invalid_parameter_value;end if;
 if exists(select from jsonb_array_elements(doc->'lines') l cross join lateral jsonb_array_elements(l->'options') o
 cross join lateral jsonb_array_elements_text(o->'photos') f(id)
 where not exists(select from millebox_portal.choice_photos where owner_id=actor and photo=f.id::uuid))
 then raise exception 'Foto pendente';end if;
 end if;
 update millebox_portal.choice_orders set snapshot=doc||jsonb_build_object('edition',coalesce((r.snapshot->>'edition')::int,0)+1) where id=r.id;
 return 'true';
 end if;
 raise invalid_parameter_value;
end $$;

-- Os caminhos antigos ficam privados. Só a projeção pública expõe os valores permitidos.
alter function public.mb_choices(text,text,jsonb) set schema millebox_portal;
alter function public.mb_class_choices(text,text,jsonb) set schema millebox_portal;
revoke all on function millebox_portal.mb_choices(text,text,jsonb),millebox_portal.mb_class_choices(text,text,jsonb) from public,anon,authenticated;
create function public.mb_choices(secret text,op text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare doc jsonb; result jsonb; mode text; lines jsonb; cost numeric;
begin
 if coalesce(secret,'') !~ '^[0-9a-f]{64}$' then return '{"error":"invalid"}';end if;
 select snapshot into doc from millebox_portal.choice_orders where fingerprint=sha256(convert_to(secret,'UTF8')) for update;
 if doc->>'paused'='true' then return '{"error":"invalid"}';end if;
 if op in ('price','accept') and payload->'edition' is distinct from doc->'edition' then return '{"error":"changed"}';end if;
 result:=millebox_portal.mb_choices(secret,op,payload-'edition');
 if result?'error' or result?'accepted' then return result;end if;
 mode:=coalesce(doc->'display'->>'mode','margin');
 if op='open' then
 if mode in ('total','service') then
 select jsonb_agg((l-'options')||jsonb_build_object('options',
 (select jsonb_agg((o-'sale')||case when mode='service' then jsonb_build_object('sale',doc->'lines'->(i-1)::int->'options'->(j-1)::int->'cost') else '{}'::jsonb end order by j)
 from jsonb_array_elements(l->'options') with ordinality y(o,j))) order by i)
 into lines from jsonb_array_elements(result->'lines') with ordinality x(l,i);
 result:=result||jsonb_build_object('lines',lines);
 end if;
 return result||jsonb_strip_nulls(jsonb_build_object('mode',mode,'edition',doc->'edition'));
 elsif op='price' and mode='total' then return jsonb_build_object('sale',result->'sale');
 elsif op='price' and mode='service' then
 cost:=(millebox_portal.choice_total(doc,payload->'picks')->>'cost')::numeric;
 return jsonb_build_object('sale',result->'sale','fee',(result->>'sale')::numeric-cost+(doc->>'discount')::numeric);
 end if;
 return result;
end $$;

create function public.mb_class_choices(secret text,op text,payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare doc jsonb; private_key text;
begin
 if coalesce(secret,'') !~ '^[0-9a-f]{64}$' then return '{"error":"invalid"}';end if;
 select c.private_token,o.snapshot into private_key,doc from millebox_portal.class_links c
 join millebox_portal.choice_orders o on o.id=c.template where c.fingerprint=sha256(convert_to(secret,'UTF8')) for update of o;
 if not found or doc->>'paused'='true' then return '{"error":"invalid"}';end if;
 if op in ('open','price','photo') then return public.mb_choices(private_key,op,payload);end if;
 if op is distinct from 'accept' or payload->'edition' is distinct from doc->'edition' then return '{"error":"changed"}';end if;
 return millebox_portal.mb_class_choices(secret,op,payload-'edition');
end $$;
revoke all on function public.mb_quote_manage(text,jsonb) from public,anon;
grant execute on function public.mb_quote_manage(text,jsonb) to authenticated;
revoke all on function public.mb_choices(text,text,jsonb),public.mb_class_choices(text,text,jsonb) from public;
grant execute on function public.mb_choices(text,text,jsonb),public.mb_class_choices(text,text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';
commit;
select 'INSTALADA' estado_012,count(*) gestores from millebox_portal.managers;
