// Scam SOS agent: turns taps into A2UI v1.0 screens. Rule-based (no AI, no server).
// It only states facts from facts.js, each with a "Source" button. Free text never becomes a fact.
import { FACTS, SOURCES, LINKS, CHECKED } from "./facts.js";
import { t } from "./i18n.js";

export const CATALOG = "https://sharmaga4u-debug.github.io/personlawork/demos/scam-sos/catalog.json"; // basic catalog + 2 host functions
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
const col = (id, children, extra = {}) => ({ id, component: "Column", children, ...extra });
const row = (id, children, extra = {}) => ({ id, component: "Row", children, ...extra });
const card = (id, child) => ({ id, component: "Card", child });
const btn = (id, label, action, variant = "default") => [text(`${id}_l`, label), { id, component: "Button", child: `${id}_l`, variant, action }];
const event = (name, context = {}) => ({ event: { name, context } });
const open = (url) => ({ functionCall: { call: "openUrl", args: { url } } }); // runs on the device, on the user's tap

/** Which facts to show for each situation, in order, and the buttons under each. */
export const PLANS = {
  money: [["lost_money_report", ["call", "ncrp"]], ["bank_24x7"], ["shared_credentials"], ["three_days"], ["ten_days"]],
  arrest: [["no_video_arrest", ["call"]], ["lost_money_report", ["ncrp"]]],
  shared: [["shared_credentials"], ["bank_24x7"], ["lost_money_report", ["call", "ncrp"]]],
  message: [["chakshu", ["chakshu"]], ["lost_money_report", ["call"]]],
};
const KINDS = Object.keys(PLANS);
const ICON = { money: "payment", arrest: "warning", shared: "lock", message: "mail" };

export class SosAgent {
  /** @param {{store:{get:(k:string,d:any)=>any,set:(k:string,v:any)=>void}, lang?:string, now?:()=>Date}} o */
  constructor(o) {
    this.store = o.store;
    this.lang = o.lang || "en";
    this.now = o.now || (() => new Date());
    this.n = 0;
    this.current = [];
    this.lastKind = null;
  }
  t(k) {
    return t(this.lang, k).replace("${checked}", CHECKED);
  }
  fact(id) {
    return FACTS[id][this.lang] || FACTS[id].en;
  }
  sid(kind) {
    return `${kind}_${++this.n}`;
  }
  swap(msgs) {
    const out = this.current.map(remove);
    this.current = msgs.filter((m) => m.createSurface).map((m) => m.createSurface.surfaceId);
    return [...out, ...msgs];
  }
  open(view) {
    if (view === "notes") return this.swap([this.notesSurface()]);
    if (view === "sources") return this.swap([this.allSourcesSurface()]);
    return this.swap([this.homeSurface()]);
  }

  homeSurface() {
    const id = this.sid("home");
    const pick = (k) => [
      { id: `${k}_ic`, component: "Icon", name: ICON[k] },
      col(`${k}_tx`, [`${k}_h`, `${k}_s`], { weight: 1 }),
      text(`${k}_h`, `**${this.t(`k_${k}`)}**`),
      text(`${k}_s`, this.t(`k_${k}_s`), "caption"),
      row(`${k}_row`, [`${k}_ic`, `${k}_tx`], { align: "center" }),
      { id: `pick_${k}`, component: "Button", child: `${k}_row`, variant: k === "money" || k === "arrest" ? "primary" : "default", action: event("situation", { kind: k }) },
    ];
    return create(id, [
      col("root", ["title", "sub", "picks", "foot"]),
      text("title", this.t("home_title")),
      text("sub", this.t("home_sub"), "caption"),
      col("picks", KINDS.map((k) => `pick_${k}`)),
      ...KINDS.flatMap(pick),
      text("foot", this.t("not_advice"), "caption"),
    ]);
  }

