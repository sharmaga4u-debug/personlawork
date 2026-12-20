// Playground: one sample agent drives two screens. Left: A2UI web renderer. Right: a simulated
// WhatsApp phone fed by the gateway. Every message crossing a boundary is logged.
import { A2UIRenderer } from "./a2ui-renderer.js";
import { WhatsAppGateway, toWhatsAppText } from "./gateway/gateway.js";
import { AGENTS } from "./agents.js";

const USER = "000000000001"; // test number
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let lang = localStorage.getItem("gw.lang") || "en";
let kind = localStorage.getItem("gw.agent") || "kitchen";
let webAgent, waAgent, renderer, gateway;
let wamid = 0;
const logItems = [];

function log(kindCls, label, obj) {
  logItems.push({ kindCls, label, obj, t: new Date().toLocaleTimeString() });
  if (logItems.length > 120) logItems.shift();
  drawLog();
}
function drawLog() {
  $("log").innerHTML = logItems
    .slice()
    .reverse()
    .map((l) => `<li class="${l.kindCls}"><div class="lh"><span>${esc(l.label)}</span><time>${l.t}</time></div><pre>${esc(JSON.stringify(l.obj, null, 1)).slice(0, 5000)}</pre></li>`)
    .join("");
}

// ---------- web side ----------
function webApply(msgs) {
  for (const m of msgs) renderer.process(m);
}
let webTimer;
function webDataChange(surfaceId) {
  const s = renderer.surfaces.get(surfaceId);
  clearTimeout(webTimer);
  webTimer = setTimeout(() => {
    const msg = { version: "v1.0", action: { name: "recalculate", surfaceId, sourceComponentId: "host", timestamp: new Date().toISOString(), context: {} } };
    webApply(webAgent.handle(msg, { version: "v1.0", surfaces: { [surfaceId]: structuredClone(s.data) } }));
  }, 120);
}

// ---------- WhatsApp side ----------
function waDeliver(msgs) {
  for (const m of msgs) {
    log("a2", "A2UI agent → gateway", m);
    gateway.fromAgent(USER, m);
  }
}
function webhook(message) {
  const body = {
    object: "whatsapp_business_account",
    entry: [{ id: "0", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "000", phone_number_id: "000" }, contacts: [{ profile: { name: "Test user" }, wa_id: USER }], messages: [{ from: USER, id: `wamid.test${++wamid}`, timestamp: String(Math.floor(Date.now() / 1000)), ...message }] } }] }],
  };
  log("wi", "WhatsApp webhook → gateway", body);
  gateway.fromWebhook(body);
}
function bubble(side, html) {
  const el = document.createElement("div");
  el.className = `wa-b ${side}`;
  el.innerHTML = `${html}<span class="wa-time">${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}${side === "me" ? " ✓✓" : ""}</span>`;
  $("chat").appendChild(el);
  $("chat").scrollTop = $("chat").scrollHeight;
  return el;
}
function waFormat(t) {
  return esc(t)
    .replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>")
    .replace(/(^|\s)_([^_\n]+)_/g, "$1<em>$2</em>")
    .replace(/\n/g, "<br>");
}
function showPayload(p) {
  log("wo", "gateway → WhatsApp API", p);
  if (p.type === "text") return bubble("them", waFormat(p.text.body));
  if (p.type === "image") return bubble("them", `<img src="${esc(p.image.link)}" alt="" class="wa-img">${p.image.caption ? waFormat(p.image.caption) : ""}`);
  const i = p.interactive;
  const b = bubble("them", waFormat(i.body.text));
  const box = document.createElement("div");
  box.className = "wa-actions";
  if (i.type === "button") {
    for (const btn of i.action.buttons) {
      const x = document.createElement("button");
      x.type = "button";
      x.textContent = btn.reply.title;
      x.onclick = () => {
        bubble("me", esc(btn.reply.title));
        webhook({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: btn.reply.id, title: btn.reply.title } } });
      };
      box.appendChild(x);
    }
  } else if (i.type === "list") {
    const x = document.createElement("button");
    x.type = "button";
    x.textContent = `☰ ${i.action.button}`;
    x.onclick = () => openSheet(i);
    box.appendChild(x);
  }
  b.after(box);
  $("chat").scrollTop = $("chat").scrollHeight;
}
function openSheet(i) {
  $("sheetTitle").textContent = i.action.button;
  $("sheetRows").innerHTML = "";
  for (const sec of i.action.sections) {
    const h = document.createElement("div");
    h.className = "wa-sec";
    h.textContent = sec.title;
    $("sheetRows").appendChild(h);
    for (const r of sec.rows) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "wa-row";
      row.innerHTML = `<strong>${esc(r.title)}</strong>${r.description ? `<span>${esc(r.description)}</span>` : ""}`;
      row.onclick = () => {
        closeSheet();
        bubble("me", esc(r.title));
        webhook({ type: "interactive", interactive: { type: "list_reply", list_reply: { id: r.id, title: r.title, ...(r.description ? { description: r.description } : {}) } } });
      };
      $("sheetRows").appendChild(row);
    }
  }
  $("sheet").hidden = false;
  $("sheetRows").querySelector("button")?.focus();
}
function closeSheet() {
  $("sheet").hidden = true;
}

