// Não passar caminhos arbitrários ao cliente. O Preview só lê a revisão mais recente
// do próprio usuário e as fotos que ele selecionar, sem ativar a sincronização.
function shopReadAllowed(owner) {
  return (
    aiOnly &&
    window.milleboxTest.shopReadOnly === true &&
    !!owner &&
    owner === session?.user?.id &&
    owner === box.owner
  );
}
async function shopRead(owner, photo) {
  if (!shopReadAllowed(owner)) throw Error();
  await refresh();
  if (!shopReadAllowed(owner)) throw Error();
  const params = new URLSearchParams({
    user_id: "eq." + owner,
    select:
      "user_id,revision,created_at,lists:payload->lists,schools:payload->schools,suppliers:payload->suppliers",
    order: "revision.desc",
    limit: "1",
  });
  if (photo !== undefined && !/^[a-f0-9-]{36}$/.test(photo)) throw Error();
  const path =
    photo === undefined
      ? endpoint + "?" + params
      : "/storage/v1/object/authenticated/mb-products/" +
        encodeURIComponent(owner) +
        "/" +
        photo +
        ".jpg";
  const r = await fetch(URLBASE + path, {
    method: "GET",
    headers: headers(),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok || !shopReadAllowed(owner)) throw Error();
  return photo === undefined ? r.json() : r.blob();
}
async function shopFromCloud(b) {
  const owner = session?.user.id;
  b.disabled = true;
  const status = $("cloudShopStatus");
  status.textContent = "Consultando a última revisão…";
  try {
    const [row] = await shopRead(owner);
    if (!b.isConnected || !modal.open || !shopReadAllowed(owner)) return;
    if (!row) {
      status.textContent =
        "Nenhuma revisão nesta conta. Confira o login e a sincronização no app oficial.";
      return;
    }
    if (row.user_id !== owner || !Number.isSafeInteger(row.revision))
      throw Error();
    const data = validate({
      ...fresh(),
      lists: row.lists,
      schools: row.schools,
      suppliers: row.suppliers,
    });
    const lists = data.lists.filter((l) => !l.archived && l.items.length);
    if (!lists.length) {
      status.textContent = "Nenhuma lista ativa com materiais nesta revisão.";
      return;
    }
    const stamp = new Date(row.created_at).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    });
    edit(
      "Listas da nuvem",
      "<p>Somente leitura · revisão " +
        row.revision +
        " · " +
        esc(stamp) +
        " (SP)</p>" +
        select(
          "source",
          "Lista para o kit",
          lists.map((l) => ({
            id: l.id,
            name: l.name + " · " + l.items.length + " materiais",
          })),
        ) +
        "<p>Os testes ficam neste navegador. Para atualizar os preços, consulte a nuvem outra vez. Fechar sem montar um kit mantém a vitrine como está.</p>",
      (v) => {
        if (!shopReadAllowed(owner)) return false;
        const source = find(lists, v.source);
        if (!source) return false;
        publishKit({ source, data, owner, revision: row.revision });
        return false;
      },
      "Preparar kit de teste",
    );
  } catch {
    status.textContent =
      "Falha na leitura. Confira a conexão, a conta e a sessão. Nenhum dado foi substituído.";
  } finally {
    b.disabled = false;
  }
}

