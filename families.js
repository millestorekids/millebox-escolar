const choiceStages = [
  "Orçamento em elaboração",
  "Orçamento enviado",
  "Aguardando escolhas",
  "Escolhas recebidas",
  "Em revisão pela Juliana",
  "Aguardando confirmação do pedido",
  "Pedido confirmado",
];
function familyPlan(l) {
  const { lines } = calc(l.items, l).a;
  const items = [],
    omitted = [];
  l.items.forEach((item, index) => {
    const line = lines[index];
    (line?.cost > 0 && Number.isSafeInteger(line.cost) ? items : omitted).push(
      item,
    );
  });
  // Recalcular o cenário após o filtro mantém índices, fretes e descontos alinhados.
  return { items, omitted, ...calc(items, l) };
}
function choiceSnapshot(l, customer) {
  const { items, omitted, a, sale } = familyPlan(l),
    f = l.finance;
  if (!items.length)
    throw Error("É preciso ao menos um item com cotação válida.");
  if (!a.valid || !Number.isSafeInteger(sale) || sale <= 0)
    throw Error("Revise a entrega, a retirada e os custos antes de enviar.");
  const vendors = {},
    ps = comparisonStores(l),
    margin = Number(f.margin || 0);
  const lines = items.map((i, index) => {
    const chosen = a.lines[index];
    const matches = (v) =>
      v.vendor === chosen.id &&
      (!chosen.variantId || v.id === chosen.variantId);
    const options = (
      variants(i).length || supplierPicks(i).size
        ? budgetVariants(i, ps, l)
        : [
            {
              name: i.name,
              cost: a.lines[index].cost / i.qty,
              supplier: a.lines[index].id,
            },
          ]
    )
      .filter((v) => Number.isSafeInteger(v.cost) && v.cost > 0)
      .filter((v) => !l.budgetStore || variantStore(v) === l.budgetStore)
      .map((v) => {
        const vendor = variantStore(v),
          p = find(ps, vendor);
        if (!p || (p.delivery === "Sem entrega" && p.pickup === "Sem retirada"))
          return null;
        vendors[vendor] = {
          name: p.name,
          minimum: 0,
          threshold: cents(p.threshold),
          freight: cents(p.freight) + cents(p.trip),
          discount: Number(p.discount || 0),
        };
        return {
          id: v.id || i.id,
          name: labelOption(v),
          vendor,
          cost: v.cost,
          sale: Math.round((v.cost * (100 + margin)) / 100),
          photos: v.photos?.length ? v.photos : i.photos || [],
        };
      })
      .filter(Boolean)
      .sort(
        (x, y) => Number(matches(y)) - Number(matches(x)) || x.cost - y.cost,
      );
    if (!options.length || !matches(options[0]))
      throw Error("Revise a variação principal de " + i.name + ".");
    if (!options.length) throw Error("Faltam opções disponíveis.");
    return { id: i.id, name: i.name, qty: i.qty, options };
  });
  const initial = lines.map((l) => l.options.map((_, n) => (n ? 0 : l.qty)));
  return {
    list: l.id,
    ...customer,
    ...(omitted.length
      ? {
          group: [
            customer.group,
            "Orçamento parcial · " +
              items.length +
              " de " +
              l.items.length +
              " itens",
          ]
            .filter(Boolean)
            .join(" · "),
        }
      : {}),
    lines,
    initial,
    vendors,
    margin,
    extra: Object.keys(costs)
      .slice(2)
      .filter((k) => k !== "discount")
      .reduce((sum, k) => sum + cents(f[k]), 0),
    fixed: cents(f.fixed),
    discount: cents(f.discount),
    sale,
  };
}
function savedQuote(d) {
  const gross = d.lines.reduce((n, x) => n + x.cost, 0);
  const products = d.terms?.products ?? gross;
  const margin = d.terms?.margin ?? 0;
  const vendors =
    d.terms?.vendors ??
    Object.fromEntries(
      d.lines.map((x) => [
        x.id,
        { name: x.store, minimum: 0, threshold: 0, discount: 0, freight: 0 },
      ]),
    );
  const extra =
    d.cost -
    products -
    Object.values(vendors).reduce((n, x) => n + x.freight, 0);
  const adjustment = d.sale - d.cost - Math.round((products * margin) / 100);
  const lines = d.lines.map((x, j) => {
    const cost = x.cost / x.qty;
    if (!Number.isSafeInteger(cost) || cost <= 0 || !vendors[x.id])
      throw Error("Revise o custo de " + x.name);
    return {
      id: String(j),
      name: x.name,
      qty: x.qty,
      options: [
        {
          id: String(j),
          name: x.name,
          vendor: x.id,
          cost,
          sale: Math.round((cost * (100 + margin)) / 100),
          photos: window.milleboxTest.quoteControls ? linePhotos(d, x) : [],
        },
      ],
    };
  });
  if (extra < 0 || d.sale <= 0 || !lines.length)
    throw Error("Revise os custos e gere uma nova versão.");
  return {
    dealId: d.id,
    list: d.list,
    client: d.client,
    person: d.student,
    school: d.omitted?.length ? "Orçamento parcial" : "Orçamento",
    group: [
      omittedText(d),
      "Sujeito à disponibilidade. Pagamento manual após confirmação.",
    ]
      .filter(Boolean)
      .join(" · "),
    sale: d.sale,
    lines,
    initial: lines.map((x) => [x.qty]),
    vendors,
    extra,
    margin,
    fixed: Math.max(0, adjustment + (d.printDiscount || 0)),
    discount: Math.max(d.printDiscount || 0, -adjustment),
  };
}
function approvalReport(r) {
  const d = r.snapshot,
    t = r.response;
  if (!t || !d.flexible) return "";
  const rows = d.lines.map((line, i) => {
    const q = t.picks[i],
      sum = q.reduce((a, b) => a + b, 0),
      swap = q.some((v, j) => j > 0 && v);
    const kind = !sum
      ? "drop"
      : swap
        ? "swap"
        : sum !== line.qty
          ? "editQty"
          : "";
    const label = !sum
      ? "Retirado"
      : swap
        ? "Variação alterada"
        : sum !== line.qty
          ? "Quantidade alterada"
          : "Mantido";
    const selected = line.options.flatMap((o, j) =>
      q[j] ? [q[j] + " × " + o.name] : [],
    );
    return (
      '<div class="changeLine ' +
      kind +
      '"><b>' +
      label +
      " · " +
      line.qty +
      " → " +
      sum +
      "</b><br>" +
      esc(line.name) +
      (swap
        ? "<br>Original · " +
          esc(line.options[0].name) +
          "<br>" +
          esc(selected.join(" / "))
        : "") +
      "</div>"
    );
  });
  const approved = choiceLines(r);
  const counts = t.picks.map((row) => row.reduce((a, b) => a + b, 0));
  const removed = counts.filter((n) => !n).length;
  const modified = counts.filter((n, i) => n && n !== d.lines[i].qty).length;
  return (
    "<h3>Conferência do pedido</h3><p>Enviado " +
    money(d.sale) +
    " · Aprovado <b>" +
    money(t.sale) +
    "</b> · Diferença " +
    money(t.sale - d.sale) +
    "</p><p>Retirados · " +
    removed +
    " · Quantidades alteradas · " +
    modified +
    "</p><p>Observações · " +
    esc(t.note || "Nenhuma") +
    "</p>" +
    rows.join("") +
    "<h3>Comprar somente estes materiais</h3>" +
    approved
      .map(
        (l) => "<p>" + esc(l.qty + " × " + l.name + " · " + l.store) + "</p>",
      )
      .join("")
  );
}
function previewReturn(frame, doc) {
  const ctrl = new AbortController();
  modal.addEventListener(
    "close",
    () => {
      if (!frame.isConnected || !modal.open) ctrl.abort();
    },
    { signal: ctrl.signal },
  );
  window.addEventListener(
    "message",
    (e) => {
      if (
        e.origin !== location.origin ||
        e.source !== frame.contentWindow ||
        !frame.isConnected ||
        !e.data?.simulation
      )
        return;
      ctrl.abort();
      edit(
        "Simulação · sem gravação",
        approvalReport({ snapshot: doc, response: e.data }),
        () => {},
        "Fechar",
      );
    },
    { signal: ctrl.signal },
  );
}
async function pilot009(op, payload = {}) {
  if (!aiOnly || !session || !window.milleboxTest.quotePreview) throw Error();
  return req("/rest/v1/rpc/mb_pilot009_admin", {
    method: "POST",
    body: JSON.stringify({ op, payload }),
  });
}
async function pilotReturns() {
  try {
    const owner = session.user.id,
      rows = await pilot009("list");
    if (owner !== session?.user.id) return;
    edit(
      "Retornos de teste",
      "<p>Homologação · nenhum pedido será criado.</p>" +
        (rows
          .map(
            (r, i) =>
              "<section><h3>" +
              esc(r.id.slice(0, 8)) +
              " · " +
              money(r.snapshot.sale) +
              "</h3><p>" +
              date(r.created_at) +
              " · " +
              (r.accepted_at
                ? "Aprovado"
                : Date.parse(r.expires_at) < Date.now()
                  ? "Expirado"
                  : r.opened_at
                    ? "Aberto"
                    : "Aguardando abertura") +
              "</p>" +
              approvalReport(r) +
              '<button type="button" class="danger" data-remove-test="' +
              i +
              '">Excluir teste</button></section>',
          )
          .join("") || "Nenhum teste."),
      () => {},
      "Fechar",
    );
    for (const b of $("form").querySelectorAll("[data-remove-test]"))
      b.onclick = async () => {
        if (!confirm("Excluir somente esta cópia de teste e invalidar o link?"))
          return;
        try {
          await pilot009("remove", { id: rows[b.dataset.removeTest].id });
          await pilotReturns();
        } catch {
          notify("Confira a conexão e reabra os retornos.");
        }
      };
  } catch {
    notify("Confira a migração 009 de homologação, a sessão e a conexão.");
  }
}
async function issuePilot(doc, owner) {
  const { secret, fingerprint } = await makeToken();
  if (owner !== session?.user.id) return;
  for (const field of ["dealId", "list", "person", "client"]) delete doc[field];
  doc.school = "Teste 009 · sem compra nem cobrança";
  doc.group = "Homologação interna. Use somente observações fictícias.";
  const issued = await pilot009("issue", { doc, hash: fingerprint });
  if (owner !== session?.user.id) return;
  const link = new URL("./escolhas.html", location.href);
  link.hash = "teste009-" + secret;
  edit(
    "Link real de teste",
    "<p>Teste " +
      esc(issued.id.slice(0, 8)) +
      " · " +
      money(doc.sale) +
      ' · válido por 24 horas. Copie agora e abra apenas no seu celular.</p><input id="pilotUrl" readonly value="' +
      esc(link.href) +
      '"><button type="button" id="copyPilot">Copiar link</button><p>Depois de aprovar, abra Retornos de teste.</p>',
    () => {},
    "Fechar",
  );
  $("copyPilot").onclick = async () => {
    try {
      await navigator.clipboard.writeText(link.href);
      $("copyPilot").textContent = "Copiado";
    } catch {
      $("pilotUrl").select();
    }
  };
}
async function cloudBudget(trigger, issue = false) {
  if (!aiOnly || !session || !window.milleboxTest.quotePreview) return;
  const owner = session.user.id;
  trigger.disabled = true;
  try {
    await refresh();
    if (session?.user.id !== owner) return;
    const params = new URLSearchParams({
      user_id: "eq." + owner,
      order: "revision.desc",
      limit: "1",
      select: "user_id,revision,deals:payload->deals",
    });
    const res = await fetch(URLBASE + endpoint + "?" + params, {
      headers: headers(),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw Error();
    const [row] = await res.json();
    if (!trigger.isConnected || session?.user.id !== owner) return;
    if (!row || row.user_id !== owner || !Number.isSafeInteger(row.revision))
      throw Error();
    const entries = (row.deals || [])
      .map((d) => d.sentQuote || d)
      .filter(
        (d) =>
          d.lines?.length &&
          d.sale > 0 &&
          stage(d) >= 0 &&
          (stage(d) < 2 || d.terms) &&
          Number.isFinite(d.cost),
      );
    if (!entries.length)
      return notify("Nenhum orçamento salvo na última revisão.");
    edit(
      issue ? "Gerar link de teste" : "Simular orçamento da nuvem",
      "<p>Revisão " +
        row.revision +
        (issue
          ? " · cópia isolada por 24 horas. Revise as descrições antes de compartilhar.</p>"
          : " · somente leitura. Nenhum link será emitido.</p>") +
        select(
          "quoteIndex",
          "Aluno e orçamento",
          entries.map((d, j) => ({
            id: String(j),
            name:
              d.student +
              " · " +
              d.name +
              " · " +
              money(d.sale) +
              " · " +
              date(d.time) +
              (stage(d) >= 2 ? " · Já convertido" : ""),
          })),
        ),
      async (v) => {
        if (session?.user.id !== owner) return false;
        const d = entries[v.quoteIndex];
        try {
          const doc = { ...savedQuote(d), flexible: true };
          if (issue) {
            if (
              !confirm(
                "Gerar uma cópia real de teste por " +
                  money(doc.sale) +
                  "? Não cria pedido.",
              )
            )
              return false;
            await issuePilot(doc, owner);
          } else localChoice(doc);
        } catch (err) {
          notify(err.message);
        }
        return false;
      },
      issue ? "Emitir link de teste" : "Simular como responsável",
    );
  } catch {
    notify(
      "Não foi possível ler os orçamentos. Confira a sessão e a sincronização.",
    );
  } finally {
    trigger.disabled = false;
  }
}

function localChoice(doc) {
  modal.close();
  const frame = document.createElement("iframe");
  frame.title = "Simulação";
  frame.src = "./escolhas.html#local";
  frame.className = "choiceFrame";
  edit("Simulação local • sem envio", "", () => {}, "Fechar");
  $("form").prepend(frame);
  if (doc.flexible) previewReturn(frame, doc);
  frame.onload = async () => {
    const photos = {};
    for (const id of new Set(
      doc.lines.flatMap((l) => l.options.flatMap((o) => o.photos)),
    )) {
      try {
        photos[id] = await productImage(await readPhoto(id), true);
      } catch {}
    }
    frame.contentWindow.postMessage({ doc, photos }, location.origin);
  };
}
function makeFamily(deal, collective = false) {
  const l = list();
  if (!l && !deal) return;
  if (deal?.paused)
    return notify("Sem oferta válida. Atualize pela cotação antes de enviar.");
  if (!collective && !deal && !s.clients.length)
    return notify("Cadastre o responsável em Clientes.");
  const token = box.token;
  let summary = "";
  if (!deal) {
    const { items, omitted, sale } = familyPlan(l);
    if (!items.length)
      return notify("É preciso ao menos um item com cotação válida.");
    if (omitted.length)
      summary = `<p><strong>Orçamento parcial · ${items.length} de ${l.items.length} itens · ${money(sale)}</strong></p>
        <details><summary>Fora do total · ${omitted.length} sem cotação válida neste cenário</summary>
        ${omitted.map((i) => "<p>" + esc(i.qty + " × " + i.name) + "</p>").join("")}</details>
        <p>A família verá apenas os itens cotados. A lista original será preservada.</p>`;
  }
  const formBody = deal
    ? "<p>" +
      esc(deal.student) +
      " · " +
      money(deal.sale) +
      "</p><p>Confira os materiais antes de enviar. O pagamento será combinado manualmente.</p><details><summary>Revisar proposta</summary><p>" +
      esc(proposalText(deal)).replaceAll("\n", "<br>") +
      "</p></details>" +
      field("days", "Validade em dias", 7, "number", "required min=1 max=30")
    : summary +
      (collective ? "" : select("client", "Responsável", s.clients)) +
      field(
        "school",
        "Escola",
        find(s.schools, l.school)?.name,
        "text",
        "required",
      ) +
      field("group", "Turma", l.group || l.grade, "text", "required") +
      field("days", "Validade em dias", 7, "number", "required min=1 max=30");
  edit(
    collective ? "Orçamento coletivo por turma" : choiceStages[0],
    formBody +
      displayFields(deal?.display) +
      (collective
        ? "<p>Cada família escolhe seus materiais e informa seus dados ao aprovar. Uma aprovação por aluno e WhatsApp neste link. Compartilhe apenas com a turma. Não inclua dados pessoais nas fotos ou descrições.</p>"
        : (window.milleboxTest.flexible
            ? '<label><input type="checkbox" name="flexible" checked> Permitir alterar quantidades e retirar materiais</label>'
            : "") +
          "<p>Confira se descrições e fotos podem ser compartilhadas. Qualquer pessoa com o link pode responder uma vez.</p>") +
      (!choicesOn()
        ? "<p>Simulação local, sem envio. Links reais exigem ambiente integrado.</p>"
        : ""),
    async (v) => {
      if (
        (deal
          ? find(s.deals, deal.id) !== deal || stage(deal) >= 2
          : l !== list() || token !== box.token) ||
        conflict ||
        failed
      ) {
        notify("Confira a lista e a sincronização.");
        return false;
      }
      const client = deal
        ? find(s.clients, deal.client) || { name: deal.student }
        : collective
          ? { name: v.school + " · " + v.group }
          : find(s.clients, v.client);
      let doc;
      try {
        doc = deal
          ? savedQuote(deal)
          : choiceSnapshot(l, {
              client: v.client,
              person: client.name,
              school: v.school,
              group: v.group,
            });
      } catch (e) {
        notify(e.message);
        return false;
      }
      if (collective || (window.milleboxTest.flexible && v.flexible))
        doc.flexible = true;
      if (window.milleboxTest.quoteControls) {
        if (!deal)
          doc.source = sourceSpec(
            l,
            l.items.map((i) => i.id),
            v.group,
          );
        applyDisplay(doc, readDisplay(v));
      }
      if (!choicesOn()) {
        localChoice(doc);
        return false;
      }
      const sentPhotos = new Set(
        doc.lines.flatMap((line) => line.options.flatMap((v) => v.photos)),
      );
      if (
        box.pending ||
        busy ||
        (!deal &&
          sentPhotos.size &&
          l.items.some((i) =>
            [i, ...variants(i)].some((o) =>
              o.pendingPhotos?.some((id) => sentPhotos.has(id)),
            ),
          ))
      ) {
        notify("Sincronize dados e fotos antes de enviar.");
        return false;
      }
      const { secret, fingerprint } = await makeToken();
      try {
        if (
          deal &&
          (await choicesAdmin("list")).some(
            (r) =>
              r.snapshot.dealId === deal.id &&
              !r.revoked_at &&
              (r.accepted_at || Date.parse(r.expires_at) > Date.now()),
          )
        ) {
          notify(
            "Já há um link. Confira Escolhas das famílias e revogue o anterior antes de substituir.",
          );
          return false;
        }
        const payload = {
          hash: fingerprint,
          doc,
          days: Number(v.days),
        };
        const r = window.milleboxTest.quoteControls
          ? await manageQuote("issue", {
              ...payload,
              token: secret,
              collective,
            })
          : collective
            ? await req("/rest/v1/rpc/mb_class_issue", {
                method: "POST",
                body: JSON.stringify({ payload }),
              })
            : await choicesAdmin("issue", payload);
        const url = publicUrl(
          "escolhas",
          collective ? "turma-" + secret : secret,
        );
        modal.close();
        edit(
          (collective ? "Link da turma • " : "Orçamento individual • ") +
            money(doc.sale),
          `<p>${esc(client.name)} · válido até ${date(r.expires_at)}. Copie agora. Para substituir, revogue o anterior.</p><input readonly id=familyURL value="${esc(url)}"><button type=button id=copyChoice>Copiar link</button><a rel=noreferrer target=_blank href="${esc(whats(client.whatsapp || client.phone, "Confira e aprove seu orçamento MilleBox. Pagamento manual após confirmação. " + url))}">Enviar pelo WhatsApp</a>`,
          () => {},
          "Concluir",
        );
        $("copyChoice").onclick = async () => {
          try {
            await navigator.clipboard.writeText(url);
            notify("Link copiado");
          } catch {
            $("familyURL").select();
          }
        };
      } catch {
        notify(
          quoteControls
            ? "Envio não confirmado. Confira a migração 012 e Escolhas das famílias."
            : collective
              ? "Link não confirmado. Confira a instalação da migração 011 e Escolhas das famílias antes de repetir."
              : "Envio não confirmado. Confira Escolhas das famílias antes de repetir.",
        );
      }
      return false;
    },
    choicesOn()
      ? collective
        ? "Gerar link coletivo"
        : "Gerar link individual"
      : "Simular escolhas",
  );
}
function choiceLines(r) {
  const d = r.snapshot;
  return d.lines.flatMap((l, i) =>
    l.options.flatMap((o, j) => {
      const qty = (r.response?.picks || d.initial)[i][j];
      return qty
        ? [
            {
              ...o,
              item: l.name,
              qty,
              store: d.vendors[o.vendor].name,
              cost: qty * o.cost,
            },
          ]
        : [];
    }),
  );
}
function matchesSent(original, d) {
  return (
    original.lines.length === d.lines.length &&
    original.lines.every((l, i) => {
      const x = d.lines[i],
        o = x.options[0];
      return (
        x.options.length === 1 &&
        o.vendor === l.id &&
        o.name === l.name &&
        x.qty === l.qty &&
        o.cost * l.qty === l.cost
      );
    })
  );
}
function convertChoice(r) {
  if (s.deals.some((d) => d.id === r.id)) return;
  if (failed || conflict || localStorage.getItem(key) !== raw) throw Error();
  const d = r.snapshot;
  if (d.dealId) {
    const original = find(s.deals, d.dealId);
    if (original?.choiceId === r.id) return;
    if (
      !original ||
      (d.flexible
        ? original.sale !== d.sale ||
          !r.response.picks ||
          !matchesSent(original, d)
        : original.sale !== r.response.sale ||
          original.cost !== r.response.cost)
    )
      throw Error();
    if (stage(original) >= 2) return;
    if (d.flexible) {
      const lines = choiceLines(r);
      if (!lines.length) throw Error();
      original.sentQuote = structuredClone(original);
      original.lines = lines.map((line) => ({
        ...original.sentQuote.lines[Number(line.id)],
        qty: line.qty,
        cost: line.cost,
      }));
      original.sale = r.response.sale;
      original.cost = r.response.cost;
    }
    if (d.flexible && original.actual !== undefined) delete original.actual;
    original.choice = r.response;
    original.choiceId = r.id;
    original.state = stages[2];
    save("Orçamento aprovado • aguardando pagamento manual");
    return;
  }
  let clientId = d.client;
  if (d.classId) {
    const { phone, email } = d.contact;
    const existing = s.clients.find(
      (c) =>
        c.phone === phone &&
        c.student === d.student &&
        c.name === d.person &&
        (c.email || "") === email,
    );
    clientId = existing?.id || uid();
    if (!existing)
      s.clients.push({
        id: clientId,
        name: d.person,
        student: d.student,
        phone,
        email,
      });
  }
  s.deals.unshift({
    id: r.id,
    name: d.school + " · " + d.group,
    list: d.list,
    student: d.classId ? d.student : d.person,
    client: clientId,
    ...(d.classId ? { classId: d.classId } : {}),
    lines: choiceLines(r),
    cost: r.response.cost,
    sale: r.response.sale,
    state: d.flexible ? stages[2] : stages[3],
    time: Date.now(),
    choice: r.response,
    ...(d.flexible
      ? {
          sentQuote: {
            student: d.classId ? d.student : d.person,
            name: d.school,
            list: d.list,
            state: stages[0],
            time: Date.parse(r.created_at),
            sale: d.sale,
            lines: choiceLines({ snapshot: d }),
          },
        }
      : {}),
  });
  save("Pedido individual confirmado");
}
async function familyOrders() {
  if (!choicesOn())
    return notify("Retornos disponíveis no ambiente integrado.");
  const rows = window.milleboxTest.quoteControls
    ? await manageQuote("list")
    : await choicesAdmin("list");
  const html = rows
    .map((r, n) => {
      const d = r.snapshot,
        t = r.response;
      const info = d.collective
        ? `<p>Link coletivo · ${rows.filter((x) => x.snapshot.classId === r.id).length} aprovações</p>`
        : d.classId
          ? `<p>Aluno · ${esc(d.student)} · WhatsApp ${esc(d.contact.phone)} · ${esc(d.contact.email)} · Turma ${esc(d.classId.slice(0, 8))}</p>`
          : "";
      return `<article>${info}<strong>${esc(d.person)} · ${esc(d.school)} · ${esc(d.group)}</strong><p>${esc(r.id.slice(0, 8))} · ${choiceStages[r.status]} · ${date(r.accepted_at || r.created_at)} · ${d.classId ? "Resposta da turma" : r.revoked_at ? "Link revogado" : "Validade " + date(r.expires_at)}</p>
 ${approvalReport(r)}<details><summary>Revisar materiais · ${money(t?.sale ?? d.sale)}</summary>${choiceLines(
   r,
 )
   .map(
     (o) =>
       `<article>${o.photos.map(mini).join("")}<b>${esc(o.item)} · ${esc(o.name)}</b><p>${o.qty} × ${money(o.sale)} = ${money(o.qty * o.sale)} · ${esc(o.store)} · custo ${money(o.cost)}</p></article>`,
   )
   .join("")}
 ${t ? `<p>Observações • ${esc(t.note)}</p>Custo ${money(t.cost)} · Ajustes ${money(t.adjust)} · Venda ${money(t.sale)} · Margem ${(((t.sale - t.cost) * 100) / t.sale).toFixed(2)}%` : ""}</details>
 <div class=bar>${linkButtons(r, n)}${!d.classId && !r.revoked_at ? '<button type=button class=danger data-revoke-choice="' + n + '">Revogar link</button>' : ""}
 ${r.status >= 3 && r.status < 6 ? '<button type=button data-step="' + n + '">' + ["Iniciar revisão", "Disponibilidade revisada", "Confirmar pedido"][r.status - 3] + "</button>" : r.status === 6 && !s.deals.some((x) => x.id === r.id || x.choiceId === r.id) ? '<button type=button data-step="' + n + '">Importar pedido confirmado</button>' : ""}</div></article>`;
    })
    .join("");
  edit(
    "Escolhas das famílias",
    html || "Nenhum link emitido.",
    () => {},
    "Fechar",
  );
  bindLinks(rows);
  drawPhotos($("form"));
  for (const b of $("form").querySelectorAll(
    "[data-step],[data-revoke-choice]",
  ))
    b.onclick = async () => {
      const revoke = b.hasAttribute("data-revoke-choice"),
        r = rows[b.dataset.step ?? b.dataset.revokeChoice];
      if (
        revoke &&
        !confirm("Revogar o acesso ao link? O histórico será mantido.")
      )
        return;
      if (
        !revoke &&
        r.status >= 5 &&
        (!confirm(
          "Disponibilidade conferida e pedido autorizado? Isso não registra pagamento.",
        ) ||
          conflict ||
          failed ||
          busy ||
          box.pending)
      )
        return notify("Confira a autorização e a sincronização.");
      if (
        !revoke &&
        r.status >= 5 &&
        r.snapshot.dealId &&
        r.snapshot.flexible
      ) {
        const target = find(s.deals, r.snapshot.dealId);
        if (
          !target ||
          stage(target) >= 2 ||
          !matchesSent(target, r.snapshot) ||
          target.sale !== r.snapshot.sale
        ) {
          notify(
            "O orçamento mudou. Confira o pedido e a sincronização antes de confirmar.",
          );
          return;
        }
      }
      b.disabled = true;
      try {
        if (revoke || r.status < 6)
          await choicesAdmin(revoke ? "revoke" : "advance", {
            id: r.id,
            status: r.status,
          });
        if (!revoke && r.status >= 5) convertChoice(r);
        await familyOrders();
      } catch {
        notify("Confira a conexão e reabra a lista de retornos.");
        b.disabled = false;
      }
    };
}
async function reviewProposals() {
  const l = list();
  if (!choicesOn() || !l) return;
  await pollQuotes();
  const rows = await choicesAdmin("proposals", { list: l.id }),
    pending = [];
  for (const r of rows)
    for (const [n, v] of r.proposals.entries()) {
      const line = r.items[v.index],
        i = find(l.items, line.id),
        key = r.request + ":" + n;
      if (
        !i ||
        s.removedRequests?.includes(r.request) ||
        l.reviewedOptions?.includes(key) ||
        !find(l.portalQuotes || [], "portal_" + r.request)
      )
        continue;
      pending.push({ r, v, i, key, line });
    }
  edit(
    "Revisar variações",
    pending
      .map(
        ({ r, v, i, line }, n) =>
          `<article><b>${esc(i.name)} · ${esc(find(s.suppliers, r.supplier)?.name)}</b><p>${esc(line.detail)} · ${esc(labelOption(v))} · ${money(v.cost)} · ${v.available ? "Disponível" : "Indisponível"}</p>${v.photos.map((pic) => `<img class=productPhoto src="${esc(pic)}" alt=Produto>`).join("")}<button type=button data-approve="${n}">Compatível • aprovar</button><button type=button class=soft data-reject="${n}">Recusar</button></article>`,
      )
      .join("") || "Nenhuma variação pendente.",
    () => {},
    "Fechar",
  );
  for (const b of $("form").querySelectorAll("[data-approve],[data-reject]"))
    b.onclick = async () => {
      const {
        r,
        v,
        i,
        key: ref,
      } = pending[b.dataset.approve ?? b.dataset.reject];
      if (
        conflict ||
        failed ||
        l !== list() ||
        l.reviewedOptions?.includes(ref)
      )
        return;
      const card = b.closest("article");
      card.inert = true;
      try {
        if (b.dataset.approve !== undefined) {
          const photos = [];
          for (const pic of v.photos)
            photos.push(await cachePhoto(await (await fetch(pic)).blob()));
          (i.variants ??= []).push({
            id: uid(),
            name: v.name,
            brand: v.brand,
            model: v.model,
            color: v.color,
            theme: v.theme,
            cost: Number(v.cost),
            date: bankDate.format(Date.parse(r.created)),
            quotedAt: Date.parse(r.created),
            supplier: r.supplier,
            valid: r.valid,
            request: r.request,
            available: v.available,
            compatible: true,
            active: true,
            photos,
            pendingPhotos: [...photos],
          });
        }
        (l.reviewedOptions ??= []).push(ref);
        save("Variação revisada");
        card.remove();
        sendPhotos();
      } catch {
        notify("Falha ao processar as fotos.");
        card.inert = false;
      }
    };
}
