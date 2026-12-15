(() => {
  const cfg = window.milleboxTest,
    local = !cfg.syncEnabled,
    $ = (id) => document.getElementById(id),
    scope = location.hash.slice(1);
  const safe = (s) =>
    String(s ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const money = (n) =>
    (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const norm = (s) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const info = (k) =>
    [k.school, k.year, k.grade, k.group].filter(Boolean).join(" · ");
  let kits = [],
    kit,
    cart,
    total,
    requestId;
  $("pilot").hidden = !local;
  async function api(op, doc = {}) {
    if (local) return shopLocal(scope, op, doc);
    if (!cfg.shopEnabled) throw Error();
    const res = await fetch(cfg.url + "/rest/v1/rpc/mb_shop", {
      method: "POST",
      headers: { apikey: cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ op, doc }),
    });
    if (!res.ok) throw Error();
    return res.json();
  }
  function show(id) {
    for (const x of ["browse", "custom", "checkout", "done"])
      $(x).hidden = x !== id;
    window.scrollTo(0, 0);
  }
  function cards() {
    const terms = norm($("filter").value).trim().split(/\s+/);
    $("cards").innerHTML =
      kits
        .map((k, i) => {
          if (!terms.every((t) => norm(k.title + " " + info(k)).includes(t)))
            return "";
          const price = k.items.reduce(
            (a, x) => a + x.qty * Math.min(...x.options.map((v) => v.price)),
            0,
          );
          return (
            "<article><small>" +
            safe(k.school) +
            "</small><h2>" +
            safe(k.title) +
            "</h2><p>" +
            safe([k.year, k.grade, k.group].join(" · ")) +
            "</p><p>" +
            k.items.length +
            " materiais · Kit a partir de <b>" +
            money(price) +
            '</b></p><button data-kit="' +
            i +
            '">Escolher materiais →</button></article>'
          );
        })
        .join("") ||
      "<p>Nenhum kit encontrado. Confira a busca ou fale com a escola.</p>";
  }
  $("filter").oninput = cards;
  $("cards").onclick = (e) => {
    if (!e.target.hasAttribute("data-kit")) return;
    kit = kits[e.target.dataset.kit];
    $("heading").textContent = kit.title;
    $("school").textContent = info(kit);
    $("items").innerHTML = kit.items
      .map(
        (x, i) =>
          '<article><img hidden alt="Foto do material"><small>ITEM ' +
          (i + 1) +
          " · " +
          x.qty +
          " na lista</small><h2>" +
          safe(x.name) +
          "</h2><label>Opção<select>" +
          x.options
            .map(
              (v, j) =>
                '<option value="' +
                j +
                '">' +
                safe(v.label) +
                " · " +
                money(v.price) +
                "</option>",
            )
            .join("") +
          '</select></label><div class="line"><label>Qtd. <input type="number" required min="0" max="' +
          x.qty +
          '" value="' +
          x.qty +
          '"></label><b></b></div></article>',
      )
      .join("");
    show("custom");
    update();
  };
  function update() {
    cart = [];
    total = 0;
    let valid = true;
    Array.from($("items").children).forEach((el, i) => {
      const j = Number(el.querySelector("select").value),
        v = kit.items[i].options[j],
        input = el.querySelector("input"),
        qty = input.valueAsNumber;
      const img = el.querySelector("img");
      img.hidden = !/^data:image\/jpeg;base64,/.test(v.image);
      if (!img.hidden && img.src !== v.image) img.src = v.image;
      if (!input.validity.valid) {
        valid = false;
        el.querySelector("b").textContent = "Confira a quantidade";
        return;
      }
      el.querySelector("b").textContent = money(qty * v.price);
      if (qty) {
        cart.push({ i, j, qty });
        total += qty * v.price;
      }
    });
    $("sum").innerHTML =
      cart.length +
      " de " +
      kit.items.length +
      " itens<br><b>" +
      money(total) +
      "</b>";
    $("next").disabled = !valid || !cart.length;
  }
  $("items").oninput = update;
  for (const action of ["full", "clear"])
    $(action).onclick = () => {
      $("items")
        .querySelectorAll("input")
        .forEach((el) => (el.value = action === "full" ? el.max : 0));
      update();
    };
  $("back").onclick = () => show("browse");
  $("change").onclick = () => show("custom");
  $("next").onclick = () => {
    update();
    if ($("next").disabled) return;
    $("receipt").innerHTML =
      "<h2>" +
      safe(kit.title) +
      "</h2>" +
      safe(info(kit)) +
      cart
        .map(({ i, j, qty }) => {
          const x = kit.items[i],
            v = x.options[j];
          return (
            '<div class="line"><span>' +
            qty +
            " × " +
            safe(x.name) +
            " · " +
            safe(v.label) +
            "</span><b>" +
            money(v.price * qty) +
            "</b></div>"
          );
        })
        .join("") +
      '<div class="line">Total dos materiais<b>' +
      money(total) +
      "</b></div>";
    $("error").textContent = "";
    show("checkout");
  };
  document.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target,
      b = form.querySelector("button");
    if (b.disabled) return;
    const v = Object.fromEntries(new FormData(form));
    v.phone = v.phone.replace(/\D/g, "").replace(/^55(?=\d{11}$)/, "");
    if (
      !/^[1-9]{2}9\d{8}$/.test(v.phone) ||
      v.adult.trim().length < 2 ||
      !v.student.trim()
    ) {
      $("error").textContent = "Confira os nomes e o celular com DDD.";
      return;
    }
    b.disabled = true;
    $("change").disabled = true;
    requestId ??= crypto.randomUUID();
    try {
      const r = await api("order", {
        ...v,
        id: requestId,
        revision: kit.revision,
        cart,
        total,
      });
      if (r.id !== requestId || r.total !== total) throw Error();
      const code = requestId.slice(0, 8);
      $("code").textContent =
        "Referência " + code + " · " + money(total) + " · " + v.mode;
      $("wa").href =
        "https://wa.me/" +
        kit.phone +
        "?text=" +
        encodeURIComponent(
          "Olá! Gostaria de confirmar a solicitação MilleBox " +
            code +
            " de " +
            money(total) +
            ".",
        );
      form.reset();
      show("done");
    } catch {
      $("error").textContent =
        "Envio não confirmado. Confira com a loja antes de repetir. A oferta pode ter mudado. Referência " +
        requestId.slice(0, 8);
      b.disabled = false;
      $("change").disabled = false;
    }
  };
  api("catalog")
    .then((data) => {
      kits = data;
      cards();
    })
    .catch(
      () =>
        ($("cards").textContent =
          "Vitrine indisponível. Confira o link e a conexão."),
    );
})();
