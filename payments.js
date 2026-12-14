const paymentMethods = [
  "Pix",
  "Dinheiro",
  "Cartão de crédito",
  "Cartão de débito",
  "Transferência",
  "Outro",
];
function ledgerDate(day) {
  return (
    typeof day === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().startsWith(day)
  );
}
function validLedger(d) {
  if (d.ledger === undefined) return true;
  const l = d.ledger;
  if (
    !l ||
    !Array.isArray(l.entries) ||
    (l.due !== "" && !ledgerDate(l.due)) ||
    !Number.isSafeInteger(d.sale) ||
    d.sale < 0
  )
    return false;
  let paid = 0;
  const ids = new Set();
  return l.entries.every((e) => {
    if (
      !e ||
      typeof e.id !== "string" ||
      !e.id ||
      ids.has(e.id) ||
      !ledgerDate(e.day) ||
      !paymentMethods.includes(e.method) ||
      !Number.isSafeInteger(e.amount) ||
      !e.amount ||
      !Number.isSafeInteger(e.time)
    )
      return false;
    ids.add(e.id);
    paid += e.amount;
    return Number.isSafeInteger(paid) && paid >= 0 && paid <= d.sale;
  });
}
function balance(d) {
  const paid = d.ledger?.entries.reduce((v, e) => v + e.amount, 0) ?? 0;
  const active = stage(d) >= 2 && stage(d) <= 6;
  const due = d.ledger?.due;
  const left = active && d.ledger ? d.sale - paid : 0;
  const late = !!(left && due && due < spToday());
  const label = !active
    ? paid
      ? "Crédito a conferir"
      : "Inativo"
    : !d.ledger
      ? "A conferir"
      : !left
        ? "Quitado"
        : late
          ? "Vencido"
          : paid
            ? "Parcial"
            : "Em aberto";
  return { paid, active, left, late, label };
}
function receiptButton(d) {
  const b = balance(d);
  return (
    `<p>${b.label} · Recebido líquido ${money(b.paid)}${b.left ? " · Saldo " + money(b.left) : ""}</p>` +
    button("Pagamentos", "receipt:" + d.id, "soft")
  );
}
function receiptsPanel() {
  const orders = s.deals.filter((d) => balance(d).active || d.ledger);
  const rows = orders.map(balance);
  const sum = (fn) => money(rows.reduce((n, b) => n + fn(b), 0));
  return panel(
    "Recebimentos",
    `<p>Recebido líquido <b>${sum((b) => b.paid)}</b> · A receber <b>${sum((b) => b.left)}</b> · Vencido <b>${sum((b) => (b.late ? b.left : 0))}</b></p>
 <p>Créditos em pedidos inativos ${sum((b) => (b.active ? 0 : b.paid))} · A conferir ${rows.filter((b) => b.label === "A conferir").length}</p>
 <small>Somente lançamentos manuais. Pedidos sem conferência não entram no saldo a receber. Vencidos já estão incluídos nesse saldo.</small>
 ${orders.map((d) => `<details><summary>${esc(d.student)} · ${esc(d.name)} · ${balance(d).label} · ${money(d.sale)}</summary>${esc(d.state)} · ${date(d.time)}${receiptButton(d)}</details>`).join("")}`,
  );
}
function receiptDialog(d) {
  const b = balance(d),
    old = JSON.stringify(d),
    entries = d.ledger?.entries || [];
  const actions = [
    ...(b.active && b.paid < d.sale ? ["Recebimento"] : []),
    ...(b.paid ? ["Estorno"] : []),
    "Conferir saldo",
  ];
  const today = spToday(),
    br = (x) => x.split("-").reverse().join("/");
  edit(
    "Pagamentos · " + esc(d.student),
    `<p>${esc(d.name)} · ${esc(d.state)} · ${money(d.sale)}</p>
 <p>${b.label} · Recebido líquido ${money(b.paid)}${b.active ? " · Restante " + money(d.sale - b.paid) : ""}</p>
 <small>Controle manual. Confira os pagamentos anteriores. Conferir saldo inicia o controle ou atualiza o vencimento. Estorno reduz o recebido. Nenhuma operação movimenta dinheiro ou altera o status do pedido.</small>
 ${select("operation", "Operação", choices(actions))}
 <div id="cashFields">${field("amount", "Valor (R$)", "", "number", 'min="0.01" step="0.01" inputmode="decimal" required')}
 ${select("method", "Meio de pagamento", choices(paymentMethods))}
 ${field("day", "Data do lançamento", today, "date", 'required max="' + today + '"')}</div>
 ${field("due", "Vencimento do saldo (opcional)", d.ledger?.due || "", "date")}
 <h3>Histórico</h3>${entries.map((e) => `<p>${br(e.day)} · ${esc(e.method)} · ${money(e.amount)}<br><small>Registrado em ${date(e.time)}</small></p>`).join("") || "Sem lançamentos"}`,
    (v) => {
      if (
        failed ||
        conflict ||
        localStorage.getItem(key) !== raw ||
        find(s.deals, d.id) !== d ||
        old !== JSON.stringify(d)
      ) {
        notify("Confira a sincronização e reabra o pedido.");
        return false;
      }
      const next = { due: v.due, entries: [...entries] };
      if (v.operation !== "Conferir saldo") {
        const amount = cents(v.amount) * (v.operation === "Estorno" ? -1 : 1);
        if (!actions.includes(v.operation) || v.day > spToday() || !amount) {
          notify("Confira data e valor.");
          return false;
        }
        next.entries.push({
          id: uid(),
          day: v.day,
          method: v.method,
          amount,
          time: Date.now(),
        });
      }
      if (!validLedger({ ...d, ledger: next })) {
        notify("Valor acima do saldo disponível ou lançamento inválido.");
        return false;
      }
      if (
        !confirm(
          v.operation +
            " • " +
            (entries.length === next.entries.length
              ? "Atualizar controle"
              : money(next.entries.at(-1).amount)) +
            " • " +
            d.student +
            "?",
        )
      )
        return false;
      const previous = d.ledger,
        token = box.token,
        pending = box.pending;
      d.ledger = next;
      save(v.operation + " • " + d.student);
      if (failed) {
        if (previous) d.ledger = previous;
        else delete d.ledger;
        s.events.shift();
        box.token = token;
        box.pending = pending;
        return false;
      }
    },
    "Registrar",
  );
  const f = $("form").elements;
  f.operation.onchange = () => {
    const hidden = f.operation.value === "Conferir saldo";
    $("cashFields").hidden = hidden;
    for (const el of $("cashFields").querySelectorAll("input,select"))
      el.disabled = hidden;
    f.amount.max = (
      (f.operation.value === "Estorno" ? b.paid : d.sale - b.paid) / 100
    ).toFixed(2);
    f.amount.value = "";
  };
  f.operation.onchange();
}
