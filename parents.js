const leadStages = [
  "Novas solicitações",
  "Aguardando interpretação",
  "Aguardando revisão",
  "Em cotação",
  "Orçamento pronto",
  "Orçamento enviado",
  "Aprovado",
  "Convertido em pedido",
  "Cancelado",
];
let leads = [],
  leadFilter = "",
  leadBusy = false;
const linkedList = (r) => s.lists.find((l) => l.leadId === r.id);
const linkedDeal = (r) => s.deals.find((d) => d.leadId === r.id);
async function manage(action, r, params = {}) {
  const owner = session?.user.id;
  if (!owner || !window.milleboxTest?.parentsEnabled) throw Error("disabled");
  const result = await req("/rest/v1/rpc/mb_manage_lists", {
    method: "POST",
    body: JSON.stringify({
      action,
      lead: r?.id,
      expected: r?.revision,
      ...params,
    }),
  });
  if (owner !== session?.user.id) throw Error("session");
  if (result.error) throw Error(result.error);
  if (r) {
    r.revision = result.revision;
    r.status = result.status ?? r.status;
  }
  return result;
}
function parentScreen() {
  if (!window.milleboxTest?.parentsEnabled)
    return panel(
      "Recebimento desativado",
      "O portal aguarda a autorização de migração e a ativação do atendimento.",
    );
  if (!session) return empty("Entrar na conta", 10);
  return `<div class=bar>${select("leadFilter", "Etapa", [{ id: "", name: "Todas" }, ...leadStages.map((name, i) => ({ name: name + " (" + leads.filter((l) => l.status === i).length + ")", id: String(i) }))], leadFilter)}
 ${button("Atualizar", "family:refresh")}</div>
 <div id=leadRows>${
   leads
     .filter((l) => leadFilter === "" || +leadFilter === l.status)
     .map((r) => {
       const p = r.contact,
         l = linkedList(r),
         deal = linkedDeal(r);
       const act = (title, action, cls = "soft") =>
         button(title, "family:" + action + ":" + r.id, cls);
       return panel(
         esc(p.name),
         `<strong>${leadStages[r.status]}</strong> · ${date(r.created)}
 <p>${esc(p.school)} · ${esc(p.city)} · ${esc(p.grade)} · ${esc(p.mode)}</p>
 <p>${esc(p.whatsapp)} ${esc(p.email)} · ${esc(p.notes)}</p>
 ${r.duplicate ? "<p>Possível lista repetida. Confira a escola, a série e o arquivo antes de interpretar.</p>" : ""}
 ${act("Abrir arquivo", "file")}${act("Alterar etapa", "status")}
 ${r.status <= 2 ? act("Interpretar com Gemini", "ai", "") + act("Revisar materiais", "review") + act("Reaproveitar lista", "reuse") : ""}
 ${l && r.status >= 3 && r.status < 8 ? act("Histórico de preços", "history") + act("Cotar", "quote", "") + act("Gerar orçamento", "budget") + (r.status < 5 ? act("Orçamento parcial", "partial") : "") : ""}
 ${deal ? `<p>Orçamento · ${money(deal.sale)}</p>${[4, 5].includes(r.status) ? act("Preparar WhatsApp", "share", "") : ""}` : ""}`,
       );
     })
     .join("") || "<p>Nenhuma solicitação nesta etapa.</p>"
 }</div>`;
}
async function refreshParents() {
  if (!session || !window.milleboxTest?.parentsEnabled) return;
  try {
    leads = await manage("list");
    if (page === 12) $("view").innerHTML = parentScreen();
  } catch {
    if (page === 12)
      notify(
        "Não foi possível consultar solicitações. Confira a permissão e a rede.",
      );
  }
}
function parentList(r) {
  let l = linkedList(r);
  if (!l) {
    const p = r.contact;
    let school = s.schools.find(
      (x) =>
        normalizeMaterial(x.name) === normalizeMaterial(p.school) &&
        normalizeMaterial(x.city) === normalizeMaterial(p.city),
    );
    if (!school) {
      school = { id: uid(), name: p.school, city: p.city };
      s.schools.push(school);
    }
    l = {
      ...newList(),
      name: p.school + " • " + p.grade,
      grade: p.grade,
      school: school.id,
      leadId: r.id,
      state: "Rascunho",
    };
    s.lists.unshift(l);
    save("Lista vinculada • " + l.name);
  }
  return l;
}
async function setLead(r, n) {
  await manage("status", r, { next_status: n });
  const deal = linkedDeal(r);
  if (deal) {
    deal.state =
      {
        4: "Rascunho",
        5: "Enviado",
        6: "Aguardando pagamento",
        7: "Confirmado",
        8: "Cancelado",
      }[n] || deal.state;
    save("Etapa • " + leadStages[n]);
  }
  if (page === 12) $("view").innerHTML = parentScreen();
}
function reviewParent(r, l) {
  review(l.id);
  $("review").insertAdjacentHTML(
    "beforebegin",
    field("academicYear", "Ano letivo (confira na lista)", l.year || ""),
  );
  const confirmItems = submit;
  submit = async (data) => {
    if (!draft.length) {
      notify("Inclua materiais antes de confirmar.");
      return false;
    }
    if ((await confirmItems(data)) === false || failed) return false;
    l.year = data.academicYear.trim();
    l.reviewedAt = Date.now();
    s.selected = l.id;
    save("Revisão concluída • " + l.name);
    await setLead(r, 3);
  };
}
async function family(action, id) {
  if (leadBusy) return;
  leadBusy = true;
  try {
    if (action === "refresh") return await refreshParents();
    const r = find(leads, id);
    if (!r || !session) return;
    const p = r.contact;
    if (action === "file") {
      const f = await manage("file", r);
      const bytes = Uint8Array.from(atob(f.data), (ch) => ch.charCodeAt(0));
      download("lista-" + r.id + "." + f.mime.split("/")[1], bytes, f.mime);
      return;
    }
    if (action === "status") {
      edit(
        "Etapa de atendimento",
        select("stage", "Etapa", choices(leadStages), leadStages[r.status]),
        async (data) => {
          const n = leadStages.indexOf(data.stage);
          if (n >= 3 && n < 8 && !linkedList(r)?.reviewedAt) {
            notify("Revise a lista primeiro.");
            return false;
          }
          if (n >= 4 && n < 8 && !linkedDeal(r)) {
            notify("Gere o orçamento antes de avançar.");
            return false;
          }
          if (n === 7 && r.status !== 6) {
            notify("Confirme a aprovação antes da conversão.");
            return false;
          }
          if (n === 8 && !confirm("Cancelar e invalidar a consulta?"))
            return false;
          await setLead(r, n);
        },
      );
      return;
    }
    const l = parentList(r);
    if (
      ["ai", "reuse"].includes(action) &&
      l.items.some((i) => Object.keys(i.prices || {}).length)
    )
      return notify(
        "Lista já cotada. Revise os materiais sem substituir as cotações.",
      );
    if (action === "ai") {
      if (
        !confirm(
          "Enviar o documento ao Gemini? Confira se não há dados pessoais desnecessários.",
        )
      )
        return;
      const owner = session.user.id;
      notify("Interpretando a lista…");
      const f = await manage("interpret", r);
      const result = await req("/functions/v1/quick-endpoint", {
        method: "POST",
        body: JSON.stringify({ mime: f.mime, data: f.data }),
      });
      if (
        session?.user.id !== owner ||
        !Array.isArray(result.items) ||
        !result.items.length ||
        result.items.length > 500 ||
        result.items.some((i) => !i || typeof i !== "object")
      )
        throw Error();
      if (
        l.items.length &&
        !confirm(
          "Já há materiais. Abrir nova interpretação para revisão? Só a confirmação substituirá as linhas.",
        )
      )
        return;
      await setLead(r, 2);
      if (page !== 12 || modal.open) return;
      reviewParent(r, l);
      draft = [];
      result.items.forEach(addLine);
      aiNotes = result.notes || "Confira quantidades e especificações.";
      drawReview();
      return;
    }
    if (action === "review") {
      reviewParent(r, l);
      return;
    }
    if (action === "reuse") {
      const choices = active().filter(
        (x) =>
          x.id !== l.id &&
          x.school === l.school &&
          normalizeMaterial(x.grade) === normalizeMaterial(l.grade) &&
          x.items.length,
      );
      if (!choices.length)
        return notify("Nenhuma lista para esta escola e série.");
      edit(
        "Reutilizar materiais",
        select(
          "source",
          "Confirme o ano letivo",
          choices.map((x) => ({
            ...x,
            name: x.name + " • " + (x.year || "Ano a conferir"),
          })),
        ),
        (v) => {
          const source = find(choices, v.source);
          if (
            !source ||
            !confirm(
              "Abrir cópia para revisão? Confira as particularidades do arquivo recebido.",
            )
          )
            return false;
          setTimeout(() => {
            reviewParent(r, l);
            modal.querySelector('[name="academicYear"]').value =
              source.year || "";
            draft = source.items.map((i) => ({
              id: uid(),
              name: i.name,
              qty: i.qty,
              prices: {},
              ...Object.fromEntries(
                Object.keys(itemFields).map((k) => [k, i[k] || ""]),
              ),
            }));
            aiNotes =
              "Compare com o original antes de confirmar. Preços disponíveis em Histórico.";
            drawReview();
          }, 0);
        },
      );
      return;
    }
    if (l.archived) return notify("Reative a lista antes de continuar.");
    s.selected = l.id;
    save();
    if (action === "history") return historyReview();
    if (action === "quote") return go(2);
    if (action === "partial" && r.status >= 3 && r.status < 5)
      return partialBudget(r);
    if (action === "budget") {
      if (r.status >= 5)
        return notify("Reabra a cotação para criar uma nova versão.");
      const { a, cost, sale } = calc();
      if (!a.valid || sale <= 0)
        return notify("Confira custos, preços e itens pendentes no mapa.");
      if (
        !confirm(
          "Registrar orçamento de " + money(sale) + " para " + p.name + "?",
        )
      )
        return;
      let client = s.clients.find((x) => x.leadId === r.id);
      if (!client) {
        client = { id: uid(), name: p.name, leadId: r.id };
        s.clients.push(client);
      }
      s.deals.unshift({
        id: uid(),
        client: client.id,
        leadId: r.id,
        name: l.name,
        list: l.id,
        student: p.name,
        ...quoteTerms(a), lines: a.lines,
        cost,
        sale,
        state: stages[0],
        time: Date.now(),
      });
      save("Orçamento • " + l.name);
      if (!failed) await setLead(r, 4);
      return;
    }
    if (action === "share") {
      if (
        !confirm(
          "Preparar link protegido por sete dias? O anterior perde a validade.",
        )
      )
        return;
      const deal = linkedDeal(r),
        { secret, fingerprint } = await makeToken();
      await manage("quote", r, {
        fingerprint,
        proposal: {
          total: deal.sale,
          lines: deal.lines
            .map(({ name, qty }) => ({ name, qty }))
            .concat(
              (deal.omitted || []).map(({ name, qty, reason }) => ({
                qty,
                name: "FORA DO TOTAL • " + reason + " • " + name,
              })),
            ),
        },
      });
      const text =
        "Olá, " +
        p.name +
        "! Seu orçamento MilleStore Kids de " +
        money(deal.sale) +
        " está disponível por 7 dias. " +
        publicUrl("orcamento", secret);
      edit(
        "Enviar pelo WhatsApp",
        `<p>Confira o destinatário. Marque como enviado apenas após concluir o envio.</p><a id=sendEstimate target=_blank rel="noopener noreferrer" href="${esc(whats(p.whatsapp, text))}">Abrir WhatsApp • ${esc(p.whatsapp)}</a>`,
        () => setLead(r, 5),
        "Marcar como enviado",
      );
    }
  } catch (e) {
    notify(
      {
        limit: "Limite de processamento atingido.",
        stale: "Solicitação alterada. Atualize antes de continuar.",
      }[e.message] || "Operação não confirmada. Atualize e confira os dados.",
    );
  } finally {
    leadBusy = false;
  }
}
document.addEventListener("change", (e) => {
  if (e.target.name === "leadFilter") {
    leadFilter = e.target.value;
    $("view").innerHTML = parentScreen();
  }
});
