const authKey = key + ":auth:" + URLBASE;
let remembered = false;
let expiryTimer;
function lockAccount() {
  clearTimeout(expiryTimer);
  clearTimeout(timer);
  sessionStore().removeItem(authKey);
  session = null;
  loginScreen("Sessão encerrada. Entre novamente.");
}
function scheduleRefresh() {
  clearTimeout(expiryTimer);
  if (!session?.expires_at) return;
  expiryTimer = setTimeout(
    async () => {
      try {
        await refresh();
      } catch {
        if (
          session &&
          navigator.onLine &&
          session.expires_at <= Date.now() / 1000
        )
          lockAccount();
        else if (session) expiryTimer = setTimeout(scheduleRefresh, 30000);
      }
    },
    Math.max(1000, session.expires_at * 1000 - Date.now() - 55000),
  );
}
function sessionStore() {
  return remembered ? localStorage : sessionStorage;
}
function rememberSession() {
  sessionStore().setItem(authKey, JSON.stringify(session));
  scheduleRefresh();
}
function loginScreen(message = "") {
  modal.close();
  $("form").replaceChildren();
  document.body.classList.add("locked");
  $("view").replaceChildren();
  $("nav").replaceChildren();
  $("heading").textContent = "";
  $("avatar").replaceChildren();
  $("gate").replaceChildren($("access").content.cloneNode(true));
  $("login").onsubmit = login;
  $("loginMessage").textContent = message;
  $("login").elements.email.value =
    localStorage.getItem(authKey + ":email") || "";
  $("login").elements.recall.checked = !!$("login").elements.email.value;
}
function enterPanel() {
  $("gate").replaceChildren();
  document.body.classList.remove("locked");
  $("avatar").hidden = !session;
  go(window.milleboxTest.saasPreview && !tenant ? 16 : 0);
  if (session) {
    drawAvatar();
    sync().then(pollQuotes).then(sendPhotos);
  }
}
async function boot() {
  if (!URLBASE || !publishable)
    return loginScreen("Serviço de autenticação indisponível.");
  try {
    remembered = !!localStorage.getItem(authKey);
    session = JSON.parse(sessionStore().getItem(authKey));
    if (!session?.access_token || (!window.milleboxTest.saasPreview && (!box.owner || session.user.id !== box.owner)))
      throw Error();
    await refresh();
    const user = await req("/auth/v1/user");
    if (user.id !== (window.milleboxTest.saasPreview ? session.user.id : box.owner)) throw Error();
    session.user = user;
    if(window.milleboxTest.saasPreview) await prepareWorkspace();
    rememberSession();
  } catch {
    clearTimeout(expiryTimer);
    session = null;
    return loginScreen(
      navigator.onLine ? "" : "Conecte-se para validar sua sessão.",
    );
  }
  enterPanel();
}
async function logout() {
  if (busy) return notify("Aguarde a sincronização.");
  if (failed)
    return notify("Baixe o backup e resolva a falha local antes de sair.");
  const token = headers();
  localStorage.removeItem(authKey);
  sessionStorage.removeItem(authKey);
  session = null;
  clearTimeout(timer);
  clearTimeout(expiryTimer);
  loginScreen();
  $("login").querySelector("button").disabled = true;
  try {
    await fetch(URLBASE + "/auth/v1/logout?scope=local", {
      method: "POST",
      headers: token,
      signal: AbortSignal.timeout(5000),
    });
  } catch {
  } finally {
    location.reload();
  }
}
addEventListener("storage", (e) => {
  if (
    remembered &&
    session &&
    e.key === authKey &&
    (!e.newValue || JSON.parse(e.newValue).user.id !== session.user.id)
  )
    location.reload();
});
addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
function drawAvatar() {
  const user = session.user;
  const name = String(
    user.user_metadata?.display_name || user.email || "Perfil",
  );
  const avatar = $("avatar");
  avatar.title = name;
  avatar.textContent = name.slice(0, 1).toUpperCase();
  const photo = localStorage.getItem(authKey + ":photo:" + user.id);
  if (photo) {
    const img = new Image();
    img.alt = "";
    img.src = photo;
    avatar.replaceChildren(img);
  }
}
async function thumbnail(file) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5242880
  )
    throw Error();
  const img = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 160;
  const side = Math.min(img.width, img.height);
  canvas
    .getContext("2d")
    .drawImage(
      img,
      (img.width - side) / 2,
      (img.height - side) / 2,
      side,
      side,
      0,
      0,
      160,
      160,
    );
  img.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}
async function updateUser(body) {
  await refresh();
  const user = await req("/auth/v1/user", {
    method: "PUT",
    body: JSON.stringify(body),
  });
  if (user.id !== session.user.id) throw Error();
  session.user = user;
  rememberSession();
  drawAvatar();
}
function profile() {
  const user = session.user;
  edit(
    "Meu perfil",
    "<p>" +
      esc(user.email) +
      "</p>" +
      field(
        "display",
        "Nome de exibição",
        user.user_metadata?.display_name || "",
        "text",
        "maxlength=60",
      ) +
      '<label>Foto neste aparelho<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label><small>JPG, PNG ou WebP de até 5 MB</small><label><input type=checkbox name=removePhoto> Remover foto</label><div class=bar>' +
      button("Alterar senha", "password", "soft") +
      button("Sair", "logout", "soft") +
      "</div>",
    async (v) => {
      const keyPhoto = authKey + ":photo:" + user.id;
      let photo;
      try {
        if (v.photo.size && !v.removePhoto) photo = await thumbnail(v.photo);
      } catch {
        notify("Escolha uma imagem válida de até 5 MB.");
        return false;
      }
      if (v.display.trim() !== (user.user_metadata?.display_name || "")) {
        try {
          await updateUser({ data: { display_name: v.display.trim() } });
        } catch {
          notify("Não foi possível atualizar o nome. Confira sua sessão.");
          return false;
        }
      }
      if (v.removePhoto) localStorage.removeItem(keyPhoto);
      else if (photo) localStorage.setItem(keyPhoto, photo);
      drawAvatar();
      notify("Perfil atualizado.");
    },
  );
}
function passwordDialog() {
  modal.close();
  edit(
    "Alterar senha",
    field(
      "current",
      "Senha atual",
      "",
      "password",
      "required autocomplete=current-password",
    ) +
      field(
        "next",
        "Nova senha",
        "",
        "password",
        "required minlength=8 autocomplete=new-password",
      ) +
      field(
        "repeat",
        "Confirme a nova senha",
        "",
        "password",
        "required autocomplete=new-password",
      ),
    async (v) => {
      if (v.next !== v.repeat) {
        notify("As novas senhas precisam coincidir.");
        return false;
      }
      try {
        await updateUser({ current_password: v.current, password: v.next });
        $("form").reset();
        notify("Senha alterada.");
      } catch {
        notify(
          "Confira a senha atual e os requisitos da nova senha. Se necessário, entre novamente.",
        );
        return false;
      }
    },
  );
}
