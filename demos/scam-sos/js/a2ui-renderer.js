// Minimal A2UI v1.0 renderer for the browser (basic catalog). No dependencies, no build step.
// Spec: https://a2ui.org/specification/v1.0-a2ui/ (messages: createSurface, updateComponents,
// updateDataModel, deleteSurface, callRendererFunction; renderer -> agent: action).
// Agents only send JSON; this file decides how each catalog component looks. Nothing sent by the
// agent is ever run as code.

// ---------- JSON Pointer helpers (RFC 6901) ----------
export function ptrParts(p) {
  if (!p || p === "/") return [];
  return p.replace(/^\//, "").split("/").map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
}
export function getAt(obj, p) {
  let o = obj;
  for (const k of ptrParts(p)) {
    if (o == null) return undefined;
    o = o[k];
  }
  return o;
}
export function setAt(root, p, v) {
  const parts = ptrParts(p);
  if (!parts.length) return v ?? {};
  let o = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (o[k] == null || typeof o[k] !== "object") o[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    o = o[k];
  }
  const last = parts[parts.length - 1];
  if (v === null) Array.isArray(o) ? o.splice(+last, 1) : delete o[last];
  else o[last] = v;
  return root;
}
function resolvePath(scope, p) {
  if (p.startsWith("/")) return p;
  return (scope && scope !== "/" ? scope : "") + "/" + p;
}

// ---------- tiny, safe markdown (headings, bold, italic, line breaks) ----------
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
export function mdToHtml(text) {
  return esc(text ?? "")
    .split("\n")
    .map((line) => {
      const h = line.match(/^(#{1,5})\s+(.*)$/);
      const inner = (h ? h[2] : line)
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>");
      return h ? `<span class="a2-h a2-h${h[1].length}">${inner}</span>` : inner;
    })
    .join("<br>");
}

// Glyphs for the basic catalog's fixed icon names (v1.0 list of 59).
const ICONS = {
  accountCircle: "👤", add: "+", arrowBack: "←", arrowForward: "→", attachFile: "📎", calendarToday: "📅",
  call: "📞", camera: "📷", check: "✓", close: "✕", delete: "🗑", download: "⬇", edit: "✎", event: "📅",
  error: "⛔", fastForward: "⏩", favorite: "♥", favoriteOff: "♡", folder: "🗄", help: "?", home: "🏠",
  info: "ℹ", locationOn: "📍", lock: "🔒", lockOpen: "🔓", mail: "✉", menu: "☰", moreVert: "⋮",
  moreHoriz: "⋯", notificationsOff: "🔕", notifications: "🔔", pause: "⏸", payment: "💳", person: "👤",
  phone: "📱", photo: "🖼", play: "▶", print: "🖨", refresh: "↻", rewind: "⏪", search: "🔍", send: "➤",
  settings: "⚙", share: "↗", shoppingCart: "🛒", skipNext: "⏭", skipPrevious: "⏮", star: "★",
  starHalf: "⯨", starOff: "☆", stop: "⏹", upload: "⬆", visibility: "👁", visibilityOff: "🙈",
  volumeDown: "🔉", volumeMute: "🔈", volumeOff: "🔇", volumeUp: "🔊", warning: "⚠",
};

// ---------- built-in basic-catalog functions ----------
function toNum(v) {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
}
export function basicFunctions(locale = "en-IN") {
  const fmtNum = (v, decimals, grouping) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: decimals ?? 0,
      maximumFractionDigits: decimals ?? 2,
      useGrouping: grouping !== false,
    }).format(toNum(v));
  return {
    required: ({ value }) => !(value == null || value === "" || (Array.isArray(value) && !value.length)),
    regex: ({ value, pattern }) => new RegExp(pattern).test(String(value ?? "")),
    length: ({ value, min, max }) => {
      const n = (value ?? "").length;
      return (min == null || n >= min) && (max == null || n <= max);
    },
    numeric: ({ value, min, max }) => {
      const n = parseFloat(value);
      return Number.isFinite(n) && (min == null || n >= min) && (max == null || n <= max);
    },
    email: ({ value }) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? "")),
    formatNumber: ({ value, decimals, grouping }) => fmtNum(value, decimals, grouping),
    formatCurrency: ({ value, currency, decimals, grouping }) =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency: currency || "INR",
        minimumFractionDigits: decimals ?? 0,
        maximumFractionDigits: decimals ?? 0,
        useGrouping: grouping !== false,
      }).format(toNum(value)),
    formatDate: ({ value }) => {
      const d = new Date(value);
      return isNaN(d) ? String(value ?? "") : d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
    },
    pluralize: (a) => {
      const n = toNum(a.value);
      return (n === 0 && a.zero) || (n === 1 && a.one) || (n === 2 && a.two) || a.other || "";
    },
    and: ({ values }) => (values || []).every(Boolean),
    or: ({ values }) => (values || []).some(Boolean),
    not: ({ value }) => !value,
    openUrl: ({ url }) => {
      if (/^(https?:|mailto:|tel:)/i.test(url || "")) window.open(url, "_blank", "noopener");
    },
  };
}

