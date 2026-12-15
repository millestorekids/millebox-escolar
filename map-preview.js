// Somente no Preview do mapa. Nunca atribui a revisão remota ao armazenamento.
async function previewMap(trigger) {
  if (!aiOnly || !session || !window.milleboxTest.mapReadOnly) return;
  const owner = session.user.id;
  trigger.disabled = true;
  try {
    await refresh();
    if (owner !== session?.user.id) return;
    const params = new URLSearchParams({
      user_id: "eq." + owner,
      order: "revision.desc",
      limit: "1",
      select:
        "user_id,revision,created_at,lists:payload->lists,suppliers:payload->suppliers",
    });
    const res = await fetch(URLBASE + endpoint + "?" + params, {
      method: "GET",
      headers: headers(),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw Error();
    const [row] = await res.json();
    if (!trigger.isConnected || owner !== session?.user.id) return;
    if (!row) return notify("Nenhuma revisão disponível para essa conta.");
    if (row.user_id !== owner || !Number.isSafeInteger(row.revision))
      throw Error();
    const data = validate({
      ...fresh(),
      lists: row.lists,
      suppliers: row.suppliers,
    });
    const available = data.lists.filter((l) => !l.archived);
    if (!available.length) return notify("Nenhuma lista ativa na nuvem.");
    edit(
      "Conferir mapa da nuvem",
      "<p>Simulação local · alterações descartadas ao fechar · revisão " +
        row.revision +
        " · " +
        esc(
          new Date(row.created_at).toLocaleString("pt-BR", {
            timeZone: "America/Sao_Paulo",
          }),
        ) +
        " (SP)</p>" +
        select("cloudList", "Lista escolar", available) +
        '<div id="cloudReport"></div>',
      () => {},
      "Fechar",
    );
    const input = $("form").elements.cloudList;
    const container = $("cloudReport");
    modal.addEventListener(
      "close",
      () => {
        input.onchange = null;
        container.onchange = null;
        container.replaceChildren();
        input.replaceChildren();
      },
      { once: true },
    );
    const draw = () => {
      if (owner !== session?.user.id) return modal.close();
      data.selected = input.value;
      const report = $("cloudReport"),
        local = s;
      // Contexto de renderização síncrono, sem eventos, persistência ou chamadas assíncronas.
      let html;
      try {
        s = data;
        html = compare(true) + panel("Resultado financeiro", summary());
      } finally {
        s = local;
      }
      report.innerHTML = html;
    };
    container.onchange = (event) => {
      event.stopPropagation();
      const target = event.target;
      if (owner !== session?.user.id) return modal.close();
      if (
        target.matches("[data-win],[data-principal],[data-scenario]") &&
        changeScenario(find(data.lists, input.value), target)
      )
        refreshMap(container, draw, target);
    };
    input.onchange = draw;
    draw();
  } catch {
    notify("Não foi possível consultar o mapa. Confira o login e a conexão.");
  } finally {
    trigger.disabled = false;
  }
}
