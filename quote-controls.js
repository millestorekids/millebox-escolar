// As configurações de apresentação não alteram o cálculo interno em centavos.
const quoteControls = !!window.milleboxTest.quoteControls;
function displayFields(p = { photos: true, mode: "margin" }) {
  if (!quoteControls) return "";
  return (
    "<fieldset><legend>Apresentação para a família</legend><label><input type=checkbox name=showPhotos " +
    (p.photos ? "checked" : "") +
    "> Enviar fotos revisadas</label>" +
    select(
      "priceMode",
      "Valores no orçamento",
      [
        { id: "margin", name: "Preço por item com margem" },
        { id: "total", name: "Somente o total" },
        { id: "service", name: "Preço original por item + taxa de serviço" },
      ],
      p.mode,
    ) +
    "<small>A última opção revela os preços cotados. A taxa inclui a margem e o valor fixo. Frete e descontos entram nos ajustes. O total final permanece igual.</small></fieldset>"
  );
}
const readDisplay = (v) => ({
  mode: v.priceMode || "margin",
  photos: !!v.showPhotos,
});
const sourceSpec = (l, ids, group) => ({
  store: l.budgetStore || "",
  ids,
  group: group || "",
  quantities: Object.fromEntries(
    l.items.filter((i) => ids.includes(i.id)).map((i) => [i.id, i.qty]),
  ),
  winners: Object.fromEntries(
    l.items
      .filter((i) => i.winner && ids.includes(i.id))
      .map((i) => [i.id, i.winner]),
  ),
  finance: structuredClone(l.finance || {}),
});
function quoteSource(l, lines, v) {
  if (!quoteControls) return {};
  return {
    source: sourceSpec(
      l,
      lines.map((x) => x.itemId),
    ),
    display: readDisplay(v),
    printDiscount: cents(l.finance?.discount),
  };
}
function linePhotos(d, x) {
  const l = find(s.lists, d.list);
  const i = l?.items.find((i) => i.id === x.itemId);
  if (!i) return [];
  const v = variants(i).find((v) => v.id === x.variantId);
  return v?.photos?.length ? v.photos : i.photos || [];
}
function applyDisplay(doc, p) {
  doc.display = p;
  if (!p.photos)
    for (const l of doc.lines) for (const o of l.options) o.photos = [];
  return doc;
}
function printedLines(d) {
  const mode = d.display?.mode || "total";
  const rows = d.lines.map(
    (i) =>
      i.qty +
      " × " +
      i.name +
      (mode === "total"
        ? ""
        : " · " +
          money(
            Math.round(
              (i.cost / i.qty) *
                (mode === "margin" ? 1 + (d.terms?.margin || 0) / 100 : 1),
            ),
          ) +
          " por unidade"),
  );
  if (mode === "service") {
    const fee =
      d.sale -
      d.cost +
      Math.max(
        d.printDiscount || 0,
        d.cost +
          Math.round(
            ((d.terms?.products || 0) * (d.terms?.margin || 0)) / 100,
          ) -
          d.sale,
      );
    const adjustments = d.sale - fee - d.lines.reduce((n, x) => n + x.cost, 0);
    rows.push(
      "Taxa de serviço " + money(fee),
      "Frete e ajustes " + money(adjustments),
    );
  }
  return rows;
}
const manageQuote = (op, payload = {}) =>
  req("/rest/v1/rpc/mb_quote_manage", {
    method: "POST",
    body: JSON.stringify({ op, payload }),
  });
const activeLink = (r) =>
  !r.accepted_at && !r.revoked_at && Date.parse(r.expires_at) > Date.now();
