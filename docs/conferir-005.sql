select to_regclass('millebox_portal.inbox') as base_004,
 (select count(*) from millebox_portal.managers) as operadores,
 (select count(*) from pg_class where relnamespace='millebox_portal'::regnamespace and relname in ('choice_photos','choice_orders','choice_proposals')) as tabelas,
 (select count(*) from pg_class where relnamespace='millebox_portal'::regnamespace and relname in ('choice_photos','choice_orders','choice_proposals') and relrowsecurity) as tabelas_rls,
 (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in ('mb_choices_admin','mb_choices','mb_supplier_options')) as funcoes,
 (select not public from storage.buckets where id='mb-products') as bucket_privado,
 (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname in ('mb_products_add','mb_products_read')) as politicas,
 has_function_privilege('anon',to_regprocedure('public.mb_choices_admin(text,jsonb)'),'execute') as admin_anonimo;
