// Host page: connects the agent (agent.js) to the A2UI renderer and adds what a web page owns:
// tabs, language, local storage, sharing and saving the user's notes, and opening official links.
import { A2UIRenderer } from "./a2ui-renderer.js";
import { SosAgent } from "./agent.js";

const PREFIX = "scamsos.";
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
let view = "help";
let agent;
let renderer;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Host functions the agent may call with callRendererFunction (catalog extension, agentOnly).
const hostFunctions = {
  shareText({ title, text }) {
    // Returns at once; the share sheet (or clipboard copy) finishes on its own.
    const done = navigator.share ? navigator.share({ title, text }) : navigator.clipboard?.writeText(text);
    Promise.resolve(done).catch(() => {});
    return true;
  },
  downloadFile({ name, text }) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = name || "notes.txt";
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

// openUrl from the basic catalog runs on the device. Phone numbers dial in place; only official sites open.
const OFFICIAL = /^https:\/\/([a-z0-9-]+\.)*(gov\.in|rbi\.org\.in|thefederal\.com|telanganatoday\.com)\//;
const deviceFunctions = {
  openUrl({ url }) {
    if (url === "tel:1930") location.href = url;
    else if (OFFICIAL.test(url || "")) window.open(url, "_blank", "noopener");
  },
};

const SCREEN_OF = { notes: "notes", situation: "help", home: "help" };
function onAction(msg, meta) {
  apply(agent.handle(msg, meta));
  if (SCREEN_OF[msg.action.name]) setNav(SCREEN_OF[msg.action.name]);
  window.scrollTo(0, 0);
}

function setNav(v) {
  view = v;
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
}

function boot(v = view) {
  root.replaceChildren();
  agent = new SosAgent({ store, lang });
  renderer = new A2UIRenderer(root, { onAction, functions: { ...hostFunctions, ...deviceFunctions }, agentCallable: Object.keys(hostFunctions), locale: "en-IN" });
  setNav(v);
  apply(agent.open(v));
  document.documentElement.lang = lang;
  $("langBtn").textContent = lang === "en" ? "తెలుగు" : "English";
  document.querySelectorAll(".tabs button").forEach((b) => (b.textContent = b.dataset[lang]));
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
boot("help");
