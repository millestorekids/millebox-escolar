select (select count(*) from millebox_portal.managers) as operadores,
 (select count(*) from millebox_portal.pilot005 where until_at>now()) as piloto_ativo,
 (select count(*) from millebox_portal.inbox i join millebox_portal.pilot005 p on i.owner_id<>p.uid) as destino_original,
 (select count(*) from pg_class where relnamespace='millebox_portal'::regnamespace and relname in ('choice_photos','choice_orders','choice_proposals') and relrowsecurity) as tabelas_rls,
 (select not public from storage.buckets where id='mb-products') as privado,
 has_function_privilege('anon','public.mb_choices_admin(text,jsonb)','execute') as admin_anonimo,
 (select count(*) from public.millebox_versions v join millebox_portal.pilot005 p on v.user_id=p.uid) as revisoes_teste,
 (select count(*) from storage.objects s join millebox_portal.pilot005 p on split_part(s.name,'/',1)=p.uid::text where bucket_id='mb-products') as fotos_teste,
 (select count(*) from millebox_portal.choice_orders o join millebox_portal.pilot005 p on o.owner_id=p.uid where o.accepted_at is not null) as respostas_teste;