function quoteButtons(d) {
  if (!quoteControls || ![0, 1].includes(stage(d))) return "";
  return (
    (d.paused ? "<strong>Sem oferta válida · envio pausado</strong>" : "") +
    button("Atualizar pela cotação", "refreshQuote:" + d.id, "soft") +
    (choicesOn() ? button("Copiar link", "copyQuote:" + d.id, "soft") : "") +
    button("Excluir orçamento", "deleteQuote:" + d.id, "danger")
  );
}
async function quoteAction(op, id) {
  const d = find(s.deals, id);
  if (!d || ![0, 1].includes(stage(d)) || failed || conflict)
    return notify("Confira o orçamento e a sincronização.");
  const links = choicesOn()
    ? (await manageQuote("list")).filter((r) => r.snapshot.dealId === id)
    : [];
  if (links.some((r) => r.accepted_at) || d.ledger || d.choice || d.dispatch)
    return notify("Orçamento protegido por aprovação ou movimentação.");
  if (op === "copyQuote") {
    const r = links.find(activeLink);
    return r ? copyExisting(r) : notify("Gere o link de aprovação primeiro.");
  }
  if (op === "refreshQuote") return manualRefresh(d);
  if (
    !confirm(
      "Excluir o orçamento de " +
        d.student +
        " e encerrar seus links? A lista e as cotações serão preservadas.",
    )
  )
    return;
  if (choicesOn() && (busy || box.pending))
    return notify("Aguarde a sincronização antes de excluir.");
  if (find(s.deals, id) !== d || ![0, 1].includes(stage(d))) return;
  for (const r of links) await manageQuote("delete", { id: r.id });
  if (find(s.deals, id) !== d || ![0, 1].includes(stage(d))) return;
  localStorage.setItem(key + ":copia:" + Date.now(), JSON.stringify(s));
  (s.deletedQuoteIds ??= []).push(id);
  s.deals = s.deals.filter((x) => x.id !== id);
  save("Orçamento excluído");
  render();
}
function linkButtons(r, n) {
  if (!quoteControls || r.accepted_at || r.snapshot.classId) return "";
  return (
    (r.snapshot.paused ? "<strong>Envio pausado</strong>" : "") +
    (activeLink(r)
      ? '<button type=button data-link-action=copy data-row="' +
        n +
        '">' +
        (r.canCopy ? "Copiar link" : "Registrar link antigo") +
        '</button><button type=button class=soft data-link-action=refresh data-row="' +
        n +
        '">Atualizar pela cotação</button>'
      : "") +
    '<button type=button class=danger data-link-action=delete data-row="' +
    n +
    '">Excluir orçamento enviado</button>'
  );
}
async function copyExisting(r) {
  if (!r.canCopy) {
    const url = prompt(
      "Cole o endereço original enviado à família. Ele será verificado antes de ficar disponível para copiar.",
    );
    if (!url) return;
    const token = new URL(url.trim()).hash.slice(1).replace(/^turma-/, "");
    if (!/^[a-f0-9]{64}$/.test(token))
      return notify("Confira o endereço original.");
    await manageQuote("remember", { id: r.id, token });
    r.canCopy = true;
  }
  const { token } = await manageQuote("copy", { id: r.id });
  const url = publicUrl(
    "escolhas",
    (r.snapshot.collective ? "turma-" : "") + token,
  );
  try {
    await navigator.clipboard.writeText(url);
    notify("Link copiado");
  } catch {
    prompt("Copie o endereço", url);
  }
}
function bindLinks(rows) {
  for (const el of document.querySelectorAll("[data-link-action]"))
    el.onclick = async () => {
      const r = rows[+el.dataset.row],
        op = el.dataset.linkAction;
      el.disabled = true;
      try {
        if (op === "copy") return await copyExisting(r);
        if (op === "refresh") {
          const d = r.snapshot.dealId ? find(s.deals, r.snapshot.dealId) : null;
          if (r.snapshot.dealId && !d)
            return notify("Abra o orçamento original.");
          return await manualRefresh(d, r);
        }
        if (
          !confirm(
            "Encerrar o link e excluir da lista de envios? Pedidos recebidos serão preservados.",
          )
        )
          return;
        await manageQuote("delete", { id: r.id });
        await familyOrders();
      } catch {
        notify("Confira o link, a conexão e se houve aprovação.");
      } finally {
        el.disabled = false;
      }
    };
}
function sourceList(l, spec) {
  const ids = new Set(spec.ids);
  return {
    ...l,
    budgetStore: spec.store,
    finance: spec.finance || l.finance,
    items: l.items
      .filter((i) => ids.has(i.id))
      .map((i) => ({
        ...i,
        qty: spec.quantities?.[i.id] ?? i.qty,
        winner: spec.winners ? spec.winners[i.id] : i.winner,
      })),
  };
}
function recalcDeal(d, l, spec) {
  const src = sourceList(l, spec);
  const { items, omitted, a, cost, sale } = familyPlan(src);
  const excluded = (d.omitted || []).filter(
    (x) => !src.items.some((i) => i.name === x.name),
  );
  const next = {
    ...d,
    source: spec,
    lines: a.lines,
    cost,
    sale,
    ...quoteTerms(a, src),
    omitted: [
      ...excluded,
      ...omitted.map(({ qty, name }) => ({
        qty,
        name,
        reason: "Sem oferta válida",
      })),
    ],
    paused: !items.length || !a.valid || sale <= 0,
  };
  if (next.paused) {
    next.lines = [];
    next.cost = next.sale = 0;
  }
  if (d.smart && !next.paused) {
    const result = smartPrice(
      cost,
      d.smart.target,
      d.smart.base,
      d.smart.discount,
    );
    if (!result || result.sale < result.floor)
      throw Error("Revise a margem do orçamento inteligente.");
    next.sale = result.sale;
  }
  return next;
}
function nextSnapshot(r, l, d, spec, prefs) {
  const old = r.snapshot;
  const base = {
    school: old.school,
    group: spec.group,
    person: old.person,
    client: old.client,
  };
  let next;
  if (d && !d.paused) next = savedQuote(d);
  else if (!d) {
    const source = sourceList(l, spec);
    if (familyPlan(source).items.length) next = choiceSnapshot(source, base);
  }
  if (!next)
    return applyDisplay(
      { ...structuredClone(old), source: spec, paused: true },
      prefs,
    );
  if (old.flexible) next.flexible = true;
  if (old.collective) next.collective = true;
  next.source = spec;
  return applyDisplay(next, prefs);
}
async function refreshRow(r, l, d, spec, prefs) {
  const doc = nextSnapshot(r, l, d, spec, prefs);
  const old = { ...r.snapshot };
  delete old.edition;
  delete doc.edition;
  if (sameJSON(old, JSON.parse(JSON.stringify(doc)))) return;
  await manageQuote("refresh", { id: r.id, edition: r.snapshot.edition, doc });
}
function manualRefresh(d, r) {
  const l = find(s.lists, d?.list || r.snapshot.list);
  if (!l || failed || conflict || (choicesOn() && (busy || box.pending)))
    return notify("Confira a lista e aguarde a sincronização.");
  const old = r?.snapshot;
  let spec = d?.source || old?.source;
  if (!spec) {
    if (list() !== l)
      return notify(
        "Selecione a lista original e o fornecedor ou Mix em Orçamentos.",
      );
    spec = sourceSpec(
      l,
      d
        ? d.lines.map((x) => {
            const matches = l.items.filter(
              (i) =>
                x.itemId === i.id ||
                (!x.itemId &&
                  (x.variantId
                    ? x.variantId.startsWith("original.")
                      ? originalOffers(i, comparisonStores(l)).some(
                          (v) =>
                            v.id === x.variantId && labelOption(v) === x.name,
                        )
                      : variants(i).some((v) => v.id === x.variantId)
                    : i.name === x.name)),
            );
            return matches.length === 1 ? matches[0].id : null;
          })
        : old.lines.map((x) => x.id),
      old?.group?.split(" · Orçamento parcial")[0],
    );
    if (spec.ids.some((id) => !find(l.items, id)))
      return notify(
        "Não foi possível vincular todos os materiais com segurança.",
      );
  }
  const planned = d ? recalcDeal(d, l, spec) : familyPlan(sourceList(l, spec));
  const token = box.token;
  modal.close();
  edit(
    "Atualizar orçamento",
    "<p>" +
      esc(l.name) +
      " · " +
      esc(spec.store ? find(comparisonStores(l), spec.store)?.name : "Mix") +
      "</p><p>Nova venda · " +
      money(planned.sale) +
      " · " +
      (planned.lines || planned.items).length +
      " itens</p><p>O mesmo link passará a acompanhar a cotação. Aprovações anteriores permanecem intactas.</p>" +
      displayFields(old?.display || d?.display),
    async (v) => {
      if (token !== box.token || failed || conflict) throw Error();
      const prefs = readDisplay(v);
      const links = choicesOn()
        ? (await manageQuote("list")).filter((x) =>
            d ? x.snapshot.dealId === d.id : x.id === r.id,
          )
        : [];
      if (links.some((x) => x.accepted_at)) {
        notify("Já aprovado. Atualização bloqueada.");
        return false;
      }
      for (const x of links.filter(activeLink))
        await refreshRow(x, l, d ? planned : null, spec, prefs);
      if (d) {
        Object.assign(d, planned, { display: prefs });
        save("Orçamento atualizado pela cotação");
      }
      notify("Orçamento atualizado");
    },
    "Atualizar",
  );
}
let budgetTimer,
  refreshingBudgets = false;
