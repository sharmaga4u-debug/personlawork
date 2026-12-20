// A2UI v1.0 -> WhatsApp gateway. No DOM, no network: runs in Node (server) and in the browser (playground).
//
// Agent side: feed it A2UI messages with fromAgent(user, msg). It keeps each user's surfaces and turns
// them into WhatsApp Cloud API message payloads (text, reply buttons, list, image), passed to opts.send.
// User side: feed it Meta webhook bodies with fromWebhook(body). Taps and typed replies update the
// surface's data model; a Button tap becomes an A2UI "action" message passed to opts.toAgent.
//
// WhatsApp can't show a whole form at once, so a surface becomes a short conversation:
//   1. intro text, 2. one question per empty input, 3. a review: "Your choices" list + action buttons.
import { Evaluator, getAt, setAt, resolvePath } from "./evaluate.js";

/** Conservative WhatsApp limits (some sources differ; check Meta's current reference before production). */
export const LIMITS = {
  buttons: 3, buttonTitle: 20, interactiveBody: 1024, textBody: 4096, header: 60, footer: 60,
  listButton: 20, listRows: 10, rowTitle: 24, rowDesc: 72, sectionTitle: 24, id: 200,
  sessionHours: 24, // free-form messages only within 24 h of the user's last message
};

const STR = {
  en: {
    yes: "Yes", no: "No", choose: "Choose", done: "Done", more: "More ▸", change: "Change", choices: "Your choices",
    typeNumber: "Or type a number from {min} to {max}.", typeText: "Type your answer.", skip: "Reply - to skip.",
    keep: "Now: {v}. Reply - to keep it.", typeDate: "Type a date like 25-12-2026.", typeTime: "Type a time like 17:30.",
    badNumber: "Please send a number from {min} to {max}.", badDate: "Please send a date like 25-12-2026.",
    badTime: "Please send a time like 17:30.", tap: "Please tap one of the options.", pickMany: "Tap to tick or untick, then Done.",
    expired: "Session older than 24 hours: WhatsApp needs an approved template to restart the chat.", none: "-",
  },
  te: {
    yes: "అవును", no: "వద్దు", choose: "ఎంచుకోండి", done: "పూర్తయింది", more: "ఇంకా ▸", change: "మార్చండి", choices: "మీ ఎంపికలు",
    typeNumber: "లేదా {min} నుండి {max} మధ్య సంఖ్య టైప్ చేయండి.", typeText: "మీ జవాబు టైప్ చేయండి.", skip: "వదిలేయాలంటే - పంపండి.",
    keep: "ఇప్పుడు: {v}. అదే ఉంచాలంటే - పంపండి.", typeDate: "తేదీ ఇలా టైప్ చేయండి: 25-12-2026.", typeTime: "సమయం ఇలా టైప్ చేయండి: 17:30.",
    badNumber: "దయచేసి {min} నుండి {max} మధ్య సంఖ్య పంపండి.", badDate: "దయచేసి తేదీ ఇలా పంపండి: 25-12-2026.",
    badTime: "దయచేసి సమయం ఇలా పంపండి: 17:30.", tap: "దయచేసి పై ఎంపికలలో ఒకటి నొక్కండి.", pickMany: "టిక్ చేయడానికి నొక్కండి, తర్వాత పూర్తయింది నొక్కండి.",
    expired: "24 గంటలు దాటింది: మళ్ళీ మొదలుపెట్టడానికి వాట్సాప్ ఆమోదించిన టెంప్లేట్ కావాలి.", none: "-",
  },
};

