import { createRequire } from "node:module";
import fs from "node:fs";
import assert from "node:assert/strict";
import crypto from "node:crypto";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const db = new PGlite();
const [a, b, c] = Array.from({ length: 3 }, () => crypto.randomUUID());
await db.exec(`create role anon; create role authenticated;create schema auth;create table auth.users(id uuid primary key);
insert into auth.users values ('${a}'),('${b}'),('${c}');
create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
create schema millebox_portal;
create table millebox_portal.managers(user_id uuid primary key);
insert into millebox_portal.managers values ('${a}');
grant usage on schema auth to authenticated;`);
await db.exec(fs.readFileSync("migrations/001_millebox_versions.sql", "utf8"));
await db.exec(fs.readFileSync("migrations/010_saas.sql", "utf8"));
const user = async (id) =>
  db.exec(
    id
      ? `reset role; set role authenticated; set app.uid='${id}'`
      : "reset role; set role anon",
  );
const call = async (op, p = {}) =>
  (
    await db.query("select public.mb_workspace($1,$2) as x", [
      op,
      JSON.stringify(p),
    ])
  ).rows[0].x;
await db.exec(`reset role; alter table auth.users add email text, add email_confirmed_at timestamptz;
update auth.users set email=id::text||'@example.org', email_confirmed_at=now();
`);
await db.exec(fs.readFileSync("migrations/013_team_invites.sql", "utf8"));
const invite = async (op, p = {}) =>
  (await db.query("select public.mb_invites($1,$2) x", [op, JSON.stringify(p)]))
    .rows[0].x;
if (process.argv.includes("--bridge")) {
  const { createInterface } = await import("node:readline");
  console.log(JSON.stringify([a, b, c]));
  for await (const line of createInterface({ input: process.stdin })) {
    const { who, op, params, invitations } = JSON.parse(line);
    try {
      assert([a, b, c].includes(who));
      await user(who);
      console.log(JSON.stringify({ data: await (invitations ? invite : call)(op, params) }));
    } catch {
      console.log(JSON.stringify({ error: true }));
    }
  }
  await db.close();
  process.exit(0);
}
await user(null);
await assert.rejects(call("list"));
await user(a);
const { id } = await call("create", { name: "A" });
const other = await call("create", { name: "B" });
await assert.rejects(call("create", { name: " a " }));
const payload = {
  version: 2,
  lists: [{ name: "Lista interna" }],
  schools: [],
  clients: [],
  suppliers: [],
  deals: [],
  history: [],
  events: [],
  positions: {},
};
await call("publish", { id, revision: 0, payload });
await assert.rejects(call("publish", { id, revision: 0, payload }));
await assert.rejects(call("grant", { id, member: a, access: "editor" }));
await user(b);
assert.deepEqual(await call("list"), []);
assert.equal((await call("capabilities")).create, false);
await assert.rejects(call("create", { name: "Sem acesso" }));
await assert.rejects(db.query("select * from mb_saas.companies"));
await assert.rejects(call("read", { id }));
await user(a);
await call("grant", { id, member: b, access: "editor" });
await call("grant", { id, member: c, access: "viewer" });
await user(c);
assert.equal((await call("list"))[0].lists, 1);
for (const op of ["team", "read", "publish", "rename", "grant", "remove"])
  await assert.rejects(
    call(op, { id, member: b, access: "editor", revision: 1, payload }),
  );
await user(b);
assert.equal(
  (await call("read", { id })).payload.lists[0].name,
  "Lista interna",
);
await assert.rejects(call("read", { id: other.id }));
await assert.rejects(call("grant", { id, member: c, access: "editor" }));
await call("publish", { id, revision: 1, payload });
await user(a);
await call("remove", { id, member: b });
assert(
  (await call("team", { id })).events.some(
    (e) => e.actor === b && e.action === "publish",
  ),
);
await user(b);
await assert.rejects(call("read", { id }));
await assert.rejects(call("publish", { id, revision: 2, payload }));
await db.exec("reset role");
assert.equal(
  (await db.query("select count(*)::int n from public.millebox_versions"))
    .rows[0].n,
  0,
);
console.log(
  "OK 010 • RLS, isolamento, permissões, revogação, concorrência, auditoria e base anterior",
);
await db.exec(`reset role; update auth.users set email_confirmed_at=null where id='${b}'`);
await user(null);
await assert.rejects(invite("inbox"));
await user(a);
const company = (await call("create", { name: "Convites" })).id;
const offer = { company, email: b + "@EXAMPLE.org", access: "viewer" };
await assert.rejects(invite("create", { ...offer, access: "owner" }));
const token = await invite("create", offer);
await assert.rejects(invite("create", offer));
await user(b);
await assert.rejects(invite("accept", token));
await db.exec("reset role;update auth.users set email_confirmed_at=now()");
await user(c);
await assert.rejects(db.query("select * from mb_saas.invites"));
assert.deepEqual(await invite("inbox"), []);
for (const op of ["list", "create", "accept", "cancel", "decline"])
  await assert.rejects(invite(op, { ...token, ...offer }));
await user(b);
assert.equal((await invite("inbox")).length, 1);
await invite("accept", { ...token, access: "editor" });
await assert.rejects(invite("accept", token));
assert.equal((await call("list")).find((v) => v.id === company).role, "viewer");
await user(a);
await call("remove", { id: company, member: b });
for (const op of ["cancel", "decline", "expire", "manual"]) {
  const t = await invite("create", offer);
  if (op === "cancel") await invite(op, t);
  if (op === "manual") {
    await call("grant", { id: company, member: b, access: "editor" });
    await call("remove", { id: company, member: b });
  }
  if (op === "expire")
    await db.exec("reset role;update mb_saas.invites set expires=now()");
  await user(b);
  if (op === "decline") await invite(op, t);
  await assert.rejects(invite("accept", t));
  await user(a);
}
console.log("OK 013");
await db.close();
