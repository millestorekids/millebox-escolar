import { mkdirSync, copyFileSync, writeFileSync, readFileSync } from "node:fs";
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
const config = "window.milleboxTest=" + JSON.stringify({ url, key });
writeFileSync("dist/config.js", config);
writeFileSync(
  "dist/sw.js",
  readFileSync("sw.js", "utf8").replace(
    "millebox-shell-dev",
    "millebox-shell-" + hash.update(config).digest("hex").slice(0, 16),
  ),
);
