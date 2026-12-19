const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const money = (c) =>
  (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const cents = (v) => Math.round(Number(String(v || 0).replace(",", ".")) * 100);
const date = (t) =>
  new Date(t).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
const pages = [
  "Dashboard",
  "Listas escolares",
  "Cotações",
  "Fornecedores",
  "Escolas",
  "Clientes",
  "Orçamentos",
  "Pedidos",
  "Financeiro",
  "Relatórios",
  "Configurações",
  "Mapa comparativo",
  "Solicitações dos Pais",
  "Banco de preços",
  "Inteligência comercial",
  "Agente de compras",
];
const paths = [
  "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "M5 3h14v18H5zM9 8h6M9 12h6M9 16h4",
  "M3 3h9l9 9-9 9-9-9zM8 8h.1",
  "M3 11l2-8h14l2 8zM5 11v10h14V11M9 21v-6h6v6",
  "M2 9l10-6 10 6zM5 12v6M12 12v6M19 12v6M2 21h20",
  "M12 12a5 5 0 1 0-.1 0M3 21q1-7 9-7t9 7",
  "M5 3h14v18H5zM9 8h6M9 14l2 2 4-4",
  "M2 5h3l3 11h10l3-8H6M9 20h.1M17 20h.1",
  "M3 5h18v14H3zM21 10h-6v4h6",
  "M4 20V10M12 20V4M20 20v-7",
  "M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z",
  "M3 4h18v16H3zM3 10h18M10 4v16",
  "M3 5h18v14H3zM3 6l9 7 9-7",
  "M3 3v18h18M6 16l5-6 4 3 6-8M16 5h5v5",
  "M3 3v18h18M6 15l5-6 4 3 6-8M16 4h5v5",
  "M4 4h16v16H4zM8 9l2 2 5-5M8 15h8",
];
if(window.milleboxTest.saasPreview){ pages.push("Empresas e equipe"); paths.push(paths[4]); }
const icon = (n) =>
  `<svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true"><path d="${paths[n]}"/></svg>`;
const button = (title, action, cls = "") =>
  `<button type=button class="${cls}" data-act="${esc(action)}">${title}</button>`;
const panel = (title, html) => `<section><h2>${title}</h2>${html}</section>`;
const field = (k, label, v = "", type = "text", attrs = "") =>
  `<label>${label}<input name="${k}" value="${esc(v)}" type="${type}" ${attrs}></label>`;
const options = (a, v) =>
  a
    .map(
      (o) =>
        `<option value="${esc(o.id)}" ${o.id === v ? "selected" : ""}>${esc(o.name)}</option>`,
    )
    .join("");
const select = (k, label, a, v, attrs = "") =>
  `<label>${label}<select name="${k}" ${attrs}>${options(a, v)}</select></label>`;
const choices = (a) => a.map((name) => ({ id: name, name }));
const find = (a, id) => a.find((x) => x.id === id);
const active = () => s.lists.filter((l) => !l.archived);
const list = () => find(active(), s.selected) || active()[0];
const stores = () => s.suppliers.filter((x) => x.state !== "Inativo");
const store = () => find(stores(), s.current) || stores()[0];
const picker = () =>
  select("selected", "Lista escolar", active(), list()?.id, "data-switch");
const empty = (label, n) => panel("Comece por aqui", button(label, "go:" + n));
const modal = document.querySelector("dialog");
let page = 0,
  submit;
function edit(title, html, fn, ok = "Salvar") {
  $("form").innerHTML =
    `<h2>${title}</h2>${html}<footer>${button("Cancelar", "close", "soft")}<button>${ok}</button></footer>`;
  submit = fn;
  modal.showModal();
}
$("form").onsubmit = async (e) => {
  e.preventDefault();
  const b = e.submitter;
  if (!b) return;
  const token = box.token;
  b.disabled = true;
  try {
    if ((await submit(Object.fromEntries(new FormData(e.target)))) === false)
      return;
    modal.close();
    render();
    if (!failed && token !== box.token)
      notify("Alterações salvas neste aparelho");
  } catch (err) {
    notify("Confira os campos e o espaço disponível.");
  } finally {
    b.disabled = false;
  }
};
function go(n) {
  query = "";
  page = Number(n);
  scrollTo(0, 0);
  render();
}
function render() {
  if (!session) return;
  $("heading").textContent = pages[page];
  $("nav").innerHTML =
    `<div class=logo><b>✦</b> MilleBox <em>Escolar</em></div>` +
    [0, 1, 2, ...(window.milleboxTest.saasPreview?[16]:[]), 11, 13, 3, 4, 5, 12, 6, 7, 15, 8, 14, 9, 10]
      .map((n) =>
        button(icon(n) + pages[n], "go:" + n, n === page ? "active" : ""),
      )
      .join("") +
    button("••• Mais", "more", "more");
  $("view").innerHTML = [
    home,
    () => catalog("lists"),
    quote,
    () => catalog("suppliers"),
    () => catalog("schools"),
    () => catalog("clients"),
    deals,
    deals,
    finance,
    reports,
    settings,
    () => (aiOnly && window.milleboxTest.mapReadOnly ? button("Conferir mapa da nuvem", "cloudMap") : "") + compare(),
    parentScreen,
    priceBank,
    biScreen,
    buyerScreen,
    () => '<div id="companies">Carregando…</div>',
  ][page]();
  if (page === 10) {
    showConflict();
  }
  if (page === 12) refreshParents();
  if (page === 14) mountBI();
  if (window.milleboxTest.saasPreview) {
    if(page === 16) mountCompanies();
    else $("view").insertAdjacentHTML("afterbegin",button(esc(tenant?.name || "Rascunho pessoal")+" · Trocar empresa","go:16","soft"));
  }
  if (window.milleboxTest.orgAuto && window.milleboxTest.saasCloud)
    $("view").insertAdjacentHTML("afterbegin", '<p><strong>Empresas · sincronização automática</strong> · ' + (window.milleboxTest.operational ? '<a href="/">Voltar à operação</a>' : 'Use empresas de teste') + '</p><div id="orgMessage" role="status"></div>');
  else if (window.milleboxTest.saasCloud)
    $("view").insertAdjacentHTML("afterbegin", '<p><strong>Empresas · publicação manual</strong> · <a href="/">Voltar à operação</a></p>');
  if (window.milleboxTest.companyPilotLocal)
    $("view").insertAdjacentHTML("afterbegin", '<p><strong>Piloto local · dados fictícios</strong> · <a href="/">Voltar à operação</a></p>');
  if (page === 15) mountBuyer();
  if (page === 2) focusPrice();
  status();
}
const schemas = {
  schools: {
    address: "Endereço",
    city: "Cidade",
    phone: "Telefone",
    whatsapp: "WhatsApp",
    email: "E-mail",
    contact: "Responsável",
    logo: "URL do logotipo",
    state: ["Em negociação", "Parceira", "Inativa"],
  },
  suppliers: {
    legal: "Razão social",
    cnpj: "CNPJ",
    address: "Endereço",
    region: "Região comercial",
    phone: "Telefone",
    whatsapp: "WhatsApp",
    email: "E-mail",
    seller: "Vendedor",
    terms: "Condições de pagamento",
    minimum: "Pedido mínimo (R$)",
    discount: "Desconto por volume (%)",
    threshold: "A partir de (R$)",
    delay: "Prazo de separação",
    delivery: ["Entrega a combinar", "Entrega disponível", "Sem entrega"],
    pickup: ["Retirada a combinar", "Retirada disponível", "Sem retirada"],
    freight: "Frete (R$)",
    trip: "Deslocamento (R$)",
    rating: "Avaliação interna",
    state: ["Ativo", "Inativo"],
  },
  lists: {
    grade: "Série",
    group: "Turma",
    year: "Ano letivo",
    state: ["Rascunho", "Em cotação", "Finalizada"],
  },
  clients: {
    phone: "Telefone",
    email: "E-mail",
    student: "Aluno",
    address: "Endereço de entrega",
  },
};
const numeric = ["minimum", "discount", "threshold", "freight", "trip"];
function fields(schema, o) {
  return Object.entries(schema)
    .map(([k, label]) =>
      Array.isArray(label)
        ? select(
            k,
            k === "state"
              ? "Status"
              : k === "delivery"
                ? "Entrega"
                : "Retirada",
            choices(label),
            o[k],
          )
        : numeric.includes(k)
          ? field(
              k,
              label,
              o[k],
              "number",
              "min=0 step=0.01 " + (k === "discount" ? "max=100" : ""),
            )
          : field(
              k,
              label,
              o[k],
              k === "email" ? "email" : k === "logo" ? "url" : "text",
            ),
    )
    .join("");
}
const accepts = "image/jpeg,image/png,image/webp,application/pdf";
function fileStore(id, file) {
  return new Promise((resolve, reject) => {
    const db = indexedDB.open(window.milleboxTest.saasPreview ? "millebox-files:"+key : "millebox-files", 1);
    db.onupgradeneeded = () => db.result.createObjectStore("original");
    db.onerror = reject;
    db.onsuccess = () => {
      const tx = db.result.transaction(
          "original",
          file ? "readwrite" : "readonly",
        ),
        table = tx.objectStore("original");
      const result = file ? table.add(file, id) : table.get(id);
      tx.oncomplete = () => {
        db.result.close();
        resolve(result.result);
      };
      tx.onabort = reject;
    };
  });
}
function editor(k, id) {
  const old = find(s[k], id),
    o = old || (k === "lists" ? newList() : { id: uid() });
  edit(
    pages[namesPage[k]],
    field(
      "name",
      k === "suppliers" ? "Nome fantasia" : "Nome",
      o.name,
      "text",
      'required pattern=".*\\S.*"',
    ) +
      (k === "lists"
        ? select(
            "school",
            "Escola",
            [{ id: "", name: "Sem vínculo" }, ...s.schools],
            o.school,
          ) +
          `<label>Arquivo original<input type=file name=file accept="${accepts}"></label>`
        : "") +
      `<div class=grid>${fields(schemas[k], o)}</div>` +
      field("notes", "Observações", o.notes),
    async (data) => {
      const { file, ...values } = data;
      if (file?.size) {
        values.fileId = uid();
        values.fileName = file.name;
        await fileStore(values.fileId, file);
      }
      Object.assign(o, values);
      if (!old) s[k].push(o);
      if (k === "lists") s.selected = o.id;
      if (k === "suppliers") s.current = o.id;
      save((old ? "Atualização" : "Cadastro") + " • " + o.name);
    },
  );
}
const namesPage = { lists: 1, suppliers: 3, schools: 4, clients: 5 };
const createLabels = {
  lists: "Nova lista",
  suppliers: "Novo fornecedor",
  schools: "Nova escola",
  clients: "Novo cliente",
};
function catalog(k) {
  const isList = k === "lists";
  return `<div class=bar>${button("＋ " + createLabels[k], "edit:" + k)}${isList ? button("Lista Bosque", "seed", "soft") : ""}<input id=search type=search placeholder="Pesquisar" aria-label="Pesquisar"></div>
 <div class=cards>${
   s[k]
     .map((o) => {
       const info = isList
         ? [
             find(s.schools, o.school)?.name,
             o.grade,
             o.group,
             o.year,
             date(o.created),
             o.items.length + " itens",
             o.archived ? "Arquivada" : o.state,
           ]
         : [o.region, o.city, o.phone, o.student, o.state];
       return `<section data-card><h2>${esc(o.name)}</h2><p>${esc(info.filter(Boolean).join(" • "))}</p>
 ${
   isList
     ? `${!o.archived ? button("Itens e IA", "items:" + o.id) + button("Cotar", "use:" + o.id, "soft") : ""}
 ${button("Duplicar", "duplicate:" + o.id, "soft")}${button(o.archived ? "Reativar" : "Arquivar", "archive:" + o.id, "soft")}
 ${o.fileId ? button(esc(o.fileName), "file:" + o.id, "soft") : ""}`
     : ""
 }
 ${k === "schools" && o.state !== "Inativa" && (aiOnly || window.milleboxTest.schoolsEnabled) ? button("Portal das Escolas","schoolPortal:"+o.id) : ""}
 ${k === "suppliers" ? button("Histórico", "history:" + o.id, "soft") + button("Excluir fornecedor", "removeSupplier:" + o.id, "danger") : ""}
 ${["clients","suppliers"].includes(k) ? button("WhatsApp", "message:"+k+":"+o.id,"soft") : ""}
 ${button("Editar", "edit:" + k + ":" + o.id, "soft")}</section>`;
     })
     .join("") || "<section>Nenhum cadastro ainda.</section>"
 }</div>`;
}
const itemFields = {
  unit: "Unidade",
  brand: "Marca exigida",
  model: "Modelo",
  color: "Cor",
  size: "Tamanho",
  specs: "Especificações",
  category: "Categoria",
  notes: "Observações da escola",
};
let draft, target, aiNotes;
function review(id) {
  target = find(s.lists, id);
  draft = structuredClone(target.items);
  aiNotes = "";
  edit(
    "Revisar materiais",
    `<details><summary>Importar com Gemini</summary><p>Entre em Configurações. O arquivo será enviado para interpretação (até 8 MB).</p><input type=file id=image accept="${accepts}"><label>Fotografar<input id=camera type=file accept="image/*" capture=environment></label>${button("Interpretar lista", "extract")}<p id=ai></p></details>
 <label>Inclusão em lote<textarea id=bulk placeholder="2; Caderno&#10;3; Lápis"></textarea></label>${button("Incluir linhas", "bulk", "soft")}
 <div id=review></div>${button("＋ Item", "line", "soft")}`,
    async () => {
      if ($("bulk").value.trim()) {
        notify("Inclua as linhas antes de confirmar");
        return false;
      }
      if (
        draft.some(
          (i) => !i.name.trim() || !Number.isInteger(+i.qty) || +i.qty < 1,
        )
      )
        return false;
      target.items = draft.map((i) => ({ ...i, qty: +i.qty }));
      if (aiNotes) target.aiNotes = aiNotes;
      save("Materiais revisados • " + target.name);
    },
    "Confirmar itens",
  );
  drawReview();
}
function drawReview() {
  $("review").innerHTML = draft
    .map(
      (
        i,
        n,
      ) => `<article data-row="${n}"><strong>${n + 1} · ${i.uncertain || !i.name || !i.qty ? "⚠ Confira os dados" : "Material"}</strong>
 ${field("name", "Descrição", i.name, "text", "required")}${field("qty", "Quantidade", i.qty, "number", "required min=1")}
 <details><summary>Marca, especificações e observações</summary>${fields(itemFields, i)}</details>
 ${button("↑", "up:" + n, "soft")}${button("↓", "down:" + n, "soft")}${button("Excluir", "remove:" + n, "soft")}</article>`,
    )
    .join("");
  $("ai").textContent = aiNotes || target.aiNotes || "";
}
function addLine(i) {
  const row = {
    id: uid(),
    name: String(i.name ?? ""),
    qty: i.qty ?? "",
    prices: {},
    uncertain: !!(i.uncertain || i.illegible || !i.qty || !i.name),
  };
  for (const k in itemFields) row[k] = String(i[k] ?? "");
  draft.push(row);
}
async function extract(b) {
  const f = $("camera").files[0] || $("image").files[0];
  if (
    !session ||
    !f ||
    !accepts.split(",").includes(f.type) ||
    f.size > 8388608
  ) {
    $("ai").textContent =
      "Entre na conta e selecione imagem ou PDF de até 8 MB.";
    return;
  }
  const current = draft;
  b.disabled = true;
  $("ai").textContent = "Interpretando…";
  try {
    const digest = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
    const source = Array.from(new Uint8Array(digest)).join("-");
    if (current !== draft || !b.isConnected) return;
    if (current.some((i) => i.source === source)) {
      $("ai").textContent =
        "Arquivo já importado nesta lista. Revise as linhas existentes.";
      return;
    }
    const data = await new Promise((ok, no) => {
      let r = new FileReader();
      r.onload = () => ok(r.result.split(",")[1]);
      r.onerror = no;
      r.readAsDataURL(f);
    });
    const result = await req("/functions/v1/quick-endpoint", {
      method: "POST",
      body: JSON.stringify({ mime: f.type, data }),
    });
    if (current !== draft || !b.isConnected || !modal.open || !$("ai")) return;
    if (!Array.isArray(result.items) || !result.items.length) throw Error();
    if (result.items.some((i) => !i || typeof i !== "object")) throw Error();
    if (
      draft.length &&
      result.items.some((i) =>
        draft.some(
          (j) =>
            j.name.trim().toLowerCase() ===
              String(i.name).trim().toLowerCase() && +j.qty === +i.qty,
        ),
      ) &&
      !confirm(
        "Há itens semelhantes na lista. Adicionar todas as linhas do arquivo, inclusive repetidas?",
      )
    ) {
      $("ai").textContent = "Importação cancelada.";
      return;
    }
    for (const item of result.items) {
      addLine(item);
      draft.at(-1).source = source;
    }
    aiNotes = result.notes || "Revise os itens antes de confirmar.";
    drawReview();
  } catch {
    if ($("ai"))
      $("ai").textContent =
        "Falha na interpretação. Confira o arquivo e a sessão.";
  } finally {
    b.disabled = false;
  }
}
