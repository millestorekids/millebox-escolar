-- Leitura antes e depois. Não instala componentes, não revela dados de famílias.
with checks as (
 select
 (select count(*) from millebox_portal.managers) operadores,
 (select count(*) from millebox_portal.inbox i join millebox_portal.managers m on i.owner_id=m.user_id) destinos,
 (select max(revision) from public.millebox_versions v join millebox_portal.inbox i on v.user_id=i.owner_id) revisao,
 (select count(*) from pg_class where relnamespace='millebox_portal'::regnamespace and relname in ('choice_photos','choice_orders','choice_proposals')) tabelas,
 (select count(*) from pg_class where relnamespace='millebox_portal'::regnamespace and relname in ('choice_photos','choice_orders','choice_proposals') and relrowsecurity) tabelas_rls,
 (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in ('mb_choices_admin','mb_choices','mb_supplier_options')) funcoes,
 to_regprocedure('millebox_portal.choice_total(jsonb,jsonb)') is not null calculo,
 (select not public from storage.buckets where id='mb-products') privado,
 (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname in ('mb_products_add','mb_products_read')) politicas,
 (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname not in ('mb_products_add','mb_products_read')) outras_politicas_storage,
 (select count(*) from pg_policies where schemaname='public' and tablename='millebox_versions') politicas_versoes,
 (select relrowsecurity from pg_class where oid='public.millebox_versions'::regclass) rls_versoes,
 (select relrowsecurity from pg_class where oid='storage.objects'::regclass) rls_storage,
 has_function_privilege('anon',to_regprocedure('public.mb_choices_admin(text,jsonb)'),'execute') admin_anonimo,
 has_function_privilege('authenticated',to_regprocedure('public.mb_choices_admin(text,jsonb)'),'execute') admin_autenticado,
 has_function_privilege('anon',to_regprocedure('public.mb_choices(text,text,jsonb)'),'execute') familias,
 has_function_privilege('anon',to_regprocedure('public.mb_supplier_options(text,jsonb,jsonb,jsonb)'),'execute') fornecedores,
 to_regclass('millebox_portal.pilot005') is not null piloto_anterior
)
select case
 when operadores<>1 or destinos<>1 or revisao is null or piloto_anterior or not rls_versoes or not rls_storage or politicas_versoes<>2 or outras_politicas_storage<>0 then 'REVISAR'
 when tabelas=0 and funcoes=0 and not calculo and privado is null and politicas=0 then 'AUSENTE'
 when tabelas=3 and tabelas_rls=3 and funcoes=3 and calculo and privado and politicas=2 and not admin_anonimo and admin_autenticado and familias and fornecedores then 'INSTALADA'
 else 'REVISAR' end as estado_005,checks.* from checks;
