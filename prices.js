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
function historyReview() {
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
       const live = h.valid && h.valid >= spToday() && Number.isFinite(h.price);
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
      let changed = 0;
      for (const t of $("form").querySelectorAll("[name=reuse]:checked")) {
        const { i, p, h } = candidates[t.value];
        if (answered(i, p) || h.valid < spToday()) continue;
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
function comparisonStores() {
  const l = list();
  return [
    ...stores(),
    ...(l?.portalQuotes || [])
      .filter((q) => find(stores(), q.sourceId))
      .map((q) => {
        const p = find(stores(), q.sourceId);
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
    if (!r.answer) continue;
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
      [0, 11].includes(page)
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
