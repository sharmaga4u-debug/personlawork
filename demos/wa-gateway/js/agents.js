// Two small rule-based sample agents that speak A2UI v1.0. They know nothing about WhatsApp:
// the same messages are drawn by the web renderer and turned into WhatsApp messages by the gateway.
const CATALOG = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";
const V = "v1.0";
const create = (surfaceId, components, dataModel, sendDataModel = true) => ({ version: V, createSurface: { surfaceId, catalogId: CATALOG, sendDataModel, components, dataModel } });
const update = (surfaceId, path, value) => ({ version: V, updateDataModel: { surfaceId, path, value } });
const remove = (surfaceId) => ({ version: V, deleteSurface: { surfaceId } });
const text = (id, t, variant) => ({ id, component: "Text", text: t, ...(variant ? { variant } : {}) });
const button = (id, label, name, variant = "default", checks) => [
  text(`${id}_l`, label),
  { id, component: "Button", child: `${id}_l`, variant, action: { event: { name, context: {} } }, ...(checks ? { checks } : {}) },
];
const opts = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const inr = (n) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

const L = {
  en: {
    k_title: "## Kitchen estimate", k_sub: "SAMPLE rates for this demo. Final price after a site visit.",
    shape: "Kitchen shape", straight: "Straight", lshape: "L-shape", ushape: "U-shape", parallel: "Parallel",
    length: "Counter length (running feet)", top: "Countertop", none: "None", granite: "Granite", quartz: "Quartz",
    wall: "Wall cabinets too", name: "Your name", phone: "Mobile number (10 digits)", name_req: "Please enter your name.",
    phone_bad: "Mobile number must be 10 digits.", send: "Send quote", restart: "Start over", estimate: "Estimate",
    k_done: "## Quote sent to the dealer", k_done_sub: "They will call you to fix a site visit. Estimate only, sample rates.",
    c_title: "## Book a free demo class", c_sub: "Pick a subject, day and time.",
    course: "Subject", maths: "Maths", physics: "Physics", chem: "Chemistry", english: "Spoken English",
    day: "Day", slot: "Time", s4: "4 PM", s5: "5 PM", s6: "6 PM", s7: "7 PM",
    student: "Student name", parent: "Parent mobile (10 digits)", remind: "Remind me a day before", book: "Book demo",
    c_done: "## Demo booked", again: "Book another", cancel: "Cancel booking", c_cancel: "## Booking cancelled",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  },
  te: {
    k_title: "## కిచెన్ అంచనా", k_sub: "ఈ డెమోలో నమూనా రేట్లు. సైట్ చూసిన తర్వాతే తుది ధర.",
    shape: "కిచెన్ ఆకారం", straight: "నేరుగా", lshape: "L-ఆకారం", ushape: "U-ఆకారం", parallel: "ప్యారలల్",
    length: "కౌంటర్ పొడవు (రన్నింగ్ అడుగులు)", top: "కౌంటర్‌టాప్", none: "వద్దు", granite: "గ్రానైట్", quartz: "క్వార్ట్జ్",
    wall: "పై క్యాబినెట్లు కూడా", name: "మీ పేరు", phone: "మొబైల్ నంబర్ (10 అంకెలు)", name_req: "దయచేసి మీ పేరు రాయండి.",
    phone_bad: "మొబైల్ నంబర్ 10 అంకెలు ఉండాలి.", send: "కొటేషన్ పంపండి", restart: "మళ్ళీ మొదలు", estimate: "అంచనా",
    k_done: "## కొటేషన్ డీలర్‌కు పంపాం", k_done_sub: "సైట్ విజిట్ కోసం వారు మీకు ఫోన్ చేస్తారు. ఇది అంచనా మాత్రమే, నమూనా రేట్లు.",
    c_title: "## ఉచిత డెమో క్లాస్ బుక్ చేయండి", c_sub: "సబ్జెక్ట్, రోజు, సమయం ఎంచుకోండి.",
    course: "సబ్జెక్ట్", maths: "గణితం", physics: "భౌతిక శాస్త్రం", chem: "రసాయన శాస్త్రం", english: "స్పోకెన్ ఇంగ్లీష్",
    day: "రోజు", slot: "సమయం", s4: "సా. 4", s5: "సా. 5", s6: "సా. 6", s7: "రా. 7",
    student: "విద్యార్థి పేరు", parent: "తల్లిదండ్రుల మొబైల్ (10 అంకెలు)", remind: "ఒక రోజు ముందు గుర్తు చేయండి", book: "డెమో బుక్ చేయండి",
    c_done: "## డెమో బుక్ అయింది", again: "ఇంకొకటి బుక్ చేయండి", cancel: "బుకింగ్ రద్దు", c_cancel: "## బుకింగ్ రద్దు అయింది",
    days: ["సోమ", "మంగళ", "బుధ", "గురు", "శుక్ర", "శని"],
  },
};

