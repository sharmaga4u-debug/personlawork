// The SchoolDesk "agent": builds A2UI v1.0 screens for the signed-in user's role and checks every
// button press against the access rules in school.js. Commands it knows are understood by rules
// (intent.js); for the principal's dashboard briefing and free questions it can ask an AI model of
// the school's choice (ai.js), which only explains numbers worked out in code (insights.js).
// On a real server the same code would run there, with the user taken from the login session.
import {
  VIEWS, canView, allowed, sampleData, isoDay, feeDue, dueTerms, terms, attendanceOf, todaySummary,
  cleanEnquiry, cleanNotice, cleanHomework, cleanAttendance, noticesFor, isSchoolDay,
} from "./school.js";
import { t } from "./i18n.js";
import { DEMO_USERS } from "./school.js";
import { parse, matchName, EXAMPLES } from "./intent.js";
import { analyse, factText } from "./insights.js";
import { systemPrompt, briefingPrompt, askPrompt, parseJSON, checkReply, numbersIn, unmask } from "./ai.js";

export const CATALOG = "https://sharmaga4u-debug.github.io/personlawork/demos/schooldesk/catalog.json"; // basic catalog + 1 host function
const V = "v1.0";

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
const fmt = (id, value, variant) => text(id, { call: "formatString", args: { value } }, variant);
const col = (id, children, extra = {}) => ({ id, component: "Column", children, ...extra });
const row = (id, children, extra = {}) => ({ id, component: "Row", children, ...extra });
const card = (id, child) => ({ id, component: "Card", child });
function button(id, label, name, context = {}, variant = "default", checks) {
  return [
    text(`${id}_l`, label),
    { id, component: "Button", child: `${id}_l`, variant, action: { event: { name, context } }, ...(checks ? { checks } : {}) },
  ];
}
const field = (id, label, path, extra = {}) => ({ id, component: "TextField", label, value: { path }, ...extra });
const required = (path, message) => ({ condition: { call: "required", args: { value: { path } } }, message });

