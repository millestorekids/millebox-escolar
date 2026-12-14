-- Suspender apenas o piloto, sem apagar registros ou afetar a V2.2.
begin;
set local lock_timeout='3s';
update millebox_portal.piloto23_inbox set expira=now() where singleton;
revoke execute on function public.piloto23_mb_submit_list(jsonb,text,text), public.piloto23_mb_view_estimate(text) from anon;
revoke execute on function public.piloto23_mb_manage_lists(text,uuid,integer,integer,text,jsonb) from authenticated;
commit;
