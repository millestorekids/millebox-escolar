const dispatchModes = ["Entrega", "Retirada", "Entrega na escola"];
function validDispatch(d) {
  const x = d.dispatch;
  if (x === undefined) return true;
  return (
    !!x &&
    dispatchModes.includes(x.mode) &&
    ledgerDate(x.day) &&
    (x.hour === "" ||
      (typeof x.hour === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(x.hour))) &&
    typeof x.place === "string" &&
    x.place.trim().length > 0 &&
    x.place.length <= 180 &&
    Array.isArray(x.checked) &&
    x.checked.length === d.lines.length &&
    x.checked.every((v) => typeof v === "boolean") &&
    (x.completed === null ||
      (Number.isSafeInteger(x.completed) &&
        x.completed > 0 &&
        x.completed <= 8640000000000000))
  );
}
function packed(d) {
  return !!d.dispatch?.checked.length && d.dispatch.checked.every(Boolean);
}
function dispatchLabel(d) {
  const x = d.dispatch;
  if (!x) return "Sem agendamento";
  const when = x.day.split("-").reverse().join("/") + " " + x.hour;
  return (
    x.mode +
    " · " +
    when +
    " · " +
    (x.day < spToday()
      ? "Em atraso"
      : x.day === spToday()
        ? "Hoje"
        : "Agendado")
  );
}
function deliveryAgenda() {
  const orders = s.deals.filter((d) => stage(d) >= 3 && stage(d) <= 5);
  const key = (d) => (d.dispatch ? d.dispatch.day + d.dispatch.hour : "z");
  orders.sort((a, b) => key(a).localeCompare(key(b)));
  const today = spToday();
  return panel(
    "Agenda de entregas e retiradas",
    `<p>${orders.filter((d) => d.dispatch?.day < today).length} em atraso · ${orders.filter((d) => d.dispatch?.day === today).length} hoje · ${orders.filter((d) => !d.dispatch).length} sem agendamento</p>
 <details><summary>Ver agenda (${orders.length})</summary>${orders.map((d) => `<p>${esc(d.student)} · ${esc(d.name)}<br>${button(esc(dispatchLabel(d)), "dispatch:" + d.id, "soft")}</p>`).join("")}</details>`,
  );
}
function deliveryCard(d) {
  const x = d.dispatch;
  if (d.state === "Entregue" && x?.completed)
    return `<p>${esc(x.mode)} concluída em ${date(x.completed)}</p>`;
  if (stage(d) < 3 || stage(d) > 5) return "";
  return (
    `<p>${esc(dispatchLabel(d))}${x ? " · " + x.checked.filter(Boolean).length + "/" + d.lines.length + " linhas conferidas" : ""}</p>` +
    button("Logística", "dispatch:" + d.id, "soft")
  );
}
function dispatchDialog(d) {
  if (!d || stage(d) < 3 || stage(d) > 5) return;
  const x = d.dispatch,
    stamp = JSON.stringify(d),
    b = balance(d);
  edit(
    "Logística · " + esc(d.student),
    `<p>${esc(d.name)} · ${esc(d.state)} · Pagamento ${b.label}${b.left ? " · " + money(b.left) : ""}</p>
 ${select("mode", "Modalidade", choices(dispatchModes), x?.mode || d.shopMode)}
 ${field("day", "Data combinada", x?.day || "", "date", "required")}
 ${field("hour", "Horário de São Paulo (opcional)", x?.hour || "", "time")}
 ${field("place", "Endereço ou ponto de encontro", x?.place || "", "text", 'required maxlength="180" autocomplete="off"')}
 <small>Uso interno. Inclua apenas o necessário para a entrega.</small>
 <h3>Conferência do kit</h3>
 <div id="packing">${d.lines.map((i, n) => `<label class="buyRow"><input type="checkbox" name="line${n}" ${x?.checked[n] ? "checked" : ""}><span>${esc(i.qty)} × ${esc(i.name)}</span></label>`).join("")}</div>
 <p id="packProgress" aria-live="polite"></p>
 ${select("actionType", "Ao salvar", choices(["Manter status", "Aguardando entrega", "Entregue"]))}
 <div id="dispatchCost" hidden>${field("actual", "Custo real total (R$)", ((d.actual ?? d.cost) / 100).toFixed(2), "number", "required min=0 step=0.01 disabled")}</div>
 <small>Agendar mantém o status atual. Para avançar, confira todas as linhas. Concluir não registra pagamento.</small>`,
    (v) => {
      if (
        failed ||
        conflict ||
        localStorage.getItem(key) !== raw ||
        find(s.deals, d.id) !== d ||
        stamp !== JSON.stringify(d)
      ) {
        notify("Confira a sincronização e reabra o pedido.");
        return false;
      }
      const done = v.actionType === "Entregue";
      const dispatch = {
        mode: v.mode,
        day: v.day,
        hour: v.hour,
        place: v.place.trim(),
        checked: d.lines.map((_, n) => v["line" + n] === "on"),
        completed: done ? Date.now() : null,
      };
      const next = { ...d, dispatch };
      if (!validDispatch(next)) {
        notify("Confira os dados do agendamento.");
        return false;
      }
      if (v.actionType !== "Manter status") {
        if (!packed(next)) {
          notify("Confira todos os materiais antes de avançar.");
          return false;
        }
        next.state = v.actionType;
      }
      if (done) {
        next.actual = cents(v.actual);
        if (
          !Number.isSafeInteger(next.actual) ||
          next.actual < 0 ||
          !confirm(
            "Confirmar a entrega de " +
              d.student +
              " agora? Pagamento " +
              b.label +
              ". Nenhum recebimento será registrado.",
          )
        )
          return false;
      }
      const index = s.deals.indexOf(d),
        token = box.token,
        pending = box.pending;
      s.deals[index] = next;
      save(
        (done ? "Entrega concluída" : "Logística atualizada") +
          " • " +
          d.student,
      );
      if (failed) {
        s.deals[index] = d;
        s.events.shift();
        box.token = token;
        box.pending = pending;
        return false;
      }
    },
  );
  const f = $("form").elements;
  const update = () => {
    const count = $("packing").querySelectorAll(":checked").length;
    $("packProgress").textContent =
      count + " de " + d.lines.length + " linhas conferidas";
    const done = f.actionType.value === "Entregue";
    $("dispatchCost").hidden = !done;
    f.actual.disabled = !done;
    $("form").querySelector("footer button:last-child").disabled =
      f.actionType.value !== "Manter status" &&
      (!count || count !== d.lines.length);
  };
  $("packing").onchange = f.actionType.onchange = update;
  update();
}
