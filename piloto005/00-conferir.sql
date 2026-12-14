-- Leitura. Esperado 1, 1, 0, 0, 0, 0, true, true. Revise as políticas listadas.
select
 (select count(*) from millebox_portal.managers) operadores,
 (select count(*) from millebox_portal.inbox i join millebox_portal.managers m on i.owner_id=m.user_id) destinatarios,
 (select count(*) from pg_class where relnamespace='millebox_portal'::regnamespace and relname in ('choice_photos','choice_orders','choice_proposals','pilot005')) objetos_005,
 (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in ('mb_choices_admin','mb_choices','mb_supplier_options','mb_pilot005')) funcoes_005,
 (select count(*) from storage.buckets where id='mb-products') bucket_005,
 (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname in ('mb_products_add','mb_products_read')) politicas_005,
 (select relrowsecurity from pg_class where oid='public.millebox_versions'::regclass) rls_versoes,
 (select relrowsecurity from pg_class where oid='storage.objects'::regclass) rls_storage,
 (select count(*) from pg_policies where schemaname='storage' and tablename='objects') politicas_storage_existentes,
 (select count(*) from pg_policies where schemaname='public' and tablename='millebox_versions') politicas_versoes,
 (select count(*) from public.millebox_versions) revisoes,
 (select count(*) from millebox_portal.requests) convites,
 pg_size_pretty(pg_database_size(current_database())) tamanho;
