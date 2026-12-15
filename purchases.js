function purchaseGroups(orders) {
  const suppliers = new Map(),
    seen = new Set();
  for (const d of orders) {
    if (d.state !== "Confirmado" || seen.has(d.id) || !d.lines.length)
      throw Error();
    seen.add(d.id);
    for (const line of d.lines) {
      const vendor = line.vendor || line.id,
        { store, name, cost } = line,
        qty = Number(line.qty);
      if (
        !vendor ||
        vendor === unassigned.id ||
        !store?.trim() ||
        !name?.trim() ||
        !Number.isSafeInteger(qty) ||
        qty <= 0 ||
        !Number.isSafeInteger(cost) ||
        cost <= 0 ||
        cost % qty
      )
        throw Error();
      const group = suppliers.get(vendor) || {
        store,
        vendor,
        total: 0,
        items: new Map(),
      };
      if (group.store !== store) throw Error();
      const unit = cost / qty;
      const key = JSON.stringify([
        name,
        unit,
        line.item || "",
        line.vendor ? line.id : "",
      ]);
      const item = group.items.get(key) || { name, unit, qty: 0 };
      item.qty += qty;
      group.total += cost;
      if (!Number.isSafeInteger(group.total)) throw Error();
      group.items.set(key, item);
      suppliers.set(vendor, group);
    }
  }
  return [...suppliers.values()];
}
function purchaseMinimum(g) {
  const minimum = cents(find(s.suppliers, g.vendor)?.minimum);
  if (!minimum) return "";
  return (
    "<p>Mínimo de compra · " +
    money(minimum) +
    " · " +
    (g.total >= minimum
      ? "Mínimo atingido"
      : "Faltam " + money(minimum - g.total)) +
    "</p>"
  );
}
function purchaseCSV(group) {
  const rows = [
    ["Fornecedor", "Material", "Quantidade", "Unitário (R$)", "Subtotal (R$)"],
  ];
  const br = (v) => (v / 100).toFixed(2).replace(".", ",");
  for (const i of group.items.values())
    rows.push([group.store, i.name, i.qty, br(i.unit), br(i.unit * i.qty)]);
  const cell = (v) =>
    '"' +
    String(v)
      .replace(/[\r\n\t]/g, " ")
      .replace(/^\s*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  download(
    "compra-" + spToday() + ".csv",
    "\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n"),
    "text/csv;charset=utf-8",
  );
}
function purchaseDialog() {
  const orders = structuredClone(
    s.deals.filter((d) => d.state === "Confirmado"),
  );
  if (!orders.length)
    return notify("Nenhum pedido confirmado para consolidar.");
  edit(
    "Compras consolidadas",
    `<p>Selecione pedidos confirmados. Depois de comprar, atualize cada status para Em compra para evitar repetições.</p>
 <div id="buyOrders">${orders.map((d, n) => `<label class="buyRow"><input type="checkbox" value="${n}"><span>${esc(d.student)} · ${esc(d.name)}<br>${date(d.time)} · ${money(d.sale)}</span></label>`).join("")}</div>
 <p>Valores brutos dos materiais na confirmação do orçamento, sem fretes ou descontos globais. Confira preços, mínimos e descrições antes de compartilhar.</p>
 <div id="buySummary" aria-live="polite"></div>`,
    () => {},
    "Concluir",
  );
  const box = $("buyOrders"),
    out = $("buySummary");
  function refresh() {
    const selected = [...box.querySelectorAll(":checked")].map(
      (el) => orders[el.value],
    );
    if (!selected.length) {
      out.textContent = "Selecione ao menos um pedido.";
      return;
    }
    try {
      const groups = purchaseGroups(selected);
      const total = groups.reduce((sum, g) => sum + g.total, 0);
      out.innerHTML =
        `<h3>${selected.length} pedido(s) · ${groups.length} fornecedor(es) · ${money(total)}</h3>` +
        groups
          .map((g) =>
            panel(
              esc(g.store) + " · " + money(g.total),
              purchaseMinimum(g) +
                [...g.items.values()]
                  .map(
                    (i) =>
                      `<p><b>${i.qty} × ${esc(i.name)}</b><br>${money(i.unit)} por unidade · ${money(i.unit * i.qty)}</p>`,
                  )
                  .join("") +
                '<button type="button" class="soft">Baixar CSV deste fornecedor</button>',
            ),
          )
          .join("");
      out.querySelectorAll("button").forEach(
        (b, n) =>
          (b.onclick = () => {
            if (
              selected.some(
                (d) =>
                  JSON.stringify(find(s.deals, d.id)) !== JSON.stringify(d),
              )
            )
              return notify("Pedidos alterados. Reabra a consolidação.");
            purchaseCSV(groups[n]);
          }),
      );
    } catch {
      out.textContent =
        "Confira fornecedor, quantidade e custo dos itens selecionados. A exportação foi bloqueada para evitar uma compra incompleta.";
    }
  }
  box.onchange = refresh;
  refresh();
}
