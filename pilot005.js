// Somente no deployment de homologação. A autorização de dados permanece no Supabase.
async function pilotAllows(kind, secret = null, token = null) {
  const cfg = window.milleboxTest;
  if (!cfg?.pilot005) return true;
  try {
    const r = await fetch(cfg.url + "/rest/v1/rpc/mb_pilot005", {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(12000),
      headers: {
        apikey: cfg.key,
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify({ kind, secret }),
    });
    return r.ok && (await r.json()) === true;
  } catch {
    return false;
  }
}
