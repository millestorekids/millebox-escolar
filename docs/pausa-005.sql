-- Emergência somente. Bloqueia os novos RPCs, não altera dados existentes.
begin;
revoke execute on function public.mb_choices(text,text,jsonb), public.mb_supplier_options(text,jsonb,jsonb,jsonb) from anon;
revoke execute on function public.mb_choices_admin(text,jsonb) from authenticated;
commit;
-- Retomada após correção, executar separadamente:
-- grant execute on function public.mb_choices(text,text,jsonb), public.mb_supplier_options(text,jsonb,jsonb,jsonb) to anon;
-- grant execute on function public.mb_choices_admin(text,jsonb) to authenticated;
