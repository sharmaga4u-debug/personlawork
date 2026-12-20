// The "agent": turns user actions into A2UI v1.0 messages. In this free demo it runs in the browser
// and is rule-based (no AI, no server). The same messages could come from an AI agent on a server
// later; the renderer would not change. Prices always come from pricing.js, never from the agent's words.
import { SAMPLE_RATES, OPTIONS, UNITS, quote, cleanKitchen, cleanWardrobe, ratesToCsv, ratesFromCsv } from "./pricing.js";
import { t } from "./i18n.js";

export const CATALOG = "https://sharmaga4u-debug.github.io/personlawork/demos/quotekit/catalog.json"; // basic catalog + 3 host functions
const V = "v1.0";

// ---------- message + component builders ----------
const create = (surfaceId, components, dataModel, sendDataModel = true) => ({
  version: V,
  createSurface: { surfaceId, catalogId: CATALOG, sendDataModel, components, dataModel },
});
const update = (surfaceId, path, value) => ({ version: V, updateDataModel: { surfaceId, path, value } });
const remove = (surfaceId) => ({ version: V, deleteSurface: { surfaceId } });
const callFn = (call, args) => ({
  version: V,
  callRendererFunction: { functionCallId: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, callFunction: { call, catalogId: CATALOG, args } },
});

const text = (id, value, variant) => ({ id, component: "Text", text: value, ...(variant ? { variant } : {}) });
const col = (id, children, extra = {}) => ({ id, component: "Column", children, ...extra });
const row = (id, children, extra = {}) => ({ id, component: "Row", children, ...extra });
const card = (id, child) => ({ id, component: "Card", child });
const money = (path) => ({ call: "formatCurrency", args: { value: { path }, currency: "INR" } });
function button(id, label, name, context = {}, variant = "default", checks) {
  return [
    text(`${id}_l`, label),
    { id, component: "Button", child: `${id}_l`, variant, action: { event: { name, context } }, ...(checks ? { checks } : {}) },
  ];
}

export class QuoteAgent {
  /** @param {{store:{get:(k:string,d:any)=>any,set:(k:string,v:any)=>void}, lang?:string, now?:()=>Date}} o */
  constructor(o) {
    this.store = o.store;
    this.lang = o.lang || "en";
    this.now = o.now || (() => new Date());
    this.n = 0;
    this.current = [];
  }
  t(k) {
    return t(this.lang, k);
  }
  rates() {
    const saved = this.store.get("rates", null);
    if (!Array.isArray(saved)) return SAMPLE_RATES.map((x) => ({ ...x }));
    // keep labels from code, values from the dealer
    const byKey = Object.fromEntries(saved.map((x) => [x.key, x.value]));
    return SAMPLE_RATES.map((x) => ({ ...x, value: byKey[x.key] ?? x.value }));
  }
  business() {
    return { name: "", wa: "", city: "", ...this.store.get("business", {}) };
  }
  sid(kind) {
    return `${kind}_${++this.n}`;
  }
  /** Replace whatever is on screen with new surfaces. */
  swap(msgs) {
    const out = this.current.map(remove);
    this.current = msgs.filter((m) => m.createSurface).map((m) => m.createSurface.surfaceId);
    return [...out, ...msgs];
  }

  open(view) {
    if (view === "saved") return this.swap([this.savedSurface()]);
    if (view === "rates") return this.swap([this.ratesSurface()]);
    if (view === "settings") return this.swap([this.settingsSurface()]);
    return this.swap([this.startSurface()]);
  }

  // ---------- surfaces ----------
  startSurface() {
    const id = this.sid("start");
    const choice = (key, icon) => [
      { id: `${key}_ic`, component: "Icon", name: icon },
      text(`${key}_tx`, `**${this.t(key)}**`),
      row(`${key}_row`, [`${key}_ic`, `${key}_tx`]),
      { id: `pick_${key}`, component: "Button", child: `${key}_row`, variant: "primary", action: { event: { name: "choose", context: { product: key } } } },
    ];
    return create(
      id,
      [
        col("root", ["title", "sub", "choices"]),
        text("title", this.t("start_title")),
        text("sub", this.t("start_sub"), "caption"),
        col("choices", ["pick_kitchen", "pick_wardrobe"]),
        ...choice("kitchen", "home"),
        ...choice("wardrobe", "folder"),
      ],
      {},
      false,
    );
  }

