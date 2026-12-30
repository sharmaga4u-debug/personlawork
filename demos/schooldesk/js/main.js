// Host page: connects the agent (agent.js) to the A2UI renderer and adds what a web page owns:
// sign-in memory, tabs for the signed-in role, the "Ask" bar (typing or the browser's speech
// recognition), spoken replies, language, local storage and WhatsApp links.
import { A2UIRenderer } from "./a2ui-renderer.js";
import { SchoolAgent } from "./agent.js";
import { DEMO_USERS, VIEWS } from "./school.js";
import { EXAMPLES } from "./intent.js";
import { Chart } from "./charts.js";
import { PROVIDERS, ready, callAI } from "./ai.js";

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
const UI = {
  en: { out: "Sign out", ph: "Type or say: “student B absent”, “fees”, “help”", phIn: "Type or say your name", nomic: "Speaking needs Chrome or Edge" },
  te: { out: "లాగౌట్", ph: "టైప్ చేయండి లేదా చెప్పండి: “student B absent”, “fees”, “help”", phIn: "మీ పేరు టైప్ చేయండి లేదా చెప్పండి", nomic: "మాట్లాడటానికి Chrome లేదా Edge కావాలి" },
};

const $ = (id) => document.getElementById(id);
const root = $("surfaces");
let lang = store.get("lang", "en");
let user = DEMO_USERS.find((u) => u.id === store.get("user", null)) || null;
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

