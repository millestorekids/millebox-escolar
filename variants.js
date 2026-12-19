const choicesOn = () => window.milleboxTest?.choicesEnabled === true;
const choicesAdmin = (op, payload = {}) =>
  req("/rest/v1/rpc/mb_choices_admin", {
    method: "POST",
    body: JSON.stringify({ op, payload }),
  });
const variants = (i) => i.variants || [];
const labelOption = (v) =>
  [v.name, v.brand, v.model, v.color, v.theme].filter(Boolean).join(" · ");
const unassigned = { id: "_variant", name: "Variações sem fornecedor" };
function usableVariants(i, vendors = stores(), source = list()) {
  return variants(i).filter(
    (v) =>
      v.active &&
      v.available &&
      v.compatible &&
      ["brand", "model", "color"].every(
        (k) =>
          !i[k] || !v[k] || normalizeMaterial(i[k]) === normalizeMaterial(v[k]),
      ) &&
      v.cost > 0 &&
      (!v.valid || v.valid >= spToday()) &&
      (!v.supplier || find(vendors, v.supplier)) &&
      (!v.request ||
        source?.portalQuotes?.some((q) => q.id === "portal_" + v.request)),
  );
}
function variantStore(v) {
  return v.request ? "portal_" + v.request : v.supplier || unassigned.id;
}
// A referência acompanha o preço da oferta, sem copiar custos ou observações privadas.
function originalOffers(i, vendors = comparisonStores()) {
  return offers(i, vendors)
    .filter(
      (p) =>
        cents(i.prices[p.id]) > 0 &&
        !(p.delivery === "Sem entrega" && p.pickup === "Sem retirada"),
    )
    .map((p) => ({
      id: "original." + p.id,
      supplier: p.id,
      storeName: p.name,
      name: i.name,
      brand: details(i, p).found || i.brand,
      model: i.model,
      color: i.color,
      cost: cents(i.prices[p.id]),
      photos: i.photos || [],
    }));
}
// Converte a escolha antiga em memória, sem regravar listas recebidas.
function supplierPicks(i) {
  const picks = new Map(Object.entries(i.primaryByStore || {}));
  if (i.primaryVariant && !i.primaryByStore) {
    const v = find(variants(i), i.primaryVariant);
    const id = v
      ? variantStore(v)
      : i.primaryVariant.startsWith("original.")
        ? i.primaryVariant.slice(9)
        : "";
    picks.set(id, i.primaryVariant);
  }
  return picks;
}
function setSupplierPick(i, storeId, value) {
  const picks = supplierPicks(i);
  if (value) picks.set(storeId, value);
  else picks.delete(storeId);
  i.primaryByStore = Object.fromEntries(picks);
  delete i.primaryVariant;
}
function budgetVariants(i, vendors, source = list()) {
  const options = usableVariants(i, vendors, source);
  const represented = new Set(options.map(variantStore));
  const picks = supplierPicks(i);
  for (const original of originalOffers(i, vendors)) {
    if (
      original.id === picks.get(original.supplier) ||
      !represented.has(original.supplier)
    )
      options.push(original);
  }
  return options;
}
function variantItem(i, vendors, source = list()) {
  const picks = supplierPicks(i);
  if (!variants(i).length && !picks.size) return i;
  const x = { ...i, prices: {}, entries: {}, winner: i.winner, options: {} };
  for (const v of budgetVariants(i, vendors, source)) {
    const id = variantStore(v);
    if (picks.has(id) && picks.get(id) !== v.id) continue;
    if (!x.options[id] || x.options[id].cost > v.cost) {
      x.options[id] = v;
      x.prices[id] = v.cost / 100;
    }
  }
  return x;
}
function primarySummary(i, only) {
  const picks = supplierPicks(i);
  if (!picks.size) return "";
  const ps = comparisonStores(),
    opts = budgetVariants(i, ps);
  return [...picks]
    .filter(([id]) => only === undefined || id === only)
    .map(([id, key]) => {
      const v = opts.find((o) => variantStore(o) === id && o.id === key);
      return (
        "★ " +
        esc(find(ps, id)?.name || "Fornecedor anterior") +
        " · " +
        (v
          ? esc(labelOption(v)) +
            " · " +
            money(v.cost) +
            " por unidade · " +
            money(v.cost * i.qty) +
            " de custo"
          : "Principal indisponível. Escolha outra opção ou volte ao menor preço.")
      );
    })
    .join("<br>");
}
function openVariants(i) {
  const available = usableVariants(i);
  const picks = supplierPicks(i);
  const isPrimary = (v) =>
    picks.get(variantStore(v)) === v.id && available.includes(v);
  const originals = originalOffers(i)
    .map((v) => {
      const selected = picks.get(v.supplier) === v.id;
      const note = details(i, { id: v.supplier }).note;
      return `<article class="${selected ? "pick" : ""}">
      <strong>Produto original · ${esc(v.brand || i.name)} · ${money(v.cost)}</strong>
      <p>${esc(v.storeName)}${note ? " · " + esc(note) : ""}</p>
      ${selected ? "<strong>★ Principal</strong>" : button("Definir como principal", "originalV:" + i.id + ":" + v.id)}
    </article>`;
    })
    .join("");
  const status = picks.size
    ? [...picks.keys()]
        .map(
          (id) =>
            "<p>" +
            primarySummary(i, id) +
            "</p>" +
            button(
              "Voltar ao menor preço · " +
                esc(
                  find(comparisonStores(), id)?.name || "Fornecedor anterior",
                ),
              "autoV:" + i.id + ":" + id,
              "soft",
            ),
        )
        .join("")
    : "Seleção automática dentro de cada fornecedor.";
  const cards = variants(i)
    .map(
      (v) =>
        `<article class="${isPrimary(v) ? "pick" : ""}">${v.photos?.[0] ? mini(v.photos[0]) : ""}<strong>${esc(labelOption(v))} · ${money(v.cost)}</strong><p>${esc(find(s.suppliers, v.supplier)?.name)} · ${esc(v.date)} · ${!v.active ? "Inativa" : !v.available ? "Sem estoque" : !v.compatible ? "Revisar compatibilidade" : !available.includes(v) ? "Revisar especificações, vínculo ou validade" : "Disponível"}</p><div class=bar>${isPrimary(v) ? "<strong>Principal</strong>" : available.includes(v) ? button("Definir como principal", "primaryV:" + i.id + ":" + v.id) : ""}${button("Editar", "variant:" + i.id + ":" + v.id)}${button("Duplicar", "cloneV:" + i.id + ":" + v.id, "soft")}${button("Fotos (" + (v.photos || []).length + ")", "photos:" + i.id + ":" + v.id, "soft")}${button(v.active ? "Desativar" : "Ativar", "toggleV:" + i.id + ":" + v.id, "soft")}</div></article>`,
    )
    .join("");
  edit(
    "Opções • " + esc(i.name),
    `<div class=pick>${status}</div>${originals}<p>A principal altera apenas o preço deste fornecedor. Escolha a loja no Mix do mapa. Observações são internas.</p><div class=bar>${button("＋ Variação", "variant:" + i.id)}${button("Fotos do item (" + (i.photos || []).length + ")", "photos:" + i.id, "soft")}</div>${cards}`,
    () => {},
    "Concluir",
  );
  drawPhotos($("form"));
}
function editVariant(i, v, copy) {
  const a = v || {},
    check = (k, t) =>
      `<label><input type=checkbox name="${k}" ${a[k] !== false ? "checked" : ""}> ${t}</label>`;
  edit(
    copy ? "Duplicar opção" : v ? "Editar opção" : "Nova variação",
    `<div class=pick><p>${esc(i.name)} · ${esc(materials({ items: [i] })[0].detail)}</p>` +
      field(
        "description",
        "Descrição comercial",
        a.name,
        "text",
        "required maxlength=150",
      ) +
      field(
        "amount",
        "Custo unitário (R$)",
        v ? (a.cost / 100).toFixed(2).replace(".", ",") : "",
        "text",
        "required inputmode=decimal",
      ) +
      select(
        "supplier",
        "Fornecedor",
        [{ id: "", name: "Sem vínculo" }, ...stores()],
        a.supplier ?? store()?.id,
      ) +
      "<div class=grid>" +
      Object.entries({
        brand: "Marca",
        model: "Modelo",
        color: "Cor",
        theme: "Personagem ou tema",
      })
        .map(([k, t]) => field(k, t, a[k], "text", "maxlength=120"))
        .join("") +
      "</div>" +
      field("date", "Data da cotação", a.date || spToday(), "date") +
      field("valid", "Válida até", a.valid, "date") +
      field("note", "Observações internas", a.note) +
      check("available", "Disponível") +
      check("compatible", "Compatível com a lista") +
      check("active", "Ativa") +
      "</div>",
    (values) => {
      if (
        !values.description.trim() ||
        !/^\d{1,8}([,.]\d{1,2})?$/.test(values.amount.trim()) ||
        cents(values.amount.trim()) <= 0
      ) {
        notify("Informe descrição e custo positivo com até duas casas.");
        return false;
      }
      const { description, amount, ...rest } = values;
      const next = {
        ...a,
        ...rest,
        id: copy || !v ? uid() : v.id,
        name: description.trim(),
        cost: cents(amount.trim()),
        photos: [...(a.photos || [])],
        pendingPhotos: [...(a.pendingPhotos || [])],
        active: !!values.active,
        available: !!values.available,
        compatible: !!values.compatible,
      };
      if (copy || next.supplier !== a.supplier) delete next.request;
      if (copy || !v) {
        delete next.priceLog;
        next.quotedAt = Date.now();
      }
      if (
        v &&
        !copy &&
        JSON.stringify(versionCost(v)) !== JSON.stringify(versionCost(next))
      ) {
        next.priceLog = [versionCost(v), ...(v.priceLog || [])];
        next.quotedAt = Date.now();
      }
      if (v && !copy) Object.assign(v, next);
      else (i.variants ??= []).push(next);
      markQuotes();
      save("Variação salva");
      modal.close();
      openVariants(i);
      return false;
    },
  );
}
const photoKey = (id) => "product:" + session.user.id + ":" + id;
async function cachePhoto(file) {
  const blob = await productImage(file),
    id = uid();
  await fileStore(photoKey(id), blob);
  return id;
}
async function storagePhoto(id, blob) {
  if (!choicesOn() || !session || !/^[-a-f0-9]{36}$/.test(id)) throw Error();
  await refresh();
  const path = session.user.id + "/" + id + ".jpg";
  const r = await fetch(
    URLBASE +
      "/storage/v1/object/" +
      (blob ? "" : "authenticated/") +
      "mb-products/" +
      path,
    {
      method: blob ? "POST" : "GET",
      headers: { ...headers(), "Content-Type": "image/jpeg" },
      body: blob,
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!r.ok) {
    if (blob && [400, 409].includes(r.status)) {
      const old = await storagePhoto(id);
      if ((await productImage(old, true)) === (await productImage(blob, true)))
        return;
    }
    throw Error("Falha no Storage");
  }
  if (!blob) return r.blob();
}
async function readPhoto(id) {
  const k = photoKey(id);
  const saved = await fileStore(k);
  if (saved) return saved;
  const photo = await storagePhoto(id);
  await fileStore(k, photo).catch(() => {});
  return photo;
}
function drawPhotos(root) {
  for (const el of root.querySelectorAll("img[data-photo]")) {
    readPhoto(el.dataset.photo)
      .then((blob) => {
        if (!el.isConnected) return;
        const url = URL.createObjectURL(blob);
        el.onload = el.onerror = () => URL.revokeObjectURL(url);
        el.src = url;
      })
      .catch(() => (el.alt = "Foto pendente ou sem conexão"));
  }
}
const mini = (id) =>
  `<img class=productPhoto data-photo="${esc(id)}" alt="Foto do produto">`;
function allMedia() {
  return s.lists.flatMap((l) => l.items.flatMap((i) => [i, ...variants(i)]));
}
let uploading = false,
  retryPhotos = false;
function photoStatus() {
  const n = allMedia().reduce(
    (sum, o) => sum + (o.pendingPhotos?.length || 0),
    0,
  );
  if (n) $("status").textContent += " • " + n + " foto(s) pendente(s)";
}
async function sendPhotos() {
  if (uploading) {
    retryPhotos = true;
    return;
  }
  if (
    uploading ||
    !session ||
    !navigator.onLine ||
    !choicesOn() ||
    conflict ||
    failed
  )
    return;
  uploading = true;
  const owner = session.user.id;
  try {
    const ids = new Set(allMedia().flatMap((o) => o.pendingPhotos || []));
    for (const id of ids) {
      const blob = await readPhoto(id);
      if (session?.user.id !== owner) break;
      await storagePhoto(id, blob);
      await choicesAdmin("photo", {
        id,
        image: await productImage(blob, true),
      });
      if (session?.user.id !== owner || conflict || failed) break;
      for (const o of allMedia())
        if (o.pendingPhotos?.includes(id))
          o.pendingPhotos = o.pendingPhotos.filter((x) => x !== id);
      save();
      for (const img of document.querySelectorAll("dialog img[data-photo]"))
        if (
          img.dataset.photo === id &&
          img.previousElementSibling?.tagName === "SMALL"
        )
          img.previousElementSibling.textContent =
            img.previousElementSibling.textContent.replace(" • pendente", "");
    }
  } catch {
    notify("Foto pendente. Confira a conexão e tente sincronizar novamente.");
  } finally {
    uploading = false;
    status();
    if (retryPhotos) {
      retryPhotos = false;
      sendPhotos();
    }
  }
}
addEventListener("online", sendPhotos);
function openPhotos(i, v) {
  const o = v || i,
    ids = o.photos || [];
  const picker = (index, cam = false) =>
    `<label class=photoPick>${index >= 0 ? "Trocar imagem" : cam ? "Câmera" : "Galeria"}<input type=file hidden accept="image/jpeg,image/png,image/webp" ${cam ? 'capture="environment"' : index < 0 ? "multiple" : ""} data-index="${index}"></label>`;
  edit(
    "Fotos • " + esc(o.name),
    `<p>${ids.length} de 3 · toque para ampliar. ${choicesOn() ? "" : "Preview local, sem envio para a nuvem."}</p>${ids.map((id, n) => `<article><small>${n ? "Foto " + (n + 1) : "Principal"}${o.pendingPhotos?.includes(id) ? " • pendente" : ""}</small>${mini(id)}<div class=bar>${picker(n)}${quoteControls ? `<button type=button class=soft data-mask="${n}">Ocultar preço na foto</button>` : ""}${n ? '<button type=button data-main="' + n + '">Principal</button>' : ""}<button class=danger type=button data-delete="${n}">Excluir</button></div></article>`).join("")}${ids.length < 3 ? "<div class=bar>" + picker(-1, true) + picker(-1) + "</div>" : ""}`,
    () => {
      modal.close();
      openVariants(i);
      return false;
    },
    "Voltar",
  );
  const form = $("form");
  drawPhotos(form);
  function apply(next) {
    trackPhotos(ids, next);
    o.photos = next;
    o.pendingPhotos = next.filter(
      (id) => !ids.includes(id) || o.pendingPhotos?.includes(id),
    );
    markQuotes();
    save("Fotos atualizadas");
    openPhotos(i, v);
    sendPhotos();
  }
  for (const img of form.querySelectorAll("img"))
    img.onclick = () => img.classList.toggle("zoom");
  for (const b of form.querySelectorAll("[data-mask]"))
    b.onclick = async () => {
      const index = Number(b.dataset.mask);
      try {
        await maskPrice(ids[index], (id) => {
          const next = ids.slice();
          next[index] = id;
          apply(next);
        });
      } catch {
        notify("Não foi possível abrir a foto neste dispositivo.");
      }
    };
  for (const b of form.querySelectorAll("[data-main]"))
    b.onclick = () =>
      apply([
        ids[b.dataset.main],
        ...ids.filter((_, n) => n !== +b.dataset.main),
      ]);
  for (const b of form.querySelectorAll("[data-delete]"))
    b.onclick = () => {
      if (
        confirm(
          "Remover esta foto do cadastro? Confira os orçamentos em aberto após sincronizar.",
        )
      )
        apply(ids.filter((_, n) => n !== +b.dataset.delete));
    };
  for (const input of form.querySelectorAll("[data-index]"))
    input.onchange = async () => {
      const files = [...input.files],
        index = +input.dataset.index;
      if (!files.length) return;
      if (index < 0 && files.length + ids.length > 3)
        return notify("Selecione até três fotos no total.");
      form.inert = true;
      try {
        const next = [...ids];
        for (const file of files) {
          const id = await cachePhoto(file);
          if (index < 0) next.push(id);
          else next[index] = id;
        }
        if (input.isConnected && modal.open) apply(next);
      } catch {
        notify("Confira o formato da foto e o espaço disponível.");
      } finally {
        form.inert = false;
      }
    };
}
