// Host page: connects the agent (agent.js) to the A2UI renderer and adds what a web page owns:
// tabs, language, local storage, opening WhatsApp links and saving files.
import { A2UIRenderer } from "./a2ui-renderer.js";
import { DeskAgent } from "./agent.js";

const PREFIX = "classdesk.";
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
let view = "book";
let agent;
let renderer;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Host functions the agent may call with callRendererFunction (catalog extension, agentOnly).
const hostFunctions = {
  openWhatsApp({ url }) {
    if (!/^https:\/\/wa\.me\/[0-9]*\?text=/.test(url || "")) return false; // only WhatsApp chat links
    window.open(url, "_blank", "noopener");
    return true;
  },
  downloadFile({ name, text }) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
    a.download = name || "download.csv";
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

const SCREEN_OF = { joinBooking: "fees", addStudent: "fees", bookAnother: "book" };
function onAction(msg, meta) {
  apply(agent.handle(msg, meta));
  if (SCREEN_OF[msg.action.name]) setNav(SCREEN_OF[msg.action.name]);
  if (["saveCentre", "loadSample", "clearAll"].includes(msg.action.name)) drawName();
}

function setNav(v) {
  view = v;
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
}
function drawName() {
  $("centreName").textContent = store.get("centre", {}).name || "ClassDesk";
}

function boot(v = view) {
  root.replaceChildren();
  agent = new DeskAgent({ store, lang });
  renderer = new A2UIRenderer(root, { onAction, functions: hostFunctions, agentCallable: Object.keys(hostFunctions), locale: "en-IN" });
  setNav(v);
  apply(agent.open(v));
  document.documentElement.lang = lang;
  $("langBtn").textContent = lang === "en" ? "తెలుగు" : "English";
  document.querySelectorAll(".tabs button").forEach((b) => (b.textContent = b.dataset[lang]));
  drawName();
}

function drawLog() {
  if ($("logPanel").hidden) return;
  $("log").innerHTML = renderer.log
    .slice(-40)
    .reverse()
    .map(({ dir, msg }) => `<li class="${dir}"><span>${dir}</span><pre>${esc(JSON.stringify(msg, null, 1)).slice(0, 4000)}</pre></li>`)
    .join("");
}

document.querySelectorAll(".tabs button").forEach((b) =>
  b.addEventListener("click", () => {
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

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
boot("book");
