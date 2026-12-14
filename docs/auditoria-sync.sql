-- Somente leitura. Não retorna preços, nomes, e-mails, UUIDs ou conteúdo dos pedidos.
select (select count(*) from auth.users) as contas,
 (select count(*) from public.quotation_drafts) as rascunhos_v1,
 (select count(*) from millebox_portal.managers) as operadores,
 to_regclass('public.mb_team_members') as equipe,
 (select relrowsecurity from pg_class where oid='public.millebox_versions'::regclass) as rls,
 (select array_agg(policyname) from pg_policies where schemaname='public' and tablename='millebox_versions') as politicas,
 has_table_privilege('authenticated','public.millebox_versions','INSERT') as pode_inserir,
 has_table_privilege('authenticated','public.millebox_versions','SELECT') as pode_ler,
 has_table_privilege('anon','public.millebox_versions','SELECT') as leitura_anonima;
-- Últimas cinco revisões de cada base. "respondidos" inclui indisponíveis.
with v as (select dense_rank() over(order by user_id) base,revision,created_at,payload,
 row_number() over(partition by user_id order by revision desc) n from public.millebox_versions)
select base,revision,created_at at time zone 'America/Sao_Paulo' as horario_sp,
 l.idx lista,p.idx fornecedor, c.total,c.respondidos,round(100.0*c.respondidos/nullif(c.total,0)) percentual
from v left join lateral jsonb_array_elements(payload->'lists') with ordinality l(obj,idx) on true
left join lateral jsonb_array_elements(payload->'suppliers') with ordinality p(obj,idx) on true
cross join lateral (select count(*) total,count(*) filter(where (i->'prices') ? (p.obj->>'id')) respondidos
 from jsonb_array_elements(l.obj->'items') i) c
where n<=5 order by base,revision desc,lista,fornecedor;
