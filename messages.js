function brContact(input) {
  const raw = String(input || "").trim();
  if (!/^\+?[\d ().-]+$/.test(raw)) return "";
  const digits = raw.replace(/\D/g, "");
  const national =
    digits.length > 11 && digits.startsWith("55") ? digits.slice(2) : digits;
  if (raw.startsWith("+") && digits !== "55" + national) return "";
  return /^[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/.test(national)
    ? "55" + national
    : "";
}
function suggestions(d) {
  const b = balance(d),
    x = d.dispatch,
    result = [];
  const add = (name, text) => result.push({ name, text });
  const br = (day) => day.split("-").reverse().join("/");
  if (stage(d) < 0 || stage(d) === 7) return result;
  if (stage(d) < 2) {
    add(
      "Orçamento",
      "O orçamento do kit escolar ficou em " +
        money(d.sale) +
        ". Quer revisar os materiais ou tirar alguma dúvida?",
    );
    if (stage(d) === 1)
      add(
        "Retorno",
        "Conseguiu conferir o orçamento do kit escolar? Podemos ajudar com algum ajuste?",
      );
    return result;
  }
  if (stage(d) >= 3 && stage(d) <= 5 && x) {
    const when = br(x.day) + (x.hour ? " às " + x.hour : "");
    if (x.day < spToday())
      add(
        "Reagendamento",
        "Podemos combinar uma nova data para a " +
          x.mode.toLowerCase() +
          " do kit escolar? Qual horário seria melhor?",
      );
    else
      add(
        "Agendamento",
        "Podemos confirmar a " +
          x.mode.toLowerCase() +
          " do kit escolar para " +
          when +
          "?",
      );
  }
  if (b.left) {
    const deadline = d.ledger.due
      ? " com vencimento em " + br(d.ledger.due)
      : "";
    add(
      b.late ? "Saldo vencido" : "Saldo em aberto",
      "Consta um saldo de " +
        money(b.left) +
        deadline +
        " para o kit escolar. Se já pagou, por favor nos avise para conferirmos.",
    );
  }
  if (b.paid > 0)
    add(
      "Recebimento",
      "Registramos " +
        money(b.paid) +
        " em pagamentos líquidos do kit escolar. " +
        (b.left
          ? "Saldo restante de " + money(b.left) + "."
          : "O pagamento está completo. Obrigado!"),
    );
  if (stage(d) === 6)
    add(
      "Pós-entrega",
      "Deu tudo certo com o kit escolar? Estamos à disposição se precisar de ajuda.",
    );
  else if (stage(d) >= 3)
    add(
      "Pedido",
      [
        "Seu pedido foi confirmado.",
        "Estamos comprando os materiais do seu pedido.",
        "Seu pedido aguarda entrega ou retirada.",
      ][stage(d) - 3],
    );
  else
    add("Atendimento", "Podemos ajudar com alguma dúvida sobre o seu pedido?");
  return result;
}
function messageQueue() {
  const rows = s.deals
    .map((d) => ({ d, msg: suggestions(d)[0] }))
    .filter((o) => o.msg);
  return panel(
    "WhatsApp inteligente",
    `<details><summary>Sugestões por orçamento e pedido (${rows.length})</summary>
 <p>Revise cada conversa antes de compartilhar. O painel não acompanha envios.</p>
 ${rows.map(({ d, msg }) => `<p>${esc(find(s.clients, d.client)?.name)} · ${esc(d.student)} · ${money(d.sale)}<br>${button(esc(msg.name), "message:deal:" + d.id, "soft")}</p>`).join("")}</details>`,
  );
}
function messageContext(kind, id) {
  const d = kind === "deal" ? find(s.deals, id) : null;
  if (kind === "deal" && !d) return;
  const supplier = kind === "suppliers";
  const person = find(supplier ? s.suppliers : s.clients, d ? d.client : id);
  const lead = d?.leadId ? find(leads, d.leadId)?.contact : null;
  const phone = person?.whatsapp || person?.phone || lead?.whatsapp || "";
  const options = d
    ? suggestions(d)
    : supplier
      ? [
          {
            name: "Cotação",
            text: "Podemos enviar uma lista de materiais escolares para cotação?",
          },
          {
            name: "Prazo",
            text: "Poderia confirmar a disponibilidade e o prazo para entrega dos materiais cotados?",
          },
        ]
      : [
          {
            name: "Lista escolar",
            text: "Já tem a lista de materiais? Podemos ajudar a preparar um orçamento para o kit escolar.",
          },
        ];
  if (!options.length) return;
  return {
    name: person?.name || lead?.name || "Confira o responsável",
    phone,
    options,
    context: d
      ? d.name + " · " + d.state + " · " + money(d.sale)
      : supplier
        ? "Fornecedor"
        : "Cliente",
  };
}
function composeMessage(kind, id) {
  const ctx = messageContext(kind, id);
  if (!ctx) return notify("Confira o cadastro e o status do pedido.");
  const stamp = JSON.stringify(ctx);
  const draft = (n) =>
    "Olá! Aqui é da MilleBox Escolar. " +
    ctx.options[n].text +
    (kind === "deal" && find(s.deals, id)?.omitted?.length
      ? "\n" + omittedText(find(s.deals, id))
      : "");
  edit(
    "WhatsApp inteligente",
    `<p><b>${esc(ctx.name)}</b> · ${esc(ctx.context)}</p>
 ${field("recipient", "WhatsApp com DDD", ctx.phone, "tel", 'required autocomplete="off"')}
 ${select("topic", "Assunto", choices(ctx.options.map((o) => o.name)))}
 <label>Mensagem<textarea name="messageBody" required rows="6" maxlength="1500"></textarea></label>
 <small>Trocar de assunto substitui o texto. Confira o número e a autorização para contato. Ao abrir, o WhatsApp recebe o número e o texto. Envie somente após revisar no aplicativo. Nada será marcado como enviado.</small>
 <p><button type="button" class="soft" id="copyMessage">Copiar texto</button></p>
 <label><input type="checkbox" id="reviewContact" required> Conferi o destinatário e a mensagem</label>`,
    (v) => {
      if (!fresh()) return false;
      const phone = brContact(v.recipient);
      if (!phone || !v.messageBody.trim() || !$("reviewContact").checked) {
        notify("Confira o telefone brasileiro com DDD e o texto.");
        return false;
      }
      window.open(
        whats(phone, v.messageBody.trim()),
        "_blank",
        "noopener,noreferrer",
      );
      return false;
    },
    "Abrir WhatsApp",
  );
  const f = $("form").elements;
  function fresh() {
    if (
      !session ||
      conflict ||
      failed ||
      localStorage.getItem(key) !== raw ||
      stamp !== JSON.stringify(messageContext(kind, id))
    ) {
      notify(
        "Dados alterados ou pendentes. Confira a sincronização e reabra a mensagem.",
      );
      return false;
    }
    return true;
  }
  const reset = () => {
    $("reviewContact").checked = false;
  };
  f.recipient.oninput = f.messageBody.oninput = reset;
  f.topic.onchange = () => {
    f.messageBody.value = draft(f.topic.selectedIndex);
    reset();
  };
  f.topic.onchange();
  $("copyMessage").onclick = async () => {
    if (!fresh() || !f.messageBody.value.trim()) return;
    try {
      await navigator.clipboard.writeText(f.messageBody.value);
      notify("Texto copiado");
    } catch {
      f.messageBody.select();
      notify("Copie o texto selecionado.");
    }
  };
}