  situationSurface(kind) {
    const id = this.sid(kind);
    const plan = PLANS[kind];
    const comps = [];
    const stepIds = plan.map(([fid, buttons = []], i) => {
      const p = `s${i}`;
      const kids = [`${p}_n`, `${p}_t`, `${p}_b`];
      comps.push(
        card(p, `${p}_c`),
        col(`${p}_c`, kids),
        text(`${p}_n`, `${this.t("step")} ${i + 1}`, "caption"),
        text(`${p}_t`, this.fact(fid)),
        row(`${p}_b`, [...buttons.map((b) => `${p}_${b}`), `${p}_src`], { align: "center" }),
        ...buttons.flatMap((b) =>
          b === "call" ? btn(`${p}_call`, this.t("call1930"), open(LINKS.call1930), "primary")
          : b === "ncrp" ? btn(`${p}_ncrp`, this.t("open_ncrp"), open(LINKS.ncrp))
          : btn(`${p}_chakshu`, this.t("open_chakshu"), open(LINKS.chakshu), "primary")),
        ...btn(`${p}_src`, this.t("source"), event("showSource", { fact: fid }), "borderless"),
      );
      return p;
    });
    const tail = kind === "message" ? [] : ["keep"];
    return create(id, [
      col("root", ["head", "title", ...stepIds, ...tail, "b_notes", "foot"]),
      ...btn("head", this.t("back"), event("home"), "borderless"),
      text("title", `## ${this.t(`k_${kind}`)}`),
      ...comps,
      card("keep", "keep_c"),
      col("keep_c", ["keep_h", "keep_l", "keep_n"]),
      text("keep_h", this.t("keep_ready")),
      text("keep_l", this.t("keep_list")),
      text("keep_n", this.t("keep_note"), "caption"),
      ...btn("b_notes", this.t("write_down"), event("notes", { kind })),
      text("foot", this.t("not_advice"), "caption"),
    ].filter((c) => tail.length || !c.id.startsWith("keep")));
  }

  sourceSurface(fid) {
    const id = this.sid("src");
    const f = FACTS[fid];
    const comps = [];
    const ids = f.quotes.map((q, i) => {
      const s = SOURCES[q.src];
      comps.push(
        card(`q${i}`, `q${i}_c`),
        col(`q${i}_c`, [`q${i}_p`, `q${i}_t`, `q${i}_o`]),
        text(`q${i}_p`, `**${s.publisher}**`),
        text(`q${i}_t`, `“${q.text}”`),
        ...btn(`q${i}_o`, this.t("src_open"), open(s.url), "borderless"),
      );
      return `q${i}`;
    });
    return create(id, [
      col("root", ["head", "title", "fact", "lead", ...ids, "checked"]),
      ...btn("head", this.t("back"), event("back"), "borderless"),
      text("title", this.t("src_title")),
      text("fact", `**${this.fact(fid)}**`),
      text("lead", this.t("src_quote"), "caption"),
      ...comps,
      text("checked", this.t("src_checked"), "caption"),
    ]);
  }

  allSourcesSurface() {
    const id = this.sid("sources");
    const facts = Object.keys(FACTS).map((fid) => ({
      fid,
      fact: this.fact(fid),
      from: [...new Set(FACTS[fid].quotes.map((q) => SOURCES[q.src].publisher))].join(" · "),
    }));
    return create(id, [
      col("root", ["title", "sub", "list", "checked"]),
      text("title", this.t("all_title")),
      text("sub", this.t("all_sub"), "caption"),
      { id: "list", component: "List", children: { componentId: "f", path: "/facts" } },
      card("f", "f_c"),
      col("f_c", ["f_t", "f_s", "f_b"]),
      text("f_t", { path: "fact" }),
      text("f_s", { path: "from" }, "caption"),
      ...btn("f_b", this.t("source"), event("showSource", { fact: { path: "fid" } }), "borderless"),
      text("checked", this.t("src_checked"), "caption"),
    ], { facts });
  }

  notesSurface(kind) {
    const id = this.sid("notes");
    const saved = this.store.get("notes", {});
    const n = { kind: [], when: "", amount: "", ref: "", who: "", bank: "", story: "", complaint: "", ...saved };
    if (kind && KINDS.includes(kind) && !n.kind.length) n.kind = [kind];
    const f = (cid, key, extra = {}) => ({ id: cid, component: "TextField", label: this.t(`n_${key}`), value: { path: `/n/${key}` }, ...extra });
    return create(id, [
      col("root", ["title", "sub", "c", "btns", "status"]),
      text("title", this.t("notes_title")),
      text("sub", this.t("notes_sub"), "caption"),
      card("c", "form"),
      col("form", ["n_kind", "n_when", "n_amount", "n_ref", "n_who", "n_bank", "n_story", "n_complaint"]),
      { id: "n_kind", component: "ChoicePicker", label: this.t("n_kind"), variant: "mutuallyExclusive", displayStyle: "checkbox",
        options: KINDS.map((k) => ({ label: this.t(`k_${k}`), value: k })), value: { path: "/n/kind" } },
      { id: "n_when", component: "DateTimeInput", label: this.t("n_when"), enableDate: true, enableTime: true, value: { path: "/n/when" } },
      f("n_amount", "amount", { variant: "number", checks: [{ condition: { call: "regex", args: { value: { path: "/n/amount" }, pattern: "^$|^[0-9]+(\\.[0-9]{1,2})?$" } }, message: this.t("amount_bad") }] }),
      f("n_ref", "ref"),
      f("n_who", "who"),
      f("n_bank", "bank"),
      f("n_story", "story", { variant: "longText" }),
      f("n_complaint", "complaint"),
      row("btns", ["b_save", "b_file", "b_share", "b_clear"], { align: "center" }),
      ...btn("b_save", this.t("save"), event("saveNotes"), "primary"),
      ...btn("b_file", this.t("download"), event("downloadNotes")),
      ...btn("b_share", this.t("share"), event("shareNotes")),
      ...btn("b_clear", this.t("clear"), event("clearNotes"), "borderless"),
      text("status", { path: "/status" }, "caption"),
    ], { n, status: "" }, true);
  }