// ---------- the renderer ----------
export class A2UIRenderer {
  /**
   * @param {HTMLElement} root  where surfaces are mounted
   * @param {object} opts
   *   onAction(msg, meta, surface)  renderer->agent "action" message + transport metadata (data model)
   *   onDataChange(surfaceId, path, value)  optional: every two-way binding write
   *   functions                 extra catalog functions {name: (args, ctx) => value}
   *   components                extra catalog components {name: (comp, ctx) => HTMLElement}
   *   agentCallable             names of functions the agent may run via callRendererFunction
   *   locale                    for number/currency formatting
   */
  constructor(root, opts = {}) {
    this.root = root;
    this.onAction = opts.onAction || (() => {});
    this.onDataChange = opts.onDataChange || (() => {});
    this.functions = { ...basicFunctions(opts.locale), ...(opts.functions || {}) };
    this.custom = opts.components || {};
    this.agentCallable = new Set(opts.agentCallable || []); // catalog functions with allowedCallers agentOnly/rendererOrAgent
    this.surfaces = new Map();
    this.log = [];
  }

  processAll(msgs) {
    for (const m of msgs) this.process(m);
  }

  process(msg) {
    this.log.push({ dir: "in", msg });
    if (msg.version && msg.version !== "v1.0") console.warn("A2UI: unexpected version", msg.version);
    if (msg.createSurface) return this._create(msg.createSurface);
    if (msg.updateComponents) {
      const s = this._surface(msg.updateComponents.surfaceId);
      for (const c of msg.updateComponents.components || []) s.components.set(c.id, c);
      return this._render(s);
    }
    if (msg.updateDataModel) {
      const u = msg.updateDataModel;
      const s = this._surface(u.surfaceId);
      s.data = setAt(s.data, u.path || "/", u.value === undefined ? null : structuredClone(u.value));
      return this._refresh(s);
    }
    if (msg.deleteSurface) {
      const s = this.surfaces.get(msg.deleteSurface.surfaceId);
      if (s) {
        s.el.remove();
        this.surfaces.delete(s.id);
      }
      return;
    }
    if (msg.callRendererFunction) {
      // Only functions the catalog marks agentOnly / rendererOrAgent may be called by the agent.
      const c = msg.callRendererFunction;
      const name = c.callFunction?.call;
      const fail = (code, message) => ({ version: "v1.0", rendererFunctionResponse: { functionCallId: c.functionCallId, error: { code, message } } });
      if (!this.agentCallable.has(name) || !this.functions[name]) return fail("FUNCTION_NOT_ALLOWED", `${name} cannot be called by the agent`);
      try {
        const ctx = { data: {} }; // agent calls carry literal arguments
        const value = this.functions[name](this._args(ctx, c.callFunction.args, "/"), { renderer: this, catalogId: c.callFunction.catalogId });
        return { version: "v1.0", rendererFunctionResponse: { functionCallId: c.functionCallId, value: value ?? null } };
      } catch (e) {
        return fail("FUNCTION_FAILED", String(e.message || e).slice(0, 200));
      }
    }
    console.warn("A2UI: unknown message", msg);
  }

