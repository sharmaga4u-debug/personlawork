// Headless A2UI evaluation (no DOM): JSON Pointer, data binding and basic-catalog functions.
// Used by the WhatsApp gateway to turn bound values into plain text.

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
export function resolvePath(scope, p) {
  if (p.startsWith("/")) return p;
  return (scope && scope !== "/" ? scope : "") + "/" + p;
}

const toNum = (v) => {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
export function basicFunctions(locale = "en-IN") {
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
    formatNumber: ({ value, decimals, grouping }) =>
      new Intl.NumberFormat(locale, { minimumFractionDigits: decimals ?? 0, maximumFractionDigits: decimals ?? 2, useGrouping: grouping !== false }).format(toNum(value)),
    formatCurrency: ({ value, currency, decimals, grouping }) =>
      new Intl.NumberFormat(locale, { style: "currency", currency: currency || "INR", minimumFractionDigits: decimals ?? 0, maximumFractionDigits: decimals ?? 0, useGrouping: grouping !== false }).format(toNum(value)),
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
  };
}

export class Evaluator {
  constructor(functions = {}, locale = "en-IN") {
    this.functions = { ...basicFunctions(locale), ...functions };
  }
  value(data, v, scope = "/") {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if (typeof v.path === "string" && Object.keys(v).length === 1) return getAt(data, resolvePath(scope, v.path));
      if (typeof v.call === "string") return this.call(data, v, scope);
    }
    return v;
  }
  call(data, fc, scope = "/") {
    if (fc.call === "formatString") {
      const tpl = String(this.value(data, fc.args?.value, scope) ?? "");
      return tpl.replace(/\$\{([^}]+)\}/g, (_, p) => {
        const v = getAt(data, resolvePath(scope, p.trim()));
        return v == null ? "" : String(v);
      });
    }
    const fn = this.functions[fc.call];
    if (!fn) return undefined;
    const args = {};
    for (const [k, v] of Object.entries(fc.args || {})) args[k] = Array.isArray(v) ? v.map((x) => this.value(data, x, scope)) : this.value(data, v, scope);
    return fn(args);
  }
  /** First failing check message, or null. */
  checksFail(data, comp, scope) {
    for (const ch of comp.checks || []) {
      const r = this.value(data, ch.condition, scope);
      const ok = r && typeof r === "object" ? r.valid : !!r;
      if (!ok) return (r && r.message) || ch.message || "Invalid";
    }
    return null;
  }
}
