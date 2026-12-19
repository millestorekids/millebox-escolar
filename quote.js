const position = (l = list(), p = store()) =>
  (s.positions[l.id + ":" + p.id] ??= { mode: "Item por item" });
const answered = (i, p) => i.prices[p.id] !== undefined;
const details = (i, p) => i.entries?.[p.id] || {};
function progress(l, p) {
  const total = l.items.length,
    done = l.items.filter((i) => answered(i, p)).length,
    out = l.items.filter((i) => i.prices[p.id] === null).length;
  return { total, done, out, percent: Math.round((100 * done) / (total || 1)) };
}
function meter() {
  const { total, done, out, percent } = progress(list(), store());
  return `<strong>${percent}% concluído</strong> · ${total} itens<progress max=100 value="${percent}"></progress>${done - out} cotados · ${total - done} pendentes · ${out} indisponíveis`;
}
let query = "";
function filtered() {
  const p = store(),
    m = position().mode;
  return list()
    .items.filter((i) => i.name.toLowerCase().includes(query.toLowerCase()))
    .filter((i) =>
      m === "Pendentes"
        ? !answered(i, p)
        : m === "Cotados"
          ? Number.isFinite(i.prices[p.id])
          : m === "Indisponíveis"
            ? i.prices[p.id] === null
            : true,
    );
}
function quote() {
  const l = list(),
    p = store();
  if (!l) return empty("Cadastrar lista", 1);
  if (!p) return empty("Cadastrar fornecedor ativo", 3);
  const pos = position(),
    a = filtered();
  const current = find(a, pos.item) || a[0];
  return `<div class=quick><div class="grid shops">${picker()}${select("current", "Fornecedor", stores(), p.id, "data-switch")}</div>
 <div id=meter>${meter()}</div>
 <div class=bar>${select("mode", "Visualização", choices(["Item por item", "Lista completa", "Pendentes", "Cotados", "Indisponíveis"]), pos.mode, "data-switch")}
 ${button("Comparar", "go:11", "soft")} ${button("Pausar", "pause", "soft")} ${button("Excluir cotação", "removeQuote", "danger")}</div>
 <div class="grid"><label>Buscar item<input type=search id=itemSearch value="${esc(query)}" placeholder="Ex.: caderno"></label>${button("Solicitar por link", "requests", "soft requestButton")}</div><div id=results>
 ${!l.items.length ? button("Adicionar materiais", "items:" + l.id) : !a.length ? panel("Tudo em dia", "Nenhum item neste filtro.") : !query && pos.mode === "Item por item" ? card(current) : a.map(card).join("")}</div>${button("Consultar histórico e reaproveitar preços", "reuse", "soft")}${choicesOn() ? button("Revisar variações recebidas", "proposals") : ""}</div>`;
}
function card(i) {
  const p = store(),
    d = details(i, p),
    v = i.prices[p.id],
    n = list().items.indexOf(i);
  const single = !query && position().mode === "Item por item";
  return `<section data-item="${i.id}"><small>ITEM ${n + 1} DE ${list().items.length}</small><h2>${i.qty} ${esc(i.unit)} × ${esc(i.name)}</h2>
 ${Object.entries(itemFields)
   .filter(([k]) => k !== "unit" && i[k])
   .map(([k, t]) => `<div>${t} · ${esc(i[k])}</div>`)
   .join("")}
 <div class=grid>${field("price", "Preço unitário (R$)", d.raw ?? (Number.isFinite(v) ? String(v).replace(".", ",") : ""), "text", 'inputmode=decimal enterkeyhint=next autocomplete=off placeholder="0,00"')}
 ${field("found", "Marca encontrada", d.found)}</div>
 <div class=grid>${select("availability", "Disponibilidade", choices(["Pendente", "Disponível", "Indisponível"]), v === null ? "Indisponível" : Number.isFinite(v) || d.available ? "Disponível" : "Pendente")}
 ${field("note", "Observações", d.note)}</div>
 <p class=sum>${lineTotal(i)}</p>
 ${button("Salvar e avançar →", "advance", "wide")}
 <div class=pair>${button("Não encontrado", "missing", "soft")}${button("Pular item", "skip", "soft")}</div>
 ${single ? `<div class=pair>${button("← Anterior", "prev", "soft")}${button("Próximo →", "next", "soft")}</div>` : ""}
 ${supplierPicks(i).size ? '<p class="primarySummary pick">' + primarySummary(i) + "</p>" : ""}
 ${button("Fotos e variações (" + variants(i).length + ")", "options:" + i.id, "soft")}
 <details><summary>Validade desta oferta</summary>${field("valid", "Válida até", d.valid, "date")}</details></section>`;
}
function lineTotal(i) {
  const p = store(),
    v = i.prices[p.id];
  return v === null
    ? "Indisponível"
    : Number.isFinite(v)
      ? "Total • " + money(cents(v) * i.qty)
      : details(i, p).raw
        ? "Preço inválido • use 12,50"
        : "Aguardando preço";
}
function record(i, k, value) {
  const p = store(),
    pos = position(),
    id = p.id;
  pos.item = i.id;
  i.entries ??= {};
  const d = (i.entries[id] ??= {});
  if (k === "price") {
    d.raw = value;
    delete i.prices[id];
    d.available = false;
    if (/^\d{1,9}([,.]\d{0,2})?$/.test(value.trim()))
      i.prices[id] = cents(value) / 100;
  } else if (k === "availability") {
    d.available = value === "Disponível";
    if (!d.available) {
      delete i.prices[id];
      d.raw = "";
      if (value === "Indisponível") i.prices[id] = null;
    } else if (i.prices[id] === null) delete i.prices[id];
  } else d[k] = value;
  delete d.reused;
  delete d.request;
  d.updated = Date.now();
  markQuotes();
  save();
  const root = document.querySelector('[data-item="' + i.id + '"]');
  root.querySelector(".sum").textContent = lineTotal(i);
  const summary = root.querySelector(".primarySummary");
  if (summary) summary.innerHTML = primarySummary(i);
  root.querySelector("select").value =
    i.prices[id] === null
      ? "Indisponível"
      : answered(i, p) || d.available
        ? "Disponível"
        : "Pendente";
  if (k === "availability" && !d.available)
    root.querySelector("input").value = "";
  $("meter").innerHTML = meter();
}
function historyEntry(i) {
  const l = list(),
    p = store(),
    v = i.prices[p.id];
  if (v === undefined) return;
  const d = details(i, p);
  if (d.request || d.reused) return;
  const row = priceRecord(l, i, p, v, d, "Presencial", d.valid);
  const last = s.history.find(
    (h) => h.item === i.id && h.store === p.id && h.origin === "Presencial",
  );
  if (
    !last ||
    last.price !== v ||
    last.brand !== row.brand ||
    last.valid !== row.valid ||
    last.note !== row.note
  ) {
    s.history.unshift(row);
    save();
  }
}
function focusPrice() {
  if (!list() || !store()) return;
  const pos = position();
  const input =
    document.querySelector(
      '[data-item="' + CSS.escape(String(pos.item)) + '"] input',
    ) || document.querySelector("[data-item] input");
  if (input) {
    input.focus({ preventScroll: true });
    input.select();
    input.dataset.autoFocus = "true";
    const editing = () => delete input.dataset.autoFocus;
    for (const event of ["pointerdown", "keydown", "input", "blur"])
      input.addEventListener(event, editing, { once: true });
    if (pos.mode !== "Item por item" && pos.item)
      input.closest("section").scrollIntoView();
  }
}
function move(action, i) {
  const p = store(),
    a = filtered(),
    pos = position(),
    n = a.indexOf(i);
  if (action === "advance" && !answered(i, p))
    return notify("Informe um preço válido ou marque como não encontrado.");
  if (action === "missing") record(i, "availability", "Indisponível");
  historyEntry(i);
  const next =
    n < 0
      ? a.find((x) => list().items.indexOf(x) > list().items.indexOf(i)) || a[0]
      : a[n + (action === "prev" ? -1 : 1)];
  pos.item = next?.id ?? i.id;
  save();
  render();
  if (!next) notify(action === "prev" ? "Primeiro item" : "Fim da seleção");
}
function csv() {
  const l = list();
  if (!l) return notify("Selecione uma lista.");
  const rows = [
    ["Quantidade", "Item", ...s.suppliers.map((p) => p.name)],
    ...l.items.map((i) => [
      i.qty,
      i.name,
      ...s.suppliers.map((p) =>
        i.prices[p.id] === null
          ? "Sem estoque"
          : String(i.prices[p.id] ?? "").replace(".", ","),
      ),
    ]),
  ];
  const cell = (v) =>
    '"' +
    String(v)
      .replace(/^\s*[=+\-@]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  download(
    "cotacao.csv",
    "\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n"),
    "text/csv",
  );
}
