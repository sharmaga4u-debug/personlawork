// Host page: connects the agent (agent.js) to the A2UI renderer and adds the things a web page
// owns: navigation, language, local storage, printing and file download.
import { A2UIRenderer } from "./a2ui-renderer.js";
import { QuoteAgent } from "./agent.js";

const PREFIX = "quotekit.";
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(PREFIX + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    if (v == null) localStorage.removeItem(PREFIX + k);
    else localStorage.setItem(PREFIX + k, JSON.stringify(v));
  },
};

const $ = (id) => document.getElementById(id);
const root = $("surfaces");
let lang = store.get("lang", "en");
let view = "estimate";
let agent;
let renderer;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// Host functions the agent may call with callRendererFunction (catalog extension).
const hostFunctions = {
  printQuote({ quote: q }) {
    if (!q) return false;
    const b = q.business || {};
    $("print").innerHTML = `
      <div class="pq">
        <div class="pq-head"><div><h1>${esc(b.name || "Estimate")}</h1><div>${esc(b.city || "")} ${b.wa ? "· " + esc(b.wa) : ""}</div></div>
        <div class="pq-id">${esc(q.labels.quote)} ${esc(q.id)}<br>${esc(new Date(q.when).toLocaleString("en-IN"))}</div></div>
        <p><strong>${esc(q.customer.name)}</strong> · ${esc(q.customer.phone)} ${q.customer.area ? "· " + esc(q.customer.area) : ""}</p>
        <h2>${esc(q.product)}</h2><p>${esc(q.summary)}</p>
        <table>${q.lines.map((l) => `<tr><td>${esc(l.label)}</td><td>${esc(l.amount)}</td></tr>`).join("")}
          <tr class="sep"><td>${esc(q.labels.subtotal)}</td><td>${esc(q.subtotal)}</td></tr>
          <tr><td>${esc(q.labels.install)}</td><td>${esc(q.install)}</td></tr>
          <tr><td>${esc(q.labels.gst)}</td><td>${esc(q.gst)}</td></tr>
          <tr class="tot"><td>${esc(q.labels.total)}</td><td>${esc(q.total)}</td></tr></table>
        <p class="pq-note">${esc(q.labels.disclaimer)}<br>${esc(q.labels.sample)}</p>
      </div>`;
    setTimeout(() => window.print(), 50);
    return true;
  },
  openWhatsApp({ url }) {
    if (!/^https:\/\/wa\.me\/[0-9]*\?text=/.test(url || "")) return false; // only WhatsApp share links
    window.open(url, "_blank", "noopener");
    return true;
  },
  downloadFile({ name, text }) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = name || "download.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return true;
  },
};

function apply(msgs) {
  for (const m of msgs) {
    const resp = renderer.process(m);
    if (resp?.version) renderer.log.push({ dir: "out", msg: resp }); // only real renderer->agent replies
  }
  drawLog();
}

function onAction(msg, meta) {
  apply(agent.handle(msg, meta));
  if (msg.action.name === "openSaved") setNav("estimate");
}

let timer;
function onDataChange(surfaceId) {
  const s = renderer.surfaces.get(surfaceId);
  if (!s || !s.data.product) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    // Live price: the page asks the agent to re-price; the formula stays with the agent.
    const msg = { version: "v1.0", action: { name: "recalculate", surfaceId, sourceComponentId: "host", timestamp: new Date().toISOString(), context: {} } };
    const meta = { version: "v1.0", surfaces: { [surfaceId]: structuredClone(s.data) } };
    renderer.log.push({ dir: "out", msg, meta });
    apply(agent.handle(msg, meta));
  }, 120);
}

function setNav(v) {
  view = v;
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
  $("hostbar").hidden = v !== "rates";
  $("hostMsg").textContent = "";
}

function boot(v = view) {
  root.replaceChildren();
  agent = new QuoteAgent({ store, lang });
  renderer = new A2UIRenderer(root, { onAction, onDataChange, functions: hostFunctions, agentCallable: Object.keys(hostFunctions), locale: "en-IN" });
  setNav(v);
  apply(agent.open(v));
  document.documentElement.lang = lang;
  $("langBtn").textContent = lang === "en" ? "తెలుగు" : "English";
  document.querySelectorAll(".tabs button").forEach((b) => (b.textContent = b.dataset[lang]));
  $("bizName").textContent = store.get("business", {}).name || "QuoteKit";
}

function drawLog() {
  if ($("logPanel").hidden) return;
  const items = renderer.log.slice(-40).reverse();
  $("log").innerHTML = items
    .map(({ dir, msg }) => `<li class="${dir}"><span>${dir}</span><pre>${esc(JSON.stringify(msg, null, 1)).slice(0, 4000)}</pre></li>`)
    .join("");
}

document.querySelectorAll(".tabs button").forEach((b) =>
  b.addEventListener("click", () => {
    if (b.dataset.view === "settings" || view === "settings") $("bizName").textContent = store.get("business", {}).name || "QuoteKit";
    setNav(b.dataset.view);
    apply(agent.open(b.dataset.view));
  }),
);
$("langBtn").onclick = () => {
  lang = lang === "en" ? "te" : "en";
  store.set("lang", lang);
  boot(view);
};
$("logBtn").onclick = () => {
  const p = $("logPanel");
  p.hidden = !p.hidden;
  $("logBtn").setAttribute("aria-pressed", String(!p.hidden));
  drawLog();
};
$("csvIn").onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const res = agent.importCsv(await f.text());
  e.target.value = "";
  if (res.errors.length) $("hostMsg").textContent = `Not imported: ${res.errors.slice(0, 3).join("; ")}`;
  else {
    apply(res.msgs);
    $("hostMsg").textContent = `Imported. ${res.changed} rate(s) changed.`;
  }
};
window.addEventListener("afterprint", () => ($("print").innerHTML = ""));

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
boot("estimate");