  _create(c) {
    if (this.surfaces.has(c.surfaceId)) throw new Error(`surface ${c.surfaceId} already exists`);
    const el = document.createElement("section");
    el.className = "a2-surface";
    el.dataset.surface = c.surfaceId;
    this.root.appendChild(el);
    const s = {
      id: c.surfaceId,
      catalogId: c.catalogId,
      sendDataModel: !!c.sendDataModel,
      components: new Map(),
      data: structuredClone(c.dataModel || {}),
      el,
      effects: [],
    };
    for (const comp of c.components || []) s.components.set(comp.id, comp);
    this.surfaces.set(s.id, s);
    this._render(s);
    return s;
  }

  _surface(id) {
    const s = this.surfaces.get(id);
    if (!s) throw new Error(`surface ${id} not created`);
    return s;
  }

  // ----- evaluation -----
  value(s, v, scope = "/") {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if (typeof v.path === "string" && Object.keys(v).length === 1) return getAt(s.data, resolvePath(scope, v.path));
      if (typeof v.call === "string") return this.call(s, v, scope);
    }
    return v;
  }
  _args(s, args, scope) {
    const out = {};
    for (const [k, v] of Object.entries(args || {})) {
      out[k] = Array.isArray(v) ? v.map((x) => this.value(s, x, scope)) : this.value(s, v, scope);
    }
    return out;
  }
  call(s, fc, scope = "/") {
    if (fc.call === "formatString") {
      const tpl = String(this.value(s, fc.args?.value, scope) ?? "");
      return tpl.replace(/\$\{([^}]+)\}/g, (_, p) => {
        const v = getAt(s.data, resolvePath(scope, p.trim()));
        return v == null ? "" : String(v);
      });
    }
    const fn = this.functions[fc.call];
    if (!fn) {
      console.warn("A2UI: unknown function", fc.call);
      return undefined;
    }
    return fn(this._args(s, fc.args, scope), { surface: s, renderer: this, scope });
  }
  checksFail(s, comp, scope) {
    for (const ch of comp.checks || []) {
      const r = this.value(s, ch.condition, scope);
      const ok = r && typeof r === "object" ? r.valid : !!r;
      if (!ok) return (r && r.message) || ch.message || "Invalid";
    }
    return null;
  }
  write(s, binding, scope, v) {
    if (!binding || typeof binding.path !== "string") return;
    const p = resolvePath(scope, binding.path);
    s.data = setAt(s.data, p, v);
    this.onDataChange(s.id, p, v);
    this._refresh(s);
  }

  // ----- rendering -----
  _render(s) {
    s.effects = [];
    s.el.replaceChildren();
    if (s.components.has("root")) s.el.appendChild(this.node(s, "root", "/"));
  }
  _refresh(s) {
    for (const fx of s.effects) fx();
  }
  bind(s, fn) {
    fn();
    s.effects.push(fn);
  }
  dispatch(s, comp, scope) {
    const a = comp.action;
    if (!a) return;
    if (a.functionCall) return this.call(s, a.functionCall, scope);
    if (a.event) {
      const context = {};
      for (const [k, v] of Object.entries(a.event.context || {})) context[k] = this.value(s, v, scope);
      const msg = {
        version: "v1.0",
        action: {
          name: a.event.name,
          surfaceId: s.id,
          sourceComponentId: comp.id,
          timestamp: new Date().toISOString(),
          context,
        },
      };
      if (a.event.userMessage) msg.action.userMessage = String(this.value(s, a.event.userMessage, scope) ?? "");
      // sendDataModel: the surface's data travels in the transport metadata (renderer_data_model.json)
      const meta = s.sendDataModel ? { version: "v1.0", surfaces: { [s.id]: structuredClone(s.data) } } : undefined;
      this.log.push({ dir: "out", msg, meta });
      this.onAction(msg, meta, s);
    }
  }

  children(s, list, scope, parent) {
    if (Array.isArray(list)) {
      for (const id of list) parent.appendChild(this.node(s, id, scope));
      return;
    }
    if (list && list.componentId) {
      // template: one child per item of the array at path
      const box = document.createElement("div");
      box.className = "a2-template";
      box.style.display = "contents";
      parent.appendChild(box);
      let last = null;
      const base = resolvePath(scope, list.path);
      this.bind(s, () => {
        const arr = getAt(s.data, base);
        const key = JSON.stringify(Array.isArray(arr) ? arr.length : arr && Object.keys(arr));
        if (key === last) return;
        last = key;
        box.replaceChildren();
        const keys = Array.isArray(arr) ? arr.map((_, i) => i) : arr ? Object.keys(arr) : [];
        for (const k of keys) box.appendChild(this.node(s, list.componentId, `${base}/${k}`));
      });
    }
  }

  node(s, id, scope) {
    const comp = s.components.get(id);
    if (!comp) {
      const ph = document.createElement("div");
      ph.className = "a2-missing";
      return ph; // progressive rendering: the component may arrive later
    }
    const make = this.custom[comp.component] || BASIC[comp.component];
    let el;
    if (make) el = make(comp, { s, scope, r: this });
    else {
      el = document.createElement("div");
      el.className = "a2-unknown";
      el.textContent = `[${comp.component}]`;
    }
    el.dataset.a2id = comp.id;
    if (comp.weight) el.style.flex = String(comp.weight);
    const label = comp.accessibility?.label;
    if (label) el.setAttribute("aria-label", String(this.value(s, label, scope) ?? ""));
    return el;
  }
}

