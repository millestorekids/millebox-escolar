const URLBASE = window.milleboxTest?.url || "";
const aiOnly =
  window.milleboxTest?.syncEnabled !== true &&
  (window.milleboxTest?.saasPreview || URLBASE === "https://jgscnjvsaekxzddyxjdh.supabase.co");
let session = null,
  timer = null,
  busy = false;
const publishable = window.milleboxTest?.key || "";
function headers() {
  return {
    apikey: publishable.trim(),
    ...(session?.access_token
      ? { Authorization: "Bearer " + session.access_token }
      : {}),
    "Content-Type": "application/json",
  };
}
let refreshing = null;
async function refresh() {
  if (
    !session ||
    !session.expires_at ||
    session.expires_at > Date.now() / 1000 + 60
  )
    return;
  if (!refreshing)
    refreshing = (async () => {
      let r = await fetch(URLBASE + "/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        signal: AbortSignal.timeout(30000),
        headers: { apikey: publishable, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      });
      if (!r.ok) {
        if (session && [400, 401, 403].includes(r.status)) lockAccount();
        throw Error("Sessão expirada — entre novamente");
      }
      let result = await r.json();
      if (!session || result.user.id !== session.user.id) throw Error();
      session = result;
      rememberSession();
    })().finally(() => (refreshing = null));
  await refreshing;
}
async function req(path, opts = {}) {
  if (
    aiOnly &&
    !(window.milleboxTest.teamInvites && window.milleboxTest.saasCloud && path==="/rest/v1/rpc/mb_invites" && opts.method==="POST") &&
    !(window.milleboxTest.saasCloud && path==="/rest/v1/rpc/mb_workspace" && opts.method==="POST") &&
    !(window.milleboxTest.quotePreview && path==="/rest/v1/rpc/mb_pilot009_admin" && opts.method==="POST") &&
    !(window.milleboxTest.schoolPilot && path === "/rest/v1/rpc/mb_school_admin" && opts.method === "POST") &&
    ![
      "/auth/v1/token?grant_type=password",
      "/functions/v1/quick-endpoint",
      "/auth/v1/user",
    ].includes(path)
  )
    throw Error("Banco desativado no Preview");
  if (!URLBASE || !publishable) throw Error("Homologação local");
  if (!path.startsWith("/auth/")) await refresh();
  let r = await fetch(URLBASE + path, {
    signal: AbortSignal.timeout(60000),
    ...opts,
    headers: { ...headers(), ...opts.headers },
  });
  if (r.status === 401 && session && path === "/auth/v1/user" && !opts.method)
    lockAccount();
  if (!r.ok) throw Error("HTTP " + r.status);
  return r.status === 204 ? null : r.json();
}
const SEED = [
  [1, "Estojo grande com 3 divisórias"],
  [3, "Lápis preto nº 02 (não trazer lapiseira)"],
  [2, "Borracha grande e macia"],
  [1, "Caneta marca-texto"],
  [1, "Apontador com depósito"],
  [1, "Régua 20 cm"],
  [1, "Caixa de lápis de cor"],
  [1, "Caixa de canetinha hidrocor"],
  [1, "Bloco de papel Canson"],
  [2, "Tubo de cola bastão grande"],
  [2, "Tubo de cola líquida pequeno"],
  [1, "Tesoura escolar sem ponta"],
  [3, "Caderno capa dura grande espiral 48 folhas"],
  [2, "Pincel chato nº 6"],
  [1, "Pote de guache grande amarelo"],
  [1, "Caderno de desenho 98 folhas grande capa dura"],
  [1, "Pasta fina com elástico"],
  [1, "Pasta catálogo com 50 plásticos"],
  [1, "Livro de leitura adequado à faixa etária para biblioteca da sala"],
  [1, "Bloco de papel Lumi Paper"],
  [1, "Material dourado individual de madeira 62 peças"],
  [1, "Pote de massinha 500 g UTIGUTI"],
  [1, "Repelente"],
  [1, "Protetor solar"],
  [1, "Garrafa de água (evitar acrílico)"],
  [1, "Flauta doce soprano Yamaha Germânica"],
  [1, "Pasta fina com elástico — música"],
];
