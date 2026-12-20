// ClassDesk data rules: batches, demo-class bookings, students and monthly fees.
// Plain functions so they can be tested without a browser. Money is in whole rupees.

/** SAMPLE batches for the demo. A real centre replaces them in Setup. Fees are not real prices. */
export const SAMPLE_BATCHES = [
  { id: "b1", course: "Maths · Class 9–10", slot: "Mon, Wed, Fri · 5–6 pm", capacity: 20, fee: 1500 },
  { id: "b2", course: "Science · Class 9–10", slot: "Tue, Thu, Sat · 5–6 pm", capacity: 20, fee: 1500 },
  { id: "b3", course: "Spoken English", slot: "Sat, Sun · 10–11 am", capacity: 15, fee: 1200 },
  { id: "b4", course: "Maths · Class 6–8", slot: "Mon–Fri · 4–5 pm", capacity: 25, fee: 1000 },
];

/** SAMPLE students (made-up names, 0000… phone numbers) so the Fees screen is not empty in the demo. */
export function sampleStudents(nowYm) {
  const m = (k) => addMonths(nowYm, k);
  return [
    { id: "s1", name: "Demo Student A", phone: "0000000001", batchId: "b1", fee: 1500, joined: m(-4), paidUpTo: m(0) },
    { id: "s2", name: "Demo Student B", phone: "0000000002", batchId: "b1", fee: 1500, joined: m(-3), paidUpTo: m(-1) },
    { id: "s3", name: "Demo Student C", phone: "0000000003", batchId: "b2", fee: 1350, joined: m(-2), paidUpTo: m(-2) },
    { id: "s4", name: "Demo Student D", phone: "0000000004", batchId: "b3", fee: 1200, joined: m(0), paidUpTo: null },
    { id: "s5", name: "Demo Student E", phone: "0000000005", batchId: "b4", fee: 1000, joined: m(-1), paidUpTo: m(0) },
  ];
}

// ---------- months as "YYYY-MM" ----------
const YM = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const isYm = (s) => typeof s === "string" && YM.test(s);
export function ymOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
function idx(ym) {
  const [, y, m] = ym.match(YM);
  return Number(y) * 12 + Number(m) - 1;
}
function fromIdx(i) {
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
export function addMonths(ym, k) {
  return fromIdx(idx(ym) + k);
}
export function monthName(ym, lang = "en") {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString(lang === "te" ? "te-IN" : "en-IN", { month: "short", year: "numeric" });
}

/**
 * Months a student still owes, oldest first.
 * The current month counts only from the centre's due day (e.g. the 5th) onwards.
 */
export function dueMonths(student, today, dueDay = 5) {
  if (!isYm(student.joined)) return [];
  const nowYm = ymOf(today);
  const last = today.getDate() >= dueDay ? idx(nowYm) : idx(nowYm) - 1;
  const first = isYm(student.paidUpTo) ? idx(student.paidUpTo) + 1 : idx(student.joined);
  const out = [];
  for (let i = first; i <= last && out.length < 36; i++) out.push(fromIdx(i));
  return out;
}

export function feeStatus(student, today, dueDay) {
  const months = dueMonths(student, today, dueDay);
  return { months, due: months.length * (Number(student.fee) || 0) };
}

/** Records one month's payment (the oldest unpaid month). Returns the new student and the payment. */
export function payOneMonth(student, today) {
  const month = isYm(student.paidUpTo) ? addMonths(student.paidUpTo, 1) : student.joined;
  const payment = { studentId: student.id, month, amount: Number(student.fee) || 0, date: today.toISOString().slice(0, 10) };
  return { student: { ...student, paidUpTo: month }, payment };
}

export function seatsLeft(batch, students) {
  return Math.max(0, (Number(batch.capacity) || 0) - students.filter((s) => s.batchId === batch.id).length);
}

// ---------- cleaning input (never trust the screen) ----------
const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
export const phone10 = (v) => String(v ?? "").replace(/\D/g, "").slice(-10);
export const validPhone = (v) => /^[0-9]{10}$/.test(String(v ?? ""));
const first = (v) => (Array.isArray(v) ? v[0] : v);
const intIn = (v, lo, hi) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};

/** Returns {booking} or {errors:[keys]} */
export function cleanBooking(form, batches, today) {
  const errors = [];
  const name = str(form?.name, 80);
  const grade = str(form?.grade, 40);
  const phone = String(form?.phone ?? "").trim();
  const batchId = first(form?.batch);
  const date = String(form?.date ?? "").slice(0, 10);
  if (!name) errors.push("name_req");
  if (!validPhone(phone)) errors.push("phone_bad");
  if (!batches.some((b) => b.id === batchId)) errors.push("batch_req");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today.toISOString().slice(0, 10)) errors.push("date_bad");
  if (errors.length) return { errors };
  return { booking: { name, grade, phone, batchId, date } };
}

export function cleanStudent(f, batches) {
  const errors = [];
  const name = str(f?.name, 80);
  const phone = String(f?.phone ?? "").trim();
  const batchId = first(f?.batch);
  const fee = intIn(f?.fee, 0, 1000000);
  const joined = String(f?.joined ?? "").slice(0, 7);
  if (!name) errors.push("name_req");
  if (!validPhone(phone)) errors.push("phone_bad");
  if (!batches.some((b) => b.id === batchId)) errors.push("batch_req");
  if (fee == null) errors.push("fee_bad");
  if (!isYm(joined)) errors.push("date_bad");
  if (errors.length) return { errors };
  return { student: { name, phone, batchId, fee, joined, paidUpTo: null } };
}

/** Batches typed in Setup. Returns {batches} or {errors:[row numbers]} */
export function cleanBatches(rows) {
  const errors = [];
  const out = [];
  (Array.isArray(rows) ? rows : []).slice(0, 50).forEach((r, i) => {
    const course = str(r?.course, 60);
    const slot = str(r?.slot, 60);
    const capacity = intIn(r?.capacity, 1, 500);
    const fee = intIn(r?.fee, 0, 1000000);
    if (!course && !slot) return; // empty row: drop it
    if (!course || capacity == null || fee == null) errors.push(i + 1);
    else out.push({ id: /^b[0-9a-z]{1,12}$/.test(r?.id) ? r.id : `b${Date.now().toString(36)}${i}`, course, slot, capacity, fee });
  });
  return errors.length ? { errors } : { batches: out };
}

// ---------- export ----------
const csvCell = (v) => {
  const s = String(v ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // stop spreadsheet formulas
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export function feesCsv(students, batches, today, dueDay) {
  const byId = Object.fromEntries(batches.map((b) => [b.id, b]));
  const head = ["name", "phone", "batch", "monthly_fee", "joined", "paid_up_to", "months_due", "amount_due"];
  const rows = students.map((s) => {
    const st = feeStatus(s, today, dueDay);
    const b = byId[s.batchId];
    return [s.name, s.phone, b ? `${b.course} (${b.slot})` : "", s.fee, s.joined, s.paidUpTo || "", st.months.join(" "), st.due];
  });
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}
