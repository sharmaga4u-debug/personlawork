// SchoolDesk data rules: classes, students, attendance, homework, notices, term fees, admission
// enquiries, and WHO MAY DO WHAT (roles). Plain functions so they can be tested without a browser.
// Everything here is SAMPLE data for a made-up school. Fees are not real prices. Money is in whole rupees.

// ---------- roles and access ----------
// A2UI itself has no logins or roles: it only describes screens. Access is decided here, by the
// agent, before any screen is sent and again for every button press (hiding a button is not security).

/** Screens (tabs) each role may open, in tab order. */
export const VIEWS = {
  principal: ["home", "enquiries", "fees", "notices"],
  teacher: ["attendance", "homework", "notices"],
  parent: ["child", "notices", "enquire"],
};

/** Actions each role may run. Anything not listed here is refused for everyone. */
export const ACTIONS = {
  // principal
  setEnquiry: ["principal"],
  callEnquiry: ["principal"],
  feeFilter: ["principal"],
  payTerm: ["principal"],
  remindFee: ["principal"],
  deleteNotice: ["principal"],
  loadSample: ["principal"],
  clearAll: ["principal"],
  aiStep: ["principal"], // a suggested next step from the dashboard briefing (looked up by id, never taken from the AI)
  // teacher
  saveAttendance: ["teacher"],
  allPresent: ["teacher"],
  tellParent: ["teacher"],
  postHomework: ["teacher"],
  // both
  postNotice: ["principal", "teacher"],
  // parent
  submitEnquiry: ["parent"],
  enquireAgain: ["parent"],
};

/** Demo sign-ins. In a real school each person logs in (phone OTP) and the server knows their role. */
export const DEMO_USERS = [
  { id: "u-pr", role: "principal", name: "Demo Principal" },
  { id: "u-t1", role: "teacher", name: "Demo Teacher 1", classId: "c5a" },
  { id: "u-t2", role: "teacher", name: "Demo Teacher 2", classId: "c6a" },
  { id: "u-p1", role: "parent", name: "Parent of Demo Student A", studentId: "s1" },
  { id: "u-p2", role: "parent", name: "Parent of Demo Student G", studentId: "s7" },
];

export const canView = (user, view) => !!user && (VIEWS[user.role] || []).includes(view);

/**
 * May this user run this action on this target?
 * target: { classId?, studentId?, to? } (what the action touches, looked up by the agent from stored data,
 * never taken from the screen). Teachers are limited to their own class, parents to their own child.
 */
export function allowed(user, action, target = {}) {
  if (!user || !(ACTIONS[action] || []).includes(user.role)) return false;
  if (user.role === "teacher") {
    if (target.classId !== undefined && target.classId !== user.classId) return false;
    if (target.to !== undefined && target.to !== user.classId) return false; // teachers post to their class only
  }
  if (user.role === "parent" && target.studentId !== undefined && target.studentId !== user.studentId) return false;
  return true;
}

// ---------- SAMPLE school ----------
export const SAMPLE_SCHOOL = { name: "Sunrise Demo School", city: "Hyderabad (sample)", wa: "" };

export const SAMPLE_CLASSES = [
  { id: "c1a", name: "Class 1-A", termFee: 12000 },
  { id: "c3a", name: "Class 3-A", termFee: 13000 },
  { id: "c5a", name: "Class 5-A", termFee: 15000 },
  { id: "c6a", name: "Class 6-A", termFee: 15000 },
  { id: "c8a", name: "Class 8-A", termFee: 17000 },
  { id: "c10a", name: "Class 10-A", termFee: 18000 },
];

const NAMES = "ABCDEFGHIJKLMNOPQRSTUVWX".split("");
const CLASS_OF = ["c5a", "c5a", "c5a", "c5a", "c1a", "c1a", "c6a", "c6a", "c6a", "c6a", "c1a", "c1a",
  "c3a", "c3a", "c3a", "c3a", "c8a", "c8a", "c8a", "c8a", "c10a", "c10a", "c10a", "c10a"];
/** 24 made-up students, 4 per class, 0000… phone numbers. paidTerms is filled in by sampleData(). */
export const SAMPLE_STUDENTS = NAMES.map((L, i) => ({
  id: `s${i + 1}`,
  name: `Demo Student ${L}`,
  classId: CLASS_OF[i],
  roll: (i % 4) + 1,
  parentPhone: `00000000${String(i + 1).padStart(2, "0")}`,
  paidTerms: [],
}));

