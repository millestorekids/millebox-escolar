const $ = (id) => document.getElementById(id),
  uid = () => crypto.randomUUID(),
  previewKey = "millebox:2.0:test:" + URLBASE;
let key = window.milleboxTest.saasPreview ? "mb40:login" :
    URLBASE &&
    (!aiOnly ||
      localStorage.getItem(previewKey) !== null ||
      localStorage.getItem("millebox:2.0") === null) &&
    location.hostname.endsWith(".vercel.app") &&
    location.hostname !== "millebox-escolar.vercel.app"
      ? previewKey
      : "millebox:2.0",
  legacy = window.milleboxTest.saasPreview ? "mb40:unused" : "millebox-v2";
const fresh = () => ({
  version: 2,
  lists: [],
  schools: [],
  suppliers: [],
  clients: [],
  deals: [],
  events: [],
  history: [],
  positions: {},
});
const newList = () => ({
  id: uid(),
  created: Date.now(),
  items: [],
  finance: { margin: 20 },
});
const names = ["lists", "schools", "suppliers", "clients", "deals"];
function validate(x) {
  const validId = (v) =>
    typeof v === "string" && /^[\w-]+$/.test(v) && !(v in Object.prototype);
  const records = (a) =>
    Array.isArray(a) &&
    a.every((i) => validId(i.id) && typeof i.name === "string") &&
    new Set(a.map((i) => i.id)).size === a.length;
  const record = (v) => v && typeof v === "object" && !Array.isArray(v);
  const validMedia = (o) =>
    ["photos", "pendingPhotos"].every(
      (k) =>
        o[k] === undefined ||
        (Array.isArray(o[k]) &&
          o[k].length <= 3 &&
          o[k].every(
            (id) => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id),
          )),
    );
  const validOptions = (i) =>
    validMedia(i) &&
    (i.variants === undefined ||
      (records(i.variants) &&
        i.variants.every(
          (v) =>
            validMedia(v) &&
            Number.isSafeInteger(v.cost) &&
            v.cost > 0 &&
            (!v.supplier || validId(v.supplier)) &&
            ["active", "available", "compatible"].every(
              (k) => typeof v[k] === "boolean",
            ),
        )));
  if (!x.version && Array.isArray(x.items) && records(x.suppliers)) {
    const l = {
      ...newList(),
      name: String(x.school || "Lista recuperada"),
      items: x.items.map((i) => ({ ...i, id: i.id || uid() })),
      finance: { margin: x.margin ?? 20 },
    };
    x = {
      ...fresh(),
      lists: [l],
      selected: l.id,
      current: x.current,
      suppliers: x.suppliers,
    };
  }
  if (
    x.version !== 2 ||
    (x.removedRequests !== undefined &&
      (!Array.isArray(x.removedRequests) ||
        !x.removedRequests.every(validId))) ||
    !names.every((k) => records(x[k])) ||
    !["events", "history"].every(
      (k) => Array.isArray(x[k]) && x[k].every(Boolean),
    ) ||
    !x.positions ||
    typeof x.positions !== "object" ||
    Array.isArray(x.positions) ||
    !Object.values(x.positions).every(record) ||
    !x.lists.every(
      (l) =>
        (!l.portalQuotes ||
          (records(l.portalQuotes) &&
            l.portalQuotes.every((q) => validId(q.sourceId)))) &&
        l.finance &&
        record(l.finance) &&
        records(l.items) &&
        l.items.every(
          (i) =>
            validOptions(i) &&
            (!i.entries ||
              (record(i.entries) && Object.values(i.entries).every(record))) &&
            Number.isSafeInteger(i.qty) &&
            i.qty > 0 &&
            i.prices &&
            typeof i.prices === "object" &&
            !Array.isArray(i.prices) &&
            Object.values(i.prices).every(
              (v) => v === null || (Number.isFinite(v) && v >= 0),
            ),
        ),
    ) ||
    !x.deals.every(
      (d) =>
        Array.isArray(d.lines) &&
        d.lines.every(Boolean) &&
        (d.omitted === undefined ||
          (Array.isArray(d.omitted) &&
            d.omitted.every(
              (i) =>
                typeof i?.name === "string" &&
                Number.isInteger(i.qty) &&
                i.qty > 0 &&
                [
                  "Sem oferta válida",
                  "Fora deste orçamento",
                  "Responsável fornecerá",
                ].includes(i.reason),
            ))) &&
        Number.isFinite(d.cost) &&
        Number.isFinite(d.sale) &&
        validLedger(d) &&
        validDispatch(d),
    )
  )
    throw Error("Arquivo inválido");
  return x;
}
function loadLocal() {
  let raw = localStorage.getItem(key),
    box = raw
      ? JSON.parse(raw)
      : {
          data: localStorage.getItem(legacy)
            ? validate(JSON.parse(localStorage.getItem(legacy)))
            : fresh(),
          revision: 0,
          pending: true,
          token: uid(),
        };
  validate(box.data);
  return { raw, box };
}
function recover() {
  try {
    return loadLocal();
  } catch {
    const damaged = localStorage.getItem(key) ?? localStorage.getItem(legacy);
    if (damaged == null) throw Error("Armazenamento indisponível");
    localStorage.setItem(key + ":recuperacao:" + Date.now(), damaged);
    alert(
      "Não foi possível abrir o rascunho. Uma cópia bruta foi preservada em Configurações. Restaure um backup antes de sincronizar.",
    );
    return {
      raw: localStorage.getItem(key),
      box: {
        damaged: true,
        data: fresh(),
        pending: true,
        token: uid(),
        revision: 0,
      },
    };
  }
}
let { raw, box } = recover();
let s = box.data,
  failed = false,
  cloud = "",
  conflict = null,
  noticeTimer;