  configSurface(product, prefill) {
    const id = this.sid(product);
    const opts = (keys) => keys.map((k) => ({ label: this.t(k), value: k }));
    const picker = (cid, label, keys, path, multi = false) => ({
      id: cid,
      component: "ChoicePicker",
      label: this.t(label),
      variant: multi ? "multipleSelection" : "mutuallyExclusive",
      displayStyle: "chips",
      options: opts(keys),
      value: { path },
    });
    const box = (cid, label, path) => ({ id: cid, component: "CheckBox", label: this.t(label), value: { path } });
    const K = OPTIONS.kitchen;
    const W = OPTIONS.wardrobe;
    const form =
      product === "kitchen"
        ? [
            col("form", ["f_layout", "f_len", "f_mat", "f_fin", "f_top", "f_wall", "f_loft", "f_soft", "f_add"]),
            picker("f_layout", "layout", Object.keys(K.layouts), "/cfg/layout"),
            { id: "f_len", component: "Slider", label: this.t("length"), min: K.length[0], max: K.length[1], steps: K.length[1] - K.length[0], value: { path: "/cfg/length" } },
            picker("f_mat", "material", K.materials, "/cfg/material"),
            picker("f_fin", "finish", K.finishes, "/cfg/finish"),
            picker("f_top", "top", K.tops, "/cfg/top"),
            box("f_wall", "wall", "/cfg/wall"),
            box("f_loft", "loft", "/cfg/loft"),
            box("f_soft", "softclose", "/cfg/softclose"),
            picker("f_add", "addons", K.addons, "/cfg/addons", true),
          ]
        : [
            col("form", ["f_wid", "f_doors", "f_mat", "f_fin", "f_draw", "f_loft", "f_mirror"]),
            { id: "f_wid", component: "Slider", label: this.t("width"), min: W.width[0], max: W.width[1], steps: W.width[1] - W.width[0], value: { path: "/cfg/width" } },
            picker("f_doors", "doors", ["hinged", "sliding"], "/cfg/doors"),
            picker("f_mat", "material", W.materials, "/cfg/material"),
            picker("f_fin", "finish", W.finishes, "/cfg/finish"),
            { id: "f_draw", component: "Slider", label: this.t("drawers"), min: W.drawers[0], max: W.drawers[1], steps: W.drawers[1], value: { path: "/cfg/drawers" } },
            box("f_loft", "loft", "/cfg/loft"),
            box("f_mirror", "mirror", "/cfg/mirror"),
          ];
    const sum = (key, path) => [
      row(`s_${key}`, [`s_${key}_l`, `s_${key}_v`], { justify: "spaceBetween" }),
      text(`s_${key}_l`, this.t(key)),
      text(`s_${key}_v`, money(path)),
    ];
    const contactChecks = [
      { condition: { call: "required", args: { value: { path: "/customer/name" } } }, message: this.t("name_req") },
      { condition: { call: "regex", args: { value: { path: "/customer/phone" }, pattern: "^[0-9]{10}$" } }, message: this.t("phone_bad") },
    ];
    const components = [
      col("root", ["head", "c_form", "c_est", "c_you", "acts", "note"]),
      text("head", `## ${this.t(product)}`),
      card("c_form", "form"),
      ...form,
      card("c_est", "est"),
      col("est", ["est_h", "lines", "div1", "s_subtotal", "s_install", "s_gst", "div2", "s_total", "disc"]),
      text("est_h", `### ${this.t("estimate")}`),
      { id: "lines", component: "List", children: { componentId: "line", path: "/quote/lines" } },
      row("line", ["line_l", "line_v"], { justify: "spaceBetween", align: "start" }),
      text("line_l", { path: "label" }, "caption"),
      text("line_v", money("amount"), "caption"),
      { id: "div1", component: "Divider" },
      ...sum("subtotal", "/quote/subtotal"),
      ...sum("install", "/quote/install"),
      ...sum("gst", "/quote/gst"),
      { id: "div2", component: "Divider" },
      row("s_total", ["s_total_l", "s_total_v"], { justify: "spaceBetween" }),
      text("s_total_l", this.t("total")),
      text("s_total_v", { call: "formatString", args: { value: "**${/quote/totalText}**" } }),
      text("disc", `${this.t("disclaimer")} ${this.t("sample")}`, "caption"),
      card("c_you", "you"),
      col("you", ["you_h", "f_name", "f_phone", "f_area"]),
      text("you_h", `### ${this.t("your_details")}`),
      { id: "f_name", component: "TextField", label: this.t("name"), value: { path: "/customer/name" }, checks: [contactChecks[0]] },
      { id: "f_phone", component: "TextField", label: this.t("phone"), value: { path: "/customer/phone" }, checks: [contactChecks[1]] },
      { id: "f_area", component: "TextField", label: this.t("area"), value: { path: "/customer/area" } },
      col("acts", ["b_wa", "b_print", "b_back"]),
      ...button("b_wa", this.t("send_wa"), "share", {}, "primary", contactChecks),
      ...button("b_print", this.t("save_print"), "print", {}, "default", contactChecks),
      ...button("b_back", this.t("back"), "restart", {}, "borderless"),
      text("note", " ", "caption"),
    ];
    const cfg = prefill?.cfg || (product === "kitchen" ? defaultsKitchen() : defaultsWardrobe());
    const data = { product, cfg, customer: prefill?.customer || { name: "", phone: "", area: "" }, quote: this.priced(product, cfg) };
    return create(id, components, data);
  }

