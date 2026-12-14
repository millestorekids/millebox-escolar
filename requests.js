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
function openRequests() {
  const l = list(),
    p = store();
  if (!l || !p || !l.items.length)
    return notify("Escolha uma lista com materiais e um fornecedor ativo.");
  const snapshot = materials(l);
  const api = (action, extra = {}) =>
    req("/rest/v1/rpc/mb_admin_requests", {
      method: "POST",
      body: JSON.stringify({
        action,
        school_list: l.id,
        supplier: p.id,
        ...extra,
      }),
    });
  const view = document.createElement("div");
  view.innerHTML = `<h2>Solicitar cotação</h2><strong>${esc(p.name)}</strong><p>${esc(l.name)} · ${snapshot.length} materiais</p>
 <details><summary>Conferir informações compartilhadas</summary>${snapshot.map((i) => `<article>${i.qty} × ${esc(i.name)}<br>${esc(i.detail)}</article>`).join("")}</details>
 <p>Confira as observações. Não envie dados pessoais. Quem tiver o link poderá responder uma única vez.</p>
 <div id=controls></div><div id=invitation></div><p role=status id=requestStatus></p><div id=responses></div>${button("Fechar", "close", "soft")}`;
  $("form").replaceChildren(view);

  modal.addEventListener("close", () => view.remove(), { once: true });
  view.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault();
  });
  modal.showModal();
  const message = view.querySelector("#requestStatus");
  if (!window.milleboxTest?.portalEnabled) {
    message.textContent =
      "Portal indisponível neste ambiente. A ativação depende da migração 002 e de um endereço público.";
    return;
  }
  if (!session) {
    message.textContent = "Entre na conta administrativa em Configurações.";
    return;
  }
  const controls = view.querySelector("#controls"),
    responses = view.querySelector("#responses"),
    invitation = view.querySelector("#invitation");
  controls.innerHTML =
    field("days", "Validade em dias", 7, "number", "min=1 max=30 required") +
    "<button type=button id=issue>Gerar link exclusivo</button><button type=button class=soft id=check>Atualizar respostas</button>";
  let rows = [],
    currentId;
  function renderRequests() {
    responses.innerHTML =
      rows
        .map((r, j) => {
          const state = r.answered_at
            ? "Respondida"
            : r.revoked_at
              ? "Revogada"
              : Date.parse(r.expires_at) <= Date.now()
                ? "Expirada"
                : "Aberta";
          return `<article><strong>${state}</strong> · criada em ${date(r.created_at)}<p>Vencimento em ${date(r.expires_at)}</p>
 ${state === "Aberta" ? `<button type=button data-revoke="${j}" class=soft>Revogar</button>` : ""}
 ${
   r.answer
     ? `<details><summary>Conferir resposta</summary>${r.answer.map((a, n) => `<p>${r.items[n].qty} × ${esc(r.items[n].name)} · ${a.cents === null ? "Indisponível" : money(a.cents)}<br>${esc(a.brand)} ${esc(a.note)}</p>`).join("")}
 <button type=button data-import="${j}">Aplicar aos itens em branco</button></details>`
     : ""
 }</article>`;
        })
        .join("") || "<p>Nenhuma solicitação para esta lista e fornecedor.</p>";
  }
  async function reload() {
    rows = await api("list");
    renderRequests();
  }
  async function run(fn) {
    if (view.ariaBusy === "true") return;
    view.ariaBusy = "true";
    message.textContent = "Aguarde…";
    try {
      await fn();
      if (message.textContent === "Aguarde…") message.textContent = "";
    } catch {
      message.textContent =
        "Não foi possível confirmar a operação. Atualize as respostas e confira a conexão e a permissão de administrador.";
    } finally {
      view.ariaBusy = "false";
    }
  }
  function apply(r) {
    if (failed || localStorage.getItem(key) !== raw)
      return notify("Confira os dados locais e a outra aba antes de aplicar.");
    const now = materials(l);
    if (
      now.length !== r.items.length ||
      now.some((item, i) =>
        Object.keys(item).some((k) => item[k] !== r.items[i][k]),
      )
    )
      return notify(
        "A lista mudou. Confira a resposta e solicite uma nova cotação.",
      );
    const indexes = l.items
      .map((i, n) => n)
      .filter((n) => {
        const i = l.items[n],
          d = details(i, p);
        return (
          !answered(i, p) &&
          !d.raw &&
          !d.found &&
          !d.note &&
          !d.available &&
          !d.updated
        );
      });
    if (!indexes.length)
      return notify(
        "Todos os itens já foram trabalhados. Nenhum preço alterado.",
      );
    if (
      !confirm(
        `Aplicar ${indexes.length} respostas de ${p.name}? Os demais itens serão preservados.`,
      )
    )
      return;
    for (const n of indexes) {
      const i = l.items[n],
        a = r.answer[n],
        price = a.cents === null ? null : a.cents / 100;
      i.prices[p.id] = price;
      i.entries ??= {};
      i.entries[p.id] = {
        found: a.brand,
        note: a.note,
        request: r.id,
        updated: Date.now(),
      };
      s.history.unshift({
        item: i.id,
        name: i.name,
        list: l.name,
        store: p.id,
        price,
        time: Date.now(),
      });
    }
    save("Resposta aplicada • " + p.name);
    modal.close();
    render();
    if (!failed) notify("Resposta aplicada aos campos em branco.");
  }
  view.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || view.ariaBusy === "true") return;
    if (b.id === "check") return run(reload);
    if (b.id === "issue")
      return run(async () => {
        const days = controls.querySelector("input");
        if (!days.reportValidity()) return;
        if (
          !confirm(
            "Gerar link para " + p.name + " com os materiais conferidos?",
          )
        )
          return;
        const hex = (a) =>
          Array.from(a, (v) => v.toString(16).padStart(2, "0")).join("");
        const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
        const fingerprint = hex(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              new TextEncoder().encode(secret),
            ),
          ),
        );
        const issued = await api("create", {
          materials: snapshot,
          fingerprint,
          days: +days.value,
        });
        currentId = issued.id;
        const link = new URL("./fornecedor.html", location.href);
        link.hash = secret;
        invitation.innerHTML = `<p>Copie agora. O link não será exibido novamente.</p><input aria-label="Link exclusivo" readonly><button type=button id=copyLink>Copiar link</button>`;
        invitation.querySelector("input").value = link.href;
        if (navigator.share)
          invitation.insertAdjacentHTML(
            "beforeend",
            "<button type=button id=shareLink>Compartilhar</button>",
          );
        await reload();
      });
    if (b.id === "copyLink") {
      const input = invitation.querySelector("input");
      input.select();
      return navigator.clipboard
        ?.writeText(input.value)
        .then(() => notify("Link copiado."))
        .catch(() => notify("Copie o texto selecionado."));
    }
    if (b.id === "shareLink")
      return navigator
        .share({
          title: "MilleBox Escolar",
          text: "Por favor, envie sua cotação pelo link exclusivo.",
          url: invitation.querySelector("input").value,
        })
        .catch(() => {});
    if (b.dataset.revoke && confirm("Revogar este link imediatamente?"))
      return run(async () => {
        const id = rows[+b.dataset.revoke].id;
        await api("revoke", { request_id: id });
        if (currentId === id) invitation.replaceChildren();
        await reload();
      });
    if (b.dataset.import) apply(rows[+b.dataset.import]);
  });
  run(reload);
}
