// Checks A2UI v1.0 messages: the official JSON schemas (via Ajv), plus rules a schema can't express
// (a root exists, every child id is defined, no cycles, updates go to a surface that exists).
// Works in the browser and in Node: the caller passes an Ajv2020 instance with the schemas added.

export const SCHEMA = {
  toRenderer: "https://a2ui.org/specification/v1_0/agent_to_renderer.json",
  toAgent: "https://a2ui.org/specification/v1_0/renderer_to_agent.json",
  dataModel: "https://a2ui.org/specification/v1_0/renderer_data_model.json",
};
export const SCHEMA_FILES = ["common_types.json", "agent_to_renderer.json", "renderer_to_agent.json", "catalog_definition.json", "renderer_data_model.json", "catalog.json"];

/** Accepts a JSON array, one JSON object, or one JSON object per line (JSONL). */
export function parseInput(text) {
  const s = String(text ?? "").trim();
  if (!s) return { messages: [], errors: [] };
  try {
    const v = JSON.parse(s);
    return { messages: Array.isArray(v) ? v : [v], errors: [] };
  } catch (whole) {
    const messages = [];
    const errors = [];
    const lines = s.split(/\r?\n/);
    lines.forEach((line, i) => {
      if (!line.trim()) return;
      try {
        messages.push(JSON.parse(line));
      } catch (e) {
        errors.push({ index: null, line: i + 1, path: "", message: `Line ${i + 1}: not valid JSON (${e.message})` });
      }
    });
    if (errors.length === lines.filter((l) => l.trim()).length) return { messages: [], errors: [{ index: null, path: "", message: `Not valid JSON: ${whole.message}` }] };
    return { messages, errors };
  }
}

const refsOf = (c) => {
  const out = [];
  if (typeof c.child === "string") out.push(c.child);
  if (Array.isArray(c.children)) out.push(...c.children);
  if (c.children && typeof c.children.componentId === "string") out.push(c.children.componentId);
  if (typeof c.trigger === "string") out.push(c.trigger);
  if (typeof c.content === "string") out.push(c.content);
  for (const t of Array.isArray(c.tabs) ? c.tabs : []) if (t && typeof t.child === "string") out.push(t.child);
  return out;
};

/** Root exists, children defined, no cycles. Returns a list of problem strings. */
export function treeProblems(components) {
  const list = Array.isArray(components) ? components.filter((c) => c && typeof c === "object") : [];
  const ids = new Map(list.map((c) => [c.id, c]));
  const out = [];
  if (!ids.has("root")) out.push("No component with id \"root\": nothing will be shown.");
  for (const c of list) for (const r of refsOf(c)) if (!ids.has(r)) out.push(`"${c.id}" points to "${r}", which is not defined.`);
  const done = new Set();
  const walk = (id, stack) => {
    if (stack.includes(id)) {
      out.push(`Cycle: ${[...stack, id].join(" → ")}`);
      return;
    }
    if (done.has(id) || !ids.has(id)) return;
    stack.push(id);
    for (const r of refsOf(ids.get(id))) walk(r, stack);
    stack.pop();
    done.add(id);
  };
  if (ids.has("root")) walk("root", []);
  return [...new Set(out)];
}

const CATALOG_ID = "https://a2ui.org/specification/v1_0/catalog.json";
const KINDS = ["createSurface", "updateComponents", "updateDataModel", "deleteSurface", "callRendererFunction", "agentFunctionResponse"];
const COMPONENTS_AT = /^\/(createSurface|updateComponents)\/components\/\d+/;

