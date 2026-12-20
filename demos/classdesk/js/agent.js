// The ClassDesk "agent": turns taps into A2UI v1.0 messages. In this free demo it runs in the
// browser and is rule-based (no AI, no server). An AI agent on a server could send the same
// messages later; the renderer would not change. Money and dates are always worked out in desk.js.
import {
  SAMPLE_BATCHES, sampleStudents, ymOf, monthName, feeStatus, payOneMonth, seatsLeft,
  cleanBooking, cleanStudent, cleanBatches, feesCsv, phone10,
} from "./desk.js";
import { t } from "./i18n.js";

export const CATALOG = "https://sharmaga4u-debug.github.io/personlawork/demos/classdesk/catalog.json"; // basic catalog + 2 host functions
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

export function inr(n) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
}
const newId = (p, now) => `${p}-${now.toISOString().slice(5, 10).replace("-", "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export class DeskAgent {
  /** @param {{store:{get:(k:string,d:any)=>any,set:(k:string,v:any)=>void}, lang?:string, now?:()=>Date}} o */
  constructor(o) {
    this.store = o.store;
    this.lang = o.lang || "en";
    this.now = o.now || (() => new Date());
    this.n = 0;
    this.current = [];
    this.filter = "all";
    if (this.store.get("batches", null) == null) this.loadSample();
  }
  t(k) {
    return t(this.lang, k);
  }
  loadSample() {
    this.store.set("batches", SAMPLE_BATCHES.map((b) => ({ ...b })));
    this.store.set("students", sampleStudents(ymOf(this.now())));
    this.store.set("bookings", []);
    this.store.set("payments", []);
  }
  centre() {
    return { name: "", wa: "", city: "", dueDay: 5, ...this.store.get("centre", {}) };
  }
  batches() {
    return this.store.get("batches", []);
  }
  students() {
    return this.store.get("students", []);
  }
  bookings() {
    return this.store.get("bookings", []);
  }
  batchName(id) {
    const b = this.batches().find((x) => x.id === id);
    return b ? `${b.course} · ${b.slot}` : "-";
  }
  dateText(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(this.lang === "te" ? "te-IN" : "en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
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
    if (view === "bookings") return this.swap([this.bookingsSurface()]);
    if (view === "fees") return this.swap([this.feesSurface()]);
    if (view === "setup") return this.swap([this.setupSurface()]);
    return this.swap([this.bookSurface()]);
  }

  // ---------- parent side ----------
  bookSurface() {
    const id = this.sid("book");
    const today = this.now().toISOString().slice(0, 10);
    const studs = this.students();
    const options = this.batches().map((b) => {
      const left = seatsLeft(b, studs);
      return { label: `${b.course} · ${b.slot} · ${left ? `${left} ${this.t("seats")}` : this.t("full")}`, value: b.id };
    });
    const checks = {
      name: { condition: { call: "required", args: { value: { path: "/form/name" } } }, message: this.t("name_req") },
      phone: { condition: { call: "regex", args: { value: { path: "/form/phone" }, pattern: "^[0-9]{10}$" } }, message: this.t("phone_bad") },
      batch: { condition: { call: "required", args: { value: { path: "/form/batch" } } }, message: this.t("batch_req") },
      date: { condition: { call: "required", args: { value: { path: "/form/date" } } }, message: this.t("date_bad") },
    };
    return create(id, [
      col("root", ["title", "sub", "c_form", "b_book", "status", "note"]),
      text("title", this.t("book_title")),
      text("sub", this.t("book_sub"), "caption"),
      card("c_form", "form"),
      col("form", ["f_batch", "f_date", "f_name", "f_grade", "f_phone"]),
      { id: "f_batch", component: "ChoicePicker", label: this.t("batch"), variant: "mutuallyExclusive", displayStyle: "checkbox", options, value: { path: "/form/batch" }, checks: [checks.batch] },
      { id: "f_date", component: "DateTimeInput", label: this.t("date"), enableDate: true, min: today, value: { path: "/form/date" }, checks: [checks.date] },
      field("f_name", this.t("student"), "/form/name", { checks: [checks.name] }),
      field("f_grade", this.t("grade"), "/form/grade"),
      field("f_phone", this.t("phone"), "/form/phone", { checks: [checks.phone] }),
      ...button("b_book", this.t("book_btn"), "book", {}, "primary", Object.values(checks)),
      text("status", { path: "/status" }, "caption"),
      text("note", this.t("sample"), "caption"),
    ], { form: { batch: [], date: "", name: "", grade: "", phone: "" }, status: "" });
  }

  bookedSurface(bk) {
    const id = this.sid("booked");
    return create(id, [
      col("root", ["c"]),
      card("c", "c_col"),
      col("c_col", ["title", "sub", "batch", "bid", "b_wa", "b_again"]),
      text("title", this.t("booked_title")),
      fmt("sub", this.t("booked_sub")),
      fmt("batch", this.t("booked_batch"), "caption"),
      fmt("bid", this.t("booked_id"), "caption"),
      ...button("b_wa", this.t("send_centre"), "sendCentre", { id: bk.id }, "primary"),
      ...button("b_again", this.t("book_another"), "bookAnother", {}, "borderless"),
    ], { b: { id: bk.id, name: bk.name, dateText: this.dateText(bk.date), batch: this.batchName(bk.batchId) } }, false);
  }

  // ---------- owner side ----------
  bookingsSurface() {
    const id = this.sid("bookings");
    const st = { booked: this.t("st_booked"), joined: this.t("st_joined"), cancelled: this.t("st_cancelled") };
    const list = this.bookings().map((b) => ({
      id: b.id,
      title: `${b.name}${b.grade ? ` · ${b.grade}` : ""}`,
      line: `${this.dateText(b.date)} · ${this.batchName(b.batchId)}`,
      meta: `${st[b.status] || b.status} · ${b.phone} · ${b.id}`,
      open: b.status === "booked",
    }));
    const isOpen = [{ condition: { path: "open" }, message: this.t("st_joined") + " / " + this.t("st_cancelled") }];
    return create(id, [
      col("root", list.length ? ["title", "list"] : ["title", "empty"]),
      text("title", this.t("bookings_title")),
      text("empty", this.t("bookings_empty"), "caption"),
      { id: "list", component: "List", children: { componentId: "bk", path: "/bookings" } },
      card("bk", "bk_col"),
      col("bk_col", ["bk_t", "bk_l", "bk_m", "bk_btns"]),
      fmt("bk_t", "**${title}**"),
      text("bk_l", { path: "line" }),
      text("bk_m", { path: "meta" }, "caption"),
      row("bk_btns", ["bk_join", "bk_cancel"]),
      ...button("bk_join", this.t("joined_btn"), "joinBooking", { id: { path: "id" } }, "primary", isOpen),
      ...button("bk_cancel", this.t("cancel_btn"), "cancelBooking", { id: { path: "id" } }, "borderless", isOpen),
    ], { bookings: list }, false);
  }

  feeRows() {
    const today = this.now();
    const { dueDay } = this.centre();
    const rows = this.students().map((s) => {
      const fs = feeStatus(s, today, dueDay);
      return {
        id: s.id,
        name: s.name,
        batch: this.batchName(s.batchId),
        due: fs.due,
        dueText: fs.due ? inr(fs.due) : this.t("nothing_due"),
        info: fs.months.length
          ? fs.months.map((m) => monthName(m, this.lang)).join(", ")
          : s.paidUpTo ? `${this.t("paid_to")} ${monthName(s.paidUpTo, this.lang)}` : this.t("not_paid"),
      };
    });
    const nowYm = ymOf(today);
    const collected = this.store.get("payments", []).filter((p) => p.date.startsWith(nowYm)).reduce((a, p) => a + p.amount, 0);
    const owing = rows.filter((r) => r.due > 0);
    const summary = {
      dueText: inr(owing.reduce((a, r) => a + r.due, 0)),
      dueCount: `${owing.length} ${this.t("due_students")}`,
      collectedText: inr(collected),
    };
    const shown = this.filter === "due" ? owing : this.filter === "paid" ? rows.filter((r) => !r.due) : rows;
    return { students: shown, summary, empty: shown.length ? "" : this.t("fees_empty") };
  }

  feesSurface() {
    const id = this.sid("fees");
    const hasDue = [{ condition: { call: "numeric", args: { value: { path: "due" }, min: 1 } }, message: this.t("nothing_due") }];
    const f = (key) => button(`f_${key}`, this.t(`f_${key}`), "filter", { f: key }, this.filter === key ? "primary" : "default");
    return create(id, [
      col("root", ["title", "c_sum", "bar", "list", "empty"]),
      text("title", this.t("fees_title")),
      card("c_sum", "sum"),
      row("sum", ["sum_due", "sum_col"], { justify: "spaceBetween" }),
      col("sum_due", ["sd_l", "sd_v", "sd_n"]),
      text("sd_l", this.t("due_total"), "caption"),
      fmt("sd_v", "## ${/summary/dueText}"),
      text("sd_n", { path: "/summary/dueCount" }, "caption"),
      col("sum_col", ["sc_l", "sc_v"], { align: "end" }),
      text("sc_l", this.t("collected"), "caption"),
      fmt("sc_v", "### ${/summary/collectedText}"),
      row("bar", ["f_all", "f_due", "f_paid", "b_add", "b_csv"], { align: "center" }),
      ...f("all"), ...f("due"), ...f("paid"),
      ...button("b_add", this.t("add_student"), "addStudent", {}, "borderless"),
      ...button("b_csv", this.t("export"), "exportCsv", {}, "borderless"),
      { id: "list", component: "List", children: { componentId: "st", path: "/students" } },
      card("st", "st_col"),
      col("st_col", ["st_top", "st_b", "st_i", "st_btns"]),
      row("st_top", ["st_n", "st_d"], { justify: "spaceBetween" }),
      fmt("st_n", "**${name}**"),
      fmt("st_d", "**${dueText}**"),
      text("st_b", { path: "batch" }, "caption"),
      text("st_i", { path: "info" }, "caption"),
      row("st_btns", ["st_remind", "st_pay", "st_rm"]),
      ...button("st_remind", this.t("remind"), "remind", { id: { path: "id" } }, "primary", hasDue),
      ...button("st_pay", this.t("mark_paid"), "pay", { id: { path: "id" } }, "default", hasDue),
      { id: "st_rm", component: "Modal", trigger: "st_rm_btn", content: "st_rm_box" },
      ...button("st_rm_btn", this.t("remove"), "askRemove", { id: { path: "id" } }, "borderless"),
      col("st_rm_box", ["st_rm_q", "st_rm_ok"]),
      fmt("st_rm_q", `${this.t("remove")}: **\${name}**?`),
      ...button("st_rm_ok", this.t("remove"), "removeStudent", { id: { path: "id" } }, "primary"),
      text("empty", { path: "/empty" }, "caption"),
    ], this.feeRows(), false);
  }

  studentSurface(prefill = {}) {
    const id = this.sid("student");
    const today = this.now().toISOString().slice(0, 10);
    const options = this.batches().map((b) => ({ label: `${b.course} · ${b.slot}`, value: b.id }));
    const batch = this.batches().find((b) => b.id === prefill.batchId);
    const checks = [
      { condition: { call: "required", args: { value: { path: "/stu/name" } } }, message: this.t("name_req") },
      { condition: { call: "regex", args: { value: { path: "/stu/phone" }, pattern: "^[0-9]{10}$" } }, message: this.t("phone_bad") },
      { condition: { call: "required", args: { value: { path: "/stu/batch" } } }, message: this.t("batch_req") },
      { condition: { call: "numeric", args: { value: { path: "/stu/fee" }, min: 0 } }, message: this.t("fee_bad") },
      { condition: { call: "required", args: { value: { path: "/stu/joined" } } }, message: this.t("date_bad") },
    ];
    return create(id, [
      col("root", ["title", "c", "btns", "status"]),
      text("title", this.t("stu_title")),
      card("c", "form"),
      col("form", ["s_name", "s_phone", "s_batch", "s_fee", "s_joined"]),
      field("s_name", this.t("student"), "/stu/name", { checks: [checks[0]] }),
      field("s_phone", this.t("phone"), "/stu/phone", { checks: [checks[1]] }),
      { id: "s_batch", component: "ChoicePicker", label: this.t("batch"), variant: "mutuallyExclusive", displayStyle: "checkbox", options, value: { path: "/stu/batch" } },
      field("s_fee", this.t("monthly_fee"), "/stu/fee", { variant: "number", checks: [checks[3]] }),
      { id: "s_joined", component: "DateTimeInput", label: this.t("joined_on"), enableDate: true, value: { path: "/stu/joined" } },
      row("btns", ["b_save", "b_back"]),
      ...button("b_save", this.t("save"), "saveStudent", {}, "primary", checks),
      ...button("b_back", this.t("back"), "backToFees", {}, "borderless"),
      text("status", { path: "/status" }, "caption"),
    ], {
      stu: { name: prefill.name || "", phone: prefill.phone || "", batch: batch ? [batch.id] : [], fee: batch ? String(batch.fee) : "", joined: today },
      bookingId: prefill.bookingId || "",
      status: "",
    });
  }

  setupSurface() {
    const id = this.sid("setup");
    const c = this.centre();
    const num = (path, min, max) => [{ condition: { call: "numeric", args: { value: { path }, min, max } }, message: `${min}–${max}` }];
    return create(id, [
      col("root", ["title", "c_centre", "c_batches", "c_data"]),
      text("title", this.t("setup_title")),
      card("c_centre", "centre"),
      col("centre", ["s_name", "s_wa", "s_city", "s_due", "b_save1", "status1"]),
      field("s_name", this.t("centre"), "/centre/name"),
      field("s_wa", this.t("centre_wa"), "/centre/wa", { placeholder: "91…",
        checks: [{ condition: { call: "regex", args: { value: { path: "/centre/wa" }, pattern: "^$|^\\+?[0-9 ]{8,16}$" } }, message: "91 98xxxxxxxx" }] }),
      field("s_city", this.t("city"), "/centre/city"),
      field("s_due", this.t("due_day"), "/centre/dueDay", { variant: "number", checks: num("/centre/dueDay", 1, 28) }),
      ...button("b_save1", this.t("save"), "saveCentre", {}, "primary"),
      text("status1", { path: "/status1" }, "caption"),
      card("c_batches", "bat"),
      col("bat", ["bat_h", "bat_s", "bat_list", "bat_btns", "status2"]),
      text("bat_h", this.t("batches_h")),
      text("bat_s", this.t("batches_sub"), "caption"),
      { id: "bat_list", component: "List", children: { componentId: "br", path: "/batches" } },
      col("br", ["br_1", "br_2"]),
      row("br_1", ["br_course", "br_slot"]),
      row("br_2", ["br_cap", "br_fee"]),
      field("br_course", this.t("course"), "course", { weight: 1 }),
      field("br_slot", this.t("slot"), "slot", { weight: 1 }),
      field("br_cap", this.t("capacity"), "capacity", { variant: "number", weight: 1 }),
      field("br_fee", this.t("fee"), "fee", { variant: "number", weight: 1 }),
      row("bat_btns", ["b_save2", "b_addb"]),
      ...button("b_save2", this.t("save"), "saveBatches", {}, "primary"),
      ...button("b_addb", this.t("add_batch"), "addBatch", {}, "borderless"),
      text("status2", { path: "/status2" }, "caption"),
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
    ], {
      centre: { name: c.name, wa: c.wa, city: c.city, dueDay: String(c.dueDay) },
      batches: this.batches().map((b) => ({ id: b.id, course: b.course, slot: b.slot, capacity: String(b.capacity), fee: String(b.fee) })),
      status1: "",
      status2: "",
    });
  }

  // ---------- actions ----------
  /** @param msg renderer->agent message  @param meta transport metadata {version, surfaces:{id: dataModel}} */
  handle(msg, meta) {
    const a = msg.action;
    if (!a) return [];
    const dm = meta?.surfaces?.[a.surfaceId] || {};
    const ctx = a.context || {};
    const today = this.now();
    switch (a.name) {
      case "book": {
        const res = cleanBooking(dm.form, this.batches(), today);
        if (res.errors) return [update(a.surfaceId, "/status", res.errors.map((k) => this.t(k)).join(" · "))];
        const bk = { id: newId("D", today), ...res.booking, status: "booked", created: today.toISOString() };
        this.store.set("bookings", [bk, ...this.bookings()].slice(0, 500));
        return this.swap([this.bookedSurface(bk)]);
      }
      case "sendCentre": {
        const bk = this.bookings().find((x) => x.id === ctx.id);
        return bk ? [callFn("openWhatsApp", { url: this.bookingUrl(bk) })] : [];
      }
      case "bookAnother":
        return this.swap([this.bookSurface()]);
      case "joinBooking": {
        const bk = this.bookings().find((x) => x.id === ctx.id && x.status === "booked");
        return bk ? this.swap([this.studentSurface({ name: bk.name, phone: bk.phone, batchId: bk.batchId, bookingId: bk.id })]) : [];
      }
      case "cancelBooking":
        this.setBooking(ctx.id, "cancelled");
        return this.swap([this.bookingsSurface()]);
      case "filter":
        this.filter = ["all", "due", "paid"].includes(ctx.f) ? ctx.f : "all";
        return this.swap([this.feesSurface()]);
      case "addStudent":
        return this.swap([this.studentSurface()]);
      case "backToFees":
        return this.swap([this.feesSurface()]);
      case "saveStudent": {
        const res = cleanStudent(dm.stu, this.batches());
        if (res.errors) return [update(a.surfaceId, "/status", res.errors.map((k) => this.t(k)).join(" · "))];
        this.store.set("students", [...this.students(), { id: newId("S", today), ...res.student }]);
        if (dm.bookingId) this.setBooking(dm.bookingId, "joined");
        this.filter = "all";
        return this.swap([this.feesSurface()]);
      }
      case "remind": {
        const s = this.students().find((x) => x.id === ctx.id);
        if (!s) return [];
        const fs = feeStatus(s, today, this.centre().dueDay);
        return fs.due ? [callFn("openWhatsApp", { url: this.reminderUrl(s, fs) })] : [];
      }
      case "pay": {
        const list = this.students();
        const i = list.findIndex((x) => x.id === ctx.id);
        if (i < 0 || !feeStatus(list[i], today, this.centre().dueDay).due) return [];
        const { student, payment } = payOneMonth(list[i], today);
        list[i] = student;
        this.store.set("students", list);
        this.store.set("payments", [...this.store.get("payments", []), payment].slice(-5000));
        return this.refreshFees(a.surfaceId);
      }
      case "removeStudent":
        this.store.set("students", this.students().filter((x) => x.id !== ctx.id));
        return this.refreshFees(a.surfaceId);
      case "exportCsv":
        return [callFn("downloadFile", { name: `fees-${ymOf(today)}.csv`, text: feesCsv(this.students(), this.batches(), today, this.centre().dueDay) })];
      case "saveCentre": {
        const c = dm.centre || {};
        const dueDay = Math.round(Number(c.dueDay));
        if (!(dueDay >= 1 && dueDay <= 28)) return [update(a.surfaceId, "/status1", `⚠ ${this.t("due_day")}`)];
        const wa = String(c.wa || "").replace(/[^0-9]/g, "");
        if (wa && (wa.length < 8 || wa.length > 15)) return [update(a.surfaceId, "/status1", `⚠ ${this.t("centre_wa")}`)];
        this.store.set("centre", { name: String(c.name || "").trim().slice(0, 80), wa, city: String(c.city || "").trim().slice(0, 60), dueDay });
        return [update(a.surfaceId, "/status1", this.t("saved_ok"))];
      }
      case "addBatch":
        return [update(a.surfaceId, "/batches", [...(dm.batches || []), { id: "", course: "", slot: "", capacity: "20", fee: "" }])];
      case "saveBatches": {
        const res = cleanBatches(dm.batches);
        if (res.errors) return [update(a.surfaceId, "/status2", this.t("rows_bad") + res.errors.join(", "))];
        const kept = new Set(res.batches.map((b) => b.id));
        const orphan = this.students().find((s) => !kept.has(s.batchId));
        if (orphan) return [update(a.surfaceId, "/status2", `⚠ ${this.t("batch_in_use")}: ${this.batchName(orphan.batchId)}`)];
        this.store.set("batches", res.batches);
        const fresh = this.setupSurface();
        fresh.createSurface.dataModel.status2 = this.t("saved_ok");
        return this.swap([fresh]);
      }
      case "loadSample":
        this.loadSample();
        return this.swap([this.setupSurface()]);
      case "clearAll":
        for (const k of ["batches", "students", "bookings", "payments", "centre"]) this.store.set(k, null);
        this.store.set("batches", []);
        return this.swap([this.setupSurface()]);
      default:
        return []; // askRemove, askClear: the Modal opens on the device, nothing to do here
    }
  }

  refreshFees(surfaceId) {
    const d = this.feeRows();
    return [update(surfaceId, "/students", d.students), update(surfaceId, "/summary", d.summary), update(surfaceId, "/empty", d.empty)];
  }
  setBooking(id, status) {
    this.store.set("bookings", this.bookings().map((b) => (b.id === id && b.status === "booked" ? { ...b, status } : b)));
  }

  waTo(num) {
    const d = String(num || "").replace(/\D/g, "");
    return d.length === 10 ? `91${d}` : d; // a bare 10-digit number is taken as Indian
  }
  bookingUrl(bk) {
    const c = this.centre();
    const lines = [
      `*${this.t("wa_booking")}* (${bk.id})`,
      `${bk.name}${bk.grade ? ` · ${bk.grade}` : ""}`,
      `${this.dateText(bk.date)}`,
      this.batchName(bk.batchId),
      `${this.t("phone").replace(/\s*\(.*\)$/, "")}: ${bk.phone}`,
    ];
    return `https://wa.me/${this.waTo(c.wa)}?text=${encodeURIComponent(lines.join("\n"))}`;
  }
  reminderUrl(s, fs) {
    const c = this.centre();
    const msg = this.t("reminder")
      .replace("${centre}", c.name || this.t("the_centre"))
      .replace("${amount}", inr(fs.due))
      .replace("${name}", s.name)
      .replace("${months}", fs.months.map((m) => monthName(m, this.lang)).join(", "));
    return `https://wa.me/${this.waTo(phone10(s.phone))}?text=${encodeURIComponent(msg)}`;
  }
}
