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
  if (!config?.portalEnabled) {
    notice.textContent =
      "Portal indisponível neste ambiente. Fale com a equipe que enviou o link.";
    return;
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret),
  );
  const key = "mb-resposta:" + Array.from(new Uint8Array(digest)).join("-");
  async function rpc(offers) {
    const r = await fetch(config.url + "/rest/v1/rpc/mb_supplier_quote", {
      method: "POST",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      redirect: "error",
      headers: { apikey: config.key, "Content-Type": "application/json" },
      body: JSON.stringify({ secret, offers }),
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw Error(r.status === 400 ? "invalid" : "network");
    return r.json();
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
  const cards = items.map((item, n) => {
    const card = document.createElement("section");
    card.innerHTML = `<small>ITEM ${n + 1} DE ${items.length}</small><h2></h2><p></p>
 <label>Preço unitário (R$)<input name="price" inputmode="decimal" autocomplete="off" placeholder="0,00" required maxlength=10></label>
 <label><input type=checkbox name=out> Indisponível</label>
 <label>Marca disponível<input name=brand maxlength=120></label><label>Observações<input name=note maxlength=500></label><b></b>`;
    card.querySelector("h2").textContent = item.qty + " × " + item.name;
    card.querySelector("p").textContent = item.detail;
    const [price, out, brand, note] = card.querySelectorAll("input");
    const saved = draft[n] || {};
    price.value = saved.price || "";
    out.checked = !!saved.out;
    brand.value = saved.brand || "";
    note.value = saved.note || "";
    $("materials").append(card);
    return { price, out, brand, note, total: card.querySelector("b") };
  });
  function read(persist) {
    let count = 0,
      sum = 0;
    const values = cards.map(({ price, out, brand, note, total }, n) => {
      price.disabled = out.checked;
      const raw = price.value.trim();
      const cents = /^\d{1,7}([,.]\d{1,2})?$/.test(raw)
        ? Math.round(Number(raw.replace(",", ".")) * 100)
        : 0;
      price.setCustomValidity(
        !out.checked && !cents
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
        note: note.value,
        cents: out.checked ? null : cents,
      };
    });
    $("count").textContent =
      count + " de " + items.length + " respondidos · " + money(sum);
    document.querySelector("progress").value = count / items.length;
    if (persist)
      try {
        localStorage.setItem(key, JSON.stringify(values));
        $("saved").textContent =
          "Rascunho neste aparelho. Envie para concluir.";
      } catch {
        $("saved").textContent =
          "Não foi possível salvar localmente. Mantenha esta página aberta.";
      }
    return values.map(({ cents, brand, note }) => ({ cents, brand, note }));
  }
  function money(value) {
    return (value / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }
  form.hidden = false;
  read(false);
  form.oninput = () => read(true);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const offers = read(true);
    if (
      !form.reportValidity() ||
      !confirm("Enviar resposta definitiva? " + $("count").textContent)
    )
      return;
    form.inert = true;
    $("saved").textContent = "Enviando…";
    try {
      const sent = await rpc(offers);
      if (sent.answered !== true) throw Error();
      closed();
    } catch {
      $("saved").textContent =
        "Envio não confirmado. Confira a conexão e a validade do link antes de tentar novamente.";
    } finally {
      form.inert = false;
    }
  };
})();