// Ajv reports every failed branch of a oneOf/anyOf. Keep the useful ones: drop the summary
// "must match a schema in oneOf" and type guesses when a more specific error exists at that path.
function tidy(errors) {
  const specific = new Set(errors.filter((e) => !["oneOf", "anyOf", "type", "const", "if"].includes(e.keyword)).map((e) => e.instancePath));
  const seen = new Set();
  return errors.filter((e) => {
    if (["oneOf", "anyOf", "type", "const", "if"].includes(e.keyword) && [...specific].some((p) => p === e.instancePath || p.startsWith(e.instancePath + "/"))) return false;
    const key = `${e.instancePath}|${e.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
const describe = (e) => `${e.message}${e.params?.allowedValues ? `: ${e.params.allowedValues.slice(0, 8).join(", ")}${e.params.allowedValues.length > 8 ? ", …" : ""}` : ""}${e.params?.additionalProperty ? ` ("${e.params.additionalProperty}")` : ""}`;

export function makeChecker(ajv) {
  const fn = (id) => ajv.getSchema(id);
  const toRenderer = fn(SCHEMA.toRenderer);
  const toAgent = fn(SCHEMA.toAgent);
  const dataModel = fn(SCHEMA.dataModel);
  const catalog = ajv.getSchema(CATALOG_ID)?.schema || { components: {} };
  const TYPES = Object.keys(catalog.components || {});
  const errs = (f, v, skip) => (f(v) ? [] : tidy(f.errors.filter((e) => !(skip && skip.test(e.instancePath)))).slice(0, 8).map((e) => ({ path: e.instancePath || "/", message: describe(e) })));

  // Each component is checked against the schema of the type it names, so the messages are about that type only.
  function componentErrors(list, base) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach((c, i) => {
      const at = `${base}/${i}`;
      if (!c || typeof c !== "object") return out.push({ path: at, message: "must be an object" });
      if (typeof c.id !== "string") out.push({ path: at, message: "must have an \"id\"" });
      if (!TYPES.includes(c.component)) return out.push({ path: `${at}/component`, message: `"${c.component}" is not in the basic catalog: ${TYPES.join(", ")}` });
      const f = fn(`${CATALOG_ID}#/components/${c.component}`);
      for (const e of errs(f, c)) out.push({ path: at + (e.path === "/" ? "" : e.path), message: `${c.id ? `"${c.id}" (${c.component}) ` : ""}${e.message}` });
    });
    return out;
  }

  /** All problems for an agent → renderer message list, in order. */
  function checkMessages(messages) {
    const problems = [];
    const surfaces = new Map(); // surfaceId -> Map(id -> component)
    messages.forEach((m, index) => {
      const kind = m && typeof m === "object" ? Object.keys(m).find((k) => k !== "version") : null;
      const body = m && typeof m === "object" ? m.createSurface || m.updateComponents : null;
      // Components are checked one by one below; the message itself is checked with them left out,
      // and errors about the other message kinds (the oneOf branches it was never meant to be) are dropped.
      if (m && typeof m === "object" && !KINDS.includes(kind)) {
        problems.push({ index, kind, path: "/", message: `Not an agent → renderer message: it needs one of ${KINDS.join(", ")}${kind ? ` (found "${kind}")` : ""}.` });
        return;
      }
      const stand = [{ id: "root", component: "Text", text: "" }]; // valid stand-in; the real list is checked below
      const shell = body && Array.isArray(body.components) && body.components.length ? { ...m, [kind]: { ...body, components: stand } } : m;
      const otherKind = (e) => KINDS.some((k) => k !== kind && (e.message.includes(`'${k}'`) || e.message.includes(`("${kind}")`)));
      for (const e of errs(toRenderer, shell, COMPONENTS_AT)) if (!(KINDS.includes(kind) && e.path === "/" && otherKind(e))) problems.push({ index, kind, ...e });
      if (body) for (const e of componentErrors(body.components, `/${kind}/components`)) problems.push({ index, kind, ...e });
      if (!m || typeof m !== "object") return;
      if (m.createSurface) {
        const cs = m.createSurface;
        surfaces.set(cs.surfaceId, new Map((cs.components || []).filter((c) => c && c.id).map((c) => [c.id, c])));
        for (const p of treeProblems(cs.components)) problems.push({ index, kind, path: "/createSurface/components", message: p, rule: true });
      } else if (m.updateComponents) {
        const uc = m.updateComponents;
        const s = surfaces.get(uc.surfaceId);
        if (!s) problems.push({ index, kind, path: "/updateComponents/surfaceId", message: `No surface "${uc.surfaceId}" was created before this update.`, rule: true });
        else {
          for (const c of uc.components || []) if (c && c.id) s.set(c.id, c);
          for (const p of treeProblems([...s.values()])) problems.push({ index, kind, path: "/updateComponents/components", message: p, rule: true });
        }
      } else if (m.updateDataModel || m.deleteSurface) {
        const sid = (m.updateDataModel || m.deleteSurface).surfaceId;
        if (!surfaces.has(sid)) problems.push({ index, kind, path: `/${kind}/surfaceId`, message: `No surface "${sid}" was created before this message.`, rule: true });
        if (m.deleteSurface) surfaces.delete(sid);
      }
    });
    return problems;
  }

  return {
    checkMessages,
    checkRenderer: (m) => errs(toAgent, m),
    checkDataModelMeta: (m) => errs(dataModel, m),
  };
}

// ---------- share links: deflate + base64url in the URL hash ----------
const b64url = (bytes) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64url = (str) => Uint8Array.from(atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4)), (c) => c.charCodeAt(0));
async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}
export async function packCode(text) {
  return b64url(await pipe(new TextEncoder().encode(text), new CompressionStream("deflate-raw")));
}
export async function unpackCode(code) {
  if (!/^[A-Za-z0-9_-]{1,200000}$/.test(code)) throw new Error("bad code");
  const bytes = await pipe(unb64url(code), new DecompressionStream("deflate-raw"));
  if (bytes.length > 500000) throw new Error("too large");
  return new TextDecoder().decode(bytes);
}
