-- Após instalar a 005. Substitua somente o texto entre aspas pelo UID novo.
begin;
set local lock_timeout='3s';
do $pilot$
declare test_id uuid:='COLE_O_UID_NOVO_AQUI';
begin
 if not exists(select from auth.users where id=test_id and created_at>now()-interval '24 hours' and email_confirmed_at is not null)
 or exists(select from millebox_portal.managers where user_id=test_id)
 or exists(select from millebox_portal.inbox where owner_id=test_id)
 or exists(select from public.millebox_versions where user_id=test_id)
 or exists(select from millebox_portal.requests where owner_id=test_id)
 or exists(select from millebox_portal.choice_orders where owner_id=test_id)
 or (select count(*) from millebox_portal.managers)<>1
 then raise exception 'Use exclusivamente conta nova confirmada, sem dados, criada nas últimas 24 h.';end if;
 insert into millebox_portal.managers(user_id) values(test_id);
 create table millebox_portal.pilot005(
  singleton boolean primary key default true check(singleton),
  uid uuid not null references auth.users(id),
  until_at timestamptz not null default now()+interval '7 days');
 alter table millebox_portal.pilot005 enable row level security;
 revoke all on millebox_portal.pilot005 from public,anon,authenticated;
 insert into millebox_portal.pilot005(uid) values(test_id);
end $pilot$;
create function public.mb_pilot005(kind text,secret text default null)
returns boolean language sql security definer set search_path='' as $$
 select exists(select from millebox_portal.pilot005 p
 join millebox_portal.managers m on m.user_id=p.uid
 where p.until_at>now() and not exists(select from millebox_portal.inbox where owner_id=p.uid)
 and case when kind='login' then p.uid=auth.uid()
 when kind='supplier' and secret~'^[0-9a-f]{64}$' then exists(select from millebox_portal.requests r where r.owner_id=p.uid and r.digest=sha256(convert_to(secret,'UTF8')))
 when kind='family' and secret~'^[0-9a-f]{64}$' then exists(select from millebox_portal.choice_orders o where o.owner_id=p.uid and o.fingerprint=sha256(convert_to(secret,'UTF8')))
 else false end)
$$;
revoke all on function public.mb_pilot005(text,text) from public,anon,authenticated;
grant execute on function public.mb_pilot005(text,text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
select count(*) as piloto_ativo from millebox_portal.pilot005 where until_at>now();