function notify(message) {
  (document.querySelector("dialog[open]") || document.body).append($("notice"));
  $("notice").textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("notice").textContent = ""), 4000);
}
function persist() {
  if (box.damaged) {
    status();
    return false;
  }
  try {
    if (localStorage.getItem(key) !== raw) throw Error();
    const next = JSON.stringify(box);
    localStorage.setItem(key, next);
    raw = next;
    failed = false;
  } catch {
    failed = true;
    notify(
      "Armazenamento cheio ou outra aba alterou os dados. Baixe um backup.",
    );
  }
  status();
  return !failed;
}
function save(message) {
  if (message)
    s.events.unshift({ time: Date.now(), message, actor: session?.user.id });
  box.token = uid();
  box.pending = true;
  cloud = conflict ? "Conflito • abra Configurações" : "";
  if (!persist()) return;
  if (window.milleboxTest.orgAuto && orgAuto && tenant && session) return queueOrg();
  if (session && !aiOnly && !conflict) {
    scheduleWrite();
  }
}
function download(name, data, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function backup(data = s) {
  download("millebox-" + Date.now() + ".json", JSON.stringify(data, null, 2));
}
function restore(data, remote) {
  const next = validate(data);
  if (losesPendingPhotos(s, next))
    return notify(
      "Há fotos pendentes neste aparelho. Compare as cotações antes de substituir os dados.",
    );
  if (
    busy ||
    failed ||
    (remote &&
      (!remote.token ||
        remote.revision <= box.revision ||
        losesQuotes(s, next)))
  )
    return notify(
      "Versão indisponível ou desatualizada. Confira a sincronização.",
    );
  if (!remote && !hasData(next) && hasData(s))
    return notify("Backup vazio. Dados existentes preservados.");
  if (!confirm("Guardar uma cópia local do estado atual e abrir estes dados?"))
    return;
  try {
    localStorage.setItem(key + ":copia:" + Date.now(), JSON.stringify(s));
  } catch {
    return notify("Sem espaço para cópia de segurança");
  }
  delete box.damaged;
  s = box.data = next;
  if (remote) {
    box.revision = remote.revision;
    box.token = remote.token;
    box.pending = false;
    conflict = null;
    box.lastSync = Date.now();
    cloud = "";
    delete box.inFlight;
    persist();
  } else save("Backup restaurado");
  go(0);
}
const endpoint = "/rest/v1/millebox_versions";
addEventListener("online", () => {
  status();
  sync();
});
addEventListener("offline", () => status());
addEventListener("beforeunload", (e) => {
  if (failed) {
    e.preventDefault();
    e.returnValue = true;
  }
});
function showConflict() {
  if (!$("conflict")) return;
  $("conflict").innerHTML = conflict
    ? panel(
        "Versões diferentes",
        `<p>Sincronização pausada. Compare as cotações neste aparelho sem selecionar arquivo. O backup JSON não contém as imagens. Mantenha o aplicativo instalado e preserve os dados locais.</p><p>Neste aparelho • revisão ${box.revision} · ${s.suppliers.length} fornecedores · ${s.lists.length} listas<br>Nuvem • revisão ${conflict.revision} · ${esc(conflict.payload.suppliers?.length ?? "—")} fornecedores · ${esc(conflict.payload.lists?.length ?? "—")} listas</p> ${button("Baixar local", "backup")} ${button("Baixar nuvem", "remote")} ${allMedia().some((o) => o.pendingPhotos?.length) ? button("Comparar cotações e fotos", "compareSync") : button("Abrir nuvem", "pull") + button("Manter local", "keep")}`,
      )
    : "";
}
function settings() {
  return !URLBASE
    ? panel(
        "Homologação local",
        "Login, sincronização e IA exigem configuração do Supabase de testes. Use somente dados fictícios.",
      ) + backupSettings()
    : (window.milleboxTest.companyPilotLink
        ? panel("Empresas e equipe", '<p>Empresas independentes com acesso por conta e sincronização automática.</p><a href="/equipes.html" target="_blank" rel="noopener">Abrir empresas compartilhadas</a>') + panel("Empresas e equipe · piloto local", '<p>Use dados fictícios. A equipe simulada não recebe acesso à operação.</p><a href="/empresas.html" target="_blank" rel="noopener">Abrir piloto em outra aba</a>')
        : "") + panel(
        aiOnly ? "Preview • Login e IA reais" : "Conta Supabase",
        (aiOnly
          ? "<p>Use sua conta do MilleBox. Os arquivos enviados serão processados pela IA real. As cotações ficam somente neste navegador. Não use dados de clientes.</p>"
          : "") +
          (session
            ? aiOnly
              ? '<p role="status"><strong>Sessão autenticada</strong> · ' +
                esc(session.user.email) +
                "</p>" +
                button("Sair", "logout", "soft")
              : `${esc(session.user.email)} <div>${button("Sincronizar agora", "sync")} ${button("Sair", "logout", "soft")} ${button("Recuperar versão 1 da nuvem", "old", "soft")}</div>`
            : ""),
      ) + backupSettings();
}
function backupSettings() {
  return (
    '<div id="conflict"></div>' +
    recoveryPanel() +
    panel(
      "Dados neste aparelho",
      `${Object.keys(localStorage)
        .filter((k) => k.startsWith(key + ":recuperacao:") && /:\d+$/.test(k))
        .map((k) => button("Baixar cópia bruta", "raw:" + k.split(":").pop()))
        .join(
          "",
        )} Use um aparelho privado. Os arquivos originais ficam apenas neste navegador. O JSON contém os cadastros e as cotações. ${button("Baixar backup JSON", "backup")} ${button("Exportar CSV da lista", "csv", "soft")}
 <label>Restaurar JSON da versão 1 ou 2<input type=file id=restore accept=".json"></label>
 ${Object.keys(localStorage)
   .filter((k) => k.startsWith(key + ":copia:") && /:\d+$/.test(k))
   .map((k) =>
     button(
       "Recuperar " + date(+k.split(":").pop()),
       "copy:" + k.split(":").pop(),
       "soft",
     ),
   )
   .join("")}`,
    )
  );
}
async function login(e) {
  e.preventDefault();
  const form = e.target;
  form.querySelector("button").disabled = true;
  try {
    const result = await req("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: JSON.stringify({
        email: form.elements.email.value.trim(),
        password: form.elements.password.value,
      }),
    });
    if (!result?.user?.id || !result.access_token)
      throw Error("Sessão inválida");
    if (box.damaged)
      return notify(
        "Cópia local inválida. Preserve o armazenamento e solicite recuperação.",
      );
    if (!window.milleboxTest.saasPreview && box.owner && box.owner !== result.user.id)
      return notify("Este aparelho contém dados de outra conta.");
    if (
      !aiOnly &&
      !box.owner &&
      !confirm("Vincular os dados deste navegador a esta conta?")
    )
      return;
    box.owner = result.user.id;
    session = result;
    remembered = form.elements.remember.checked;
    localStorage.removeItem(authKey);
    sessionStorage.removeItem(authKey);
    rememberSession();
    if (form.elements.recall.checked)
      localStorage.setItem(
        authKey + ":email",
        result.user.email || form.elements.email.value,
      );
    else localStorage.removeItem(authKey + ":email");
    form.reset();
    if(window.milleboxTest.saasPreview) await prepareWorkspace();
    else persist();
    enterPanel();
  } catch {
    session = null;
    notify("Falha de acesso. Confira os dados e a conexão.");
  } finally {
    form.querySelector("button").disabled = false;
  }
}
