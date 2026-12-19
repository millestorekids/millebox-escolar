import { mkdirSync, copyFileSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const production = process.env.VERCEL_ENV === "production";
if (production && process.env.MB_V2_RELEASE !== "versions-001-approved")
  throw Error("Produção bloqueada até aprovação do backup e da migração 001.");

// A mesma chave publicável de navegador distribuída na v1. Nunca usar service_role.
// A origem é fixa e a API do Preview aceita somente autenticação e quick-endpoint.
const client = {
  syncEnabled: production,
  parentsEnabled:
    production && process.env.MB_PARENT_RELEASE === "parents-004-approved",
  portalEnabled:
    production && process.env.MB_SUPPLIER_RELEASE === "portal-003-approved",
  url: "https://jgscnjvsaekxzddyxjdh.supabase.co",
  key: "sb_publishable_9GeVoz4DSvMF2MDTxLsSCQ_F1Yqtd73",
};
if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(client.key))
  throw Error("Configuração pública inválida");
// Em Preview, a integração completa só pode usar outro projeto.
client.choicesEnabled =
  production && client.parentsEnabled && client.portalEnabled &&
  (process.env.MB_CHOICES_RELEASE ?? "choices-005") === "choices-005";
client.saasPreview = process.env.VERCEL_ENV==="preview" && ["feature/v40-convites","feature/v40-saas","feature/v40-autosync"].includes(process.env.VERCEL_GIT_COMMIT_REF);
if (!production && process.env.MB_TEST_URL) {
  const { MB_TEST_URL: url, MB_TEST_PUBLIC_KEY: key } = process.env;
  if (
    url === client.url ||
    !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) ||
    !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)
  )
    throw Error("Projeto de teste inválido");
  if(client.saasPreview) Object.assign(client,{url,key});
  else Object.assign(client, {
    url,
    key,
    syncEnabled: true,
    portalEnabled: true,
    parentsEnabled: true,
    choicesEnabled: true,
  });
}
client.schoolPilot = process.env.VERCEL_ENV === "preview" &&
  process.env.VERCEL_GIT_COMMIT_REF === "feature/v31-escolas" &&
  !client.syncEnabled;
client.schoolsEnabled = client.schoolPilot ||
  (client.syncEnabled && process.env.MB_SCHOOL_RELEASE === "schools-007");
client.shopReadOnly = !client.syncEnabled && process.env.VERCEL_ENV === "preview" &&
  process.env.VERCEL_GIT_COMMIT_REF === "feature/v32-loja";
client.shopEnabled = client.syncEnabled && process.env.MB_SHOP_RELEASE === "shop-008";
client.quotePreview = !client.syncEnabled && process.env.VERCEL_ENV==="preview" && process.env.VERCEL_GIT_COMMIT_REF==="feature/v311-interativo";
client.flexible = (!client.syncEnabled && process.env.VERCEL_ENV === "preview" && ["fix/familia-parcial","feature/v401-turma"].includes(process.env.VERCEL_GIT_COMMIT_REF)) || client.quotePreview || (client.choicesEnabled && process.env.MB_FLEX_RELEASE==="flex-009");
client.budgetDemo = !client.syncEnabled && process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "fix/orcamento-aluno";
client.mapReadOnly = !client.syncEnabled && process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "fix/mapa-fornecedores";
client.teamSync = client.syncEnabled && process.env.MB_TEAM_SYNC === "006";
client.biPreview = !client.syncEnabled && process.env.VERCEL_ENV==="preview" && process.env.VERCEL_GIT_COMMIT_REF==="feature/v33-bi";
client.buyerPreview = !client.syncEnabled && process.env.VERCEL_ENV==="preview" && process.env.VERCEL_GIT_COMMIT_REF==="feature/v34-agente";
client.saasCloud = client.saasPreview && !!process.env.MB_TEST_URL && process.env.MB_SAAS_RELEASE==="pilot-010";
client.companyPilotLink = production;
client.orgAuto = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "feature/v40-autosync";
client.quoteControls = (production && process.env.MB_QUOTE_RELEASE==="quotes-012") || (!production && process.env.VERCEL_GIT_COMMIT_REF==="feature/v402-orcamentos");
if(client.quoteControls && !client.syncEnabled) {client.budgetDemo = true;client.flexible=true;}
client.inviteDemo = client.saasPreview && process.env.VERCEL_GIT_COMMIT_REF==="feature/v40-convites";
if(client.inviteDemo) Object.assign(client,{teamInvites:true,saasCloud:false,syncEnabled:false,orgAuto:false});
const config = "window.milleboxTest=" + JSON.stringify(client);
const assets = [
  "style.css",
  "kit.svg",
  "manifest.webmanifest",
  "icone.svg",
  "api.js",
  "app.js",
  "payments.js",
  "logistics.js",
  "data.js",
  "sync.js",
  "quote.js",
  "sales.js",
  "map-preview.js",
  "account.js",
  "product-image.js",
  "variants.js",
  "families.js",
  "quote-controls.js",
  "bank.js",
  "smart.js",
  "purchases.js",
  "messages.js",
  "bi.js",
  "buyer.js",
  "saas.js",
  "invites.js",
  "start.js",
  "prices.js",
  "requests.js",
  "parents.js",
  "shop.js", "shop-local.js", "loja.html", "loja.js", "loja.css",
  "schools.js", "escola.html", "escola.js",
  "escolhas.html",
  "escolhas.js",
  "supplier-options.js",
  "pais.html",
  "orcamento.html",
  "public.js",
  "fornecedor.html",
  "fornecedor.js",
];
const hash = createHash("sha256").update(config);
for (const name of [...assets, "index.html", "sw.js"])
  hash.update(readFileSync(name));
