"use strict";
const CFG = window.DESK_CONFIG, LS = window.localStorage, $app = document.getElementById("app");
const QS = new URLSearchParams(location.search);
const LOCAL = QS.get("local"), FAIL = QS.get("fail"), DELAY = +QS.get("delay") || 0, PANE = QS.get("pane");
const S = { state: null, charts: {}, range: "LIVE", activity: null, actAll: null, actShown: 30, coins: {}, coinErr: {}, err: null, lastOk: 0, nextRetry: 0,
  tab: "home", screen: null, stack: [], loading: true, report: null, rate: null, delayed: false, focus: null, okOnce: false, toast: null, q: "", actFilter: "all", pushHint: null, deskPane: (PANE === "ring" || PANE === "office") ? PANE : "office" };
const reduce = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

// ---------- helpers. Coin names come from outside: text nodes only, and only links on the FOMO host (checked in safeUrl)
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (tag === "button" && !(attrs && Object.prototype.hasOwnProperty.call(attrs, "type"))) e.setAttribute("type", "button");
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "html") e.innerHTML = v;                       // constants only (icons)
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "href") { if (/^https:\/\/fomo\.family\//.test(v)) { e.setAttribute("href", v); e.setAttribute("target", "_blank"); e.setAttribute("rel", "noopener"); } }
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const usd = (v, d = 2) => (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
const chg = (v, d = 2) => (v >= 0 ? "+" : "-") + usd(Math.abs(v), d).replace(/^-/, "");
const sgn = (v, d = 2) => (v >= 0 ? "+" : "") + v.toFixed(d) + "%";
const hm = (t) => new Date(t * 1000).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
const fmtP = (p) => p == null ? "n/d" : p >= 1 ? "$" + p.toFixed(3) : p >= 0.01 ? "$" + p.toFixed(5) : "$" + p.toPrecision(3);
const big = (v) => v == null ? "n/d" : v >= 1e6 ? "$" + (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? "$" + (v / 1e3).toFixed(1) + "K" : "$" + Math.round(v);
const age = (m) => m == null ? "" : m >= 60 ? Math.floor(m / 60) + " h" : Math.max(0, Math.round(m)) + " min";
function ageOf(doc) {
  if (!doc || doc.age_min == null) return "";
  let m = +doc.age_min;
  if (doc.ts) m += (Date.now() / 1000 - doc.ts) / 60;
  return age(m);
}
const IC = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/></svg>',
  agents: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>',
  activity: '<svg viewBox="0 0 24 24"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
  account: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4-6.5 8-6.5s7 2 8 6.5"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21h4"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>',
};
const AGENT = {
  scanner: ["Tank", "Scanner", "#64d2ff"], auditor: ["Oracle", "Auditor", "#0a84ff"],
  analyst: ["Morpheus", "Analyst", "#ffd60a"], executor: ["Trinity", "Executor", "#00d35a"],
  risk: ["Seraph", "Risk", "#ff6b9a"], shadow: ["Shadow", "estrategias", "#bf5af2"],
  publisher: ["Publisher", "datos", "#8e8e93"]
};
const STATUS_L = { active: "en marcha", paused: "pausado", stalled: "colgado" };
function workersOf(st) { return (st && st.workers && st.workers.length ? st.workers : (st && st.agents) || []) || []; }
function nowTs() { return (S.state && S.state.ts) || (Date.now() / 1000); }
function ago(ts, now) {
  if (ts == null) return "";
  const s = Math.max(0, Math.round((now != null ? now : nowTs()) - ts));
  if (s < 10) return "ahora";
  if (s < 60) return "hace " + s + " s";
  if (s < 3600) return "hace " + Math.floor(s / 60) + " min";
  if (s < 86400) return "hace " + Math.floor(s / 3600) + " h";
  return "hace " + Math.floor(s / 86400) + " d";
}
function workerStatus(a) {
  if (a.paused) return "paused";
  if (!a.heartbeat || (nowTs() - a.heartbeat) > 120) return "stalled";
  return "active";
}
function nickOf(n) { return (AGENT[n] || [n, n, "#fff"])[0]; }
function fnOf(n) { return (AGENT[n] || [n, n, "#fff"])[1]; }
function colOf(n) { return (AGENT[n] || [n, n, "#fff"])[2]; }
function fullName(n) { const a = nickOf(n), b = fnOf(n); return a === b ? a : a + " · " + b; }
function shortId(s) { return (s || "").split("_")[0]; }
function chipText(a) {
  const c = a.card || {}, n = a.name, st = workerStatus(a);
  if (st === "paused") return "pausado";
  if (st === "stalled") return "colgado";
  if (n === "scanner") return (c.waiting && c.waiting.length ? c.waiting.length + " en sala" : "escuchando");
  if (n === "auditor") return c.running ? "desmontando" : ((c.current && c.current.name) || ((c.count || 0) + " hoy"));
  if (n === "analyst") return c.ring ? ("score " + c.ring.score) : "a la espera";
  if (n === "executor") return (c.bar && c.bar.status === "executing") ? "ejecutando" : (c.last ? usd(c.last.size) : "a la espera");
  if (n === "risk") return (c.count ? c.count + " abiertas" : "en espera");
  if (n === "shadow") return c.open ? c.open + " abiertas" : "en sombra";
  if (n === "publisher") return c.error ? "error" : "al día";
  return STATUS_L[st];
}
function doingText(a) {
  const c = a.card || {}, n = a.name, st = workerStatus(a);
  if (st === "paused") return n === "shadow" && c.enabled === false ? "Motor apagado" : "Pausado";
  if (st === "stalled") return "Sin pulso desde " + (a.heartbeat ? ago(a.heartbeat) : "nunca");
  if (n === "scanner") {
    const w = c.waiting || [];
    if (w.length) return "Revisando " + w.length + " en sala: " + w.slice(0, 3).map((x) => x.name).join(", ") + (w.length > 3 ? "…" : "");
    return c.ws === false ? "Websocket desconectado" : "Escuchando graduaciones";
  }
  if (n === "auditor") {
    const cur = c.current;
    if (c.running && cur) return "Desmontando " + (cur.name || "una moneda") + "…";
    if (cur) return (cur.name || "Moneda") + " · " + (cur.status === "passed" || cur.status === "cleared" ? "despejada 8/8" : (cur.reason || cur.status || ""));
    return "A la espera";
  }
  if (n === "analyst") {
    const r = c.ring;
    if (!r) return "A la espera · modo " + (c.mode || "—");
    return (r.name || "Moneda") + " · score " + r.score + (r.status === "pass" ? " · pasa" : " · no") + (r.reason ? " · " + r.reason : "");
  }
  if (n === "executor") {
    const b = c.bar, l = c.last;
    if (b && b.status === "executing") return "Ejecutando " + (b.name || "ticket") + "…";
    if (l) return "Último ticket: " + (l.name ? l.name + " · " : "") + usd(l.size) + " (" + Math.round(l.pct) + " %)";
    return "Esperando una señal";
  }
  if (n === "risk") {
    const w = (c.watching && c.watching.length ? c.watching : (S.state && S.state.positions) || []).filter((p) => !p.status || p.status === "open");
    if (w.length) return "Vigilando " + w.map((p) => p.name + " " + sgn(p.pct, 1)).join(" · ");
    return c.last_exit ? "Nada abierta · última: " + c.last_exit : "Nada que vigilar";
  }
  if (n === "shadow") {
    const pnl = c.pnl_today || 0;
    if (c.open) return c.open + " hipotéticas abiertas · P&L hoy " + chg(pnl);
    return "Siguiendo " + (c.tracked || 0) + " monedas · P&L hoy " + chg(pnl);
  }
  if (n === "publisher") {
    if (c.error) return "Error al publicar: " + c.error;
    if (c.lag_s != null) return "Último envío hace " + (c.lag_s < 60 ? c.lag_s + " s" : Math.floor(c.lag_s / 60) + " min") + " · " + (c.commits || 0) + " commits";
    return (c.commits || 0) + " commits";
  }
  return "";
}
function workStrip() {
  const list = workersOf(S.state);
  return h("div", { class: "wstrip", id: "wstrip" }, list.map((a) => {
    const st = workerStatus(a);
    return h("button", { class: "wchip " + st, onclick: () => { S.focus = a.name; go("agents"); } },
      h("span", { class: "st " + st }),
      h("span", { class: "wn", style: "color:" + colOf(a.name) }, nickOf(a.name)),
      h("span", { class: "wd" }, chipText(a)));
  }));
}
function countsText(a) {
  const c = a.card || {}, n = a.name;
  if (n === "scanner") return (c.count || 0) + " pools hoy" + (c.passed != null ? " · " + c.passed + " pasaron · " + (c.killed || 0) + " descartadas" : "") + (c.room ? " · " + c.room + " en sala" : "");
  if (n === "auditor") return (c.count || 0) + " desmontadas · " + (c.rejected || 0) + " rechazadas";
  if (n === "analyst") return (c.count || 0) + " puntuadas hoy · modo " + (c.mode || "—");
  if (n === "executor") return (c.count || 0) + " operaciones hoy";
  if (n === "risk") return (c.count || 0) + " abiertas · stop -" + (c.stop_pct != null ? c.stop_pct : "?") + "% · trail " + (c.trail_pct != null ? c.trail_pct : "?") + "%";
  if (n === "shadow") return (c.open || 0) + " abiertas · " + (c.closed_today || 0) + " cerradas hoy · P&L " + chg(c.pnl_today || 0);
  if (n === "publisher") return (c.commits || 0) + " commits" + (c.deferred ? " · " + c.deferred + " diferidos" : "");
  return "";
}

function trAct(s) {
  if (!s) return s;
  return String(s)
    .replace(/^Bought /, "Comprada ")
    .replace(/^Rejected /, "Rechazada ")
    .replace(/^Skipped /, "Omitida ")
    .replace(/\bSkipped\b/g, "Omitida")
    .replace(/^Stopped /, "Stop ")
    .replace(/^Sold /, "Vendida ")
    .replace(/ of stack\b/g, " del stack")
    .replace(/tickets bumped to/g, "tickets subidos a")
    .replace(/every coin will be skipped/g, "se omitirá cada moneda");
}
const VES = { passed: "aprobado", cleared: "despejado", bought: "comprado", sent: "enviado", sold: "vendido", killed: "descartado", rejected: "rechazado", stopped: "stop", skipped: "omitido", missed: "fallido", running: "en curso" };
const SL = {
  "scanner.min_liquidity_usd": "Liquidez mínima $", "scanner.max_top10_pct": "Tope top 10 holders %", "scanner.max_h1_change_pct": "Cambio máx. 1 h %",
  "scanner.poll_s": "Sondeo cada (s)", "scanner.min_pool_age_min": "Edad mín. del pool (min)", "scanner.max_wait_min": "Espera máx. en sala (min)",
  "scanner.runner_h24_pct": "Runner = cambio 24 h %", "scanner.ws_silence_s": "Reconectar tras silencio (s)", "scanner.max_requests_per_min": "Máx. peticiones DexScreener/min",
  "scanner.ds_429_wait_s": "Espera DexScreener 429 (s)",
  "auditor.enabled": "Activado", "auditor.max_dev_pct": "Tope del dev %", "auditor.max_top10_pct": "Tope top 10 holders %",
  "auditor.min_lp_locked_pct": "LP bloqueada/quemada mín. %", "auditor.min_pool_age_min": "Edad mín. del pool (min)",
  "auditor.max_bundled": "Límite de wallets bundled", "auditor.max_delegated_accounts": "Límite de cuentas delegadas",
  "auditor.retries": "Reintentos de fuente", "auditor.retry_wait_s": "Espera entre reintentos (s)", "auditor.max_liq_drop_pct": "Caída máx. de liquidez %",
  "auditor.max_network_size": "Máx. wallets en una red de insiders", "auditor.max_insiders": "Máx. wallets insider (todas las redes)",
  "auditor.max_insider_pct": "Máx. % del supply movido por redes insider", "auditor.max_churn_m5": "Máx. volumen 5 min / liquidez",
  "auditor.max_drop_from_peak_pct": "Caída máx. desde el pico de 10 min %", "auditor.block_danger_risks": "Bloquear avisos danger de RugCheck",
  "analyst.mode": "Modo", "analyst.min_alive_6h": "Mín. alive_6h", "analyst.min_organic": "Mín. organic", "analyst.max_chase": "Máx. chase",
  "analyst.min_score": "Score mínimo", "analyst.timeout_s": "Timeout (s)", "analyst.state_max_chars": "Máx. caracteres de estado",
  "analyst.alive_volume_h1": "Reglas: volumen vivo 1 h $", "analyst.organic_buys_h1": "Reglas: compras orgánicas 1 h",
  "analyst.bundled_penalty": "Reglas: penalización bundled ×", "analyst.bundled_from": "Reglas: penalizar desde N bundled",
  "analyst.flush_drop_m5_pct": "Reglas: flush caída 5 min %", "analyst.chase_h1_pct": "Reglas: chase 1 h %",
  "executor.stack_pct": "% del stack por operación", "executor.max_pool_pct": "% máx. de la liquidez del pool",
  "executor.min_ticket_usd": "Ticket mínimo $", "executor.below_min": "Si queda bajo el mínimo", "executor.max_ticket_stack_pct": "% máx. del ticket sobre el stack (también si se sube)",
  "executor.recheck_liq_drop_pct": "Rechequeo: caída de liquidez %", "executor.recheck_price_up_pct": "Rechequeo: subida de precio %",
  "executor.confirm_window_min": "Ventana de confirmación (min)",
  "risk.poll_s": "Sondeo cada (s)", "risk.stop_pct": "Stop %", "risk.trail_start_pct": "Trail a partir de +%",
  "risk.trail_pct": "Trail %", "risk.timeout_h": "Timeout (h)", "risk.timeout_min_gain_pct": "Ganancia mín. al timeout %",
  "risk.confirm_window_min": "Ventana de confirmación de venta (min)", "risk.no_price_polls": "Sondeos sin precio antes de avisar",
  "risk.backoff_s": "Espera 429 (s)", "risk.liq_drain_pct": "Salir si la liquidez cae % desde la entrada",
  "risk.night_loss_pct": "Tope de pérdida por noche % (0 = sin tope)", "risk.max_open": "Máx. posiciones abiertas (0 = sin tope)",
  "desk.mode": "Modo", "desk.paper_start_stack": "Stack inicial PAPER $", "desk.live_stack": "Stack LIVE $",
  "desk.report_time": "Hora del informe", "desk.notifier": "Avisos", "desk.rpc_url": "URL RPC",
  "desk.push_rejects": "Avisar rechazos", "desk.fees_ref_discount": "Descuento de fees (ref)", "desk.fomo_handle": "Usuario FOMO"
};

// ---------- credentials: the fragment is stored, then removed from the address bar
(function readHash() {
  const p = new URLSearchParams((location.hash || "").replace(/^#/, ""));
  if (p.get("d")) LS.setItem("desk.d", p.get("d"));
  if (p.get("t")) LS.setItem("desk.t", p.get("t"));
  if (p.get("view")) S.tab = p.get("view") === "report" ? "account" : p.get("view");
  if (p.get("view") === "report") S.screen = { type: "report" };
  const v = QS.get("view");
  if (v) {
    if (["home", "agents", "activity", "account"].includes(v)) S.tab = v;
    else if (v === "coin" || v === "auditor") S.screen = { type: v, mint: QS.get("coin") };
    else if (v === "report") { S.tab = "account"; S.screen = { type: "report" }; }
    else if (v === "search" || v === "bell") S.screen = { type: v };
  }
  if (QS.get("range")) S.range = QS.get("range");
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
})();

// ---------- data layer (plan A: same-origin /api with the token. plan B: AES-GCM files on the data branch)
const enc = new TextEncoder();
async function sha256hex(s) { const b = await crypto.subtle.digest("SHA-256", enc.encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
async function aesKey(d) { const b = await crypto.subtle.digest("SHA-256", enc.encode("desk-key:" + d)); return crypto.subtle.importKey("raw", b, "AES-GCM", false, ["decrypt"]); }
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function decrypt(d, text) {
  const j = JSON.parse(text);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(j.iv) }, await aesKey(d), b64(j.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function load(name, planA) {
  if (DELAY) await new Promise((r) => setTimeout(r, DELAY));
  if (LOCAL) {
    if (FAIL && S.okOnce) throw new Error("offline");
    const r = await fetch("testdata-" + LOCAL + "/" + name + "?x=" + Date.now());
    if (!r.ok) throw new Error("local " + r.status);
    return r.json();
  }
  const t = LS.getItem("desk.t"), d = LS.getItem("desk.d");
  if (t && !d) {
    const r = await fetch("api/" + planA, { headers: { Authorization: "Bearer " + t }, cache: "no-store" });
    if (r.status === 401) throw new Error("This device has no valid access token");
    if (!r.ok) throw new Error("api " + r.status);
    return r.json();
  }
  if (!d) throw new Error("This device is not linked yet");
  const slug = (await sha256hex("desk-slug:" + d)).slice(0, 32), base = CFG.owner + "/" + CFG.repo, gh = LS.getItem("desk.gh");
  let text = null;
  const hdr = { Accept: "application/vnd.github.raw+json" };
  if (gh) hdr.Authorization = "Bearer " + gh;
  if (!(S.rate && Date.now() < S.rate)) {
    const r = await fetch("https://api.github.com/repos/" + base + "/contents/d/" + slug + "/" + name + "?ref=" + CFG.branch, { headers: hdr, cache: "no-cache" });
    if (r.ok) { text = await r.text(); S.delayed = false; }
    else if (r.status === 403 || r.status === 429) S.rate = Date.now() + 10 * 60 * 1000;
    else if (r.status === 404) throw new Error("No data yet (404)");
    else throw new Error("GitHub " + r.status);
  }
  if (text === null) {   // rate limited: raw copy, a few minutes old
    const r = await fetch("https://raw.githubusercontent.com/" + base + "/" + CFG.branch + "/d/" + slug + "/" + name + "?t=" + Math.floor(Date.now() / 60000));
    if (!r.ok) throw new Error("GitHub raw " + r.status);
    text = await r.text(); S.delayed = true;
  }
  return decrypt(d, text);
}
const planA = () => !!(LS.getItem("desk.t") && !LS.getItem("desk.d") && !LOCAL);
const writable = () => planA() && S.state && S.state.account && S.state.account.settings_writable;
async function api(path, body) {
  const r = await fetch("api/" + path, { method: "POST", headers: { Authorization: "Bearer " + LS.getItem("desk.t"), "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  return { ok: r.ok, j: await r.json().catch(() => ({})) };
}
const sig = (o) => JSON.stringify(o, (k, v) => (k === "ts" || k === "iso" || k === "heartbeats" || k === "heartbeat") ? undefined : v);

async function refreshState() {
  try {
    const d = await load("state.json", "state");
    const changed = sig(d) !== sig(S.state);
    S.state = d; S.okOnce = true; S.err = null; S.lastOk = Date.now(); S.loading = false;
    S.charts.LIVE = Object.assign({ start: d.chart.start, hasTrades: d.chart.has_trades }, d.chart.ranges.LIVE);
    S.activity = d.activity;
    if (changed || !S.rendered) render(); else { paintErr(); paintFresh(); }
  } catch (e) {
    S.err = e.message || "offline"; S.loading = S.state ? false : S.loading; render();
  }
  S.due.state = Date.now() + (S.state ? stateEvery() : 5000);   // never loaded yet: retry fast
  S.nextRetry = S.due.state;
}
async function loadRange(r) {
  try {
    const d = await load("chart.json", "chart?range=" + r);
    const o = d.ranges ? d.ranges[r] : d;
    S.charts[r] = { start: d.start, hasTrades: d.has_trades != null ? d.has_trades : (o.marks || []).length > 0, points: o.points, marks: o.marks };
    S.err = null;
  } catch (e) { S.err = e.message; }
  S.due.chart = Date.now() + 300000; render();
}
async function loadActivity() {
  try { const d = await load("activity.json", "activity"); S.actAll = d.rows; S.err = null; } catch (e) { S.err = e.message; }
  S.due.activity = Date.now() + 300000; render();
}
async function loadCoin(m) {
  try { S.coins[m] = await load("coin/" + m + ".json", "coin/" + m); delete S.coinErr[m]; }
  catch (e) { S.coinErr[m] = e.message; if (!/404/.test(e.message)) S.err = e.message; }
  S.due.coin = Date.now() + 65000; render();
}
async function loadReport() {
  try { S.report = await load("report.json", "report"); S.err = null; } catch (e) { S.report = S.report || null; S.reportErr = e.message; }
  render();
}
const fast = () => !!LS.getItem("desk.gh") || planA();
const stateEvery = () => {
  // Plan B stays at 65 s while visible (GitHub anonymous cap). Background: 3 min, refresh on focus.
  if (document.hidden) return fast() ? CFG.pollFastMs * 2 : Math.max(CFG.pollMs, 180000);
  return fast() ? CFG.pollFastMs : CFG.pollMs;
};
S.due = { state: 0, chart: 0, activity: 0, coin: 0 };
function tick() {
  const now = Date.now();
  if (S.due.state <= now) { S.due.state = now + 1e9; refreshState(); }
  if (!S.screen && S.tab === "home" && S.range !== "LIVE" && S.due.chart <= now) { S.due.chart = now + 1e9; loadRange(S.range); }
  if (!S.screen && S.tab === "activity" && S.due.activity <= now) { S.due.activity = now + 1e9; loadActivity(); }
  if (S.screen && (S.screen.type === "coin" || S.screen.type === "auditor") && S.screen.mint && S.due.coin <= now) { S.due.coin = now + 1e9; loadCoin(S.screen.mint); }
  paintErr(); paintFresh();
}

// ---------- odometer: each changed digit rolls 600ms ease-out, 30ms stagger right to left
const ODO = (function () {
  const el = h("span", { class: "odo", role: "text" });
  let text = "", cols = [];
  function build(s) {
    el.textContent = ""; cols = [];
    [...s].forEach((ch) => {
      if (/\d/.test(ch)) {
        const strip = h("span", { class: "strip" }, ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => h("span", null, n)));
        strip.style.transform = "translateY(" + -(+ch) + "em)";
        el.append(h("span", { class: "dg" }, strip)); cols.push(strip);
      } else { el.append(h("span", { class: "ch" }, ch)); cols.push(null); }
    });
  }
  return { el, set(s) {
    el.setAttribute("aria-label", s);
    if (s === text) return;
    if (text === "" || s.length !== text.length) { build(s); text = s; return; }
    const changed = []; for (let i = 0; i < s.length; i++) if (s[i] !== text[i]) changed.push(i);
    changed.sort((a, b) => b - a).forEach((i, rank) => {
      if (!cols[i]) { el.children[i].textContent = s[i]; return; }
      cols[i].style.transition = reduce() ? "none" : "transform 600ms ease-out " + rank * 30 + "ms";
      cols[i].style.transform = "translateY(" + -(+s[i]) + "em)";
    });
    text = s;
  } };
})();

// ---------- shared pieces
const sk = (hgt, extra) => h("div", { class: "sk", style: "height:" + hgt + "px;" + (extra || "") });
function nav() {
  const st = S.state, sub = !!S.screen;
  const handle = (st && st.account && st.account.fomo_handle) || "";
  const unread = st && st.pushes && st.pushes.some((p) => p.ts > +(LS.getItem("desk.seen") || 0));
  if (sub) {
    const title = { coin: "", auditor: "Auditor", search: "Buscar", bell: "Avisos", report: "Informe de la mañana" }[S.screen.type];
    return h("div", { class: "nav", role: "navigation", "aria-label": "Secundaria" }, h("div", { class: "l" }, h("button", { class: "ib", "aria-label": "Atrás", html: IC.back, onclick: back })),
      h("div", { class: "title" }, title), h("div", { class: "r" }));
  }
  return h("div", { class: "nav", role: "navigation", "aria-label": "Superior" },
    h("div", { class: "l" }, h("button", { class: "ib", "aria-label": "Cuenta", onclick: () => go("account") }, h("span", { class: "avatar" }, (handle[0] || "G").toUpperCase()))),
    h("button", { class: "title", onclick: () => go("home") }, "Grok Bot"),
    h("div", { class: "r" }, h("button", { class: "ib", "aria-label": "Buscar", html: IC.search, onclick: () => open({ type: "search" }) }),
      h("button", { class: "ib", "aria-label": "Avisos", onclick: () => open({ type: "bell" }) }, h("span", { html: IC.bell }), unread ? h("span", { class: "dot" }) : null)));
}
function errRow() { return h("button", { class: "err", id: "errrow", style: S.err ? "" : "display:none", "aria-live": "polite", onclick: () => { S.due.state = 0; tick(); } }, errText()); }
function errText() {
  const raw = S.err || "";
  const n = Math.max(0, Math.round((S.nextRetry - Date.now()) / 1000));
  const last = S.lastOk ? hm(S.lastOk / 1000) : "nunca";
  if (/not linked/i.test(raw)) return "Este dispositivo aún no está vinculado. Abre el enlace que te envió el desk (el que lleva #t=…).";
  if (/no valid access token/i.test(raw)) return "El token de acceso no es válido. Vuelve a abrir el enlace del desk.";
  if (/No data yet \(404\)/i.test(raw)) return "Aún no hay datos publicados (404). Pulsa para reintentar.";
  const extra = raw && raw !== "offline" ? " · " + raw : "";
  return "Desk sin conexión · reintento en " + n + " s · última vez " + last + extra;
}
function paintErr() {
  const e = document.getElementById("errrow"); if (!e) return;
  e.style.display = S.err ? "" : "none"; if (S.err) e.textContent = errText();
}
function freshClass() {
  if (S.delayed) return "fresh delay";
  const t = S.state && S.state.ts;
  if (t && (Date.now() / 1000 - t) > 120) return "fresh stale";
  return "fresh";
}
function freshText() {
  const t = S.state && S.state.ts;
  if (!t) return "";
  const sec = Math.max(0, Math.round(Date.now() / 1000 - t));
  let s;
  if (sec < 10) s = "Actualizado ahora";
  else if (sec < 60) s = "Actualizado hace " + sec + " s";
  else if (sec < 3600) s = "Actualizado hace " + Math.floor(sec / 60) + " min";
  else if (sec < 86400) s = "Actualizado hace " + Math.floor(sec / 3600) + " h";
  else s = "Actualizado el " + new Date(t * 1000).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" }) + " a las " + hm(t);
  if (S.delayed) s += " · copia retrasada";
  else if (sec > 120) s += " · pulsa para actualizar";
  return s;
}
function paintFresh() {
  const e = document.getElementById("fresh"); if (!e) return;
  e.className = freshClass();
  const lab = e.querySelector(".flab"); if (lab) lab.textContent = freshText();
  const c = document.getElementById("livemin"); if (c) c.textContent = liveClockText(S.state);
}
function freshBtn() {
  return h("button", { class: freshClass(), id: "fresh", onclick: () => { S.due.state = 0; tick(); } },
    h("span", { class: "dotlive" }), h("span", { class: "flab" }, freshText()));
}
function tabs() {
  const items = [["home", "Inicio"], ["agents", "Agentes"], ["activity", "Actividad"], ["account", "Cuenta"]];
  const nOpen = ((S.state && S.state.positions) || []).filter((p) => !p.status || p.status === "open").length;
  return h("div", { class: "tabs", role: "navigation", "aria-label": "Principal" }, h("div", { class: "in" }, items.map(([k, l]) => h("button", { class: !S.screen && S.tab === k ? "on" : "", "aria-current": !S.screen && S.tab === k ? "page" : null, onclick: () => go(k) }, h("span", { class: "ticon" }, h("span", { html: IC[k] }), (k === "activity" && nOpen) ? h("span", { class: "tbadge", "aria-label": nOpen + " posiciones abiertas" }, String(nOpen)) : null), l))));
}
function go(tab) { S.tab = tab; S.screen = null; S.stack = []; window.scrollTo(0, 0); if (tab === "activity") S.due.activity = 0; render(); }
function open(scr) { S.stack.push({ tab: S.tab, screen: S.screen, y: window.scrollY }); S.screen = scr; window.scrollTo(0, 0); if (scr.type === "auditor" || scr.type === "coin") S.due.coin = 0; if (scr.type === "report" && !S.report) loadReport(); if (scr.type === "bell" && S.state) LS.setItem("desk.seen", Math.max(0, ...S.state.pushes.map((p) => p.ts), 0)); render(); tick(); }
function back() { const p = S.stack.pop(); if (p) { S.tab = p.tab; S.screen = p.screen; } else { S.screen = null; } A.stop(); render(); }
function toast(t) { S.toast = t; render(); setTimeout(() => { S.toast = null; render(); }, 1800); }
const opens = (r) => () => open({ type: r.opens === "auditor" ? "auditor" : "coin", mint: r.mint });

function actRow(r) {
  const cls = r.kind === "sold" ? "green" : r.kind === "stopped" ? "red" : r.kind === "bought" ? "" : "sec";
  return h("button", { class: "row", onclick: r.mint ? opens(r) : null },
    h("span", { class: "kind " + (r.kind || "") }),
    h("div", { class: "grow" }, h("div", { class: "t" }, trAct(r.title)), h("div", { class: "s" }, trAct(r.subtitle))),
    h("div", { class: "v " + cls }, trAct(r.value)));
}
function emptyBox(t) { return h("div", { class: "empty" }, t); }

// ---------- HOME
function agentCard(a) {
  const nm = fullName(a.name), col = colOf(a.name), c = a.card, run = !a.paused;
  const hd = h("div", { class: "hd" }, h("span", { style: "color:" + col }, nm), h("span", { class: "st" + (run ? "" : " off"), title: run ? "en marcha" : "pausado" }));
  const card = h("button", { class: "ac", onclick: () => { S.focus = a.name; go("agents"); } }, hd);
  const body = h("div", { class: "body" }), foot = h("div", { class: "ft" });
  let bigEl;
  if (a.name === "scanner") {
    bigEl = h("div", { class: "big" }, c.count, h("small", null, "pools"));
    if (!c.feed.length) body.append(h("div", { class: "sec" }, "Escuchando graduaciones"));
    else body.append(h("div", { class: "feed" }, c.feed.slice(0, 4).map((f) => h("div", { class: f.verdict === "killed" ? "k" : "p" }, h("b", null, f.name), h("i", null, f.verdict === "killed" ? f.reason : "→ auditor")))));
    foot.textContent = c.room + " en sala de espera";
  } else if (a.name === "auditor") {
    bigEl = h("div", { class: "big" }, c.count, h("small", null, "desmontadas"));
    const cur = c.current, ls = cur ? cur.layers : [];
    body.append(h("div", { class: "strips" }, [...Array(8)].map((_, i) => h("i", { class: ls[i] && ls[i].pass === true ? "p" : ls[i] && ls[i].pass === false ? "f" : (c.running && ls.findIndex((x) => x.pass == null) === i ? "r" : "") }))));
    body.append(h("div", { class: "sec" }, !cur ? "Ninguna moneda desmontada aún" : c.running ? "desmontando…" : cur.status === "passed" ? "8/8 → Executor" : cur.reason || "…"));
    foot.textContent = c.rejected + " rechazadas";
  } else if (a.name === "analyst") {
    bigEl = h("div", { class: "big" }, "Puntuando");
    const cv = h("canvas", { width: 84, height: 84 });
    S.after.push(() => Charts.ring(cv, c.ring ? c.ring.score : null, c.min_score, "ring"));
    body.append(h("div", { class: "ringbox" }, cv, h("div", { class: "rt" }, c.ring ? c.ring.name : "Ninguna moneda puntuada aún", h("br"), c.ring ? (c.ring.status === "pass" ? "→ Executor" : "rechazada") : "")));
    foot.textContent = c.count + " puntuadas" + (c.mode === "rules" ? " · modo reglas" : "");
  } else if (a.name === "executor") {
    bigEl = h("div", { class: "big" }, c.count, h("small", null, "operaciones"));
    const l = c.last, b = c.bar;
    body.append(h("div", { class: "t" }, l ? usd(l.size) + " · " + Math.round(l.pct) + "% del stack" : "Esperando una señal"));
    if (b && b.status === "filled") body.append(h("div", { class: "bar" }, h("i", { style: "width:100%" })), h("div", { class: "sec" }, "✓ Ejecutada"));
    else if (b && b.status === "executing") { const p = Math.min(100, Math.round((Date.now() / 1000 - b.ts) / 1.2 * 100)); body.append(h("div", { class: "bar" }, h("i", { style: "width:" + p + "%" })), h("div", { class: "sec" }, "Ejecutando… " + p + "%")); }
    else if (b) body.append(h("div", { class: "sec" }, "Omitida · " + (b.reason || "")));
    foot.textContent = c.last ? "último ticket" : "";
  } else {
    bigEl = h("div", { class: "big" }, c.guarding ? "Vigilando" : (c.last_exit || "En espera"));
    body.append(h("div", { class: "sec" }, c.guarding ? c.count + " abiertas · última salida " + (c.last_exit || "ninguna") : (c.last_exit ? "Ninguna abierta" : "Nada que vigilar aún")),
      h("div", { class: "pills" }, h("span", { class: "pill stop" }, "stop -" + c.stop_pct + "%"), h("span", { class: "pill trail" }, "trail " + c.trail_pct + "%")));
  }
  card.append(bigEl, body, foot);
  return card;
}

const CORE_AGENTS = ["scanner", "auditor", "analyst", "executor", "risk"];
const AICO = {
  scanner: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  auditor: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v6c0 5 3 8 7 9 4-1 7-4 7-9V6z"/></svg>',
  analyst: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M8 12h8M12 8v8"/></svg>',
  executor: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  risk: '<svg viewBox="0 0 24 24"><path d="M12 4 4 20h16L12 4z"/></svg>'
};
const KIND_L = { bought: "compra", sold: "venta", stopped: "stop", rejected: "rechazo" };
const DOTPAL = ["#64d2ff", "#ff9f0a", "#bf5af2", "#00d35a", "#ff6b9a", "#0a84ff", "#ffd60a", "#ac8e68"];
function coinHue(mint) {
  if (!mint) return null;
  let h = 0;
  for (let i = 0; i < mint.length; i++) h = (h * 33 + mint.charCodeAt(i)) >>> 0;
  return DOTPAL[h % DOTPAL.length];
}
function madridParts(ms) {
  const o = {};
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
    .formatToParts(new Date(ms)).forEach((p) => { o[p.type] = p.value; });
  return o;
}
function atMadrid(y, m, d, hh, mm) {
  const want = Date.UTC(y, m - 1, d, hh, mm);
  let guess = Date.UTC(y, m - 1, d, hh - 1, mm);
  for (let i = 0; i < 8; i++) {
    const q = madridParts(guess);
    const got = Date.UTC(+q.year, +q.month - 1, +q.day, +q.hour, +q.minute, +q.second);
    const diff = want - got;
    if (Math.abs(diff) < 1000) return guess;
    guess += diff;
  }
  return guess;
}
function sessionStartMs(st) {
  if (!st) return null;
  const raw = st.settings && st.settings["desk.report_time"] && st.settings["desk.report_time"].value;
  const parts = String(raw || "08:00").split(":");
  const rh = +parts[0], rm = +parts[1] || 0;
  const now = (st.ts || Date.now() / 1000) * 1000;
  const p = madridParts(now);
  let start = atMadrid(+p.year, +p.month, +p.day, rh, rm);
  if (start > now + 1000) {
    const yst = madridParts(now - 36 * 3600 * 1000);
    start = atMadrid(+yst.year, +yst.month, +yst.day, rh, rm);
  }
  return start;
}
function clockMs(st) {
  const t = st && st.ts ? st.ts * 1000 : Date.now();
  if (Math.abs(Date.now() - t) > 36 * 3600 * 1000) return t; // testdata / replay: use the snapshot clock
  return Date.now();
}
function liveClockText(st) {
  const start = sessionStartMs(st);
  if (start == null) return "En vivo";
  const sec = Math.max(0, Math.round((clockMs(st) - start) / 1000));
  if (sec < 60) return "En vivo · " + sec + " s";
  if (sec < 3600) return "En vivo · " + Math.floor(sec / 60) + " min";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return "En vivo · " + h + " h" + (m ? " " + m + " min" : "");
}
function sessionRangeText(st) {
  const start = sessionStartMs(st);
  if (start == null) return "";
  const a = madridParts(start), b = madridParts((st.ts || Date.now() / 1000) * 1000);
  const pad = (x) => String(x).padStart(2, "0");
  return pad(a.hour) + ":" + pad(a.minute) + " → " + pad(b.hour) + ":" + pad(b.minute);
}
function nightWL(st) {
  const rows = (S.actAll || S.activity || (st && st.activity) || []);
  let w = 0, l = 0;
  rows.forEach((r) => { if (r.kind === "sold") w++; else if (r.kind === "stopped") l++; });
  return { w, l };
}
function agentCoin(a) {
  const c = (a && a.card) || {};
  if (a.name === "scanner" && c.waiting && c.waiting[0]) return c.waiting[0];
  if (a.name === "auditor" && c.current) return c.current;
  if (a.name === "analyst" && c.ring) return c.ring;
  if (a.name === "executor") return (c.bar && c.bar.mint && c.bar) || c.last || null;
  if (a.name === "risk") {
    const w = (c.watching && c.watching[0]) || ((S.state && S.state.positions) || []).find((p) => !p.status || p.status === "open");
    return w || null;
  }
  return null;
}
function lineTone(a) {
  const st = workerStatus(a), c = a.card || {}, n = a.name;
  if (st === "stalled") return "";
  if (n === "auditor" && c.current && (c.current.status === "rejected" || c.current.reason) && !c.running) return "bad";
  if (n === "analyst" && c.ring && c.ring.status && c.ring.status !== "pass") return "bad";
  if (n === "executor" && c.bar && (c.bar.status === "skipped" || c.bar.status === "rejected")) return "bad";
  if (n === "risk") {
    const w = (c.watching && c.watching[0]) || ((S.state && S.state.positions) || []).find((p) => !p.status || p.status === "open");
    if (w && w.pct != null && w.pct < 0) return "bad";
    if (w && w.pct != null && w.pct >= 0) return "ok";
    if (c.last_exit) return /stop/i.test(c.last_exit) ? "bad" : "ok";
  }
  if (n === "analyst" && c.ring && c.ring.status === "pass") return "ok";
  if (st === "active" && (c.running || (c.bar && c.bar.status === "executing") || (c.waiting && c.waiting.length))) return "work";
  return "";
}
function statusLine(a) {
  const c = a.card || {}, n = a.name, st = workerStatus(a);
  if (st === "paused") return n === "shadow" && c.enabled === false ? "Motor apagado" : "Pausado";
  if (st === "stalled") return "Sin pulso desde " + (a.heartbeat ? ago(a.heartbeat) : "nunca");
  if (n === "scanner") {
    const w = c.waiting || [];
    if (w.length) return "Revisando " + w.length + " en sala: " + w.slice(0, 2).map((x) => x.name || "moneda").join(", ") + (w.length > 2 ? "…" : "");
    return c.ws === false ? "Websocket desconectado" : "Escuchando graduaciones";
  }
  if (n === "auditor") {
    const cur = c.current;
    if (c.running && cur) return "Desmontando " + (cur.name || "una moneda") + "…";
    if (cur && (cur.status === "rejected" || cur.reason)) return "Descartada " + (cur.name || "moneda") + (cur.reason ? " — " + cur.reason : "");
    if (cur && (cur.status === "passed" || cur.status === "cleared")) return (cur.name || "Moneda") + " — despejada 8/8";
    return "A la espera";
  }
  if (n === "analyst") {
    const r = c.ring;
    if (!r) return "A la espera · modo " + (c.mode || "—");
    const score = r.score != null ? "Puntuación " + r.score : "Puntuación";
    if (r.status === "pass") return score + " — pinta bien" + (r.reason ? " · " + r.reason : "");
    return score + " — no pasa" + (r.reason ? " · " + r.reason : "");
  }
  if (n === "executor") {
    const b = c.bar, l = c.last;
    if (b && b.status === "executing") return "Ejecutando " + (b.name || "ticket") + "…";
    if (b && (b.status === "skipped" || b.status === "rejected")) return "Omitida " + (b.name || "moneda") + (b.reason ? " — " + b.reason : "");
    if (l) return "Comprada " + (l.name || "moneda") + " · " + usd(l.size) + " (" + Math.round(l.pct) + " %)";
    return "Esperando una señal";
  }
  if (n === "risk") {
    const w = (c.watching && c.watching.length ? c.watching : (S.state && S.state.positions) || []).filter((p) => !p.status || p.status === "open");
    if (w.length) {
      const p = w[0];
      const trail = p.trail_active ? "trailing stop " : "vigilando ";
      return trail + (p.name || "moneda") + " " + sgn(p.pct, 1) + (w.length > 1 ? " · +" + (w.length - 1) : "");
    }
    return c.last_exit ? "Nada abierta · última: " + c.last_exit : "Nada que vigilar";
  }
  return doingText(a);
}
function coreAgents(st) {
  return workersOf(st).filter((a) => CORE_AGENTS.includes(a.name));
}
function artAgents(st) {
  return coreAgents(st).map((a) => ({
    name: a.name, nick: nickOf(a.name), color: colOf(a.name),
    status: workerStatus(a), statusLabel: STATUS_L[workerStatus(a)]
  }));
}

function posRow(p) {
  const pct = p.pct != null ? p.pct : 0, up = pct >= 0;
  const pnl = p.size != null ? p.size * pct / 100 : null;
  return h("button", { class: "row pos " + (up ? "up" : "down"), onclick: p.mint ? () => open({ type: "coin", mint: p.mint }) : null },
    h("div", { class: "grow" }, h("div", { class: "t" }, p.name || p.symbol || "Moneda"), h("div", { class: "s" }, usd(p.size) + " · abierta")),
    h("div", null, h("div", { class: "pnl " + (up ? "green" : "red") }, sgn(pct, 1)), h("div", { class: "amt " + (up ? "green" : "red") }, pnl == null ? "" : chg(pnl))));
}
function homeView() {
  const st = S.state;
  if (!st) return h("div", null, h("div", { class: "sess" }, sk(56, "width:70%;margin:6px 0 8px"), sk(28, "width:50%")), sk(160, "margin:8px 16px"), sk(64, "margin:8px 16px"), sk(64, "margin:8px 16px"), sk(120, "margin:12px 16px;border-radius:16px"));
  const start = st.start_balance, bal = st.balance, pnl = (start != null && bal != null) ? (bal - start) : null;
  const up = pnl == null ? true : pnl >= 0;
  const openPos = (st.positions || []).filter((p) => !p.status || p.status === "open");
  const wl = nightWL(st);
  const path = sessionRangeText(st);
  ODO.set(usd(st.balance));
  const root = h("div");
  root.append(h("div", { class: "sess" },
    h("div", { class: "topmeta" },
      h("div", { class: "liveclk" }, h("span", { class: "pulse", "aria-hidden": "true" }), h("span", { id: "livemin" }, liveClockText(st))),
      st.mode === "PAPER" ? h("span", { class: "pill paper" }, "PAPER") : h("span", { class: "pill" }, st.mode || "")),
    h("div", { class: "kicker" }, "Saldo de la sesión"),
    h("div", { class: "balrow" }, ODO.el),
    h("div", { class: "delta" },
      pnl == null ? null : h("span", { class: up ? "up" : "dn" }, (up ? "▲ " : "▼ ") + chg(pnl) + "  " + sgn(st.today_pct)),
      h("span", { class: "pill mult track" + (st.multiplier < 1 ? " neg" : "") }, "1,00× → " + String(st.multiplier.toFixed(2)).replace(".", ",") + "×"),
      h("span", { class: "wl" }, wl.w + "W · " + wl.l + "L" + (openPos.length ? " · " + openPos.length + (openPos.length === 1 ? " abierta" : " abiertas") : ""))),
    start != null ? h("div", { class: "path" }, usd(start) + " → " + usd(bal) + (path ? " · " + path : "")) : null));
  const wrap = h("div", { class: "chartwrap" });
  const ch = S.charts[S.range];
  if (ch) { const cv = h("canvas"); wrap.append(cv); S.after.push(() => Charts.line(cv, ch, "home-" + S.range)); } else wrap.append(sk(180, "margin:0 16px"));
  root.append(wrap, h("div", { class: "ranges" }, ["LIVE", "1H", "4H", "1D", "1W", "ALL"].map((r) => h("button", { class: r === S.range ? "on" : "", onclick: () => { S.range = r; if (r !== "LIVE" && !S.charts[r]) loadRange(r); render(); } }, r))));
  root.append(h("div", { class: "snap" },
    h("div", { class: "cell" }, h("div", { class: "k" }, "Libre"), h("div", { class: "v" }, usd(st.free))),
    h("div", { class: "cell" }, h("div", { class: "k" }, "En juego"), h("div", { class: "v" }, usd(st.open_money))),
    h("div", { class: "cell" }, h("div", { class: "k" }, "Stack"), h("div", { class: "v" }, usd(st.stack)))));
  const lim = st.risk_limits || {};
  const lossLab = lim.night_loss_pct ? ("pérdida noche " + lim.today_pct + "% / tope −" + lim.night_loss_pct + "%") : null;
  const openLab = lim.max_open ? ((lim.open || 0) + " / " + lim.max_open + " abiertas") : null;
  if (lossLab || openLab) root.append(h("div", { class: "limline" }, [lossLab, openLab].filter(Boolean).join(" · ")));
  root.append(freshBtn());

  const pane = S.deskPane === "ring" ? "ring" : "office";
  const onOpen = (name) => { S.focus = name; go("agents"); };
  const arts = artAgents(st);
  const nRun = arts.filter((a) => a.status === "active").length;
  const banner = (st.mode || "PAPER") + " · " + openPos.length + " ABIERTAS · " + wl.w + "W " + wl.l + "L · " + nRun + " EN MARCHA";
  root.append(h("div", { class: "deskswitch", role: "tablist", "aria-label": "Vista de agentes" },
    h("button", { class: pane === "office" ? "on" : "", "aria-pressed": pane === "office", onclick: () => { S.deskPane = "office"; render(); } }, "Oficina"),
    h("button", { class: pane === "ring" ? "on" : "", "aria-pressed": pane === "ring", onclick: () => { S.deskPane = "ring"; render(); } }, "Anillo")));
  const stage = h("div", { class: "deskpane" });
  if (window.DeskArt) {
    stage.append(pane === "ring"
      ? DeskArt.ring(arts, { title: "DESK", sub: (st.mode || "PAPER") + " · " + nRun + " en marcha" }, onOpen)
      : DeskArt.office(arts, banner, onOpen));
  }
  root.append(stage);

  coreAgents(st).forEach((a) => {
    const stt = workerStatus(a), coin = agentCoin(a), tone = lineTone(a);
    const hue = coinHue(coin && (coin.mint || coin.address));
    root.append(h("button", { class: "liveag " + stt, onclick: () => { S.focus = a.name; go("agents"); } },
      h("div", { class: "ic", style: "background:" + colOf(a.name) + "22;color:" + colOf(a.name), html: AICO[a.name] || "" }),
      h("div", { class: "grow" },
        h("div", { class: "who" }, h("span", { class: "nm", style: "color:" + colOf(a.name) }, nickOf(a.name)), h("span", { class: "role" }, fnOf(a.name)), h("span", { class: "stpill " + stt }, STATUS_L[stt])),
        h("div", { class: "line " + tone }, hue ? h("span", { class: "cdot", style: "background:" + hue, title: coin && coin.name || "" }) : null, statusLine(a)))));
  });

  if (openPos.length) {
    root.append(h("div", { class: "shrow" }, h("h2", null, openPos.length === 1 ? "Posición abierta" : "Posiciones abiertas")));
    root.append(h("div", { class: "card list poslist" }, openPos.map(posRow)));
  }

  const rows = S.activity || st.activity || [];
  const log = h("div", { class: "desklog" },
    h("div", { class: "loghd" }, h("span", { html: "<b>$</b> tail -f noche.log" }), h("span", null, rows.length ? (rows.length + (rows.length === 1 ? " línea" : " líneas")) : "vacío")));
  if (!rows.length) log.append(h("div", { class: "empty" }, "Nada todavía esta noche"));
  else rows.slice(0, 12).forEach((r) => {
    const hue = coinHue(r.mint);
    log.append(h("button", { class: "logrow", onclick: r.mint ? opens(r) : null },
      h("span", { class: "tm" }, r.time || hm(r.ts)),
      hue ? h("span", { class: "cdot", style: "background:" + hue + ";margin-top:8px" }) : h("span", { class: "cdot", style: "background:transparent;box-shadow:none" }),
      h("span", { class: "kindpill " + (r.kind || "") }, KIND_L[r.kind] || r.kind || ""),
      h("div", { class: "msg" }, h("div", { class: "ttl" }, trAct(r.title)), r.subtitle || r.value ? h("div", { class: "sub" }, trAct(r.subtitle || "") + (r.value ? " · " + trAct(r.value) : "")) : null)));
  });
  if (rows.length) log.append(h("button", { class: "more", style: "margin:8px 12px 12px;width:calc(100% - 24px)", onclick: () => go("activity") }, "Ver toda la actividad"));
  root.append(log);
  return root;
}

// ---------- AGENTS
const VCOL = { passed: "green", cleared: "green", bought: "green", sent: "green", sold: "green", killed: "red", rejected: "red", stopped: "red", skipped: "red", missed: "red", running: "sec" };
function liveCard(a) {
  const c = a.card || {}, st = workerStatus(a), canCore = ["scanner", "auditor", "analyst", "executor", "risk"].includes(a.name);
  const locked = a.locked, can = writable() && !locked && canCore;
  const sw = canCore ? h("button", { class: "swbox", "aria-label": (st !== "paused" ? "Pausar " : "Reanudar ") + fullName(a.name), disabled: !can, onclick: async () => { if (!can) return; const r = await api("agents/" + a.name + "/" + (a.paused ? "resume" : "pause")); if (!r.ok) toast(r.j.reply || "No permitido"); refreshState(); } }, h("span", { class: "sw" + (a.paused ? "" : " on"), disabled: !can })) : h("span", { class: "hb" }, a.heartbeat ? ago(a.heartbeat) : "");
  const box = h("div", { class: "ag", id: "ag-" + a.name },
    h("div", { class: "top" }, h("span", { class: "st " + st, style: "width:10px;height:10px;border-radius:50%;background:" + (st === "active" ? "var(--green)" : st === "paused" ? "var(--orange)" : "var(--red)") }),
      h("span", { class: "nm", style: "color:" + colOf(a.name) }, fullName(a.name)),
      h("span", { class: "stpill " + st }, STATUS_L[st]), sw));
  box.append(h("div", { class: "doing" }, doingText(a)));
  box.append(h("div", { class: "cnts" }, countsText(a) + (locked ? " · bloqueado mientras hay una posición abierta" : (!can && canCore && !locked ? " · pausa desde Telegram: pause " + a.name : ""))));
  if (a.name === "auditor" && c.current && c.current.layers) {
    const ls = c.current.layers;
    box.append(h("div", { class: "layers-mini" }, [...Array(8)].map((_, i) => h("i", { class: ls[i] && ls[i].pass === true ? "p" : ls[i] && ls[i].pass === false ? "f" : (c.running && ls.findIndex((x) => x.pass == null) === i ? "r" : "") }))));
  }
  if (a.name === "risk") {
    const w = (c.watching && c.watching.length ? c.watching : (S.state && S.state.positions) || []).filter((p) => !p.status || p.status === "open");
    if (w.length) box.append(h("div", { class: "card list watch", style: "margin:0 16px 10px" }, w.map((p) => h("button", { class: "row pos " + (p.pct >= 0 ? "up" : "down"), onclick: p.mint ? () => open({ type: "coin", mint: p.mint }) : null },
      h("div", { class: "grow" }, h("div", { class: "t" }, p.name), h("div", { class: "s" }, usd(p.size) + (p.trail_active ? " · trail" : " · stop"))),
      h("div", { class: "pnl " + (p.pct >= 0 ? "green" : "red") }, sgn(p.pct, 1))))));
  }
  if (a.name === "shadow") {
    if (c.by_strategy && c.by_strategy.length) {
      box.append(h("div", { class: "strat" }, c.by_strategy.map((s) => h("span", { class: "pill" }, shortId(s.id) + " " + (s.open ? s.open + " ab." : chg(s.pnl || 0))))));
    }
    if (c.open_trades && c.open_trades.length) {
      box.append(h("div", { class: "card list watch", style: "margin:0 16px 10px" }, c.open_trades.map((tr) => h("button", { class: "row pos " + (tr.mark_pct == null ? "" : tr.mark_pct >= 0 ? "up" : "down"), onclick: tr.mint ? () => open({ type: "coin", mint: tr.mint }) : null },
        h("div", { class: "grow" }, h("div", { class: "t" }, tr.name || "Moneda"), h("div", { class: "s" }, shortId(tr.strategy) + " · " + tr.track + " · " + (tr.status === "pending" ? "pendiente" : tr.status === "exiting" ? "saliendo" : "abierta"))),
        h("div", { class: "pnl " + (tr.mark_pct == null ? "sec" : tr.mark_pct >= 0 ? "green" : "red") }, tr.mark_pct == null ? "—" : sgn(tr.mark_pct, 1))))));
    }
  }
  if (a.name === "scanner" && c.waiting && c.waiting.length) {
    box.append(h("div", { class: "card list watch", style: "margin:0 16px 10px" }, c.waiting.map((w) => h("button", { class: "row", onclick: w.mint ? () => open({ type: "coin", mint: w.mint }) : null },
      h("div", { class: "grow" }, h("div", { class: "t" }, w.name)), h("span", { class: "sec" }, w.age_min != null ? w.age_min + " min" : "")))));
  }
  const dec = h("div", { class: "dec" });
  const rows = a.decisions || [];
  if (!rows.length) {
    const empty = { scanner: "Escuchando graduaciones", auditor: "Ninguna moneda desmontada aún", analyst: "Nada puntuado aún", executor: "Sin señales aún", risk: "Nada que vigilar aún", shadow: "Aún no hay operaciones en sombra", publisher: "Sin envíos que mostrar" }[a.name] || "Sin actividad aún";
    dec.append(h("div", { class: "empty", style: "padding:16px" }, empty));
  } else {
    rows.slice(0, 8).forEach((d) => dec.append(h("div", { class: "r" }, h("span", { class: "ter", style: "font-size:13px" }, d.ts ? ago(d.ts) : d.time),
      h("div", { class: "c" }, d.link ? h("a", { href: d.link }, d.name) : h("span", null, d.name || ""), " ", h("span", null, d.reason)), h("span", { class: "vd " + (VCOL[d.verdict] || "") }, VES[d.verdict] || d.verdict))));
  }
  box.append(dec);
  if (canCore) box.append(h("div", { style: "padding:6px 16px 10px" }, h("button", { class: "btn small", onclick: () => { S.focus = "set-" + a.name; go("account"); } }, "Ajustes")));
  return box;
}
function agentsView() {
  const st = S.state;
  if (!st) return h("div", null, h("h1", { class: "big" }, "Agentes"), [...Array(3)].map(() => sk(190, "margin:0 16px 12px;border-radius:18px")));
  const list = workersOf(st);
  const root = h("div", null, h("h1", { class: "big" }, "Agentes"));
  list.forEach((a) => root.append(liveCard(a)));
  return root;
}

// ---------- ACTIVITY
function activityView() {
  const rows = S.actAll || S.activity;
  if (!rows) return h("div", null, h("h1", { class: "big" }, "Actividad"), sk(280, "margin:0 16px;border-radius:18px"));
  const root = h("div", null, h("h1", { class: "big" }, "Actividad"));
  const filters = [["all", "Todas"], ["bought", "Compras"], ["sold", "Ventas"], ["stopped", "Stop"], ["rejected", "Rechazos"]];
  root.append(h("div", { class: "filters", role: "tablist", "aria-label": "Filtro de actividad" }, filters.map(([k, l]) => h("button", { class: (S.actFilter || "all") === k ? "on" : "", "aria-pressed": (S.actFilter || "all") === k, onclick: () => { S.actFilter = k; S.actShown = 30; render(); } }, l))));
  const shown = (S.actFilter && S.actFilter !== "all") ? rows.filter((r) => r.kind === S.actFilter) : rows;
  if (!shown.length) { root.append(h("div", { class: "card" }, emptyBox(rows.length ? "Nada en este filtro" : "Nada todavía esta noche"))); return root; }
  root.append(h("div", { class: "card list" }, shown.slice(0, S.actShown).map(actRow)));
  if (shown.length > S.actShown) root.append(h("button", { class: "more", onclick: () => { S.actShown += 30; render(); } }, "Mostrar más"));
  return root;
}

// ---------- AUDITOR screen (beam: 350ms per layer, 150ms to green or red, waits for the server)
const A = (function () {
  let mint = null, raf = 0, m = null;
  const stop = () => { cancelAnimationFrame(raf); raf = 0; mint = null; m = null; };
  function layersOf(doc) { return doc && doc.audit ? doc.audit.layers : null; }
  function begin(mm, doc) {
    if (mint === mm && m) { m.doc = doc; paint(); if (!m.finished && !raf) loop(performance.now()); return; }
    cancelAnimationFrame(raf); mint = mm;
    m = { doc, idx: 0, phase: "travel", t0: performance.now(), from: -1, beam: -1, mix: Array(8).fill(0), states: Array(8).fill("idle"), settled: 0, finished: false };
    loop(performance.now());
  }
  function loop(now) {
    if (!m) return;
    const L = layersOf(m.doc);
    if (!L) { raf = requestAnimationFrame(loop); return; }
    if (reduce()) { L.forEach((r, i) => { m.states[i] = r.pass === true ? "pass" : r.pass === false ? "fail" : "idle"; m.mix[i] = 1; }); m.settled = L.filter((r) => r.pass !== null).length; m.finished = m.doc.audit.status !== "running"; m.beam = null; paint(); return; }
    if (m.idx < 8) {
      if (m.phase === "travel") { const p = Math.min(1, (now - m.t0) / 350); m.beam = m.from + (m.idx - m.from) * p; if (p >= 1) m.phase = "wait"; }
      if (m.phase === "wait") { const r = L[m.idx]; if (r && r.pass !== null) { m.phase = "settle"; m.t0 = now; m.states[m.idx] = r.pass ? "pass" : "fail"; } }
      if (m.phase === "settle") {
        const p = Math.min(1, (now - m.t0) / 150); m.mix[m.idx] = p;
        if (p >= 1) { m.settled = m.idx + 1; if (!L[m.idx].pass) { m.idx = 8; m.finished = true; } else { m.from = m.idx; m.idx++; m.phase = "travel"; m.t0 = now; if (m.idx >= 8) m.finished = true; } }
      }
    }
    paint();
    if (!m.finished || m.idx < 8) raf = requestAnimationFrame(loop); else raf = 0;
  }
  function paint() {
    const cv = document.getElementById("discs"); if (!cv || !m) return;
    Charts.discs(cv, { states: m.states, mix: m.mix, beamY: m.idx < 8 && !m.finished ? m.beam : null });
    const L = layersOf(m.doc) || [];
    document.querySelectorAll("[data-layer]").forEach((row) => {
      const i = +row.dataset.layer, r = L[i], show = i < m.settled || (m.finished && r);
      row.classList.toggle("hid", !show);
      const ic = row.querySelector(".ic"), vl = row.querySelector(".vl");
      if (show && r) { ic.className = "ic " + (r.pass === true ? "p" : r.pass === false ? "f" : ""); ic.textContent = r.pass === true ? "✓" : r.pass === false ? "✕" : "–"; vl.textContent = r.value; }
      else { ic.className = "ic"; ic.textContent = ""; vl.textContent = "…"; }
    });
    const msg = document.getElementById("amsg"); if (!msg) return;
    const au = m.doc.audit; msg.textContent = "";
    if (m.finished && au.status === "rejected") msg.append(h("div", { class: "h red" }, "Rechazada · " + au.reason), h("div", { class: "s" }, "Grok Bot no comprará " + (m.doc.name || m.doc.symbol || "esta moneda")));
    else if (m.finished && au.status === "passed") msg.append(h("div", { class: "h green" }, "Despejada · 8/8 capas"),
      h("div", { class: "s" }, au.sent ? "Enviada a Executor · " + usd(au.sent.size) : (m.doc.analyst && !m.doc.analyst.pass ? "Analyst dijo que no · " + m.doc.analyst.reason : "Pasa a Analyst")));
    else msg.append(h("div", { class: "h" }, "Desmontando…"));
  }
  return { begin, stop, paint };
})();
function auditorView() {
  let mint = S.screen.mint;
  if (!mint && S.state) { const a = S.state.agents.find((x) => x.name === "auditor"); mint = a && a.card.current && a.card.current.mint; }
  if (!mint) return h("div", null, S.state ? h("div", { class: "card", style: "margin-top:24px" }, emptyBox("Ninguna moneda desmontada aún")) : sk(300, "margin:16px"));
  const doc = S.coins[mint];
  if (!doc) return S.coinErr[mint] ? h("div", { class: "card", style: "margin-top:24px" }, emptyBox("Aún no hay auditoría de esta moneda")) : h("div", null, sk(60, "margin:8px 16px"), sk(300, "margin:12px 16px"), sk(300, "margin:12px 16px"));
  if (!doc.audit || !doc.audit.status) return h("div", { class: "card", style: "margin-top:24px" }, emptyBox("Ninguna moneda desmontada aún"));
  const root = h("div", { class: "cn" }, h("div", { class: "nm" }, doc.name || doc.symbol || "Moneda"), h("div", { class: "sub" }, (doc.symbol || "") + " · Solana"));
  const cv = h("canvas", { id: "discs" });
  root.append(h("div", { style: "margin:8px -16px 0" }, cv));
  root.append(h("div", { class: "msg", id: "amsg" }));
  const card = h("div", { class: "card" });
  doc.audit.layers.forEach((l, i) => card.append(h("div", { class: "layer hid", "data-layer": i }, h("div", { class: "ic" }), h("div", { class: "nm" }, l.name), h("div", { class: "vl" }, "…"))));
  root.append(card);
  const on = S.state && S.state.settings["auditor.enabled"].value;
  const can = writable();
  const tg = h("button", { class: "toggle", disabled: !can, onclick: async () => {
      if (!can) return;
      if (on && !(confirm("¿Apagar el Auditor? Las monedas pasarían a Analyst sin desmontarse.") && confirm("¿Seguro? No se comprobará nada antes de comprar."))) return;
      const r = await api("settings", { key: "auditor.enabled", value: on ? "false" : "true" }); if (!r.ok) toast(r.j.reply || "No permitido"); refreshState();
    } }, h("span", null, "Desmontar antes de comprar"), h("span", { class: "sw" + (on ? " on" : ""), disabled: !can }));
  root.append(h("div", { class: "card", style: "margin-bottom:8px" }, tg));
  root.append(h("div", { class: "foot" }, can ? "Para apagarlo te lo pide dos veces." : "Solo lectura aquí. Cámbialo en Telegram: set auditor enabled off"));
  root.append(h("a", { class: "btn blue", href: doc.link }, "Abrir en FOMO"));
  S.after.push(() => A.begin(mint, doc));
  return root;
}

// ---------- COIN screen
function coinView() {
  const mint = S.screen.mint, doc = S.coins[mint];
  if (!doc) {
    if (S.coinErr[mint]) return h("div", { class: "card", style: "margin-top:24px" }, emptyBox("Aún no hay datos de esta moneda"));
    return h("div", null, sk(40, "width:55%;margin:8px 16px"), sk(56, "width:60%;margin:12px 16px"), sk(280, "margin:12px 16px"), sk(130, "margin:12px 16px"));
  }
  const pos = doc.position, root = h("div");
  const paper = S.state && S.state.mode === "PAPER";
  root.append(h("div", { class: "cn" }, h("div", { class: "nm" }, doc.name || doc.symbol || "Moneda", paper ? h("span", { class: "pill paper" }, "PAPER") : null),
    h("div", { class: "sub" }, (doc.symbol || "?") + " · " + doc.chain + " · " + ageOf(doc), h("span", { class: "chip " + (doc.shield.rejected ? "bad" : "ok") }, doc.shield.ok + "/" + doc.shield.total)),
    h("div", { class: "price" }, fmtP(doc.price)),
    pos && pos.since_entry_pct != null ? h("div", { style: "font-weight:600;font-size:17px", class: pos.since_entry_pct >= 0 ? "green" : "red" }, (pos.since_entry_pct >= 0 ? "▲ " : "▼ ") + Math.abs(pos.since_entry_pct).toFixed(1) + "% desde la entrada") : h("div", { style: "min-height:22px" })));
  const cw = h("div", { class: "chartwrap", style: "margin-top:10px" });
  if (doc.candles && doc.candles.length) { const cv = h("canvas"); cw.append(cv); S.after.push(() => Charts.candles(cv, { candles: doc.candles, riskLine: doc.lines ? doc.lines.risk_line : null })); }
  else cw.append(h("div", { class: "card" }, emptyBox("Aún no hay historial de precio")));
  root.append(cw);
  const st = doc.stats;
  root.append(h("div", { class: "stats", style: "margin-top:12px" }, h("div", null, h("div", { class: "k" }, "Cap. de mercado"), h("div", { class: "v" }, big(st.mcap))), h("div", null, h("div", { class: "k" }, "Liquidez"), h("div", { class: "v" }, big(st.liquidity))),
    h("div", null, h("div", { class: "k" }, "Volumen 24 h"), h("div", { class: "v" }, big(st.volume24))), h("div", null, h("div", { class: "k" }, "Holders"), h("div", { class: "v" }, st.holders == null ? "n/d" : st.holders))));
  const L = doc.lines;
  if (pos && pos.open && L) {
    const left = L.timeout_left_s, lt = left == null ? "n/d" : Math.floor(left / 3600) + " h " + String(Math.floor((left % 3600) / 60)).padStart(2, "0") + " min";
    root.append(h("div", { class: "shrow" }, h("h2", null, "Tu posición · " + usd(pos.size) + " dentro · Executor")));
    root.append(h("div", { class: "card kv" }, h("div", { class: "row" }, h("span", null, "Línea de stop"), h("span", { class: "v red" }, fmtP(L.stop) + " · -" + pos.stop_pct + "%")),
      h("div", { class: "row" }, h("span", null, "Línea de trail"), h("span", { class: "v green" }, L.trail != null ? fmtP(L.trail) : "empieza en " + fmtP(L.trail_start))),
      h("div", { class: "row" }, h("span", null, "Tiempo hasta el timeout"), h("span", { class: "v" }, lt))));
  }
  const sell = pos && pos.open;
  root.append(h("a", { class: "btn " + (sell ? "red" : "green"), href: doc.link, style: "margin-top:6px" }, sell ? "Vender en FOMO" : "Comprar en FOMO"));
  root.append(h("div", { class: "foot" }, "Auditoría y score: " + (doc.audit.status ? doc.audit.status : "sin auditar") + (doc.analyst ? " · score " + doc.analyst.score : "")));
  return root;
}

// ---------- ACCOUNT
const GROUPS = [
  ["Scanner", "scanner", ["min_liquidity_usd", "max_top10_pct", "max_h1_change_pct", "poll_s", "min_pool_age_min", "max_wait_min", "runner_h24_pct"]],
  ["Auditor", "auditor", ["enabled", "max_dev_pct", "max_top10_pct", "min_lp_locked_pct", "min_pool_age_min", "max_bundled", "max_delegated_accounts", "retries"]],
  ["Analyst", "analyst", ["mode", "min_alive_6h", "min_organic", "max_chase", "min_score", "timeout_s"]],
  ["Analyst (reglas)", "analyst", ["alive_volume_h1", "organic_buys_h1", "bundled_penalty", "flush_drop_m5_pct", "chase_h1_pct"]],
  ["Executor", "executor", ["stack_pct", "max_pool_pct", "min_ticket_usd", "below_min", "recheck_liq_drop_pct", "recheck_price_up_pct", "confirm_window_min"]],
  ["Risk", "risk", ["poll_s", "stop_pct", "trail_start_pct", "trail_pct", "timeout_h", "timeout_min_gain_pct", "confirm_window_min", "night_loss_pct", "max_open"]],
  ["Desk", "desk", ["paper_start_stack", "report_time", "notifier", "rpc_url", "push_rejects", "fees_ref_discount", "fomo_handle"]],
];
function settingRow(key, m) {
  const can = writable(), t = m.type, note = h("div", { class: "note" }, "");
  const send = async (v) => { const r = await api("settings", { key, value: String(v) }); note.textContent = r.j.reply || ""; note.style.color = r.ok ? "" : "var(--red)"; if (r.ok) refreshState(); };
  const lab = h("span", { class: "lb" }, SL[key] || m.label);
  if (t === "bool") return h("div", { class: "set" }, h("div", { class: "top" }, lab, h("button", { class: "swbox", disabled: !can, onclick: () => can && send(!m.value) }, h("span", { class: "sw" + (m.value ? " on" : ""), disabled: !can }))), note);
  if (String(t).startsWith("choice:")) return h("div", { class: "set" }, h("div", { class: "top" }, lab), h("div", { class: "seg", style: "margin-top:6px" }, t.split(":")[1].split("|").map((o) => h("button", { class: o === m.value ? "on" : "", disabled: !can, onclick: () => can && send(o) }, o))), note);
  if (t === "str" || t === "time") { const inp = h("input", { type: "text", value: m.value, disabled: !can, style: "width:200px" }); inp.addEventListener("change", () => send(inp.value)); return h("div", { class: "set" }, h("div", { class: "top" }, lab, inp), note); }
  const lo = m.min, hi = m.max, smax = hi <= m.default * 20 ? hi : m.default * 5;
  const step = (smax - lo) <= 1 ? 0.01 : (smax - lo) <= 20 ? 0.1 : (smax - lo) <= 1000 ? 1 : Math.round((smax - lo) / 200);
  const num = h("input", { type: "number", inputmode: "decimal", value: m.value, min: lo, max: hi, step: "any", disabled: !can });
  const rg = h("input", { type: "range", min: lo, max: smax, step, value: Math.min(m.value, smax), disabled: !can });
  rg.addEventListener("input", () => { num.value = rg.value; });
  rg.addEventListener("change", () => send(rg.value)); num.addEventListener("change", () => send(num.value));
  return h("div", { class: "set" }, h("div", { class: "top" }, lab, num), rg, note);
}
function accountView() {
  const st = S.state;
  if (!st) return h("div", null, h("h1", { class: "big" }, "Cuenta"), [...Array(4)].map(() => sk(120, "margin:0 16px 12px;border-radius:18px")));
  const ac = st.account, can = writable(), root = h("div", null, h("h1", { class: "big" }, "Cuenta"));
  root.append(h("div", { class: "card", style: "padding:12px 16px" },
    h("div", { class: "seg" }, ["PAPER", "LIVE"].map((m) => h("button", { class: (ac.mode === m ? "on " : "") + (m === "LIVE" ? "live" : ""), disabled: !can && ac.mode !== m ? false : false, onclick: async () => {
      if (!can) { toast("Cámbialo en Telegram: " + m.toLowerCase()); return; }
      if (m === ac.mode) return;
      let body = { mode: m }; if (m === "LIVE") { const t = prompt("Escribe LIVE para confirmar. El dinero solo se mueve cuando tú pulsas Comprar en FOMO."); if (t !== "LIVE") return; body.confirm = "LIVE"; }
      const r = await api("mode", body); toast(r.j.reply || r.j.error || "hecho"); refreshState();
    } }, m))),
    h("div", { class: "foot", style: "margin:8px 0 0" }, can ? "LIVE exige una noche completa en PAPER y escribir LIVE." : "Solo lectura aquí (sin puerto público). Cámbialo en Telegram: paper | live"),
    h("div", { class: "row", style: "padding:6px 0;min-height:56px" }, h("span", null, "Stack"), can && ac.mode === "LIVE"
      ? h("input", { class: "fld", type: "number", value: ac.stack, onchange: async (e) => { const r = await api("settings", { key: "desk.live_stack", value: e.target.value }); toast(r.j.reply || "guardado"); refreshState(); } })
      : h("span", { class: "v" }, usd(ac.stack)))));
  root.append(h("div", { class: "card" },
    h("a", { class: "row", href: ac.profile_url }, h("span", null, "Tu perfil de FOMO"), h("span", { class: "sec" }, "@" + ac.fomo_handle + " ›")),
    h("button", { class: "row", onclick: async () => { const u = ac.signup_url; if (navigator.share) { try { await navigator.share({ url: u, title: "FOMO" }); } catch (_) {} } else { try { await navigator.clipboard.writeText(u); } catch (_) {} toast("Enlace copiado"); } } }, h("span", null, "Invitar a un amigo"), h("span", { class: "sec" }, "Compartir ›")),
    h("button", { class: "row", onclick: () => open({ type: "report" }) }, h("span", null, "Último informe de la mañana"), h("span", { class: "sec" }, "›"))));
  const nDev = ac.web_push_devices || 0;
  const pushStatus = nDev ? ("activos · " + nDev + (nDev === 1 ? " teléfono" : " teléfonos")) : (pushSupported() ? "este teléfono aún no está registrado" : "este navegador no los admite");
  const pushKids = [
    h("div", { class: "row" }, h("span", null, "Telegram"), h("span", { class: "v " + (ac.telegram && ac.telegram.connected ? "green" : "red") }, ac.telegram && ac.telegram.connected ? "conectado" : "no conectado")),
    h("button", { class: "row", onclick: async () => { if (!can) { toast("Envía test push en Telegram"); return; } const r = await api("push", { test: true }); toast(r.j.sent ? "Aviso de prueba enviado" : "El aviso ha fallado"); } }, h("span", null, "Enviar aviso de prueba"), h("span", { class: "sec" }, can ? "›" : "por Telegram")),
    h("div", { class: "row" }, h("span", null, "Avisos web"), h("span", { class: "sec" }, pushStatus)),
    h("button", { class: "row", onclick: () => enablePush() }, h("span", null, nDev ? "Registrar de nuevo este teléfono" : "Activar avisos en este teléfono"), h("span", { class: "sec" }, "›"))
  ];
  if (S.pushHint) {
    const tg = document.createElement("a");
    tg.className = "row"; tg.href = "https://t.me/Hodei_desk_bot"; tg.target = "_blank"; tg.rel = "noopener"; tg.textContent = "Abrir el bot en Telegram ›";
    pushKids.push(h("div", { class: "pushhint" },
      h("div", { class: "t" }, "Código copiado"),
      h("div", { class: "s" }, "Ábrelo en Telegram (@Hodei_desk_bot) y envía el mensaje pegado (empieza por /avisos). Luego escribe test push para comprobar."),
      tg));
  }
  const lim = st.risk_limits || {};
  pushKids.push(
    h("div", { class: "row" }, h("span", null, "Tope de pérdida por noche"), h("span", { class: "sec" }, lim.night_loss_pct ? ("−" + lim.night_loss_pct + "% (hoy " + (lim.today_pct >= 0 ? "+" : "") + lim.today_pct + "%)") : "sin tope · en Telegram: set night loss to 15")),
    h("div", { class: "row" }, h("span", null, "Máx. posiciones abiertas"), h("span", { class: "sec" }, lim.max_open ? (String(lim.open || 0) + " / " + lim.max_open) : "sin tope · en Telegram: set max open to 3"))
  );
  root.append(h("div", { class: "card" }, pushKids));
  if (st.ticket_note) root.append(h("div", { class: "foot" }, trAct(st.ticket_note)));
  root.append(h("div", { class: "shrow" }, h("h2", null, "Ajustes")));
  if (!can) root.append(h("div", { class: "foot", style: "margin-top:-6px" }, "Solo lectura en este montaje. Cambia los ajustes en Telegram, p. ej. set stop to -8%."));
  const shown = new Set();
  GROUPS.forEach(([title, sec, keys]) => {
    const id = "set-" + sec + (title.includes("reglas") || title.includes("rules") ? "-rules" : "");
    const want = S.focus === id || S.focus === "set-" + sec;
    const card = h("details", { class: "card", id });
    if (want) card.setAttribute("open", "");
    card.append(h("summary", null, title));
    keys.forEach((k) => { const key = sec + "." + k, m = st.settings[key]; if (m) { shown.add(key); card.append(settingRow(key, m)); } });
    root.append(card);
  });
  const adv = Object.keys(st.settings).filter((k) => !shown.has(k) && k !== "desk.mode");
  if (adv.length) root.append(h("details", { class: "card" }, h("summary", null, "Avanzado", h("span", { class: "sec", style: "font-weight:400" }, " · " + adv.length + " más")), adv.map((k) => settingRow(k, st.settings[k]))));
  return root;
}

// ---------- REPORT, SEARCH, BELL
function reportView() {
  const r = S.report;
  if (!r) return S.reportErr ? h("div", { class: "card", style: "margin-top:24px" }, emptyBox("Aún no hay informe de la mañana")) : h("div", null, sk(60, "margin:8px 16px"), sk(220, "margin:12px 16px"));
  const root = h("div", null, h("h1", { class: "big" }, "Noche " + r.night));
  root.append(h("div", { class: "foot", style: "margin-top:-6px" }, r.mode + " · P&L " + usd(r.pnl) + " · fees " + usd(r.fees_usd) + " · " + r.coins_seen + " monedas vistas · Jev " + r.jev_tokens + " tokens"));
  const trades = (title, ts) => { root.append(h("div", { class: "shrow" }, h("h2", null, title))); root.append(ts.length ? h("div", { class: "card" }, ts.map((t) => h("a", { class: "row", href: t.link }, h("div", { class: "grow" }, h("div", { class: "t" }, t.name), h("div", { class: "s" }, t.rule + " · " + fmtP(t.entry) + " → " + fmtP(t.exit))), h("div", { class: "v " + (t.pnl >= 0 ? "green" : "red") }, usd(t.pnl) + " · " + sgn(t.pct, 1))))) : h("div", { class: "card" }, emptyBox("Ninguna"))); };
  trades("Operaciones en rojo", r.red); trades("Operaciones en verde", r.green);
  root.append(h("div", { class: "shrow" }, h("h2", null, "Descartes del Scanner")), h("div", { class: "card" }, Object.keys(r.scanner_kills).length ? Object.entries(r.scanner_kills).map(([k, v]) => h("div", { class: "row" }, h("span", null, k), h("span", { class: "v" }, v))) : emptyBox("Ninguno")));
  root.append(h("div", { class: "shrow" }, h("h2", null, "Rechazos del Auditor")), h("div", { class: "card" }, r.auditor_refusals.length ? r.auditor_refusals.map((x) => h("a", { class: "row", href: x.link }, h("div", { class: "grow" }, h("div", { class: "t" }, x.name || "?"), h("div", { class: "s" }, "capa " + x.layer + " " + x.layerName + " · " + x.value)), h("span", { class: "sec" }, x.time))) : emptyBox("Ninguno")));
  root.append(h("div", { class: "shrow" }, h("h2", null, "Rechazos de Analyst")), h("div", { class: "card" }, r.analyst_rejects.length ? r.analyst_rejects.map((x) => h("a", { class: "row", href: x.link }, h("div", { class: "grow" }, h("div", { class: "t" }, x.name || "?"), h("div", { class: "s" }, x.rule)), h("span", { class: "sec" }, x.time))) : emptyBox("Ninguno")));
  root.append(h("div", { class: "foot" }, r.footer));
  return root;
}
function searchView() {
  const st = S.state, root = h("div");
  const inp = h("input", { type: "search", placeholder: "Nombre, símbolo o mint", value: S.q, autofocus: true });
  const list = h("div", { class: "card list" });
  const fill = () => {
    list.textContent = ""; const q = (inp.value || "").trim().toLowerCase(); S.q = inp.value;
    const rs = (st ? st.search : []).filter((c) => !q || [c.name, c.symbol, c.mint].some((x) => (x || "").toLowerCase().includes(q))).slice(0, 30);
    if (!rs.length) list.append(emptyBox(q && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(inp.value.trim()) ? "Abrir este mint" : (st ? "No hay ninguna moneda" : "Cargando…")));
    rs.forEach((c) => list.append(h("button", { class: "row", onclick: () => { S.screen = null; S.stack.pop(); open({ type: "coin", mint: c.mint }); } }, h("div", { class: "grow" }, h("div", { class: "t" }, c.name || c.symbol), h("div", { class: "s" }, (c.symbol || "") + " · " + c.mint.slice(0, 4) + "…" + c.mint.slice(-4))))));
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(inp.value.trim()) && !rs.length) list.append(h("button", { class: "row", onclick: () => { S.screen = null; S.stack.pop(); open({ type: "coin", mint: inp.value.trim() }); } }, h("span", null, "Abrir " + inp.value.trim().slice(0, 8) + "…")));
  };
  inp.addEventListener("input", fill); fill();
  root.append(h("div", { class: "search" }, inp), list);
  return root;
}
function bellView() {
  const st = S.state;
  if (!st) return sk(240, "margin:16px");
  return st.pushes.length ? h("div", { class: "card list", style: "margin-top:12px" }, st.pushes.map((p) => h("button", { class: "row", onclick: () => p.mint && open({ type: "coin", mint: p.mint }) }, h("div", { class: "grow" }, h("div", { class: "t" }, p.text), h("div", { class: "s" }, "Grok Bot · " + p.time))))) : h("div", { class: "card", style: "margin-top:12px" }, emptyBox("Aún no hay avisos"));
}

// ---------- shell
S.after = [];
function render() {
  S.rendered = true;
  const y = window.scrollY, car = document.getElementById("car"), cl = car ? car.scrollLeft : 0;
  S.after = [];
  let body;
  const t = S.screen ? S.screen.type : S.tab;
  try {
    body = { home: homeView, agents: agentsView, activity: activityView, account: accountView, coin: coinView, auditor: auditorView, report: reportView, search: searchView, bell: bellView }[t]();
  } catch (e) { body = h("div", { class: "card", style: "margin-top:24px" }, emptyBox("Ha fallado el dibujo de esta pantalla")); console.error(e); }
  if (t !== "auditor") A.stop();
  $app.textContent = "";
  $app.append(nav(), errRow(), body, tabs());
  if (S.toast) $app.append(h("div", { class: "toast" }, S.toast));
  S.after.forEach((f) => f());
  const nc = document.getElementById("car"); if (nc) nc.scrollLeft = cl;
  if (S.focus) { const id = S.focus.startsWith("set-") ? S.focus : "ag-" + S.focus; const el = document.getElementById(id); S.focus = null; if (el) el.scrollIntoView(); else window.scrollTo(0, y); }
  else window.scrollTo(0, y);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) S.due.state = 0; });
render(); setInterval(tick, 1000); tick();
if (S.screen && S.screen.type === "report") loadReport();
if (!S.screen && S.range !== "LIVE") loadRange(S.range);
if (!S.screen && S.tab === "activity") loadActivity();
if (FAIL) setTimeout(refreshState, 1200);
// auditor without ?coin=: pick the latest audited coin once the state arrives
(function pick() { if (S.screen && S.screen.type === "auditor" && !S.screen.mint) { const iv = setInterval(() => { if (S.state) { clearInterval(iv); const a = S.state.agents.find((x) => x.name === "auditor"); const m = a && a.card.current && a.card.current.mint; if (m) { S.screen.mint = m; loadCoin(m); } else render(); } }, 300); } })();


// ---------- web push (plan B registers the subscription via Telegram so the API stays off the public internet)
function pushSupported() {
  return !!(window.isSecureContext && navigator.serviceWorker && window.PushManager && window.Notification);
}
function b64urlToBytes(s) {
  const pad = s + "=".repeat((4 - s.length % 4) % 4);
  const raw = atob(pad.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
async function enablePush() {
  if (!pushSupported()) { toast("Este navegador no admite avisos web"); return; }
  try {
    const reg = await navigator.serviceWorker.register("./sw.js");
    await navigator.serviceWorker.ready;
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { toast("Permiso denegado. Activa las notificaciones de Chrome para este sitio."); return; }
    const pub = (await (await fetch("vapid_public.txt", { cache: "no-store" })).text()).trim();
    if (!pub || pub.length < 20) { toast("Falta la clave pública de avisos"); return; }
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(pub) });
    const json = sub.toJSON();
    if (planA()) {
      const r = await api("push", { subscription: json });
      if (r && r.j && r.j.ok) { toast("Avisos web activos"); S.pushHint = null; render(); }
      else toast("No se ha podido registrar en el servidor");
      return;
    }
    const payload = "/avisos " + btoa(unescape(encodeURIComponent(JSON.stringify(json)))).replace(/=+$/, "");
    try { await navigator.clipboard.writeText(payload); } catch (_) {}
    S.pushHint = true;
    toast("Código copiado. Pégalo en el bot de Telegram");
    render();
  } catch (err) {
    toast("No se han podido activar los avisos");
  }
}
if ("serviceWorker" in navigator && !LOCAL) navigator.serviceWorker.register("./sw.js").catch(() => {});
