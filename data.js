const $ = (id) => document.getElementById(id),
  uid = () => crypto.randomUUID(),
  previewKey = "millebox:2.0:test:" + URLBASE,
  key = window.milleboxTest?.live005
    ? "mb:loja005"
    : URLBASE &&
        (!aiOnly ||
          localStorage.getItem(previewKey) !== null ||
          localStorage.getItem("millebox:2.0") === null) &&
        location.hostname.endsWith(".vercel.app") &&
        location.hostname !== "millebox-escolar.vercel.app"
      ? previewKey
      : "millebox:2.0",
  legacy = window.milleboxTest?.live005
    ? "mb:loja005:sem-importacao"
    : "millebox-v2";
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
        Number.isFinite(d.cost) &&
        Number.isFinite(d.sale),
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
      box: { data: fresh(), pending: true, token: uid(), revision: 0 },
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
function status() {
  $("status").textContent = failed
    ? "Falha local • baixe um backup agora"
    : (!navigator.onLine
        ? "Sem conexão — dados salvos localmente"
        : cloud || "Salvo neste aparelho") +
      (aiOnly
        ? " • Preview sem sincronização"
        : box.pending
          ? " • Sincronização pendente"
          : "");
  if (session) photoStatus();
}
function persist() {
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
  if (message) s.events.unshift({ time: Date.now(), message });
  box.token = uid();
  box.pending = true;
  cloud = conflict ? "Conflito • abra Configurações" : "";
  if (persist() && session && !aiOnly && !conflict) {
    clearTimeout(timer);
    timer = setTimeout(sync, 800);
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
  if (!confirm("Guardar uma cópia local do estado atual e abrir estes dados?"))
    return;
  try {
    localStorage.setItem(key + ":copia:" + Date.now(), JSON.stringify(s));
  } catch {
    return notify("Sem espaço para cópia de segurança");
  }
  s = box.data = next;
  if (remote) {
    box.revision = remote.revision;
    box.token = remote.token;
    box.pending = false;
    conflict = null;
    cloud = "Salvo na nuvem";
    persist();
  } else save("Backup restaurado");
  go(0);
}
const endpoint = "/rest/v1/millebox_versions";
async function sync() {
  if (
    !storeReady ||
    aiOnly ||
    !session ||
    busy ||
    failed ||
    !navigator.onLine ||
    conflict
  )
    return;
  const user_id = session.user.id;
  if (box.owner && box.owner !== user_id)
    return notify("Rascunho de outra conta. Use um perfil separado.");
  busy = true;
  cloud = "Sincronizando…";
  status();
  try {
    const [row] = await req(
      endpoint +
        "?user_id=eq." +
        encodeURIComponent(user_id) +
        "&order=revision.desc&limit=1",
    );
    if (session?.user.id !== user_id || failed) return;
    if (row && row.token === box.token) {
      box.revision = row.revision;
      box.pending = false;
    } else if ((row?.revision || 0) !== box.revision) {
      if (!row) throw Error("Versão ausente");
      conflict = row;
      cloud = "Conflito • abra Configurações";
      return;
    } else if (!row && !names.some((k) => s[k].length)) {
      box.pending = false;
      cloud = "Sem versão V2 • recupere a V1 em Configurações";
      persist();
      return;
    } else if (box.pending) {
      const token = box.token,
        revision = box.revision + 1;
      const [result] = await req(endpoint, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ user_id, revision, token, payload: s }),
      });
      if (result?.token !== token || result.revision !== revision)
        throw Error();
      box.revision = revision;
      box.pending = token !== box.token;
    }
    cloud = box.pending ? "" : "Salvo na nuvem";
    persist();
  } catch {
    cloud = "Falha na sincronização • verifique conta e migração";
  } finally {
    busy = false;
    status();
    if (page === 10) showConflict();
    clearTimeout(timer);
    if (
      session &&
      !conflict &&
      !failed &&
      navigator.onLine &&
      (box.pending || cloud.startsWith("Falha"))
    )
      timer = setTimeout(sync, cloud ? 15000 : 800);
  }
}
addEventListener("online", () => {
  status();
  sync();
});
addEventListener("offline", status);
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
        `<p>A sincronização e as exclusões estão pausadas. Baixe as duas cópias antes de escolher. Depois, repita a exclusão.</p><p>Neste aparelho • revisão ${box.revision} · ${s.suppliers.length} fornecedores · ${s.lists.length} listas<br>Nuvem • revisão ${conflict.revision} · ${esc(conflict.payload.suppliers?.length ?? "—")} fornecedores · ${esc(conflict.payload.lists?.length ?? "—")} listas</p> ${button("Baixar local", "backup")} ${button("Baixar nuvem", "remote")} ${button("Abrir nuvem", "pull")} ${window.milleboxTest?.live005 ? "" : button("Manter local", "keep")}`,
      )
    : "";
}
function settings() {
  return !URLBASE
    ? panel(
        "Homologação local",
        "Login, sincronização e IA exigem configuração do Supabase de testes. Use somente dados fictícios.",
      ) + backupSettings()
    : panel(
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
              : `${esc(session.user.email)} <div>${button("Sincronizar agora", "sync")} ${button("Sair", "logout", "soft")} ${window.milleboxTest?.live005 ? "" : button("Recuperar versão 1 da nuvem", "old", "soft")}</div>`
            : ""),
      ) + backupSettings();
}
function backupSettings() {
  if (window.milleboxTest?.live005)
    return (
      '<div id="conflict"></div>' +
      panel(
        "Dados reais",
        button("Baixar backup JSON", "backup") +
          button("Exportar CSV da lista", "csv", "soft") +
          "<p>Restauração desativada neste Preview.</p>",
      )
    );
  return (
    '<div id="conflict"></div>' +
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
    if (box.owner && box.owner !== result.user.id)
      return notify("Este aparelho contém dados de outra conta.");
    if (
      !window.milleboxTest?.live005 &&
      !aiOnly &&
      !box.owner &&
      !confirm("Vincular os dados deste navegador a esta conta?")
    )
      return;
    if (window.milleboxTest?.live005 && !(await openStore(result))) return;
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
    persist();
    enterPanel();
  } catch {
    session = null;
    notify("Falha de acesso. Confira os dados e a conexão.");
  } finally {
    form.querySelector("button").disabled = false;
  }
}