function shopScope() {
  const key = "shopScope:" + session.user.id + (window.milleboxTest.saasPreview ? ":"+(tenant?.id||"personal") : "");
  if (!localStorage.getItem(key)) localStorage.setItem(key, uid());
  return localStorage.getItem(key);
}
async function shopAdmin(op, doc = {}) {
  const owner = session?.user.id;
  if (!owner || (!aiOnly && !window.milleboxTest.shopEnabled)) throw Error();
  const data = aiOnly
    ? await shopLocal(shopScope(), op, doc)
    : await req("/rest/v1/rpc/mb_shop_admin", {
        method: "POST",
        body: JSON.stringify({ op, doc }),
      });
  if (session?.user.id !== owner) throw Error();
  return data;
}
async function shopPanel() {
  const { kits, requests } = await shopAdmin("list");
  const url = location.origin + "/loja" + (aiOnly ? "#" + shopScope() : "");
  const waiting = requests.filter(
    (x) => !s.deals.some((d) => d.shopRequest === x.id),
  );
  edit(
    "Loja virtual",
    (shopReadAllowed(session?.user.id)
      ? "<p>Supabase em leitura • kits e pedidos só neste navegador. Use dados fictícios no checkout. Não compartilhe o link.</p>" +
        button("Usar lista da nuvem", "cloudShop") +
        '<p id="cloudShopStatus" role="status"></p>'
      : aiOnly
        ? "<p>Preview local • use dados fictícios e abra a vitrine neste navegador. Não compartilhe o link.</p>"
        : "") +
      (list()
        ? "<p>Lista selecionada • " +
          esc(list().name) +
          "</p>" +
          button("Preparar kit", "publishKit")
        : shopReadAllowed(session?.user.id)
          ? ""
          : "<p>Cadastre uma lista com preços para começar.</p>") +
      "<h3>Vitrine · " +
      kits.length +
      '</h3><p><a id="storefront" href="' +
      esc(url) +
      '" target="_blank" rel="noopener">Abrir loja ↗</a></p>' +
      kits
        .map(
          (k, n) =>
            "<p>" +
            esc(k.title) +
            ' <button class="soft" type="button" data-pause="' +
            n +
            '">Pausar</button></p>',
        )
        .join("") +
      "<h3>Solicitações para revisar · " +
      waiting.length +
      "</h3><p>Reabra este painel para atualizar. Confira disponibilidade, fretes e custos antes de aceitar.</p>" +
      waiting
        .map(
          (r, n) =>
            "<details><summary>" +
            esc(r.title) +
            " · " +
            money(r.total) +
            "</summary><p>" +
            esc(
              [r.adult, r.phone, r.student, r.mode, r.id.slice(0, 8)].join(
                " · ",
              ),
            ) +
            "</p>" +
            r.lines
              .map(
                (l) =>
                  "<p>" +
                  esc(l.qty + " × " + l.name + " · " + l.store) +
                  " · " +
                  money(l.unitSale) +
                  " cada</p>",
              )
              .join("") +
            '<button type="button" data-accept="' +
            n +
            '">Criar pedido</button></details>',
        )
        .join(""),
    () => {},
    "Fechar",
  );
  $("form")
    .querySelectorAll("[data-pause]")
    .forEach(
      (b) =>
        (b.onclick = async () => {
          if (!confirm("Retirar este kit da vitrine?")) return;
          try {
            await shopAdmin("pause", {
              revision: kits[b.dataset.pause].revision,
            });
            await shopPanel();
          } catch {
            notify("Reabra a loja para conferir a publicação.");
          }
        }),
    );
  $("form")
    .querySelectorAll("[data-accept]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          const r = waiting[b.dataset.accept];
          if (failed || conflict || s.deals.some((d) => d.shopRequest === r.id))
            return notify("Confira o pedido e a sincronização.");
          if (
            !confirm(
              "Criar pedido aguardando pagamento de " + money(r.total) + "?",
            )
          )
            return;
          const client = { id: uid(), name: r.adult, whatsapp: r.phone };
          const deal = {
            id: uid(),
            name: r.title,
            student: r.student,
            shopRequest: r.id,
            shopMode: r.mode,
            client: client.id,
            list: r.list,
            lines: r.lines,
            sale: r.total,
            cost: r.lines.reduce((a, x) => a + x.cost, 0),
            time: Date.now(),
            state: stages[2],
          };
          try {
            validate(
              structuredClone({
                ...s,
                clients: [...s.clients, client],
                deals: [deal, ...s.deals],
              }),
            );
          } catch {
            return notify("Confira os dados da solicitação.");
          }
          s.clients.push(client);
          s.deals.unshift(deal);
          save("Pedido da loja • " + r.title);
          modal.close();
          go(7);
        }),
    );
}
function publishKit(snapshot) {
  const l = snapshot?.source || list(),
    token = box.token;
  if (!l) return;
  const source = snapshot?.data || s;
  const suppliers = source.suppliers.filter((p) => p.state !== "Inativo");
  const vendors = comparisonStores(l, suppliers);
  const rows = l.items.map((i) => {
    const row = variantItem(i, vendors, l);
    const eligible = offers(row, vendors);
    const pinned = l.budgetStore || i.winner;
    const p = pinned ? find(eligible, pinned) : eligible[0];
    if (!p) return [];
    if (row.options) {
      const chosen = row.options[p.id];
      if (!chosen) return [];
      const variantsHere = budgetVariants(i, vendors, l)
        .filter(v => !l.budgetStore || variantStore(v) === l.budgetStore)
        .sort((a,b) => Number(b.id === chosen.id) - Number(a.id === chosen.id) || a.cost - b.cost);
      return variantsHere.map((v) => {
        const id = variantStore(v);
        return {
          label: labelOption(v),
          cost: v.cost,
          id,
          store: find(vendors, id)?.name || "Conferir",
          photo: v.photos?.[0] || i.photos?.[0],
        };
      });
    }
    const info = details(i, p);
    return [
      {
        label:
          [info.found || info.brand || i.brand, i.model, i.color]
            .filter(Boolean)
            .join(" · ") || "Padrão",
        cost: cents(i.prices[p.id]),
        id: p.id,
        store: p.name,
        photo: i.photos?.[0],
      },
    ];
  });
  const school = find(source.schools, l.school)?.name || "";
  const input = (key, title, val) =>
    field(key, title, val || "", "text", 'required maxlength="100"');
  edit(
    snapshot
      ? "Kit local • revisão " + snapshot.revision
      : "Preparar kit para a loja",
    "<p>Confira os dados públicos. Use apenas descrições e fotos autorizadas. Kits sem todos os materiais devem ser identificados como parciais. Republicar substitui a oferta anterior.</p>" +
      input("title", "Nome público do kit", l.name) +
      input("school", "Escola", school) +
      '<div class="grid">' +
      input("grade", "Série", l.grade) +
      field("group", "Turma", l.group || "", "text", "maxlength=40") +
      field(
        "year",
        "Ano letivo",
        l.year || "",
        "text",
        'required pattern="20[0-9]{2}"',
      ) +
      "</div>" +
      field("phone", "WhatsApp comercial com DDD", "", "tel", "required") +
      "<p>Preços unitários sugeridos pelo acréscimo da lista. Confira fretes, descontos e mínimos separadamente. Desmarque opções indisponíveis.</p>" +
      rows
        .map(
          (opts, i) =>
            "<h3>" +
            esc(l.items[i].qty + " × " + l.items[i].name) +
            "</h3>" +
            (opts.length
              ? opts
                  .map((v, j) => {
                    const k = i + "_" + j;
                    return (
                      '<label><input type="checkbox" name="on' +
                      k +
                      '" checked> ' +
                      esc(v.label) +
                      " · custo " +
                      money(v.cost) +
                      "</label>" +
                      field(
                        "price" + k,
                        "Venda unitária (R$)",
                        (
                          Math.round(
                            v.cost * (1 + (+l.finance.margin || 0) / 100),
                          ) / 100
                        ).toFixed(2),
                        "number",
                        'min="0" max="999999.99" step="0.01"',
                      ) +
                      (v.photo
                        ? '<label><input type="checkbox" name="photo' +
                          k +
                          '"> Publicar primeira foto</label>'
                        : "")
                    );
                  })
                  .join("")
              : "<p>Sem oferta válida • fora do kit</p>"),
        )
        .join(""),
    async (v) => {
      const phone = brContact(v.phone);
      if (!phone || !v.title.trim() || !v.grade.trim() || !v.school.trim()) {
        notify("Confira os dados públicos e o WhatsApp.");
        return false;
      }
      const catalog = {
          title: v.title.trim(),
          school: v.school.trim(),
          grade: v.grade.trim(),
          year: v.year,
          group: v.group.trim(),
          phone,
          items: [],
        },
        internal = [];
      for (const [i, opts] of rows.entries()) {
        const item = l.items[i],
          options = [],
          sources = [];
        for (const [j, x] of opts.entries()) {
          const k = i + "_" + j;
          if (!v["on" + k]) continue;
          const price = cents(v["price" + k]);
          if (!price || price < 1 || item.qty > 999) {
            notify("Confira preço e quantidade de " + item.name);
            return false;
          }
          let image = "";
          if (v["photo" + k])
            try {
              image = await productImage(
                snapshot
                  ? await shopRead(snapshot.owner, x.photo)
                  : await readPhoto(x.photo),
                true,
              );
            } catch {
              notify("Foto indisponível. Desmarque a foto ou sincronize.");
              return false;
            }
          options.push({ label: x.label, price, image });
          sources.push({
            name: item.name + " · " + x.label,
            id: x.id,
            store: x.store,
            cost: x.cost,
          });
        }
        if (options.length) {
          catalog.items.push({ name: item.name, qty: item.qty, options });
          internal.push(sources);
        }
      }
      if (!internal.length || internal.length > 200) {
        notify("Selecione de 1 a 200 materiais.");
        return false;
      }
      if (internal.length < rows.length)
        catalog.title = "Parcial · " + catalog.title;
      const doc = {
        list: snapshot ? "preview_" + l.id : l.id,
        catalog,
        internal,
      };
      if (new Blob([JSON.stringify(doc)]).size > 2000000) {
        notify("Reduza o número de fotos.");
        return false;
      }
      if (
        (snapshot ? !shopReadAllowed(snapshot.owner) : l !== list()) ||
        box.token !== token
      ) {
        notify("A lista mudou. Reabra a loja.");
        return false;
      }
      if (
        !confirm(
          (aiOnly ? "Exibir apenas neste navegador: " : "Publicar ") +
            internal.length +
            " de " +
            rows.length +
            " materiais na vitrine?",
        )
      )
        return false;
      try {
        await shopAdmin("publish", doc);
        notify("Kit publicado. Reabra Loja virtual para visualizar.");
      } catch {
        notify("Publicação não confirmada. Confira conexão e espaço.");
        return false;
      }
    },
    aiOnly ? "Exibir na loja de teste" : "Publicar kit",
  );
}