// Links anteriores podem não indicar o cenário. Substitua somente fotos com ID exato.
function trackPhotos(previous, next) {
  if (!quoteControls || !choicesOn()) return;
  const swaps = ((box.quotePhotos ??= {})[list().id] ??= {});
  previous.forEach((id, index) => {
    if (next.includes(id)) return;
    const replacement = next.length === previous.length ? next[index] : null;
    for (const old in swaps) if (swaps[old] === id) swaps[old] = replacement;
    swaps[id] = replacement;
  });
}
async function replaceLegacyPhotos(r, swaps) {
  const doc = structuredClone(r.snapshot);
  let changed = false;
  for (const line of doc.lines)
    for (const v of line.options) {
      v.photos = (v.photos || [])
        .map((id) => {
          if (!Object.hasOwn(swaps, id)) return id;
          changed = true;
          return swaps[id];
        })
        .filter(Boolean);
    }
  if (changed)
    await manageQuote("refresh", { id: r.id, edition: doc.edition, doc });
}
function markQuotes() {
  if (!quoteControls || !list()) return;
  (box.quoteUpdates ??= {})[list().id] = uid();
  scheduleQuotes();
}
function scheduleQuotes() {
  if (
    !quoteControls ||
    !session ||
    refreshingBudgets ||
    !s.lists.some((l) => box.quoteUpdates?.[l.id])
  )
    return;
  clearTimeout(budgetTimer);
  budgetTimer = setTimeout(refreshBudgets, 1200);
}
async function refreshBudgets() {
  if (
    !session ||
    refreshingBudgets ||
    failed ||
    conflict ||
    (choicesOn() && (box.pending || busy || uploading))
  )
    return;
  refreshingBudgets = true;
  const owner = session.user.id,
    token = box.token;
  try {
    const rows = choicesOn() ? await manageQuote("list") : [];
    const changes = [];
    const completed = [];
    for (const l of s.lists.filter((l) => box.quoteUpdates?.[l.id])) {
      if (session?.user.id !== owner || token !== box.token) return;
      const next = [];
      const swaps = box.quotePhotos?.[l.id];
      if (swaps)
        for (const r of rows.filter(
          (r) =>
            activeLink(r) &&
            r.snapshot.list === l.id &&
            !r.snapshot.source &&
            !find(s.deals, r.snapshot.dealId)?.source,
        )) {
          await replaceLegacyPhotos(r, swaps);
        }
      for (const d of s.deals.filter(
        (d) =>
          [0, 1].includes(stage(d)) && d.list === l.id && d.source && !d.choice,
      )) {
        const links = rows.filter((r) => r.snapshot.dealId === d.id);
        if (links.some((r) => r.accepted_at)) continue;
        const updated = recalcDeal(d, l, d.source);
        for (const r of links.filter(activeLink))
          await refreshRow(
            r,
            l,
            updated,
            d.source,
            r.snapshot.display || d.display,
          );
        next.push([d, updated]);
      }
      for (const r of rows.filter(
        (r) =>
          activeLink(r) &&
          r.snapshot.list === l.id &&
          !r.snapshot.dealId &&
          r.snapshot.source,
      )) {
        await refreshRow(r, l, null, r.snapshot.source, r.snapshot.display);
      }
      if (session?.user.id !== owner || token !== box.token) return;
      changes.push(...next);
      completed.push(l.id);
    }
    for (const [d, updated] of changes) Object.assign(d, updated);
    for (const id of completed) {
      delete box.quoteUpdates[id];
      if (box.quotePhotos) delete box.quotePhotos[id];
    }
    if (changes.length) save();
    else persist();
    if (page === 6 && !modal.open) render();
  } catch {
    notify(
      "Atualização pendente. Confira fotos, conexão e os orçamentos em aberto.",
    );
  } finally {
    refreshingBudgets = false;
    if (box.token !== token) scheduleQuotes();
  }
}
async function maskPrice(photo, apply) {
  const image = await createImageBitmap(await readPhoto(photo));
  if (!modal.open || !$("form").querySelector("[data-mask]")) {
    image.close();
    return;
  }
  const areas = [];
  let start;
  modal.close();
  edit(
    "Ocultar preço na foto",
    '<p>Arraste sobre o preço para cobri-lo. Confira a imagem antes de salvar.</p><canvas id=maskCanvas style="width:100%;touch-action:none"></canvas><button class=soft type=button id=undoMask>Desfazer</button>',
    async () => {
      if (!areas.length) {
        notify("Marque a área do preço.");
        return false;
      }
      const file = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      const id = await cachePhoto(file);
      image.close();
      if (canvas.isConnected && modal.open) apply(id);
      return false;
    },
    "Salvar foto",
  );
  const canvas = $("maskCanvas"),
    ctx = canvas.getContext("2d");
  canvas.width = image.width;
  canvas.height = image.height;
  function draw(extra) {
    ctx.drawImage(image, 0, 0);
    ctx.fillStyle = "#fff";
    for (const rect of areas.concat(extra ? [extra] : []))
      ctx.fillRect(...rect);
  }
  draw();
  const point = (e) => {
    const rect = canvas.getBoundingClientRect();
    return [
      ((e.clientX - rect.left) * canvas.width) / rect.width,
      ((e.clientY - rect.top) * canvas.height) / rect.height,
    ];
  };
  const area = (e) => {
    const [x, y] = point(e);
    return [...start, x - start[0], y - start[1]];
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    start = point(e);
  };
  canvas.onpointermove = (e) => {
    if (start) draw(area(e));
  };
  canvas.onpointercancel = () => {
    start = null;
    draw();
  };
  canvas.onpointerup = (e) => {
    if (!start) return;
    const rect = area(e);
    if (Math.abs(rect[2]) > 3 && Math.abs(rect[3]) > 3) areas.push(rect);
    start = null;
    draw();
  };
  $("undoMask").onclick = () => {
    areas.pop();
    draw();
  };
}