// Spoken replies (the browser's own voices; Telugu only where the device has a Telugu voice).
function speak(textToSay) {
  if (!textToSay || !("speechSynthesis" in window) || !store.get("talk", true)) return;
  const u = new SpeechSynthesisUtterance(textToSay.slice(0, 300));
  u.lang = lang === "te" ? "te-IN" : "en-IN";
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

// ---------- AI (any provider; key stays in this browser) ----------
const aiCfg = () => store.get("ai", null);
function hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
/** Runs the AI work the agent asked for (briefing or a question) and feeds the reply back to it. */
function runJob() {
  for (let job = agent.takeJob(); job; job = agent.takeJob()) runOne(job);
}
async function runOne(job) {
  const cfg = aiCfg();
  if (!ready(cfg)) return;
  const { system, user: prompt } = agent.aiPrompt(job);
  const model = cfg.model || PROVIDERS[cfg.provider].model;
  const sig = hash(`${cfg.provider}|${model}|${lang}|${system}|${prompt}`);
  const cache = store.get("aiCache", {});
  // the same briefing for the same numbers is reused, so the free tier is not used up by tab switches
  if (job.kind === "brief" && cache.sig === sig) return applyQuiet(agent.aiResult(job, cache.text, { model }));
  try {
    const text = await callAI(cfg, system, prompt);
    if (job.kind === "brief") store.set("aiCache", { sig, text });
    applyQuiet(agent.aiResult(job, text, { model }));
  } catch (e) {
    applyQuiet(agent.aiResult(job, "", { model, error: e.name === "AbortError" ? "timeout" : e.message }));
  }
}
function applyQuiet(msgs) {
  if (msgs?.length) apply(msgs, { quiet: true });
}

function apply(msgs, { quiet = false } = {}) {
  for (const m of msgs) {
    const resp = renderer.process(m);
    if (resp?.version) renderer.log.push({ dir: "out", msg: resp });
  }
  if (agent.user !== user) {
    // signed in or out through the agent
    user = agent.user;
    store.set("user", user?.id ?? null);
    view = user ? VIEWS[user.role][0] : undefined;
    drawChrome();
  }
  if (user && agent.lastView && agent.lastView !== view && VIEWS[user.role].includes(agent.lastView)) {
    view = agent.lastView;
    drawChrome();
  }
  speak(agent.say);
  agent.say = "";
  drawLog();
  if (!quiet) window.scrollTo({ top: 0, behavior: "smooth" });
  runJob();
}

function onAction(msg, meta) {
  apply(agent.handle(msg, meta));
  drawName();
}

function drawChrome() {
  const L = UI[lang];
  $("userBar").hidden = !user;
  $("whoText").innerHTML = user ? `👤 <strong>${esc(user.name)}</strong>` : "";
  $("outBtn").textContent = L.out;
  $("askInput").placeholder = user ? `${lang === "te" ? "ఉదా:" : "e.g."} “${EXAMPLES[user.role][0]}”, “help”` : L.phIn;
  $("tabs").hidden = !user;
  $("tabs").innerHTML = !user ? "" : VIEWS[user.role]
    .map((v) => `<button type="button" data-view="${v}" class="${v === view ? "on" : ""}">${esc(TABS[v][lang])}</button>`)
    .join("");
  $("tabs").querySelectorAll("button").forEach((b) =>
    b.addEventListener("click", () => {
      view = b.dataset.view;
      drawChrome();
      apply(agent.open(view));
    }),
  );
}
function drawName() {
  $("schoolName").textContent = store.get("school", {}).name || "SchoolDesk";
}

function boot() {
  root.replaceChildren();
  agent = new SchoolAgent({ store, lang, user });
  agent.aiOn = ready(aiCfg());
  renderer = new A2UIRenderer(root, { onAction, functions: hostFunctions, components: { Chart }, agentCallable: Object.keys(hostFunctions), locale: "en-IN" });
  if (user && !VIEWS[user.role].includes(view)) view = VIEWS[user.role][0];
  drawChrome();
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

// ---------- Ask bar: typing ----------
$("askForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const said = $("askInput").value.trim();
  if (!said) return;
  $("askInput").value = "";
  apply(agent.ask(said));
});

// ---------- Ask bar: speaking (Web Speech API; Chrome/Edge send the audio to their speech service) ----------
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
if (!Rec) {
  $("micBtn").title = UI[lang].nomic;
  $("micBtn").addEventListener("click", () => alert(UI[lang].nomic));
} else {
  $("micBtn").addEventListener("click", () => {
    if (rec) {
      rec.stop();
      return;
    }
    rec = new Rec();
    rec.lang = lang === "te" ? "te-IN" : "en-IN";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    $("micBtn").classList.add("on");
    rec.onresult = (ev) => {
      const r = ev.results[ev.results.length - 1];
      $("askInput").value = r[0].transcript;
      if (r.isFinal) $("askForm").requestSubmit();
    };
    rec.onend = rec.onerror = () => {
      $("micBtn").classList.remove("on");
      rec = null;
    };
    rec.start();
  });
}

$("outBtn").onclick = () => apply(agent.ask("sign out"));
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

// ---------- AI settings dialog ----------
const dlg = $("aiDlg");
$("aiProvider").innerHTML = Object.entries(PROVIDERS).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join("");
function fillDlg() {
  const c = aiCfg() || { provider: "gemini" };
  $("aiProvider").value = c.provider;
  $("aiModel").value = c.model || PROVIDERS[c.provider].model;
  $("aiBase").value = c.base || "";
  $("aiKey").value = c.key || "";
  syncDlg();
  $("aiStatus").textContent = ready(aiCfg()) ? `✅ AI on: ${PROVIDERS[c.provider].label}` : "AI is off: the dashboard shows the summary worked out from school data.";
}
function syncDlg() {
  const p = $("aiProvider").value;
  $("aiBaseRow").hidden = p !== "openai";
  const help = PROVIDERS[p].keyHelp;
  $("aiKeyHelp").innerHTML = help ? `Get a key: <a href="${esc(help)}" target="_blank" rel="noopener">${esc(help.replace(/^https:\/\//, ""))}</a>` : "Local model (Ollama): http://localhost:11434/v1, no key. Works only when SchoolDesk itself runs on that computer (browsers block websites from calling it).";
}
const readDlg = () => ({ provider: $("aiProvider").value, model: $("aiModel").value.trim(), base: $("aiBase").value.trim(), key: $("aiKey").value.trim() });
$("aiProvider").addEventListener("change", () => {
  $("aiModel").value = PROVIDERS[$("aiProvider").value].model;
  syncDlg();
});
$("aiBtn").onclick = () => {
  fillDlg();
  dlg.showModal();
};
$("aiTest").onclick = async () => {
  const c = readDlg();
  if (!ready(c)) return ($("aiStatus").textContent = "Fill in the model and key first.");
  $("aiStatus").textContent = "Testing…";
  try {
    const out = await callAI(c, "Reply with JSON only.", 'Reply exactly: {"ok":true}');
    $("aiStatus").textContent = /"ok"\s*:\s*true/.test(out) ? "✅ Works. Press Save." : `⚠️ Unexpected reply: ${out.slice(0, 80)}`;
  } catch (e) {
    $("aiStatus").textContent = `⚠️ ${e.message}`.slice(0, 200);
  }
};
$("aiClear").onclick = () => {
  store.set("ai", null);
  store.set("aiCache", null);
  fillDlg();
  boot();
};
dlg.addEventListener("close", () => {
  if (dlg.returnValue !== "save") return;
  const c = readDlg();
  store.set("ai", ready(c) ? c : null);
  store.set("aiCache", null);
  boot();
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
boot();
