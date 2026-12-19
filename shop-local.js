// Somente para ensaios com dados fictícios em duas abas do Preview.
async function shopLocal(scope, op, d = {}) {
  if (window.milleboxTest.syncEnabled || !/^[\w-]{1,80}$/.test(scope))
    throw Error();
  const key = "preview32:" + scope;
  return navigator.locks.request(key, () => {
    const data = JSON.parse(localStorage.getItem(key)) || {
      kits: [],
      requests: [],
    };
    const k = data.kits.find((x) => x.revision === d.revision);
    if (op === "list")
      return {
        kits: data.kits.map((x) => ({
          list: x.list,
          revision: x.revision,
          title: x.catalog.title,
        })),
        requests: data.requests,
      };
    if (op === "catalog")
      return data.kits.map((x) => ({ ...x.catalog, revision: x.revision }));
    if (op === "publish") {
      data.kits = data.kits.filter((x) => x.list !== d.list);
      data.kits.push({ ...d, revision: crypto.randomUUID() });
    } else if (op === "pause" && k)
      data.kits = data.kits.filter((x) => x !== k);
    else if (op === "order" && k) {
      if (
        !d.cart.length ||
        new Set(d.cart.map((x) => x.i)).size !== d.cart.length ||
        data.requests.some((x) => x.id === d.id)
      )
        throw Error();
      const lines = d.cart.map(({ i, j, qty }) => {
        const item = k.catalog.items[i],
          v = k.internal[i][j];
        if (!Number.isInteger(qty) || qty < 1 || qty > item.qty) throw Error();
        return {
          ...v,
          qty,
          cost: v.cost * qty,
          unitSale: item.options[j].price,
        };
      });
      if (lines.reduce((sum, l) => sum + l.qty * l.unitSale, 0) !== d.total)
        throw Error();
      data.requests.unshift({
        ...d,
        lines,
        list: k.list,
        title: k.catalog.title,
      });
    } else throw Error();
    localStorage.setItem(key, JSON.stringify(data));
    return { ok: true, id: d.id, total: d.total };
  });
}