// SAMPLE rates (INR per running foot / each), demo only.
const RATE = { base: 6500, wall: 4500, top: { none: 0, granite: 1800, quartz: 3500 }, corner: 6000, gst: 18 };
export function kitchenPrice(d) {
  const len = Math.min(30, Math.max(6, Math.round(Number(d.length) || 10)));
  const shape = (d.shape || [])[0] || "straight";
  const top = (d.top || [])[0] || "none";
  const corners = { lshape: 1, ushape: 2 }[shape] || 0;
  const sub = len * RATE.base + (d.wall ? len * RATE.wall : 0) + len * (RATE.top[top] ?? 0) + corners * RATE.corner;
  const total = Math.round(sub * (1 + RATE.gst / 100));
  return { sub, total, text: `**${inr(total)}** (incl. ${RATE.gst}% GST)` };
}

export class KitchenAgent {
  constructor(lang = "en") {
    this.t = L[lang] || L.en;
    this.n = 0;
    this.cur = null;
  }
  start() {
    return this.swap(this.form());
  }
  swap(m) {
    const out = this.cur ? [remove(this.cur)] : [];
    this.cur = m.createSurface.surfaceId;
    return [...out, m];
  }
  form() {
    const t = this.t;
    const checks = [
      { condition: { call: "required", args: { value: { path: "/name" } } }, message: t.name_req },
      { condition: { call: "regex", args: { value: { path: "/phone" }, pattern: "^[0-9]{10}$" } }, message: t.phone_bad },
    ];
    const data = { shape: [], length: 12, top: [], wall: true, name: "", phone: "" };
    data.price = kitchenPrice(data);
    return create(`kitchen_${++this.n}`, [
      { id: "root", component: "Column", children: ["title", "sub", "shape", "length", "top", "wall", "price", "name", "phone", "acts"] },
      text("title", t.k_title),
      text("sub", t.k_sub, "caption"),
      { id: "shape", component: "ChoicePicker", label: t.shape, displayStyle: "chips", options: opts([["straight", t.straight], ["lshape", t.lshape], ["ushape", t.ushape], ["parallel", t.parallel]]), value: { path: "/shape" } },
      { id: "length", component: "Slider", label: t.length, min: 6, max: 30, steps: 24, value: { path: "/length" } },
      { id: "top", component: "ChoicePicker", label: t.top, displayStyle: "chips", options: opts([["none", t.none], ["granite", t.granite], ["quartz", t.quartz]]), value: { path: "/top" } },
      { id: "wall", component: "CheckBox", label: t.wall, value: { path: "/wall" } },
      text("price", { call: "formatString", args: { value: `${t.estimate}: \${/price/text}` } }),
      { id: "name", component: "TextField", label: t.name, value: { path: "/name" }, checks: [checks[0]] },
      { id: "phone", component: "TextField", label: t.phone, value: { path: "/phone" }, checks: [checks[1]] },
      { id: "acts", component: "Row", children: ["send", "restart"] },
      ...button("send", t.send, "sendQuote", "primary", checks),
      ...button("restart", t.restart, "restart", "borderless"),
    ], data);
  }
  handle(msg, meta) {
    const a = msg.action;
    if (!a) return [];
    const d = meta?.surfaces?.[a.surfaceId] || {};
    if (a.name === "recalculate") return [update(a.surfaceId, "/price", kitchenPrice(d))];
    if (a.name === "restart") return this.swap(this.form());
    if (a.name === "sendQuote") {
      const p = kitchenPrice(d);
      return this.swap(create(`kitchen_done_${++this.n}`, [
        { id: "root", component: "Column", children: ["h", "total", "sub", "again"] },
        text("h", this.t.k_done),
        text("total", `${this.t.estimate}: ${p.text}`),
        text("sub", this.t.k_done_sub, "caption"),
        ...button("again", this.t.restart, "restart"),
      ], {}, false));
    }
    return [];
  }
}

