(async () => {
  const cfg = window.milleboxTest,
    secret = location.hash.slice(1),
    form = document.querySelector("form"),
    status = document.querySelector("#status"),
    review = document.querySelector("#review"),
    send = document.querySelector("#send");
  const local = !cfg.syncEnabled && !cfg.schoolPilot;
  // Dois convites abertos na mesma aba diferem apenas pelo fragmento.
  window.addEventListener("hashchange", () => {
    if (location.hash.slice(1) === secret) return;
    form.hidden = true;
    form.reset();
    location.reload();
  });
  async function submit(doc = null) {
    if (location.hash.slice(1) !== secret) return;
    if (!/^[a-f0-9]{64}$/.test(secret)) return;
    if (local) {
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(secret),
      );
      const key =
        "mb31:" +
        Array.from(new Uint8Array(digest), (x) =>
          x.toString(16).padStart(2, "0"),
        ).join("");
      return navigator.locks.request(key, () => {
        const row = JSON.parse(localStorage.getItem(key));
        if (
          !row ||
          row.revoked ||
          row.submission ||
          Date.parse(row.expires) <= Date.now()
        )
          return;
        if (!doc) return { title: row.title };
        row.submission = doc;
        localStorage.setItem(key, JSON.stringify(row));
        return { ok: true };
      });
    }
    if (!cfg.schoolsEnabled) return;
    const r = await fetch(cfg.url + "/rest/v1/rpc/mb_school_submit", {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ secret, doc }),
    });
    if (!r.ok) throw Error();
    return r.json();
  }
  try {
    const data = await submit();
    if (!data?.title) throw Error();
    document.querySelector("#school").textContent = data.title;
    status.textContent = local
      ? "Homologação local • somente neste navegador."
      : cfg.schoolPilot ? "Homologação integrada • use apenas materiais de teste." : "Confira a escola antes de enviar.";
    form.hidden = false;
  } catch {
    status.textContent =
      "Convite indisponível. Confira a conexão, a validade ou solicite outro link.";
    return;
  }
  let reviewed = "";
  form.oninput = () => {
    reviewed = "";
    review.textContent = "";
    send.textContent = "Revisar lista";
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (send.disabled) return;
    const v = Object.fromEntries(new FormData(form));
    const rows = v.materials
      .split(/\r?\n/)
      .map((text, index) => ({ text: text.trim(), line: index + 1 }))
      .filter((row) => row.text);
    const items = rows.map(({ text: t }) => {
      const m = t.match(/^([1-9]\d{0,3})\s+(?:[x×]\s+)?(.+)$/i);
      return m && { qty: Number(m[1]), name: m[2].trim() };
    });
    const bad = items.findIndex((i) => !i?.name || i.name.length > 240);
    if (!v.grade.trim() || bad >= 0 || !items.length || items.length > 500) {
      review.textContent =
        bad >= 0
          ? "Confira a linha " +
            rows[bad].line +
            ". Use quantidade de 1 a 9999 e descrição de até 240 caracteres."
          : "Confira a série e informe de 1 a 500 materiais.";
      return;
    }
    const doc = {
      grade: v.grade.trim(),
      year: v.year,
      group: v.group.trim(),
      items,
    };
    const serialized = JSON.stringify(doc);
    // A 007 mede jsonb::text em UTF-8. O PostgreSQL acrescenta espaços
    // após cada separador dos objetos e do array, sem alterar as strings.
    const spaces = 7 + items.length * 3 + (items.length - 1);
    if (new TextEncoder().encode(serialized).length + spaces > 250000) {
      review.textContent =
        "A lista ultrapassa o tamanho máximo. Encurte as descrições dos materiais e revise novamente.";
      return;
    }
    if (reviewed !== serialized) {
      reviewed = serialized;
      review.textContent =
        items.length +
        " materiais\n" +
        items.map((i) => i.qty + " × " + i.name).join("\n") +
        "\n";
      send.textContent = "Confirmar envio";
      return;
    }
    const controls = form.querySelectorAll("input, textarea, button");
    for (const control of controls) control.disabled = true;
    send.textContent = "Enviando…";
    try {
      if (!(await submit(doc))?.ok) throw Error();
      form.hidden = true;
      status.textContent =
        "Lista recebida para revisão • " + items.length + " materiais.";
    } catch {
      review.textContent =
        "Envio não confirmado. Confira com a equipe antes de tentar novamente.";
      reviewed = "";
      send.textContent = "Revisar lista";
      for (const control of controls) control.disabled = false;
    }
  };
})();
