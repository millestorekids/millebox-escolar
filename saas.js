// Preview isolado. A empresa ativa pertence à aba e à conta autenticada.
let tenant = null;
const orgOnline = window.milleboxTest.saasCloud;
const orgRoot = () =>
  "mb40:" + (orgOnline ? "pilot" : "demo") + ":" + session.user.id + ":";
const orgKey = (id) => orgRoot() + "data:" + id;
async function orgCall(op, params = {}) {
  if (orgOnline)
    return req("/rest/v1/rpc/mb_workspace", {
      method: "POST",
      body: JSON.stringify({ op, params }),
    });
  const storeKey = orgRoot() + "directory";
  const rows = JSON.parse(localStorage.getItem(storeKey) || "[]");
  if (op === "list")
    return rows.map((r) => {
      const d = JSON.parse(localStorage.getItem(orgKey(r.id)))?.data || fresh();
      return {
        ...r,
        lists: d.lists.length,
        suppliers: d.suppliers.length,
        deals: d.deals.length,
      };
    });
  let row = find(rows, params.id);
  if (op === "create") {
    if (rows.length >= 5) throw Error();
    row = { id: uid(), role: "owner", events: [], members: [] };
    rows.push(row);
  }
  if (!row) throw Error();
  if (op === "read" || op === "team") return row;
  if (["create", "rename"].includes(op)) {
    const name = params.name.trim();
    if (
      !name ||
      rows.some((r) => r !== row && r.name.toLowerCase() === name.toLowerCase())
    )
      throw Error();
    row.name = name;
  } else {
    row.members = row.members.filter((m) => m.member !== params.member);
    if (op === "grant") {
      if (row.members.length >= 10) throw Error();
      row.members.push({ member: params.member, access: params.access });
    }
  }
  row.events.unshift({
    stamp: Date.now(),
    action: op === "grant" ? "grant_" + params.access : op,
    target: params.member,
  });
  row.events.length = Math.min(row.events.length, 30);
  localStorage.setItem(storeKey, JSON.stringify(rows));
  return row;
}
async function prepareWorkspace() {
  const owner = session.user.id;
  const current = orgRoot() + "current";
  const id = sessionStorage.getItem(current);
  tenant = null;
  if (id) {
    try {
      const row = await orgCall("read", { id });
      tenant = {
        id,
        name: row.name,
        revision: row.revision,
        payload: row.payload,
      };
    } catch {
      sessionStorage.removeItem(current);
      notify("Não foi possível abrir a empresa. Confira seu acesso.");
    }
  }
  key = orgKey(tenant?.id || "personal");
  ({ raw, box } = loadLocal());
  if (box.owner && box.owner !== owner) throw Error();
  if (
    orgOnline &&
    tenant &&
    (!raw || (!box.pending && box.revision <= tenant.revision))
  ) {
    box.data = validate(tenant.payload || fresh());
    box.revision = tenant.revision;
    box.pending = false;
  }
  s = box.data;
  box.owner = owner;
  conflict = null;
  cloud = "";
  if (!persist()) throw Error();
}
const orgLabels = {
  owner: "Proprietário",
  editor: "Editor",
  viewer: "Somente indicadores",
  create: "Empresa criada",
  rename: "Nome alterado",
  grant_editor: "Editor definido",
  grant_viewer: "Leitura de indicadores",
  remove: "Acesso removido",
  publish: "Revisão publicada",
};
async function mountCompanies() {
  const root = $("companies");
  const btn = (action, text, id = "", cls = "soft") =>
    `<button type=button class="${cls}" data-org="${action}" data-id="${esc(id)}">${text}</button>`;
  const warning =
    "Operação recusada. Confira acesso, conexão, nome único e limites do piloto.";
  root.style.overflowWrap = "anywhere";
  try {
    const permissions = orgOnline
      ? await orgCall("capabilities")
      : { version: 10, create: true };
    if (permissions.version !== 10) throw Error();
    const rows = await orgCall("list");
    if (!root.isConnected) return;
    root.innerHTML =
      panel(
        orgOnline ? "Empresas compartilhadas" : "Simulação neste navegador",
        `<p>${orgOnline ? "Abra uma empresa para trabalhar. Publique as revisões nesta tela. Arquivos e fotos permanecem locais. Compartilhe somente com pessoas autorizadas. Seu UUID para receber acesso é " + esc(session.user.id) : "Use dados fictícios. Empresas e equipe ficam neste dispositivo. Os perfis simulados não concedem acesso real."}</p>
 <p>Agora em <strong>${esc(tenant?.name || "Rascunho pessoal")}</strong></p>
 <div class=bar>${!permissions.create ? "A criação de empresas é reservada aos gestores." : rows.filter((r) => r.role === "owner").length < 5 ? btn("create", "＋ Nova empresa", "", "") : "Limite de 5 empresas"}${tenant ? btn("open", "Rascunho pessoal") : ""}</div>`,
      ) +
      rows
        .map((r) => {
          const current = tenant?.id === r.id;
          const stale =
            current && orgOnline && box.pending && box.revision !== r.revision;
          return panel(
            esc(r.name) + (current ? " · Ativa" : ""),
            `<p>${orgLabels[r.role]}${orgOnline ? " · Revisão " + r.revision : ""}</p>
 <p>${r.lists} listas · ${r.suppliers} fornecedores · ${r.deals} registros comerciais</p>
 ${stale ? "<p>Conflito de revisões. Preserve seu backup local antes de conciliar.</p>" : ""}
 <div class=bar>
 ${r.role === "viewer" ? "" : current ? button("Painel", "go:0") : btn("open", "Abrir empresa", r.id, "")}
 ${current && orgOnline && !stale ? (box.pending ? btn("publish", "Publicar revisão", r.id) : box.revision !== r.revision ? btn("open", "Atualizar", r.id) : "") : ""}
 ${r.role === "owner" ? btn("team", "Equipe e histórico", r.id) + btn("rename", "Renomear", r.id) : ""}</div><div id="team-${esc(r.id)}"></div>`,
          );
        })
        .join("");
    root.onclick = async (e) => {
      const b = e.target.closest("[data-org]");
      if (!b || b.disabled) return;
      const { org: op, id } = b.dataset;
      const update = async (attrs) => {
        try {
          if (attrs.member !== undefined) {
            attrs.member = attrs.member.trim();
            if (!attrs.member) throw Error();
          }
          await orgCall(op, { id, ...attrs });
          if (id && tenant?.id === id && attrs.name)
            tenant.name = attrs.name.trim();
        } catch {
          notify(warning);
          return false;
        }
      };
      b.disabled = true;
      try {
        if (op === "open") {
          if (failed || localStorage.getItem(key) !== raw)
            return notify("Preserve um backup antes de trocar de empresa.");
          sessionStorage.setItem(orgRoot() + "current", id);
          location.reload();
          return;
        }
        if (op === "publish") {
          if (!orgOnline || !tenant || tenant.id !== id || key !== orgKey(id))
            throw Error();
          if (
            !confirm(
              "Publicar todos os registros desta empresa para os editores autorizados?",
            )
          )
            return;
          const snapshot = raw;
          if (failed || snapshot !== localStorage.getItem(key)) throw Error();
          const result = await orgCall(op, {
            id,
            revision: box.revision,
            payload: validate(s),
          });
          if (raw !== snapshot || localStorage.getItem(key) !== snapshot)
            throw Error();
          box.revision = result.revision;
          box.pending = false;
          persist();
          render();
          return;
        }
        if (op === "team") {
          const area = $("team-" + id);
          if (area.innerHTML) {
            area.innerHTML = "";
            return;
          }
          const t = await orgCall("team", { id });
          area.innerHTML =
            "<h3>Equipe · até 10 pessoas</h3>" +
            btn("grant", "Adicionar ou alterar acesso", id) +
            t.members
              .map(
                (m) =>
                  `<p>${esc(m.member)} · ${orgLabels[m.access]} <button type=button data-org=remove data-id="${esc(id)}" data-member="${esc(m.member)}" class=soft>Remover</button></p>`,
              )
              .join("") +
            "<h3>Últimas ações</h3>" +
            t.events
              .map(
                (ev) =>
                  `<p>${date(ev.stamp)} · ${orgLabels[ev.action]} ${esc(ev.target)}<br><small>${esc(ev.actor)}</small></p>`,
              )
              .join("");
          return;
        }
        if (op === "remove") {
          if (
            confirm("Remover acesso de " + b.dataset.member + "?") &&
            (await update({ member: b.dataset.member })) !== false
          )
            render();
          return;
        }
        if (op === "grant")
          return edit(
            "Acesso à empresa",
            field(
              "member",
              orgOnline ? "UUID da conta existente" : "Nome fictício",
              "",
              "text",
              "required maxlength=80",
            ) +
              select(
                "access",
                "Permissão",
                ["viewer", "editor"].map((id) => ({ id, name: orgLabels[id] })),
              ) +
              "<p>O editor pode ler e publicar registros. A leitura de indicadores mostra apenas contagens.</p>",
            update,
          );
        edit(
          op === "create" ? "Nova empresa" : "Renomear empresa",
          field(
            "name",
            "Nome da empresa",
            find(rows, id)?.name || "",
            "text",
            "required maxlength=80",
          ),
          update,
        );
      } catch {
        notify(warning);
      } finally {
        b.disabled = false;
      }
    };
  } catch {
    root.textContent = orgOnline
      ? "Serviço multiempresa indisponível. Confira a migração 010 e a conexão. A operação principal continua separada."
      : warning;
  }
}
