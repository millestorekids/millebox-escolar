// A projeção é reconstruída a partir do documento V2. Não altera as cotações.
const bankDefaults = () => ({
  term: "",
  supplier: "",
  source: "",
  days: "",
  state: "",
  limit: 24,
});
let bankFilter = bankDefaults();
const bankStates = [
  "Vigente",
  "Vencido",
  "Sem validade",
  "Sem estoque",
  "Revisar",
  "Inativo",
  "Anterior",
];
const bankFields = ["model", "color", "size", "specs", "category", "notes"];
const bankDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo",
});
// Preserve o custo anterior sem copiar fotos ou observações de clientes.
function versionCost(v) {
  const {
    name,
    brand,
    model,
    color,
    theme,
    cost,
    date,
    valid,
    supplier,
    active,
    available,
    compatible,
    request,
    quotedAt,
  } = v;
  return {
    name,
    brand,
    model,
    color,
    theme,
    cost,
    date,
    valid,
    supplier,
    active,
    available,
    compatible,
    request,
    quotedAt,
  };
}
function variantPrices(l, i, v) {
  const history = Array.isArray(v.priceLog)
    ? v.priceLog.filter((h) => h && Number.isSafeInteger(h.cost))
    : [];
  return [v, ...history].map((val, n) => {
    const time = val.date
      ? val.quotedAt &&
        Number.isFinite(val.quotedAt) &&
        bankDate.format(val.quotedAt) === val.date
        ? val.quotedAt
        : Date.parse(val.date + "T12:00:00-03:00")
      : 0;
    const details = {
      ...i,
      brand: val.brand || i.brand,
      model: val.model || i.model,
      color: val.color || i.color,
    };
    const row = priceRecord(
      l,
      details,
      { id: val.supplier },
      val.available ? val.cost / 100 : null,
      {},
      "Variação",
      val.valid,
      time,
    );
    const compatible =
      val.compatible &&
      ["brand", "model", "color"].every(
        (k) =>
          !i[k] ||
          !val[k] ||
          normalizeMaterial(i[k]) === normalizeMaterial(val[k]),
      );
    return {
      ...row,
      option: val.name,
      theme: val.theme,
      archivedCost: n > 0,
      disabled: !val.active,
      review: !compatible || !val.supplier,
    };
  });
}
function bankRows(data, today) {
  const suppliers = new Map(data.suppliers.map((p) => [p.id, p]));
  const rows = data.history
    .filter((h) => typeof h.name === "string" && h.name.trim())
    .map((h) => ({ ...h, original: h }));
  // Preços da V1 e digitações sem evento de confirmação não têm histórico.
  const recorded = new Set(
    rows.map((h) =>
      JSON.stringify([
        h.listId,
        h.item,
        h.request ? "portal_" + h.request : h.store,
      ]),
    ),
  );
  for (const l of data.lists) {
    for (const i of l.items) {
      for (const v of variants(i)) rows.push(...variantPrices(l, i, v));
      for (const [id, price] of Object.entries(i.prices)) {
        const d = i.entries?.[id] || {};
        if (d.reused || recorded.has(JSON.stringify([l.id, i.id, id])))
          continue;
        const portal = l.portalQuotes?.find((p) => p.id === id);
        const p = suppliers.get(portal?.sourceId || id);
        if (!p) continue;
        rows.push(
          priceRecord(
            l,
            i,
            p,
            price,
            d,
            "Lista",
            d.valid || portal?.valid || "",
            d.updated || 0,
          ),
        );
      }
    }
  }
  const latest = new Map();
  for (const h of rows) {
    h.supplier = suppliers.get(h.store);
    h.source = h.origin || "Anterior";
    h.stamp =
      Number.isFinite(h.time) && h.time > 0 && h.time < 8640000000000000
        ? h.time
        : 0;
    h.day = h.stamp ? bankDate.format(h.stamp) : "";
    h.value = Number.isFinite(h.price) && h.price >= 0 ? cents(h.price) : null;
    const attrs = [
      h.name,
      h.brand,
      h.unit,
      ...bankFields.map((k) => h.specs?.[k]),
      h.alternative,
      h.option,
      h.theme,
    ];
    h.product = JSON.stringify(attrs.map(normalizeMaterial));
    h.search = normalizeMaterial([...attrs, h.supplier?.name].join(" "));
  }
  rows.sort((a, b) => b.stamp - a.stamp);
  for (const h of rows) {
    const pair = JSON.stringify([h.product, h.store]);
    const invalid =
      h.valid &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(h.valid) ||
        !Number.isFinite(Date.parse(h.valid)) ||
        new Date(h.valid).toISOString().slice(0, 10) !== h.valid);
    h.state =
      h.archivedCost || latest.has(pair)
        ? "Anterior"
        : h.review
          ? "Revisar"
          : h.disabled || !h.supplier || h.supplier.state === "Inativo"
            ? "Inativo"
            : h.price === null
              ? "Sem estoque"
              : !h.specs ||
                  h.alternative ||
                  !h.day ||
                  h.day > today ||
                  invalid ||
                  !Number.isSafeInteger(h.value) ||
                  h.value <= 0
                ? "Revisar"
                : !h.valid
                  ? "Sem validade"
                  : h.valid < today
                    ? "Vencido"
                    : "Vigente";
    if (!latest.has(pair)) {
      if (!h.archivedCost) latest.set(pair, h);
    } else {
      const newest = latest.get(pair);
      if (newest.previous === undefined && h.value > 0 && h.day)
        newest.previous = h.value;
    }
  }
  return rows;
}
function bankGroups(data, filter, today = spToday()) {
  const groups = new Map(),
    term = normalizeMaterial(filter.term);
  const since = filter.days
    ? new Date(Date.parse(today) - (Number(filter.days) - 1) * 86400000)
        .toISOString()
        .slice(0, 10)
    : "";
  for (const h of bankRows(data, today)) {
    if (
      (term && !h.search.includes(term)) ||
      (filter.supplier && filter.supplier !== h.store) ||
      (filter.source && filter.source !== h.source) ||
      (filter.state && filter.state !== h.state) ||
      (since && (!h.day || h.day < since || h.day > today))
    )
      continue;
    if (!groups.has(h.product)) groups.set(h.product, []);
    groups.get(h.product).push(h);
  }
  return [...groups.values()].map((rows) => {
    const live = rows
      .filter((h) => h.state === "Vigente")
      .sort((a, b) => a.value - b.value);
    const mean = live.length
      ? Math.round(live.reduce((sum, h) => sum + h.value, 0) / live.length)
      : null;
    return { rows, live, mean };
  });
}
function priceBank() {
  const f = bankFilter;
  return `<div class="bank"><section>
 <div class="bar">${button("＋ Registrar preço", "bank:add")}${button("Exportar CSV", "bank:csv", "soft")}${button("Limpar filtros", "bank:clear", "soft")}</div>
 <form id="bankFilters">
 ${field("term", "Buscar material, marca ou loja", f.term, "search", 'placeholder="Ex. lápis preto"')}
 ${select("supplier", "Fornecedor", [{ id: "", name: "Todos" }, ...s.suppliers], f.supplier)}
 ${select("source", "Origem", [{ id: "", name: "Todas" }, ...["Avulso", "Presencial", "Portal", "Variação", "Lista", "Anterior"].map((id) => ({ id, name: id }))], f.source)}
 ${select("days", "Período", [{ id: "", name: "Todo o histórico" }, ...[7, 30, 90, 365].map((n) => ({ id: String(n), name: "Últimos " + n + " dias" }))], f.days)}
 ${select("state", "Situação", [{ id: "", name: "Todas" }, ...bankStates.map((id) => ({ id, name: id }))], f.state)}
 </form>
 <details><summary>Como os preços são comparados?</summary><p>Preço unitário em reais, sem frete ou desconto. Comparamos a última informação de cada fornecedor ativo para o mesmo material, marca, unidade e especificações registradas. Confira campos ausentes antes de comprar. Somente ofertas positivas com validade explícita e vigente entram no cálculo. Filtrar não reativa ofertas anteriores. A variação usa o preço positivo anterior da loja, inclusive fora do período.</p></details></section>
 <div id="bankResults">${bankResults()}</div></div>`;
}
function bankResults() {
  const groups = bankGroups(s, bankFilter);
  const rows = groups.flatMap((g) => g.rows);
  const live = groups.flatMap((g) => g.live);
  const cards = [
    ["Materiais distintos", groups.length],
    ["Ofertas vigentes", live.length],
    ["Lojas com oferta", new Set(live.map((h) => h.store)).size],
    ["Sem oferta vigente", groups.filter((g) => !g.live.length).length],
  ];
  const summary = `<div class="metrics" aria-live="polite">${cards.map(([name, value]) => `<div class="metric"><span>${name}</span><b>${value}</b></div>`).join("")}</div>`;
  if (!rows.length)
    return (
      summary +
      panel(
        "Nenhum registro encontrado",
        "Ajuste os filtros, registre um preço avulso ou faça uma cotação.",
      )
    );
  const wins = new Map();
  for (const g of groups)
    if (g.live.length > 1)
      for (const h of g.live)
        if (h.value === g.live[0].value)
          wins.set(h.supplier, (wins.get(h.supplier) || 0) + 1);
  const leaders = wins.size
    ? panel(
        "Lojas com menor preço",
        "<small>Materiais com duas ou mais ofertas vigentes. Empates contam para cada loja.</small>" +
          [...wins]
            .sort((a, b) => b[1] - a[1])
            .map(
              ([p, n]) =>
                `<article class="pair"><strong>${esc(p.name)}</strong><b>${n}</b></article>`,
            )
            .join(""),
      )
    : "";
  return (
    summary +
    leaders +
    `<h2>Histórico · ${rows.length} registros</h2><div class="cards">${groups.slice(0, bankFilter.limit).map(bankCard).join("")}</div>` +
    (groups.length > bankFilter.limit
      ? button("Mostrar mais materiais", "bank:more", "soft")
      : "")
  );
}
function bankCard({ rows, live, mean }) {
  const first = rows[0],
    best = live[0],
    high = live.at(-1);
  const attrs = [
    first.option,
    first.theme,
    first.brand || "Marca não informada",
    first.unit || "Unidade não informada",
    ...bankFields.map((k) => first.specs?.[k]),
    first.alternative,
  ]
    .filter(Boolean)
    .map(esc)
    .join(" · ");
  return `<section><h2>${esc(first.name)}</h2><small>${attrs}</small>
 ${
   best
     ? `<div class="bankBest"><strong>${money(best.value)}</strong> · ${live
         .filter((h) => h.value === best.value)
         .map((h) => esc(h.supplier.name))
         .join(" / ")}</div>
 <p>Média ${money(mean)} · Maior ${money(high.value)} · Diferença ${money(high.value - best.value)}</p>`
     : '<p class="bankWarn">Sem oferta vigente neste filtro · recotar</p>'
 }
 <details><summary>Ver registros (${rows.length})</summary>${rows
   .map((h) => {
     const variation =
       h.previous && h.value > 0
         ? (h.value / h.previous - 1).toLocaleString("pt-BR", {
             style: "percent",
             maximumFractionDigits: 1,
             signDisplay: "exceptZero",
           })
         : "";
     return `<article><strong>${esc(h.supplier?.name || "Loja não localizada")} · ${h.value === null ? "—" : money(h.value)}</strong> ${variation}<br>${esc(h.state)} · ${esc(h.source)}
 <small>${h.stamp ? date(h.stamp) : "Sem data"} · ${esc(h.list)}${h.valid ? " · validade " + esc(String(h.valid).split("-").reverse().join("/")) : ""}</small></article>`;
   })
   .join("")}</details></section>`;
}
function bankAction(action) {
  if (page !== 13 || !session) return;
  if (action === "add") return bankAdd();
  if (action === "csv") return bankCSV();
  if (action === "clear") {
    bankFilter = bankDefaults();
    return render();
  }
  if (action === "more") bankFilter.limit += 24;
  $("bankResults").innerHTML = bankResults();
}
document.addEventListener("input", (e) => {
  if (e.target.form?.id !== "bankFilters") return;
  bankFilter = {
    ...bankDefaults(),
    ...Object.fromEntries(new FormData(e.target.form)),
  };
  bankAction("filter");
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "bankFilters") e.preventDefault();
});
function bankAdd() {
  if (!stores().length)
    return notify("Cadastre um fornecedor ativo em Fornecedores.");
  edit(
    "Registrar preço avulso",
    "<p>Registre uma referência sem alterar as listas. Para corrigir, registre o novo valor com as mesmas especificações.</p>" +
      select("supplier", "Fornecedor", stores(), bankFilter.supplier) +
      field("material", "Material", "", "text", "required maxlength=150") +
      '<div class="grid">' +
      field("brand", "Marca", "", "text", "maxlength=80") +
      field("unit", "Unidade", "", "text", "required maxlength=40") +
      field(
        "amount",
        "Preço unitário (R$)",
        "",
        "text",
        'required inputmode="decimal" maxlength=12',
      ) +
      field("valid", "Válido até", "", "date", "min=" + spToday()) +
      "</div>" +
      "<details><summary>Mais especificações</summary>" +
      bankFields
        .map((k) => field(k, itemFields[k], "", "text", "maxlength=150"))
        .join("") +
      "</details>",
    (v) => {
      const p = find(stores(), v.supplier);
      if (!p || failed || conflict || localStorage.getItem(key) !== raw) {
        notify("Confira o fornecedor e a sincronização antes de registrar.");
        return false;
      }
      if (
        !v.material.trim() ||
        !v.unit.trim() ||
        !/^\d{1,9}([,.]\d{1,2})?$/.test(v.amount.trim()) ||
        cents(v.amount.trim()) <= 0 ||
        (v.valid && v.valid < spToday())
      ) {
        notify(
          "Confira material, unidade, validade e preço positivo com até duas casas.",
        );
        return false;
      }
      const item = {
        id: uid(),
        name: v.material.trim(),
        unit: v.unit.trim(),
        brand: v.brand.trim(),
      };
      for (const k of bankFields) item[k] = v[k].trim();
      s.history.unshift(
        priceRecord(
          { name: "Banco de preços" },
          item,
          p,
          cents(v.amount.trim()) / 100,
          {},
          "Avulso",
          v.valid,
        ),
      );
      bankFilter = bankDefaults();
      save("Preço avulso registrado");
    },
  );
}
function bankCSV() {
  const rows = bankGroups(s, bankFilter).flatMap((g) => g.rows);
  if (!rows.length) return notify("Nenhum registro para exportar.");
  const lines = [
    [
      "Material",
      "Variação",
      "Tema",
      "Marca",
      "Unidade",
      "Modelo",
      "Cor",
      "Tamanho",
      "Especificações",
      "Categoria",
      "Alternativa",
      "Fornecedor",
      "Preço (R$)",
      "Data",
      "Validade",
      "Origem",
      "Situação",
    ],
    ...rows.map((h) => [
      h.name,
      h.option,
      h.theme,
      h.brand,
      h.unit,
      ...bankFields.slice(0, -1).map((k) => h.specs?.[k]),
      h.alternative,
      h.supplier?.name,
      h.value === null ? "" : (h.value / 100).toFixed(2).replace(".", ","),
      h.day,
      h.valid,
      h.source,
      h.state,
    ]),
  ];
  const cell = (v) =>
    '"' +
    String(v ?? "")
      .replace(/[\r\n\t]/g, " ")
      .replace(/^\s*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  download(
    "banco-precos-" + spToday() + ".csv",
    "\ufeff" + lines.map((row) => row.map(cell).join(";")).join("\r\n"),
    "text/csv;charset=utf-8",
  );
}