const INPUTS = new Set(["TextField", "ChoicePicker", "Slider", "CheckBox", "DateTimeInput"]);
const clip = (s, n) => {
  s = String(s ?? "").trim();
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
};
/** A2UI markdown -> WhatsApp formatting (*bold*, _italic_). */
export function toWhatsAppText(md) {
  return String(md ?? "")
    .split("\n")
    .map((l) => {
      const h = l.match(/^#{1,5}\s+(.*)$/);
      let t = h ? h[1] : l;
      t = t.replace(/\*\*(.+?)\*\*/g, "\u0001$1\u0001").replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1_$2_").replace(/\u0001/g, "*");
      return h ? `*${t.replace(/\*/g, "")}*` : t;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ---------- outgoing payloads (WhatsApp Cloud API /messages body) ----------
const base = (to) => ({ messaging_product: "whatsapp", recipient_type: "individual", to });
export const wa = {
  text: (to, body) => ({ ...base(to), type: "text", text: { preview_url: false, body: clip(body, LIMITS.textBody) } }),
  image: (to, link, caption) => ({ ...base(to), type: "image", image: { link, ...(caption ? { caption: clip(caption, 1024) } : {}) } }),
  buttons: (to, body, buttons) => ({
    ...base(to), type: "interactive",
    interactive: { type: "button", body: { text: clip(body, LIMITS.interactiveBody) }, action: { buttons: buttons.slice(0, LIMITS.buttons).map((b) => ({ type: "reply", reply: { id: b.id, title: clip(b.title, LIMITS.buttonTitle) } })) } },
  }),
  list: (to, body, button, rows, sectionTitle) => ({
    ...base(to), type: "interactive",
    interactive: {
      type: "list", body: { text: clip(body, LIMITS.interactiveBody) },
      action: { button: clip(button, LIMITS.listButton), sections: [{ title: clip(sectionTitle || button, LIMITS.sectionTitle), rows: rows.slice(0, LIMITS.listRows).map((r) => ({ id: r.id, title: clip(r.title, LIMITS.rowTitle), ...(r.description ? { description: clip(r.description, LIMITS.rowDesc) } : {}) })) }] },
    },
  }),
};

/** Meta webhook body -> simple inbound events. Ignores delivery statuses and unsupported types. */
export function parseWebhook(body) {
  const out = [];
  for (const entry of body?.entry || []) {
    for (const ch of entry.changes || []) {
      const v = ch.value || {};
      for (const m of v.messages || []) {
        const ev = { from: m.from, id: m.id, timestamp: m.timestamp, type: m.type };
        if (m.type === "text") ev.text = m.text?.body ?? "";
        else if (m.type === "interactive") {
          const i = m.interactive || {};
          const r = i.button_reply || i.list_reply;
          if (r) Object.assign(ev, { type: "reply", replyId: r.id, title: r.title });
        } else if (m.type === "button") ev.text = m.button?.text ?? ""; // template quick-reply
        out.push(ev);
      }
    }
  }
  return out;
}

export class WhatsAppGateway {
  /**
   * @param {object} o
   *   send(payload)                 deliver one WhatsApp /messages payload
   *   toAgent(msg, meta, user)      deliver one A2UI renderer->agent message (+ data model metadata)
   *   onDataChange(user, surfaceId, data)  optional, after each answer (e.g. to ask the agent to re-price)
   *   lang                          "en" | "te"
   *   functions / agentCallable     catalog functions the agent may call through callRendererFunction
   *   now()                         clock (tests)
   */
  constructor(o) {
    this.o = o;
    this.lang = o.lang || "en";
    this.ev = new Evaluator(o.functions || {});
    this.agentCallable = new Set(o.agentCallable || []);
    this.sessions = new Map();
    this.now = o.now || (() => Date.now());
  }
  s(k, vars = {}) {
    const t = (STR[this.lang] && STR[this.lang][k]) || STR.en[k] || k;
    return t.replace(/\{(\w+)\}/g, (_, x) => String(vars[x] ?? ""));
  }
  session(user) {
    if (!this.sessions.has(user)) this.sessions.set(user, { user, surfaces: new Map(), active: null, ids: new Map(), n: 0, lastUserAt: this.now(), busy: false });
    return this.sessions.get(user);
  }
  send(sess, payload) {
    if (this.now() - sess.lastUserAt > LIMITS.sessionHours * 3600e3) {
      this.o.onError?.(sess.user, this.s("expired"));
      return;
    }
    this.o.send(payload, sess.user);
  }
  id(sess, target) {
    const id = `g${++sess.n}`;
    sess.ids.set(id, target);
    if (sess.ids.size > 600) sess.ids.delete(sess.ids.keys().next().value);
    return id;
  }

  // =============== agent -> user ===============
  fromAgent(user, msg) {
    const sess = this.session(user);
    if (msg.createSurface) {
      const c = msg.createSurface;
      const surf = { id: c.surfaceId, catalogId: c.catalogId, sendDataModel: !!c.sendDataModel, components: new Map(), data: structuredClone(c.dataModel || {}), answered: new Set(), lastTexts: "" };
      for (const comp of c.components || []) surf.components.set(comp.id, comp);
      sess.surfaces.set(surf.id, surf);
      sess.active = surf.id;
      if (surf.components.has("root")) this.present(sess, surf, true);
      return;
    }
    if (msg.updateComponents) {
      const surf = sess.surfaces.get(msg.updateComponents.surfaceId);
      if (!surf) return;
      for (const comp of msg.updateComponents.components || []) surf.components.set(comp.id, comp);
      if (sess.active === surf.id && !sess.busy) this.present(sess, surf, false);
      return;
    }
    if (msg.updateDataModel) {
      const u = msg.updateDataModel;
      const surf = sess.surfaces.get(u.surfaceId);
      if (!surf) return;
      surf.data = setAt(surf.data, u.path || "/", u.value === undefined ? null : structuredClone(u.value));
      if (!sess.busy && sess.active === surf.id && surf.stage === "review") {
        // Only tell the user what changed (e.g. a new total), not the whole screen again.
        const texts = this.texts(surf);
        if (texts !== surf.lastTexts) {
          const before = new Set(surf.lastTexts.split("\n"));
          const changed = texts.split("\n").filter((l) => l.trim() && !before.has(l));
          surf.lastTexts = texts;
          if (changed.length) this.send(sess, wa.text(user, "🔄 " + changed.join("\n")));
        }
      }
      return;
    }
    if (msg.deleteSurface) {
      sess.surfaces.delete(msg.deleteSurface.surfaceId);
      if (sess.active === msg.deleteSurface.surfaceId) sess.active = null;
      return;
    }
    if (msg.callRendererFunction) {
      const c = msg.callRendererFunction;
      const name = c.callFunction?.call;
      const fn = this.o.functions?.[name];
      let resp;
      if (!fn || !this.agentCallable.has(name)) resp = { functionCallId: c.functionCallId, error: { code: "FUNCTION_NOT_ALLOWED", message: `${name} is not available on WhatsApp` } };
      else {
        try {
          resp = { functionCallId: c.functionCallId, value: fn(c.callFunction.args || {}, { user, send: (p) => this.send(sess, p), wa }) ?? null };
        } catch (e) {
          resp = { functionCallId: c.functionCallId, error: { code: "FUNCTION_FAILED", message: String(e.message || e).slice(0, 200) } };
        }
      }
      this.o.toAgent({ version: "v1.0", rendererFunctionResponse: resp }, undefined, user);
    }
  }

  // ---------- flatten a surface into steps ----------
  steps(surf) {
    const out = [];
    const push = (st) => {
      const last = out[out.length - 1];
      if (st.type === "text" && last?.type === "text") last.parts.push(...st.parts);
      else if (st.type === "buttons" && last?.type === "buttons") last.items.push(...st.items);
      else out.push(st);
    };
    const kids = (list, scope, fn) => {
      if (Array.isArray(list)) list.forEach((id) => fn(id, scope));
      else if (list?.componentId) {
        const base = resolvePath(scope, list.path);
        const arr = getAt(surf.data, base);
        const keys = Array.isArray(arr) ? arr.map((_, i) => i) : arr && typeof arr === "object" ? Object.keys(arr) : [];
        keys.forEach((k) => fn(list.componentId, `${base}/${k}`));
      }
    };
    const walk = (id, scope, seen) => {
      const c = surf.components.get(id);
      if (!c || seen.has(id + scope)) return;
      seen = new Set(seen).add(id + scope);
      switch (c.component) {
        case "Text":
          return push({ type: "text", parts: [{ c, scope }] });
        case "Image":
          return push({ type: "image", c, scope });
        case "AudioPlayer":
        case "Video":
          return push({ type: "text", parts: [{ c, scope, link: true }] });
        case "Row":
        case "Column":
        case "List":
          return kids(c.children, scope, (cid, sc) => walk(cid, sc, seen));
        case "Card":
          return walk(c.child, scope, seen);
        case "Tabs":
          for (const t of c.tabs || []) {
            push({ type: "text", parts: [{ c: { component: "Text", text: t.title }, scope, heading: true }] });
            walk(t.child, scope, seen);
          }
          return;
        case "Modal":
          walk(c.trigger, scope, seen);
          return walk(c.content, scope, seen);
        case "Button":
          return push({ type: "buttons", items: [{ c, scope, label: this.label(surf, c.child, scope) }] });
        default:
          if (INPUTS.has(c.component)) return push({ type: "input", c, scope });
      }
    };
    walk("root", "/", new Set());
    return out;
  }
  /** Plain label of a component subtree (for buttons). */
  label(surf, id, scope, depth = 0) {
    const c = surf.components.get(id);
    if (!c || depth > 6) return "";
    if (c.component === "Text") return toWhatsAppText(String(this.ev.value(surf.data, c.text, scope) ?? "")).replace(/[*_]/g, "");
    const ids = [c.child, ...(Array.isArray(c.children) ? c.children : [])].filter(Boolean);
    return ids.map((x) => this.label(surf, x, scope, depth + 1)).filter(Boolean).join(" ");
  }
  partText(surf, p) {
    if (p.link) return String(this.ev.value(surf.data, p.c.url, p.scope) ?? "");
    const t = toWhatsAppText(String(this.ev.value(surf.data, p.c.text, p.scope) ?? ""));
    return p.heading ? `*${t}*` : t;
  }
  texts(surf) {
    return this.steps(surf)
      .filter((s) => s.type === "text")
      .flatMap((s) => s.parts.map((p) => this.partText(surf, p)))
      .filter((t) => t.trim())
      .join("\n");
  }
  key(st) {
    return `${st.c.id}@${st.scope}`;
  }
  current(surf, st) {
    return this.ev.value(surf.data, st.c.value, st.scope);
  }
  isEmpty(v) {
    return v == null || v === "" || (Array.isArray(v) && v.length === 0);
  }
  shown(surf, st) {
    const v = this.current(surf, st);
    const c = st.c;
    if (c.component === "CheckBox") return v ? this.s("yes") : this.s("no");
    if (c.component === "ChoicePicker") {
      const vals = Array.isArray(v) ? v : v == null ? [] : [v];
      const labels = (c.options || []).filter((o) => vals.includes(o.value)).map((o) => this.ev.value(surf.data, o.label, st.scope));
      return labels.join(", ") || this.s("none");
    }
    return this.isEmpty(v) ? this.s("none") : String(v);
  }
  inputLabel(surf, st) {
    return toWhatsAppText(String(this.ev.value(surf.data, st.c.label, st.scope) ?? "")).replace(/[*_]/g, "") || st.c.id;
  }

  // ---------- conversation ----------
  present(sess, surf, intro) {
    const steps = this.steps(surf);
    if (intro) {
      // texts before the first question or button
      const lead = [];
      for (const st of steps) {
        if (st.type === "text") lead.push(...st.parts.map((p) => this.partText(surf, p)));
        else if (st.type === "image") this.send(sess, wa.image(sess.user, this.ev.value(surf.data, st.c.url, st.scope), this.ev.value(surf.data, st.c.description, st.scope)));
        else break;
      }
      const t = lead.filter((x) => x.trim()).join("\n");
      if (t) this.send(sess, wa.text(sess.user, t));
    }
    this.next(sess, surf);
  }

  next(sess, surf) {
    const steps = this.steps(surf);
    const pending = steps.find((st) => st.type === "input" && !surf.answered.has(this.key(st)) && this.isEmpty(this.current(surf, st)));
    if (pending) return this.ask(sess, surf, pending);
    this.review(sess, surf, steps);
  }

  ask(sess, surf, st, note) {
    surf.stage = "ask";
    surf.awaiting = { key: this.key(st), compId: st.c.id, scope: st.scope };
    const c = st.c;
    const label = `*${this.inputLabel(surf, st)}*`;
    const cur = this.current(surf, st);
    const head = [note, label].filter(Boolean).join("\n");
    const to = sess.user;
    const opt = (o) => ({ title: String(this.ev.value(surf.data, o.label, st.scope) ?? o.value), value: o.value });
    if (c.component === "CheckBox") {
      return this.send(sess, wa.buttons(to, head, [
        { id: this.id(sess, { k: "set", compId: c.id, scope: st.scope, value: true }), title: `✓ ${this.s("yes")}` },
        { id: this.id(sess, { k: "set", compId: c.id, scope: st.scope, value: false }), title: `✗ ${this.s("no")}` },
      ]));
    }
    if (c.component === "ChoicePicker") {
      const multi = c.variant === "multipleSelection";
      const options = (c.options || []).map(opt);
      if (!multi && options.length <= LIMITS.buttons) {
        return this.send(sess, wa.buttons(to, head, options.map((o) => ({ id: this.id(sess, { k: "set", compId: c.id, scope: st.scope, value: [o.value] }), title: o.title }))));
      }
      return this.sendOptions(sess, surf, st, head, options, multi, 0);
    }
    if (c.component === "Slider") {
      const min = Number(this.ev.value(surf.data, c.min, st.scope) ?? 0);
      const max = Number(this.ev.value(surf.data, c.max, st.scope) ?? 100);
      const values = [];
      if (max - min <= LIMITS.listRows - 1 && Number.isInteger(min) && Number.isInteger(max)) for (let v = min; v <= max; v++) values.push(v);
      else for (let i = 0; i < LIMITS.listRows; i++) values.push(Math.round(min + ((max - min) * i) / (LIMITS.listRows - 1)));
      const body = `${head}${cur != null ? `\n${this.s("keep", { v: cur })}` : ""}\n${this.s("typeNumber", { min, max })}`;
      return this.send(sess, wa.list(to, body, this.s("choose"), values.map((v) => ({ id: this.id(sess, { k: "set", compId: c.id, scope: st.scope, value: v }), title: String(v) }))));
    }
    if (c.component === "DateTimeInput") {
      const d = this.ev.value(surf.data, c.enableDate, st.scope) !== false;
      const t = !!this.ev.value(surf.data, c.enableTime, st.scope);
      const hint = [d && this.s("typeDate"), t && this.s("typeTime")].filter(Boolean).join(" ");
      return this.send(sess, wa.text(to, `${head}\n${hint}`));
    }
    // TextField
    const ph = this.ev.value(surf.data, c.placeholder, st.scope);
    const keep = !this.isEmpty(cur) ? this.s("keep", { v: cur }) : this.s("skip");
    return this.send(sess, wa.text(to, [head, ph ? `(${ph})` : "", `${this.s("typeText")} ${keep}`].filter(Boolean).join("\n")));
  }

  sendOptions(sess, surf, st, head, options, multi, page) {
    const c = st.c;
    const cur = this.current(surf, st);
    const sel = Array.isArray(cur) ? cur : cur == null ? [] : [cur];
    const room = LIMITS.listRows - (multi ? 1 : 0);
    const per = options.length > room ? room - 1 : room;
    const slice = options.slice(page * per, page * per + per);
    const rows = [];
    if (multi) rows.push({ id: this.id(sess, { k: "done", compId: c.id, scope: st.scope }), title: `✅ ${this.s("done")}` });
    for (const o of slice) {
      rows.push({
        id: this.id(sess, multi ? { k: "toggle", compId: c.id, scope: st.scope, value: o.value, page } : { k: "set", compId: c.id, scope: st.scope, value: [o.value] }),
        title: multi ? `${sel.includes(o.value) ? "☑" : "☐"} ${o.title}` : o.title,
      });
    }
    if ((page + 1) * per < options.length) rows.push({ id: this.id(sess, { k: "page", compId: c.id, scope: st.scope, page: page + 1, multi }), title: this.s("more") });
    else if (page > 0) rows.push({ id: this.id(sess, { k: "page", compId: c.id, scope: st.scope, page: 0, multi }), title: "◂ 1" });
    const body = multi ? `${head}\n${this.s("pickMany")}` : head;
    this.send(sess, wa.list(sess.user, body, this.s("choose"), rows));
  }

  review(sess, surf, steps) {
    surf.stage = "review";
    surf.awaiting = null;
    const to = sess.user;
    const inputs = steps.filter((s) => s.type === "input");
    if (inputs.length) {
      const summary = inputs.map((st) => `• ${this.inputLabel(surf, st)}: ${this.shown(surf, st)}`).join("\n");
      const rows = inputs.slice(0, LIMITS.listRows).map((st) => ({
        id: this.id(sess, { k: "change", compId: st.c.id, scope: st.scope }),
        title: this.inputLabel(surf, st),
        description: this.shown(surf, st),
      }));
      this.send(sess, wa.list(to, `*${this.s("choices")}*\n${summary}`, this.s("change"), rows));
    }
    const texts = this.texts(surf);
    surf.lastTexts = texts;
    const buttons = steps.filter((s) => s.type === "buttons").flatMap((s) => s.items);
    const bodyAll = texts.split("\n").slice(-12).join("\n") || this.s("choose");
    if (!buttons.length) {
      if (texts) this.send(sess, wa.text(to, texts));
      return;
    }
    const items = buttons.map((b) => ({ id: this.id(sess, { k: "button", compId: b.c.id, scope: b.scope }), title: b.label || b.c.id }));
    if (items.length <= LIMITS.buttons) this.send(sess, wa.buttons(to, bodyAll, items));
    else this.send(sess, wa.list(to, bodyAll, this.s("choose"), items));
  }

  // =============== user -> agent ===============
  fromWebhook(body) {
    for (const ev of parseWebhook(body)) this.fromUser(ev);
  }

  fromUser(ev) {
    const sess = this.session(ev.from);
    sess.lastUserAt = this.now();
    const surf = sess.surfaces.get(sess.active);
    if (!surf) return;
    sess.busy = true;
    try {
      if (ev.type === "reply") this.onReply(sess, surf, sess.ids.get(ev.replyId));
      else if (ev.type === "text") this.onText(sess, surf, ev.text || "");
    } finally {
      sess.busy = false;
    }
  }

  stepOf(surf, compId, scope) {
    return this.steps(surf).find((s) => (s.type === "input" && s.c.id === compId && s.scope === scope) || (s.type === "buttons" && s.items.some((i) => i.c.id === compId && i.scope === scope)));
  }

  write(sess, surf, st, value) {
    const binding = st.c.value;
    if (binding && typeof binding.path === "string") surf.data = setAt(surf.data, resolvePath(st.scope, binding.path), value);
    surf.answered.add(this.key(st));
    this.o.onDataChange?.(sess.user, surf.id, structuredClone(surf.data));
  }

  onReply(sess, surf, target) {
    if (!target) return this.send(sess, wa.text(sess.user, this.s("tap")));
    if (target.k === "button") {
      const st = this.stepOf(surf, target.compId, target.scope);
      const item = st?.items.find((i) => i.c.id === target.compId && i.scope === target.scope);
      if (!item) return;
      const fail = this.ev.checksFail(surf.data, item.c, item.scope);
      if (fail) {
        this.send(sess, wa.text(sess.user, `⚠ ${fail}`));
        return this.review(sess, surf, this.steps(surf));
      }
      return this.dispatch(sess, surf, item);
    }
    const st = this.stepOf(surf, target.compId, target.scope);
    if (!st) return;
    if (target.k === "change") return this.ask(sess, surf, st);
    if (target.k === "page") return this.sendOptions(sess, surf, st, `*${this.inputLabel(surf, st)}*`, (st.c.options || []).map((o) => ({ title: String(this.ev.value(surf.data, o.label, st.scope) ?? o.value), value: o.value })), target.multi, target.page);
    if (target.k === "toggle") {
      const cur = this.current(surf, st);
      let sel = Array.isArray(cur) ? [...cur] : [];
      sel = sel.includes(target.value) ? sel.filter((x) => x !== target.value) : [...sel, target.value];
      const binding = st.c.value;
      surf.data = setAt(surf.data, resolvePath(st.scope, binding.path), sel);
      return this.sendOptions(sess, surf, st, `*${this.inputLabel(surf, st)}*`, (st.c.options || []).map((o) => ({ title: String(this.ev.value(surf.data, o.label, st.scope) ?? o.value), value: o.value })), true, target.page || 0);
    }
    if (target.k === "done") {
      this.write(sess, surf, st, this.current(surf, st) ?? []);
      return this.next(sess, surf);
    }
    if (target.k === "set") {
      this.write(sess, surf, st, target.value);
      return this.next(sess, surf);
    }
  }

  onText(sess, surf, raw) {
    const text = raw.trim();
    const aw = surf.awaiting;
    if (!aw) return this.review(sess, surf, this.steps(surf));
    const st = this.stepOf(surf, aw.compId, aw.scope);
    if (!st) return;
    const c = st.c;
    const cur = this.current(surf, st);
    if (text === "-") {
      this.write(sess, surf, st, this.isEmpty(cur) ? (c.component === "ChoicePicker" ? [] : "") : cur);
      return this.next(sess, surf);
    }
    if (c.component === "TextField") {
      const v = c.variant === "number" ? Number(text.replace(/,/g, "")) : text.slice(0, 500);
      if (c.variant === "number" && !Number.isFinite(v)) return this.send(sess, wa.text(sess.user, this.s("badNumber", { min: "", max: "" }).replace(/\s+\./, ".")));
      const binding = c.value;
      const trial = structuredClone(surf.data);
      setAt(trial, resolvePath(st.scope, binding.path), v);
      const fail = this.ev.checksFail(trial, c, st.scope);
      if (fail) return this.ask(sess, surf, st, `⚠ ${fail}`);
      this.write(sess, surf, st, v);
      return this.next(sess, surf);
    }
    if (c.component === "Slider") {
      const min = Number(this.ev.value(surf.data, c.min, st.scope) ?? 0);
      const max = Number(this.ev.value(surf.data, c.max, st.scope) ?? 100);
      const n = Number(text.replace(/,/g, ""));
      if (!Number.isFinite(n) || n < min || n > max) return this.send(sess, wa.text(sess.user, this.s("badNumber", { min, max })));
      this.write(sess, surf, st, n);
      return this.next(sess, surf);
    }
    if (c.component === "DateTimeInput") {
      const v = parseDateTime(text, this.ev.value(surf.data, c.enableDate, st.scope) !== false, !!this.ev.value(surf.data, c.enableTime, st.scope));
      if (!v) return this.send(sess, wa.text(sess.user, this.s(this.ev.value(surf.data, c.enableDate, st.scope) === false ? "badTime" : "badDate")));
      this.write(sess, surf, st, v);
      return this.next(sess, surf);
    }
    if (c.component === "ChoicePicker") {
      // typed answer: option number or option text
      const opts = (c.options || []).map((o, i) => ({ i: i + 1, value: o.value, title: String(this.ev.value(surf.data, o.label, st.scope) ?? o.value).toLowerCase() }));
      const hit = opts.find((o) => String(o.i) === text || o.title === text.toLowerCase()) || opts.find((o) => o.title.startsWith(text.toLowerCase()) && text.length >= 3);
      if (!hit) return this.send(sess, wa.text(sess.user, this.s("tap")));
      if (c.variant === "multipleSelection") {
        const sel = Array.isArray(cur) ? cur : [];
        this.write(sess, surf, st, sel.includes(hit.value) ? sel : [...sel, hit.value]);
      } else this.write(sess, surf, st, [hit.value]);
      return this.next(sess, surf);
    }
    if (c.component === "CheckBox") {
      const yes = /^(y|yes|ok|1|అవును|haa?n?)$/i.test(text);
      const no = /^(n|no|0|వద్దు|nahi)$/i.test(text);
      if (!yes && !no) return this.send(sess, wa.text(sess.user, this.s("tap")));
      this.write(sess, surf, st, yes);
      return this.next(sess, surf);
    }
  }

  dispatch(sess, surf, item) {
    const a = item.c.action || {};
    if (!a.event) return; // local functionCall actions have no meaning on WhatsApp
    const context = {};
    for (const [k, v] of Object.entries(a.event.context || {})) context[k] = this.ev.value(surf.data, v, item.scope);
    const msg = { version: "v1.0", action: { name: a.event.name, surfaceId: surf.id, sourceComponentId: item.c.id, timestamp: new Date(this.now()).toISOString(), context } };
    const meta = surf.sendDataModel ? { version: "v1.0", surfaces: { [surf.id]: structuredClone(surf.data) } } : undefined;
    surf.stage = "sent";
    this.o.toAgent(msg, meta, sess.user);
  }
}

/** "25-12-2026", "25/12/2026", "2026-12-25" -> "2026-12-25"; times "17:30" -> "17:30". */
export function parseDateTime(text, wantDate, wantTime) {
  let date = null;
  let time = null;
  const d1 = text.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  const d2 = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (d2) date = [d2[1], d2[2], d2[3]];
  else if (d1) date = [d1[3], d1[2], d1[1]];
  if (date) {
    const [y, m, d] = date.map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) date = null;
    else date = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const t = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (t) time = `${t[1].padStart(2, "0")}:${t[2]}`;
  if (wantDate && wantTime) return date && time ? `${date}T${time}` : null;
  if (wantTime) return time;
  return date;
}