  priced(product, cfg) {
    const rates = this.rates();
    const q = quote(product, cfg, rates);
    const label = Object.fromEntries(rates.map((x) => [x.key, x.label[this.lang] || x.label.en]));
    const unit = Object.fromEntries(rates.map((x) => [x.key, x.unit]));
    return {
      ...q,
      totalText: inr(q.total),
      lines: q.lines.map((l) => ({
        key: l.key,
        label: unit[l.key] === "each" ? `${label[l.key]} × ${l.qty}` : `${label[l.key]} · ${l.qty} ${unitShort(unit[l.key], this.lang)}`,
        amount: l.amount,
      })),
    };
  }

  savedSurface() {
    const id = this.sid("saved");
    const quotes = this.store.get("quotes", []).map((q) => ({
      id: q.id,
      title: `${t(this.lang, q.product)} · ${q.customer.name || "-"}`,
      when: new Date(q.when).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
      total: q.quote.total,
    }));
    return create(id, [
      col("root", quotes.length ? ["title", "list"] : ["title", "empty"]),
      text("title", this.t("saved_title")),
      text("empty", this.t("saved_empty"), "caption"),
      { id: "list", component: "List", children: { componentId: "q_card", path: "/quotes" } },
      card("q_card", "q_col"),
      col("q_col", ["q_title", "q_meta", "q_btns"]),
      text("q_title", { call: "formatString", args: { value: "**${title}**" } }),
      row("q_meta", ["q_when", "q_total"], { justify: "spaceBetween" }),
      text("q_when", { call: "formatString", args: { value: "${id} · ${when}" } }, "caption"),
      text("q_total", money("total")),
      row("q_btns", ["q_open", "q_del"]),
      ...button("q_open", this.t("open"), "openSaved", { id: { path: "id" } }),
      ...button("q_del", this.t("del"), "deleteSaved", { id: { path: "id" } }, "borderless"),
    ], { quotes }, false);
  }

  ratesSurface() {
    const id = this.sid("rates");
    const rates = this.rates().map((x) => ({ key: x.key, label: x.label[this.lang] || x.label.en, unit: unitLong(x.unit, this.lang), value: x.value }));
    return create(id, [
      col("root", ["title", "sub", "list", "btns", "status"]),
      text("title", this.t("rates_title")),
      text("sub", this.t("rates_sub"), "caption"),
      { id: "list", component: "List", children: { componentId: "r_row", path: "/rates" } },
      row("r_row", ["r_lab", "r_val"], { align: "center" }),
      col("r_lab", ["r_name", "r_unit"], { weight: 3 }),
      text("r_name", { path: "label" }),
      text("r_unit", { path: "unit" }, "caption"),
      { id: "r_val", component: "TextField", label: "₹ / %", value: { path: "value" }, variant: "number", weight: 2, checks: [{ condition: { call: "numeric", args: { value: { path: "value" }, min: 0 } }, message: "≥ 0" }] },
      row("btns", ["b_save", "b_csv", "b_reset"]),
      ...button("b_save", this.t("save"), "saveRates", {}, "primary"),
      ...button("b_csv", "CSV ⬇", "exportCsv"),
      ...button("b_reset", this.t("reset"), "resetRates", {}, "borderless"),
      text("status", { path: "/status" }, "caption"),
    ], { rates, status: "" });
  }

