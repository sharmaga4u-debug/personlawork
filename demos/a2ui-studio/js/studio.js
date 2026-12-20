// A2UI Studio host page: edit agent → screen messages, check them against the official A2UI v1.0
// schemas, draw them with the renderer, and check every message the screen sends back.
import { A2UIRenderer } from "./a2ui-renderer.js";
import { Ajv2020, addFormats } from "../vendor/ajv.mjs";
import { SCHEMA_FILES, parseInput, makeChecker, packCode, unpackCode } from "./check.js";
import { EXAMPLES } from "./examples.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const code = $("code");
let checker = null;
let renderer = null;
let events = [];
let timer = 0;

async function loadChecker() {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  const docs = await Promise.all(SCHEMA_FILES.map((f) => fetch(`schema/${f}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${f}: ${r.status}`))))));
  for (const d of docs) ajv.addSchema(d);
  return makeChecker(ajv);
}

function logEvent(msg, meta) {
  if (!msg) return;
  const problems = [...checker.checkRenderer(msg), ...(meta ? checker.checkDataModelMeta(meta).map((p) => ({ ...p, path: `meta${p.path}` })) : [])];
  events.unshift({ msg, meta, problems });
  events = events.slice(0, 30);
  drawEvents();
}

function drawEvents() {
  $("events").innerHTML = events.length
    ? events
        .map(({ msg, meta, problems }) => {
          const st = problems.length ? `<span class="st bad">✗ ${problems.map((p) => `${esc(p.path)}: ${esc(p.message)}`).join("; ")}</span>` : `<span class="st">✓ valid renderer_to_agent message</span>`;
          return `<li>${st}<pre>${esc(JSON.stringify(msg, null, 1))}</pre>${meta ? `<pre>meta: ${esc(JSON.stringify(meta))}</pre>` : ""}</li>`;
        })
        .join("")
    : `<li>Nothing yet. Press a button in the preview.</li>`;
}

function drawProblems(list, count) {
  const sum = $("checkSum");
  if (!list.length) {
    $("problems").innerHTML = `<li class="ok">✓ ${count} message${count === 1 ? "" : "s"}: all pass the official schemas and the tree checks.</li>`;
    sum.textContent = "no problems";
    sum.className = "ok";
    return;
  }
  $("problems").innerHTML = list
    .map((p) => {
      const where = p.index == null ? (p.line ? `line ${p.line}` : "input") : `message ${p.index + 1}${p.kind ? ` (${esc(p.kind)})` : ""}`;
      return `<li class="${p.rule ? "rule" : p.runtime ? "rule" : ""}"><strong>${where}</strong> <code>${esc(p.path || "/")}</code> ${esc(p.message)}</li>`;
    })
    .join("");
  sum.textContent = `${list.length} problem${list.length === 1 ? "" : "s"}`;
  sum.className = "bad";
}

function run() {
  clearTimeout(timer);
  const { messages, errors } = parseInput(code.value);
  const problems = [...errors, ...checker.checkMessages(messages)];
  // Draw what can be drawn, even with problems: a real renderer would try too.
  const root = $("surfaces");
  root.replaceChildren();
  events = [];
  renderer = new A2UIRenderer(root, { onAction: (msg, meta) => logEvent(msg, meta), locale: "en-IN" });
  messages.forEach((m, index) => {
    try {
      if (!m || typeof m !== "object") return;
      const resp = renderer.process(m);
      if (resp?.version) logEvent(resp);
    } catch (e) {
      problems.push({ index, kind: Object.keys(m).find((k) => k !== "version"), path: "", message: `The renderer stopped on this message: ${e.message}`, runtime: true });
    }
  });
  drawProblems(problems, messages.length);
  drawEvents();
}

const later = () => {
  clearTimeout(timer);
  timer = setTimeout(run, 700);
};

function loadExample(key) {
  const ex = EXAMPLES[key];
  if (!ex) return;
  code.value = JSON.stringify(ex.messages, null, 2);
  $("example").value = key;
  run();
}

$("example").innerHTML = Object.entries(EXAMPLES).map(([k, ex]) => `<option value="${k}">${esc(ex.title)}</option>`).join("");
$("example").onchange = (e) => loadExample(e.target.value);
$("runBtn").onclick = run;
code.addEventListener("input", later);
code.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run();
  if (e.key === "Tab" && !e.shiftKey) {
    e.preventDefault();
    code.setRangeText("  ", code.selectionStart, code.selectionEnd, "end");
  }
});
$("fmtBtn").onclick = () => {
  const { messages, errors } = parseInput(code.value);
  if (errors.length) return run();
  code.value = JSON.stringify(messages, null, 2);
  run();
};
$("shareBtn").onclick = async () => {
  const btn = $("shareBtn");
  try {
    const url = `${location.origin}${location.pathname}#code=${await packCode(code.value)}`;
    history.replaceState(null, "", url);
    if (url.length > 8000) btn.textContent = "Link is long";
    await navigator.clipboard.writeText(url);
    btn.textContent = "Link copied";
  } catch {
    btn.textContent = "Link in address bar";
  }
  setTimeout(() => (btn.textContent = "Share link"), 2000);
};
document.querySelectorAll(".paneTabs button").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelector(".grid").dataset.pane = b.dataset.pane;
    document.querySelectorAll(".paneTabs button").forEach((x) => x.classList.toggle("on", x === b));
  }),
);
document.querySelector(".grid").dataset.pane = "edit";

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

(async () => {
  try {
    checker = await loadChecker();
  } catch (e) {
    $("problems").innerHTML = `<li>Could not load the schemas (${esc(e.message)}). Open the page from a web server, not as a file.</li>`;
    return;
  }
  const m = location.hash.match(/^#code=([A-Za-z0-9_-]+)$/);
  if (m) {
    try {
      code.value = await unpackCode(m[1]);
      $("example").value = "";
      return run();
    } catch {
      /* fall back to the first example */
    }
  }
  loadExample("hello");
})();
