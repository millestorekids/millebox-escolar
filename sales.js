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
function plan(ps, manual, prepared) {
  const groups = new Map(),
    lines = [];
  let products = 0,
    extra = 0,
    missing = 0;
  for (const [j, i] of prepared.entries()) {
    const a = offers(i, ps).sort(
        (x, y) =>
          i.prices[x.id] * (1 - (+x.threshold ? 0 : +x.discount || 0) / 100) -
          i.prices[y.id] * (1 - (+y.threshold ? 0 : +y.discount || 0) / 100),
      ),
      p = i.options
        ? offers(i, ps)[0]
        : manual
          ? find(a, i.winner || manual.lines[j]?.id)
          : a[0];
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
      store: p.name,
      name: i.options ? labelOption(i.options[p.id]) : i.name,
      qty: i.qty,
      cost,
    });
  }
  let valid = !!lines.length && !missing;
  for (const [p, g] of groups) {
    g.short = g.subtotal < cents(p.minimum);
    g.blocked = p.delivery === "Sem entrega" && p.pickup === "Sem retirada";
    if (g.short || g.blocked) valid = false;
    g.discount =
      g.subtotal >= cents(p.threshold)
        ? Math.round((g.subtotal * (+p.discount || 0)) / 100)
        : 0;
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
function scenarios(items = list().items) {
  const ps = comparisonStores(),
    prepared = items.map((i) => variantItem(i, true, ps)),
    evaluate = (stores, manual) => plan(stores, manual, prepared),
    single = ps.map((p) => evaluate([p])),
    split = evaluate(ps);
  let best = null;
  function consider(a) {
    if (a.valid && (!best || a.total < best.total)) best = a;
  }
  single.forEach(consider);
  consider(split);
  if (ps.length <= 8) {
    for (let mask = 1; mask < 2 ** ps.length - 1; mask++)
      consider(evaluate(ps.filter((_, j) => mask & (1 << j))));
  }
  const recommended = items.some((i) => variants(i).length)
    ? split
    : best || split;
  return {
    single,
    split,
    best,
    recommended,
    selected: evaluate(ps, recommended),
  };
}
function comparisonCost(a) {
  return a.valid ? money(a.total) : "Inviável ou incompleta";
}
function supplierTotals(l, ps, selected) {
  const rows = l.items.map((i) => variantItem(i, false, ps));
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
    Compra: ${t.picked} selecionados · ${money(t.selected)}</small>`;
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
  const note =
    raw === null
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
function compare() {
  const l = list(),
    ps = comparisonStores();
  if (!l) return empty("Cadastrar lista", 1);
  if (!ps.length) return empty("Cadastrar fornecedor", 3);
  const { single, split, best, recommended, selected } = scenarios();
  const { rows, totals: bySupplier } = supplierTotals(l, ps, selected);
  const integral = single.filter((a) => a.valid).map((a) => a.total);
  return (
    picker() +
    panel(
      "Cenários de compra",
      `<p>Divisão por item com logística e variações selecionadas • ${comparisonCost(split)}</p>
 ${ps.map((p, j) => `<p>Somente ${esc(p.name)} ${p.portal ? esc(p.mode + " • " + p.lead + " • " + p.valid) : ""} • ${comparisonCost(single[j])}</p>`).join("")}
 <p>Melhor compra integral • ${integral.length ? esc(ps[single.findIndex((a) => a.valid && a.total === Math.min(...integral))].name) + " · " + money(Math.min(...integral)) : "Nenhuma oferta completa"}</p><b>Recomendação • ${comparisonCost(recommended)}</b>
 <p>Economia potencial frente à melhor compra integral • ${best && integral.length ? money(Math.min(...integral) - best.total) : "—"}</p>
 <small>Estimativa por menor preço nos grupos de lojas, com mínimo, frete, deslocamento e descontos. Acima de 8 lojas, compara apenas compras integrais e a divisão geral. Não garante o ótimo global.</small>`,
    ) +
    panel(
      "Preços unitários",
      `<div class=scroll><table><tr>${["Item", "Qtd.", ...ps.map((p) => p.name), "Menor", "Maior", "Diferença", "Recomendado", "Selecionado"].map((t) => "<th>" + esc(t) + "</th>").join("")}</tr>
 ${l.items
   .map((original, j) => {
     const i = rows[j];
     const a = offers(i, ps),
       lo = i.prices[a[0]?.id],
       hi = i.prices[a.at(-1)?.id];
     return `<tr><td>${esc(i.name)}</td><td>${i.qty}</td>${ps
       .map((p) => supplierCell(original, i, p, lo))
       .join("")}
 ${[lo, hi, hi - lo].map((v) => "<td>" + (Number.isFinite(v) ? money(cents(v)) : "—") + "</td>").join("")}
 <td>${esc(recommended?.lines[j]?.store || "—")}</td><td>${i.options ? button(selected.lines[j]?.name ? (original.primaryVariant ? "★ " : "") + esc(selected.lines[j].name) + " · " + money(selected.lines[j].cost / original.qty) : "Revisar opções", "options:" + i.id, "soft") : select("winner", "", [{ id: "", name: "Auto · " + (recommended.lines[j]?.store || "—") }, ...a, ...(i.winner && !find(a, i.winner) ? [{ id: i.winner, name: "Rever escolha" }] : [])], i.winner, 'data-win="' + i.id + '"')}</td></tr>`;
   })
   .join(
     "",
   )}<tfoot><tr><th colspan="2">Total por fornecedor</th>${bySupplier.map((t) => "<td>" + supplierBreakdown(t) + "</td>").join("")}<td colspan="5"></td></tr></tfoot></table></div>
 <p>O total soma quantidade × preço válido de cada material, antes de descontos e logística. A cotação original soma os preços registrados, inclusive os que exigem revisão. A compra considera apenas os itens selecionados.</p>`,
    ) +
    panel(
      "Compra selecionada por fornecedor",
      shopping(selected) + button("Ver financeiro", "go:8"),
    )
  );
}
function shopping(a) {
  return (
    [...a.groups]
      .map(
        ([
          p,
          g,
        ]) => `<article><b>${esc(p.name)} · ${money(g.subtotal - g.discount + g.extra)}</b>
 <p>${g.items.length} selecionados para compra · Desconto ${money(g.discount)} · Logística ${money(g.extra)} ${g.short ? "⚠ Abaixo do mínimo" : ""} ${g.blocked ? "⚠ Sem entrega ou retirada" : ""}</p>
 ${g.items.map((i) => `<div>${i.qty} × ${esc(i.options ? labelOption(i.options[p.id]) : i.name)}</div>`).join("")}</article>`,
      )
      .join("") + `<p>${a.missing} sem oferta · ${comparisonCost(a)}</p>`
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
function calc(items) {
  const a = scenarios(items).selected,
    f = list().finance;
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
    "<p>Margem sobre a venda · " +
    (sale > 0
      ? ((sale - cost) / sale).toLocaleString("pt-BR", {
          style: "percent",
          maximumFractionDigits: 2,
        })
      : "—") +
    "</p>" +
    `${a.valid ? "" : "<b>Prévia parcial</b>" + budgetIssues(a) + a.lines.map((line, j) => (line ? "" : "<p>" + (list().items[j].primaryVariant ? "Revisar variação principal" : "Sem oferta válida") + " • " + (j + 1) + " · " + esc(list().items[j].name) + "</p>")).join("")}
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
        panel(
          "Cotações por fornecedor",
          "<p>Valores brutos por loja. Somente os itens selecionados entram no custo da lista.</p>" +
            supplierTotals(list(), comparisonStores(), calc().a)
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
        (item.primaryVariant ? " · " + primarySummary(item) : ""),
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
      (!items.length
        ? "<p>Inclua pelo menos um material.</p>"
        : !omitted.length
          ? "<p>Escolha um material para deixar fora ou use o orçamento completo.</p>"
          : sale <= 0
            ? "<p>Revise os descontos no Financeiro.</p>"
            : "");
    return valid ? { lines: a.lines, cost, sale, omitted } : null;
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
      (lead
        ? "<p>" + esc(lead.contact.name) + "</p>"
        : (s.clients.length
            ? select("client", "Cliente", s.clients)
            : "<p>Cadastre um cliente em Clientes antes de salvar.</p>") +
          field("student", "Aluno", "", "text", "required maxlength=120")),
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
      if (!result) return false;
      let client = lead
        ? s.clients.find((c) => c.leadId === lead.id)
        : find(s.clients, v.client);
      if (!lead && (!client || !v.student.trim())) {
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
      if (!client) {
        client = { id: uid(), leadId: lead.id, name: lead.contact.name };
        s.clients.push(client);
      }
      s.deals.unshift({
        ...result,
        id: uid(),
        client: client.id,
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
  if (!a.valid || sale < 0)
    return notify("Confira preços, descontos e mínimos no comparativo.");
  if (!s.clients.length) return notify("Cadastre um cliente primeiro.");
  edit(
    "Novo orçamento • " + money(sale),
    select("client", "Cliente", s.clients) +
      field("student", "Aluno", "", "text", "required"),
    (v) => {
      s.deals.unshift({
        ...v,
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
    (page === 6
      ? list()
        ? picker() +
          button("Novo orçamento", "budget") +
          button("Orçamento parcial", "partial", "soft") +
          button("Simular margem", "smart", "soft") +
          button("Personalizar para família", "personal", "soft") +
          button("Escolhas das famílias", "returns", "soft")
        : button("Criar lista", "go:1")
      : button("Compras consolidadas", "purchases") +
        button("Abrir orçamentos", "go:6", "soft") +
        deliveryAgenda()) +
    a
      .map((d) =>
        panel(
          esc(d.student) + " · " + money(d.sale),
          `${esc(find(s.clients, d.client)?.name)} · ${esc(d.name)} · ${date(d.time)}
 <p>${esc(d.state)}</p>${d.omitted?.length ? "<p>" + esc(omittedText(d)).replaceAll("\n", "<br>") + "</p>" : ""}${stage(d) >= 0 && stage(d) < 7 ? button("WhatsApp", "message:deal:" + d.id, "soft") : ""}${smartDetails(d)}${page === 7 ? receiptButton(d) + deliveryCard(d) : ""}<details><summary>Materiais</summary>${d.lines.map((i) => `<div>${esc(i.store)} · ${esc(i.qty)} × ${esc(i.name)}</div>`).join("")}</details>${button("Atualizar status", "stage:" + d.id)}`,
        ),
      )
      .join("") +
    (a.length ? "" : "<p>Nenhum registro nesta etapa.</p>")
  );
}
