select (select count(*) from millebox_portal.managers) as operadores,
 to_regclass('millebox_portal.piloto23_inbox') as piloto,
 to_regclass('millebox_portal.piloto23_leads') as listas_piloto,
 (select count(*) from pg_proc where pronamespace='public'::regnamespace
 and proname in ('piloto23_mb_submit_list','piloto23_mb_manage_lists','piloto23_mb_view_estimate')) as funcoes_piloto,
 (select count(*) from millebox_portal.requests) as convites_v22,
 (select count(*) from public.millebox_versions) as revisoes_v22;