const version = hash.digest("hex").slice(0, 16);
const html = readFileSync("index.html", "utf8").replace(
  /(src|href)="(([.][/])?[^"]+)"/g,
  '$1="$2?v=' + version + '"',
);
const worker = readFileSync("sw.js", "utf8")
  .replace("millebox-shell-dev", "millebox-shell-" + version)
  .replace(
    'const buildQuery = "";',
    'const buildQuery = "?v=' + version + '";',
  );
if (!worker.includes("?v=" + version)) throw Error("Versão offline ausente");
mkdirSync("dist", { recursive: true });
for (const file of assets) copyFileSync(file, "dist/" + file);
if (!production && !client.syncEnabled && process.env.VERCEL_GIT_COMMIT_REF === "feature/variacao-principal")
  copyFileSync("tests/cadernos.json", "dist/cadernos.json");
if (!production && !client.syncEnabled && process.env.VERCEL_GIT_COMMIT_REF === "feature/v32-loja")
  copyFileSync("tests/smart.json", "dist/kit-teste.json");
writeFileSync("dist/config.js", config);
writeFileSync("dist/index.html", html);
writeFileSync(
  "dist/entrar.html",
  html.replace("<body>", '<body data-login="true">'),
);
writeFileSync("dist/sw.js", worker);

// A entrada operacional continua com a configuração original e o piloto é local.
if (production || client.orgAuto) {
  const pilot = {url: client.url, key: client.key, syncEnabled: false,
    saasPreview: true, saasCloud: false, companyPilotLocal: true};
  const shared = {...pilot, teamInvites:production && process.env.MB_INVITE_RELEASE==="invites-013", companyPilotLocal:false, saasCloud:true, orgAuto:production || client.orgAuto, operational:production};
  writeFileSync("dist/equipes-config.js", "window.milleboxTest=" + JSON.stringify(shared));
  writeFileSync("dist/equipes.html", html.replace('src="config.js?', 'src="equipes-config.js?')
    .replace('<meta charset="utf-8" />', `<meta charset="utf-8" /><meta http-equiv="Content-Security-Policy" content="script-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'self'; img-src 'self' blob: data: ${client.url}; connect-src 'self' ${client.url}">`));
  if (client.orgAuto) writeFileSync("dist/index.html", readFileSync("dist/equipes.html"));
  writeFileSync("dist/empresas-config.js", "window.milleboxTest=" + JSON.stringify(pilot));
  writeFileSync("dist/empresas.html", html.replace('src="config.js?', 'src="empresas-config.js?'));
}
