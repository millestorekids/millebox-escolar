document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const [op, k, id] = b.dataset.act.split(":"),
    n = +k,
    l = find(s.lists, k);
  const row = b.closest("[data-item]");
  try {
    switch (op) {
      case "pilotReturns":return await pilotReturns();
      case "pilotIssue":return await cloudBudget(b,true);
      case "flexPreview":
        return await cloudBudget(b);
      case "cloudMap":
        return await previewMap(b);
      case "message":
        return composeMessage(k, id);
      case "bank":
        return bankAction(k);
      case "shop": return await shopPanel();
      case "cloudShop": return await shopFromCloud(b);
      case "publishKit": return await publishKit();
      case "schoolPortal":
        return await schoolPanel(k);
      case "family":
        return family(k, id);
      case "removeSupplier":
        return removeSupplier(find(s.suppliers, k));
      case "removeQuote":
        return removeQuote(list(), store());
      case "reuse":
        return historyReview();
      case "requests":
        return openRequests();
      case "go":
        modal.close();
        return go(k);
      case "more":
        edit(
          "Menu",
          pages.map((p, j) => button(p, "go:" + j, "soft")).join(""),
          () => {},
        );
        $("form").querySelector("footer").remove();
        $("form").insertAdjacentHTML("beforeend", button("Fechar", "close"));
        return;
      case "close":
        return modal.close();
      case "edit":
        return editor(k, id);
      case "items":
        return review(k);
      case "seed": {
        const o = {
          ...newList(),
          name: "Colégio Bosque — Atibaia — 2º ano",
          items: SEED.map(([qty, name]) => ({
            id: uid(),
            qty,
            name,
            prices: {},
          })),
        };
        if (
          list() &&
          confirm(
            "Adicionar os materiais à lista atual? Cancele para criar uma lista Bosque separada.",
          )
        ) {
          list().items.push(...o.items);
          save("Materiais Bosque adicionados");
          break;
        }
        s.lists.push(o);
        s.selected = o.id;
        save("Lista Bosque adicionada");
        break;
      }
      case "use":
        s.selected = k;
        persist();
        return go(2);
      case "archive":
        l.archived = !l.archived;
        save("Status alterado • " + l.name);
        break;
      case "duplicate": {
        const copy = {
          ...structuredClone(l),
          ...newList(),
          portalQuotes: [],
          leadId: undefined,
          reviewedAt: undefined,
          archived: false,
          state: "Rascunho",
          name: l.name + " (cópia)",
          items: l.items.map(({ entries, winner, ...i }) => ({
            ...i,
            id: uid(),
            prices: {},
          })),
        };
        s.lists.push(copy);
        s.selected = copy.id;
        save("Lista duplicada • " + l.name);
        break;
      }
      case "file": {
        const f = await fileStore(l.fileId);
        return f
          ? download(f.name, f, f.type)
          : notify("Arquivo disponível apenas no aparelho original.");
      }
      case "history":
        edit(
          "Histórico de preços",
          s.history
            .filter((h) => h.store === k)
            .map(
              (h) =>
                `<article>${esc(h.list)} · ${esc(h.name)} · ${h.price === null ? "Indisponível" : money(cents(h.price))} · ${date(h.time)} · ${esc(h.origin || "Anterior")} · ${esc(h.brand)} ${esc(h.unit)} · ${esc(h.valid || "Sem validade")} ${esc(h.alternative)}</article>`,
            )
            .join("") || "Sem preços registrados.",
          () => {},
          "Fechar",
        );
        return;
      case "line":
        addLine({});
        return drawReview();
      case "bulk": {
        const lines = $("bulk")
          .value.trim()
          .split("\n")
          .map((t) => t.match(/^\s*([1-9]\d*)\s*;\s*(.+)$/));
        if (lines.some((m) => !m)) {
          $("bulk").setCustomValidity("Use quantidade; descrição");
          $("bulk").reportValidity();
          return;
        }
        lines.forEach(([, qty, name]) => addLine({ qty, name }));
        $("bulk").value = "";
        return drawReview();
      }
      case "remove":
        if (confirm("Excluir esta linha e seus preços na confirmação?"))
          draft.splice(n, 1);
        return drawReview();
      case "up":
      case "down": {
        const j = n + (op === "up" ? -1 : 1);
        if (draft[j]) [draft[n], draft[j]] = [draft[j], draft[n]];
        return drawReview();
      }
      case "extract":
        return extract(b);
      case "pause":
        save("Cotação pausada • " + store().name);
        return go(0);
      case "prev":
      case "next":
      case "advance":
      case "skip":
      case "missing":
        return move(op, find(list().items, row.dataset.item));
      case "purchases":
        return purchaseDialog();
      case "smart":
        return smartBudget();
      case "budgetDemo": {
        if (
          !aiOnly ||
          !window.milleboxTest.budgetDemo ||
          s.lists.some((l) => l.budgetDemo)
        )
          return;
        const id = uid(),
          l = {
            ...newList(),
            budgetDemo: true,
            budgetStore: id,
            name: "Simulação de pedido mínimo",
            finance: { margin: 30 },
            items: SEED.map(([, name], j) => ({
              id: uid(),
              qty: 1,
              name,
              prices:
                j === 23 || j === 24 ? {} : { [id]: j === 0 ? 29.02 : 10 },
            })),
          };
        s.suppliers.push({ id, name: "Loja de teste", minimum: 500 });
        if(window.milleboxTest.quoteControls) s.clients.push({id:uid(),name:"Família de teste"});
        s.lists.push(l);
        s.selected = l.id;
        s.current = id;
        save("Simulação local");
        go(6);
        return partialBudget();
      }
      case "deleteQuote":
      case "refreshQuote":
      case "copyQuote":
        return quoteAction(op,k);
      case "approval":
        return makeFamily(find(s.deals, k));
      case "fileBudget": {
        const d = find(s.deals, k);
        return download(
          "Orçamento - " +
            d.student.replace(/[^\p{L}\p{N} ._-]/gu, "_") +
            ".txt",
          proposalText(d),
          "text/plain;charset=utf-8",
        );
      }
      case "proposal":
        return proposal(find(s.deals, k));
      case "partial":
        return partialBudget();
      case "budget":
        return budget();
      case "receipt":
        return receiptDialog(find(s.deals, k));
      case "dispatch":
        return dispatchDialog(find(s.deals, k));
      case "stage": {
        const d = find(s.deals, k);
        return edit(
          "Acompanhamento manual",
          select("state", "Status", choices(stages), d.state) +
            field(
              "actual",
              "Custo real total (obrigatório na entrega)",
              (d.actual ?? d.cost) / 100,
              "number",
              "min=0 step=0.01 required",
            ),
          async (v) => {
            if (
              stage(d) < 2 &&
              stages.indexOf(v.state) >= 2 &&
              window.milleboxTest.flexible &&
              choicesOn()
            ) {
              try {
                const rows = await choicesAdmin("list");
                if (
                  rows.some(
                    (r) =>
                      r.snapshot.flexible &&
                      r.snapshot.dealId === d.id &&
                      !r.revoked_at &&
                      (r.accepted_at || Date.parse(r.expires_at) > Date.now()),
                  )
                ) {
                  notify(
                    "Revise o link interativo em Escolhas das famílias antes de criar o pedido.",
                  );
                  return false;
                }
                if (find(s.deals, k) !== d || conflict || failed) throw Error();
              } catch {
                notify(
                  "Não foi possível conferir os retornos. Tente novamente.",
                );
                return false;
              }
            }
            if (d.dispatch && d.state !== v.state) {
              if (
                ["Aguardando entrega", "Entregue"].includes(v.state) &&
                !packed(d)
              ) {
                notify(
                  "Confira todos os materiais em Logística antes da entrega.",
                );
                return false;
              }
              d.dispatch.completed = v.state === "Entregue" ? Date.now() : null;
            }
            d.state = v.state;
            d.actual = cents(v.actual);
            page = stage(d) < 2 ? 6 : 7;
            save(d.state + " • " + d.student);
          },
        );
      }
      case "csv":
        return csv();
      case "raw":
        return download(
          "recuperacao.json",
          localStorage.getItem(key + ":recuperacao:" + k),
        );
      case "backup":
        return backup();
      case "copy":
        return restore(JSON.parse(localStorage.getItem(key + ":copia:" + k)));
      case "options":
        return openVariants(find(list().items, k));
      case "photos":
      case "variant":
      case "cloneV":
      case "autoV":
      case "originalV":
      case "primaryV":
      case "toggleV": {
        const i = find(list().items, k),
          v = find(variants(i), id);
        if (["originalV", "primaryV", "autoV"].includes(op)) {
          if (op === "originalV") {
            if (!find(originalOffers(i), id)) return openVariants(i);
            setSupplierPick(i, id.slice(9), id);
          } else if (op === "primaryV") {
            if (!usableVariants(i).includes(v)) return openVariants(i);
            setSupplierPick(i, variantStore(v), v.id);
          } else setSupplierPick(i, id, "");
          markQuotes();save("Seleção de variação atualizada");
          render();
          return openVariants(i);
        }
        if (op === "photos") return openPhotos(i, v);
        if (op === "toggleV") {
          v.active = !v.active;
          markQuotes();save("Status da variação atualizado");
          return openVariants(i);
        }
        return editVariant(i, v, op === "cloneV");
      }
      case "proposals":
        return await reviewProposals();
      case "classQuote":
        return makeFamily(null, true);
      case "personal":
        return makeFamily();
      case "returns":
        return await familyOrders();
      case "profile":
        return profile();
      case "password":
        return passwordDialog();
      case "logout":
        return logout();
      case "syncInfo":
        return syncInfo();
      case "compareSync":
        return compareSync();
      case "syncNow":
        if (conflict) return go(10);
      case "sync":
        sendPhotos();
        return sync();
      case "remote":
        return backup(conflict.payload);
      case "pull":
        return restore(conflict.payload, conflict);
      case "keep":
        if (
          !conflict ||
          busy ||
          failed ||
          conflict.revision <= box.revision ||
          !hasData(s) ||
          losesQuotes(conflict.payload, s) ||
          box.scope !== (conflict.user_id || box.scope)
        )
          return notify("Não é seguro substituir esta versão.");
        if (
          confirm(
            "Criar nova versão a partir deste aparelho? A anterior ficará no histórico da nuvem.",
          )
        ) {
          localStorage.setItem(
            key + ":copia:" + Date.now(),
            JSON.stringify(conflict.payload),
          );
          box.revision = conflict.revision;
          conflict = null;
          save("Conflito resolvido localmente");
        }
        break;
      case "old": {
        const [r] = await req(
          "/rest/v1/quotation_drafts?select=payload&user_id=eq." +
            encodeURIComponent(session.user.id),
        );
        return r ? restore(r.payload) : notify("Sem rascunho anterior.");
      }
    }
    render();
  } catch {
    notify("Não foi possível concluir a operação.");
  }
});
document.addEventListener("input", (e) => {
  const t = e.target,
    r = t.closest("[data-row]"),
    c = t.closest("[data-item]");
  if (t.id === "itemSearch") {
    query = t.value;
    const template = document.createElement("template");
    template.innerHTML = quote();
    $("results").replaceWith(template.content.querySelector("#results"));
    return;
  }
  if (t.id === "bulk") t.setCustomValidity("");
  if (t.id === "search")
    document
      .querySelectorAll("[data-card]")
      .forEach(
        (a) =>
          (a.hidden = !a.textContent
            .toLowerCase()
            .includes(t.value.toLowerCase())),
      );
  if (r) draft[r.dataset.row][t.name] = t.value;
  if (c) record(find(list().items, c.dataset.item), t.name, t.value);
  if (t.closest("#costs") && t.validity.valid) {
    list().finance[t.name] = t.value;
    save();
    $("summary").innerHTML = summary();
  }
});
document.addEventListener("focusout", (e) => {
  const input = e.target;
  if (input.name !== "price") return;
  const i = find(list().items, input.closest("[data-item]").dataset.item);
  const v = i?.prices[store().id];
  if (Number.isFinite(v)) input.value = v.toFixed(2).replace(".", ",");
});
document.addEventListener("change", async (e) => {
  const t = e.target,
    c = t.closest("[data-item]");
  if (c && ["price", "availability", "valid", "found", "note"].includes(t.name))
    historyEntry(find(list().items, c.dataset.item));
  if (t.hasAttribute("data-switch")) {
    query = "";
    if (t.name === "mode") position().mode = t.value;
    else s[t.name] = t.value;
    persist();
    render();
  }
  if (
    t.matches("[data-win],[data-principal],[data-scenario]") &&
    !t.closest("#cloudReport")
  ) {
    if (!changeScenario(list(), t)) return;
    save("Composição do orçamento atualizada");
    refreshMap($("view"), render, t);
  }
  if (t.id === "restore") {
    try {
      restore(JSON.parse(await t.files[0].text()));
    } catch {
      notify("Backup inválido.");
    }
    t.value = "";
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.name === "price") {
    e.preventDefault();
    e.target.closest("section").querySelector(".wide").click();
  }
});
if (!raw && !window.milleboxTest.saasPreview) persist();
boot();
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .catch(() => notify("Cache offline indisponível."));
