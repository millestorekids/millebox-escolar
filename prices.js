const spToday = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
const normalizeMaterial = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
function priceRecord(
  l,
  i,
  p,
  price,
  d = {},
  origin = "Presencial",
  valid = "",
  time = Date.now(),
) {
  const specs = Object.fromEntries(
    Object.keys(itemFields).map((k) => [k, i[k] || ""]),
  );
  return {
    item: i.id,
    name: i.name,
    normalized: normalizeMaterial(i.name),
    list: l.name,
    listId: l.id,
    store: p.id,
    price,
    time,
    origin,
    valid,
    available: price !== null,
    brand: d.found || i.brand || "",
    unit: i.unit || "",
    specs,
    alternative: d.alternative || "",
    note: d.note || "",
  };
}
function classify(i, h) {
  if (normalizeMaterial(i.name) !== normalizeMaterial(h.name)) return "";
  if (!h.specs || h.alternative) return "Revisar";
  let probable = false;
  for (const key of Object.keys(itemFields)) {
    const x = normalizeMaterial(i[key]),
      y = normalizeMaterial(key === "brand" ? h.brand : h.specs[key]);
    if (x && y && x !== y) return "Revisar";
    if (x !== y) probable = true;
  }
  return probable ? "Provável" : "Exata";
}
const hasLivePrice = (i) =>
  comparisonStores().some(
    (p) => Number.isFinite(i.prices[p.id]) && currentOffer(i, p),
  );
function currentOffer(i, p) {
  const v = details(i, p).valid;
  return (!v || v >= spToday()) && (!p.portal || p.valid >= spToday());
}
function liveHistory() {
  return new Set(
    bankRows(s, spToday())
      .filter((h) => h.state === "Vigente" && h.original)
      .map((h) => h.original),
  );
}
function historyReview() {
  const validHistory = liveHistory();
  const l = list();
  const candidates = [];
  const content = l.items
    .map((i) => {
      const matches = s.history
        .map((h) => ({ h, type: classify(i, h), p: find(stores(), h.store) }))
        .filter((o) => o.type && o.p);
      return `<article><strong>${esc(i.name)}</strong> · ${hasLivePrice(i) ? "Com preço" : "Recotar"}
 ${
   matches
     .slice(0, 12)
     .map(({ h, type, p }) => {
       const live = validHistory.has(h);
       const usable =
         live && type === "Exata" && !answered(i, p) && !details(i, p).updated;
       return `<p>${type} · ${esc(p.name)} · ${date(h.time)} · ${esc(h.origin || "Registro anterior")} · ${esc(h.brand)} ${esc(h.unit)} · ${h.price === null ? "Indisponível" : money(cents(h.price))} · ${live ? "Válido até " + esc(h.valid) : "Referência • recotar"}
 ${usable ? `<label><input type=checkbox name="reuse" value="${candidates.push({ i, h, p }) - 1}" style="width:auto;min-height:20px">Usar após conferência</label>` : ""}</p>`;
     })
     .join("") || "<p>Sem histórico equivalente</p>"
 }</article>`;
    })
    .join("");
  edit(
    "Histórico de preços",
    `<p>Compare marca, unidade e especificações. Itens prováveis, diferentes, vencidos ou sem validade exigem nova cotação.</p>${content}`,
    () => {
      const stillLive = liveHistory();
      let changed = 0;
      for (const t of $("form").querySelectorAll("[name=reuse]:checked")) {
        const { i, p, h } = candidates[t.value];
        if (answered(i, p) || !stillLive.has(h)) continue;
        i.prices[p.id] = h.price;
        i.entries ??= {};
        i.entries[p.id] = {
          updated: Date.now(),
          found: h.brand,
          valid: h.valid,
          note: "Histórico de " + date(h.time),
          reused: true,
        };
        changed++;
      }
      if (changed) save("Preços reaproveitados • " + changed);
    },
    "Usar selecionados",
  );
}
function comparisonStores(l = list(), suppliers = stores()) {
  return [
    ...suppliers,
    ...(l?.items.some((i) => usableVariants(i, suppliers, l).some((v) => !v.supplier))
      ? [unassigned]
      : []),
    ...(l?.portalQuotes || [])
      .filter((q) => find(suppliers, q.sourceId))
      .map((q) => {
        const p = find(suppliers, q.sourceId);
        return {
          ...p,
          ...q,
          trip: q.mode === "Entrega" ? 0 : p.trip,
          threshold: 0,
          delivery: q.mode,
          pickup: q.mode,
        };
      }),
  ];
}
function receiveQuotes(rows) {
  let count = 0;
  for (const r of rows) {
    if (!r.answer || s.removedRequests?.includes(r.id)) continue;
    const l = find(s.lists, r.list_id),
      p = find(s.suppliers, r.supplier_id);
    if (!l || !p) continue;
    l.portalQuotes ??= [];
    const id = "portal_" + r.id;
    if (find(l.portalQuotes, id)) continue;
    const time = Date.parse(r.answered_at),
      t = r.terms || {},
      valid = t.valid || "";
    const meta = {
      id,
      portal: true,
      name: p.name + " · Portal " + date(time),
      sourceId: p.id,
      mode: t.mode,
      freight: (t.freight || 0) / 100,
      discount: (t.discount || 0) / 100,
      valid,
      lead: t.lead,
      time,
    };
    l.portalQuotes.push(meta);
    const current = materials(l);
    r.answer.forEach((a, n) => {
      if (!a) return;
      const line = r.items[n],
        i = find(l.items, line.id),
        value = a.cents === null ? null : a.cents / 100;
      const d = {
        found: a.brand,
        alternative: a.alternative,
        note: a.note,
        request: r.id,
        valid,
        updated: time,
      };
      const match = find(current, line.id);
      const same =
        match &&
        match.name === line.name &&
        match.qty === line.qty &&
        match.detail === line.detail;
      s.history.unshift({
        ...priceRecord(l, same ? i : line, p, value, d, "Portal", valid, time),
        request: r.id,
        ...(!same ? { specs: null } : {}),
      });
      if (!same) return;
      i.prices[id] = value;
      i.entries ??= {};
      i.entries[id] = d;
    });
    count++;
  }
  if (count) save("Cotações recebidas pelo portal • " + count);
  return count;
}
let fetchingQuotes = false;
async function pollQuotes() {
  if (
    fetchingQuotes ||
    !session ||
    !window.milleboxTest?.portalEnabled ||
    !navigator.onLine ||
    failed ||
    document.hidden
  )
    return;
  fetchingQuotes = true;
  const owner = session.user.id;
  try {
    const data = await req("/rest/v1/rpc/mb_admin_requests", {
      method: "POST",
      body: JSON.stringify({ action: "inbox", school_list: "", supplier: "" }),
    });
    if (
      session?.user.id === owner &&
      Array.isArray(data) &&
      receiveQuotes(data) &&
      !modal.open &&
      [0, 11, 13].includes(page)
    )
      render();
  } catch {
    if (page === 11)
      notify(
        "Recebimento do portal indisponível. Confira a conexão e a permissão.",
      );
  } finally {
    fetchingQuotes = false;
  }
}
setInterval(pollQuotes, 60000);
addEventListener("online", pollQuotes);
document.addEventListener("visibilitychange", pollQuotes);

