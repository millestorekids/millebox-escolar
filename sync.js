// A fila persistente é o snapshot mais recente, com token estável até a próxima edição.
const hasData = (x) =>
  names.some((k) => x[k].length) || x.history.length || x.events.length;
let firstDirty = 0,
  syncError = "",
  retryCount = 0;
function scheduleWrite() {
  firstDirty ||= Date.now();
  clearTimeout(timer);
  timer = setTimeout(
    sync,
    Math.min(800, Math.max(0, 5000 - (Date.now() - firstDirty))),
  );
}
function status() {
  const alert =
    failed || box.damaged || conflict || syncError || !navigator.onLine ||
    (window.milleboxTest.orgAuto && window.milleboxTest.saasCloud && (orgIssue || orgRun?.error));
  const state =
    failed || box.damaged
      ? "Erro local • preserve o backup"
      : aiOnly
        ? window.milleboxTest.saasCloud
          ? window.milleboxTest.orgAuto && tenant ? orgStatus() : tenant ? box.pending ? "Alterações locais · publique em Empresas e equipe" : "Empresa · revisão " + box.revision : "Rascunho pessoal · local"
          : "Preview sem sincronização"
        : !navigator.onLine
          ? "Sem conexão com a internet • salvo neste dispositivo"
          : conflict
            ? "Conflito • abra Configurações"
            : busy
              ? "Sincronizando com a nuvem"
              : syncError
                ? "Erro de sincronização"
                : cloud || "Salvo neste dispositivo";
  $("status").dataset.alert = String(!!alert);
  $("status").textContent =
    state +
    (box.pending && !aiOnly ? " • Alterações pendentes" : "") +
    (box.lastSync ? " • Última sincronização " + date(box.lastSync) : "");
  $("syncInfo").hidden = !session;
  $("syncNow").hidden = !session || aiOnly;
  $("syncNow").disabled = busy;
  if (session) photoStatus();
  if (window.milleboxTest.orgAuto && window.milleboxTest.saasCloud) orgBanner();
}
function syncInfo() {
  if (window.milleboxTest.orgAuto && window.milleboxTest.saasCloud && tenant) return orgInfo();
  edit(
    "Sincronização",
    `<p>${esc($("status").textContent)}</p><p>${esc(location.hostname)} · revisão local ${box.revision} · ${box.scope && box.scope !== session.user.id ? "Equipe" : "Conta individual ou titular"}</p>
 <p>${esc(syncError || (conflict ? "A nuvem tem outra versão. Compare em Configurações antes de escolher." : aiOnly ? "Este Preview salva dados comerciais apenas neste dispositivo." : "O envio automático exige conexão e sessão válida."))}</p>${button("Baixar backup JSON", "backup", "soft")}`,
    () => {
      page = 10;
    },
    "Configurações",
  );
}
const sameJSON = (a, b) => {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== "object" ||
    typeof b !== "object" ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => Object.hasOwn(b, k) && sameJSON(a[k], b[k]))
  );
};
async function scopeFor(user) {
  if (!window.milleboxTest?.teamSync) return user;
  const rows = await req(
    "/rest/v1/mb_team_members?select=owner_id&member_id=eq." +
      encodeURIComponent(user),
  );
  if (
    !Array.isArray(rows) ||
    rows.length > 1 ||
    (rows.length && !rows[0].owner_id)
  )
    throw Error("Equipe inválida");
  return rows[0]?.owner_id || user;
}
function validRow(row, owner) {
  if (
    !row ||
    row.user_id !== owner ||
    !Number.isSafeInteger(row.revision) ||
    row.revision < 1 ||
    !row.token ||
    row.payload?.version !== 2
  )
    throw Error("Resposta inválida");
  validate(row.payload);
}
// Pausar se uma revisão remover uma coleção inteira ou respostas já salvas.
function* photoLinks(data) {
  for (const l of data.lists)
    for (const i of l.items)
      for (const obj of [i, ...(i.variants || [])]) {
        if (obj.photos?.length || obj.pendingPhotos?.length)
          yield { l, i, obj };
      }
}
function losesPendingPhotos(before, after) {
  for (const { l, i, obj } of photoLinks(before)) {
    if (!obj.pendingPhotos?.length) continue;
    const item = find(find(after.lists, l.id)?.items || [], i.id);
    const dest = obj === i ? item : find(item?.variants || [], obj.id);
    if (obj.pendingPhotos.some((id) => !dest?.photos?.includes(id)))
      return true;
  }
  return false;
}
function losesQuotes(before, after) {
  if (losesPendingPhotos(before, after)) return true;
  if (names.some(k=>before[k].length&&!after[k].length&&!(
    k==="deals" && Array.isArray(after.deletedQuoteIds) &&
    before.deals.every(d=>[0,1].includes(stage(d))&&!d.ledger&&!d.choice&&!d.dispatch&&after.deletedQuoteIds.includes(d.id))
  ))) return true;
  const lists = new Map(after.lists.map((l) => [l.id, l]));
  return before.lists.some((l) => {
    const items = new Map((lists.get(l.id)?.items || []).map((i) => [i.id, i]));
    return l.items.some((i) =>
      Object.keys(i.prices).some(
        (id) => !Object.hasOwn(items.get(i.id)?.prices || {}, id),
      ),
    );
  });
}
function localCopy(data) {
  localStorage.setItem(key + ":copia:" + Date.now(), JSON.stringify(data));
}
function syncFailure(e) {
  const msg = String(e.message);
  if (/^HTTP \d{3}$/.test(msg))
    return (
      msg +
      " • " +
      ({
        "HTTP 401": "Entre novamente",
        "HTTP 403": "Confira as permissões da conta",
        "HTTP 409": "Revisão concorrente. Aguardando nova leitura",
        "HTTP 413": "Versão grande demais. Baixe um backup",
      }[msg] || "Aguarde nova tentativa")
    );
  if (e.name === "QuotaExceededError")
    return "Espaço insuficiente. Baixe um backup.";
  return [
    "Resposta inválida",
    "Versão ausente",
    "Equipe alterada",
    "Equipe inválida",
    "Versão desatualizada",
    "Sessão expirada — entre novamente",
  ].includes(msg)
    ? msg
    : "Falha de conexão ou validação. Nova tentativa automática.";
}
// Navegação local não é uma edição comercial, inclusive em versões anteriores.
function sameOperations(a, b) {
  const business = ({ selected, current, positions, ...rest }) => rest;
  return sameJSON(business(a), business(b));
}
function withLocalView(payload) {
  const data = structuredClone(payload);
  if (data.lists.some((l) => l.id === s.selected && !l.archived))
    data.selected = s.selected;
  if (data.suppliers.some((p) => p.id === s.current && p.state !== "Inativo"))
    data.current = s.current;
  data.positions = { ...data.positions, ...s.positions };
  return data;
}
async function sync() {
  if (
    aiOnly ||
    !session ||
    busy ||
    failed ||
    box.damaged ||
    !navigator.onLine ||
    conflict
  )
    return;
  const user = session.user.id;
  if (box.owner !== user) return;
  const active = () => session?.user.id === user && !failed && !box.damaged;
  busy = true;
  firstDirty = 0;
  syncError = "";
  cloud = "";
  status();
  try {
    const user_id = await scopeFor(user);
    if (!active()) return;
    if ((box.scope || user) !== user_id && (box.revision || hasData(s)))
      throw Error("Equipe alterada");
    box.scope = user_id;
    const rows = await req(
      endpoint +
        "?user_id=eq." +
        encodeURIComponent(user_id) +
        "&order=revision.desc&limit=1",
    );
    if (!active()) return;
    if (!Array.isArray(rows) || rows.length > 1)
      throw Error("Resposta inválida");
    const row = rows[0];
    if (row) validRow(row, user_id);
    if (localStorage.getItem(key) !== raw) {
      failed = true;
      return;
    }
    if (!row && box.revision) throw Error("Versão ausente");
    if (row && row.revision < box.revision) throw Error("Versão desatualizada");
    if (
      row &&
      row.token === box.inFlight &&
      row.token !== box.token &&
      box.pending &&
      row.revision === box.revision + 1
    ) {
      // O servidor gravou a versão anterior e a resposta se perdeu durante uma nova edição.
      box.revision = row.revision;
      delete box.inFlight;
    }
    // Comprovar pelo histórico que só houve navegação de um lado antes de reconciliar.
    let navigationOnly = false;
    if (
      row &&
      box.pending &&
      box.revision > 0 &&
      row.revision > box.revision &&
      !box.inFlight
    ) {
      const token = box.token,
        revision = box.revision;
      const [base] = await req(
        endpoint +
          "?user_id=eq." +
          encodeURIComponent(user_id) +
          "&revision=eq." +
          revision +
          "&limit=1",
      );
      if (!active() || box.token !== token || box.revision !== revision) return;
      if (localStorage.getItem(key) !== raw) {
        failed = true;
        return;
      }
      if (base && base.revision === revision) {
        validRow(base, user_id);
        const local = JSON.parse(JSON.stringify(s));
        navigationOnly = sameOperations(local, base.payload);
        if (
          !navigationOnly &&
          sameOperations(base.payload, row.payload) &&
          !losesQuotes(base.payload, local)
        ) {
          box.revision = row.revision;
        }
      }
    }
    const alreadyConfirmed =
      row &&
      row.token === box.token &&
      row.revision === box.revision &&
      !box.pending &&
      box.lastSync;
    if (row && row.token === box.token) {
      if (!sameOperations(row.payload, JSON.parse(JSON.stringify(s)))) {
        conflict = row;
        return;
      }
      box.revision = row.revision;
      box.pending = false;
    } else if (row && row.revision !== box.revision) {
      const empty = !box.revision && !hasData(s);
      if (
        (box.pending && !empty && !navigationOnly) ||
        losesQuotes(s, row.payload)
      ) {
        conflict = row;
        return;
      }
      if (
        modal.open ||
        (document.activeElement?.matches(
          "input,textarea,select,[contenteditable]",
        ) &&
          !(
            page === 2 &&
            document.activeElement.name === "price" &&
            document.activeElement.dataset.autoFocus === "true"
          ))
      ) {
        cloud = "Atualização disponível • termine a edição";
        return;
      }
      // Versões confirmadas já estão no histórico imutável. Preserve também a primeira base anterior ao hotfix.
      if (!empty && !box.lastSync) localCopy(s);
      const next = {
        ...box,
        data: withLocalView(row.payload),
        token: row.token,
        revision: row.revision,
        pending: false,
        lastSync: Date.now(),
      };
      const encoded = JSON.stringify(next);
      localStorage.setItem(key, encoded);
      raw = encoded;
      box = next;
      s = box.data;
      render();
    } else if (!row && !hasData(s)) {
      box.pending = false;
      cloud = "Sem versão V2 • recupere a V1 em Configurações";
      persist();
      return;
    } else if (box.pending) {
      const token = box.token,
        revision = box.revision + 1;
      const body = JSON.stringify({ user_id, revision, token, payload: s });
      validate(JSON.parse(body).payload);
      box.inFlight = token;
      if (!persist()) return;
      const [result] = await req(endpoint, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body,
      });
      if (!active()) return;
      validRow(result, user_id);
      if (
        result.token !== token ||
        result.revision !== revision ||
        !sameJSON(result.payload, JSON.parse(body).payload)
      )
        throw Error("Resposta inválida");
      box.revision = revision;
      box.pending = token !== box.token;
    } else throw Error("Resposta inválida");
    delete box.inFlight;
    retryCount = 0;
    box.lastSync = Date.now();
    cloud = box.pending ? "" : "Sincronizado com sucesso";
    if (!alreadyConfirmed) persist();
    if(window.milleboxTest.quoteControls && !box.pending) scheduleQuotes();
    if (
      !failed &&
      !box.pending &&
      !uploading &&
      choicesOn() &&
      allMedia().some((o) => o.pendingPhotos?.length)
    )
      void sendPhotos();
  } catch (e) {
    cloud = "Falha na sincronização";
    syncError = syncFailure(e);
    retryCount++;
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
      (!document.hidden || box.pending)
    )
      timer = setTimeout(
        sync,
        syncError
          ? Math.min(60000, 2000 * 2 ** Math.min(5, retryCount - 1))
          : box.pending
            ? 800
            : 30000,
      );
  }
}
addEventListener("focus", () => {
  if (!document.hidden) sync();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden || box.pending) sync();
});
addEventListener("pageshow", () => {
  if (session) sync();
});
function quoteSummary(data) {
  const rows = [];
  for (const l of data.lists)
    for (const p of data.suppliers) {
      const { done, total, percent } = progress(l, p);
      if (done)
        rows.push(
          `<li>${esc(l.name)} · ${esc(p.name)} · ${done}/${total} (${percent}%)</li>`,
        );
    }
  return rows.length
    ? "<ul>" + rows.join("") + "</ul>"
    : "<p>Nenhuma resposta cadastrada.</p>";
}
function recoveryPanel() {
  return panel(
    "Recuperar cotação sem substituir a base",
    `<p>Neste dispositivo • revisão ${box.revision}</p>${quoteSummary(s)}
 <small>Baixe o backup primeiro. Compare os preços salvos com a versão em conflito ou um JSON V2. A recuperação acrescenta apenas respostas ausentes. Divergências ficam para revisão.</small>
 <label>Comparar com backup JSON V2<input type=file id=quoteBackup accept=".json"></label>
 ${button("Comparar cotações", "compareSync", "soft")}`,
  );
}
function mergeQuotes(base, source) {
  const data = structuredClone(base),
    changes = [],
    issues = [];
  const add = (items, item) => {
    items.push(structuredClone(item));
  };
  const known = new Set(
    data.history.map((h) =>
      JSON.stringify([h.listId, h.item, h.store, h.time, h.price]),
    ),
  );
  let count = 0;
  for (const l of source.lists) {
    let target = find(data.lists, l.id);
    const rows = l.items.flatMap((i) =>
      Object.keys(i.prices).map((id) => ({ i, id })),
    );
    if (!rows.length) continue;
    if (!target) {
      if (data.lists.some((a) => a.name === l.name && a.school === l.school)) {
        issues.push(l.name + " • lista com outro identificador");
        continue;
      }
      target = {
        ...newList(),
        id: l.id,
        name: l.name,
        grade: l.grade,
        group: l.group,
        year: l.year,
        school: l.school,
        finance: structuredClone(l.finance),
        state: "Rascunho",
      };
      const school = find(source.schools, l.school);
      if (school && !find(data.schools, l.school)) add(data.schools, school);
      target.items = l.items.map(({ prices, entries, ...i }) => ({
        ...structuredClone(i),
        prices: {},
      }));
    } else if (target.name !== l.name || target.school !== l.school) {
      issues.push(l.name + " • lista divergente");
      continue;
    }
    for (const { i, id } of rows) {
      const p = find(source.suppliers, id),
        old = find(data.suppliers, id),
        j = find(target.items, i.id);
      const label = [l.name, i.name, p?.name || id].join(" · ");
      if (
        !p ||
        !j ||
        j.name !== i.name ||
        j.qty !== i.qty ||
        (old && old.name !== p.name) ||
        (!old && data.suppliers.some((o) => o.name === p.name)) ||
        i.entries?.[id]?.request
      ) {
        issues.push(label + " • conferir vínculo ou material");
        continue;
      }
      const price = i.prices[id],
        fmt = (n) => (n === null ? "indisponível" : money(cents(n)));
      if (Object.hasOwn(j.prices, id) || Object.hasOwn(j.entries || {}, id)) {
        if (
          j.prices[id] !== price ||
          !sameJSON(j.entries?.[id], i.entries?.[id])
        )
          issues.push(
            label +
              " • base " +
              (j.prices[id] === undefined ? "em edição" : fmt(j.prices[id])) +
              " / origem " +
              fmt(price) +
              " • conferir detalhes",
          );
        continue;
      }
      if (!find(data.lists, l.id)) data.lists.push(target);
      if (!old) add(data.suppliers, p);
      j.prices[id] = price;
      if (i.entries?.[id])
        (j.entries ??= {})[id] = structuredClone(i.entries[id]);
      const k = l.id + ":" + id;
      if (source.positions[k] && !data.positions[k])
        data.positions[k] = structuredClone(source.positions[k]);
      for (const h of source.history.filter(
        (h) => h.listId === l.id && h.store === id && h.item === i.id,
      )) {
        const key = JSON.stringify([
          h.listId,
          h.item,
          h.store,
          h.time,
          h.price,
        ]);
        if (!known.has(key)) {
          add(data.history, h);
          known.add(key);
        }
      }
      changes.push(label + " • " + fmt(price));
      count++;
    }
  }
  return { data: validate(data), changes, issues, count };
}
// Exclusivo para o conflito do próprio aparelho. JSON não carrega os blobs.
async function reconcilePhotos(data, source) {
  const pending = new Set(),
    blocked = [],
    added = [];
  for (const { l, i, obj } of photoLinks(source)) {
    const target = find(data.lists, l.id);
    const item = find(target?.items || [], i.id);
    const label = l.name + " · " + i.name + (obj === i ? "" : " · " + obj.name);
    if (
      !item ||
      target.name !== l.name ||
      target.school !== l.school ||
      item.name !== i.name ||
      item.qty !== i.qty
    ) {
      blocked.push(label);
      continue;
    }
    let dest = obj === i ? item : find(item.variants || [], obj.id);
    if (
      !dest &&
      !obj.request &&
      (!obj.supplier || find(data.suppliers, obj.supplier)) &&
      !(item.variants || []).some((v) => labelOption(v) === labelOption(obj))
    ) {
      dest = { ...structuredClone(obj), photos: [], pendingPhotos: [] };
      (item.variants ??= []).push(dest);
    }
    if (
      !dest ||
      dest.name !== obj.name ||
      (obj !== i &&
        (labelOption(dest) !== labelOption(obj) ||
          obj.supplier !== dest.supplier ||
          obj.cost !== dest.cost))
    ) {
      blocked.push(label);
      continue;
    }
    const photos = [
      ...new Set([...(dest.photos || []), ...(obj.photos || [])]),
    ];
    if (
      photos.length > 3 ||
      (obj.pendingPhotos || []).some((id) => !obj.photos?.includes(id))
    ) {
      blocked.push(label);
      continue;
    }
    const n = photos.length - (dest.photos?.length || 0);
    if (n) added.push(label + " • +" + n);
    dest.photos = photos;
    dest.pendingPhotos = [
      ...new Set([...(dest.pendingPhotos || []), ...(obj.pendingPhotos || [])]),
    ];
    for (const id of obj.pendingPhotos || []) pending.add(id);
  }
  for (const id of pending) {
    const blob = await fileStore(photoKey(id));
    if (!blob?.size)
      blocked.push("Foto pendente sem arquivo local. Preserve o aparelho.");
  }
  validate(data);
  return { pending: pending.size, blocked, added };
}
// Na primeira sincronização, cadastros criados separadamente podem ter UUIDs diferentes.
// Só propor a correspondência se houver uma única lista e loja e um pareamento inequívoco.
function firstQuoteMatch(base, local) {
  if (
    [base, local].some((d) => d.lists.length !== 1 || d.suppliers.length !== 1)
  )
    return null;
  const [l] = local.lists,
    [r] = base.lists,
    [p] = local.suppliers,
    [q] = base.suppliers;
  const changed =
    l.id !== r.id || p.id !== q.id || l.items.some((i) => !find(r.items, i.id));
  if (!changed) return null;
  const reject = { blocked: true };
  const same = (a, b, keys) =>
    keys.every((k) => (a?.[k] ?? "") === (b?.[k] ?? ""));
  if (
    !same(l, r, ["name", "grade", "group", "year"]) ||
    !!l.archived !== !!r.archived ||
    !same(p, q, ["name", "cnpj", "city"]) ||
    l.items.length !== r.items.length ||
    l.leadId ||
    r.leadId ||
    l.portalQuotes?.length ||
    r.portalQuotes?.length
  )
    return reject;
  if (l.school !== r.school) {
    const a = find(local.schools, l.school),
      b = find(base.schools, r.school);
    if (!a || !b || !same(a, b, ["name", "city"])) return reject;
  }
  const source = structuredClone(local),
    list = source.lists[0],
    map = new Map(),
    used = new Set();
  const fields = ["name", "qty", ...Object.keys(itemFields)];
  for (const i of list.items) {
    const exact = find(r.items, i.id);
    const matches = exact ? [exact] : r.items.filter((j) => same(i, j, fields));
    if (
      matches.length !== 1 ||
      !same(i, matches[0], fields) ||
      used.has(matches[0].id)
    )
      return reject;
    const id = matches[0].id;
    used.add(id);
    map.set(i.id, id);
    i.id = id;
    for (const values of [i.prices, i.entries]) {
      if (!values) continue;
      if (Object.keys(values).some((k) => k !== p.id)) return reject;
      if (p.id !== q.id && Object.hasOwn(values, p.id)) {
        values[q.id] = values[p.id];
        delete values[p.id];
      }
    }
    for (const v of i.variants || []) {
      if (v.request || (v.supplier && v.supplier !== p.id)) return reject;
      if (v.supplier === p.id) v.supplier = q.id;
    }
  }
  list.id = r.id;
  list.school = r.school;
  source.suppliers[0].id = q.id;
  for (const h of source.history) {
    if (h.listId !== l.id || h.store !== p.id || !map.has(h.item)) continue;
    h.listId = r.id;
    h.store = q.id;
    h.item = map.get(h.item);
  }
  const pos = source.positions[l.id + ":" + p.id];
  if (pos) {
    if (pos.item) pos.item = map.get(pos.item);
    source.positions[r.id + ":" + q.id] = pos;
  }
  return {
    source,
    description: [
      r.name,
      q.name,
      r.items.length + " materiais conferidos",
    ].join(" · "),
  };
}
async function compareSync() {
  const token = box.token,
    remote = conflict,
    file = $("quoteBackup")?.files[0];
  if (!remote && !file)
    return notify("Selecione um backup JSON V2 ou aguarde um conflito.");
  if (busy || failed)
    return notify("Confira a sincronização antes de comparar.");
  try {
    const input = file ? JSON.parse(await file.text()) : s;
    if (input.version !== 2) throw Error();
    let source = validate(input);
    if (remote && file) {
      $("quoteBackup").value = "";
      return notify(
        "Arquivo desmarcado. Compare primeiro o aparelho com a nuvem.",
      );
    }
    const base = remote ? validate(remote.payload) : s;
    const match =
      remote && box.revision === 0 ? firstQuoteMatch(base, source) : null;
    if (match?.blocked) {
      edit(
        "Recuperação pausada",
        "<p>Os cadastros têm identificadores diferentes e não foi possível vincular todos os materiais com segurança. Preserve o celular e os arquivos.</p>",
        () => {},
        "Fechar",
      );
      return;
    }
    if (match) source = match.source;
    const { data, changes, issues, count } = mergeQuotes(base, source);
    const media = remote
      ? await reconcilePhotos(data, source)
      : { pending: 0, blocked: [], added: [] };
    if (token !== box.token || remote !== conflict || !session)
      return notify("Reabra a comparação.");
    const blocked =
      media.blocked.length > 0 ||
      losesPendingPhotos(match ? source : s, data) ||
      (remote && box.revision === 0 && issues.length > 0);
    const apply = !blocked && (count || media.pending || media.added.length);
    const remaining = mergeQuotes(source, base).changes;
    const list = (a) => a.map((i) => "<li>" + esc(i) + "</li>").join("");
    edit(
      "Comparar cotações",
      `<p>Origem • ${file ? "backup JSON" : "este aparelho"}</p>${quoteSummary(source)}
 <p>Base preservada • ${remote ? "nuvem, revisão " + remote.revision : "este aparelho"}</p>${quoteSummary(base)}
 ${match ? `<p>Cadastros com identificadores diferentes. ${esc(match.description)}</p>${apply ? '<label><input type="checkbox" id="sameSchoolQuote" required> Confirmo que a lista e o fornecedor são os mesmos nos dois aparelhos</label>' : ""}` : ""}
 <p>${count} respostas ausentes · ${issues.length} para revisar</p>
 ${remote ? `<p>${media.pending} foto(s) pendente(s) no aparelho. ${blocked ? "Recuperação bloqueada. Confira os vínculos e os arquivos." : "Fotos compatíveis serão preservadas."}</p><ul>${list(media.blocked)}${list(media.added)}</ul>` : ""}
 <details open><summary>Conferir diferenças</summary><ul>${list(issues)}${list(changes)}</ul></details>
 <details><summary>Somente na base • ${remaining.length}</summary><ul>${list(remaining)}</ul></details>
 <p>Serão adicionadas as respostas ausentes e, no conflito deste aparelho, as fotos compatíveis e suas variações vinculadas. Em conflito, os demais dados locais ficarão na cópia de segurança. Confira os cadastros antes de prosseguir.</p>
 ${button("Baixar local", "backup", "soft")}${remote ? button("Baixar nuvem", "remote", "soft") : ""}`,
      () => {
        if (!apply) return;
        if (match && !$("sameSchoolQuote")?.checked) return false;
        if (
          token !== box.token ||
          remote !== conflict ||
          busy ||
          failed ||
          localStorage.getItem(key) !== raw ||
          (remote && remote.revision < box.revision)
        ) {
          notify("As versões mudaram. Compare novamente.");
          return false;
        }
        if (
          !confirm("Adicionar os dados indicados e preservar a base escolhida?")
        )
          return false;
        localCopy(s);
        if (remote) {
          box.revision = remote.revision;
          conflict = null;
        }
        s = box.data = data;
        save("Recuperação de " + count + " respostas de cotação");
        page = 10;
      },
      apply ? "Adicionar ausentes" : "Fechar",
    );
  } catch {
    notify("Não foi possível validar os dados. Preserve os backups.");
  }
}
