-- Somente leitura. Requer o cadastro de gestores da 002.
with checks as (
  select (select count(*) from millebox_portal.managers) gestores,
    to_regclass('millebox_portal.school_invitations') tabela,
    to_regprocedure('public.mb_school_admin(text,text,jsonb)') admin_rpc,
    to_regprocedure('public.mb_school_submit(text,jsonb)') envio_rpc,
    (select count(*) from pg_proc where pronamespace='public'::regnamespace
     and proname in ('mb_school_admin','mb_school_submit')) funcoes
)
select case
 when gestores=0 then 'REVISAR'
 when tabela is null and funcoes=0 then 'AUSENTE'
 when funcoes=2 and (select relrowsecurity from pg_class where oid=tabela)
 and not has_table_privilege('anon',tabela,'SELECT,INSERT,UPDATE,DELETE')
 and not has_table_privilege('authenticated',tabela,'SELECT,INSERT,UPDATE,DELETE')
 and has_function_privilege('authenticated',admin_rpc,'EXECUTE')
 and not has_function_privilege('anon',admin_rpc,'EXECUTE')
 and has_function_privilege('anon',envio_rpc,'EXECUTE')
 and not has_function_privilege('authenticated',envio_rpc,'EXECUTE')
 then 'INSTALADA' else 'REVISAR' end estado_007, checks.* from checks;