  settingsSurface() {
    const id = this.sid("settings");
    const b = this.business();
    return create(id, [
      col("root", ["title", "f_biz", "f_wa", "f_city", "b_save", "status"]),
      text("title", this.t("settings_title")),
      { id: "f_biz", component: "TextField", label: this.t("biz"), value: { path: "/biz/name" } },
      { id: "f_wa", component: "TextField", label: this.t("biz_wa"), value: { path: "/biz/wa" }, placeholder: "+91…",
        checks: [{ condition: { call: "regex", args: { value: { path: "/biz/wa" }, pattern: "^$|^\\+?[0-9 ]{8,16}$" } }, message: "+91 98xxxxxxxx" }] },
      { id: "f_city", component: "TextField", label: this.t("biz_city"), value: { path: "/biz/city" } },
      ...button("b_save", this.t("save"), "saveBusiness", {}, "primary"),
      text("status", { path: "/status" }, "caption"),
    ], { biz: b, status: "" });
  }

  // ---------- actions ----------
  /** @param msg renderer->agent message  @param meta transport metadata {version, surfaces:{id: dataModel}} */
  handle(msg, meta) {
    const a = msg.action;
    if (!a) return [];
    const dm = meta?.surfaces?.[a.surfaceId] || {};
    switch (a.name) {
      case "choose":
        return this.swap([this.configSurface(a.context.product === "wardrobe" ? "wardrobe" : "kitchen")]);
      case "restart":
        return this.swap([this.startSurface()]);
      case "recalculate":
        if (!dm.product) return [];
        return [update(a.surfaceId, "/quote", this.priced(dm.product, dm.cfg))];
      case "share":
      case "print": {
        if (!dm.product) return [];
        const rec = this.saveQuote(dm);
        const out = [update(a.surfaceId, "/quote", this.priced(dm.product, dm.cfg))];
        if (a.name === "share") out.push(callFn("openWhatsApp", { url: this.whatsappUrl(rec) }));
        else out.push(callFn("printQuote", { quote: this.printable(rec) }));
        return out;
      }
      case "openSaved": {
        const q = this.store.get("quotes", []).find((x) => x.id === a.context.id);
        return q ? this.swap([this.configSurface(q.product, q)]) : [];
      }
      case "deleteSaved": {
        this.store.set("quotes", this.store.get("quotes", []).filter((x) => x.id !== a.context.id));
        return this.swap([this.savedSurface()]);
      }
      case "saveRates": {
        const vals = Object.fromEntries((dm.rates || []).map((x) => [x.key, Number(x.value)]));
        const bad = Object.entries(vals).filter(([, v]) => !Number.isFinite(v) || v < 0).map(([k]) => k);
        if (bad.length) return [update(a.surfaceId, "/status", `⚠ ${bad.join(", ")}`)];
        this.store.set("rates", this.rates().map((x) => ({ key: x.key, value: vals[x.key] ?? x.value })));
        return [update(a.surfaceId, "/status", this.t("saved_ok"))];
      }
      case "resetRates":
        this.store.set("rates", null);
        return this.swap([this.ratesSurface()]);
      case "exportCsv":
        return [callFn("downloadFile", { name: "rate-sheet.csv", text: ratesToCsv(this.rates()) })];
      case "saveBusiness": {
        const b = dm.biz || {};
        this.store.set("business", { name: String(b.name || "").slice(0, 80), wa: String(b.wa || "").replace(/[^0-9+]/g, ""), city: String(b.city || "").slice(0, 60) });
        return [update(a.surfaceId, "/status", this.t("saved_ok"))];
      }
      default:
        return [];
    }
  }

  /** CSV import comes from the host (file picker), not from a component. */
  importCsv(textIn) {
    const res = ratesFromCsv(textIn, this.rates());
    if (!res.errors.length) this.store.set("rates", res.rates.map((x) => ({ key: x.key, value: x.value })));
    return { ...res, msgs: res.errors.length ? [] : this.swap([this.ratesSurface()]) };
  }

