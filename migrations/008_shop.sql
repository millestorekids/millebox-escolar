-- Executar uma vez após a 002 e homologação. Não publicar o esquema privado.
begin;
create table millebox_portal.shop_kits (
 owner_id uuid not null references millebox_portal.managers(user_id),
 list_id text not null,
 revision uuid unique not null default gen_random_uuid(),
 catalog jsonb not null,
 internal jsonb not null,
 primary key(owner_id,list_id)
);
create table millebox_portal.shop_requests (
 id uuid primary key,
 owner_id uuid not null references millebox_portal.managers(user_id),
 created_at timestamptz not null default now(),
 receipt jsonb not null
);
alter table millebox_portal.shop_kits enable row level security;
alter table millebox_portal.shop_requests enable row level security;
revoke all on millebox_portal.shop_kits,millebox_portal.shop_requests from public,anon,authenticated;
create function public.mb_shop_admin(op text, doc jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); k jsonb:=doc->'catalog'; x jsonb; v jsonb;
begin
 if not exists(select from millebox_portal.managers where user_id=actor) then raise insufficient_privilege; end if;
 if op='list' then
 return jsonb_build_object('kits',(select coalesce(jsonb_agg(jsonb_build_object('list',list_id,'title',catalog->>'title','revision',revision)),'[]') from millebox_portal.shop_kits where owner_id=actor and catalog->>'active'='true'),
 'requests',(select coalesce(jsonb_agg(receipt order by created_at desc),'[]') from millebox_portal.shop_requests where owner_id=actor));
 elsif op='pause' then
 update millebox_portal.shop_kits set revision=gen_random_uuid(), catalog=jsonb_set(catalog,'{active}','false')
 where owner_id=actor and revision=(doc->>'revision')::uuid;
 if not found then raise exception 'stale'; end if;
 elsif op='publish' then
 if octet_length(doc::text)>2400000 or k-array['title','school','grade','year','group','phone','items']<>'{}'
 or coalesce(k->>'phone','') !~ '^55[1-9][0-9]{9,10}$'
 or jsonb_typeof(k->'items') is distinct from 'array' or jsonb_array_length(k->'items') not between 1 and 200
 then raise invalid_parameter_value; end if;
 for x in select value from jsonb_array_elements(k->'items') loop
 if x-array['name','qty','options']<>'{}' or coalesce(x->>'qty','') !~ '^[1-9][0-9]{0,2}$'
 or jsonb_typeof(x->'options') is distinct from 'array' or jsonb_array_length(x->'options') not between 1 and 50 then raise invalid_parameter_value; end if;
 for v in select value from jsonb_array_elements(x->'options') loop
 if v-array['label','price','image']<>'{}' or coalesce(v->>'price','') !~ '^[1-9][0-9]{0,7}$'
 or jsonb_typeof(v->'price') is distinct from 'number' then raise invalid_parameter_value; end if;
 end loop;
 end loop;
 insert into millebox_portal.shop_kits(owner_id,list_id,catalog,internal)
 values(actor,doc->>'list',k||'{"active":true}',doc->'internal')
 on conflict(owner_id,list_id) do update set revision=gen_random_uuid(),catalog=excluded.catalog,internal=excluded.internal;
 else raise invalid_parameter_value; end if;
 return '{"ok":true}';
end $$;
create function public.mb_shop(op text, doc jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare k millebox_portal.shop_kits; pick jsonb; i int; j int; n int; opt jsonb; part jsonb;
 total bigint:=0; lines jsonb:='[]'; seen int[]:='{}'; code uuid;
begin
 if op='catalog' then
 return (select coalesce(jsonb_agg(catalog||jsonb_build_object('revision',revision) order by revision),'[]')
 from millebox_portal.shop_kits where catalog->>'active'='true');
 end if;
 if op is distinct from 'order' or octet_length(doc::text)>32000
 or coalesce(doc->>'phone','') !~ '^[1-9]{2}9[0-9]{8}$'
 or coalesce(doc->>'mode','') not in ('Entrega','Retirada')
 or length(trim(coalesce(doc->>'adult',''))) not between 2 and 80
 or length(trim(coalesce(doc->>'student',''))) not between 1 and 60
 or jsonb_typeof(doc->'cart') is distinct from 'array' or jsonb_array_length(doc->'cart') not between 1 and 200 then raise invalid_parameter_value; end if;
 code:=(doc->>'id')::uuid;
 select * into strict k from millebox_portal.shop_kits where revision=(doc->>'revision')::uuid and catalog->>'active'='true' for share;
 for pick in select value from jsonb_array_elements(doc->'cart') loop
 if coalesce(pick->>'i','') !~ '^[0-9]{1,3}$' or coalesce(pick->>'j','') !~ '^[0-9]{1,3}$'
 or coalesce(pick->>'qty','') !~ '^[1-9][0-9]{0,2}$' then raise invalid_parameter_value; end if;
 i:=(pick->>'i')::int; j:=(pick->>'j')::int; n:=(pick->>'qty')::int;
 opt:=k.catalog->'items'->i->'options'->j;
 part:=k.internal->i->j;
 if i=any(seen) or opt is null or part is null or n>(k.catalog->'items'->i->>'qty')::int then raise invalid_parameter_value; end if;
 seen:=array_append(seen,i);
 total:=total+n::bigint*(opt->>'price')::int;
 lines:=lines||jsonb_build_array(part||jsonb_build_object('qty',n,'cost',n::bigint*(part->>'cost')::bigint,'unitSale',opt->'price'));
 end loop;
 if total is distinct from (doc->>'total')::bigint then raise invalid_parameter_value; end if;
 if (select count(*) from millebox_portal.shop_requests where owner_id=k.owner_id and created_at>now()-interval '10 minutes' and receipt->>'phone'=doc->>'phone')>=5 then raise exception 'limit'; end if;
 insert into millebox_portal.shop_requests(id,owner_id,receipt) values(code,k.owner_id,
 jsonb_build_object('id',code,'list',k.list_id,'title',k.catalog->>'title','lines',lines,'total',total,'mode',doc->>'mode',
 'adult',doc->>'adult','student',doc->>'student','phone',doc->>'phone'));
 return jsonb_build_object('id',code,'total',total);
end $$;
revoke all on function public.mb_shop_admin(text,jsonb),public.mb_shop(text,jsonb) from public,anon,authenticated;
grant execute on function public.mb_shop_admin(text,jsonb) to authenticated;
grant execute on function public.mb_shop(text,jsonb) to anon;
commit;
