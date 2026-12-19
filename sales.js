const stages = [
  "Rascunho",
  "Enviado",
  "Aguardando pagamento",
  "Confirmado",
  "Em compra",
  "Aguardando entrega",
  "Entregue",
  "Cancelado",
];
const stage = (d) => stages.indexOf(d.state);
const metrics = (rows) =>
  `<div class=metrics>${rows.map(([name, value, n]) => button(`<span>${icon(n)}${name}</span><b>${value}</b>`, "go:" + n, "metric")).join("")}</div>`;
function totals() {
  const sold = s.deals.filter((d) => stage(d) >= 3 && stage(d) <= 6);
  const sum = (a, k) => a.reduce((v, d) => v + d[k], 0);
  const delivered = sold.filter((d) => stage(d) === 6);
  return metrics([
    ["Faturamento", money(sum(sold, "sale")), 8],
    ["Custos previstos", money(sum(sold, "cost")), 8],
    ["Lucro estimado", money(sum(sold, "sale") - sum(sold, "cost")), 8],
    [
      "Lucro realizado",
      money(sum(delivered, "sale") - sum(delivered, "actual")),
      8,
    ],
  ]);
}
function stats() {
  const sessions = active().flatMap((l) =>
    stores()
      .filter(
        (p) =>
          s.positions[l.id + ":" + p.id]?.item ||
          l.items.some((i) => answered(i, p)),
      )
      .map((p) => progress(l, p)),
  );
  const done = sessions.filter((a) => a.total && a.total === a.done).length;
  return metrics([
    ["Listas ativas", active().length, 1],
    ["Banco de preços", bankRows(s, spToday()).length, 13],
    [
      "Respostas do portal",
      s.lists.reduce((v, l) => v + (l.portalQuotes?.length || 0), 0),
      11,
    ],
    ["Em cotação", sessions.length - done, 2],
    ["Cotações concluídas", done, 11],
    ...stages
      .slice(1, 6)
      .map((name, i) => [
        i === 0 ? "Orçamentos enviados" : name,
        s.deals.filter((d) => stage(d) === i + 1).length,
        i ? 7 : 6,
      ]),
  ]);
}
function home() {
  return `<div class=hero><div><small>MILLEBOX ESCOLAR</small><h1>Material escolar<br>sem complicação.</h1>${button(icon(2) + " Cotação rápida", "go:2", "gold")}${button("＋ Nova lista", "edit:lists", "outline")}</div><img src="./kit.svg" alt=""></div>
 <h2>Visão geral</h2>${stats()}<h2>Resumo financeiro</h2>${totals()}${messageQueue()}<h2>Atividades recentes</h2><section>${events(5)}</section>`;
}
function events(n) {
  return (
    s.events
      .slice(0, n)
      .map(
        (e) =>
          `<article>${esc(e.message)} <small>${date(e.time)}</small></article>`,
      )
      .join("") || "Crie uma lista para começar."
  );
}
function reports() {
  return (
    stats() +
    totals() +
    panel("Histórico de atividades", events()) +
    button("Exportar CSV da lista atual", "csv")
  );
}
function offers(i, ps = comparisonStores()) {
  return ps
    .filter(
      (p) =>
        Number.isFinite(i.prices[p.id]) &&
        currentOffer(i, p) &&
        !details(i, p).alternative,
    )
    .sort((a, b) => i.prices[a.id] - i.prices[b.id]);
}
function supplierDiscount(p,subtotal){
  return subtotal >= cents(p.threshold) ? Math.round((subtotal * (+p.discount || 0)) / 100) : 0;
}
function plan(ps, manual, prepared) {
  const groups = new Map(),
    lines = [];
  let products = 0,
    extra = 0,
    missing = 0;
  for (const [j, i] of prepared.entries()) {
    const a = offers(i, ps);
    const p = manual && i.winner ? find(a, i.winner) : a[0];
    if (!p) {
      missing++;
      lines.push(null);
      continue;
    }
    const cost = cents(i.prices[p.id]) * i.qty;
    const g = groups.get(p) || { subtotal: 0, items: [] };
    g.subtotal += cost;
    g.items.push(i);
    groups.set(p, g);
    lines.push({
      id: p.id,
      ...(window.milleboxTest.quoteControls ? {itemId:i.id} : {}),
      store: p.name,
      name: i.options ? labelOption(i.options[p.id]) : i.name,
      ...(i.options ? { variantId: i.options[p.id].id } : {}),
      qty: i.qty,
      cost,
    });
  }
  let valid = !!lines.length && !missing;
  for (const [p, g] of groups) {
    g.short = g.subtotal < cents(p.minimum);
    g.blocked = p.delivery === "Sem entrega" && p.pickup === "Sem retirada";
    if (g.blocked) valid = false;
    g.discount = supplierDiscount(p,g.subtotal);
    g.extra = cents(p.freight) + cents(p.trip);
    products += g.subtotal - g.discount;
    extra += g.extra;
  }
  return {
    valid,
    missing,
    products,
    extra,
    total: products + extra,
    lines,
    groups,
  };
}
function scenarios(items = list().items, source = list()) {
  const ps = comparisonStores(source),
    prepared = items.map((i) => variantItem(i, ps, source)),
    single = ps.map((p) => plan([p], false, prepared)),
    split = plan(ps, false, prepared),
    mix = plan(ps, true, prepared),
    id = source.budgetStore;
  const selected = id
    ? single[ps.findIndex((p) => p.id === id)] || plan([], false, prepared)
    : mix;
  return { single, split, mix, selected };
}
function supplierTotals(l, ps, selected) {
  const rows = l.items.map((i) => variantItem(i, ps));
  const totals = ps.map((p) => {
    const { done, out, total } = progress(l, p);
    let sum = 0,
      count = 0,
      submitted = 0;
    for (const [j, i] of rows.entries()) {
      const raw = l.items[j].prices[p.id];
      if (Number.isFinite(raw)) submitted += cents(raw) * i.qty;
      if (offers(i, [p]).length) {
        sum += cents(i.prices[p.id]) * i.qty;
        count++;
      }
    }
    const picked = selected.lines.filter((x) => x?.id === p.id);
    return {
      name: p.name,
      sum,
      count,
      submitted,
      quoted: done - out,
      out,
      pending: total - done,
      picked: picked.length,
      selected: picked.reduce((n, x) => n + x.cost, 0),
    };
  });
  return { rows, totals };
}
function supplierBreakdown(t) {
  return `<b>${money(t.sum)}</b> · ${t.count} com oferta válida<br>
    <small>${t.quoted} cotados · ${t.out} indisponíveis · ${t.pending} pendentes<br>
    Cotação original: ${money(t.submitted)}<br>
    Mix: ${t.picked} selecionados · ${money(t.selected)}</small>`;
}
function supplierCell(original, i, p, lo) {
  const id = p.id,
    raw = original.prices[id],
    value = i.prices[id];
  const amount = (price) =>
    money(cents(price)) +
    "<br><small>Total " +
    money(cents(price) * i.qty) +
    "</small>";
  if (offers(i, [p]).length) {
    const extra =
      i.options && raw !== value && Number.isFinite(raw)
        ? "<br><small>Original · " + money(cents(raw)) + "</small>"
        : "";
    return (
      '<td class="' +
      (value === lo ? "low" : "") +
      '">' +
      amount(value) +
      extra +
      "</td>"
    );
  }
  const note = supplierPicks(original).has(id)
    ? "Principal indisponível"
    : raw === null
      ? "Sem estoque"
      : raw === undefined
        ? "Pendente"
        : !currentOffer(original, p)
          ? "Referência vencida ou sem validade"
          : details(original, p).alternative
            ? "Alternativa a revisar · " + esc(details(original, p).alternative)
            : "Revisar oferta";
  return (
    "<td>" + (Number.isFinite(raw) ? amount(raw) + "<br>" : "") + note + "</td>"
  );
}
function changeScenario(l, t) {
  if (!l) return false;
  if (t.hasAttribute("data-scenario")) l.budgetStore = t.value;
  else {
    const i = find(l.items, t.dataset.win || t.dataset.principal);
    if (!i) return false;
    if (t.dataset.win) i.winner = t.value;
    else setSupplierPick(i, t.dataset.vendor, t.value);
  }
  return true;
}
function refreshMap(root, draw, target) {
  const scroller = root.querySelector(".mixScroll");
  const offset = scroller?.scrollLeft,
    top = scroller?.scrollTop;
  const prev = target.getBoundingClientRect().top;
  const parent = target.closest("dialog");
  const key = target.dataset.key;
  draw();
  const next = root.querySelector(".mixScroll");
  if (next && scroller) {
    next.scrollLeft = offset;
    next.scrollTop = top;
  }
  const focus = Array.from(root.querySelectorAll("[data-key]")).find(
    (el) => el.dataset.key === key,
  );
  if (focus) {
    focus.focus({ preventScroll: true });
    const diff = focus.getBoundingClientRect().top - prev;
    if (parent) parent.scrollTop += diff;
    else window.scrollBy(0, diff);
  }
}
function scenarioPicker(ps = comparisonStores()) {
  const id = list().budgetStore || "";
  const choices = [{ id: "", name: "Mix · escolher por item" }, ...ps];
  if (id && !find(ps, id))
    choices.push({ id, name: "Fornecedor indisponível · escolha outro" });
  return select(
    "budgetStore",
    "Usar no orçamento e no Financeiro",
    choices,
    id,
    'data-scenario data-key="scenario"',
  );
}
function storeOptions(i, p, choices) {
  const pick = supplierPicks(i).get(p.id) || "";
  const opts = choices.filter((v) => variantStore(v) === p.id);
  if (!pick && !opts.some((v) => v.id !== "original." + p.id)) return "";
  const values = [
    { id: "", name: "Automático da loja" },
    ...opts.map((v) => ({
      id: v.id,
      name:
        (v.id === "original." + p.id ? "Original · " : "") +
        labelOption(v) +
        " · " +
        money(v.cost),
    })),
  ];
  if (pick && !find(opts, pick))
    values.push({ id: pick, name: "Principal indisponível" });
  return select(
    "principal",
    "Principal nesta loja",
    values,
    pick,
    'data-principal="' +
      esc(i.id) +
      '" data-vendor="' +
      esc(p.id) +
      '" data-key="pick:' +
      esc(i.id) +
      ":" +
      esc(p.id) +
      '"',
  );
}
function planCaption(a) {
  const price = money(a.total);
  const notes = [];
  if (a.missing) notes.push(a.missing + " sem oferta");
  for (const [p, g] of a.groups) {
    if (g.short)
      notes.push(
        esc(p.name) +
          " · faltam " +
          money(cents(p.minimum) - g.subtotal) +
          " para o mínimo",
      );
    if (g.blocked) notes.push(esc(p.name) + " · sem entrega ou retirada");
  }
  return (
    "<b>" +
    price +
    "</b> · " +
    (a.valid
      ? ["Completa", ...notes].join(" · ")
      : notes.join(" · ") || "Sem materiais")
  );
}
function scenarioCard(title, a, items, active) {
  const { cost, sale } = scenarioTotals(a);
  const estimate = a.valid
    ? "<p>Venda prevista " +
      money(sale) +
      " · lucro estimado " +
      money(sale - cost) +
      "</p>"
    : "";
  const details = items
    .map((i, j) => {
      const line = a.lines[j];
      return line
        ? "<li>" +
            esc(line.qty + " × " + line.name) +
            " · <b>" +
            esc(line.store) +
            "</b> · " +
            money(line.cost) +
            "</li>"
        : "<li>" + esc(i.qty + " × " + i.name) + " · Sem oferta válida</li>";
    })
    .join("");
  const charges = [...a.groups]
    .map(
      ([p, g]) =>
        "<p>" +
        esc(p.name) +
        " · " +
        money(g.subtotal) +
        " em produtos · desconto " +
        money(g.discount) +
        " · logística " +
        money(g.extra) +
        "</p>",
    )
    .join("");
  return (
    '<article class="scenarioCard' +
    (active ? " pick" : "") +
    '"><h3>' +
    esc(title) +
    (active ? " · Em uso" : "") +
    "</h3>" +
    planCaption(a) +
    "<p>" +
    a.lines.filter(Boolean).length +
    " de " +
    items.length +
    " materiais</p>" +
    estimate +
    charges +
    "<details open><summary>Itens da cotação</summary><ol>" +
    details +
    "</ol></details></article>"
  );
}
function compare(simulation = false) {
  const l = list();
  if (!l) return empty("Cadastrar lista", 1);
  const ps = comparisonStores();
  if (!ps.length) return empty("Cadastrar fornecedor", 3);
  const { single, mix, split } = scenarios();
  const { rows, totals } = supplierTotals(l, ps, mix);
  const raw = (a) => a.lines.reduce((sum, line) => sum + (line?.cost || 0), 0);
  const mixed = l.items
    .map((original, j) => {
      const i = rows[j],
        a = offers(i, ps),
        lo = i.prices[a[0]?.id],
        hi = i.prices[a.at(-1)?.id];
      const choices = [
        ...usableVariants(original),
        ...originalOffers(original, ps),
      ];
      const choicesByStore = ps
        .map((p) =>
          supplierCell(original, i, p, lo).replace(
            "</td>",
            () => storeOptions(original, p, choices) + "</td>",
          ),
        )
        .join("");
      const opts = [
        { id: "", name: "Auto · " + (split.lines[j]?.store || "sem oferta") },
        ...a.map((p) => ({
          id: p.id,
          name: p.name + " · " + money(cents(i.prices[p.id])),
        })),
      ];
      if (original.winner && !find(a, original.winner))
        opts.push({ id: original.winner, name: "Rever fornecedor" });
      const choice = select(
        "winner",
        "",
        opts,
        original.winner || "",
        'data-win="' +
          esc(original.id) +
          '" data-key="mix:' +
          esc(original.id) +
          '" aria-label="Fornecedor do Mix · ' +
          esc(i.name) +
          '"',
      );
      const line = mix.lines[j];
      return (
        "<tr><td>" +
        esc(i.name) +
        (!simulation && i.options
          ? button("Variações", "options:" + i.id, "soft")
          : "") +
        "</td><td>" +
        i.qty +
        "</td>" +
        choicesByStore +
        '<td class="mixCell">' +
        choice +
        (line
          ? "<b>" +
            money(line.cost) +
            "</b><br><small>" +
            esc(line.store) +
            "</small>"
          : "Rever escolha") +
        "</td>" +
        [lo, hi, hi - lo]
          .map(
            (n) =>
              "<td>" + (Number.isFinite(n) ? money(cents(n)) : "—") + "</td>",
          )
          .join("") +
        "</tr>"
      );
    })
    .join("");
  return (
    (simulation ? "" : picker()) +
    panel(
      "Cenários de compra",
      scenarioPicker(ps) +
        "<p>A principal define o produto dentro de cada loja. O Mix começa com o menor preço unitário válido por linha. Troque o fornecedor no Mix sem alterar as cotações das lojas.</p>" +
        ps
          .map(
            (p, j) =>
              "<p>" +
              esc(p.name) +
              (p.portal
                ? " · " + esc([p.mode, p.lead, p.valid].join(" · "))
                : "") +
              " · " +
              planCaption(single[j]) +
              "</p>",
          )
          .join("") +
        "<p>Mix · " +
        planCaption(mix) +
        "</p><small>Totais acima com descontos e logística. Uma cotação incompleta mostra apenas os itens disponíveis.</small>",
    ) +
    panel(
      "Preços unitários",
      '<div class="scroll mixScroll"><table><thead><tr>' +
        [
          "Item",
          "Qtd.",
          ...ps.map((p) => p.name),
          "Mix · fornecedor",
          "Menor",
          "Maior",
          "Diferença",
        ]
          .map((t) => "<th>" + esc(t) + "</th>")
          .join("") +
        "</tr></thead><tbody>" +
        mixed +
        '</tbody><tfoot><tr><th colspan="2">Total dos materiais</th>' +
        totals.map((t) => "<td>" + supplierBreakdown(t) + "</td>").join("") +
        '<td class="mixCell"><b>' +
        money(raw(mix)) +
        "</b><br>" +
        mix.lines.filter(Boolean).length +
        ' itens no Mix</td><td colspan="3"></td></tr></tfoot></table></div>' +
        "<p>Rodapé sem descontos e logística. A cotação original soma os valores registrados, inclusive preços para revisão. A primeira soma usa as principais válidas.</p>",
    ) +
    panel(
      "Compras por fornecedor",
      '<div class="scenarioCards">' +
        ps
          .map((p, j) =>
            scenarioCard(p.name, single[j], l.items, l.budgetStore === p.id),
          )
          .join("") +
        scenarioCard("Mix", mix, l.items, !l.budgetStore) +
        "</div>" +
        (simulation ? "" : button("Ver financeiro", "go:8")),
    )
  );
}
const costs = {
  margin: "Acréscimo de serviço (%)",
  fixed: "Serviço fixo",
  shipping: "Frete adicional",
  pack: "Embalagem",
  travel: "Deslocamento adicional",
  parking: "Estacionamento",
  tolls: "Pedágios",
  fees: "Taxas de pagamento",
  discount: "Desconto ao cliente",
  other: "Outros custos",
};
function calc(items, source = list()) {
  return scenarioTotals(scenarios(items, source).selected, source);
}
function scenarioTotals(a, source = list()) {
  const f = source.finance || {};
  const cost =
    a.total +
    Object.keys(costs)
      .slice(2)
      .filter((k) => k !== "discount")
      .reduce((sum, k) => sum + cents(f[k]), 0);
  const sale =
    cost +
    Math.round((a.products * (+f.margin || 0)) / 100) +
    cents(f.fixed) -
    cents(f.discount);
  return { a, cost, sale };
}
function summary() {
  const { a, cost, sale } = calc();
  return (
    "<p>Orçamento · " +
    (list().budgetStore
      ? esc(
          find(comparisonStores(), list().budgetStore)?.name ||
            "Fornecedor indisponível",
        )
      : "Mix") +
    "</p><p>Margem sobre a venda · " +
    (sale > 0
      ? ((sale - cost) / sale).toLocaleString("pt-BR", {
          style: "percent",
          maximumFractionDigits: 2,
        })
      : "—") +
    "</p>" +
    `${a.valid ? "" : "<b>Prévia parcial</b>" + budgetIssues(a) + a.lines.map((line, j) => (line ? "" : "<p>" + (supplierPicks(list().items[j]).size ? "Revisar variação principal" : "Sem oferta válida") + " • " + (j + 1) + " · " + esc(list().items[j].name) + "</p>")).join("")}
 ${[
   ["Produtos líquidos", a.products],
   ["Logística das lojas", a.extra],
   ["Custo total", cost],
   ["Venda / receita prevista", sale],
   ["Lucro bruto", sale - a.products],
   ["Lucro estimado", sale - cost],
 ]
   .map(([k, v]) => `<p>${k} <b>${money(v)}</b></p>`)
   .join("")}`
  );
}
function finance() {
  return (
    totals() +
    receiptsPanel() +
    (list()
      ? picker() +
        scenarioPicker() +
        panel(
          "Cotações por fornecedor",
          "<p>Valores brutos por loja. O custo da lista usa apenas o cenário escolhido acima.</p>" +
            supplierTotals(list(), comparisonStores(), scenarios().mix)
              .totals.map(
                (t) =>
                  "<article><h3>" +
                  esc(t.name) +
                  "</h3>" +
                  supplierBreakdown(t) +
                  "</article>",
              )
              .join(""),
        ) +
        panel(
          "Custos adicionais e serviço",
          `<small>Valores em reais. O acréscimo incide sobre o custo líquido dos produtos. A margem é o lucro dividido pela venda. Os custos são repassados ao cliente.</small><div id=costs class=grid>${Object.entries(
            costs,
          )
            .map(([k, t]) =>
              field(k, t, list().finance[k], "number", "min=0 step=0.01"),
            )
            .join("")}</div>`,
        ) +
        panel(
          "Resultado da lista",
          "<div id=summary>" +
            summary() +
            "</div>" +
            button("Mapa comparativo", "go:11", "soft") +
            button("Criar orçamento", "budget") +
            button("Orçamento parcial", "partial", "soft"),
        )
      : empty("Criar lista", 1))
  );
}
function omittedText(d) {
  if (!d.omitted?.length) return "";
  return [
    "Orçamento parcial • fora do total",
    ...d.omitted.map((i) => i.qty + " × " + i.name + " — " + i.reason),
  ].join("\n");
}
function budgetIssues(a) {
  const problems = [];
  for (const [p, g] of a.groups) {
    if (g.short)
      problems.push(p.name + " • mínimo de " + money(cents(p.minimum)));
    if (g.blocked) problems.push(p.name + " • sem entrega ou retirada");
  }
  return problems.map((t) => "<p>" + esc(t) + "</p>").join("");
}
function proposalFields() {
  return (
    field(
      "student",
      "Aluno",
      "",
      "text",
      'required maxlength=120 pattern=".*\\S.*"',
    ) +
    (s.clients.length
      ? select(
          "client",
          "Responsável (opcional)",
          [{ id: "", name: "Sem vínculo" }, ...s.clients],
          "",
        )
      : "") +
    displayFields() +
    '<p>Salve pelo nome do aluno. Depois, abra o orçamento para gerar o link de aprovação.</p><p id="budgetError" role="alert"></p>'
  );
}
function quoteTerms(a, source=list()) {
  const minimums = [...a.groups]
    .filter(([, g]) => g.short)
    .map(([p]) => p.name + " · " + money(cents(p.minimum)));
  return {
    minimums,
    terms: {
      products: a.products,
      margin: Number(source.finance.margin || 0),
      vendors: Object.fromEntries(
        [...a.groups].map(([p, g]) => [
          p.id,
          {
            name: p.name,
            threshold: cents(p.threshold),
            discount: Number(p.discount || 0),
            freight: g.extra,
            minimum: 0,
          },
        ]),
      ),
    },
  };
}
function minimumNotice(a) {
  return [...a.groups.values()].some((g) => g.short)
    ? "<p><b>Pedido mínimo ainda não atingido.</b> Informativo para a compra consolidada. Some os pedidos das famílias.</p>"
    : "";
}
function partialBudget(lead) {
  const l = list();
  if (!l?.items.length) return notify("Adicione materiais à lista.");
  const token = box.token;
  const original = calc().a;
  const rows = l.items.map((item, j) => {
    const missing = !original.lines[j];
    const reasons = missing ? ["Sem oferta válida"] : ["Incluir"];
    reasons.push("Fora deste orçamento", "Responsável fornecerá");
    return select(
      "include" + j,
      j +
        1 +
        " · " +
        esc(item.qty) +
        " × " +
        esc(item.name) +
        (original.lines[j]
          ? " · " +
            esc(original.lines[j].store + " · " + original.lines[j].name)
          : ""),
      choices(reasons),
      reasons[0],
      "data-part",
    );
  });
  function preview() {
    const items = [],
      omitted = [];
    l.items.forEach(({ qty, name }, j) => {
      const reason = $("form").elements["include" + j].value;
      if (reason === "Incluir") items.push(l.items[j]);
      else omitted.push({ name, qty, reason });
    });
    const { a, cost, sale } = calc(items);
    const valid = omitted.length && a.valid && sale > 0;
    $("partialTotal").innerHTML =
      "<b>" +
      items.length +
      " de " +
      l.items.length +
      " itens · " +
      money(sale) +
      "</b><br>Custo " +
      money(cost) +
      " · Fora do total " +
      omitted.length +
      budgetIssues(a) +
      minimumNotice(a) +
      (!items.length
        ? "<p>Inclua pelo menos um material.</p>"
        : !omitted.length
          ? "<p>Escolha um material para deixar fora ou use o orçamento completo.</p>"
          : sale <= 0
            ? "<p>Revise os descontos no Financeiro.</p>"
            : "");
    return valid
      ? { lines: a.lines, cost, sale, omitted, ...quoteTerms(a) }
      : null;
  }
  const missing = l.items.flatMap((i, j) => (original.lines[j] ? [] : [j]));
  edit(
    "Orçamento parcial",
    "<p>Somente os itens incluídos entram no pedido. A lista original fica intacta. Custos fixos e descontos da lista continuam valendo.</p>" +
      '<div id="partialTotal" role="status"></div>' +
      (missing.length
        ? "<h3>Sem oferta válida</h3>" + missing.map((j) => rows[j]).join("")
        : "") +
      "<details><summary>Revisar itens com preço (" +
      (rows.length - missing.length) +
      ")</summary>" +
      rows.filter((_, j) => original.lines[j]).join("") +
      "</details>" +
      (lead ? "<p>" + esc(lead.contact.name) + "</p>" : proposalFields()),
    async (v) => {
      if (
        list() !== l ||
        token !== box.token ||
        (lead &&
          (!session || find(leads, lead.id) !== lead || lead.status >= 5))
      ) {
        notify("A lista mudou. Reabra o orçamento.");
        return false;
      }
      const result = preview();
      if (!result) {
        $("partialTotal").insertAdjacentHTML(
          "beforeend",
          "<p role=alert>Não foi possível salvar. Revise a inclusão dos itens, entrega e total.</p>",
        );
        $("partialTotal").scrollIntoView({ block: "center" });
        return false;
      }
      let client = lead
        ? s.clients.find((c) => c.leadId === lead.id)
        : find(s.clients, v.client);
      if (!lead && ((v.client && !client) || !v.student.trim())) {
        notify("Confira o cliente e o aluno.");
        return false;
      }
      if (
        !confirm(
          "Criar orçamento parcial de " +
            money(result.sale) +
            "?\n" +
            omittedText(result),
        )
      )
        return false;
      if (lead && !client) {
        client = { id: uid(), leadId: lead.id, name: lead.contact.name };
        s.clients.push(client);
      }
      s.deals.unshift({
        ...result,
        ...quoteSource(l,result.lines,v),
        id: uid(),
        client: client?.id || "",
        student: lead ? lead.contact.name : v.student.trim(),
        ...(lead ? { leadId: lead.id } : {}),
        name: l.name,
        list: l.id,
        state: stages[0],
        time: Date.now(),
      });
      save("Orçamento parcial criado");
      if (lead && !failed) await setLead(lead, 4);
      if (!lead) page = 6;
    },
    "Criar orçamento parcial",
  );
  $("form")
    .querySelectorAll("[data-part]")
    .forEach((el) => (el.onchange = preview));
  preview();
}

