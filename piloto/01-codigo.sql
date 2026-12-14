-- Gera acesso ao envio por 24 horas. Repetir invalida o código anterior.
with novo as materialized (select replace(gen_random_uuid()::text,'-','') as codigo)
update millebox_portal.piloto23_inbox
set codigo_hash=sha256(convert_to(novo.codigo,'UTF8')), expira=now()+interval '24 hours'
from novo returning novo.codigo as codigo_privado, expira at time zone 'America/Sao_Paulo' as ate_brasilia;
