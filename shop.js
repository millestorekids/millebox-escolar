function shopScope() {
  const key = "shopScope:" + session.user.id;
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
    (aiOnly
      ? "<p>Preview local • use dados fictícios e abra a vitrine neste navegador. Não compartilhe o link.</p>"
      : "") +
      (list()
        ? "<p>Lista selecionada • " +
          esc(list().name) +
          "</p>" +
          button("Preparar kit", "publishKit")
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
function publishKit() {
  const l = list(),
    token = box.token;
  if (!l) return;
  const rows = l.items.map((i) => {
    const variantsHere = usableVariants(i);
    if (i.primaryVariant && !find(variantsHere, i.primaryVariant)) return [];
    variantsHere.sort((a,b) => Number(b.id === i.primaryVariant) - Number(a.id === i.primaryVariant) || a.cost - b.cost);
    if (variants(i).length)
      return variantsHere.map((v) => {
        const id = variantStore(v);
        return {
          label: labelOption(v),
          cost: v.cost,
          id,
          store: find(comparisonStores(), id)?.name || "Conferir",
          photo: v.photos?.[0] || i.photos?.[0],
        };
      });
    const p = offers(i)[0];
    if (!p) return [];
    const info = details(i, p);
    return [
      {
        label:
          [info.brand || i.brand, i.model, i.color]
            .filter(Boolean)
            .join(" · ") || "Padrão",
        cost: cents(i.prices[p.id]),
        id: p.id,
        store: p.name,
        photo: i.photos?.[0],
      },
    ];
  });
  const school = find(s.schools, l.school)?.name || "";
  const input = (key, title, val) =>
    field(key, title, val || "", "text", 'required maxlength="100"');
  edit(
    "Preparar kit para a loja",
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
              image = await productImage(await readPhoto(x.photo), true);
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
      const doc = { list: l.id, catalog, internal };
      if (new Blob([JSON.stringify(doc)]).size > 2000000) {
        notify("Reduza o número de fotos.");
        return false;
      }
      if (l !== list() || box.token !== token) {
        notify("A lista mudou. Reabra a loja.");
        return false;
      }
      if (
        !confirm(
          "Publicar " +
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
    "Publicar kit",
  );
}