function budget() {
  if (!list()) return go(1);
  const { a, sale, cost } = calc();
  if (a.missing) return partialBudget();
  if (!a.valid || sale <= 0)
    return notify("Confira preços, entrega e descontos no comparativo.");
  const token = box.token,
    source = list();
  edit(
    "Novo orçamento • " + money(sale),
    budgetIssues(a) + minimumNotice(a) + proposalFields(),
    (v) => {
      if (token !== box.token || list() !== source || !v.student.trim()) {
        $("budgetError").textContent =
          "Confira o aluno e reabra o orçamento se a lista mudou.";
        return false;
      }
      s.deals.unshift({
        client: v.client || "",
        student: v.student.trim(),
        ...quoteTerms(a),
        ...quoteSource(source,a.lines,v),
        id: uid(),
        name: list().name,
        list: list().id,
        lines: a.lines,
        cost,
        sale,
        state: stages[0],
        time: Date.now(),
      });
      save("Orçamento criado • " + v.student);
      page = 6;
    },
  );
}
function deals() {
  const a = s.deals.filter((d) => (page === 6 ? stage(d) < 2 : stage(d) >= 2));
  return (
    (page===6 && (aiOnly || window.milleboxTest.shopEnabled) ? button("Loja virtual","shop") : "") +
    (page === 6 && aiOnly && window.milleboxTest.quotePreview
      ? button("Simular orçamento da nuvem", "flexPreview")+button("Gerar link de teste","pilotIssue")+button("Retornos de teste","pilotReturns","soft")
      : "") +
    (page === 6 &&
    aiOnly &&
    window.milleboxTest.budgetDemo &&
    !s.lists.some((l) => l.budgetDemo)
      ? button("Testar 25 de 27 itens", "budgetDemo", "soft")
      : "") +
    (page === 6
      ? list()
        ? picker() +
          scenarioPicker() +
          button("Novo orçamento", "budget") +
          button("Orçamento parcial", "partial", "soft") +
          button("Simular margem", "smart", "soft") +
          button("Personalizar para família", "personal", "soft") +
          (window.milleboxTest.flexible && !window.milleboxTest.saasPreview ? button("Link coletivo por turma", "classQuote", "soft") : "") +
          button("Escolhas das famílias", "returns", "soft")
        : button("Criar lista", "go:1")
      : button("Compras consolidadas", "purchases") +
        button("Abrir orçamentos", "go:6", "soft") +
        deliveryAgenda()) +
    a
      .map((d) =>
        panel(
          esc(d.student) + " · " + money(d.sale),
          `${esc(find(s.clients, d.client)?.name || "Sem vínculo")} · ${esc(d.name)} · ${date(d.time)}
 <p>${esc(d.state)}${d.shopMode ? " · Loja · "+esc(d.shopMode) : ""}</p>${d.omitted?.length ? "<p>" + esc(omittedText(d)).replaceAll("\n", "<br>") + "</p>" : ""}${stage(d) >= 0 && stage(d) < 7 ? button("WhatsApp", "message:deal:" + d.id, "soft") : ""}${d.minimums?.length ? "<p>Mínimo para compra consolidada · " + esc(d.minimums.join(", ")) + "</p>" : ""}${page === 6 ? button("Link de aprovação", "approval:" + d.id) + button("Baixar orçamento", "fileBudget:" + d.id, "soft") + quoteButtons(d) : ""}${d.sentQuote ? "<details><summary>Orçamento enviado · " + money(d.sentQuote.sale) + "</summary>" + d.sentQuote.lines.map((x) => "<p>" + esc(x.qty + " × " + x.name) + "</p>").join("") + "</details>" : ""}${smartDetails(d)}${page === 7 ? receiptButton(d) + deliveryCard(d) : ""}<details><summary>Materiais</summary>${d.lines.map((i) => `<div>${esc(i.store)} · ${esc(i.qty)} × ${esc(i.name)}</div>`).join("")}</details>${button("Atualizar status", "stage:" + d.id)}`,
        ),
      )
      .join("") +
    (a.length ? "" : "<p>Nenhum registro nesta etapa.</p>")
  );
}
