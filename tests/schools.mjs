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
await db.exec(`create schema millebox_portal;
create table millebox_portal.managers(user_id uuid primary key);
insert into millebox_portal.managers values ('${a}'),('${b}');`);
const check=async()=> (await db.query(fs.readFileSync("migrations/check_schools.sql","utf8"))).rows[0].estado_007;
assert.equal(await check(),"AUSENTE");
await db.exec(fs.readFileSync("migrations/007_schools.sql","utf8"));
assert.equal(await check(),"INSTALADA");
const user=async id=>db.exec(`reset role;set role authenticated;set app.uid='${id}';`);
const admin=async(op,doc={})=>(await db.query("select public.mb_school_admin($1,'school',$2) as x",[op,JSON.stringify(doc)])).rows[0].x;
const submit=async(key,doc=null)=>(await db.query("select public.mb_school_submit($1,$2) as x",[key,doc?JSON.stringify(doc):null])).rows[0].x;
const invite=async()=>{
 const key=crypto.randomBytes(32).toString('hex');
 await admin("create",{title:"Teste",fingerprint:crypto.createHash("sha256").update(key).digest("hex")});
 return key;
};
await user(c);await assert.rejects(admin("list"));
await user(a);
const key=await invite(), revoked=await invite();
await admin('revoke',{id:(await admin('list'))[0].id});
await user(b);assert.deepEqual(await admin("list"),[]);
await db.exec("reset role;set role anon");
await assert.rejects(admin("list"));
await assert.rejects(db.query("select * from millebox_portal.school_invitations"));
assert.equal(await submit(revoked),null);
assert.deepEqual(await submit(key),{title:"Teste"});
const doc={year:"2027",grade:"2",group:"A",items:[{qty:2,name:"Lápis"}]};
assert.equal(await submit(key,{...doc,phone:"x"}),null);
assert.equal(await submit(key,{...doc,items:[]}),null);
assert.deepEqual(await submit(key,doc),{ok:true});
assert.equal(await submit(key,doc),null);
await user(a);assert.deepEqual((await admin("list")).find(x=>!x.revoked).submission,doc);
console.log("OK SQL, isolamento, permissões, revogação, envio único");

// O piloto usa uma escola distinta das fixtures das verificações SQL acima.
if (process.argv.includes("--bridge")) {
  const { createInterface } = await import("node:readline");
  for await (const line of createInterface({ input: process.stdin })) {
    const { rpc, payload } = JSON.parse(line);
    let result;
    if (rpc === "expireFixture") {
      await db.exec("reset role");
      result = (await db.query(
        "update millebox_portal.school_invitations set expires=now()-interval '1 minute' where school='pilot31_test' and not revoked and submission is null returning id",
      )).rows.length;
    } else if (rpc === "admin") {
      await user(a);
      result = (await db.query(
        "select public.mb_school_admin($1,$2,$3) as x",
        [payload.op, payload.sid, JSON.stringify(payload.params)],
      )).rows[0].x;
    } else {
      assert.equal(rpc, "submit");
      await db.exec("reset role;set role anon");
      result = await submit(payload.secret, payload.doc);
    }
    console.log(JSON.stringify(result));
  }
}
await db.close();