export class CoachingAgent {
  constructor(lang = "en") {
    this.t = L[lang] || L.en;
    this.n = 0;
    this.cur = null;
  }
  start() {
    return this.swap(this.form());
  }
  swap(m) {
    const out = this.cur ? [remove(this.cur)] : [];
    this.cur = m.createSurface.surfaceId;
    return [...out, m];
  }
  form() {
    const t = this.t;
    const checks = [
      { condition: { call: "required", args: { value: { path: "/student" } } }, message: t.name_req },
      { condition: { call: "regex", args: { value: { path: "/parent" }, pattern: "^[0-9]{10}$" } }, message: t.phone_bad },
    ];
    return create(`book_${++this.n}`, [
      { id: "root", component: "Column", children: ["title", "sub", "course", "day", "slot", "student", "parent", "remind", "book"] },
      text("title", t.c_title),
      text("sub", t.c_sub, "caption"),
      { id: "course", component: "ChoicePicker", label: t.course, displayStyle: "chips", options: opts([["maths", t.maths], ["physics", t.physics], ["chem", t.chem], ["english", t.english]]), value: { path: "/course" } },
      { id: "day", component: "ChoicePicker", label: t.day, displayStyle: "chips", options: t.days.map((d, i) => ({ value: ["mon", "tue", "wed", "thu", "fri", "sat"][i], label: d })), value: { path: "/day" } },
      { id: "slot", component: "ChoicePicker", label: t.slot, displayStyle: "chips", options: opts([["16", t.s4], ["17", t.s5], ["18", t.s6], ["19", t.s7]]), value: { path: "/slot" } },
      { id: "student", component: "TextField", label: t.student, value: { path: "/student" }, checks: [checks[0]] },
      { id: "parent", component: "TextField", label: t.parent, value: { path: "/parent" }, checks: [checks[1]] },
      { id: "remind", component: "CheckBox", label: t.remind, value: { path: "/remind" } },
      ...button("book", t.book, "bookDemo", "primary", checks),
    ], { course: [], day: [], slot: [], student: "", parent: "", remind: true });
  }
  handle(msg, meta) {
    const a = msg.action;
    if (!a) return [];
    const d = meta?.surfaces?.[a.surfaceId] || {};
    const t = this.t;
    if (a.name === "again") return this.swap(this.form());
    if (a.name === "cancel") return this.swap(create(`cancel_${++this.n}`, [
      { id: "root", component: "Column", children: ["h", "again"] }, text("h", t.c_cancel), ...button("again", t.again, "again"),
    ], {}, false));
    if (a.name === "bookDemo") {
      const pick = (key, list) => list[(d[key] || [])[0]] || "-";
      const course = pick("course", { maths: t.maths, physics: t.physics, chem: t.chem, english: t.english });
      const day = pick("day", Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat"].map((k, i) => [k, t.days[i]])));
      const slot = pick("slot", { 16: t.s4, 17: t.s5, 18: t.s6, 19: t.s7 });
      const token = `D-${String(++this.n).padStart(3, "0")}`;
      return this.swap(create(`booked_${this.n}`, [
        { id: "root", component: "Column", children: ["h", "what", "who", "acts"] },
        text("h", t.c_done),
        text("what", `**${course}** · ${day} · ${slot}`),
        text("who", `${String(d.student || "").slice(0, 60)} · ${token}`, "caption"),
        { id: "acts", component: "Row", children: ["again", "cancel"] },
        ...button("again", t.again, "again"),
        ...button("cancel", t.cancel, "cancel", "borderless"),
      ], {}, false));
    }
    return [];
  }
}

export const AGENTS = { kitchen: KitchenAgent, coaching: CoachingAgent };