// ---------- basic catalog components ----------
function h(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
let uid = 0;

const BASIC = {
  Text(c, { s, scope, r }) {
    const el = h("div", `a2-text a2-${c.variant || "body"}`);
    r.bind(s, () => (el.innerHTML = mdToHtml(r.value(s, c.text, scope))));
    return el;
  },
  Image(c, { s, scope, r }) {
    const el = h("img", `a2-img a2-img-${c.variant || "mediumFeature"}`);
    el.loading = "lazy";
    el.style.objectFit = { scaleDown: "scale-down" }[c.fit] || c.fit || "cover";
    r.bind(s, () => {
      el.src = r.value(s, c.url, scope) || "";
      el.alt = r.value(s, c.description, scope) || "";
    });
    return el;
  },
  Icon(c, { s, scope, r }) {
    const el = h("span", "a2-icon");
    el.setAttribute("aria-hidden", "true");
    r.bind(s, () => {
      const n = r.value(s, c.name, scope);
      el.textContent = ICONS[n] || "•";
    });
    return el;
  },
  Video(c, { s, scope, r }) {
    const el = h("video", "a2-video");
    el.controls = true;
    r.bind(s, () => (el.src = r.value(s, c.url, scope) || ""));
    return el;
  },
  AudioPlayer(c, { s, scope, r }) {
    const box = h("div", "a2-audio");
    const cap = h("div", "a2-caption");
    const el = h("audio");
    el.controls = true;
    box.append(cap, el);
    r.bind(s, () => {
      el.src = r.value(s, c.url, scope) || "";
      cap.textContent = r.value(s, c.description, scope) || "";
    });
    return box;
  },
  Row(c, ctx) {
    const el = h("div", `a2-row j-${c.justify || "start"} a-${c.align || "center"}`);
    ctx.r.children(ctx.s, c.children, ctx.scope, el);
    return el;
  },
  Column(c, ctx) {
    const el = h("div", `a2-col j-${c.justify || "start"} a-${c.align || "stretch"}`);
    ctx.r.children(ctx.s, c.children, ctx.scope, el);
    return el;
  },
  List(c, ctx) {
    const el = h("div", `a2-list a2-list-${c.direction || "vertical"} a-${c.align || "stretch"}`);
    el.setAttribute("role", "list");
    ctx.r.children(ctx.s, c.children, ctx.scope, el);
    return el;
  },
  Card(c, ctx) {
    const el = h("div", "a2-card");
    el.appendChild(ctx.r.node(ctx.s, c.child, ctx.scope));
    return el;
  },
  Divider(c) {
    return h("hr", `a2-divider a2-divider-${c.axis || "horizontal"}`);
  },
  Tabs(c, { s, scope, r }) {
    const el = h("div", "a2-tabs");
    const bar = h("div", "a2-tabbar");
    bar.setAttribute("role", "tablist");
    const body = h("div", "a2-tabbody");
    el.append(bar, body);
    const tabs = c.tabs || [];
    const show = (i) => {
      [...bar.children].forEach((b, j) => b.setAttribute("aria-selected", String(i === j)));
      body.replaceChildren(r.node(s, tabs[i].child, scope));
    };
    tabs.forEach((t, i) => {
      const b = h("button", "a2-tab");
      b.type = "button";
      b.setAttribute("role", "tab");
      r.bind(s, () => (b.textContent = r.value(s, t.title, scope) ?? ""));
      b.onclick = () => show(i);
      bar.appendChild(b);
    });
    if (tabs.length) show(0);
    return el;
  },
  Modal(c, { s, scope, r }) {
    const el = h("div", "a2-modal-wrap");
    const trigger = r.node(s, c.trigger, scope);
    const dlg = h("dialog", "a2-modal");
    const close = h("button", "a2-modal-close", "✕");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.onclick = () => dlg.close();
    dlg.append(close, r.node(s, c.content, scope));
    trigger.addEventListener("click", () => dlg.showModal());
    el.append(trigger, dlg);
    return el;
  },
  Button(c, { s, scope, r }) {
    const el = h("button", `a2-btn a2-btn-${c.variant || "default"}`);
    el.type = "button";
    el.appendChild(r.node(s, c.child, scope));
    const err = h("div", "a2-error");
    const wrap = h("div", "a2-btn-wrap");
    wrap.append(el, err);
    r.bind(s, () => {
      const fail = r.checksFail(s, c, scope);
      el.disabled = !!fail;
      err.textContent = fail && el.dataset.tried ? fail : "";
    });
    el.onclick = () => {
      el.dataset.tried = "1";
      if (r.checksFail(s, c, scope)) return r._refresh(s);
      r.dispatch(s, c, scope);
    };
    return wrap;
  },
  TextField(c, { s, scope, r }) {
    const id = `a2f${++uid}`;
    const box = h("div", "a2-field");
    const lab = h("label", "a2-label");
    lab.htmlFor = id;
    const multi = c.variant === "longText";
    const inp = h(multi ? "textarea" : "input", "a2-input");
    inp.id = id;
    if (!multi) inp.type = { number: "number", obscured: "password" }[c.variant] || "text";
    if (c.variant === "number") inp.inputMode = "decimal";
    const err = h("div", "a2-error");
    box.append(lab, inp, err);
    let touched = false;
    r.bind(s, () => {
      lab.textContent = r.value(s, c.label, scope) ?? "";
      inp.placeholder = r.value(s, c.placeholder, scope) ?? "";
      const v = r.value(s, c.value, scope);
      const str = v == null ? "" : String(v);
      if (document.activeElement !== inp && inp.value !== str) inp.value = str;
      const fail = r.checksFail(s, c, scope);
      err.textContent = touched && fail ? fail : "";
      inp.setAttribute("aria-invalid", String(!!(touched && fail)));
    });
    inp.addEventListener("input", () => {
      const v = c.variant === "number" ? (inp.value === "" ? null : Number(inp.value)) : inp.value;
      r.write(s, c.value, scope, v);
    });
    inp.addEventListener("blur", () => {
      touched = true;
      r._refresh(s);
    });
    return box;
  },
  CheckBox(c, { s, scope, r }) {
    const box = h("label", "a2-check");
    const inp = h("input");
    inp.type = "checkbox";
    const txt = h("span");
    box.append(inp, txt);
    r.bind(s, () => {
      txt.textContent = r.value(s, c.label, scope) ?? "";
      inp.checked = !!r.value(s, c.value, scope);
    });
    inp.onchange = () => r.write(s, c.value, scope, inp.checked);
    return box;
  },
  ChoicePicker(c, { s, scope, r }) {
    const multi = c.variant === "multipleSelection";
    const chips = c.displayStyle === "chips" || !multi;
    const box = h("fieldset", `a2-choice ${chips ? "a2-chips" : "a2-checks"}`);
    const legend = h("legend", "a2-label");
    const opts = h("div", "a2-options");
    box.append(legend, opts);
    const name = `a2c${++uid}`;
    const items = (c.options || []).map((o) => {
      const lab = h("label", "a2-opt");
      const inp = h("input");
      inp.type = multi ? "checkbox" : "radio";
      inp.name = name;
      inp.value = o.value;
      const t = h("span");
      lab.append(inp, t);
      opts.appendChild(lab);
      inp.onchange = () => {
        let cur = r.value(s, c.value, scope);
        cur = Array.isArray(cur) ? [...cur] : cur == null ? [] : [String(cur)];
        if (multi) cur = inp.checked ? [...new Set([...cur, o.value])] : cur.filter((x) => x !== o.value);
        else cur = [o.value];
        r.write(s, c.value, scope, cur);
      };
      return { o, inp, t, lab };
    });
    r.bind(s, () => {
      legend.textContent = r.value(s, c.label, scope) ?? "";
      legend.hidden = !legend.textContent;
      let cur = r.value(s, c.value, scope);
      cur = Array.isArray(cur) ? cur : cur == null ? [] : [String(cur)];
      for (const it of items) {
        it.t.textContent = r.value(s, it.o.label, scope) ?? "";
        it.inp.checked = cur.includes(it.o.value);
        it.lab.classList.toggle("on", it.inp.checked);
      }
    });
    return box;
  },
  Slider(c, { s, scope, r }) {
    const id = `a2s${++uid}`;
    const box = h("div", "a2-field a2-slider");
    const top = h("div", "a2-slider-top");
    const lab = h("label", "a2-label");
    lab.htmlFor = id;
    const out = h("output", "a2-slider-val");
    top.append(lab, out);
    const inp = h("input");
    inp.type = "range";
    inp.id = id;
    box.append(top, inp);
    r.bind(s, () => {
      const min = Number(r.value(s, c.min, scope) ?? 0);
      const max = Number(r.value(s, c.max, scope) ?? 100);
      inp.min = min;
      inp.max = max;
      const steps = Number(r.value(s, c.steps, scope) || 0);
      inp.step = steps > 0 ? (max - min) / steps : "any";
      lab.textContent = r.value(s, c.label, scope) ?? "";
      const v = Number(r.value(s, c.value, scope) ?? min);
      if (Number(inp.value) !== v) inp.value = v;
      out.textContent = Number.isInteger(v) ? v : v.toFixed(1);
    });
    inp.oninput = () => r.write(s, c.value, scope, Number(inp.value));
    return box;
  },
  DateTimeInput(c, { s, scope, r }) {
    const id = `a2d${++uid}`;
    const box = h("div", "a2-field");
    const lab = h("label", "a2-label");
    lab.htmlFor = id;
    const inp = h("input", "a2-input");
    inp.id = id;
    const d = r.value(s, c.enableDate, scope) !== false;
    const t = !!r.value(s, c.enableTime, scope);
    inp.type = d && t ? "datetime-local" : t ? "time" : "date";
    box.append(lab, inp);
    r.bind(s, () => {
      lab.textContent = r.value(s, c.label, scope) ?? "";
      const v = r.value(s, c.value, scope);
      if (document.activeElement !== inp) inp.value = v ?? "";
      const mn = r.value(s, c.min, scope);
      const mx = r.value(s, c.max, scope);
      if (mn) inp.min = mn;
      if (mx) inp.max = mx;
    });
    inp.onchange = () => r.write(s, c.value, scope, inp.value);
    return box;
  },
};
