import { mkdirSync, copyFileSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
const {
  VERCEL_ENV,
  MB_TEST_URL: url = "",
  MB_TEST_PUBLISHABLE_KEY: key = "",
} = process.env;
if (VERCEL_ENV === "production")
  throw Error("Esta branch é exclusiva de homologação.");
if (
  (url || key) &&
  (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
    url.includes("jgscnjvsaekxzddyxjdh") ||
    !/^sb_publishable_[\w-]+$/.test(key))
)
  throw Error("Configure apenas o projeto isolado e sua chave publicável.");
mkdirSync("dist", { recursive: true });
const assets = [
  "index.html",
  "api.js",
  "app.js",
  "data.js",
  "quote.js",
  "sales.js",
  "start.js",
  "style.css",
  "kit.svg",
  "manifest.webmanifest",
  "icone.svg",
];
const hash = createHash("sha256");
for (const name of assets) {
  copyFileSync(name, "dist/" + name);
  hash.update(readFileSync(name));
}
// O Preview da branch aprovada só usa Auth e IA do projeto existente.
let client = { url, key };
if (
  !url &&
  VERCEL_ENV === "preview" &&
  process.env.VERCEL_GIT_COMMIT_REF === "feature/millebox-v2"
) {
  const source = execFileSync(
    "git",
    ["show", "e8927fea0755b983b81d0a5bb8a9b0e9b0003229:index.html"],
    { encoding: "utf8" },
  );
  const publicClient = source.match(
    /pub[.]value='(sb_publishable_[a-zA-Z0-9_-]+)'/,
  );
  if (!publicClient) throw Error("Configuração pública v1 indisponível");
  client = {
    url: "https://jgscnjvsaekxzddyxjdh.supabase.co",
    key: publicClient[1],
  };
  console.log("Preview com autenticação e IA. Banco de cotações desabilitado.");
}
const config = "window.milleboxTest=" + JSON.stringify(client);
writeFileSync("dist/config.js", config);
writeFileSync(
  "dist/sw.js",
  readFileSync("sw.js", "utf8").replace(
    "millebox-shell-dev",
    "millebox-shell-" + hash.update(config).digest("hex").slice(0, 16),
  ),
);
