-- Somente ao encerrar. Expira o acesso pelo Preview e revoga convites de teste. Bloqueie também a conta no Auth.
begin;
set local lock_timeout='3s';
do $pilot$
declare t uuid;
begin
 select uid into strict t from millebox_portal.pilot005;
 if exists(select from millebox_portal.inbox where owner_id=t) then raise exception 'Operador protegido';end if;
 update millebox_portal.pilot005 set until_at=now() where uid=t and until_at>now();
 update millebox_portal.requests set revoked_at=now() where owner_id=t and revoked_at is null and answered_at is null;
 update millebox_portal.choice_orders set revoked_at=now() where owner_id=t and revoked_at is null;
end $pilot$;
commit;
