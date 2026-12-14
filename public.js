(async () => {
  const config = window.milleboxTest;
  const $ = (id) => document.getElementById(id);
  const form = $("parentForm"),
    status = $("feedback");
  const active = !!config?.parentsEnabled;
  async function rpc(path, payload) {
    if (!active) throw Error();
    const response = await fetch(config.url + "/rest/v1/rpc/" + path, {
      method: "POST",
      headers: { apikey: config.key, "Content-Type": "application/json" },
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data.error) throw Error(data.error);
    return data;
  }
  if (!form) {
    const secret = location.hash.slice(1);
    try {
      if (!/^[a-f0-9]{64}$/.test(secret)) throw Error();
      const quote = await rpc("mb_view_estimate", { secret });
      const section = $("estimate");
      status.textContent =
        "Consulta disponível até " +
        new Date(quote.valid_until).toLocaleString("pt-BR", {
          timeZone: "America/Sao_Paulo",
        }) +
        " (Brasília).";
      const h = document.createElement("h2");
      h.textContent =
        "Total • " +
        (quote.total / 100).toLocaleString("pt-BR", {
          currency: "BRL",
          style: "currency",
        });
      section.append(h);
      for (const line of quote.lines) {
        const row = document.createElement("article");
        row.textContent = line.qty + " × " + line.name;
        section.append(row);
      }
      section.hidden = false;
    } catch {
      status.textContent =
        "Orçamento indisponível. Confira a conexão ou solicite um novo link à equipe.";
    }
    return;
  }
  const submit = form.querySelector("button");
  if (!active) {
    status.textContent =
      "Prévia para avaliação. O recebimento ainda não está ativo. Não informe dados reais.";
    submit.disabled = true;
    return;
  }
  submit.disabled = false;
  $("upload").onchange = () => {
    $("photo").value = "";
  };
  $("photo").onchange = () => {
    $("upload").value = "";
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    const person = Object.fromEntries(new FormData(form));
    for (const k of Object.keys(person)) person[k] = person[k].trim();
    person.consent = form.elements.consent.checked;
    person.whatsapp = person.whatsapp.replace(/\D/g, "");
    const error = $("error");
    if (!/^(55)?[1-9][0-9]{9,10}$/.test(person.whatsapp)) {
      error.textContent = "Confira o WhatsApp com DDD.";
      return;
    }
    const file = $("upload").files[0] || $("photo").files[0];
    if (
      !file ||
      !["application/pdf", "image/jpeg", "image/png"].includes(file.type) ||
      file.size > 4194304
    ) {
      error.textContent = "Selecione um PDF, JPG ou PNG de até 4 MB.";
      return;
    }
    submit.disabled = true;
    error.textContent = "Enviando sua lista…";
    try {
      const encoded = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const result = await rpc("mb_submit_list", {
        person,
        file_type: file.type,
        encoded,
      });
      if (!result.received) throw Error();
      form.reset();
      form.hidden = true;
      status.textContent =
        "Lista recebida! A equipe da MilleStore Kids entrará em contato pelo WhatsApp informado.";
      scrollTo(0, 0);
    } catch (e) {
      error.textContent =
        e.message === "limit"
          ? "Limite de envios atingido. Tente mais tarde."
          : "Envio não confirmado. Confira os dados, o arquivo e a conexão.";
      submit.disabled = false;
    }
  };
})();