  /** @param msg renderer->agent message  @param meta transport metadata {version, surfaces:{id: dataModel}} */
  handle(msg, meta) {
    const a = msg.action;
    if (!a) return [];
    const dm = meta?.surfaces?.[a.surfaceId] || {};
    const ctx = a.context || {};
    switch (a.name) {
      case "situation":
        if (!KINDS.includes(ctx.kind)) return [];
        this.lastKind = ctx.kind;
        return this.swap([this.situationSurface(ctx.kind)]);
      case "home":
        this.lastKind = null;
        return this.swap([this.homeSurface()]);
      case "showSource":
        if (!FACTS[ctx.fact]) return [];
        this.srcFrom = a.surfaceId.startsWith("sources") ? null : this.lastKind;
        return this.swap([this.sourceSurface(ctx.fact)]);
      case "back":
        return this.swap([this.srcFrom ? this.situationSurface(this.srcFrom) : this.allSourcesSurface()]);
      case "notes":
        return this.swap([this.notesSurface(ctx.kind)]);
      case "saveNotes": {
        const n = cleanNotes(dm.n);
        if (!n) return [update(a.surfaceId, "/status", `⚠ ${this.t("amount_bad")}`)];
        this.store.set("notes", n);
        return [update(a.surfaceId, "/status", this.t("saved_ok"))];
      }
      case "downloadNotes":
      case "shareNotes": {
        const n = cleanNotes(dm.n);
        if (!n) return [update(a.surfaceId, "/status", `⚠ ${this.t("amount_bad")}`)];
        this.store.set("notes", n);
        const body = this.notesText(n);
        return a.name === "downloadNotes"
          ? [callFn("downloadFile", { name: `scam-notes-${this.now().toISOString().slice(0, 10)}.txt`, text: body })]
          : [callFn("shareText", { title: this.t("note_head"), text: body })];
      }
      case "clearNotes":
        this.store.set("notes", null);
        return this.swap([this.notesSurface()]).map((m) => (m.createSurface ? (m.createSurface.dataModel.status = this.t("cleared"), m) : m));
      default:
        return [];
    }
  }

  notesText(n) {
    const line = (k, v) => (v ? `${this.t(`n_${k}`)}: ${v}` : null);
    return [
      `${this.t("note_head")} (${this.now().toLocaleString("en-IN")})`,
      line("kind", n.kind[0] ? this.t(`k_${n.kind[0]}`) : ""),
      line("when", n.when.replace("T", " ")),
      line("amount", n.amount ? `₹${n.amount}` : ""),
      line("ref", n.ref), line("who", n.who), line("bank", n.bank), line("story", n.story), line("complaint", n.complaint),
      "",
      "1930 · cybercrime.gov.in",
    ].filter((x) => x !== null).join("\n");
  }
}

/** Never trust the screen: trim, cap lengths, keep only known keys. Returns null if the amount is not a number. */
export function cleanNotes(n = {}) {
  const s = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, max);
  const amount = s(n.amount, 15);
  if (amount && !/^[0-9]+(\.[0-9]{1,2})?$/.test(amount)) return null;
  const kind = Array.isArray(n.kind) && KINDS.includes(n.kind[0]) ? [n.kind[0]] : [];
  const when = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?/.test(n.when || "") ? s(n.when, 16) : "";
  return { kind, when, amount, ref: s(n.ref, 60), who: s(n.who, 120), bank: s(n.bank, 60), story: s(n.story, 2000), complaint: s(n.complaint, 60) };
}
