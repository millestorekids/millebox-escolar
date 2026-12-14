async function productImage(file, small = false) {
  if (
    !file ||
    !/^image\/(jpeg|png|webp)$/.test(file.type) ||
    file.size > 16000000
  )
    throw Error("Selecione JPG, PNG ou WebP de até 16 MB.");
  const img = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    for (
      let size = small ? 520 : 1280;
      size >= 160;
      size = Math.floor(size * 0.7)
    ) {
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.78),
      );
      if (blob && blob.size <= (small ? 89000 : 395000)) {
        if (!small) return blob;
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      }
    }
    throw Error("Imagem muito grande.");
  } finally {
    img.close();
  }
}