// ---------- boot ----------
function boot() {
  const Agent = AGENTS[kind];
  logItems.length = 0;
  $("web").replaceChildren();
  $("chat").replaceChildren();
  webAgent = new Agent(lang);
  waAgent = new Agent(lang);
  renderer = new A2UIRenderer($("web"), {
    onAction: (msg, meta) => webApply(webAgent.handle(msg, meta)),
    onDataChange: webDataChange,
    locale: "en-IN",
  });
  gateway = new WhatsAppGateway({
    lang,
    send: showPayload,
    onError: (u, e) => bubble("sys", esc(e)),
    toAgent: (msg, meta) => {
      log("ag", "gateway → agent", meta ? { message: msg, metadata: meta } : msg);
      waDeliver(waAgent.handle(msg, meta));
    },
    onDataChange: (user, surfaceId, data) => {
      const msg = { version: "v1.0", action: { name: "recalculate", surfaceId, sourceComponentId: "gateway", timestamp: new Date().toISOString(), context: {} } };
      waDeliver(waAgent.handle(msg, { version: "v1.0", surfaces: { [surfaceId]: data } }));
    },
  });
  webApply(webAgent.start());
  bubble("me", "Hi");
  webhook({ type: "text", text: { body: "Hi" } });
  waDeliver(waAgent.start());
  $("langBtn").textContent = lang === "en" ? "తెలుగు" : "English";
  $("agentSel").value = kind;
  $("bizTitle").textContent = kind === "kitchen" ? "Demo Interiors" : "Demo Coaching Centre";
  document.documentElement.lang = lang;
}

$("waForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const t = $("waText").value.trim();
  if (!t) return;
  $("waText").value = "";
  bubble("me", esc(t));
  webhook({ type: "text", text: { body: t } });
});
$("sheetClose").onclick = closeSheet;
$("sheet").addEventListener("click", (e) => e.target === $("sheet") && closeSheet());
document.addEventListener("keydown", (e) => e.key === "Escape" && closeSheet());
$("langBtn").onclick = () => {
  lang = lang === "en" ? "te" : "en";
  localStorage.setItem("gw.lang", lang);
  boot();
};
$("agentSel").onchange = () => {
  kind = $("agentSel").value;
  localStorage.setItem("gw.agent", kind);
  boot();
};
$("resetBtn").onclick = boot;
document.querySelectorAll(".paneTabs button").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll(".paneTabs button").forEach((x) => x.classList.toggle("on", x === b));
    document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("show", p.id === `pane-${b.dataset.pane}`));
  }),
);
document.getElementById("pane-web").classList.add("show");
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
window.toWhatsAppText = toWhatsAppText; // handy in the console
boot();
