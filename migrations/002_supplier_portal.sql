-- Executar uma única vez após backup recuperável e validação da 001.
begin;
create schema millebox_portal;
revoke all on schema millebox_portal from public, anon, authenticated;

create table millebox_portal.managers(
  user_id uuid primary key references auth.users(id)
);
create table millebox_portal.requests(
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  list_id text not null check(length(list_id) between 1 and 128),
  supplier_id text not null check(length(supplier_id) between 1 and 128),
  digest bytea unique not null check(octet_length(digest)=32),
  items jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  answered_at timestamptz,
  answer jsonb,
  check((answer is null)=(answered_at is null)),
  check(answer is null or revoked_at is null)
);
create index requests_owner on millebox_portal.requests(owner_id,list_id,supplier_id,created_at desc);
alter table millebox_portal.managers enable row level security;
alter table millebox_portal.requests enable row level security;
revoke all on all tables in schema millebox_portal from public,anon,authenticated;

-- Apenas o proprietário autorizado pode administrar as solicitações.
create function public.mb_admin_requests(action text, school_list text, supplier text,
  request_id uuid default null, fingerprint text default null, materials jsonb default null,
  days integer default 7) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  result jsonb;
  line jsonb;
begin
  if not exists(select 1 from millebox_portal.managers where user_id=actor)
    then raise exception 'Administrador não autorizado' using errcode='42501'; end if;
  if action='create' then
    if fingerprint is null or fingerprint !~ '^[0-9a-f]{64}$' or days is null or days not between 1 and 30
      or jsonb_typeof(materials) is distinct from 'array'
      or jsonb_array_length(materials) not between 1 and 500 or octet_length(materials::text)>524288
      then raise exception 'Solicitação inválida'; end if;
    for line in select value from jsonb_array_elements(materials) loop
      if jsonb_typeof(line) is distinct from 'object'
        or jsonb_typeof(line->'id') is distinct from 'string' or length(line->>'id') not between 1 and 128
        or jsonb_typeof(line->'name') is distinct from 'string' or length(btrim(line->>'name')) not between 1 and 500
        or jsonb_typeof(line->'detail') is distinct from 'string' or length(line->>'detail')>2000
        or jsonb_typeof(line->'qty') is distinct from 'number' or (line->>'qty') !~ '^[1-9][0-9]{0,6}$'
        or line-array['id','name','qty','detail'] <> '{}'::jsonb
        then raise exception 'Material inválido'; end if;
    end loop;
    if (select count(distinct value->>'id') from jsonb_array_elements(materials))<>jsonb_array_length(materials)
      then raise exception 'Identificador repetido'; end if;
    insert into millebox_portal.requests(owner_id,list_id,supplier_id,digest,items,expires_at)
      values(actor,school_list,supplier,decode(fingerprint,'hex'),materials,now()+make_interval(days=>days))
      returning jsonb_build_object('id',id,'expires_at',expires_at) into result;
  elsif action='list' then
    select coalesce(jsonb_agg(to_jsonb(r)-'digest'-'owner_id' order by r.created_at desc),'[]'::jsonb)
      into result from millebox_portal.requests r
      where owner_id=actor and list_id=school_list and supplier_id=supplier;
  elsif action='revoke' then
    update millebox_portal.requests set revoked_at=now()
      where owner_id=actor and list_id=school_list and supplier_id=supplier
        and id=request_id and revoked_at is null and answered_at is null;
    if not found then raise exception 'Solicitação indisponível'; end if;
    result:='true'::jsonb;
  else raise exception 'Operação inválida'; end if;
  return result;
end $$;

-- O segredo aleatório é recebido no corpo POST. Nunca retornar dados do cliente,
-- fornecedores, preços concorrentes, identificadores internos ou respostas antigas.
create function public.mb_supplier_quote(secret text, offers jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r millebox_portal.requests;
  line jsonb;
  visible jsonb;
begin
  if secret is null or secret !~ '^[0-9a-f]{64}$' then raise exception 'Link indisponível'; end if;
  select * into r from millebox_portal.requests
    where digest=sha256(convert_to(secret,'UTF8')) and revoked_at is null
      and expires_at>clock_timestamp() for update;
  if not found then raise exception 'Link indisponível'; end if;
  if r.answered_at is not null then
    if offers is not null and offers<>r.answer then raise exception 'Resposta já enviada'; end if;
    return jsonb_build_object('answered',true);
  end if;
  if offers is null then
    select jsonb_agg(value-'id' order by ord) into visible from jsonb_array_elements(r.items) with ordinality a(value,ord);
    return jsonb_build_object('items',visible,'expires_at',r.expires_at);
  end if;
  if jsonb_typeof(offers)<>'array' or jsonb_array_length(offers)<>jsonb_array_length(r.items)
    or octet_length(offers::text)>524288 then raise exception 'Resposta inválida'; end if;
  for line in select value from jsonb_array_elements(offers) loop
    if jsonb_typeof(line) is distinct from 'object'
      or not (line ? 'cents') or (line->'cents'<>'null'::jsonb and
        (jsonb_typeof(line->'cents')<>'number' or (line->>'cents') !~ '^[1-9][0-9]{0,8}$'))
      or jsonb_typeof(line->'brand') is distinct from 'string' or length(line->>'brand')>120
      or jsonb_typeof(line->'note') is distinct from 'string' or length(line->>'note')>500
      or line-array['cents','brand','note']<>'{}'::jsonb
      then raise exception 'Oferta inválida'; end if;
  end loop;
  update millebox_portal.requests set answered_at=clock_timestamp(),answer=offers
    where id=r.id and expires_at>clock_timestamp() and answered_at is null and revoked_at is null;
  if not found then raise exception 'Link indisponível'; end if;
  return jsonb_build_object('answered',true);
end $$;
revoke all on function public.mb_admin_requests(text,text,text,uuid,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.mb_admin_requests(text,text,text,uuid,text,jsonb,integer) to authenticated;
revoke all on function public.mb_supplier_quote(text,jsonb) from public,anon,authenticated;
grant execute on function public.mb_supplier_quote(text,jsonb) to anon;
commit;
