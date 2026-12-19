// Preview isolado. A empresa ativa pertence à aba e à conta autenticada.
let tenant = null;
const orgAuto =
  !!window.milleboxTest.orgAuto && !!window.milleboxTest.saasCloud;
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
  if (orgAuto) stopOrgSync();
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
    if (orgAuto) delete box.data.orgWriteId;
    box.revision = tenant.revision;
    box.pending = false;
    if (orgAuto) box.lastSync = Date.now();
  }
  s = box.data;
  box.owner = owner;
  conflict = null;
  cloud = "";
  if (orgAuto && tenant && !box.pending) box.orgAutoReady = true;
  if (!persist()) throw Error();
  if (orgAuto && tenant) startOrgSync();
}
const orgLabels = {
  invite_create:"Convite criado", invite_accept:"Convite aceito", invite_decline:"Convite recusado", invite_cancel:"Convite revogado",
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
        `<p>${orgOnline ? (orgAuto ? "Ao abrir uma empresa, as alterações salvas serão enviadas automaticamente. " : "Abra uma empresa para trabalhar. Publique as revisões nesta tela. ") + "Arquivos e fotos permanecem locais. Compartilhe somente com pessoas autorizadas. Seu UUID para receber acesso é " + esc(session.user.id) : "Use dados fictícios. Empresas e equipe ficam neste dispositivo. Os perfis simulados não concedem acesso real."}</p>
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
 ${current && orgAuto ? btn("check", "Verificar agora", r.id) : current && orgOnline && !stale ? (box.pending ? btn("publish", "Publicar revisão", r.id) : box.revision !== r.revision ? btn("open", "Atualizar", r.id) : "") : ""}
 ${r.role === "owner" ? btn("team", "Equipe e histórico", r.id) + btn("rename", "Renomear", r.id) : ""}</div><div id="team-${esc(r.id)}"></div>`,
          );
        })
        .join("");
    if(window.milleboxTest.teamInvites && orgOnline) void mountInvites(root);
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
        if (op === "check" && orgAuto)
          return orgIssue ? orgInfo() : await syncOrg();
        if (op === "open") {
          if (orgAuto && tenant && box.pending && !orgIssue) {
            await syncOrg();
            if (box.pending)
              return notify(
                "Alterações pendentes. Confira o estado da sincronização.",
              );
          }
          if (failed || localStorage.getItem(key) !== raw)
            return notify("Preserve um backup antes de trocar de empresa.");
          sessionStorage.setItem(orgRoot() + "current", id);
          location.reload();
          return;
        }
        if (!orgAuto && op === "publish") {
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
          if(window.milleboxTest.teamInvites) void mountInvites(area,id);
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

// A revisão pertence a uma única empresa. Apenas uma requisição de sincronização por vez.
let orgRun = null,
  orgIssue = null;
function stopOrgSync() {
  clearTimeout(orgRun?.timer);
  orgRun = null;
  orgIssue = null;
}
function startOrgSync() {
  orgRun = { tenant, key, owner: session.user.id, retries: 0 };
  queueOrg(50);
}
function orgActive(run) {
  return (
    !!run &&
    orgRun === run &&
    run.tenant === tenant &&
    key === run.key &&
    session?.user.id === run.owner
  );
}
function queueOrg(ms = 750) {
  const run = orgRun;
  if (!orgActive(run) || orgIssue) return;
  clearTimeout(run.timer);
  if (box.pending) {
    run.dirtySince ||= Date.now();
    ms = Math.min(ms, Math.max(0, 4000 - (Date.now() - run.dirtySince)));
  }
  run.timer = setTimeout(syncOrg, ms);
}
function orgStatus() {
  if (orgIssue) return orgIssue.message;
  if (!navigator.onLine)
    return box.pending
      ? "Sem conexão · salvo neste dispositivo"
      : "Sem conexão";
  if (orgRun?.error) return orgRun.error;
  if (orgRun?.sending) return "Enviando alterações…";
  return box.pending
    ? "Aguardando envio automático"
    : "Empresa · revisão " + box.revision;
}
function orgBanner() {
  const el = $("orgMessage");
  if (!el) return;
  el.hidden = !orgIssue;
  if (orgIssue) {
    el.innerHTML =
      "<strong>" +
      esc(orgIssue.message) +
      "</strong> <button type=button class=soft>Conferir versões</button>";
    el.querySelector("button").onclick = orgInfo;
  }
}
function orgInfo() {
  const issue = orgIssue,
    run = orgRun;
  if (!orgActive(run) || modal.open) return;
  const remote = issue?.remote;
  const describe = (data) =>
    data.lists.length +
    " listas · " +
    data.suppliers.length +
    " fornecedores · " +
    data.deals.length +
    " registros comerciais";
  const actions = remote
    ? `<p>Nuvem · revisão ${remote.revision} · ${describe(remote.payload)}</p>
 <button type=button id=orgCloudCopy class=soft>Baixar nuvem</button>
 <p>Compare as versões antes de escolher. Uma cópia local da versão substituída ficará em Configurações.</p>
 <button type=button id=orgPull>Usar nuvem</button> <button type=button id=orgPush class=danger>Usar local para toda a equipe</button>`
    : "";
  edit(
    "Sincronização · " + esc(tenant.name),
    `<p>${esc(orgStatus())}</p>
 <p>Neste dispositivo · revisão ${box.revision} · ${describe(s)}</p>
 <button type=button id=orgLocalCopy class=soft>Baixar local</button>${actions}
 <p>Arquivos e fotos ficam no dispositivo. O rascunho pessoal não é compartilhado.</p>`,
    () => {},
    "Fechar",
  );
  $("orgLocalCopy").onclick = () => backup();
  if (!remote) return;
  $("orgCloudCopy").onclick = () => backup(remote.payload);
  const resolve = async (keep) => {
    if (
      !confirm(
        keep
          ? "Substituir os registros da empresa inteira pela versão deste dispositivo?"
          : "Substituir os registros locais pelos da nuvem?",
      )
    )
      return;
    const before = raw;
    try {
      const current = await orgCall("read", { id: tenant.id });
      if (
        !orgActive(run) ||
        orgIssue !== issue ||
        raw !== before ||
        localStorage.getItem(key) !== before ||
        failed
      )
        throw Error();
      if (current.revision !== remote.revision) {
        modal.close();
        orgIssue = null;
        queueOrg(0);
        return notify("A revisão mudou. Compare novamente.");
      }
      localStorage.setItem(
        key + ":copia:" + Date.now(),
        JSON.stringify(keep ? remote.payload : s),
      );
      box.revision = current.revision;
      delete box.orgSending;
      box.orgAutoReady = true;
      box.pending = keep;
      if (!keep) {
        s = box.data = validate(current.payload || fresh());
        delete s.orgWriteId;
        box.lastSync = Date.now();
      }
      box.token = uid();
      orgIssue = null;
      if (!persist()) throw Error();
      modal.close();
      render();
      queueOrg(0);
    } catch {
      notify(
        "Não foi possível conciliar. Confira a conexão e o armazenamento.",
      );
    }
  };
  $("orgPull").onclick = () => resolve(false);
  $("orgPush").onclick = () => resolve(true);
}
async function syncOrg() {
  const run = orgRun;
  if (!orgActive(run) || orgIssue || failed || box.damaged) return;
  if (run.job) return run.job;
  clearTimeout(run.timer);
  if (!navigator.onLine || (document.hidden && !box.pending)) {
    status();
    return;
  }
  const id = tenant.id;
  const safe = () => {
    if (!orgActive(run) || failed) return false;
    if (localStorage.getItem(key) !== raw) {
      orgIssue = {
        message:
          "Outra aba alterou esta empresa. Preserve seu backup e recarregue.",
      };
      return false;
    }
    return true;
  };
  const check = async () => {
    if (!safe()) return;
    const rows = await orgCall("list");
    if (!safe()) return;
    const row = find(rows, id);
    if (!row || !["editor", "owner"].includes(row.role)) {
      sessionStorage.removeItem(orgRoot() + "current");
      stopOrgSync();
      location.reload();
      return;
    }
    let redraw = tenant.name !== row.name;
    tenant.name = row.name;
    if (row.revision !== box.revision || (box.pending && !box.orgAutoReady)) {
      const remote = await orgCall("read", { id });
      if (!safe()) return;
      const marker = remote.payload?.orgWriteId;
      const payload = validate(remote.payload || fresh());
      remote.payload = payload;
      delete payload.orgWriteId;
      if (
        box.pending &&
        marker &&
        marker === box.orgSending &&
        remote.revision === box.revision + 1
      ) {
        box.pending = box.token !== marker;
      } else if (box.pending || remote.revision < box.revision) {
        orgIssue = { message: box.orgAutoReady ? "Conflito de revisões · envio pausado" : "Revisão manual pendente · confira antes de enviar", remote };
        return;
      } else {
        if (
          modal.open ||
          (document.activeElement?.matches(
            "input,textarea,select,[contenteditable=true]",
          ) &&
            !document.activeElement.dataset.autoFocus)
        ) {
          run.error = "Nova revisão · termine a edição para atualizar";
          return;
        }
        s = box.data = payload;
        box.token = uid();
        redraw = true;
      }
      box.revision = remote.revision;
      delete box.orgSending;
      box.lastSync = Date.now();
      if (!persist()) return;
    }
    if (box.pending) {
      const token = box.token;
      const payload = { ...validate(s), orgWriteId: token };
      box.orgSending = token;
      run.sending = true;
      run.dirtySince = 0;
      if (!persist()) return;
      const ack = await orgCall("publish", {
        id,
        revision: box.revision,
        payload,
      });
      if (!safe() || ack.id !== id || ack.revision !== box.revision + 1)
        throw Error();
      box.revision = ack.revision;
      box.pending = box.token !== token;
      box.lastSync = Date.now();
      delete box.orgSending;
      if (!persist()) return;
    }
    run.error = "";
    run.retries = 0;
    if ((redraw || (page === 16 && run.sending)) && !modal.open) render();
  };
  run.job = check()
    .catch((e) => {
      run.retries++;
      run.error = box.pending
        ? "Salvo localmente · nova tentativa automática"
        : "Falha de conexão · nova tentativa automática";
      if (e.message === "HTTP 400" || e.message === "HTTP 413")
        run.error = "Envio recusado · confira os registros e o limite de 4 MB";
    })
    .finally(() => {
      if (!orgActive(run)) return;
      run.job = null;
      run.sending = false;
      status();
      if (!orgIssue && !failed) {
        const delay = run.retries
          ? Math.min(60000, 2000 * 2 ** Math.min(5, run.retries - 1))
          : box.pending
            ? 750
            : 10000;
        run.timer = setTimeout(syncOrg, delay);
      }
    });
  return run.job;
}
if (orgAuto) {
  addEventListener("online", syncOrg);
  addEventListener("focus", syncOrg);
  document.addEventListener("visibilitychange", syncOrg);
  document.addEventListener("close", () => queueOrg(100), true);
  document.addEventListener("focusout", () => {
    if (orgRun?.error) queueOrg(250);
  });
}
