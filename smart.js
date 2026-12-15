// All prices are integer cents. The target is a share of revenue, in basis points.
function smartPrice(cost, target, base, discount) {
  if (
    ![cost, target, base, discount].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !cost ||
    target >= 10000 ||
    !Number.isSafeInteger(cost * 10000)
  )
    return null;
  const floor = Math.ceil((cost * 10000) / (10000 - target));
  const sale = base - discount;
  return { floor, sale, profit: sale - cost, limit: base - floor };
}
function saleMargin(cost, sale) {
  return sale > 0
    ? ((sale - cost) / sale).toLocaleString("pt-BR", {
        style: "percent",
        minimumFractionDigits: 2,
      })
    : "—";
}
function smartBudget() {
  const l = list();
  if (!l) return go(1);
  const { a, cost, sale } = calc();
  if (!a.valid || !smartPrice(cost, 0, sale, 0))
    return notify("Confira preços, custos e mínimos no mapa comparativo.");
  if (!s.clients.length) return notify("Cadastre um cliente primeiro.");
  const stamp = JSON.stringify([l.id, l.name, a.lines, cost, sale]);
  const amount = 'required min="0" step="0.01" inputmode="decimal"';
  edit(
    "Orçamento inteligente",
    `<p>${esc(l.name)} · ${a.lines.length} itens</p>
 <p>Custo total <b>${money(cost)}</b> · Venda atual <b>${money(sale)}</b> · Margem ${saleMargin(cost, sale)}</p>
 <div id="simulation">
 ${field("target", "Margem mínima sobre a venda (%)", 25, "number", amount + ' max="99.99"')}
 ${field("base", "Preço proposto (R$)", (sale / 100).toFixed(2), "number", amount)}
 ${field("extra", "Desconto adicional (R$)", 0, "number", amount)}
 <div id="estimate" aria-live="polite"></div>
 <button type="button" class="soft" id="useFloor">Aplicar mínimo com desconto</button></div>
 <p>O preço atual já considera o Financeiro. A simulação vale só para este rascunho. Não altera a lista nem os links das famílias.</p>` +
      select("client", "Cliente", s.clients) +
      field("student", "Aluno", "", "text", "required maxlength=120"),
    (v) => {
      const current = calc(),
        p = update();
      if (
        !p ||
        p.sale < p.floor ||
        !v.student.trim() ||
        !find(s.clients, v.client) ||
        !current.a.valid ||
        stamp !==
          JSON.stringify([
            list().id,
            list().name,
            current.a.lines,
            current.cost,
            current.sale,
          ])
      ) {
        notify("Confira os dados e reabra a simulação se a lista mudou.");
        return false;
      }
      s.deals.unshift({
        id: uid(),
        name: l.name,
        list: l.id,
        client: v.client,
        student: v.student.trim(),
        lines: structuredClone(a.lines),
        cost,
        sale: p.sale,
        state: stages[0],
        time: Date.now(),
        smart: {
          target: cents(v.target),
          base: cents(v.base),
          discount: cents(v.extra),
        },
      });
      save("Orçamento inteligente criado");
      page = 6;
    },
    "Salvar rascunho",
  );
  const f = $("form").elements;
  function update() {
    const p = [f.target, f.base, f.extra].every((el) => el.validity.valid)
      ? smartPrice(
          cost,
          cents(f.target.value),
          cents(f.base.value),
          cents(f.extra.value),
        )
      : null;
    $("form").querySelector("footer button:last-child").disabled =
      !p || p.sale < p.floor;
    $("useFloor").disabled = !p;
    $("estimate").innerHTML = p
      ? `<div>Mínimo para a meta <b>${money(p.floor)}</b></div>
 <div>Desconto máximo <b>${money(Math.max(0, p.limit))}</b></div>
 <div>Total final <b>${money(p.sale)}</b></div>
 <div>Resultado <b>${money(p.profit)} · ${saleMargin(cost, p.sale)}</b></div>
 ${p.sale < p.floor ? `<strong>Faltam ${money(p.floor - p.sale)} para atingir a meta.</strong>` : "Meta atingida"}`
      : "Confira os valores. Use uma margem de 0 a 99,99%.";
    return p;
  }
  $("simulation").oninput = update;
  $("useFloor").onclick = () => {
    const p = update();
    if (p) f.base.value = ((p.floor + cents(f.extra.value)) / 100).toFixed(2);
    update();
  };
  update();
}
function smartDetails(d) {
  if (!d.smart)
    return d.omitted?.length
      ? button("Resumo para família", "proposal:" + d.id, "soft")
      : "";
  return `<p>Margem ${saleMargin(d.cost, d.sale)} · Meta ${esc(Number(d.smart.target) / 100)}% · Desconto adicional ${money(Number(d.smart.discount))}</p>${button("Resumo para família", "proposal:" + d.id, "soft")}`;
}
function proposal(d) {
  const text = [
    "MilleBox Escolar • Orçamento",
    date(d.time),
    ...d.lines.map((i) => i.qty + " × " + i.name),
    ...(d.omitted?.length ? [omittedText(d)] : []),
    "Total " + money(d.sale),
  ].join("\n");
  edit(
    "Resumo para família",
    `<p>Revise os nomes dos materiais antes de compartilhar. Copiar não envia nem altera o status.</p><textarea readonly rows="10" aria-label="Resumo" id="proposalText">${esc(text)}</textarea>`,
    async () => {
      try {
        await navigator.clipboard.writeText(text);
        notify("Resumo copiado");
      } catch {
        $("proposalText").select();
        notify("Copie o texto selecionado.");
        return false;
      }
    },
    "Copiar resumo",
  );
}
