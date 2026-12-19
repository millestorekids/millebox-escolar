import assert from "node:assert/strict";
import handler from "../api/bi.js";
const data = {
  sales: 80,
  cost: 60,
  profit: 20,
  contribution: 20,
  gap: 0,
  buying: 60,
  forecast: 0,
  pending: 0,
  quotes: 1,
  converted: 1,
  orders: 1,
  open: 0,
};
const call = (body = data, authorization = "Bearer mock") =>
  handler(
    { method: "POST", headers: { authorization }, body },
    {
      setHeader() {},
      status(code) {
        return { json: (out) => ({ code, out }) };
      },
    },
  );
delete process.env.GEMINI_API_KEY;
assert.equal((await call()).code, 503);
process.env.GEMINI_API_KEY = "demo";
process.env.MB_BI_USER_IDS = "allowed";
assert.equal((await call(data, "")).code, 401);
assert.equal((await call({ ...data, name: "private" })).code, 400);
let uid = "other";
globalThis.fetch = async (url, init) => {
  if (url.endsWith("/auth/v1/user")) return Response.json({ id: uid });
  assert(
    !init.headers.Authorization &&
      !init.body.includes("mock") &&
      !init.body.includes("allowed"),
  );
  return Response.json({
    candidates: [{ content: { parts: [{ text: "Teste" }] } }],
  });
};
assert.equal((await call()).code, 403);
uid = "allowed";
assert.equal((await call()).out.advice, "Teste");
assert.equal((await call()).code, 429);
console.log(
  "OK Gemini simulado, sessão, operador, restrição de dados e limite",
);
const buy = {
  purchase: 5000,
  freight: 0,
  discount: 0,
  suppliers: 1,
  missing: 0,
  belowMinimum: 1,
  units: 2,
  budget: 0,
  savings: 0,
  confirmed: 0,
  priority: 0,
};
const buyerCall = (body) =>
  handler(
    {
      method: "POST",
      headers: { authorization: "Bearer mock" },
      query: { mode: "buyer" },
      body,
    },
    {
      setHeader() {},
      status(code) {
        return { json: (out) => ({ code, out }) };
      },
    },
  );
assert.equal((await buyerCall({ ...buy, student: "X" })).code, 400);
assert.equal((await buyerCall({ ...buy, purchase: "free" })).code, 400);
uid = "buyer";
process.env.MB_BI_USER_IDS = "buyer";
assert.equal((await buyerCall(buy)).code, 200);
console.log("OK agente, contrato numérico e autorização");