// ---------- dates ----------
export const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d, k) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k, 12);
export const isSchoolDay = (d) => d.getDay() !== 0; // Mon–Sat (sample rule)

/** Last n school days before today (not including today), oldest first. */
export function pastSchoolDays(today, n) {
  const out = [];
  for (let k = 1; out.length < n && k < 60; k++) {
    const d = addDays(today, -k);
    if (isSchoolDay(d)) out.unshift(isoDay(d));
  }
  return out;
}

// ---------- term fees ----------
/** The academic year starts in June. Three terms, due on the 15th of Jun, Oct and Jan (sample rule). */
export function terms(today) {
  const y = today.getMonth() >= 5 ? today.getFullYear() : today.getFullYear() - 1;
  return [
    { id: "T1", due: `${y}-06-15` },
    { id: "T2", due: `${y}-10-15` },
    { id: "T3", due: `${y + 1}-01-15` },
  ];
}
export function dueTerms(student, today) {
  const day = isoDay(today);
  return terms(today).filter((t) => t.due <= day && !(student.paidTerms || []).includes(t.id)).map((t) => t.id);
}
export function feeDue(student, cls, today) {
  const due = dueTerms(student, today);
  return { terms: due, amount: due.length * (Number(cls?.termFee) || 0) };
}

// ---------- attendance ----------
/** att: { "YYYY-MM-DD": { classId: { studentId: "P" | "A" } } } */
export function attendanceOf(att, studentId, classId, fromDay, toDay) {
  let present = 0;
  let absent = 0;
  for (const [day, byClass] of Object.entries(att || {})) {
    if (day < fromDay || day > toDay) continue;
    const mark = byClass?.[classId]?.[studentId];
    if (mark === "P") present++;
    else if (mark === "A") absent++;
  }
  const days = present + absent;
  return { present, absent, days, pct: days ? Math.round((present * 100) / days) : null };
}

/** Today's summary for the principal: classes marked, present / total. */
export function todaySummary(att, classes, students, day) {
  const byClass = att?.[day] || {};
  let present = 0;
  let total = 0;
  for (const c of classes) {
    const marks = byClass[c.id];
    if (!marks) continue;
    for (const s of students.filter((x) => x.classId === c.id)) {
      if (marks[s.id] === "P") present++;
      if (marks[s.id]) total++;
    }
  }
  return { marked: classes.filter((c) => byClass[c.id]).length, classes: classes.length, present, total };
}

/**
 * Sample data: 20 past school days of attendance, fees partly paid, homework, notices, enquiries.
 * A few patterns are built in on purpose so the dashboard has something to find: Demo Student G
 * absent the last 3 school days, Class 8-A attending less, some parents owing two terms,
 * new admission enquiries waiting more than 2 days.
 */