export function inr(n) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
}
const GENERATIVE = /^(write|draft|compose|prepare|suggest|summari[sz]e|analy[sz]e|explain|compare|why|how|what|which|who|should|can you|could you|tell me|give me|plan)\b|\?\s*$|ఎందుకు|ఎలా|రాయ|సూచన|విశ్లేష/i;
const newId = (p) => `${p}-${Date.now().toString(36).slice(-4).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;

export class SchoolAgent {
  /** @param {{store, lang?:string, now?:()=>Date, user:{id,role,name,classId?,studentId?}}} o */
  constructor(o) {
    this.store = o.store;
    this.lang = o.lang || "en";
    this.now = o.now || (() => new Date());
    this.user = o.user;
    this.n = 0;
    this.current = [];
    this.feeClass = "all";
    this.pending = null;
    this.say = "";
    this.aiOn = false; // set by the host when an AI provider + key is configured
    this.aiJobs = []; // work for the AI that the host should run (briefing, questions)
    this.steps = [];
    this.draft = null;
    if (this.store.get("classes", null) == null) this.loadSample();
  }
  t(k) {
    return t(this.lang, k);
  }
  loadSample() {
    for (const [k, v] of Object.entries(sampleData(this.now()))) this.store.set(k, v);
  }
  get(k, d = []) {
    return this.store.get(k, d);
  }
  school() {
    return { name: "", city: "", wa: "", ...this.store.get("school", {}) };
  }
  cls(id) {
    return this.get("classes").find((c) => c.id === id);
  }
  className(id) {
    return id === "all" ? this.t("everyone") : this.cls(id)?.name || "-";
  }
  student(id) {
    return this.get("students").find((s) => s.id === id);
  }
  day(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(this.lang === "te" ? "te-IN" : "en-IN", { weekday: "short", day: "numeric", month: "short" });
  }
  sid(kind) {
    return `${kind}_${++this.n}`;
  }
  swap(msgs) {
    const out = this.current.map(remove);
    this.current = msgs.filter((m) => m.createSurface).map((m) => m.createSurface.surfaceId);
    return [...out, ...msgs];
  }
  whoAmI() {
    const u = this.user;
    const what = u.role === "teacher" ? `${this.t("r_teacher")} · ${this.className(u.classId)}`
      : u.role === "parent" ? `${this.t("r_parent")} · ${this.student(u.studentId)?.name || "-"}`
      : this.t("r_principal");
    return `${this.t("signed_in")} **${u.name}** (${what})`;
  }
  /** Header lines every screen starts with: title, who is signed in. */
  head(title) {
    return [text("title", title), fmt("who", this.whoAmI(), "caption")];
  }

  // ---------- screens ----------
  views() {
    return VIEWS[this.user?.role] || [];
  }
  open(view) {
    return this.swap([this.surfaceFor(view)]);
  }
  /** Builds the screen for a tab without sending anything (checked against the role). */
  surfaceFor(view) {
    if (!this.user) return this.signInSurface();
    if (!canView(this.user, view)) return this.deniedSurface();
    this.lastView = view;
    const make = {
      home: () => this.homeSurface(), enquiries: () => this.enquiriesSurface(), fees: () => this.feesSurface(),
      notices: () => this.noticesSurface(), attendance: () => this.attendanceSurface(), homework: () => this.homeworkSurface(),
      child: () => this.childSurface(), enquire: () => this.enquireSurface(),
    }[view];
    return make();
  }

  // ---------- sign in by name, answers, confirm cards ----------
  signInSurface(status = "") {
    return create(this.sid("signin"), [
      col("root", ["c", "names"]),
      card("c", "c_col"),
      col("c_col", ["t", "s", "f", "b_in", "status"]),
      text("t", this.t("signin_title")),
      text("s", this.t("signin_sub"), "caption"),
      field("f", this.t("your_name"), "/name", { checks: [required("/name", this.t("name_req2"))] }),
      ...button("b_in", this.t("signin_btn"), "signIn", {}, "primary", [required("/name", this.t("name_req2"))]),
      text("status", { path: "/status" }, "caption"),
      fmt("names", `${this.t("demo_names")} ${DEMO_USERS.map((u) => `**${u.name}**`).join(" · ")}`, "caption"),
    ], { name: "", status });
  }
  /** A reply card at the top of the screen (what the agent understood or did). Also spoken by the host. */
  answerSurface(msg) {
    this.say = msg.replace(/[*#]/g, "");
    return create(this.sid("ans"), [card("root", "a"), fmt("a", `💬 ${msg.replace(/\$\{/g, "$ {")}`)], {}, false);
  }
  confirmSurface(msg) {
    this.say = msg.replace(/[*#]/g, "");
    return create(this.sid("confirm"), [
      card("root", "c"),
      col("c", ["q", "btns"]),
      fmt("q", `🤔 ${msg.replace(/\$\{/g, "$ {")}`),
      row("btns", ["yes", "no"]),
      ...button("yes", this.t("yes_do"), "confirmPending", {}, "primary"),
      ...button("no", this.t("cancel"), "cancelPending", {}, "borderless"),
    ], {}, false);
  }
  names(ids) {
    return ids.map((id) => this.student(id)?.name.replace("Demo Student ", "") || id).join(", ");
  }

  /** What the person typed or said. Every intent goes through the same access rules as a button press. */
  ask(textIn) {
    this.say = "";
    if (!this.user) {
      const u = DEMO_USERS.find((x) => x.id === matchName(textIn));
      if (!u) return this.swap([this.signInSurface(this.t("name_unknown"))]);
      this.user = u;
      return this.swap([this.answerSurface(`${this.t("welcome")} **${u.name}**. ${this.t("welcome_tip")}`), this.firstSurface()]);
    }
    const u = this.user;
    // With AI on, requests to write, explain or analyse go to the AI (the rules only know fixed commands)
    if (u.role === "principal" && this.aiOn && GENERATIVE.test(String(textIn).trim())) {
      return this.swap([this.aiAnswerSurface(textIn), this.homeSurface()]);
    }
    const p = parse(textIn, u, { classes: this.get("classes"), students: this.get("students") });
    const no = () => this.swap([this.answerSurface(this.t("voice_denied")), this.firstSurface()]);
    const show = (view, msg) => {
      if (!canView(u, view)) return no();
      return this.swap([...(msg ? [this.answerSurface(msg)] : []), this.surfaceFor(view)]);
    };
    switch (p.intent) {
      case "empty":
        return [];
      case "signOut":
        this.user = null;
        this.pending = null;
        return this.swap([this.signInSurface()]);
      case "help":
        return this.swap([this.answerSurface(`${this.t("try_saying")} ${EXAMPLES[u.role].map((x) => `“${x}”`).join(" · ")}`), this.firstSurface()]);
      case "open":
        return show(p.view);
      case "fees": {
        if (!canView(u, "fees")) return no();
        this.feeClass = p.classId || "all";
        const d = this.feeRows();
        return show("fees", `${d.total} ${this.t("due_from")} ${d.count} · ${this.className(this.feeClass)}`);
      }
      case "markAttendance": {
        if (!allowed(u, "saveAttendance", { classId: u.classId })) return no();
        if (p.outside?.length) return this.swap([this.answerSurface(`${this.names(p.outside)}: ${this.t("not_your_class")}`), this.attendanceSurface()]);
        this.pending = { kind: "att", absent: p.absent };
        const msg = p.absent.length ? `${this.t("mark_absent_q")} **${this.names(p.absent)}**. ${this.t("others_present")}` : this.t("all_present_q");
        return this.swap([this.confirmSurface(msg), this.attendanceSurface(false, p.absent)]);
      }
      case "postNotice": {
        const to = u.role === "teacher" ? u.classId : p.to;
        if (!allowed(u, "postNotice", u.role === "teacher" ? { to } : {})) return no();
        if (to === "?") return this.swap([this.answerSurface(this.t("which_class")), this.firstSurface()]);
        this.pending = { kind: "notice", to, text: p.text };
        return this.swap([this.confirmSurface(`${this.t("post_notice_q")} **${this.className(to)}**: “${p.text}”`), this.noticesSurface()]);
      }
      case "postHomework": {
        if (!allowed(u, "postHomework", { classId: u.classId })) return no();
        this.pending = { kind: "hw", subject: p.subject, text: p.text };
        return this.swap([this.confirmSurface(`${this.t("post_hw_q")} **${this.className(u.classId)}**: ${p.subject}: “${p.text}”`), this.homeworkSurface()]);
      }
      case "childToday":
      case "childFees":
      case "childHomework": {
        const s = this.student(u.studentId);
        if (!s || u.role !== "parent") return no();
        const day = isoDay(this.now());
        let msg;
        if (p.intent === "childToday") {
          const mark = this.get("att", {})?.[day]?.[s.classId]?.[s.id];
          msg = `${s.name}: ${mark === "P" ? this.t("today_present") : mark === "A" ? this.t("today_absent") : this.t("today_unmarked")}`;
        } else if (p.intent === "childFees") {
          const f = feeDue(s, this.cls(s.classId), this.now());
          msg = f.amount ? `${s.name}: ${inr(f.amount)} ${this.t("due_terms").toLowerCase()} (${f.terms.join(", ")})` : `${s.name}: ${this.t("paid_up")}`;
        } else {
          const h = this.get("homework").filter((x) => x.classId === s.classId).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
          msg = h ? `${h.subject} (${this.day(h.date)}): ${h.text}` : this.t("hw_empty");
        }
        return show("child", msg);
      }
      default:
        if (u.role === "principal" && this.aiOn) return this.swap([this.aiAnswerSurface(textIn), this.homeSurface()]);
        return this.swap([this.answerSurface(`${this.t("not_understood")} ${EXAMPLES[u.role].map((x) => `“${x}”`).join(" · ")}${u.role === "principal" ? ` ${this.t("ai_hint")}` : ""}`), this.firstSurface()]);
    }
  }
  firstSurface() {
    return this.surfaceFor(this.views()[0]);
  }

  deniedSurface() {
    return create(this.sid("denied"), [
      col("root", ["title", "who", "why"]),
      ...this.head(this.t("denied_title")),
      text("why", this.t("denied_text")),
    ], {}, false);
  }

  // ---------- principal dashboard ----------
  insights(scope) {
    return analyse({ classes: this.get("classes"), students: this.get("students"), att: this.get("att", {}), enquiries: this.get("enquiries") }, this.now(), scope);
  }
  /** Words for facts and steps. masked=true: students as [S7] codes, for sending to an AI model. */
  worded(ins, masked = false) {
    const nameOf = (id) => (masked ? `[S${String(id).slice(1)}]` : this.student(id)?.name || id);
    const opts = { nameOf, classOf: (id) => this.className(id), day: (iso) => this.day(iso), money: inr };
    const tr = (k) => this.t(k);
    const facts = ins.facts.map((f) => ({ id: f.id, step: f.step, text: factText(f, tr, opts) }));
    const steps = ins.steps.map((st) => ({ id: st.id, text: this.stepText(st, nameOf) }));
    return { facts, steps };
  }
  stepText(st, nameOf = (id) => this.student(id)?.name || id) {
    if (st.kind === "callParent") return this.t("step_call").replace("${who}", nameOf(st.studentId));
    if (st.kind === "openFees") return st.classId === "all" ? this.t("step_fees_all") : this.t("step_fees").replace("${cls}", this.className(st.classId));
    if (st.kind === "openEnquiries") return this.t("step_enq");
    return "";
  }
  kpiLines(k) {
    return [
      `${this.t("k_students")}: ${k.students} (${k.classes} ${this.t("classes_word")})`,
      `${this.t("k_att_today")}: ${k.todayMarked ? `${k.todayPresent}/${k.todayMarked}` : this.t("not_marked_yet")} · ${k.classesMarked}/${k.classes} ${this.t("classes_marked")}`,
      k.avg10 != null ? `${this.t("avg10")}: ${k.avg10}%` : "",
      `${this.t("k_fees_due")}: ${inr(k.pending)} · ${k.owing} ${this.t("students_owe")}${k.collectedPct != null ? ` · ${k.collectedPct}% ${this.t("collected")}` : ""}`,
      `${this.t("k_new_enq")}: ${k.newEnq}`,
    ].filter(Boolean);
  }
  briefFallback(w) {
    const lines = w.facts.slice(0, 3).map((f) => ({ text: `• ${f.text}` }));
    const ids = [...new Set(w.facts.map((f) => f.step).filter(Boolean))].slice(0, 3);
    const steps = ids.map((id) => ({ id, label: w.steps.find((x) => x.id === id)?.text || id }));
    return { lines: lines.length ? lines : [{ text: `• ${this.t("all_calm")}` }], steps };
  }

  homeSurface() {
    const today = this.now();
    const ins = this.insights();
    this.steps = ins.steps;
    const k = ins.kpi;
    const w = this.worded(ins);
    const auto = this.briefFallback(w);
    const sid = this.sid("home");
    const hour = today.getHours();
    const stats = {
      hello: `## ${this.t(hour < 12 ? "good_morning" : hour < 17 ? "good_afternoon" : "good_evening")}, ${this.user.name}`,
      date: `${today.toLocaleDateString(this.lang === "te" ? "te-IN" : "en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${this.school().name || ""}`,
      att: k.todayMarked ? `${k.todayPresent}/${k.todayMarked}` : "-",
      attSub: `${k.classesMarked}/${k.classes} ${this.t("classes_marked")}${k.avg10 != null ? ` · ${this.t("avg10")} ${k.avg10}%` : ""}`,
      due: inr(k.pending),
      dueSub: `${k.owing} ${this.t("students_owe")}${k.collectedPct != null ? ` · ${k.collectedPct}% ${this.t("collected")}` : ""}`,
      students: String(k.students),
      stuSub: `${k.classes} ${this.t("classes_word")}`,
      enq: String(k.newEnq),
      enqSub: ins.facts.find((f) => f.kind === "staleEnq") ? `${ins.facts.find((f) => f.kind === "staleEnq").vars.n} ${this.t("waiting_2d")}` : this.t("all_followed"),
    };
    const short = (iso) => {
      const [y, m, d] = iso.split("-").map(Number);
      return new Date(y, m - 1, d).toLocaleDateString(this.lang === "te" ? "te-IN" : "en-IN", { day: "numeric", month: "short" });
    };
    const st = { new: this.t("st_new"), contacted: this.t("st_contacted"), admitted: this.t("st_admitted"), closed: this.t("st_closed") };
    const ch = {
      att: ins.charts.attendance.map((x) => ({ label: short(x.label), value: x.value })),
      fee: ins.charts.feesByClass.map((x) => ({ label: this.className(x.label).replace(/^Class /, ""), value: x.value })),
      enq: ins.charts.enquiries.map((x) => ({ label: st[x.label] || x.label, value: x.value })),
    };
    const tile = (id, label, value, sub) => [
      card(id, `${id}_c`), col(`${id}_c`, [`${id}_l`, `${id}_v`, `${id}_s`]),
      text(`${id}_l`, label, "caption"), fmt(`${id}_v`, `## \${/s/${value}}`), text(`${id}_s`, { path: `/s/${sub}` }, "caption"),
    ];
    const chart = (id, kind, title, path, unit, extra = {}) => [
      card(id, `${id}_x`),
      { id: `${id}_x`, component: "Chart", kind, title, points: { path }, ...(unit ? { unit } : {}), ...extra },
    ];
    if (this.aiOn) this.aiJobs.push({ kind: "brief", surfaceId: sid });
    return create(sid, [
      col("root", ["hello", "date", "c_brief", "r1", "r2", "charts", "c_access", "c_data"]),
      text("hello", { path: "/s/hello" }),
      text("date", { path: "/s/date" }, "caption"),
      card("c_brief", "brief"),
      col("brief", ["b_h", "b_lines", "b_steps_h", "b_steps", "b_src"]),
      text("b_h", `### ✨ ${this.t("brief_h")}`),
      { id: "b_lines", component: "List", children: { componentId: "bl", path: "/brief/lines" } },
      text("bl", { path: "text" }),
      text("b_steps_h", `**${this.t("next_steps")}**`, "caption"),
      { id: "b_steps", component: "List", direction: "horizontal", children: { componentId: "bs", path: "/brief/steps" } },
      text("bs_l", { path: "label" }),
      { id: "bs", component: "Button", child: "bs_l", variant: "primary", action: { event: { name: "aiStep", context: { id: { path: "id" } } } } },
      text("b_src", { path: "/brief/src" }, "caption"),
      row("r1", ["k_att", "k_due"]), row("r2", ["k_stu", "k_enq"]),
      ...tile("k_att", this.t("k_att_today"), "att", "attSub"),
      ...tile("k_due", this.t("k_fees_due"), "due", "dueSub"),
      ...tile("k_stu", this.t("k_students"), "students", "stuSub"),
      ...tile("k_enq", this.t("k_new_enq"), "enq", "enqSub"),
      row("charts", ["ch_att", "ch_fee", "ch_enq"]),
      ...chart("ch_att", "line", this.t("ch_att"), "/ch/att", "%", { max: 100 }),
      ...chart("ch_fee", "bar", this.t("ch_fee"), "/ch/fee", "₹"),
      ...chart("ch_enq", "bar", this.t("ch_enq"), "/ch/enq"),
      card("c_access", "acc"),
      col("acc", ["acc_h", "acc_1", "acc_2", "acc_3"]),
      text("acc_h", this.t("access_h")),
      text("acc_1", this.t("access_principal")),
      text("acc_2", this.t("access_teacher")),
      text("acc_3", this.t("access_parent")),
      card("c_data", "data"),
      col("data", ["d_h", "d_s", "d_btns"]),
      text("d_h", this.t("data_h")),
      text("d_s", this.t("data_sub"), "caption"),
      row("d_btns", ["b_demo", "b_clear"]),
      ...button("b_demo", this.t("load_demo"), "loadSample"),
      { id: "b_clear", component: "Modal", trigger: "b_clear_btn", content: "clr_box" },
      ...button("b_clear_btn", this.t("clear_all"), "askClear", {}, "borderless"),
      col("clr_box", ["clr_q", "b_clear_ok"]),
      text("clr_q", `**${this.t("clear_all")}?**`),
      ...button("b_clear_ok", this.t("clear_all"), "clearAll", {}, "primary"),
    ], { s: stats, ch, brief: { ...auto, src: this.aiOn ? `✨ ${this.t("ai_thinking")}` : this.t("brief_auto") } }, false);
  }

  /** A question the rules did not understand, answered by the AI model (principal only). */
  aiAnswerSurface(question) {
    const sid = this.sid("aians");
    this.aiJobs.push({ kind: "ask", surfaceId: sid, question: String(question).slice(0, 500) });
    this.say = "";
    return create(sid, [
      card("root", "c"),
      col("c", ["q", "a", "steps", "src"]),
      fmt("q", `🗣️ “${String(question).slice(0, 200).replace(/\$\{/g, "$ {")}”`, "caption"),
      text("a", { path: "/a" }),
      { id: "steps", component: "List", direction: "horizontal", children: { componentId: "s", path: "/steps" } },
      text("s_l", { path: "label" }),
      { id: "s", component: "Button", child: "s_l", variant: "primary", action: { event: { name: "aiStep", context: { id: { path: "id" } } } } },
      text("src", { path: "/src" }, "caption"),
    ], { a: `✨ ${this.t("ai_thinking")}`, steps: [], src: "" }, false);
  }

  /** What to send to the AI for the current job: prompts + the numbers it may use. */
  aiPrompt(job) {
    const ins = this.insights();
    this.steps = ins.steps;
    const w = this.worded(ins, true);
    const kl = this.kpiLines(ins.kpi);
    const allowedNumbers = numbersIn([...kl, ...w.facts.map((f) => f.text), ...w.steps.map((s) => s.text)].join(" "));
    const user = job.kind === "brief" ? briefingPrompt(kl, w.facts, w.steps) : askPrompt(job.question, kl, w.facts, w.steps, this.get("classes"));
    return { system: systemPrompt(this.lang), user, check: { allowedNumbers, stepIds: ins.steps.map((s) => s.id), classIds: this.get("classes").map((c) => c.id) } };
  }

  /** The AI's reply (or error) for a job -> data-model updates on the card that asked. */
  aiResult(job, replyText, { model = "", error = "" } = {}) {
    if (!this.current.includes(job.surfaceId)) return []; // the screen changed meanwhile
    const nameOf = (id) => this.student(id)?.name;
    const label = (st) => this.stepText(this.steps.find((x) => x.id === st.step) || {}, nameOf) || st.text;
    if (error) {
      const msg = `⚠️ ${this.t("ai_failed")} (${String(error).slice(0, 120)})`;
      return job.kind === "brief" ? [update(job.surfaceId, "/brief/src", `${msg} · ${this.t("brief_auto")}`)] : [update(job.surfaceId, "/a", msg)];
    }
    const { check } = this.aiPrompt(job);
    const r = checkReply(parseJSON(replyText), check);
    const src = `✨ ${this.t("ai_by")} ${model} · ${this.t("numbers_checked")}${r.dropped ? ` · ${r.dropped} ${this.t("lines_dropped")}` : ""}`;
    const steps = r.steps.map((st) => ({ id: st.step, label: unmask(st.text, nameOf) || label(st) }));
    if (job.kind === "brief") {
      if (!r.lines.length) return [update(job.surfaceId, "/brief/src", `⚠️ ${this.t("ai_unusable")} · ${this.t("brief_auto")}`)];
      const out = [update(job.surfaceId, "/brief/lines", r.lines.map((l) => ({ text: `• ${unmask(l.text, nameOf)}` }))), update(job.surfaceId, "/brief/src", src)];
      if (steps.length) out.push(update(job.surfaceId, "/brief/steps", steps));
      return out;
    }
    if (r.notice) {
      this.draft = r.notice;
      steps.unshift({ id: "draft", label: this.t("review_post") });
    }
    const answer = r.notice ? `${this.t("draft_ready")} **${r.notice.title}**\n\n${r.notice.text}` : r.answer ? unmask(r.answer, nameOf) : this.t("ai_unusable");
    this.say = answer.replace(/[*#]/g, "");
    return [update(job.surfaceId, "/a", `✨ ${answer.replace(/\$\{/g, "$ {")}`), update(job.surfaceId, "/steps", steps), update(job.surfaceId, "/src", src)];
  }
  takeJob() {
    // only jobs whose screen is still showing
    while (this.aiJobs.length) {
      const j = this.aiJobs.shift();
      if (this.current.includes(j.surfaceId) || !this.current.length) return j;
    }
    return null;
  }

  enquiriesSurface() {
    const st = { new: this.t("st_new"), contacted: this.t("st_contacted"), admitted: this.t("st_admitted"), closed: this.t("st_closed") };
    const list = this.get("enquiries").map((e) => ({
      id: e.id,
      title: `${e.child} · ${e.grade}`,
      line: `${e.parent || "-"} · ${e.phone} · ${this.day(e.date)}`,
      status: `${st[e.status] || e.status} · ${e.id}`,
      open: e.status === "new" || e.status === "contacted",
    }));
    const isOpen = [{ condition: { path: "open" }, message: this.t("st_done") }];
    return create(this.sid("enq"), [
      col("root", list.length ? ["title", "who", "sub", "list"] : ["title", "who", "empty"]),
      ...this.head(this.t("enq_title")),
      text("sub", this.t("enq_sub"), "caption"),
      text("empty", this.t("enq_empty"), "caption"),
      { id: "list", component: "List", children: { componentId: "e", path: "/enquiries" } },
      card("e", "e_col"),
      col("e_col", ["e_t", "e_l", "e_s", "e_btns"]),
      fmt("e_t", "**${title}**"),
      text("e_l", { path: "line" }, "caption"),
      text("e_s", { path: "status" }, "caption"),
      row("e_btns", ["e_wa", "e_con", "e_adm", "e_cls"], { align: "center" }),
      ...button("e_wa", this.t("whatsapp"), "callEnquiry", { id: { path: "id" } }, "primary", isOpen),
      ...button("e_con", this.t("st_contacted"), "setEnquiry", { id: { path: "id" }, status: "contacted" }, "default", isOpen),
      ...button("e_adm", this.t("st_admitted"), "setEnquiry", { id: { path: "id" }, status: "admitted" }, "default", isOpen),
      ...button("e_cls", this.t("st_closed"), "setEnquiry", { id: { path: "id" }, status: "closed" }, "borderless", isOpen),
    ], { enquiries: list }, false);
  }

  feeRows() {
    const today = this.now();
    const all = this.get("students");
    const shown = this.feeClass === "all" ? all : all.filter((s) => s.classId === this.feeClass);
    const rows = shown.map((s) => {
      const f = feeDue(s, this.cls(s.classId), today);
      return {
        id: s.id,
        name: s.name,
        cls: `${this.className(s.classId)} · ${this.t("roll")} ${s.roll}`,
        due: f.amount,
        dueText: f.amount ? inr(f.amount) : this.t("paid_up"),
        info: f.terms.length ? `${this.t("due_terms")}: ${f.terms.join(", ")}` : `${this.t("paid_terms")}: ${(s.paidTerms || []).join(", ") || "-"}`,
      };
    }).sort((a, b) => b.due - a.due);
    const total = rows.reduce((a, r) => a + r.due, 0);
    return { students: rows, total: inr(total), count: `${rows.filter((r) => r.due).length} ${this.t("students_owe")}` };
  }

  feesSurface() {
    const hasDue = [{ condition: { call: "numeric", args: { value: { path: "due" }, min: 1 } }, message: this.t("paid_up") }];
    const ids = ["all", ...this.get("classes").map((c) => c.id)];
    const tabs = ids.flatMap((c) => button(`f_${c}`, this.className(c), "feeFilter", { c }, this.feeClass === c ? "primary" : "default"));
    return create(this.sid("fees"), [
      col("root", ["title", "who", "bar", "c_sum", "list", "note"]),
      ...this.head(this.t("fees_title")),
      row("bar", ids.map((c) => `f_${c}`), { align: "center" }),
      ...tabs,
      card("c_sum", "sum"),
      col("sum", ["sum_l", "sum_v", "sum_n"]),
      text("sum_l", this.t("due_now"), "caption"),
      fmt("sum_v", "## ${/total}"),
      text("sum_n", { path: "/count" }, "caption"),
      { id: "list", component: "List", children: { componentId: "st", path: "/students" } },
      card("st", "st_col"),
      col("st_col", ["st_top", "st_c", "st_i", "st_btns"]),
      row("st_top", ["st_n", "st_d"], { justify: "spaceBetween" }),
      fmt("st_n", "**${name}**"),
      fmt("st_d", "**${dueText}**"),
      text("st_c", { path: "cls" }, "caption"),
      text("st_i", { path: "info" }, "caption"),
      row("st_btns", ["st_rem", "st_pay"]),
      ...button("st_rem", this.t("remind"), "remindFee", { id: { path: "id" } }, "primary", hasDue),
      ...button("st_pay", this.t("paid_one"), "payTerm", { id: { path: "id" } }, "default", hasDue),
      text("note", this.t("fee_note"), "caption"),
    ], this.feeRows(), false);
  }

  noticesSurface() {
    const u = this.user;
    const canPost = u.role !== "parent";
    const list = noticesFor(u, this.get("notices"), this.get("students")).map((n) => ({
      id: n.id, title: n.title, text: n.text, meta: `${this.day(n.date)} · ${this.t("to")}: ${this.className(n.to)} · ${n.by}`,
    }));
    const toOptions = [{ label: this.t("everyone"), value: "all" }, ...this.get("classes").map((c) => ({ label: c.name, value: c.id }))];
    const form = !canPost ? [] : [
      card("c_form", "form"),
      col("form", u.role === "principal" ? ["f_h", "f_to", "f_title", "f_text", "b_post", "status"] : ["f_h", "f_to_fixed", "f_title", "f_text", "b_post", "status"]),
      text("f_h", this.t("new_notice")),
      { id: "f_to", component: "ChoicePicker", label: this.t("to"), variant: "mutuallyExclusive", displayStyle: "chips", options: toOptions, value: { path: "/form/to" } },
      fmt("f_to_fixed", `${this.t("to")}: **${this.className(u.classId)}**`, "caption"),
      field("f_title", this.t("n_title"), "/form/title", { checks: [required("/form/title", this.t("title_req"))] }),
      field("f_text", this.t("n_text"), "/form/text", { variant: "longText", checks: [required("/form/text", this.t("text_req"))] }),
      ...button("b_post", this.t("post"), "postNotice", {}, "primary", [required("/form/title", this.t("title_req")), required("/form/text", this.t("text_req"))]),
      text("status", { path: "/status" }, "caption"),
    ];
    const del = u.role === "principal";
    return create(this.sid("notices"), [
      col("root", ["title", "who", ...(canPost ? ["c_form"] : []), "list_h", list.length ? "list" : "empty"]),
      ...this.head(this.t("notices_title")),
      ...form,
      text("list_h", this.t("notices_list")),
      text("empty", this.t("notices_empty"), "caption"),
      { id: "list", component: "List", children: { componentId: "n", path: "/notices" } },
      card("n", "n_col"),
      col("n_col", del ? ["n_t", "n_x", "n_m", "n_del"] : ["n_t", "n_x", "n_m"]),
      fmt("n_t", "**${title}**"),
      text("n_x", { path: "text" }),
      text("n_m", { path: "meta" }, "caption"),
      ...button("n_del", this.t("delete"), "deleteNotice", { id: { path: "id" } }, "borderless"),
    ], { notices: list, form: { to: ["all"], title: "", text: "" }, status: "" }, canPost);
  }

  // teacher
  attendanceSurface(saved = false, preview = null) {
    const u = this.user;
    const today = this.now();
    const day = isoDay(today);
    const marks = this.get("att", {})?.[day]?.[u.classId];
    const studs = this.get("students").filter((s) => s.classId === u.classId).sort((a, b) => a.roll - b.roll);
    const rows = studs.map((s) => ({ id: s.id, name: `${s.roll}. ${s.name}`, present: preview ? !preview.includes(s.id) : marks ? marks[s.id] === "P" : true }));
    const absent = marks ? studs.filter((s) => marks[s.id] === "A").map((s) => ({ id: s.id, name: s.name })) : [];
    const state = !isSchoolDay(today) ? this.t("no_school") : marks ? this.t("att_saved") : this.t("att_not_yet");
    const tips = this.worded(this.insights({ classId: u.classId })).facts.slice(0, 2).map((f) => `💡 ${f.text}`);
    return create(this.sid("att"), [
      col("root", ["title", "who", "date", ...(tips.length ? ["tips"] : []), "c_list", "btns", "status", ...(absent.length ? ["abs_h", "abs"] : [])]),
      ...this.head(this.t("att_title")),
      fmt("date", `**${this.className(u.classId)}** · ${this.day(day)} · ${state}`),
      text("tips", tips.join("\n\n").replace(/\$\{/g, "$ {"), "caption"),
      card("c_list", "list"),
      { id: "list", component: "List", children: { componentId: "r", path: "/rows" } },
      { id: "r", component: "CheckBox", label: { path: "name" }, value: { path: "present" } },
      row("btns", ["b_save", "b_all"]),
      ...button("b_save", this.t("save_att"), "saveAttendance", {}, "primary"),
      ...button("b_all", this.t("all_present"), "allPresent", {}, "borderless"),
      text("status", { path: "/status" }, "caption"),
      text("abs_h", this.t("absent_h")),
      { id: "abs", component: "List", children: { componentId: "a", path: "/absent" } },
      card("a", "a_row"),
      row("a_row", ["a_n", "a_b"], { justify: "spaceBetween", align: "center" }),
      fmt("a_n", "**${name}**"),
      ...button("a_b", this.t("tell_parent"), "tellParent", { id: { path: "id" } }, "primary"),
    ], { rows, absent, status: saved ? this.t("saved_ok") : "" });
  }

  homeworkSurface() {
    const u = this.user;
    const list = this.get("homework").filter((h) => h.classId === u.classId)
      .sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 20)
      .map((h) => ({ title: `${h.subject} · ${this.day(h.date)}`, text: h.text }));
    const checks = [required("/hw/subject", this.t("subject_req")), required("/hw/text", this.t("text_req"))];
    return create(this.sid("hw"), [
      col("root", ["title", "who", "c_form", "list_h", list.length ? "list" : "empty"]),
      ...this.head(this.t("hw_title")),
      card("c_form", "form"),
      col("form", ["f_cls", "f_sub", "f_text", "b_post", "status"]),
      fmt("f_cls", `${this.t("for_class")}: **${this.className(u.classId)}**`, "caption"),
      field("f_sub", this.t("subject"), "/hw/subject", { checks: [checks[0]] }),
      field("f_text", this.t("hw_text"), "/hw/text", { variant: "longText", checks: [checks[1]] }),
      ...button("b_post", this.t("post"), "postHomework", {}, "primary", checks),
      text("status", { path: "/status" }, "caption"),
      text("list_h", this.t("hw_list")),
      text("empty", this.t("hw_empty"), "caption"),
      { id: "list", component: "List", children: { componentId: "h", path: "/homework" } },
      card("h", "h_col"),
      col("h_col", ["h_t", "h_x"]),
      fmt("h_t", "**${title}**"),
      text("h_x", { path: "text" }),
    ], { hw: { subject: "", text: "" }, homework: list, status: "" });
  }

  // parent
  childSurface() {
    const s = this.student(this.user.studentId);
    if (!s) return this.deniedSurface();
    const today = this.now();
    const day = isoDay(today);
    const monthStart = `${day.slice(0, 7)}-01`;
    const a = attendanceOf(this.get("att", {}), s.id, s.classId, monthStart, day);
    const todayMark = this.get("att", {})?.[day]?.[s.classId]?.[s.id];
    const f = feeDue(s, this.cls(s.classId), today);
    const hw = this.get("homework").filter((h) => h.classId === s.classId)
      .sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 5)
      .map((h) => ({ title: `${h.subject} · ${this.day(h.date)}`, text: h.text }));
    const data = {
      c: {
        name: s.name,
        cls: `${this.className(s.classId)} · ${this.t("roll")} ${s.roll}`,
        today: todayMark === "P" ? this.t("today_present") : todayMark === "A" ? this.t("today_absent") : this.t("today_unmarked"),
        att: a.days ? `${a.present}/${a.days} ${this.t("days_present")} (${a.pct}%)` : this.t("no_att"),
        fee: f.amount ? `${inr(f.amount)} · ${this.t("due_terms")}: ${f.terms.join(", ")}` : this.t("paid_up"),
      },
      homework: hw,
    };
    return create(this.sid("child"), [
      col("root", ["title", "who", "c_top", "c_att", "c_fee", "hw_h", hw.length ? "hw" : "hw_empty"]),
      ...this.head(this.t("child_title")),
      card("c_top", "top"),
      col("top", ["n", "cl"]),
      fmt("n", "## ${/c/name}"),
      text("cl", { path: "/c/cls" }, "caption"),
      card("c_att", "att"),
      col("att", ["att_h", "att_t", "att_m"]),
      text("att_h", this.t("attendance"), "caption"),
      fmt("att_t", "**${/c/today}**"),
      text("att_m", { path: "/c/att" }),
      card("c_fee", "fee"),
      col("fee", ["fee_h", "fee_v", "fee_n"]),
      text("fee_h", this.t("fees"), "caption"),
      fmt("fee_v", "**${/c/fee}**"),
      text("fee_n", this.t("pay_office"), "caption"),
      text("hw_h", this.t("hw_recent")),
      text("hw_empty", this.t("hw_empty"), "caption"),
      { id: "hw", component: "List", children: { componentId: "h", path: "/homework" } },
      card("h", "h_col"),
      col("h_col", ["h_t", "h_x"]),
      fmt("h_t", "**${title}**"),
      text("h_x", { path: "text" }),
    ], data, false);
  }

  enquireSurface() {
    const grades = ["Nursery", "LKG", "UKG", ...Array.from({ length: 10 }, (_, i) => `Class ${i + 1}`)];
    const checks = [required("/q/child", this.t("name_req")), required("/q/grade", this.t("grade_req")),
      { condition: { call: "regex", args: { value: { path: "/q/phone" }, pattern: "^[0-9]{10}$" } }, message: this.t("phone_bad") }];
    return create(this.sid("enquire"), [
      col("root", ["title", "who", "sub", "c", "b_send", "status"]),
      ...this.head(this.t("enquire_title")),
      text("sub", this.t("enquire_sub"), "caption"),
      card("c", "form"),
      col("form", ["q_child", "q_grade", "q_parent", "q_phone"]),
      field("q_child", this.t("child_name"), "/q/child", { checks: [checks[0]] }),
      { id: "q_grade", component: "ChoicePicker", label: this.t("grade"), variant: "mutuallyExclusive", displayStyle: "chips", options: grades.map((g) => ({ label: g, value: g })), value: { path: "/q/grade" }, checks: [checks[1]] },
      field("q_parent", this.t("parent_name"), "/q/parent"),
      field("q_phone", this.t("phone"), "/q/phone", { checks: [checks[2]] }),
      ...button("b_send", this.t("send_enq"), "submitEnquiry", {}, "primary", checks),
      text("status", { path: "/status" }, "caption"),
    ], { q: { child: "", grade: [], parent: "", phone: "" }, status: "" });
  }

  enquirySentSurface(id) {
    return create(this.sid("sent"), [
      col("root", ["c"]),
      card("c", "c_col"),
      col("c_col", ["t", "s", "b_again"]),
      text("t", this.t("sent_title")),
      fmt("s", `${this.t("sent_sub")} **${id}**`),
      ...button("b_again", this.t("enquire_again"), "enquireAgain", {}, "borderless"),
    ], {}, false);
  }

  /** Carries out a spoken/typed command after "Yes". The role is checked again at this moment. */
  runPending() {
    const p = this.pending;
    this.pending = null;
    const u = this.user;
    const today = this.now();
    const day = isoDay(today);
    const no = () => this.swap([this.answerSurface(this.t("voice_denied")), this.firstSurface()]);
    if (!p || !u) return [];
    if (p.kind === "att") {
      if (!allowed(u, "saveAttendance", { classId: u.classId })) return no();
      if (!isSchoolDay(today)) return this.swap([this.answerSurface(this.t("no_school")), this.attendanceSurface()]);
      const rows = this.get("students").filter((s) => s.classId === u.classId).map((s) => ({ id: s.id, present: !p.absent.includes(s.id) }));
      const att = this.get("att", {});
      att[day] = { ...(att[day] || {}), [u.classId]: cleanAttendance(rows, this.get("students"), u.classId) };
      this.store.set("att", att);
      const msg = p.absent.length ? `${this.t("saved_ok")}. ${this.t("absent_h").replace(/#/g, "").trim()}: ${this.names(p.absent)}` : `${this.t("saved_ok")}. ${this.t("all_present")}`;
      return this.swap([this.answerSurface(msg), this.attendanceSurface(true)]);
    }
    if (p.kind === "notice") {
      if (!allowed(u, "postNotice", u.role === "teacher" ? { to: p.to } : {})) return no();
      const res = cleanNotice({ title: p.title || p.text.slice(0, 60), text: p.text, to: [p.to] }, this.get("classes"), u);
      if (res.errors) return this.swap([this.answerSurface(res.errors.map((k) => this.t(k)).join(" · ")), this.noticesSurface()]);
      this.store.set("notices", [{ id: newId("N"), date: day, by: u.name, ...res.notice }, ...this.get("notices")].slice(0, 1000));
      return this.swap([this.answerSurface(`${this.t("posted_ok")}: ${this.className(res.notice.to)}`), this.noticesSurface()]);
    }
    if (p.kind === "hw") {
      if (!allowed(u, "postHomework", { classId: u.classId })) return no();
      const res = cleanHomework({ subject: p.subject, text: p.text });
      if (res.errors) return this.swap([this.answerSurface(res.errors.map((k) => this.t(k)).join(" · ")), this.homeworkSurface()]);
      this.store.set("homework", [{ id: newId("H"), classId: u.classId, date: day, by: u.name, ...res.homework }, ...this.get("homework")].slice(0, 2000));
      return this.swap([this.answerSurface(`${this.t("posted_ok")}: ${this.className(u.classId)}`), this.homeworkSurface()]);
    }
    return [];
  }

  // ---------- actions ----------
  /** Every action is checked here, on the agent side, before anything changes. */
  handle(msg, meta) {
    const a = msg.action;
    if (!a) return [];
    if (a.name === "askClear") return []; // only opens the confirm box on the device
    const dm = meta?.surfaces?.[a.surfaceId] || {};
    const ctx = a.context || {};
    const u = this.user;
    const today = this.now();
    const day = isoDay(today);
    const deny = () => [update(a.surfaceId, "/status", this.t("not_allowed"))].concat(this.swap([this.deniedSurface()]));
    const status = (key) => [update(a.surfaceId, "/status", Array.isArray(key) ? key.map((k) => this.t(k)).join(" · ") : this.t(key))];

    if (a.name === "signIn") return this.ask(String(dm.name || ""));
    if (!u) return this.swap([this.signInSurface()]);
    if (a.name === "cancelPending") {
      this.pending = null;
      return this.swap([this.answerSurface(this.t("cancelled")), this.firstSurface()]);
    }
    if (a.name === "confirmPending") return this.runPending();

    // targets are looked up from stored data, never trusted from the screen
    const stu = ctx.id ? this.student(ctx.id) : undefined;
    const target = {
      setEnquiry: {}, callEnquiry: {}, feeFilter: {}, deleteNotice: {}, loadSample: {}, clearAll: {}, submitEnquiry: {}, enquireAgain: {}, aiStep: {},
      payTerm: { studentId: stu?.id, classId: stu?.classId },
      remindFee: { studentId: stu?.id, classId: stu?.classId },
      saveAttendance: { classId: u?.classId }, allPresent: { classId: u?.classId }, postHomework: { classId: u?.classId },
      tellParent: { classId: stu?.classId ?? "?" },
      postNotice: u?.role === "teacher" ? { to: u.classId } : {},
    }[a.name];
    if (!target || !allowed(u, a.name, target)) return deny();

    switch (a.name) {
      // principal
      case "aiStep": {
        // the step is looked up in OUR list by id; the AI can only choose among steps the code offered
        if (ctx.id === "draft" && this.draft) {
          const d = this.draft;
          this.draft = null;
          this.pending = { kind: "notice", to: d.to, title: d.title, text: d.text };
          return this.swap([this.confirmSurface(`${this.t("post_notice_q")} **${this.className(d.to)}**: **${d.title}** “${d.text}”`), this.noticesSurface()]);
        }
        const st = this.steps.find((x) => x.id === ctx.id);
        if (!st) return [];
        if (st.kind === "openFees") {
          this.feeClass = ["all", ...this.get("classes").map((c) => c.id)].includes(st.classId) ? st.classId : "all";
          return this.swap([this.feesSurface()]);
        }
        if (st.kind === "openEnquiries") return this.swap([this.enquiriesSurface()]);
        if (st.kind === "callParent") {
          const s2 = this.student(st.studentId);
          if (!s2) return [];
          const since = this.insights().facts.find((f) => f.kind === "streak" && f.vars.student === s2.id)?.vars.since || day;
          const msgText = this.t("wa_checkin").replace("${school}", this.school().name || this.t("the_school")).replace("${name}", s2.name).replace("${date}", this.day(since));
          return [callFn("openWhatsApp", { url: `https://wa.me/${waTo(s2.parentPhone)}?text=${encodeURIComponent(msgText)}` })];
        }
        return [];
      }
      case "setEnquiry": {
        if (!["contacted", "admitted", "closed"].includes(ctx.status)) return [];
        this.store.set("enquiries", this.get("enquiries").map((e) => (e.id === ctx.id ? { ...e, status: ctx.status } : e)));
        return this.swap([this.enquiriesSurface()]);
      }
      case "callEnquiry": {
        const e = this.get("enquiries").find((x) => x.id === ctx.id);
        if (!e) return [];
        const msgText = this.t("wa_enquiry").replace("${school}", this.school().name || this.t("the_school")).replace("${child}", e.child).replace("${grade}", e.grade);
        return [callFn("openWhatsApp", { url: `https://wa.me/${waTo(e.phone)}?text=${encodeURIComponent(msgText)}` })];
      }
      case "feeFilter":
        this.feeClass = ["all", ...this.get("classes").map((c) => c.id)].includes(ctx.c) ? ctx.c : "all";
        return this.swap([this.feesSurface()]);
      case "payTerm": {
        if (!stu) return [];
        const due = dueTerms(stu, today);
        if (!due.length) return [];
        this.store.set("students", this.get("students").map((s) => (s.id === stu.id ? { ...s, paidTerms: [...(s.paidTerms || []), due[0]] } : s)));
        this.store.set("payments", [...this.get("payments"), { studentId: stu.id, term: due[0], amount: this.cls(stu.classId)?.termFee || 0, date: day }].slice(-5000));
        const d = this.feeRows();
        return [update(a.surfaceId, "/students", d.students), update(a.surfaceId, "/total", d.total), update(a.surfaceId, "/count", d.count)];
      }
      case "remindFee": {
        if (!stu) return [];
        const f = feeDue(stu, this.cls(stu.classId), today);
        if (!f.amount) return [];
        const msgText = this.t("wa_fee").replace("${school}", this.school().name || this.t("the_school")).replace("${amount}", inr(f.amount))
          .replace("${name}", stu.name).replace("${terms}", f.terms.join(", "));
        return [callFn("openWhatsApp", { url: `https://wa.me/${waTo(stu.parentPhone)}?text=${encodeURIComponent(msgText)}` })];
      }
      case "deleteNotice":
        this.store.set("notices", this.get("notices").filter((n) => n.id !== ctx.id));
        return this.swap([this.noticesSurface()]);
      case "loadSample":
        this.loadSample();
        return this.swap([this.homeSurface()]);
      case "clearAll":
        for (const k of ["students", "att", "homework", "notices", "enquiries", "payments"]) this.store.set(k, []);
        this.store.set("att", {});
        return this.swap([this.homeSurface()]);

      // teacher
      case "allPresent": {
        const rows = (dm.rows || []).map((r) => ({ ...r, present: true }));
        return [update(a.surfaceId, "/rows", rows)];
      }
      case "saveAttendance": {
        if (!isSchoolDay(today)) return status("no_school");
        const marks = cleanAttendance(dm.rows, this.get("students"), u.classId);
        const att = this.get("att", {});
        att[day] = { ...(att[day] || {}), [u.classId]: marks };
        this.store.set("att", att);
        return this.swap([this.attendanceSurface(true)]);
      }
      case "tellParent": {
        const mark = this.get("att", {})?.[day]?.[u.classId]?.[stu?.id];
        if (!stu || mark !== "A") return [];
        const msgText = this.t("wa_absent").replace("${school}", this.school().name || this.t("the_school")).replace("${name}", stu.name).replace("${date}", this.day(day));
        return [callFn("openWhatsApp", { url: `https://wa.me/${waTo(stu.parentPhone)}?text=${encodeURIComponent(msgText)}` })];
      }
      case "postHomework": {
        const res = cleanHomework(dm.hw);
        if (res.errors) return status(res.errors);
        this.store.set("homework", [{ id: newId("H"), classId: u.classId, date: day, by: u.name, ...res.homework }, ...this.get("homework")].slice(0, 2000));
        const fresh = this.homeworkSurface();
        fresh.createSurface.dataModel.status = this.t("posted_ok");
        return this.swap([fresh]);
      }

      // principal + teacher
      case "postNotice": {
        const res = cleanNotice(dm.form, this.get("classes"), u);
        if (res.errors) return status(res.errors);
        this.store.set("notices", [{ id: newId("N"), date: day, by: u.name, ...res.notice }, ...this.get("notices")].slice(0, 1000));
        const fresh = this.noticesSurface();
        fresh.createSurface.dataModel.status = this.t("posted_ok");
        return this.swap([fresh]);
      }

      // parent
      case "submitEnquiry": {
        const res = cleanEnquiry(dm.q);
        if (res.errors) return status(res.errors);
        const id = newId("E");
        this.store.set("enquiries", [{ id, status: "new", date: day, ...res.enquiry }, ...this.get("enquiries")].slice(0, 1000));
        return this.swap([this.enquirySentSurface(id)]);
      }
      case "enquireAgain":
        return this.swap([this.enquireSurface()]);
      default:
        return [];
    }
  }
}

/** A bare 10-digit number is taken as Indian. */
export function waTo(num) {
  const d = String(num || "").replace(/\D/g, "");
  return d.length === 10 ? `91${d}` : d;
}
export { terms };
