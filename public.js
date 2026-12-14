(async () => {
  const config = window.milleboxTest;
  const $ = (id) => document.getElementById(id);
  const form = $("parentForm"),
    status = $("feedback");
  const active = !!config?.parentsEnabled;
  async function rpc(path, payload) {
    if (!active) throw Error();
    const response = await fetch(config.url + "/rest/v1/rpc/piloto23_" + path, {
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
  const submit = form.querySelector('[type="submit"]');
  const validFile = (file) =>
    file &&
    ["application/pdf", "image/jpeg", "image/png"].includes(file.type) &&
    file.size >= 16 &&
    file.size <= 4194304;
  let imageUrl;
  function clearAttachment() {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = null;
    $("thumbnail").removeAttribute("src");
    $("thumbnail").hidden = true;
    $("attachment").hidden = true;
    $("fileSummary").textContent = "";
    $("error").textContent = "";
  }
  for (const [field, other] of [
    ["upload", "photo"],
    ["photo", "upload"],
  ]) {
    $(field).onchange = () => {
      const file = $(field).files[0];
      if (!file && $(other).files.length) return;
      clearAttachment();
      $(other).value = "";
      if (!file) return;
      if (!validFile(file)) {
        $(field).value = "";
        $("error").textContent = "Selecione um PDF, JPG ou PNG de até 4 MB.";
        return;
      }
      $("attachment").hidden = false;
      $("fileSummary").textContent =
        file.name +
        " • " +
        Math.ceil(file.size / 1024).toLocaleString("pt-BR") +
        " KB";
      if (file.type !== "application/pdf") {
        imageUrl = URL.createObjectURL(file);
        $("thumbnail").src = imageUrl;
        $("thumbnail").hidden = false;
      }
    };
  }
  $("clearFile").onclick = () => {
    $("upload").value = $("photo").value = "";
    clearAttachment();
    $("upload").focus();
  };
  if (!active) {
    status.textContent =
      "Prévia para avaliação. O recebimento ainda não está ativo. Não informe dados reais.";
  }
  submit.disabled = !active;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!active || submit.disabled) return;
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
    if (!validFile(file)) {
      error.textContent = "Selecione um PDF, JPG ou PNG de até 4 MB.";
      return;
    }
    submit.disabled =
      $("clearFile").disabled =
      $("photo").disabled =
      $("upload").disabled =
        true;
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
      clearAttachment();
      form.reset();
      form.hidden = true;
      status.textContent =
        "Lista recebida! A equipe da MilleStore Kids entrará em contato pelo WhatsApp informado.";
      scrollTo(0, 0);
    } catch (e) {
      error.textContent =
        e.message === "codigo" ? "Código inválido ou vencido. Confira o código do piloto." : e.message === "limit"
          ? "Limite de envios atingido. Tente mais tarde."
          : "Envio não confirmado. Confira os dados, o arquivo e a conexão.";
      submit.disabled =
        $("clearFile").disabled =
        $("photo").disabled =
        $("upload").disabled =
          false;
    }
  };
})();