export function sampleData(today) {
  const days = pastSchoolDays(today, 20);
  const att = {};
  days.forEach((day, di) => {
    att[day] = {};
    for (const c of SAMPLE_CLASSES) {
      att[day][c.id] = {};
      SAMPLE_STUDENTS.filter((s) => s.classId === c.id).forEach((s, si) => {
        let absent = (di + si * 3) % 7 === 0;
        if (c.id === "c8a") absent = (di + si) % 3 === 0; // lower attendance in one class
        if (s.id === "s7") absent = di >= days.length - 3 ? true : di % 9 === 0; // 3 days in a row, recently
        att[day][c.id][s.id] = absent ? "A" : "P";
      });
    }
  });
  // this morning: four classes have already marked attendance (Class 5-A and 6-A are left for the demo teachers)
  if (isSchoolDay(today)) {
    const day = isoDay(today);
    att[day] = {};
    for (const c of SAMPLE_CLASSES.filter((x) => !["c5a", "c6a"].includes(x.id))) {
      att[day][c.id] = {};
      SAMPLE_STUDENTS.filter((s) => s.classId === c.id).forEach((s, si) => (att[day][c.id][s.id] = si === 2 && c.id === "c8a" ? "A" : "P"));
    }
  }
  const ts = terms(today).filter((t) => t.due <= isoDay(today)).map((t) => t.id);
  const students = SAMPLE_STUDENTS.map((s, i) => ({
    ...s,
    paidTerms: [17, 21].includes(i) ? ts.slice(0, -2) : i % 3 === 0 ? ts.slice(0, -1) : ts.slice(),
  }));
  const d = (k) => isoDay(addDays(today, k));
  return {
    school: { ...SAMPLE_SCHOOL },
    classes: SAMPLE_CLASSES.map((c) => ({ ...c })),
    students,
    att,
    homework: [
      { id: "H-1", classId: "c5a", date: d(-1), subject: "Maths", text: "Sample: exercise 4.2, questions 1–10.", by: "Demo Teacher 1" },
      { id: "H-2", classId: "c5a", date: d(-2), subject: "English", text: "Sample: write 5 sentences about your family.", by: "Demo Teacher 1" },
      { id: "H-3", classId: "c6a", date: d(-1), subject: "Science", text: "Sample: draw and label a plant cell.", by: "Demo Teacher 2" },
    ],
    notices: [
      { id: "N-1", date: d(-3), to: "all", title: "Parent–teacher meeting (sample)", text: "Sample notice: PTM on Saturday, 10 am to 12 noon.", by: "Demo Principal" },
      { id: "N-2", date: d(-1), to: "c5a", title: "Bring drawing book (sample)", text: "Sample notice for Class 5-A: bring a drawing book on Monday.", by: "Demo Teacher 1" },
    ],
    enquiries: [
      { id: "E-1", child: "Demo Child X", grade: "Class 1", parent: "Demo Parent X", phone: "0000000091", status: "new", date: d(-2) },
      { id: "E-2", child: "Demo Child Y", grade: "Class 6", parent: "Demo Parent Y", phone: "0000000092", status: "contacted", date: d(-5) },
      { id: "E-3", child: "Demo Child Z", grade: "LKG", parent: "Demo Parent Z", phone: "0000000093", status: "new", date: d(-4) },
      { id: "E-4", child: "Demo Child W", grade: "Class 3", parent: "Demo Parent W", phone: "0000000094", status: "admitted", date: d(-12) },
      { id: "E-5", child: "Demo Child V", grade: "UKG", parent: "Demo Parent V", phone: "0000000095", status: "admitted", date: d(-15) },
      { id: "E-6", child: "Demo Child U", grade: "Class 8", parent: "Demo Parent U", phone: "0000000096", status: "closed", date: d(-18) },
      { id: "E-7", child: "Demo Child T", grade: "Nursery", parent: "Demo Parent T", phone: "0000000097", status: "new", date: d(0) },
    ],
  };
}

// ---------- cleaning input (never trust the screen) ----------
const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
export const validPhone = (v) => /^[0-9]{10}$/.test(String(v ?? "").trim());
const first = (v) => (Array.isArray(v) ? v[0] : v);

export function cleanEnquiry(f) {
  const errors = [];
  const child = str(f?.child, 80);
  const grade = str(first(f?.grade), 20);
  const parent = str(f?.parent, 80);
  const phone = String(f?.phone ?? "").trim();
  if (!child) errors.push("name_req");
  if (!grade) errors.push("grade_req");
  if (!validPhone(phone)) errors.push("phone_bad");
  return errors.length ? { errors } : { enquiry: { child, grade, parent, phone } };
}

export function cleanNotice(f, classes, user) {
  const errors = [];
  const title = str(f?.title, 80);
  const text = str(f?.text, 600);
  const to = user?.role === "teacher" ? user.classId : str(first(f?.to), 10) || "all";
  if (!title) errors.push("title_req");
  if (!text) errors.push("text_req");
  if (to !== "all" && !classes.some((c) => c.id === to)) errors.push("to_bad");
  return errors.length ? { errors } : { notice: { title, text, to } };
}

export function cleanHomework(f) {
  const errors = [];
  const subject = str(f?.subject, 40);
  const text = str(f?.text, 600);
  if (!subject) errors.push("subject_req");
  if (!text) errors.push("text_req");
  return errors.length ? { errors } : { homework: { subject, text } };
}

/** Attendance rows from the screen -> { studentId: "P"|"A" } for students of that class only. */
export function cleanAttendance(rows, students, classId) {
  const mine = new Set(students.filter((s) => s.classId === classId).map((s) => s.id));
  const out = {};
  for (const r of Array.isArray(rows) ? rows : []) {
    if (mine.has(r?.id)) out[r.id] = r.present === true ? "P" : "A";
  }
  for (const id of mine) if (!(id in out)) out[id] = "A";
  return out;
}

/** Notices a user may read: everyone sees "all"; a teacher also sees their class; a parent their child's class. */
export function noticesFor(user, notices, students) {
  if (!user) return [];
  if (user.role === "principal") return notices;
  const cls = user.role === "teacher" ? user.classId : students.find((s) => s.id === user.studentId)?.classId;
  return notices.filter((n) => n.to === "all" || n.to === cls);
}
