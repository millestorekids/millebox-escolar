(async () => {
  const $ = (id) => document.getElementById(id);
  const form = document.querySelector("form"),
    notice = $("notice");
  const secret = location.hash.slice(1),
    config = window.milleboxTest;
  if (!/^[0-9a-f]{64}$/.test(secret)) {
    notice.textContent =
      "Link incompleto. Abra o link original enviado pela loja.";
    return;
  }
  if (!config?.portalEnabled || !await pilotAllows("supplier",secret)) {
    notice.textContent =
      "Portal indisponível neste ambiente. Fale com a equipe que enviou o link.";
    return;
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret),
  );
  const key = "mb-resposta:" + Array.from(new Uint8Array(digest)).join("-");
  async function rpc(offers, conditions, started = false, proposals = []) {
    const r = await fetch(
      config.url +
        "/rest/v1/rpc/" +
        (proposals.length ? "mb_supplier_options" : "mb_supplier_quote"),
      {
        method: "POST",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        redirect: "error",
        headers: { apikey: config.key, "Content-Type": "application/json" },
        body: JSON.stringify(
          proposals.length
            ? { secret, offers, conditions, proposals }
            : { secret, offers, conditions, started },
        ),
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!r.ok) throw Error(r.status === 400 ? "invalid" : "network");
    const body = await r.json();
    if (body.error) throw Error(body.error);
    return body;
  }
  function closed() {
    form.replaceChildren();
    form.hidden = true;
    try {
      localStorage.removeItem(key);
    } catch {}
    notice.textContent = "Resposta recebida. Esta solicitação está encerrada.";
  }
  let result;
  try {
    result = await rpc();
  } catch (e) {
    notice.textContent =
      e.message === "invalid"
        ? "Link inválido, vencido ou revogado. Solicite um novo link."
        : "Não foi possível abrir a cotação. Confira a internet e recarregue a página.";
    return;
  }
  if (result.answered) return closed();
  const items = result.items;
  $("shop").textContent = [result.shop, result.label]
    .filter(Boolean)
    .join(" • ");
  const terms = Object.fromEntries(
    Array.from($("terms").querySelectorAll("input,select"), (t) => [t.name, t]),
  );
  terms.valid.min = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());

  notice.textContent =
    "Informe o preço de uma unidade em reais ou marque o material indisponível.";
  $("deadline").textContent =
    "Responda até " +
    new Date(result.expires_at).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    }) +
    " (Brasília).";
  let draft = [];
  try {
    draft = JSON.parse(localStorage.getItem(key) || "[]") || [];
  } catch {}
  if (draft.valuesList) {
    for (const [k, t] of Object.entries(terms))
      t.value = draft.fields[k] ?? t.value;
    draft = draft.valuesList;
  }
  const cards = items.map((item, n) => {
    const card = document.createElement("section");
    card.innerHTML = `<small>ITEM ${n + 1} DE ${items.length}</small><h2></h2><p></p>
 <label>Preço unitário (R$)<input name="price" inputmode="decimal" autocomplete="off" placeholder="Sem resposta" maxlength=10></label>
 <label><input type=checkbox name=out> Indisponível</label>
 <label>Marca disponível<input name=brand maxlength=120></label><label>Produto alternativo<input name=alternative maxlength=300></label><label>Observações<input name=note maxlength=500></label><b></b>`;
    card.querySelector("h2").textContent = item.qty + " × " + item.name;
    card.querySelector("p").textContent = item.detail;
    const [price, out, brand, alternative, note] =
      card.querySelectorAll("input");
    const saved = draft[n] || {};
    price.value = saved.price || "";
    out.checked = !!saved.out;
    brand.value = saved.brand || "";
    alternative.value = saved.alternative || "";
    note.value = saved.note || "";
    if (config.choicesEnabled) supplierOptions(card, n);
    $("materials").append(card);
    return {
      price,
      out,
      brand,
      alternative,
      note,
      total: card.querySelector("b"),
    };
  });
  function conditions() {
    const amount = (t, max) => {
      const n = /^\d+([,.]\d{1,2})?$/.test(t.value.trim())
        ? Math.round(Number(t.value.trim().replace(",", ".")) * 100)
        : NaN;
      t.setCustomValidity(
        !Number.isFinite(n) || n > max ? "Valor inválido" : "",
      );
      return n || 0;
    };
    terms.freight.disabled = terms.mode.value === "Retirada";
    return {
      mode: terms.mode.value,
      lead: terms.lead.value.trim(),
      valid: terms.valid.value,
      freight: terms.freight.disabled ? 0 : amount(terms.freight, 99999999),
      discount: amount(terms.discount, 10000),
    };
  }
  function read(persist) {
    let count = 0,
      sum = 0;
    const values = cards.map(
      ({ price, out, brand, alternative, note, total }, n) => {
        price.disabled = out.checked;
        const raw = price.value.trim();
        const cents = /^\d{1,7}([,.]\d{1,2})?$/.test(raw)
          ? Math.round(Number(raw.replace(",", ".")) * 100)
          : 0;
        price.setCustomValidity(
          !out.checked && raw && !cents
            ? "Informe um preço maior que zero, como 12,50."
            : "",
        );
        if (out.checked || cents) count++;
        const subtotal = out.checked ? 0 : cents * items[n].qty;
        sum += subtotal;
        total.textContent = subtotal ? "Total • " + money(subtotal) : "";
        return {
          price: price.value,
          out: out.checked,
          brand: brand.value,
          alternative: alternative.value,
          note: note.value,
          cents: out.checked ? null : cents,
        };
      },
    );
    const t = conditions();
    sum = sum - Math.round((sum * t.discount) / 10000) + t.freight;
    $("count").textContent =
      count + " de " + items.length + " respondidos · " + money(sum);
    document.querySelector("progress").value = count / items.length;
    if (persist)
      try {
        localStorage.setItem(
          key,
          JSON.stringify({
            valuesList: values,
            fields: Object.fromEntries(
              Object.entries(terms).map(([k, t]) => [k, t.value]),
            ),
          }),
        );
        $("saved").textContent =
          "Rascunho neste aparelho. Envie para concluir.";
      } catch {
        $("saved").textContent =
          "Não foi possível salvar localmente. Mantenha esta página aberta.";
      }
    return values.map(({ cents, brand, note, alternative }) =>
      cents === 0 ? null : { cents, brand, note, alternative },
    );
  }
  function money(value) {
    return (value / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }
  form.hidden = false;
  read(false);
  let started = false;
  form.oninput = () => {
    read(true);
    if (!started) {
      started = true;
      rpc(undefined, undefined, true).catch(() => (started = false));
    }
  };
  const modal = document.querySelector("dialog");
  $("back").onclick = () => modal.close();
  form.onsubmit = (e) => {
    e.preventDefault();
    const offers = read(true),
      t = conditions();
    if (!form.reportValidity()) return;
    let proposals = [];
    if (config.choicesEnabled) {
      try {
        proposals = supplierValues(form);
      } catch {
        $("saved").textContent = "Confira descrições e preços das opções.";
        return;
      }
      for (const v of proposals)
        offers[v.index] ??= {
          cents: v.cost,
          alternative: "Variações para revisão",
          brand: "",
          note: "Conferir disponibilidade",
        };
    }
    if (!offers.some(Boolean) || !t.lead) {
      $("saved").textContent = "Responda ao menos um item e preencha o prazo.";
      return;
    }
    $("review").replaceChildren();
    const add = (text) => {
      const p = document.createElement("p");
      p.textContent = text;
      $("review").append(p);
    };
    offers.forEach((o, j) =>
      add(
        items[j].qty +
          " × " +
          items[j].name +
          " · " +
          (!o
            ? "Sem resposta"
            : o.cents === null
              ? "Indisponível"
              : money(o.cents)) +
          (o ? " " + [o.brand, o.alternative, o.note].join(" ") : ""),
      ),
    );
    add(
      t.mode +
        " · " +
        t.lead +
        " · Frete " +
        money(t.freight) +
        " · Desconto " +
        t.discount / 100 +
        "% · Validade " +
        t.valid.split("-").reverse().join("/"),
    );
    for (const v of proposals)
      add(
        v.name +
          " · " +
          money(v.cost) +
          " · " +
          v.photos.length +
          " foto(s) para revisão",
      );
    add($("count").textContent);
    if (offers.includes(null))
      add(
        "Envio parcial. As linhas sem resposta ficarão pendentes. O envio é definitivo.",
      );
    modal.showModal();
    $("send").onclick = async () => {
      modal.close();
      form.inert = true;
      $("saved").textContent = "Enviando…";
      try {
        const sent = await rpc(offers, t, false, proposals);
        if (!sent.answered) throw Error();
        closed();
      } catch (e) {
        $("saved").textContent =
          e.message === "limit"
            ? "Aguarde um minuto e tente novamente."
            : "Envio não confirmado. Confira a conexão, o prazo e a validade.";
      } finally {
        form.inert = false;
      }
    };
  };
})();
