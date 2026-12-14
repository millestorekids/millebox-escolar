import { mkdirSync, copyFileSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const production = process.env.VERCEL_ENV === "production";
if (production && process.env.MB_V2_RELEASE !== "versions-001-approved")
  throw Error("Produção bloqueada até aprovação do backup e da migração 001.");

// A mesma chave publicável de navegador distribuída na v1. Nunca usar service_role.
// A origem é fixa e a API do Preview aceita somente autenticação e quick-endpoint.
// Exclusivo da branch de validação. Não promover este build.
if (production) throw Error("Homologação não pode ser publicada em produção");
const pilot = process.env.VERCEL_ENV === "preview" &&
  process.env.VERCEL_GIT_COMMIT_REF === "homologacao/validar-v22";
const client = {
  pilot,
  syncEnabled: pilot,
  portalEnabled: pilot,
  url: "https://jgscnjvsaekxzddyxjdh.supabase.co",
  key: "sb_publishable_9GeVoz4DSvMF2MDTxLsSCQ_F1Yqtd73",
};
if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(client.key))
  throw Error("Configuração pública inválida");
const config = "window.milleboxTest=" + JSON.stringify(client);
const assets = [
  "style.css",
  "kit.svg",
  "manifest.webmanifest",
  "icone.svg",
  "api.js",
  "app.js",
  "data.js",
  "quote.js",
  "sales.js",
  "start.js",
  "prices.js",
  "requests.js",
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
writeFileSync("dist/config.js", config);
writeFileSync("dist/index.html", html);
writeFileSync(
  "dist/entrar.html",
  html.replace("<body>", '<body data-login="true">'),
);
writeFileSync("dist/sw.js", worker);
