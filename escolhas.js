(async () => {
  const $ = (id) => document.getElementById(id),
    root = $("estimate"),
    status = $("feedback"),
    pilot =
      window.milleboxTest?.quotePreview &&
      location.hash.startsWith("#teste009-"),
    collective = location.hash.startsWith("#turma-"),
    secret = location.hash.slice(collective ? 7 : pilot ? 10 : 1),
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
    return {
      sale,
      cost: goods + extra,
      adjust: sale - base,
      fee: sale - goods - extra + doc.discount,
    };
  }
  async function rpc(op, payload = {}) {
    if (local)
      return op === "photo" ? { photo: photos[payload.id] } : simulate();
    if (doc?.edition && ["accept", "price"].includes(op))
      payload.edition = doc.edition;
    const r = await fetch(
      cfg.url +
        (collective
          ? "/rest/v1/rpc/mb_class_choices"
          : pilot
            ? "/rest/v1/rpc/mb_pilot009"
            : "/rest/v1/rpc/mb_choices"),
      {
        method: "POST",
        headers: { apikey: cfg.key, "Content-Type": "application/json" },
        body: JSON.stringify({ secret, op, payload }),
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!r.ok) throw Error();
    const result = await r.json();
    if (result.error === "changed") {
      status.textContent =
        "O orçamento mudou. Reabra o link para conferir os novos valores antes de aprovar.";
      throw Error();
    }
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
      (pilot
        ? "Escolhas recebidas em homologação • "
        : "Escolhas recebidas • ") +
      money(r.sale) +
      ". A equipe vai revisar a disponibilidade. Nenhum pagamento ou compra foi efetuado.";
  }
  async function update() {
    const current = ++revision;
    const summary = $("summary");
    $("approve").disabled = true;
    const totalOnly = doc.mode === "total";
    let valid = true,
      base = 0,
      html = "";
    doc.lines.forEach((l, i) => {
      const total = picks[i].reduce((a, b) => a + b, 0);
      $("qty" + i).textContent = total + " de " + l.qty + " selecionados";
      if (
        (doc.flexible ? total > Math.max(999, l.qty) : total !== l.qty) ||
        picks[i].some((n) => !Number.isInteger(n) || n < 0)
      )
        valid = false;
      if (doc.flexible) {
        const card = $("qty" + i).closest("article");
        card.classList.toggle("removed", total === 0);
        card.querySelector("[data-remove]").textContent = total
          ? "Retirar item"
          : "Restaurar item";
        const subtotal = l.options.reduce(
          (v, o, j) => v + o.sale * picks[i][j],
          0,
        );
        $("qty" + i).textContent = total
          ? "Original " +
            l.qty +
            " · Agora " +
            total +
            (totalOnly ? "" : " · " + money(subtotal))
          : "Retirado do orçamento";
      }
      l.options.forEach((o, j) => {
        const n = picks[i][j];
        if (n <= 0) return;
        base += n * (totalOnly ? 0 : o.sale);
        html += `<article>${pics(o.photos.slice(0, 1))}<b>${esc(l.name)} · ${esc(o.name)}</b><p>${totalOnly ? "Quantidade · " + n : n + " × " + money(o.sale) + " = " + money(n * o.sale)}</p></article>`;
      });
    });
    if (doc.flexible) {
      valid = valid && picks.some((row) => row.some((n) => n > 0));
      $("warning").hidden = !picks.some((row) => row.every((q) => !q));
    }
    if (doc.flexible && !valid) $("adjust").textContent = "";
    summary.innerHTML = html;
    images(summary);
    $("total").textContent = valid
      ? totalOnly
        ? "Calculando total…"
        : "Produtos " + money(base) + " · calculando total…"
      : doc.flexible
        ? "Escolha pelo menos um produto. Use quantidades inteiras de 0 a 999 ou até o total original se for maior."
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
      if (doc.flexible) {
        const diff = doc.sale - result.sale;
        $("total").textContent =
          "Original " +
          money(doc.sale) +
          " · " +
          (diff >= 0 ? "Economia " : "Acréscimo ") +
          money(Math.abs(diff)) +
          " · Total " +
          money(result.sale);
        $("adjust").textContent =
          "Produtos " +
          money(base) +
          " · Ajustes de entrega, serviço e descontos " +
          money(result.adjust);
        if (result.sale <= 0 || !Number.isSafeInteger(result.sale)) {
          $("total").textContent = "Total inválido. Revise as quantidades.";
          return;
        }
      }
      if (totalOnly || doc.mode === "service") {
        $("total").textContent = "Total " + money(result.sale);
        const info = totalOnly
          ? ""
          : "Produtos " +
            money(base) +
            " · Taxa de serviço " +
            money(result.fee) +
            " · Frete e ajustes " +
            money(result.sale - base - result.fee);
        if (doc.flexible) $("adjust").textContent = info;
        else if (info)
          $("total").textContent = info + " · " + $("total").textContent;
      }
      $("approve").disabled = local && !doc.flexible;
      $("approve").onclick = async () => {
        if (current !== revision || confirmed) return;
        let contact = {};
        if (collective) {
          if (!$("familyContact").reportValidity()) return;
          contact = Object.fromEntries(new FormData($("familyContact")));
          contact.phone = contact.phone
            .replace(/\D/g, "")
            .replace(/^55(?=\d{11}$)/, "");
          if (!/^[1-9]{2}9[0-9]{8}$/.test(contact.phone)) {
            $("total").textContent =
              "Informe o WhatsApp com DDD e nove dígitos.";
            $("familyPhone").focus();
            return;
          }
        }
        root.inert = true;
        $("approve").disabled = true;
        try {
          if (local && doc.flexible) {
            parent.postMessage(
              { simulation: true, picks, note: $("comments").value, ...result },
              location.origin,
            );
            confirmed = true;
            return;
          }
          const response = await rpc("accept", {
            ...contact,
            picks,
            note: $("comments").value,
            expected: result.sale,
          });
          if (!response.accepted) throw Error();
          done(response);
        } catch {
          $("total").textContent = collective
            ? "Não foi possível confirmar. Confira seus dados e a validade do link. Se já enviou para este aluno, fale com a equipe."
            : "Envio não confirmado. Confira sua conexão e tente novamente.";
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
  function setupFlexible() {
    const cards = Array.from(root.querySelectorAll(":scope > article"));
    root.insertAdjacentHTML(
      "afterbegin",
      '<p>Altere as quantidades ou retire o que já tem. Confira o valor antes de aprovar.</p><button class="soft" id="resetAll">Restaurar orçamento original</button>',
    );
    $("summary").insertAdjacentHTML(
      "afterend",
      '<p id="adjust"></p><p id="warning" hidden>Os materiais retirados deverão ser providenciados pela família conforme a lista escolar.</p>',
    );
    $("approve").textContent = local
      ? "Simular aprovação"
      : "Aprovar orçamento personalizado";
    function restore(i, off = false) {
      picks[i] = doc.lines[i].options.map((_, j) =>
        off || j ? 0 : doc.lines[i].qty,
      );
      cards[i]
        .querySelectorAll("input")
        .forEach((el, j) => (el.value = picks[i][j]));
    }
    $("resetAll").onclick = () => {
      cards.forEach((_, i) => restore(i));
      update();
    };
    cards.forEach((card, i) => {
      const l = doc.lines[i],
        max = Math.max(999, l.qty);
      card.querySelectorAll("input").forEach((el, j) => {
        el.removeAttribute("name");
        el.type = "number";
        el.min = 0;
        el.step = 1;
        el.max = max;
        el.value = picks[i][j];
        el.inputMode = "numeric";
        el.setAttribute(
          "aria-label",
          "Quantidade de " + l.options[j].name + " até " + max,
        );
        const bar = document.createElement("div");
        bar.className = "stepper";
        el.closest(".option").append(bar);
        for (const delta of [-1, 1]) {
          const b = document.createElement("button");
          b.textContent = delta < 0 ? "−" : "+";
          b.setAttribute(
            "aria-label",
            (delta < 0 ? "Diminuir " : "Aumentar ") + l.options[j].name,
          );
          b.onclick = () => {
            el.value = Math.min(
              max,
              Math.max(0, Math.trunc(Number(el.value)) + delta),
            );
            el.dispatchEvent(new Event("input", { bubbles: true }));
          };
          bar.append(b);
          if (delta < 0) bar.append(el);
        }
      });
      card.insertAdjacentHTML(
        "beforeend",
        '<button class="soft removeItem" data-remove>Retirar item</button>',
      );
      card.querySelector("[data-remove]").onclick = () => {
        restore(i, picks[i].some(Boolean));
        update();
      };
    });
  }
  function show() {
    if (local && doc.display) {
      doc.mode = doc.display.mode;
      if (doc.mode === "service")
        for (const l of doc.lines) for (const o of l.options) o.sale = o.cost;
    }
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
     ) => `<div class=option>${pics(o.photos)}<label>${esc(o.name)}<br>${doc.mode === "total" ? (j ? "Alternativa" : "Incluída no orçamento") : "<strong>" + money(o.sale) + "</strong> · " + (j ? (o.sale > l.options[0].sale ? "+" : "") + money(o.sale - l.options[0].sale) : "Incluída no orçamento")}
 <input data-i="${i}" data-j="${j}" ${l.qty === 1 ? 'type=radio name="line' + i + '" ' + (!j ? "checked" : "") : "type=number inputmode=numeric min=0 step=1 max=" + l.qty + " value=" + picks[i][j]}></label></div>`,
   )
   .join("")}<strong id="qty${i}"></strong></article>`,
        )
        .join("") +
      "<h2>Resumo das escolhas</h2><div id=summary></div><label>Observações do responsável<textarea id=comments maxlength=1000></textarea></label><p>Esta aprovação não confirma compra nem pagamento.</p><p id=total role=status></p><button id=approve disabled>Aprovar orçamento e enviar escolhas</button>";
    if (collective) {
      $("comments").parentElement.insertAdjacentHTML(
        "beforebegin",
        `
        <form id="familyContact" autocomplete="off">
          <h2>Identificação da família</h2>
          <p>Suas escolhas são individuais. A equipe usará os dados para conferir o pedido e combinar o pagamento. Envie uma vez por aluno.</p>
          <label>Responsável<input name="adult" required minlength="2" maxlength="100"></label>
          <label>Aluno<input name="student" required minlength="2" maxlength="100"></label>
          <label>WhatsApp com DDD<input id="familyPhone" name="phone" type="tel" required maxlength="24" placeholder="(11) 99999-9999"></label>
          <label>E-mail (opcional)<input name="email" type="email" maxlength="180"></label>
        </form>`,
      );
      $("familyContact").onsubmit = (e) => e.preventDefault();
    }
    if (doc.flexible) setupFlexible();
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
    if ((!pilot && !cfg?.choicesEnabled) || !/^[a-f0-9]{64}$/.test(secret))
      throw Error();
    doc = await rpc("open");
    if (doc.accepted) return done(doc);
    show();
  } catch {
    status.textContent =
      "Orçamento indisponível. Confira a conexão ou solicite um novo link.";
  }
})();
