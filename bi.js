// Todos os valores monetários do painel são centavos. A leitura não substitui s.
function biSource(data) {
  const lists = new Map(data.lists.map((l) => [l.id, l])),
    schools = new Map(data.schools.map((e) => [e.id, e.name]));
  const vendors = new Map(data.suppliers.map((v) => [v.id, v.name]));
  function tags(id) {
    const l = lists.get(id) || lists.get(String(id).replace(/^preview_/, ""));
    return {
      school: schools.get(l?.school) || "Sem escola",
      grade: l?.grade || l?.group || "Sem série",
      list: l,
    };
  }
  const deals = data.deals.map((d) => {
    const { school, grade, list } = tags(d.list);
    const lines = d.lines.map((x) => {
      const id = x.vendor || x.id,
        source = list?.portalQuotes?.find((p) => p.id === id)?.sourceId || id;
      return {
        name: x.name,
        qty: x.qty,
        cost: x.cost,
        store: vendors.get(source) || x.store || "Sem fornecedor",
        source,
      };
    });
    const stores = new Set(lines.map((x) => x.source || x.store));
    const n = stage(d);
    return {
      day: d.time ? bankDate.format(d.time) : "",
      school,
      grade,
      lines,
      n,
      sale: d.sale,
      cost: d.cost,
      actual: d.actual,
      paid: balance(d).paid,
      channel: d.shopRequest ? "Loja virtual" : "Orçamento",
      composition:
        stores.size > 1 ? "Mix" : lines[0]?.store || "Sem fornecedor",
    };
  });
  const history = bankRows(data, spToday())
    .filter((h) => h.value > 0 && h.available !== false)
    .map((h) => {
      const { school, grade } = tags(h.listId);
      return {
        school,
        grade,
        day: h.day,
        price: h.value,
        product: h.product,
        store: h.supplier?.name || "Sem fornecedor",
        id: h.store,
        name: [h.name, h.option, h.brand, h.unit, h.theme]
          .filter(Boolean)
          .join(" · "),
      };
    });
  const projections = [];
  const activeSuppliers = data.suppliers.filter((p) => p.state !== "Inativo");
  for (const l of data.lists) {
    if (l.archived || !l.items.length) continue;
    const { school, grade } = tags(l.id);
    const ps = comparisonStores(l, activeSuppliers);
    const prepared = l.items.map((i) => variantItem(i, ps, l));
    for (const p of [...ps, null]) {
      const a = plan(p ? [p] : ps, !p, prepared);
      if (a.missing === prepared.length) continue;
      const { cost, sale } = scenarioTotals(a, l);
      const status = [
        a.missing ? "Parcial" : "Completa",
        ...[...a.groups.values()].flatMap((g) => [
          g.short ? "Abaixo do mínimo" : "",
          g.blocked ? "Sem entrega ou retirada" : "",
        ]),
      ].filter(Boolean);
      projections.push({
        school,
        grade,
        row: [
          l.name,
          p?.name || "Mix",
          String(prepared.length - a.missing) + "/" + prepared.length,
          money(cost),
          money(sale),
          money(sale - cost),
          biPct(sale - cost, sale),
          [...new Set(status)].join(" · "),
        ],
      });
    }
  }
  return { deals, history, projections };
}
const biSum = (rows, fn) => rows.reduce((t, x) => t + fn(x), 0);
const biPct = (a, b) =>
  b
    ? (a / b).toLocaleString("pt-BR", {
        style: "percent",
        maximumFractionDigits: 1,
      })
    : "—";
