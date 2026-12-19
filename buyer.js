// Busca em feixe. Cada estado mantém os subtotais brutos das lojas usadas.
function buyerSearch(items, options, goal) {
  const width = Math.max(
    8,
    Math.min(
      96,
      Math.floor(
        90000 /
          Math.max(
            1,
            biSum(options, (a) => a.length),
          ),
      ),
    ),
  );
  const compare = (a, b) =>
    goal === "few"
      ? a.sums.size - b.sums.size || a.total - b.total
      : a.total - b.total || a.sums.size - b.sums.size;
  let beam = [{ sums: new Map(), total: 0 }],
    limited = false;
  for (const [j, choices] of options.entries()) {
    if (!choices.length) continue;
    const next = new Map();
    for (const parent of beam) {
      for (const p of choices) {
        const old = parent.sums.get(p) || 0;
        const gross = old + cents(items[j].prices[p.id]) * items[j].qty;
        const total =
          parent.total -
          old +
          supplierDiscount(p, old) +
          gross -
          supplierDiscount(p, gross) +
          (old ? 0 : cents(p.freight) + cents(p.trip));
        const sums = new Map(parent.sums);
        sums.set(p, gross);
        const key = JSON.stringify(
          [...sums]
            .map(([v, n]) => [v.id, n])
            .sort(([a], [b]) => a.localeCompare(b)),
        );
        if (!next.has(key)) next.set(key, { parent, sums, total, j, p });
      }
    }
    if (next.size > width) limited = true;
    beam = [...next.values()].sort(compare).slice(0, width);
  }
  const selected = [];
  for (let node = beam[0]; node?.parent; node = node.parent)
    selected[node.j] = node.p.id;
  return { selected, limited };
}
function buyerPlan(data, l, goal = "cost", skip = "", pin = false) {
  const suppliers = data.suppliers.filter(
    (p) => p.state !== "Inativo" && p.id !== skip,
  );
  const ps = comparisonStores(l, suppliers).filter(
    (p) =>
      p.id !== unassigned.id &&
      !(p.delivery === "Sem entrega" && p.pickup === "Sem retirada"),
  );
  const items = l.items.map((i) => variantItem(i, ps, l));
  const choices = items.map((i) =>
    offers(i, ps).filter(
      (p) =>
        cents(i.prices[p.id]) > 0 && (!pin || !i.winner || i.winner === p.id),
    ),
  );
  const { selected, limited } = buyerSearch(items, choices, goal);
  const make = (name, ids) => {
    const a = plan(
      ps,
      true,
      items.map((i, j) => ({
        ...i,
        winner: ids[j] || "",
        prices: ids[j] ? i.prices : {},
      })),
    );
    const group = [...a.groups].map(([p, g]) => ({
      id: p.id,
      name: p.name,
      minimum: cents(p.minimum),
      gross: g.subtotal,
      discount: g.discount,
      extra: g.extra,
      total: g.subtotal - g.discount + g.extra,
    }));
    return {
      name,
      group,
      lines: a.lines,
      missing: a.missing,
      total: a.total,
      discount: biSum(group, (g) => g.discount),
      freight: a.extra,
    };
  };
  const singles = ps
    .map((p) =>
      make(
        p.name,
        choices.map((a) => (a.includes(p) ? p.id : null)),
      ),
    )
    .filter((x) => x.group.length);
  const mix = make(
    "Mix da lista",
    choices.map((a, j) =>
      items[j].winner ? a.find((p) => p.id === items[j].winner)?.id : a[0]?.id,
    ),
  );
  const basic = make(
    "Menor preço unitário",
    choices.map((a) => a[0]?.id),
  );
  const search = make("Combinação calculada", selected);
  const candidates = [mix, basic, ...singles, search];
  const rank = (a, b) =>
    a.missing - b.missing ||
    (goal === "few"
      ? a.group.length - b.group.length || a.total - b.total
      : a.total - b.total || a.group.length - b.group.length);
  const best = [...candidates].sort(rank)[0];
  const single = [...singles].sort(rank)[0];
  const gaps = best.lines.flatMap((x, j) =>
    x
      ? []
      : [
          l.items[j].qty +
            " × " +
            l.items[j].name +
            (pin && items[j].winner
              ? " · loja escolhida sem oferta elegível"
              : " · conferir preço, disponibilidade e validade"),
        ],
  );
  const saving =
    single?.missing === best.missing ? single.total - best.total : null;
  const changes = best.lines.flatMap((line, j) => {
    const old = mix.lines[j];
    if (!line || old?.id === line.id) return [];
    return [
      [
        l.items[j].name,
        old?.store || "Sem oferta",
        line.store,
        line.name,
        old ? money(line.cost - old.cost) : "—",
      ],
    ];
  });
  const delta = mix.missing === best.missing ? mix.total - best.total : null;
  return { best, candidates, limited, gaps, saving, changes, delta };
}
function buyerConfirmed(data) {
  const orders = data.deals.filter((d) => d.state === "Confirmado");
  const groups = purchaseGroups(orders);
  const lines = groups.flatMap((g) =>
    [...g.items.values()].map((i) => ({
      id: g.vendor,
      store: g.store,
      name: i.name,
      qty: i.qty,
      cost: i.unit * i.qty,
    })),
  );
  const group = groups.map((g) => ({
    name: g.store,
    id: g.vendor,
    minimum: cents(find(data.suppliers, g.vendor)?.minimum),
    gross: g.total,
    total: g.total,
    extra: 0,
    discount: 0,
  }));
  const best = {
    name: "Compras confirmadas",
    group,
    lines,
    missing: 0,
    total: biSum(group, (g) => g.total),
    freight: 0,
    discount: 0,
  };
  return { best, gaps: [], orders: orders.length, saving: null };
}
function buyerScreen() {
  return (
    '<div id="buyer"><section class="biIntro"><small>MILLEBOX ESCOLAR · V3.4</small><h2>Agente de compras</h2><div class="bar"><span role="status" id="buyStatus">Lendo dados…</span>' +
    button("Atualizar", "go:15", "soft") +
    '</div></section><div id="buyTools"></div><div id="buyPlan"></div></div>'
  );
}
function buyerRows(result) {
  const { best, gaps } = result;
  const rows = [
    [
      "Fornecedor",
      "Material",
      "Quantidade",
      "Unitário (R$)",
      "Subtotal bruto (R$)",
    ],
  ];
  const br = (n) => (n / 100).toFixed(2).replace(".", ",");
  for (const g of best.group) {
    for (const x of best.lines)
      if (x && x.id === g.id)
        rows.push([g.name, x.name, x.qty, br(x.cost / x.qty), br(x.cost)]);
    rows.push(
      [g.name, "Desconto", "", "", br(g.discount)],
      [g.name, "Logística", "", "", br(g.extra)],
      [g.name, "Total", "", "", br(g.total)],
    );
  }
  rows.push(
    ["", gaps.length ? "Total parcial" : "Total", "", "", br(best.total)],
    ...gaps.map((x) => ["Pendente", x]),
  );
  return rows;
}
function buyerCSV(result) {
  const cell = (x) =>
    '"' +
    String(x)
      .replace(/[\r\n\t]/g, " ")
      .replace(/^\s*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  return (
    "\ufeff" +
    buyerRows(result)
      .map((a) => a.map(cell).join(";"))
      .join("\r\n")
  );
}
function buyerRender(result, goal, budget) {
  const { best, candidates, gaps, limited, saving } = result,
    firm = !candidates;
  const covered = best.lines.filter(Boolean).length;
  if (!covered)
    return panel(
      firm ? "Sem compras confirmadas" : "Sem oferta elegível",
      firm
        ? "A consolidação usa somente pedidos no status Confirmado."
        : "Revise filtros e cotações. " +
            gaps.map((g) => "<p>" + esc(g) + "</p>").join(""),
    );
  const diff = budget ? budget - best.total : 0;
  const caption = firm
    ? "Custo bruto · " + result.orders + " pedido(s)"
    : gaps.length
      ? "Custo parcial"
      : "Custo de compra";
  const tip = firm
    ? "Quantidades aprovadas agrupadas por fornecedor, sem trocar produtos. Frete e descontos da compra conjunta precisam de conferência."
    : (goal === "few"
        ? "Priorizei menos fornecedores"
        : "Priorizei o custo com frete, deslocamento e descontos") +
      " após maximizar a cobertura. " +
      (saving === null
        ? "Não há loja única com cobertura equivalente."
        : saving > 0
          ? "Economia de " +
            money(saving) +
            " sobre a melhor loja única com os mesmos itens."
          : "Uma loja consegue atender esses itens pelo valor recomendado.") +
      (limited
        ? " Busca limitada às combinações mais promissoras. Pode haver outra opção melhor."
        : "");
  const summary =
    '<section class="buyerHero"><small>' +
    caption +
    "</small><b>" +
    money(best.total) +
    "</b><strong>" +
    esc(best.group.length === 1 ? best.group[0].name : best.name) +
    " · " +
    best.group.length +
    " fornecedor(es) · " +
    covered +
    " de " +
    best.lines.length +
    " linhas</strong><p>" +
    esc(tip) +
    "</p>" +
    (budget
      ? '<p class="buyerWarn">' +
        (diff < 0 ? "Acima do limite em " : "Saldo após esta seleção · ") +
        money(Math.abs(diff)) +
        "</p>"
      : "") +
    "</section>";
  const compare = candidates
    ? panel(
        "Comparar cenários",
        biTable([
          "Cobertura e custo",
          [
            "Opção",
            "Itens",
            "Lojas",
            "Desconto",
            "Logística",
            "Total dos itens cobertos",
          ],
          candidates.map((c) => [
            c.name,
            best.lines.length - c.missing + "/" + best.lines.length,
            c.group.length,
            money(c.discount),
            money(c.freight),
            c.group.length ? money(c.total) : "—",
          ]),
        ]) +
          "<small>Totais parciais não incluem os itens pendentes. O mínimo do distribuidor é informativo. Despesas internas e margem de venda ficam fora deste cálculo.</small>",
      )
    : "";
  const impact = firm
    ? ""
    : panel(
        "O que muda no Mix",
        "<p>" +
          (result.delta === null
            ? "Coberturas diferentes. Confira os itens adicionais antes de comparar os totais."
            : result.delta > 0
              ? "Economia de " +
                money(result.delta) +
                " em relação ao Mix, incluindo logística e descontos."
              : result.delta < 0
                ? "O plano custa " +
                  money(-result.delta) +
                  " a mais que o Mix para reduzir o número de lojas."
                : "Mesmo custo total do Mix.") +
          "</p>" +
          (result.changes.length
            ? biTable([
                "Trocas sugeridas",
                ["Material", "Mix", "Sugestão", "Produto", "Diferença bruta"],
                result.changes,
              ])
            : "<p>Os fornecedores escolhidos já atendem à prioridade selecionada.</p>"),
      );
  const pending = gaps.length
    ? panel(
        "Pendências · " + gaps.length,
        "<p>Não compre o kit como completo. Faltam ofertas elegíveis para as linhas abaixo.</p>" +
          gaps.map((g) => "<p>" + esc(g) + "</p>").join(""),
      )
    : "";
  const groups = best.group
    .map((g, j) => {
      const lines = best.lines.filter((x) => x?.id === g.id),
        gap = g.minimum - g.gross;
      const note =
        gap > 0
          ? "Faltam " +
            money(gap) +
            " para o mínimo. Consolide outros pedidos ou negocie com a loja."
          : g.minimum
            ? "Mínimo atingido."
            : "Sem mínimo informado.";
      return panel(
        esc(g.name) + " · " + money(g.total),
        "<p>" +
          esc(note) +
          "</p>" +
          biTable([
            "Materiais",
            ["Produto", "Qtd.", "Unitário", "Subtotal"],
            lines.map((x) => [
              x.name,
              x.qty,
              money(x.cost / x.qty),
              money(x.cost),
            ]),
          ]) +
          "<p>Bruto " +
          money(g.gross) +
          " · Desconto " +
          money(g.discount) +
          " · Logística " +
          money(g.extra) +
          '</p><details><summary>Preparar mensagem ao fornecedor</summary><p>Revise as descrições antes de compartilhar. Nenhum envio automático.</p><textarea readonly rows="5" id="buyerText' +
          j +
          '">' +
          esc(
            [
              "Olá! Poderia confirmar a disponibilidade e os preços destes materiais?",
              ...lines.map((x) => x.qty + " × " + x.name),
              gap > 0
                ? "É possível flexibilizar o pedido mínimo?"
                : "Há desconto por volume?",
              "Qual o prazo de entrega ou retirada?",
            ].join("\n"),
          ) +
          '</textarea><button type="button" class="soft" data-copy-buy="' +
          j +
          '">Copiar mensagem</button></details>',
      );
    })
    .join("");
  return (
    summary +
    pending +
    '<div class="bar"><button id="buyerExport">Baixar plano CSV</button><button id="buyerAI" class="soft">Pedir análise ao Gemini</button></div><p>O Gemini recebe somente indicadores numéricos ao clicar. Confira a sugestão antes de decidir.</p><div id="buyerInsight" role="status"></div>' +
    compare +
    impact +
    groups
  );
}
async function buyerAdvice(result, budget, goal, live) {
  const b = $("buyerAI"),
    out = $("buyerInsight"),
    { best, saving, gaps } = result;
  const stats = {
    purchase: best.total,
    freight: best.freight,
    discount: best.discount,
    suppliers: best.group.length,
    missing: gaps.length,
    belowMinimum: best.group.filter((g) => g.gross < g.minimum).length,
    units: biSum(best.lines, (x) => x?.qty || 0),
    budget,
    savings: saving ?? -1,
    confirmed: result.candidates ? 0 : 1,
    priority: goal === "few" ? 1 : 0,
  };
  b.disabled = true;
  out.textContent = "Analisando a compra…";
  try {
    await refresh();
    if (!live() || !b.isConnected) return;
    const r = await fetch("/api/bi?mode=buyer", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: "Bearer " + session.access_token,
      },
      body: JSON.stringify(stats),
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) {
      out.textContent =
        {
          503: "Gemini não configurado neste ambiente. O plano local continua disponível.",
          403: "Usuário sem acesso à análise Gemini.",
          429: "Aguarde 15 segundos para solicitar nova análise.",
        }[r.status] || "Análise indisponível. Confira sua sessão.";
      return;
    }
    const { advice } = await r.json();
    if (!advice) throw Error();
    if (live()) out.textContent = advice;
  } catch {
    out.textContent =
      "Não foi possível consultar o Gemini. O plano local continua disponível.";
  } finally {
    b.disabled = false;
  }
}
async function mountBuyer() {
  const root = $("buyer"),
    status = $("buyStatus"),
    owner = session.user.id;
  const live = () => root.isConnected && owner === session?.user.id;
  try {
    let data = s;
    if (aiOnly && window.milleboxTest.buyerPreview) {
      await refresh();
      if (!live()) return;
      const params = new URLSearchParams({
        user_id: "eq." + owner,
        order: "revision.desc",
        limit: "1",
        select:
          "user_id,revision,created_at,lists:payload->lists,suppliers:payload->suppliers,deals:payload->deals",
      });
      const r = await fetch(URLBASE + endpoint + "?" + params, {
        headers: headers(),
        method: "GET",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      if (!r.ok) throw Error();
      const [row] = await r.json();
      if (!live()) return;
      if (!row) {
        status.textContent = "Nenhuma revisão sincronizada nesta conta.";
        return;
      }
      if (row.user_id !== owner || !Number.isSafeInteger(row.revision))
        throw Error();
      data = {
        lists: row.lists,
        suppliers: row.suppliers,
        deals: row.deals || [],
      };
      status.textContent =
        "Somente leitura · revisão " +
        row.revision +
        " · " +
        date(row.created_at);
    } else status.textContent = "Consulta local · sem gravação";
    const lists = data.lists.filter((l) => !l.archived && l.items.length);
    const suppliers = data.suppliers.filter((p) => p.state !== "Inativo");
    $("buyTools").innerHTML =
      '<section><form id="buyerForm">' +
      select(
        "mode",
        "O que você quer fazer?",
        [
          { id: "plan", name: "Simular lista" },
          { id: "buy", name: "Consolidar pedidos confirmados" },
        ],
        lists.length ? "plan" : "buy",
      ) +
      '<div id="buyerOptions" class="grid">' +
      select("source", "Lista escolar", lists) +
      select("goal", "Prioridade", [
        { id: "cost", name: "Menor custo total" },
        { id: "few", name: "Menos fornecedores" },
      ]) +
      select("skip", "Simular indisponibilidade", [
        { id: "", name: "Todas as lojas disponíveis" },
        ...suppliers,
      ]) +
      '<label><input type="checkbox" name="pin"> Respeitar as escolhas manuais do Mix</label></div>' +
      field(
        "budget",
        "Limite disponível em R$ (opcional)",
        "",
        "number",
        'min="0.01" step="0.01" inputmode="decimal"',
      ) +
      "<p>As escolhas de produto principal de cada loja são preservadas. Nada é enviado ou alterado.</p></form></section>";
    const form = $("buyerForm"),
      area = $("buyPlan");
    function draw() {
      const f = Object.fromEntries(new FormData(form)),
        firm = f.mode === "buy";
      $("buyerOptions").hidden = firm;
      if (!form.checkValidity()) {
        area.textContent = "Confira o limite disponível.";
        return;
      }
      const l = find(lists, f.source);
      if (!firm && !l) {
        area.textContent = "Nenhuma lista ativa com materiais.";
        return;
      }
      try {
        const result = firm
          ? buyerConfirmed(data)
          : buyerPlan(data, l, f.goal, f.skip, !!f.pin);
        const limit = cents(f.budget);
        area.innerHTML = buyerRender(result, f.goal, limit);
        if (!$("buyerExport")) return;
        $("buyerExport").onclick = () =>
          download(
            "compras-" + spToday() + ".csv",
            buyerCSV(result),
            "text/csv;charset=utf-8",
          );
        $("buyerAI").onclick = () => buyerAdvice(result, limit, f.goal, live);
        for (const btn of area.querySelectorAll("[data-copy-buy]"))
          btn.onclick = async () => {
            const t = $("buyerText" + btn.dataset.copyBuy);
            try {
              await navigator.clipboard.writeText(t.value);
              btn.textContent = "Copiada";
            } catch {
              t.select();
              btn.textContent = "Copie o texto selecionado";
            }
          };
      } catch {
        area.textContent =
          "Não foi possível montar o plano. Confira os fornecedores, quantidades e custos de cada material.";
      }
    }
    form.onsubmit = (e) => e.preventDefault();
    form.onchange = (e) => {
      if (e.target.name !== "budget") draw();
    };
    form.elements.budget.oninput = draw;
    draw();
  } catch {
    if (live())
      status.textContent =
        "Não foi possível consultar os dados. Confira a sessão e atualize.";
  }
}
