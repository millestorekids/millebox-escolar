(async () => {
  const $ = (id) => document.getElementById(id),
    root = $("estimate"),
    status = $("feedback"),
    secret = location.hash.slice(1),
    cfg = window.milleboxTest;
  const esc = (x) =>
    String(x ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const money = (c) =>
    (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const local =
    secret === "local" && window.parent !== window && !cfg?.choicesEnabled;
  let doc,
    photos,
    picks,
    revision = 0,
    confirmed = false;
  function simulate() {
    const sums = new Map();
    let base = 0,
      goods = 0,
      extra = doc.extra;
    doc.lines.forEach((l, i) =>
      l.options.forEach((o, j) => {
        const qty = picks[i][j];
        if (!qty) return;
        sums.set(o.vendor, (sums.get(o.vendor) || 0) + qty * o.cost);
        base += qty * o.sale;
      }),
    );
    for (const [k, sum] of sums) {
      const policy = doc.vendors[k];
      if (sum < policy.minimum) throw Error();
      extra += policy.freight;
      goods +=
        sum -
        (sum >= policy.threshold
          ? Math.round((sum * policy.discount) / 100)
          : 0);
    }
    const sale =
      goods +
      extra +
      Math.round((goods * doc.margin) / 100) +
      doc.fixed -
      doc.discount;
    return { sale, adjust: sale - base };
  }
  async function rpc(op, payload = {}) {
    if (local)
      return op === "photo" ? { photo: photos[payload.id] } : simulate();
    const r = await fetch(cfg.url + "/rest/v1/rpc/mb_choices", {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ secret, op, payload }),
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw Error();
    const result = await r.json();
    if (result.error) throw Error();
    return result;
  }
  const pics = (ids) =>
    ids
      .map(
        (id) =>
          `<img alt="Foto do produto" class=productPhoto data-id="${esc(id)}">`,
      )
      .join("");
  const cache = new Map();
  const observer = new IntersectionObserver((entries) => {
    for (const e of entries)
      if (e.isIntersecting) {
        const img = e.target,
          id = img.dataset.id;
        observer.unobserve(img);
        if (!cache.has(id)) cache.set(id, rpc("photo", { id }));
        cache
          .get(id)
          .then((r) => {
            if (r.photo) img.src = r.photo;
          })
          .catch(() => (img.alt = "Foto indisponível"));
        img.onclick = () => img.classList.toggle("zoom");
      }
  });
  function images(node) {
    node.querySelectorAll("img").forEach((img) => observer.observe(img));
  }
  function done(r) {
    confirmed = true;
    root.replaceChildren();
    status.textContent =
      "Escolhas recebidas • " +
      money(r.sale) +
      ". A equipe vai revisar a disponibilidade. Nenhum pagamento ou compra foi efetuado.";
  }
  async function update() {
    const current = ++revision;
    const summary = $("summary");
    $("approve").disabled = true;
    let valid = true,
      base = 0,
      html = "";
    doc.lines.forEach((l, i) => {
      const total = picks[i].reduce((a, b) => a + b, 0);
      $("qty" + i).textContent = total + " de " + l.qty + " selecionados";
      if (
        total !== l.qty ||
        picks[i].some((n) => !Number.isInteger(n) || n < 0)
      )
        valid = false;
      l.options.forEach((o, j) => {
        const n = picks[i][j];
        if (n <= 0) return;
        base += n * o.sale;
        html += `<article>${pics(o.photos.slice(0, 1))}<b>${esc(l.name)} · ${esc(o.name)}</b><p>${n} × ${money(o.sale)} = ${money(n * o.sale)}</p></article>`;
      });
    });
    summary.innerHTML = html;
    images(summary);
    $("total").textContent = valid
      ? "Produtos " + money(base) + " · calculando total…"
      : "Distribua exatamente as quantidades solicitadas.";
    if (!valid) return;
    try {
      const result = await rpc("price", { picks });
      if (current !== revision || confirmed) return;
      if (result.accepted) return done(result);
      $("total").textContent =
        "Produtos " +
        money(base) +
        " · Ajustes de entrega, serviço e descontos " +
        money(result.adjust) +
        " · Total " +
        money(result.sale);
      $("approve").disabled = local;
      $("approve").onclick = async () => {
        if (current !== revision || confirmed) return;
        root.inert = true;
        $("approve").disabled = true;
        try {
          const response = await rpc("accept", {
            picks,
            note: $("comments").value,
            expected: result.sale,
          });
          if (!response.accepted) throw Error();
          done(response);
        } catch {
          $("total").textContent =
            "Envio não confirmado. Confira sua conexão e tente novamente.";
          $("approve").disabled = false;
        } finally {
          root.inert = false;
        }
      };
    } catch {
      if (current === revision && !confirmed)
        $("total").textContent =
          "Combinação indisponível ou falha de conexão. Revise suas escolhas ou fale com a equipe.";
    }
  }
  function show() {
    picks = doc.lines.map((l) => l.options.map((_, j) => (j ? 0 : l.qty)));
    status.textContent = [
      local ? "Simulação local • sem envio" : "Orçamento " + doc.id.slice(0, 8),
      doc.school,
      doc.group,
      local
        ? ""
        : "Válido até " +
          new Date(doc.expires).toLocaleString("pt-BR", {
            timeZone: "America/Sao_Paulo",
          }),
    ]
      .filter(Boolean)
      .join(" · ");
    root.hidden = false;
    root.className = "choose";
    root.innerHTML =
      doc.lines
        .map(
          (
            l,
            i,
          ) => `<article><small>ITEM ${i + 1} DE ${doc.lines.length}</small><h2>${l.qty} × ${esc(l.name)}</h2>
 ${l.options
   .map(
     (
       o,
       j,
     ) => `<div class=option>${pics(o.photos)}<label>${esc(o.name)}<br><strong>${money(o.sale)}</strong> · ${j ? "+" + money(o.sale - l.options[0].sale) : "Menor preço · referência"}
 <input data-i="${i}" data-j="${j}" ${l.qty === 1 ? 'type=radio name="line' + i + '" ' + (!j ? "checked" : "") : "type=number inputmode=numeric min=0 step=1 max=" + l.qty + " value=" + picks[i][j]}></label></div>`,
   )
   .join("")}<strong id="qty${i}"></strong></article>`,
        )
        .join("") +
      "<h2>Resumo das escolhas</h2><div id=summary></div><label>Observações do responsável<textarea id=comments maxlength=1000></textarea></label><p>Esta aprovação não confirma compra nem pagamento.</p><p id=total role=status></p><button id=approve disabled>Confirmar escolhas e enviar orçamento</button>";
    root.oninput = (e) => {
      const t = e.target;
      if (!t.hasAttribute("data-i")) return;
      const { i, j } = t.dataset;
      if (t.type === "radio") {
        picks[i].fill(0);
        picks[i][j] = 1;
      } else picks[i][j] = t.value === "" ? 0 : t.valueAsNumber;
      update();
    };
    images(root);
    update();
  }
  if (local) {
    addEventListener("message", (e) => {
      if (e.origin === location.origin && e.source === parent && e.data.doc) {
        ({ doc, photos } = e.data);
        show();
      }
    });
    return;
  }
  try {
    if (!cfg?.choicesEnabled || !/^[a-f0-9]{64}$/.test(secret)) throw Error();
    if(!await pilotAllows("family",secret))throw Error();
    doc = await rpc("open");
    if (doc.accepted) return done(doc);
    show();
  } catch {
    status.textContent =
      "Orçamento indisponível. Confira a conexão ou solicite um novo link.";
  }
})();
