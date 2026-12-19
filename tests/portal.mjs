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
await db.exec(fs.readFileSync("migrations/005_choices.sql", "utf8"));
const pilotSQL=fs.readFileSync("migrations/009_homologacao.sql","utf8");
for(let i=0;i<2;i++)assert.equal((await db.exec(pilotSQL)).at(-1).rows[0].estado_009_homologacao,"INSTALADA");
await db.exec(fs.readFileSync("migrations/009_interactive.sql", "utf8"));
await db.exec(fs.readFileSync("migrations/011_class_quotes.sql","utf8"));
await db.exec(fs.readFileSync("migrations/012_quote_controls.sql","utf8"));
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
for (let i = 0; i < 30; i++) await quote({ secret }).catch(() => {});
await assert.rejects(quote({ secret }), /limit/);
await setUser(a);
await db.query("insert into storage.objects values('mb-products',$1)", [
  a + "/" + crypto.randomUUID() + ".jpg",
]);
await setUser(b);
assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
await assert.rejects(
  db.query("insert into storage.objects values('mb-products',$1)", [
    a + "/" + crypto.randomUUID() + ".jpg",
  ]),
);
await setUser(crypto.randomUUID());
await assert.rejects(db.query("select public.mb_choices_admin('list')"));
await assert.rejects(db.query("select * from millebox_portal.class_links"));
await assert.rejects(db.query("select public.mb_class_issue('{}')"));
await setUser();
await assert.rejects(db.query("select * from millebox_portal.class_links"));
await assert.rejects(db.query("select public.mb_class_issue('{}')"));
await assert.rejects(db.query("select public.mb_choices_admin('list')"));
await assert.rejects(db.query("select * from millebox_portal.choice_orders"));
await assert.rejects(db.query("select * from millebox_portal.quote_access"));
await assert.rejects(db.query("select public.mb_quote_manage('list')"));
console.log("SQL OK");

await db.exec(
  `reset role;insert into millebox_portal.inbox(owner_id) values ('${a}')`,
);
const send = ({ person, file_type, encoded }) =>
  one("select public.mb_submit_list($1,$2,$3) as answer", [
    JSON.stringify(person),
    file_type,
    encoded,
  ]);
const manage = ({
  action,
  lead = null,
  expected = null,
  next_status = null,
  fingerprint = null,
  proposal = null,
}) =>
  one("select public.mb_manage_lists($1,$2,$3,$4,$5,$6) as answer", [
    action,
    lead,
    expected,
    next_status,
    fingerprint,
    proposal ? JSON.stringify(proposal) : null,
  ]);
const lookup = ({ secret }) =>
  one("select public.mb_view_estimate($1) as answer", [secret]);
if (!process.argv.includes("--bridge")) {
  const person = {
    name: "Teste",
    whatsapp: "11999999999",
    email: "",
    school: "Escola",
    grade: "1º",
    city: "Teste",
    notes: "",
    mode: "Entrega",
    consent: true,
  };
  const data = {
    person,
    file_type: "application/pdf",
    encoded: Buffer.from("%PDF-1.4\nsynthetic file for test").toString(
      "base64",
    ),
  };
  await setUser();
  await assert.rejects(manage({ action: "list" }), { code: "42501" });
  await assert.rejects(db.exec("select * from millebox_portal.leads"), {
    code: "42501",
  });
  assert.equal(
    (await send({ ...data, person: { ...person, consent: false } })).error,
    "invalid",
  );
  assert.equal(
    (await send({ ...data, file_type: "image/jpeg" })).error,
    "file",
  );
  for (let i = 0; i < 2; i++) assert.equal((await send(data)).received, true);
  assert.equal(
    (await send({ ...data, person: { ...person, name: "Outra" } })).received,
    true,
  );
  assert.equal((await send(data)).error, "limit");
  await setUser(a);
  const reports = await manage({ action: "list" });
  assert.equal(reports.length, 2);
  assert(reports.some((r) => r.duplicate));
  assert(!reports[0].content);
  const lead = reports[0].id;
  await setUser(b);
  assert.deepEqual(await manage({ action: "list" }), []);
  assert.equal(
    (await manage({ action: "file", lead, expected: 1 })).error,
    "stale",
  );
  await setUser(a);
  for (let n = 1; n <= 3; n++)
    assert.equal(
      (await manage({ action: "interpret", lead, expected: n })).data,
      data.encoded,
    );
  assert.equal(
    (await manage({ action: "interpret", lead, expected: 4 })).error,
    "limit",
  );
  await manage({ action: "status", lead, expected: 4, next_status: 3 });
  const proposal = {
    lines: [{ name: "Caderno", qty: 2 }],
    total: 5000,
    privateNote: "interno",
  };
  await manage({
    action: "quote",
    lead,
    expected: 5,
    fingerprint: issue.fingerprint,
    proposal,
  });
  await setUser();
  const result = await lookup({ secret });
  assert.equal(result.total, 5000);
  assert(!result.privateNote && !result.contact);
  await setUser(a);
  await manage({ action: "status", lead, expected: 6, next_status: 8 });
  await setUser();
  assert.equal((await lookup({ secret })).error, "invalid");
  console.log("Parents SQL OK");
}

if (process.argv.includes("--bridge")) {
  for await (const line of readline.createInterface({ input: process.stdin })) {
    try {
      const { op, body } = JSON.parse(line);
      const isAdmin = [
        "mb_admin_requests",
        "mb_manage_lists",
        "mb_choices_admin","mb_pilot009_admin","mb_class_issue","mb_quote_manage",
      ].includes(op);
      await setUser(isAdmin ? a : null);
      console.log(
        JSON.stringify({
          data: await {
            mb_quote_manage:v=>one("select public.mb_quote_manage($1,$2) as answer",[v.op,JSON.stringify(v.payload)]),
            mb_class_issue:v=>one("select public.mb_class_issue($1) as answer",[JSON.stringify(v.payload)]),
            mb_class_choices:v=>one("select public.mb_class_choices($1,$2,$3) as answer",[v.secret,v.op,JSON.stringify(v.payload)]),
            mb_pilot009_admin:v=>one("select public.mb_pilot009_admin($1,$2) as answer",[v.op,JSON.stringify(v.payload)]),
            mb_pilot009:v=>one("select public.mb_pilot009($1,$2,$3) as answer",[v.secret,v.op,JSON.stringify(v.payload)]),
            mb_choices_admin: (v) =>
              one("select public.mb_choices_admin($1,$2) as answer", [
                v.op,
                JSON.stringify(v.payload),
              ]),
            mb_choices: (v) =>
              one("select public.mb_choices($1,$2,$3) as answer", [
                v.secret,
                v.op,
                JSON.stringify(v.payload),
              ]),
            mb_supplier_options: (v) =>
              one("select public.mb_supplier_options($1,$2,$3,$4) as answer", [
                v.secret,
                JSON.stringify(v.offers),
                JSON.stringify(v.conditions),
                JSON.stringify(v.proposals),
              ]),
            mb_admin_requests: admin,
            mb_supplier_quote: quote,
            mb_manage_lists: manage,
            mb_submit_list: send,
            mb_view_estimate: lookup,
          }[op](body),
        }),
      );
    } catch (e) {
      console.log(JSON.stringify({ error: e.code || "unknown" }));
    }
  }
}
await db.close();
