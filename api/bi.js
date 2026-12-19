// A chave do modelo e a lista de operadores são exclusivas do servidor.
const fields = [
  "sales",
  "cost",
  "profit",
  "contribution",
  "gap",
  "buying",
  "forecast",
  "pending",
  "quotes",
  "converted",
  "orders",
  "open",
];
const recent = new Map();
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const fail = (status) => res.status(status).json({ error: "unavailable" });
  if (req.method !== "POST") return fail(405);
  const auth = req.headers.authorization || "";
  if (!/^Bearer [\w.-]+$/.test(auth)) return fail(401);
  const buyer = req.query?.mode === "buyer";
  const allowedFields = buyer
    ? [
        "purchase",
        "freight",
        "discount",
        "suppliers",
        "missing",
        "belowMinimum",
        "units",
        "budget",
        "savings",
        "confirmed",
        "priority",
      ]
    : fields;
  const data = req.body;
  if (
    !data ||
    typeof data !== "object" ||
    Object.keys(data).length !== allowedFields.length ||
    allowedFields.some((k) => !Number.isSafeInteger(data[k]))
  )
    return fail(400);
  const key = process.env.GEMINI_API_KEY,
    allowed = process.env.MB_BI_USER_IDS?.split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  if (!key || !allowed?.length) return fail(503);
  try {
    const user = await fetch(
      "https://jgscnjvsaekxzddyxjdh.supabase.co/auth/v1/user",
      {
        headers: {
          Authorization: auth,
          apikey: "sb_publishable_9GeVoz4DSvMF2MDTxLsSCQ_F1Yqtd73",
        },
        signal: AbortSignal.timeout(7000),
        redirect: "error",
      },
    );
    if (!user.ok) return fail(401);
    const { id } = await user.json();
    if (!allowed.includes(id)) return fail(403);
    if (Date.now() - (recent.get(id) || 0) < 15000) return fail(429);
    recent.set(id, Date.now());
    const model = process.env.MB_BI_MODEL || "gemini-2.5-flash";
    const result = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" +
        encodeURIComponent(model) +
        ":generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        redirect: "error",
        signal: AbortSignal.timeout(21000),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: buyer
                    ? "Atue como agente de compras escolares. Em até três passos curtos em português brasileiro, explique a prioridade e os riscos do plano e sugira uma abordagem de negociação. Use só estes agregados. Valores em centavos, converta em reais. purchase é o custo dos itens cobertos, já com freight e discount. suppliers indica lojas, missing materiais sem oferta, belowMinimum lojas abaixo do mínimo informativo, units unidades. budget zero significa sem limite informado. savings é economia contra loja única com cobertura equivalente, -1 significa sem comparação. priority 1 prioriza menos lojas, 0 menor custo. confirmed 1 significa pedidos já aprovados, com custos brutos e logística a confirmar, sem trocar produtos. Não declare que executou ações nem invente dados. " +
                      JSON.stringify(data)
                    : "Como analista de materiais escolares, sugira três ações curtas em português brasileiro a partir destes indicadores. Valores em centavos, apresente reais. sales e cost são vendas e custos previstos, profit é lucro realizado em entregas, contribution é contribuição estimada, buying é custo de compras confirmadas, gap é capital a cobrir, pending é custo aguardando pagamento, forecast é demanda potencial. quotes, converted, orders e open são contagens de propostas, convertidas, vendas e propostas abertas. Não invente tendências nem metas. Sem dados, indique o que registrar. " +
                      JSON.stringify(data),
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.2, maxOutputTokens: 1600 },
        }),
      },
    );
    if (!result.ok) return fail(502);
    const advice = (await result.json()).candidates?.[0]?.content?.parts
      ?.filter((x) => !x.thought)
      .map((x) => x.text)
      .join("")
      .trim();
    if (!advice) return fail(502);
    return res.status(200).json({ advice: advice.slice(0, 3000) });
  } catch {
    return fail(502);
  }
};
