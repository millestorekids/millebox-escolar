const publicUrl = (route, secret) => {
  const local =
    window.milleboxTest?.pilot005 ||
    ["localhost", "127.0.0.1"].includes(location.hostname) ||
    (window.milleboxTest?.choicesEnabled &&
      URLBASE !== "https://jgscnjvsaekxzddyxjdh.supabase.co");
  const url = new URL(
    local ? "./" + route + ".html" : "/" + route,
    local ? location.href : "https://escolar.millestorekids.com.br",
  );
  url.hash = secret;
  return url.href;
};
const whats = (phone, message) => {
  const n = String(phone || "").replace(/\D/g, "");
  return (
    "https://wa.me/" +
    (n.length === 10 || n.length === 11 ? "55" + n : n) +
    "?text=" +
    encodeURIComponent(message)
  );
};
function materials(l) {
  return l.items.map((i) => ({
    id: i.id,
    name: i.name,
    qty: i.qty,
    detail: Object.entries(itemFields)
      .filter(([k]) => i[k])
      .map(([k, label]) => label + " • " + i[k])
      .join(" · "),
  }));
}
async function makeToken() {
  const hex = (a) =>
    Array.from(a, (v) => v.toString(16).padStart(2, "0")).join("");
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
  const fingerprint = hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret)),
    ),
  );
  return { secret, fingerprint };
}
function openRequests() {
  const l = list(),
    primary = store();
  if (!l || !primary || !l.items.length)
    return notify("Selecione lista e loja com materiais.");
  const snapshot = materials(l);
  const view = document.createElement("div");
  view.innerHTML = `<h2>Solicitar cotação</h2><p>${esc(l.name)} · ${snapshot.length} materiais</p>
 <details><summary>Conferir informações compartilhadas</summary>${snapshot.map((i) => `<article>${i.qty} × ${esc(i.name)}<br>${esc(i.detail)}</article>`).join("")}</details>
 <p>Remova dados pessoais das descrições e observações. Quem tiver o link pode responder uma vez.</p>
 <div id=controls></div><div id=invitation></div><p role=status id=requestStatus></p><div id=responses></div>${button("Fechar", "close", "soft")}`;
  $("form").replaceChildren(view);
  modal.addEventListener("close", () => view.remove(), { once: true });
  view.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault();
  });
  modal.showModal();
  const message = $("requestStatus");
  if (!window.milleboxTest?.portalEnabled) {
    message.textContent =
      "Portal desativado neste ambiente. Aguardando migrações e liberação.";
    return;
  }
  if (!session) {
    message.textContent = "Entre na conta administrativa em Configurações.";
    return;
  }
  const controls = $("controls"),
    responses = $("responses"),
    invitation = $("invitation");
  controls.innerHTML = `<fieldset><legend>Fornecedores</legend>${stores()
    .map(
      (p) =>
        `<label><input type=checkbox name=destination value="${esc(p.id)}" ${p.id === primary.id ? "checked" : ""}> ${esc(p.name)}</label>`,
    )
    .join("")}</fieldset>
 <label><input type=checkbox id=onlyPending> Somente materiais sem oferta válida</label>
 ${field("publicTitle", "Identificação pública da lista", l.name, "text", "maxlength=150 required")}
 ${field("days", "Prazo em dias", 7, "number", "min=1 max=30 required")}
 <label>Mensagem do WhatsApp<textarea id=custom>Olá, {loja}! Poderia enviar uma cotação para {lista}? Agradecemos o retorno até {prazo}.</textarea></label>
 <button type=button id=issue>Gerar links exclusivos</button><button type=button class=soft id=check>Atualizar respostas</button>`;
  const selected = () =>
    [...controls.querySelectorAll("[name=destination]:checked")].map((t) =>
      find(stores(), t.value),
    );
  const api = async (p, action, extra = {}) => {
    const r = await req("/rest/v1/rpc/mb_admin_requests", {
      method: "POST",
      body: JSON.stringify({
        action,
        school_list: l.id,
        supplier: p.id,
        ...extra,
      }),
    });
    if (r?.error) throw Error(r.error);
    return r;
  };
  const links = new Map();
  let rows = [];
  async function reload() {
    const next = [];
    for (const p of selected()) next.push(...(await api(p, "list")));
    rows = next.filter((r) => !s.removedRequests?.includes(r.id));
    receiveQuotes(rows);
    responses.innerHTML =
      rows
        .map((r, j) => {
          const state = r.answer
            ? "Recebido"
            : r.revoked_at
              ? "Cancelado"
              : Date.parse(r.expires_at) <= Date.now()
                ? "Expirado"
                : r.started_at
                  ? "Preenchimento iniciado"
                  : r.opened_at
                    ? "Acessado"
                    : "Aguardando";
          const p = find(stores(), r.supplier_id);
          return `<article><strong>${esc(p.name)} · ${state}</strong><p>${esc(r.label)} · Prazo ${date(r.expires_at)}</p>
 ${!r.answer && !r.revoked_at && state !== "Expirado" ? `<button type=button data-revoke="${j}" class=soft>Cancelar link</button><button type=button data-resend="${j}">Reenviar</button>` : ""}
 ${
   r.answer
     ? `<details><summary>Conferir resposta</summary>
 ${r.terms ? esc(r.terms.mode + " em " + r.terms.lead + " · " + money(r.terms.freight) + " de frete · " + r.terms.discount / 100 + "% · válida até " + r.terms.valid) : ""}
 ${r.answer.map((a, n) => `<p>${r.items[n].qty} × ${esc(r.items[n].name)} · ${!a ? "Sem resposta" : a.cents === null ? "Indisponível" : money(a.cents)} ${esc(a?.brand)} ${esc(a?.alternative)} ${esc(a?.note)}</p>`).join("")}
 ${button("Abrir mapa", "go:11")}</details>`
     : ""
 }</article>`;
        })
        .join("") || "<p>Nenhuma solicitação nesta seleção.</p>";
  }
  async function run(fn) {
    if (view.ariaBusy === "true") return;
    view.ariaBusy = "true";
    message.textContent = "Aguarde…";
    try {
      await fn();
      message.textContent = "";
    } catch (e) {
      message.textContent =
        e.message === "limit"
          ? "Limite de solicitações atingido. Tente mais tarde."
          : "Confira a conexão e atualize antes de tentar novamente. Os links já criados continuam disponíveis.";
    } finally {
      view.ariaBusy = "false";
    }
  }
  function display() {
    invitation.innerHTML = [...links.entries()]
      .map(
        ([
          id,
          { p, label, url, expires },
        ]) => `<article><strong>${esc(p.name)}</strong><p>Copie antes de fechar · ${date(expires)}</p><input readonly aria-label="Link exclusivo" value="${esc(url)}">
 <button type=button data-copy="${id}">Copiar link</button><button type=button data-whats="${id}">WhatsApp</button></article>`,
      )
      .join("");
  }
  async function issue(p, items, label) {
    const { secret, fingerprint } = await makeToken();
    const r = await api(p, "create", {
      materials: items,
      shop_name: p.name,
      list_label: label,
      fingerprint,
      days: +controls.querySelector("[name=days]").value,
    });
    links.set(r.id, {
      p,
      label,
      expires: r.expires_at,
      url: publicUrl("fornecedor", secret),
    });
    display();
  }
  view.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || view.ariaBusy === "true") return;
    const d = b.dataset;
    if (b.id === "check") return run(reload);
    if (b.id === "issue")
      return run(async () => {
        const ps = selected();
        const items = snapshot.filter(
          (i, n) => !$("onlyPending").checked || !hasLivePrice(l.items[n]),
        );
        if (!ps.length || !items.length)
          return notify("Selecione uma loja e ao menos um item pendente.");
        if (
          !$("form").reportValidity() ||
          !confirm(
            `Gerar links para ${ps.length} loja(s) com ${items.length} itens?`,
          )
        )
          return;
        for (const p of ps)
          await issue(
            p,
            items,
            controls.querySelector("[name=publicTitle]").value,
          );
        await reload();
      });
    if (d.copy) {
      b.parentNode.querySelector("input").select();
      navigator.clipboard
        ?.writeText(links.get(d.copy).url)
        .then(() => notify("Copiado."))
        .catch(() => notify("Copie o texto selecionado."));
    }
    if (d.whats) {
      const { p, label, url, expires } = links.get(d.whats);
      const text = $("custom")
        .value.replaceAll("{loja}", p.name)
        .replaceAll("{lista}", label)
        .replaceAll("{prazo}", date(expires));
      window.open(
        whats(p.whatsapp, text + "\n" + url),
        "_blank",
        "noopener,noreferrer",
      );
    }
    if (d.revoke || d.resend)
      return run(async () => {
        const r = rows[+(d.revoke ?? d.resend)],
          p = find(stores(), r.supplier_id);
        if (d.resend && links.has(r.id)) {
          invitation.scrollIntoView();
          return notify("Use WhatsApp para reenviar o link desta loja.");
        }
        if (
          !confirm(
            d.resend
              ? "O link antigo será invalidado e um novo será gerado. Continuar?"
              : "Cancelar o link?",
          )
        )
          return;
        await api(p, "revoke", { request_id: r.id });
        links.delete(r.id);
        display();
        if (d.resend) await issue(p, r.items, r.label || l.name);
        await reload();
      });
  });
  run(reload);
}