  saveQuote(dm) {
    const product = dm.product === "wardrobe" ? "wardrobe" : "kitchen";
    const cfg = product === "kitchen" ? cleanKitchen(dm.cfg) : { ...cleanWardrobe(dm.cfg), doors: [first(dm.cfg?.doors) === "sliding" ? "sliding" : "hinged"] };
    const fixArr = (o) => (product === "kitchen" ? { ...o, layout: [o.layout], material: [o.material], finish: [o.finish], top: [o.top] } : { ...o, material: [o.material], finish: [o.finish] });
    const now = this.now();
    const ymd = now.toISOString().slice(2, 10).replace(/-/g, "");
    const rec = {
      id: `Q-${ymd}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      product,
      cfg: fixArr(cfg),
      customer: { name: String(dm.customer?.name || "").slice(0, 80), phone: String(dm.customer?.phone || "").replace(/\D/g, "").slice(0, 10), area: String(dm.customer?.area || "").slice(0, 80) },
      quote: quote(product, dm.cfg, this.rates()),
      when: now.toISOString(),
      lang: this.lang,
    };
    this.store.set("quotes", [rec, ...this.store.get("quotes", [])].slice(0, 200));
    return rec;
  }

  describe(rec) {
    const c = rec.cfg;
    const pick = (k) => this.t(first(c[k]));
    if (rec.product === "kitchen") {
      const extras = [c.wall && this.t("wall"), c.loft && this.t("loft"), c.softclose && this.t("softclose"), ...(c.addons || []).map((a) => this.t(a))].filter(Boolean);
      return [`${pick("layout")}, ${c.length} rft`, pick("material"), pick("finish"), `${this.t("top")}: ${pick("top")}`, ...extras].join(" · ");
    }
    const extras = [c.loft && this.t("loft"), c.mirror && this.t("mirror"), c.drawers && `${this.t("drawers")}: ${c.drawers}`].filter(Boolean);
    return [`${c.width} ft`, pick("doors"), pick("material"), pick("finish"), ...extras].join(" · ");
  }

  printable(rec) {
    const p = this.priced(rec.product, rec.cfg);
    const b = this.business();
    return {
      id: rec.id, when: rec.when, business: b, product: this.t(rec.product), summary: this.describe(rec), customer: rec.customer,
      lines: p.lines.map((l) => ({ label: l.label, amount: inr(l.amount) })),
      subtotal: inr(p.subtotal), install: inr(p.install), gst: inr(p.gst), total: inr(p.total),
      labels: { subtotal: this.t("subtotal"), install: this.t("install"), gst: this.t("gst"), total: this.t("total").replace(/\*/g, ""), disclaimer: this.t("disclaimer"), sample: this.t("sample"), quote: this.t("quote_no") },
    };
  }

  whatsappUrl(rec) {
    const p = this.printable(rec);
    const lines = [
      `*${p.business.name || "Estimate"}*: ${p.labels.quote} ${rec.id}`,
      `${p.product}: ${p.summary}`,
      "",
      ...p.lines.map((l) => `• ${l.label}: ${l.amount}`),
      `${p.labels.subtotal}: ${p.subtotal}`,
      `${p.labels.install}: ${p.install}`,
      `${p.labels.gst}: ${p.gst}`,
      `*${p.labels.total}: ${p.total}*`,
      "",
      `${rec.customer.name} · ${rec.customer.phone}${rec.customer.area ? " · " + rec.customer.area : ""}`,
      `_${p.labels.disclaimer}_`,
      `_${p.labels.sample}_`,
    ];
    const to = (p.business.wa || "").replace(/\D/g, "");
    return `https://wa.me/${to}?text=${encodeURIComponent(lines.join("\n"))}`;
  }
}

function first(v) {
  return Array.isArray(v) ? v[0] : v;
}
export function inr(n) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
}
function unitShort(u, lang) {
  return u === "rft" ? (lang === "te" ? "అ." : "rft") : u === "ftw" ? (lang === "te" ? "అ." : "ft") : "";
}
function unitLong(u, lang) {
  return (UNITS[u] && (UNITS[u][lang] || UNITS[u].en)) || u;
}
function defaultsKitchen() {
  return { layout: ["lshape"], length: 12, material: ["bwp"], finish: ["laminate"], top: ["granite"], wall: true, loft: false, softclose: true, addons: [] };
}
function defaultsWardrobe() {
  return { width: 6, doors: ["hinged"], material: ["bwp"], finish: ["laminate"], drawers: 2, loft: true, mirror: false };
}
export const DEFAULTS = { kitchen: defaultsKitchen, wardrobe: defaultsWardrobe };
