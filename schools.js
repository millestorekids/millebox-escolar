// Preview sem banco: o convite e a resposta ficam neste perfil de navegador.
async function schoolAdmin(op, sid, params = {}) {
  const owner = session?.user.id;
  if (!owner) throw Error();
  const pilot = window.milleboxTest.schoolPilot;
  if (!aiOnly || pilot) {
    if (pilot) sid = "pilot31_" + sid;
    if (!window.milleboxTest.schoolsEnabled) throw Error();
    const data = await req("/rest/v1/rpc/mb_school_admin", {
      method: "POST",
      body: JSON.stringify({ op, sid, params }),
    });
    if (session?.user.id !== owner) throw Error();
    return data;
  }
  if (window.milleboxTest.saasPreview) sid = (tenant?.id || "personal") + ":" + sid;
  const key = "mb31:" + (params.fingerprint || params.id);
  if (op === "create") {
    localStorage.setItem(
      key,
      JSON.stringify({
        owner,
        sid,
        id: params.fingerprint,
        title: params.title,
        expires: new Date(Date.now() + 604800000).toISOString(),
      }),
    );
  } else if (op === "revoke") {
    await navigator.locks.request(key, () => {
      const row = JSON.parse(localStorage.getItem(key));
      if (row.owner === owner && row.sid === sid && !row.submission)
        localStorage.removeItem(key);
    });
  } else
    return Object.keys(localStorage)
      .filter((k) => k.startsWith("mb31:"))
      .map((k) => JSON.parse(localStorage.getItem(k)))
      .filter((r) => r?.owner === owner && r.sid === sid)
      .sort((a, b) => b.expires.localeCompare(a.expires));
}
let schoolPanelRequest = 0;
async function schoolPanel(sid) {
  const school = find(s.schools, sid);
  if (!school || school.state === "Inativa" || !session) return;
  const request = ++schoolPanelRequest;
  const originPage = page;
  const previousDialog = $("form").firstElementChild;
  const wasOpen = modal.open;
  const invites = await schoolAdmin("list", sid);
  // Uma consulta antiga não deve substituir a escola ou o diálogo atual.
  if (
    request !== schoolPanelRequest ||
    page !== originPage ||
    modal.open !== wasOpen ||
    $("form").firstElementChild !== previousDialog ||
    find(s.schools, sid) !== school ||
    school.state === "Inativa" ||
    !session
  ) return;
  const pending = invites.filter(
    (r) => r.submission && !s.lists.some((l) => l.schoolInvite === r.id),
  );
  edit(
    "Portal das Escolas",
    "<h3>" +
      esc(school.name) +
      "</h3>" +
      (window.milleboxTest.schoolPilot
        ? "<p>Homologação integrada • convites reais no Supabase. A importação fica neste navegador. Use somente dados de teste.</p>"
        : aiOnly
        ? "<p>Homologação local • abra o link em outra aba deste navegador. Use dados de teste. Não envie a terceiros.</p>"
        : "<p>Compartilhe apenas com a escola. Quem tiver o link poderá enviar uma lista.</p>") +
      '<p>Um envio por convite • válido por 7 dias</p><button type="button" id="schoolCreate">Gerar convite</button><div id="schoolLink"></div>' +
      "<h3>Para revisar · " +
      pending.length +
      "</h3>" +
      invites
        .map((r, n) => {
          const doc = r.submission;
          const label =
            "Validade " +
            esc(
              new Date(r.expires).toLocaleString("pt-BR", {
                timeZone: "America/Sao_Paulo",
              }),
            );
          if (!doc)
            return (
              "<p>" +
              label +
              " · " +
              (r.revoked
                ? "Revogado"
                : Date.parse(r.expires) <= Date.now()
                  ? "Expirado"
                  : '<button type="button" class="soft" data-revoke="' +
                    n +
                    '">Revogar</button>') +
              "</p>"
            );
          const linked = s.lists.some((l) => l.schoolInvite === r.id);
          return (
            "<details><summary>" +
            esc(
              [
                doc.grade,
                doc.group,
                doc.year,
                doc.items.length + " materiais",
                linked ? "Importada" : "Aguardando revisão",
              ]
                .filter(Boolean)
                .join(" · "),
            ) +
            "</summary>" +
            doc.items
              .map((i) => "<p>" + esc(i.qty) + " × " + esc(i.name) + "</p>")
              .join("") +
            (linked
              ? ""
              : '<button type="button" data-approve="' +
                n +
                '">Importar como nova lista</button>') +
            "</details>"
          );
        })
        .join(""),
    () => {},
    "Fechar",
  );
  // O diálogo é reutilizado quando o gestor troca de escola.
  const link = $("schoolLink");
  const valid = () =>
    session && find(s.schools, sid) === school && modal.open && link.isConnected;
  $("schoolCreate").onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const { secret, fingerprint } = await makeToken();
      if (!valid()) return;
      await schoolAdmin("create", sid, {
        title: school.name.trim().slice(0, 160),
        fingerprint,
      });
      if (!valid()) return;
      const url = location.origin + "/escola.html#" + secret;
      link.innerHTML =
        '<p>Copie agora. O link não será exibido novamente.</p><input readonly aria-label="Convite" value="' +
        esc(url) +
        '"><button type="button" id="copySchool">Copiar link</button> <a target="_blank" rel="noopener noreferrer" href="' +
        esc(url) +
        '">Abrir convite</a><p>Feche e reabra o portal para conferir respostas ou revogar.</p>';
      $("copySchool").onclick = async () => {
        try {
          await navigator.clipboard.writeText(url);
          notify("Link copiado");
        } catch {
          if (valid()) link.querySelector("input").select();
        }
      };
    } catch {
      notify("Não foi possível gerar o convite.");
      b.disabled = false;
    }
  };
  $("form")
    .querySelectorAll("[data-revoke]")
    .forEach(
      (b) =>
        (b.onclick = async () => {
          if (!valid() || !confirm("Revogar o convite pendente?")) return;
          try {
            await schoolAdmin("revoke", sid, {
              id: invites[b.dataset.revoke].id,
            });
            if (valid()) await schoolPanel(sid);
          } catch {
            notify("Confira a conexão e reabra o portal.");
          }
        }),
    );
  $("form")
    .querySelectorAll("[data-approve]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          const row = invites[b.dataset.approve],
            d = row.submission;
          if (
            !valid() ||
            failed ||
            conflict ||
            s.lists.some((l) => l.schoolInvite === row.id)
          )
            return notify("Confira a sincronização e reabra o portal.");
          const name = [school.name, d.grade, d.group, d.year]
            .filter(Boolean)
            .join(" · ");
          const duplicate = s.lists.some(
            (l) =>
              l.school === sid &&
              l.grade === d.grade &&
              l.year === d.year &&
              l.group === d.group,
          );
          if (
            !confirm(
              (duplicate ? "Já há uma lista para essa turma. " : "") +
                "Criar nova lista sem substituir nenhuma existente?",
            )
          )
            return;
          const l = {
            ...newList(),
            name,
            school: sid,
            schoolInvite: row.id,
            grade: d.grade,
            year: d.year,
            group: d.group,
            state: "Rascunho",
            items: d.items.map((i) => ({
              id: uid(),
              qty: i.qty,
              name: i.name,
              prices: {},
            })),
          };
          try {
            validate(structuredClone({ ...s, lists: [l, ...s.lists] }));
          } catch {
            return notify("Lista inválida. Confira os materiais.");
          }
          s.lists.unshift(l);
          s.selected = l.id;
          save("Lista recebida da escola • " + name);
          modal.close();
          go(1);
        }),
    );
}
