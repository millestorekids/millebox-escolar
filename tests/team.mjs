import { createRequire } from "node:module";
import fs from "node:fs";
import assert from "node:assert/strict";
import crypto from "node:crypto";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const db = new PGlite();
const [a, b, c, d] = Array.from({ length: 4 }, () => crypto.randomUUID());
await db.exec(`create role anon;create role authenticated;create schema auth;
create table auth.users(id uuid primary key);
insert into auth.users values ('${a}'),('${b}'),('${c}'),('${d}');
create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
grant usage on schema auth to authenticated;`);
for (const f of ["001_millebox_versions", "006_team_sync"])
  await db.exec(fs.readFileSync("migrations/" + f + ".sql", "utf8"));
await db.exec(
  `insert into public.mb_team_members values ('${b}','${a}','editor'),('${d}','${a}','admin')`,
);
const user = (id) => db.exec(`set role authenticated;set app.uid='${id}'`);
const insert = (n) =>
  db.exec(
    `insert into millebox_versions(user_id,revision,token,payload) values ('${a}',${n},gen_random_uuid(),'{"version":2}')`,
  );
const read = async (sql = "select * from millebox_versions") =>
  (await db.query(sql)).rows;
await user(a);
await insert(1);
await user(b);
assert.equal((await read()).length, 1);
await insert(2);
await assert.rejects(insert(2));
await assert.rejects(
  db.exec(
    `insert into millebox_versions values ('${a}',3,gen_random_uuid(),'{"version":2}',now(),'${a}')`,
  ),
);
await assert.rejects(db.exec("update mb_team_members set enabled=false"));
assert.equal((await read("select * from mb_team_roster()")).length, 0);
await user(d);
assert.equal((await read("select * from mb_team_roster()")).length, 2);
await user(a);
assert.equal(
  (await read("select actor_id from millebox_versions where revision=2"))[0]
    .actor_id,
  b,
);
await user(c);
assert.equal((await read()).length, 0);
await assert.rejects(insert(3));
await db.exec("set role anon");
await assert.rejects(read());
await db.exec("reset role;update mb_team_members set enabled=false");
await user(b);
assert.equal((await read()).length, 0);
await assert.rejects(insert(3));
if (process.argv.includes("--bridge")) {
  const { createInterface } = await import("node:readline");
  await db.exec("reset role;update mb_team_members set enabled=true");
  const owner = crypto.randomUUID();
  await db.query("insert into auth.users values ($1)", [owner]);
  await db.query("update mb_team_members set owner_id=$1", [owner]);
  console.log(JSON.stringify([owner, b, c]));
  for await (const line of createInterface({ input: process.stdin })) {
    const { actor, owner, body, team, revision } = JSON.parse(line);
    await user(actor);
    try {
      const result = team
        ? await db.query(
            "select owner_id from mb_team_members where member_id=$1",
            [actor],
          )
        : body
          ? await db.query(
              "insert into millebox_versions(user_id,revision,token,payload) values ($1,$2,$3,$4) returning *",
              [
                body.user_id,
                body.revision,
                body.token,
                JSON.stringify(body.payload),
              ],
            )
          : await db.query(
              "select * from millebox_versions where user_id=$1 and ($2::bigint is null or revision=$2) order by revision desc limit 1",
              [owner, revision ?? null],
            );
      console.log(JSON.stringify(result.rows));
    } catch (e) {
      console.log(JSON.stringify({ code: e.code }));
    }
  }
}
await db.exec(
  "reset role; create table public.quotation_drafts(user_id uuid);create schema millebox_portal; create table millebox_portal.managers(user_id uuid)",
);
await db.exec(fs.readFileSync("docs/auditoria-sync.sql", "utf8"));
await db.close();
console.log(
  "SQL OK titular, admin, editor, ator, concorrência, isolamento, revogação",
);
