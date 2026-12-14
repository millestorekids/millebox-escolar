// Executar a partir da raiz com @electric-sql/pglite 0.6.3 instalado fora do build.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";
import readline from "node:readline";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const db = new PGlite();
const a = crypto.randomUUID(),
  b = crypto.randomUUID();
await db.exec(`create role anon; create role authenticated;
create schema auth;create table auth.users(id uuid primary key);
insert into auth.users values ('${a}'),('${b}');
create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
grant usage on schema auth to authenticated;`);
for (const file of [
  "001_millebox_versions",
  "002_supplier_portal",
  "003_supplier_terms",
  "004_parent_portal",
]) {
  await db.exec(fs.readFileSync("migrations/" + file + ".sql", "utf8"));
}
await db.exec(
  "create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select, insert on storage.objects to authenticated;",
);
const sql = (name) => fs.readFileSync("piloto005/" + name + ".sql", "utf8");
await db.exec(`alter table auth.users add column created_at timestamptz default now(),add column email_confirmed_at timestamptz default now();
insert into millebox_portal.managers values('${a}');
insert into millebox_portal.inbox(owner_id) values('${a}');
insert into public.millebox_versions(user_id,revision,token,payload) values('${a}',1,gen_random_uuid(),'{"version":2}');
`);
await db.exec(sql("00-conferir"));
await db.exec(fs.readFileSync("migrations/005_choices.sql", "utf8"));
await assert.rejects(
  db.exec(sql("02-conta").replace("COLE_O_UID_NOVO_AQUI", a)),
);
await db.exec("rollback");
await db.exec(sql("02-conta").replace("COLE_O_UID_NOVO_AQUI", b));
console.log((await db.exec(sql("03-validar")))[0].rows);
for (const id of [a, b]) {
  await db.exec(`set role authenticated;set app.uid='${id}'`);
  const r = (
    await db.query(
      "select public.mb_pilot005('login') as access,(select count(*) from public.millebox_versions)::int n",
    )
  ).rows[0];
  assert.equal(r.access, id === b);
  assert.equal(r.n, id === a ? 1 : 0);
  await db.exec("reset role");
  await db.query(
    "insert into millebox_portal.requests(owner_id,list_id,supplier_id,digest,items,expires_at) values($1,'l','s',sha256(convert_to($2,'UTF8')),'[]',now()+interval '1 day')",
    [id, id[0].repeat(32) + id.replaceAll("-", "")],
  );
  await db.query(
    "insert into millebox_portal.choice_orders(owner_id,fingerprint,expires_at,snapshot) values($1,sha256(convert_to($2,'UTF8')),now()+interval '1 day','{}')",
    [id, id[0].repeat(32) + id.replaceAll("-", "")],
  );
  await db.exec("set role anon");
  for (const kind of ["family", "supplier"])
    assert.equal(
      (
        await db.query("select public.mb_pilot005($1,$2) as ok", [
          kind,
          id[0].repeat(32) + id.replaceAll("-", ""),
        ])
      ).rows[0].ok,
      id === b,
    );
  await db.exec("reset role");
}
await db.exec(sql("04-encerrar"));
for (const table of ["requests", "choice_orders"])
  assert.deepEqual(
    (
      await db.query(
        "select owner_id from millebox_portal." +
          table +
          " where revoked_at is null",
      )
    ).rows,
    [{ owner_id: a }],
  );
assert.equal(
  (await db.query("select public.mb_pilot005('login') as ok")).rows[0].ok,
  false,
);
console.log(
  "OK • separação das revisões, bloqueio da loja, links e encerramento seletivo",
);
await db.close();