// A exclusão afeta a revisão atual. Orçamentos e pedidos têm cópias próprias.
function eraseColumn(l, id) {
  for (const i of l.items) {
    delete i.prices[id];
    if (i.entries) delete i.entries[id];
    if (i.winner === id) delete i.winner;
    if (supplierPicks(i).has(id)) setSupplierPick(i,id,"");
  }
  delete s.positions[l.id + ":" + id];
}
function removalBlocked() {
  if (failed || localStorage.getItem(key) !== raw || conflict) {
    modal.close();
    go(10);
    if (failed || localStorage.getItem(key) !== raw) {
      notify(
        "Baixe o backup local antes de recarregar. Outra aba alterou os dados ou faltou espaço.",
      );
    } else {
      $("conflict").scrollIntoView({ block: "center" });
      notify("Resolva as versões diferentes e repita a exclusão.");
    }
    return true;
  }
  return false;
}
function commitRemoval(change, message) {
  if (removalBlocked()) return false;
  const previous = box;
  const copyKey = key + ":copia:" + Date.now();
  try {
    const next = structuredClone(s);
    change(next);
    validate(next);
    localStorage.setItem(copyKey, JSON.stringify(s));
    box = { ...previous, data: next };
    s = next;
    save(message);
    if (!failed) return true;
  } catch {}
  box = previous;
  s = previous.data;
  notify("Exclusão cancelada. Confira o espaço para a cópia de segurança.");
  return false;
}
function confirmRemoval(title, body, callback) {
  edit(
    title,
    body +
      '<p>Listas, materiais, orçamentos e pedidos serão preservados. Uma cópia anterior ficará em Configurações neste aparelho.</p><label><input style="width:auto;min-height:18px" type=checkbox required> Confirmo a exclusão</label>',
    callback,
    title,
  );
  $("form").querySelector("footer button:last-child").className = "danger";
}
function removeQuote(l, p) {
  if (removalBlocked()) return;
  const manual =
    l.items.some((i) => answered(i, p) || i.entries?.[p.id]) ||
    s.history.some((h) => h.listId === l.id && h.store === p.id && !h.request);
  const choices = (l.portalQuotes || [])
    .filter((q) => q.sourceId === p.id)
    .map((q) => ({
      id: q.id,
      name:
        "Portal • " +
        date(q.time) +
        " • " +
        l.items.filter((i) => answered(i, q)).length +
        " itens • " +
        q.id.slice(-6),
    }));
  if (manual)
    choices.push({ id: "local", name: "Presencial e preços reaproveitados" });
  if (!choices.length)
    return notify("Nenhuma cotação deste fornecedor nesta lista.");
  const token = box.token;
  confirmRemoval(
    "Excluir cotação",
    `<p><strong>${esc(p.name)}</strong> · ${esc(l.name)}</p>
  ${select("column", "Cotação a excluir", choices.length > 1 ? [{ id: "", name: "Selecione a cotação" }, ...choices] : choices, choices.length > 1 ? "" : choices[0].id, "required")}
  <p>Somente a cotação selecionada sairá do mapa e do histórico de preços. O fornecedor continuará cadastrado.</p>`,
    ({ column }) => {
      if (token !== box.token || !find(choices, column)) {
        notify("Os dados mudaram. Reabra a exclusão.");
        return false;
      }
      return commitRemoval((next) => {
        const target = find(next.lists, l.id);
        if (column === "local") {
          eraseColumn(target, p.id);
          next.history = next.history.filter(
            (h) => h.store !== p.id || h.request || h.listId !== l.id,
          );
        } else {
          const request = column.slice("portal_".length);
          (next.removedRequests ??= []).push(request);
          target.portalQuotes = target.portalQuotes.filter(
            (q) => q.id !== column,
          );
          eraseColumn(target, column);
          for (const i of target.items)
            if (i.variants)
              i.variants = i.variants.filter((v) => v.request !== request);
          next.history = next.history.filter((h) => h.request !== request);
        }
      }, "Cotação excluída");
    },
  );
}
function removeSupplier(p) {
  if (removalBlocked()) return;
  const token = box.token;
  const affected = s.lists.filter(
    (l) =>
      l.portalQuotes?.some((q) => q.sourceId === p.id) ||
      l.items.some((i) => answered(i, p) || i.entries?.[p.id]),
  );
  confirmRemoval(
    "Excluir fornecedor",
    `<p><strong>${esc(p.name)}</strong></p>
  <p>O cadastro e todas as cotações deste fornecedor serão removidos, inclusive das listas arquivadas. O histórico de preços dele também será removido.</p>
  <p>Listas com cotações (${affected.length}) · ${affected.map((l) => esc(l.name)).join(", ") || "Nenhuma"}</p>
  <p id=linkCheck role=status></p>`,
    async () => {
      if (removalBlocked()) return false;
      const check = $("linkCheck");
      if (window.milleboxTest?.portalEnabled && (box.owner || session)) {
        if (!session || !navigator.onLine) {
          check.textContent =
            "Entre na conta e conecte-se para conferir links pendentes.";
          return false;
        }
        check.textContent = "Conferindo links em aberto…";
        try {
          for (const l of s.lists) {
            if (!modal.open || !check.isConnected) return false;
            const rows = await req("/rest/v1/rpc/mb_admin_requests", {
              method: "POST",
              body: JSON.stringify({
                action: "list",
                school_list: l.id,
                supplier: p.id,
              }),
            });
            if (
              rows.some(
                (r) =>
                  !r.answer &&
                  !r.revoked_at &&
                  Date.parse(r.expires_at) > Date.now(),
              )
            ) {
              check.textContent =
                "Há link ativo em " +
                l.name +
                ". Cancele em Cotações → Solicitar por link ou aguarde o vencimento.";
              return false;
            }
          }
        } catch {
          check.textContent =
            "Não foi possível verificar os links. Tente novamente.";
          return false;
        }
      }
      if (!modal.open || !check.isConnected) return false;
      check.textContent = "";
      if (token !== box.token) {
        check.textContent = "Os dados mudaram. Reabra a exclusão.";
        return false;
      }
      return commitRemoval((next) => {
        for (const l of next.lists) {
          eraseColumn(l, p.id);
          for (const i of l.items)
            if (i.variants) {
              i.variants = i.variants.filter((v) => v.supplier !== p.id);
              for (const v of i.variants)
                if (v.priceLog)
                  v.priceLog = v.priceLog.filter((h) => h.supplier !== p.id);
            }
          for (const q of l.portalQuotes || [])
            if (q.sourceId === p.id) eraseColumn(l, q.id);
          if (l.portalQuotes)
            l.portalQuotes = l.portalQuotes.filter((q) => q.sourceId !== p.id);
        }
        next.history = next.history.filter((h) => h.store !== p.id);
        next.suppliers = next.suppliers.filter((x) => x.id !== p.id);
        if (next.current === p.id)
          next.current =
            next.suppliers.find((x) => x.state !== "Inativo")?.id || "";
      }, "Fornecedor excluído");
    },
  );
}
