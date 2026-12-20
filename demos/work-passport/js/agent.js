// Work Passport agent: turns taps into A2UI v1.0 screens. Rule-based (no AI, no server).
// Signing and checking happen in passport.js on this device. handle() is async because WebCrypto is.
import { SKILLS, cleanCard, signCard, verifyToken, extractToken, newKey, fingerprint } from "./passport.js";
import { t } from "./i18n.js";

export const CATALOG = "https://sharmaga4u-debug.github.io/personlawork/demos/work-passport/catalog.json"; // basic catalog + 2 host functions
export const DEMO_URL = "https://sharmaga4u-debug.github.io/personlawork/demos/work-passport/";
const V = "v1.0";

const create = (surfaceId, components, dataModel, sendDataModel = false) => ({
  version: V,
  createSurface: { surfaceId, catalogId: CATALOG, sendDataModel, components, ...(dataModel ? { dataModel } : {}) },
});
const update = (surfaceId, path, value) => ({ version: V, updateDataModel: { surfaceId, path, value } });
const remove = (surfaceId) => ({ version: V, deleteSurface: { surfaceId } });
const callFn = (call, args) => ({
  version: V,
  callRendererFunction: { functionCallId: `fc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, callFunction: { call, catalogId: CATALOG, args } },
});
const text = (id, value, variant) => ({ id, component: "Text", text: value, ...(variant ? { variant } : {}) });
const fmt = (id, value, variant) => text(id, { call: "formatString", args: { value } }, variant);
const col = (id, children, extra = {}) => ({ id, component: "Column", children, ...extra });
const row = (id, children, extra = {}) => ({ id, component: "Row", children, ...extra });
const card = (id, child) => ({ id, component: "Card", child });
const btn = (id, label, name, context = {}, variant = "default", checks) => [
  text(`${id}_l`, label),
  { id, component: "Button", child: `${id}_l`, variant, action: { event: { name, context } }, ...(checks ? { checks } : {}) },
];
const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
const MAX_CARDS = 30;

export class PassportAgent {
  /** @param {{store:{get:Function,set:Function}, lang?:string, now?:()=>Date, baseUrl?:string}} o */
  constructor(o) {
    this.store = o.store;
    this.lang = o.lang || "en";
    this.now = o.now || (() => new Date());
    this.baseUrl = o.baseUrl || DEMO_URL;
    this.n = 0;
    this.current = [];
  }
  t(k, vars = {}) {
    return Object.entries(vars).reduce((s, [k2, v]) => s.replaceAll("${" + k2 + "}", v), t(this.lang, k));
  }
  skill(s) {
    return this.t(`s_${s}`);
  }
  sid(kind) {
    return `${kind}_${++this.n}`;
  }
  swap(msgs) {
    const out = this.current.map(remove);
    this.current = msgs.filter((m) => m.createSurface).map((m) => m.createSurface.surfaceId);
    return [...out, ...msgs];
  }
  async key() {
    let k = this.store.get("key", null);
    if (!k) {
      k = await newKey();
      this.store.set("key", k);
    }
    return k;
  }
  async open(view, tokens) {
    if (view === "give") return this.swap([this.giveSurface()]);
    if (view === "check") return this.swap([await this.checkSurface(tokens)]);
    if (view === "me") return this.swap([await this.meSurface()]);
    return this.swap([await this.passportSurface()]);
  }

  /** Card rows for display, verified again every time (never trust stored copies). */
  async rows(tokens) {
    const mine = this.store.get("key", null)?.pub;
    const out = [];
    for (const tok of tokens) {
      const r = await verifyToken(tok);
      const c = r.card || {};
      out.push({
        token: tok,
        ok: r.ok,
        status: r.ok ? this.t("ok_title") : this.t(r.reason === "signature" ? "bad_signature" : r.reason === "version" ? "bad_version" : "bad_format"),
        title: r.card ? `**${String(c.worker || "-")}** · ${this.skill(c.skill) || "-"}` : "",
        work: r.card ? String(c.work || "") : "",
        meta: r.card ? `${c.date || ""} · ${typeof c.rating === "number" ? stars(Math.min(5, Math.max(0, c.rating))) : ""}${c.town ? ` · ${c.town}` : ""}` : "",
        note: r.card && c.note ? `“${c.note}”` : "",
        signer: r.ok ? `${this.t("by")} ${c.issuer} · ${this.t("key")} ${r.fp}` : "",
        detail: r.ok ? `${this.t("ok_body", { fp: r.fp })}\n${this.t("honest", { issuer: c.issuer })}${c.pub === mine ? `\n${this.t("own_key")}` : ""}` : "",
        pub: r.ok ? c.pub : "",
        rating: r.ok ? c.rating : 0,
      });
    }
    return out;
  }

  cardComponents(prefix, withRemove) {
    const p = prefix;
    return [
      card(p, `${p}_c`),
      col(`${p}_c`, [`${p}_st`, `${p}_t`, `${p}_w`, `${p}_m`, `${p}_n`, `${p}_s`, ...(withRemove ? [`${p}_rm`] : [])]),
      text(`${p}_st`, { path: "status" }, "caption"),
      text(`${p}_t`, { path: "title" }),
      text(`${p}_w`, { path: "work" }),
      text(`${p}_m`, { path: "meta" }, "caption"),
      text(`${p}_n`, { path: "note" }),
      text(`${p}_s`, { path: "signer" }, "caption"),
      ...(withRemove ? btn(`${p}_rm`, this.t("remove"), "removeCard", { token: { path: "token" } }, "borderless") : []),
    ];
  }

  async passportSurface() {
    const id = this.sid("passport");
    const rows = (await this.rows(this.store.get("cards", []))).filter((r) => r.ok);
    const signers = new Set(rows.map((r) => r.pub)).size;
    const avg = rows.length ? (rows.reduce((a, r) => a + r.rating, 0) / rows.length).toFixed(1) : "0";
    return create(id, [
      col("root", ["title", "sub", "summary", rows.length ? "list" : "empty", "c_add", "b_share", "foot"]),
      text("title", this.t("pp_title")),
      text("sub", this.t("pp_sub"), "caption"),
      text("summary", rows.length ? this.t("pp_summary", { count: rows.length, avg, signers }) : " "),
      text("empty", this.t("pp_empty")),
      { id: "list", component: "List", children: { componentId: "pc", path: "/cards" } },
      ...this.cardComponents("pc", true),
      card("c_add", "add"),
      col("add", ["f_paste", "b_add", "status"]),
      { id: "f_paste", component: "TextField", label: this.t("paste_label"), variant: "longText", value: { path: "/paste" } },
      ...btn("b_add", this.t("add"), "addCard", {}, "primary", [{ condition: { call: "required", args: { value: { path: "/paste" } } }, message: this.t("nothing_found") }]),
      text("status", { path: "/status" }, "caption"),
      ...btn("b_share", this.t("share_pp"), "sharePassport", {}, rows.length ? "primary" : "default", [{ condition: { path: "/hasCards" }, message: this.t("pp_empty") }]),
      text("foot", this.t("demo_note"), "caption"),
    ], { cards: rows, hasCards: rows.length > 0, paste: "", status: "" }, true);
  }

  giveSurface(prefill = {}) {
    const id = this.sid("give");
    const me = this.store.get("me", {});
    const today = this.now().toISOString().slice(0, 10);
    const req = (path, key) => ({ condition: { call: "required", args: { value: { path } } }, message: this.t(key) });
    const checks = [req("/f/worker", "worker_req"), req("/f/skill", "skill_req"), req("/f/work", "work_req"), req("/f/date", "date_bad"), req("/f/rating", "rating_bad"), req("/f/issuer", "issuer_req")];
    const field = (cid, key, extra = {}) => ({ id: cid, component: "TextField", label: this.t(key), value: { path: `/f/${key}` }, ...extra });
    return create(id, [
      col("root", ["title", "sub", "c", "b_sign", "status", "foot"]),
      text("title", this.t("give_title")),
      text("sub", this.t("give_sub"), "caption"),
      card("c", "form"),
      col("form", ["f_worker", "f_skill", "f_work", "f_town", "f_date", "f_rating", "f_note", "f_issuer"]),
      field("f_worker", "worker", { checks: [checks[0]] }),
      { id: "f_skill", component: "ChoicePicker", label: this.t("skill"), variant: "mutuallyExclusive", displayStyle: "chips", options: SKILLS.map((s) => ({ label: this.skill(s), value: s })), value: { path: "/f/skill" } },
      field("f_work", "work", { checks: [checks[2]] }),
      field("f_town", "town"),
      { id: "f_date", component: "DateTimeInput", label: this.t("date"), enableDate: true, max: today, value: { path: "/f/date" } },
      { id: "f_rating", component: "ChoicePicker", label: this.t("rating"), variant: "mutuallyExclusive", displayStyle: "chips", options: [5, 4, 3, 2, 1].map((n) => ({ label: stars(n), value: String(n) })), value: { path: "/f/rating" } },
      field("f_note", "note", { variant: "longText" }),
      field("f_issuer", "issuer", { checks: [checks[5]] }),
      ...btn("b_sign", this.t("sign"), "signCard", {}, "primary", checks),
      text("status", { path: "/status" }, "caption"),
      text("foot", this.t("demo_note"), "caption"),
    ], { f: { worker: prefill.worker || "", skill: [], work: "", town: me.town || "", date: today, rating: [], note: "", issuer: me.name || "" }, status: "" }, true);
  }

  async signedSurface(token) {
    const id = this.sid("signed");
    const [r] = await this.rows([token]);
    return create(id, [
      col("root", ["title", "sub", "one", "btns"]),
      text("title", this.t("signed_title")),
      text("sub", this.t("signed_sub"), "caption"),
      { id: "one", component: "List", children: { componentId: "sc", path: "/cards" } },
      ...this.cardComponents("sc", false),
      row("btns", ["b_wa", "b_copy", "b_again"], { align: "center" }),
      ...btn("b_wa", this.t("send_wa"), "sendCard", { token }, "primary"),
      ...btn("b_copy", this.t("copy"), "copyCard", { token }),
      ...btn("b_again", this.t("give_another"), "giveAnother", {}, "borderless"),
    ], { cards: [r] });
  }

  async checkSurface(tokens = []) {
    const id = this.sid("check");
    const rows = await this.rows(tokens);
    return create(id, [
      col("root", ["title", "sub", "c", "list"]),
      text("title", this.t("check_title")),
      text("sub", this.t("check_sub"), "caption"),
      card("c", "in"),
      col("in", ["f_paste", "b_check", "status"]),
      { id: "f_paste", component: "TextField", label: this.t("paste_label"), variant: "longText", value: { path: "/paste" } },
      ...btn("b_check", this.t("check_btn"), "check", {}, "primary", [{ condition: { call: "required", args: { value: { path: "/paste" } } }, message: this.t("nothing_found") }]),
      text("status", { path: "/status" }, "caption"),
      { id: "list", component: "List", children: { componentId: "cc", path: "/cards" } },
      card("cc", "cc_c"),
      col("cc_c", ["cc_st", "cc_t", "cc_w", "cc_m", "cc_n", "cc_d", "cc_add"]),
      text("cc_st", { path: "status" }),
      text("cc_t", { path: "title" }),
      text("cc_w", { path: "work" }),
      text("cc_m", { path: "meta" }, "caption"),
      text("cc_n", { path: "note" }),
      text("cc_d", { path: "detail" }, "caption"),
      ...btn("cc_add", this.t("add"), "addChecked", { token: { path: "token" } }, "default", [{ condition: { path: "ok" }, message: this.t("not_valid_add") }]),
    ], { cards: rows, paste: "", status: "" }, true);
  }

  async meSurface() {
    const id = this.sid("me");
    const k = this.store.get("key", null);
    const me = this.store.get("me", {});
    return create(id, [
      col("root", ["title", "sub", "c", "c_key", "foot"]),
      text("title", this.t("me_title")),
      text("sub", this.t("me_sub"), "caption"),
      card("c", "form"),
      col("form", ["f_name", "f_town", "b_save", "status"]),
      { id: "f_name", component: "TextField", label: this.t("me_name"), value: { path: "/me/name" } },
      { id: "f_town", component: "TextField", label: this.t("town"), value: { path: "/me/town" } },
      ...btn("b_save", this.t("save"), "saveMe", {}, "primary"),
      text("status", { path: "/status" }, "caption"),
      card("c_key", "keycol"),
      col("keycol", ["k_l", "k_v", "k_new"]),
      text("k_l", this.t("me_key"), "caption"),
      fmt("k_v", "**${/fp}**"),
      { id: "k_new", component: "Modal", trigger: "k_new_btn", content: "k_box" },
      ...btn("k_new_btn", this.t("new_key"), "askNewKey", {}, "borderless"),
      col("k_box", ["k_q", "k_ok"]),
      text("k_q", this.t("new_key_q")),
      ...btn("k_ok", this.t("new_key"), "newKey", {}, "primary"),
      text("foot", this.t("demo_note"), "caption"),
    ], { me: { name: me.name || "", town: me.town || "" }, fp: k ? await fingerprint(k.pub) : this.t("no_key"), status: "" }, true);
  }

  // ---------- actions ----------
  async handle(msg, meta) {
    const a = msg.action;
    if (!a) return [];
    const dm = meta?.surfaces?.[a.surfaceId] || {};
    const ctx = a.context || {};
    switch (a.name) {
      case "signCard": {
        const res = cleanCard({ ...dm.f, rating: Array.isArray(dm.f?.rating) ? dm.f.rating[0] : dm.f?.rating }, this.now());
        if (res.errors) return [update(a.surfaceId, "/status", res.errors.map((k) => this.t(k)).join(" · "))];
        const token = await signCard(res.card, await this.key());
        this.store.set("given", [{ token, when: this.now().toISOString() }, ...this.store.get("given", [])].slice(0, 200));
        if (!this.store.get("me", {}).name) this.store.set("me", { ...this.store.get("me", {}), name: res.card.issuer });
        return this.swap([await this.signedSurface(token)]);
      }
      case "sendCard":
        return extractToken(ctx.token) ? [callFn("openWhatsApp", { url: `https://wa.me/?text=${encodeURIComponent(`${this.t("wa_card")}\n${this.link([ctx.token])}`)}` })] : [];
      case "copyCard":
        return extractToken(ctx.token) ? [callFn("shareText", { title: "Work card", text: `${this.t("wa_card")}\n${this.link([ctx.token])}` })] : [];
      case "giveAnother":
        return this.swap([this.giveSurface()]);
      case "addCard":
      case "addChecked": {
        const tokens = a.name === "addChecked" ? [ctx.token] : findTokens(dm.paste);
        if (!tokens.length || !tokens[0]) return [update(a.surfaceId, "/status", this.t("nothing_found"))];
        const have = this.store.get("cards", []);
        let added = 0;
        let invalid = 0;
        for (const tok of tokens) {
          if (have.includes(tok)) continue;
          if (!(await verifyToken(tok)).ok) {
            invalid++;
            continue;
          }
          have.push(tok);
          added++;
        }
        this.store.set("cards", have.slice(-MAX_CARDS));
        const note = added ? this.t("added") : invalid ? this.t("not_valid_add") : this.t("already");
        if (a.name === "addChecked") return [update(a.surfaceId, "/status", note)];
        const fresh = await this.passportSurface();
        fresh.createSurface.dataModel.status = note;
        return this.swap([fresh]);
      }
      case "removeCard":
        this.store.set("cards", this.store.get("cards", []).filter((x) => x !== ctx.token));
        return this.swap([await this.passportSurface()]);
      case "sharePassport": {
        const cards = this.store.get("cards", []);
        if (!cards.length) return [];
        return [callFn("openWhatsApp", { url: `https://wa.me/?text=${encodeURIComponent(`${this.t("wa_pp")}\n${this.link(cards)}`)}` })];
      }
      case "check": {
        const tokens = findTokens(dm.paste);
        if (!tokens.length) return [update(a.surfaceId, "/status", this.t("nothing_found"))];
        return [update(a.surfaceId, "/cards", await this.rows(tokens)), update(a.surfaceId, "/status", "")];
      }
      case "saveMe": {
        const s = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
        this.store.set("me", { name: s(dm.me?.name, 60), town: s(dm.me?.town, 60) });
        return [update(a.surfaceId, "/status", this.t("saved_ok"))];
      }
      case "newKey":
        this.store.set("key", await newKey());
        return this.swap([await this.meSurface()]);
      default:
        return [];
    }
  }

  link(tokens) {
    return `${this.baseUrl}#cards=${tokens.join("~")}`;
  }
}

/** All card tokens in pasted text (one card, a card link, or a passport link with many). */
export function findTokens(text) {
  const s = String(text ?? "");
  const m = s.match(/cards?=([A-Za-z0-9_.~-]+)/);
  const parts = m ? m[1].split("~") : [s];
  return [...new Set(parts.map(extractToken).filter(Boolean))].slice(0, MAX_CARDS);
}
