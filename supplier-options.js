function supplierOptions(card, index) {
  const add = document.createElement("button");
  add.type = "button";
  add.className = "soft";
  add.textContent = "＋ Oferecer variação";
  card.append(add);
  add.onclick = () => {
    const row = document.createElement("fieldset");
    row.dataset.option = index;
    row.innerHTML =
      '<legend>Opção para revisão</legend><label>Descrição<input name=description required maxlength=150></label><label>Preço (R$)<input name=amount inputmode=decimal required></label><label>Marca<input name=variantBrand maxlength=120></label><label>Modelo<input name=model maxlength=120></label><label>Cor<input name=color maxlength=120></label><label>Personagem ou tema<input name=theme maxlength=120></label><label><input type=checkbox name=available checked> Disponível</label><label>Até três fotos<input type=file multiple accept="image/jpeg,image/png,image/webp"></label><small></small><button type=button class=danger>Remover opção</button>';
    row.querySelector("button").onclick = () => row.remove();
    const file = row.querySelector("[type=file]");
    row.photos = [];
    file.onchange = async () => {
      row.photos = [];
      file.setCustomValidity("Aguarde o processamento");
      try {
        if (file.files.length > 3) throw Error();
        row.photos = await Promise.all(
          [...file.files].map((f) => productImage(f, true)),
        );
        file.setCustomValidity("");
        row.querySelector("small").textContent =
          row.photos.length + " foto(s) pronta(s)";
      } catch {
        file.setCustomValidity("Confira as imagens. Máximo de três.");
        file.reportValidity();
      }
    };
    card.insertBefore(row, add);
  };
}
function supplierValues(form) {
  return [...form.querySelectorAll("[data-option]")].map((row) => {
    const value = (k) => row.querySelector("[name=" + k + "]").value.trim(),
      raw = value("amount");
    if (
      !value("description") ||
      !/^\d{1,7}([,.]\d{1,2})?$/.test(raw) ||
      Number(raw.replace(",", ".")) <= 0
    )
      throw Error();
    return {
      index: Number(row.dataset.option),
      name: value("description"),
      brand: value("variantBrand"),
      color: value("color"),
      model: value("model"),
      theme: value("theme"),
      cost: Math.round(Number(raw.replace(",", ".")) * 100),
      available: row.querySelector("[name=available]").checked,
      photos: row.photos,
    };
  });
}