// Este Preview nunca cria uma primeira revisão nem importa os dados de outra origem.
let storeReady = !window.milleboxTest?.live005;
if (!storeReady) $("realWarning").hidden = false;
async function openStore(auth) {
  storeReady = false;
  try {
    const get = async (path, opts = {}) => {
      const r = await fetch(URLBASE + path, {
        ...opts,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(25000),
        headers: { ...headers(), Authorization: "Bearer " + auth.access_token },
      });
      if (!r.ok) throw Error();
      return r.json();
    };
    // Esta consulta é exclusiva dos operadores da 005 e não cria links.
    const check = await get("/rest/v1/rpc/mb_choices_admin", {
      method: "POST",
      body: JSON.stringify({ op: "proposals", payload: { list: "" } }),
    });
    if (!Array.isArray(check)) throw Error();
    const [row] = await get(
      endpoint +
        "?user_id=eq." +
        encodeURIComponent(auth.user.id) +
        "&order=revision.desc&limit=1",
    );
    if (
      !row ||
      row.user_id !== auth.user.id ||
      !row.token ||
      !(row.revision > 0) ||
      failed ||
      localStorage.getItem(key) !== raw
    )
      throw Error();
    const data = validate(row.payload);
    const pending = box.owner && box.pending && box.token !== row.token;
    if (
      !confirm(
        "Dados reais • revisão " +
          row.revision +
          " • " +
          data.lists.length +
          " lista(s) e " +
          data.suppliers.length +
          " fornecedor(es). " +
          (pending ? "Há alterações locais pendentes. " : "") +
          "Feche a edição nos outros aparelhos. Continuar com sincronização real?",
      )
    )
      return false;
    if (localStorage.getItem(key) !== raw) throw Error();
    if (pending) {
      if (box.revision !== row.revision) {
        conflict = row;
        cloud = "Conflito • abra Configurações";
      }
    } else {
      s = data;
      box = {
        owner: auth.user.id,
        revision: row.revision,
        token: row.token,
        data,
        pending: false,
      };
      if (!persist()) throw Error();
      conflict = null;
    }
    storeReady = true;
    return true;
  } catch {
    notify(
      "Acesso pausado. Confira a migração 005, o operador e a revisão da nuvem.",
    );
    return false;
  }
}
