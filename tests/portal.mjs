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
]) {
  await db.exec(fs.readFileSync("migrations/" + file + ".sql", "utf8"));
}
await db.exec(`insert into millebox_portal.managers values ('${a}');`);
const setUser = async (user) =>
  db.exec(
    user ? `set role authenticated; set app.uid='${user}'` : "set role anon",
  );
const one = async (sql, args) => (await db.query(sql, args)).rows[0].answer;
async function admin({
  action,
  school_list = "school",
  supplier = "store",
  request_id = null,
  fingerprint = null,
  materials = null,
  days = 7,
  shop_name = null,
  list_label = null,
}) {
  return one(
    "select public.mb_admin_requests($1,$2,$3,$4,$5,$6,$7,$8,$9) as answer",
    [
      action,
      school_list,
      supplier,
      request_id,
      fingerprint,
      materials ? JSON.stringify(materials) : null,
      days,
      shop_name,
      list_label,
    ],
  );
}
const quote = ({ secret, offers, conditions, started = false }) =>
  one("select public.mb_supplier_quote($1,$2,$3,$4) as answer", [
    secret,
    offers ? JSON.stringify(offers) : null,
    conditions ? JSON.stringify(conditions) : null,
    started,
  ]).then((data) => {
    if (data.error) throw Error(data.error);
    return data;
  });
const secret = crypto.randomBytes(32).toString("hex");
const materials = [{ id: "i", name: "Caneta", qty: 2, detail: "Azul" }];
const issue = {
  action: "create",
  fingerprint: crypto.createHash("sha256").update(secret).digest("hex"),
  materials,
};
await setUser(b);
await assert.rejects(admin(issue), { code: "42501" });
await db.exec(
  `reset role;insert into millebox_portal.managers values ('${b}')`,
);
await setUser(a);
await assert.rejects(admin({ ...issue, days: 0 }));
await assert.rejects(
  admin({ ...issue, materials: [{ ...materials[0], prices: {} }] }),
);
const created = await admin(issue);
await setUser(b);
assert.deepEqual(await admin({ action: "list" }), []);
await assert.rejects(admin({ action: "revoke", request_id: created.id }));
await setUser();
await assert.rejects(db.exec("select * from millebox_portal.requests"), {
  code: "42501",
});
await assert.rejects(admin({ action: "list" }), { code: "42501" });
await assert.rejects(quote({ secret: "0".repeat(64) }));
assert.deepEqual((await quote({ secret })).items, [
  { name: "Caneta", qty: 2, detail: "Azul" },
]);
const offers = [{ cents: 123, brand: "Marca", note: "" }];
for (const invalid of [
  [],
  [{}],
  [...offers, ...offers],
  [{ ...offers[0], cents: -2 }],
  [{ ...offers[0], cents: 0 }],
  [{ ...offers[0], id: "a" }],
]) {
  await assert.rejects(quote({ secret, offers: invalid }));
}
assert.equal((await quote({ secret, offers })).answered, true);
assert.equal((await quote({ secret, offers })).answered, true);
await assert.rejects(quote({ secret, offers: [{ ...offers[0], cents: 555 }] }));
assert.deepEqual(await quote({ secret }), { answered: true });
await setUser(a);
const [row] = await admin({ action: "list" });
assert.deepEqual(row.answer, offers);
assert(!row.digest);
for (const way of ["expiry", "revoke"]) {
  const secret = crypto.randomBytes(32).toString("hex");
  await setUser(a);
  const { id } = await admin({
    ...issue,
    fingerprint: crypto.createHash("sha256").update(secret).digest("hex"),
  });
  if (way === "expiry")
    await db.exec(
      `reset role;update millebox_portal.requests set expires_at=now() where id='${id}'`,
    );
  else await admin({ action: "revoke", request_id: id });
  await setUser();
  await assert.rejects(quote({ secret }));
  await assert.rejects(quote({ secret, offers }));
}
for(let i=0;i<30;i++)await quote({secret}).catch(()=>{})
await assert.rejects(quote({secret}),/limit/)
console.log("SQL OK");
if (process.argv.includes("--bridge")) {
  for await (const line of readline.createInterface({ input: process.stdin })) {
    try {
      const { op, body } = JSON.parse(line);
      const isAdmin = op === "mb_admin_requests";
      await setUser(isAdmin ? a : null);
      console.log(
        JSON.stringify({ data: await (isAdmin ? admin : quote)(body) }),
      );
    } catch (e) {
      console.log(JSON.stringify({ error: e.code || "unknown" }));
    }
  }
}
await db.close();
