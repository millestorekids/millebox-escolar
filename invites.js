// O convite é associado à conta verificada. A mensagem não contém credenciais.
async function mountInvites(area, company) {
  const demo = window.milleboxTest.inviteDemo;
  const box = document.createElement("div");
  area.prepend(box);
  const key = orgRoot() + "invites:" + company;
  async function run(op, p = {}) {
    if (!demo)
      return req("/rest/v1/rpc/mb_invites", {
        method: "POST",
        body: JSON.stringify({ op, params: { company, ...p } }),
      });
    const rows = JSON.parse(localStorage.getItem(key) || "[]").filter(
      (r) => Date.parse(r.expires) > Date.now(),
    );
    if (op === "list") return rows;
    if (op === "create") {
      const email = p.email.trim().toLowerCase();
      if (
        rows.length >= 10 ||
        rows.some((r) => r.email === email) ||
        (await orgCall("team", { id: company })).members.some(
          (m) => m.member === email,
        )
      )
        throw Error();
      rows.push({
        id: uid(),
        email,
        access: p.access,
        expires: new Date(Date.now() + 604800000).toISOString(),
      });
    } else {
      const i = rows.findIndex((r) => r.id === p.id);
      if (i < 0) throw Error();
      const [r] = rows.splice(i, 1);
      if (op === "accept")
        await orgCall("grant", {
          id: company,
          member: r.email,
          access: r.access,
        });
    }
    localStorage.setItem(key, JSON.stringify(rows));
  }
  const btn = (op, title, id = "") =>
    `<button type=button class=soft data-invite="${op}" data-id="${esc(id)}">${title}</button>`;
  async function draw() {
    const rows = await run(company ? "list" : "inbox");
    if (!company && !rows.length) {
      box.replaceChildren();
      return;
    }
    box.innerHTML = company
      ? `<h3>Convites por e-mail</h3><p>${demo ? "Simulação local · use e-mails fictícios. Nenhuma mensagem será enviada." : "Crie o convite e abra a mensagem para enviar pelo seu aplicativo de e-mail."}</p>${btn("create", "Convidar por e-mail")}`
      : "<h3>Convites recebidos</h3><p>Aceite somente empresas conhecidas.</p>";
    for (const r of rows) {
      const mail =
        "mailto:" +
        encodeURIComponent(r.email || "").replace("%40", "@") +
        "?subject=MilleBox%20Escolar&body=" +
        encodeURIComponent(
          "Você recebeu um convite para uma equipe no MilleBox Escolar. Entre com sua conta confirmada neste e-mail e confira a empresa e a permissão antes de aceitar. https://escolar.millestorekids.com.br/equipes.html",
        );
      box.insertAdjacentHTML(
        "beforeend",
        `<article><p><strong>${esc(company ? r.email : r.name)}</strong> · ${orgLabels[r.access]} · Até ${date(r.expires)}</p><div class=bar>${company ? (demo ? btn("simulate", "Simular destinatário", r.id) : `<a href="${esc(mail)}">Abrir e-mail para envio</a>`) + btn("cancel", "Revogar", r.id) : ""}</div></article>`,
      );
      if (!company || demo) {
        const panel = document.createElement("div");
        panel.hidden = !!company;
        panel.innerHTML = `<p>Participar desta equipe como ${orgLabels[r.access]}?</p><div class=bar>${btn("accept", "Aceitar", r.id)}${btn("decline", "Recusar", r.id)}</div>`;
        box.lastElementChild.append(panel);
      }
    }
  }
  box.onclick = async (e) => {
    const b = e.target.closest("[data-invite]");
    if (!b) return;
    const { invite: op, id } = b.dataset;
    if (op === "simulate") {
      b.closest("article").lastElementChild.hidden = false;
      return;
    }
    if (op === "create")
      return edit(
        "Convidar por e-mail",
        field(
          "email",
          "E-mail da conta",
          "",
          "email",
          "required maxlength=254",
        ) +
          select(
            "access",
            "Permissão",
            ["viewer", "editor"].map((id) => ({ id, name: orgLabels[id] })),
          ) +
          "<p>Válido por 7 dias. O editor pode alterar dados da empresa. Após criar, abra Equipe e histórico para consultar o convite.</p>",
        async (p) => {
          try {
            await run(op, p);
          } catch {
            notify(
              "Confira e-mail, acesso existente, convites pendentes e limite da equipe.",
            );
            return false;
          }
        },
        "Criar convite",
      );
    if (
      op !== "accept" &&
      !confirm(
        op === "cancel" ? "Revogar este convite?" : "Recusar este convite?",
      )
    )
      return;
    b.disabled = true;
    try {
      await run(op, { id });
      if (op === "accept") {
        await mountCompanies();
        notify("Convite aceito");
      } else await draw();
    } catch {
      notify("Confira validade, conta e limite da equipe.");
      b.disabled = false;
    }
  };
  try {
    await draw();
  } catch {
    box.textContent =
      "Convites indisponíveis. Confira a conexão e a confirmação do e-mail.";
  }
}
