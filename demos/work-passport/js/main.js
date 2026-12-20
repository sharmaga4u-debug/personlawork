// Host page: connects the agent (agent.js) to the A2UI renderer and adds what a web page owns:
// tabs, language, local storage, opening WhatsApp and the share sheet, and shared card links.
import { A2UIRenderer } from "./a2ui-renderer.js";
import { PassportAgent, findTokens } from "./agent.js";

const PREFIX = "workpassport.";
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
let view = "passport";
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
  shareText({ title, text }) {
    const done = navigator.share ? navigator.share({ title, text }) : navigator.clipboard?.writeText(text);
    Promise.resolve(done).catch(() => {});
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

// The agent is async (signing and checking use WebCrypto); run one action at a time, in order.
let queue = Promise.resolve();
function run(task) {
  queue = queue.then(task).then(apply).catch((e) => console.error(e));
  return queue;
}
function onAction(msg, meta) {
  run(() => agent.handle(msg, meta));
}

function setNav(v) {
  view = v;
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.view === v));
}

function boot(v = view, tokens) {
  root.replaceChildren();
  agent = new PassportAgent({ store, lang, baseUrl: location.origin + location.pathname });
  renderer = new A2UIRenderer(root, { onAction, functions: hostFunctions, agentCallable: Object.keys(hostFunctions), locale: "en-IN" });
  setNav(v);
  run(() => agent.open(v, tokens));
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
    run(() => agent.open(b.dataset.view));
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
// A shared link (…#cards=TOKEN~TOKEN) opens straight on the check screen.
const shared = findTokens(location.hash);
if (shared.length) history.replaceState(null, "", location.pathname);
boot(shared.length ? "check" : "passport", shared);