function biGroups(rows, key) {
  const groups = new Map();
  for (const r of rows) {
    const k = key(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  return [...groups];
}
function biMetrics(source, f) {
  const match = (r) =>
    (!f.from || r.day >= f.from) &&
    (!f.to || (r.day && r.day <= f.to)) &&
    (!f.school || r.school === f.school) &&
    (!f.grade || r.grade === f.grade);
  const all = source.deals.filter(
    (d) => match(d) && (!f.channel || d.channel === f.channel),
  );
  const sold = all.filter((d) => d.n >= 3 && d.n <= 6),
    delivered = sold.filter((d) => d.n === 6 && Number.isFinite(d.actual));
  const open = all.filter((d) => d.n === 0 || d.n === 1),
    waiting = all.filter((d) => d.n === 2),
    buy = sold.filter((d) => d.n === 3);
  const quotes = all.filter(
    (d) => d.channel === "Orçamento" && d.n >= 0 && d.n < 7,
  );
  const converted = quotes.filter((d) => d.n >= 2).length;
  const sales = biSum(sold, (d) => d.sale),
    cost = biSum(sold, (d) => d.cost);
  const profit = biSum(delivered, (d) => d.sale - d.actual),
    fees = +f.fee || 0;
  const contribution = sales - cost - Math.round((sales * fees) / 100);
  const buying = biSum(buy, (d) => d.cost),
    paid = biSum(buy, (d) => d.paid);
  const gap = Math.max(0, buying - paid),
    pending = biSum(waiting, (d) => d.cost);
  const forecast = quotes.length
    ? Math.round((biSum(open, (d) => d.cost) * converted) / quotes.length)
    : 0;
  const rows = sold.flatMap((d) => d.lines);
  const results = (rs) => [
    rs.length,
    biSum(rs, (d) => d.sale),
    biSum(rs, (d) => d.cost),
  ];
  const revenueBy = (k) =>
    biGroups(sold, (d) => d[k])
      .map(([name, rs]) => {
        const [n, s, c] = results(rs);
        return [
          name,
          n,
          money(s),
          money(c),
          money(s - c),
          biPct(s - c, s),
          s,
          s - c,
        ];
      })
      .sort((a, b) => b[6] - a[6]);
  const months = biGroups(sold, (d) => d.day.slice(0, 7) || "Sem data")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, rs]) => [month, ...results(rs)]);
  const rank = (items, k) =>
    biGroups(items, (x) => x[k])
      .map(([name, a]) => [
        name,
        biSum(a, (x) => x.qty),
        biSum(a, (x) => x.cost),
      ])
      .sort((a, b) => (k === "store" ? b[2] - a[2] : b[1] - a[1]));
  const prices = source.history.filter(
    (h) =>
      match(h) &&
      (!f.term ||
        normalizeMaterial(h.name + " " + h.store).includes(
          normalizeMaterial(f.term),
        )),
  );
  const series = biGroups(
    prices.filter((h) => h.day),
    (h) => JSON.stringify([h.id, h.product]),
  )
    .map(([, group]) => {
      group.sort((a, b) => a.day.localeCompare(b.day));
      const a = group[0],
        b = group.at(-1);
      return [
        b.name,
        b.store,
        group.length,
        a.day,
        money(a.price),
        b.day,
        money(b.price),
        a.day !== b.day ? biPct(b.price - a.price, a.price) : "—",
      ];
    })
    .sort((a, b) => b[5].localeCompare(a[5]));
  const linesTable = (a) => a.map(([x, n, c]) => [x, n, money(c)]);
  const hdr = [
    "Pedidos",
    "Venda",
    "Custo previsto",
    "Lucro previsto",
    "Margem",
  ];
  const revenueTable = (key, label) => [
    [label, ...hdr],
    revenueBy(key).map((a) => a.slice(0, 6)),
  ];
  const tables = [
    [
      "Vendas por mês",
      ["Mês", "Pedidos", "Venda", "Custo previsto"],
      months.map(([m, n, v, c]) => [m, n, money(v), money(c)]),
    ],
    ["Escolas", ...revenueTable("school", "Escola")],
    ["Séries", ...revenueTable("grade", "Série")],
    ["Rentabilidade por composição", ...revenueTable("composition", "Origem")],
    [
      "Fornecedores",
      ["Fornecedor", "Unidades", "Compra bruta"],
      linesTable(rank(rows, "store")),
    ],
    [
      "Produtos",
      ["Material", "Unidades", "Compra bruta"],
      linesTable(rank(rows, "name")),
    ],
    [
      "Próximas compras",
      ["Fornecedor", "Unidades", "Compra bruta"],
      linesTable(
        rank(
          buy.flatMap((d) => d.lines),
          "store",
        ),
      ),
    ],
    [
      "Evolução dos preços",
      [
        "Material",
        "Fornecedor",
        "Registros",
        "Início",
        "Preço inicial",
        "Fim",
        "Preço final",
        "Variação",
      ],
      series,
    ],
    [
      "Cotações atuais",
      [
        "Lista",
        "Origem",
        "Itens",
        "Custo",
        "Venda",
        "Lucro",
        "Margem",
        "Situação",
      ],
      source.projections
        .filter(
          (x) =>
            (!f.school || f.school === x.school) &&
            (!f.grade || f.grade === x.grade),
        )
        .map((x) => x.row),
    ],
  ];
  const cards = [
    ["Faturamento", money(sales), sold.length + " pedidos"],
    ["Custo previsto", money(cost), "Pedidos vendidos"],
    [
      "Lucro estimado",
      money(sales - cost),
      biPct(sales - cost, sales) + " sobre vendas",
    ],
    [
      "Lucro realizado",
      money(profit),
      delivered.length + " entregas com custo real",
    ],
    [
      "Contribuição estimada",
      money(contribution),
      biPct(contribution, sales) + " sobre vendas",
    ],
    [
      "Conversão",
      biPct(converted, quotes.length),
      converted + " de " + quotes.length + " orçamentos",
    ],
  ];
  const plan = [
    ["Compra confirmada", money(buying), buy.length + " pedidos a comprar"],
    ["Capital a cobrir", money(gap), money(paid) + " recebido nesse grupo"],
    [
      "Aguardando pagamento",
      money(pending),
      waiting.length + " pedidos · custo",
    ],
    [
      "Demanda potencial",
      money(forecast),
      open.length + " propostas em aberto",
    ],
  ];
  return {
    cards,
    plan,
    tables,
    months,
    undated: prices.filter((h) => !h.day).length,
    aggregates: {
      sales,
      cost,
      profit,
      contribution,
      gap,
      buying,
      forecast,
      pending,
      quotes: quotes.length,
      converted,
      orders: sold.length,
      open: open.length,
    },
    tips: [
      gap
        ? "Reserve " +
          money(gap) +
          " para cobrir os pedidos confirmados após os recebimentos registrados."
        : "Confira os recebimentos antes de assumir novas compras.",
      open.length
        ? "Acompanhe " +
          open.length +
          " propostas em aberto, com venda potencial de " +
          money(biSum(open, (d) => d.sale)) +
          "."
        : "Não há propostas abertas neste recorte.",
      ...revenueBy("composition")
        .filter((x) => x[7] < 0)
        .map(
          (x) => "Revise o preço de venda de " + x[0] + " por margem negativa.",
        ),
    ],
  };
}
function biScreen() {
  return '<div id="bi"><section class="biIntro"><small>MILLEBOX ESCOLAR · V3.3</small><h2>Visão do negócio</h2><div class="bar"><span id="biStatus" role="status"></span><button id="biReload" class="soft">Atualizar</button></div></section><div id="biControls"></div><div id="biResults"></div></div>';
}
function biTable([name, head, rows], i) {
  if (!rows.length)
    return "<h3>" + esc(name) + "</h3><p>Sem registros no recorte.</p>";
  const table = (part) =>
    '<div class="biScroll" tabindex="0"><table><thead><tr>' +
    head.map((x) => "<th>" + esc(x) + "</th>").join("") +
    "</tr></thead><tbody>" +
    part
      .map(
        (row) =>
          "<tr>" + row.map((x) => "<td>" + esc(x) + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table></div>";
  return (
    "<h3>" +
    esc(name) +
    "</h3>" +
    table(rows.slice(0, 8)) +
    (rows.length > 8
      ? "<details><summary>Mais " +
        (rows.length - 8) +
        " registros</summary>" +
        table(rows.slice(8)) +
        "</details>"
      : "")
  );
}
function biReport(m) {
  const tiles = (cards) =>
    '<div class="biTiles">' +
    cards
      .map(
        ([a, b, c]) =>
          "<article><span>" +
          esc(a) +
          "</span><b>" +
          esc(b) +
          "</b><small>" +
          esc(c) +
          "</small></article>",
      )
      .join("") +
    "</div>";
  const peak = Math.max(1, ...m.months.map((x) => x[2]));
  const chart = m.months
    .slice(-12)
    .map(
      ([month, n, v]) =>
        '<div class="biBar"><span>' +
        esc(month) +
        '</span><div><i style="width:' +
        Math.max(0, (100 * v) / peak) +
        '%"></i></div><b>' +
        money(v) +
        "</b></div>",
    )
    .join("");
  return (
    tiles(m.cards) +
    panel(
      "Vendas no período",
      "<p>Por mês de criação · últimos 12 meses com vendas no recorte</p>" +
        chart +
        biTable(m.tables[0]),
    ) +
    panel(
      "Compras e capital de giro",
      tiles(m.plan) +
        "<p>Capital a cobrir considera o custo previsto dos pedidos confirmados menos os recebimentos registrados nesses pedidos. Demanda potencial aplica a taxa de conversão ao custo das propostas abertas.</p>" +
        biTable(m.tables[6]),
    ) +
    panel(
      "Ações sugeridas",
      m.tips.map((t) => "<p>" + esc(t) + "</p>").join("") +
        '<button id="biGemini">Analisar com Gemini</button><p>Ao clicar, você envia somente os totais numéricos deste recorte ao Gemini. Revise as sugestões antes de agir.</p><div role="status" id="biAdvice"></div>',
    ) +
    panel(
      "Desempenho comercial",
      "<p>Mix reúne pedidos com mais de um fornecedor. As compras brutas consideram os preços dos itens antes de descontos e fretes globais.</p>" +
        m.tables.slice(1, 6).map(biTable).join(""),
    ) +
    panel(
      "Fornecedor ou Mix?",
      "<p>Simulação das listas ativas com os preços válidos hoje. Filtrada por escola e série. Compare a cobertura dos materiais antes de escolher pelo custo.</p>" +
        biTable(m.tables[8]),
    ) +
    panel(
      "Banco de preços",
      "<p>Compara o primeiro e o último registro datado de cada produto e fornecedor. O filtro de canal não se aplica às cotações. Sem data no recorte · " +
        m.undated +
        "</p>" +
        biTable(m.tables[7]),
    ) +
    "<details><summary>Como calculamos os indicadores</summary><p>Datas de criação em São Paulo. Vendas incluem pedidos confirmados até entregues. O lucro realizado usa apenas entregas com custo real registrado. A contribuição estima todos os custos previstos como variáveis e desconta o percentual adicional informado. Não repita taxas já incluídas nos custos.</p><p>Conversão considera registros de orçamento que viraram pedidos, inclusive aguardando pagamento. Exclui cancelamentos e Loja Virtual. É uma estimativa por registro, pois pedidos importados podem não ter proposta anterior registrada. A previsão não garante vendas. Escola e série seguem o cadastro atual da lista.</p></details>"
  );
}
function biCSV(m, f) {
  const value = (x) => {
    let t = String(x);
    if (/^\s*[=+@-]/.test(t)) t = "'" + t;
    return '"' + t.replaceAll('"', '""') + '"';
  };
  return (
    "\uFEFF" +
    [
      ["MilleBox Escolar", "Inteligência comercial"],
      ["De", "Até", "Escola", "Série", "Canal", "Taxa %", "Busca de preços"],
      [f.from, f.to, f.school, f.grade, f.channel, f.fee, f.term],
      ...m.cards,
      ...m.plan,
      ...m.tables.flatMap(([title, head, rows]) => [
        [],
        [title],
        head,
        ...rows,
      ]),
    ]
      .map((r) => r.map(value).join(";"))
      .join("\r\n")
  );
}
async function mountBI() {
  const root = $("bi"),
    owner = session.user.id,
    cloud = aiOnly && window.milleboxTest.biPreview;
  const live = () => root.isConnected && session?.user.id === owner;
  const status = root.querySelector("#biStatus");
  $("biReload").onclick = () => go(14);
  status.textContent = "Calculando indicadores…";
  try {
    let data = s,
      info = "Dados deste aparelho";
    if (cloud) {
      await refresh();
      if (!live()) return;
      const params = new URLSearchParams({
        user_id: "eq." + owner,
        order: "revision.desc",
        limit: "1",
        select:
          "user_id,revision,created_at,lists:payload->lists,schools:payload->schools,suppliers:payload->suppliers,history:payload->history,deals:payload->deals",
      });
      const res = await fetch(URLBASE + endpoint + "?" + params, {
        headers: headers(),
        method: "GET",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw Error();
      const [r] = await res.json();
      if (!live()) return;
      if (!r) {
        status.textContent = "Nenhuma revisão sincronizada nesta conta.";
        return;
      }
      if (r.user_id !== owner || !Number.isSafeInteger(r.revision))
        throw Error();
      data = {
        lists: r.lists,
        schools: r.schools || [],
        suppliers: r.suppliers,
        history: r.history || [],
        deals: r.deals,
      };
      info =
        "Nuvem · somente leitura · revisão " +
        r.revision +
        " · " +
        date(r.created_at);
    }
    const source = biSource(data);
    data = null;
    status.textContent = info;
    const opts = (k) => [
      { id: "", name: "Todos" },
      ...choices(
        [
          ...new Set(
            [...source.deals, ...source.history, ...source.projections].map(
              (x) => x[k],
            ),
          ),
        ].sort((a, b) => a.localeCompare(b, "pt-BR")),
      ),
    ];
    $("biControls").innerHTML =
      '<form id="biFilters">' +
      field("from", "Desde", "", "date") +
      field("to", "Até", "", "date") +
      select("school", "Escola", opts("school")) +
      select("grade", "Série", opts("grade")) +
      select("channel", "Canal", [
        { id: "", name: "Todos" },
        ...choices(["Orçamento", "Loja virtual"]),
      ]) +
      field(
        "fee",
        "Taxa variável adicional (%)",
        0,
        "number",
        'min="0" max="100" step=".01" required',
      ) +
      field("term", "Buscar no banco de preços", "", "search") +
      '<div class="bar"><button type="reset" class="soft">Limpar</button><button type="button" id="biCSV">Exportar CSV</button></div></form>';
    const form = $("biFilters");
    function draw() {
      const f = Object.fromEntries(new FormData(form));
      const invalid =
        !form.checkValidity() || (f.from && f.to && f.from > f.to);
      $("biCSV").disabled = !!invalid;
      if (invalid) {
        $("biResults").textContent =
          "Confira a ordem das datas e a taxa entre 0% e 100%.";
        return;
      }
      const m = biMetrics(source, f);
      $("biResults").innerHTML = biReport(m);
      $("biCSV").onclick = () =>
        download(
          "MilleBox-BI-" + spToday() + ".csv",
          biCSV(m, f),
          "text/csv;charset=utf-8",
        );
      $("biGemini").onclick = async (e) => {
        const btn = e.currentTarget,
          out = $("biAdvice");
        btn.disabled = true;
        out.textContent = "Consultando Gemini…";
        try {
          await refresh();
          if (!live() || !btn.isConnected) return;
          const r = await fetch("/api/bi", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              Authorization: "Bearer " + session.access_token,
            },
            body: JSON.stringify(m.aggregates),
            redirect: "error",
            signal: AbortSignal.timeout(30000),
          });
          if (r.status === 503) {
            out.textContent =
              "Gemini ainda não configurado para o BI. As sugestões acima são locais.";
            return;
          }
          if (!r.ok) throw Error();
          const result = await r.json();
          if (!result.advice) throw Error();
          out.textContent = result.advice;
        } catch {
          out.textContent = "Gemini indisponível. Tente novamente mais tarde.";
        } finally {
          btn.disabled = false;
        }
      };
    }
    form.oninput = draw;
    form.onreset = () =>
      queueMicrotask(() => {
        if (live()) draw();
      });
    form.onsubmit = (e) => e.preventDefault();
    draw();
  } catch {
    if (live())
      status.textContent =
        "Não foi possível calcular o painel. Confira a sessão e atualize.";
  }
}
