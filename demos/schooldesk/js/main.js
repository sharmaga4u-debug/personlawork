// Host page: connects the agent (agent.js) to the A2UI renderer and adds what a web page owns:
// the demo "View as" switcher, tabs for the role, language, local storage and WhatsApp links.
// In a real school the "View as" box is replaced by a login; the role then comes from the server.
import { A2UIRenderer } from "./a2ui-renderer.js";
import { SchoolAgent } from "./agent.js";
import { DEMO_USERS, VIEWS } from "./school.js";

const PREFIX = "schooldesk.";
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

const TABS = {
  home: { en: "Home", te: "హోమ్" },
  enquiries: { en: "Enquiries", te: "ఎంక్వైరీలు" },
  fees: { en: "Fees", te: "ఫీజులు" },
  notices: { en: "Notices", te: "నోటీసులు" },
  attendance: { en: "Attendance", te: "హాజరు" },
  homework: { en: "Homework", te: "హోంవర్క్" },
  child: { en: "My child", te: "నా పిల్లలు" },
  enquire: { en: "Admission", te: "అడ్మిషన్" },
};
const ROLE = { principal: { en: "Principal", te: "ప్రిన్సిపాల్" }, teacher: { en: "Teacher", te: "టీచర్" }, parent: { en: "Parent", te: "తల్లిదండ్రులు" } };

const $ = (id) => document.getElementById(id);
const root = $("surfaces");
let lang = store.get("lang", "en");
let user = DEMO_USERS.find((u) => u.id === store.get("user", "u-pr")) || DEMO_USERS[0];
let view;
let agent;
let renderer;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Host function the agent may call with callRendererFunction (catalog extension, agentOnly).
const hostFunctions = {
  openWhatsApp({ url }) {
    if (!/^https:\/\/wa\.me\/[0-9]*\?text=/.test(url || "")) return false; // only WhatsApp chat links
    window.open(url, "_blank", "noopener");
    return true;
  },
};

function apply(msgs) {
  for (const m of msgs) {
    const resp = renderer.process(m);
    if (resp?.version) renderer.log.push({ dir: "out", msg: resp });
  }
  drawLog();
}

function onAction(msg, meta) {
  apply(agent.handle(msg, meta));
  drawName();
}

function drawTabs() {
  $("tabs").innerHTML = VIEWS[user.role]
    .map((v) => `<button type="button" data-view="${v}" class="${v === view ? "on" : ""}">${esc(TABS[v][lang])}</button>`)
    .join("");
  $("tabs").querySelectorAll("button").forEach((b) =>
    b.addEventListener("click", () => {
      view = b.dataset.view;
      drawTabs();
      apply(agent.open(view));
    }),
  );
}
function drawWho() {
  $("whoLabel").textContent = lang === "te" ? "ఇలా చూడండి" : "View as";
  $("who").innerHTML = DEMO_USERS.map((u) => `<option value="${u.id}" ${u.id === user.id ? "selected" : ""}>${esc(ROLE[u.role][lang])}: ${esc(u.name)}</option>`).join("");
}
function drawName() {
  $("schoolName").textContent = store.get("school", {}).name || "SchoolDesk";
}

function boot() {
  root.replaceChildren();
  agent = new SchoolAgent({ store, lang, user });
  renderer = new A2UIRenderer(root, { onAction, functions: hostFunctions, agentCallable: Object.keys(hostFunctions), locale: "en-IN" });
  if (!VIEWS[user.role].includes(view)) view = VIEWS[user.role][0];
  drawWho();
  drawTabs();
  apply(agent.open(view));
  document.documentElement.lang = lang;
  $("langBtn").textContent = lang === "en" ? "తెలుగు" : "English";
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

$("who").addEventListener("change", (e) => {
  user = DEMO_USERS.find((u) => u.id === e.target.value) || DEMO_USERS[0];
  store.set("user", user.id);
  view = undefined;
  boot();
});
$("langBtn").onclick = () => {
  lang = lang === "en" ? "te" : "en";
  store.set("lang", lang);
  boot();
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
boot();
