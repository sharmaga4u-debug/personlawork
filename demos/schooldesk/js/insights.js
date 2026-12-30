// SchoolDesk insights: every number on the dashboard is worked out HERE, in plain code, from the
// school's own data. An AI model (ai.js) may only explain these facts in words and pick from the
// next steps listed here; it never calculates, and its text is checked against these numbers.
import { isoDay, pastSchoolDays, feeDue, isSchoolDay, addDays } from "./school.js";

const pctOf = (p, t) => (t ? Math.round((p * 100) / t) : null);

/** Present / marked counts for a set of students on one day. */
function dayCount(att, day, students) {
  let p = 0;
  let t = 0;
  for (const s of students) {
    const m = att?.[day]?.[s.classId]?.[s.id];
    if (!m) continue;
    t++;
    if (m === "P") p++;
  }
  return { p, t };
}

/**
 * Looks at the school's data and returns:
 *   kpi     headline numbers
 *   charts  {attendance:[{label,value}], feesByClass:[...], enquiries:[...]} (label = day iso / class id / status)
 *   facts   [{id, kind, vars}]  things worth knowing, most important first
 *   steps   [{id, kind, ...target}] actions the principal could take, linked from facts
 * @param {{classes, students, att, enquiries}} data
 * @param {Date} today
 * @param {{classId?:string}} scope  limit to one class (a teacher's view)
 */
export function analyse(data, today, scope = {}) {
  const classes = (data.classes || []).filter((c) => !scope.classId || c.id === scope.classId);
  const classIds = new Set(classes.map((c) => c.id));
  const students = (data.students || []).filter((s) => classIds.has(s.classId));
  const att = data.att || {};
  const enquiries = scope.classId ? [] : data.enquiries || [];
  const day = isoDay(today);
  const days = pastSchoolDays(today, 10);
  const facts = [];
  const steps = [];
  const step = (kind, target) => {
    const id = `st${steps.length + 1}`;
    steps.push({ id, kind, ...target });
    return id;
  };

  // ---- attendance ----
  const series = days.map((d) => ({ label: d, value: pctOf(dayCount(att, d, students).p, dayCount(att, d, students).t) }))
    .filter((x) => x.value != null);
  let P = 0;
  let T = 0;
  for (const d of days) {
    const c = dayCount(att, d, students);
    P += c.p;
    T += c.t;
  }
  const avg10 = pctOf(P, T);
  const last5 = days.slice(-5).map((d) => dayCount(att, d, students));
  const prev5 = days.slice(-10, -5).map((d) => dayCount(att, d, students));
  const sum = (a) => a.reduce((x, y) => ({ p: x.p + y.p, t: x.t + y.t }), { p: 0, t: 0 });
  const thisWeek = pctOf(sum(last5).p, sum(last5).t);
  const lastWeek = pctOf(sum(prev5).p, sum(prev5).t);
  const todayC = dayCount(att, day, students);
  const unmarked = isSchoolDay(today) ? classes.filter((c) => !att?.[day]?.[c.id]).map((c) => c.id) : [];

  // absent several school days in a row, counting back from the latest marked day
  const checkDays = [...days, ...(Object.keys(att[day] || {}).length ? [day] : [])];
  const streaks = [];
  for (const s of students) {
    let n = 0;
    let since = null;
    for (let i = checkDays.length - 1; i >= 0; i--) {
      const m = att?.[checkDays[i]]?.[s.classId]?.[s.id];
      if (m === undefined) continue; // class not marked that day: skip, don't break the run
      if (m !== "A") break;
      n++;
      since = checkDays[i];
    }
    if (n >= 3) streaks.push({ studentId: s.id, classId: s.classId, days: n, since });
  }
  streaks.sort((a, b) => b.days - a.days);
  for (const st of streaks.slice(0, 3)) {
    facts.push({ id: `f${facts.length + 1}`, kind: "streak", vars: { student: st.studentId, cls: st.classId, n: st.days, since: st.since },
      step: scope.classId ? null : step("callParent", { studentId: st.studentId }) });
  }

  // class attendance over 10 days, lowest vs the school
  const byClass = classes.map((c) => {
    const ss = students.filter((s) => s.classId === c.id);
    let p = 0;
    let t = 0;
    for (const d of days) {
      const k = dayCount(att, d, ss);
      p += k.p;
      t += k.t;
    }
    return { classId: c.id, pct: pctOf(p, t) };
  }).filter((x) => x.pct != null);
  if (!scope.classId && byClass.length > 1 && avg10 != null) {
    const low = [...byClass].sort((a, b) => a.pct - b.pct)[0];
    if (low.pct <= avg10 - 5) facts.push({ id: `f${facts.length + 1}`, kind: "lowClass", vars: { cls: low.classId, pct: low.pct, avg: avg10 }, step: null });
  }
  if (thisWeek != null && lastWeek != null && Math.abs(thisWeek - lastWeek) >= 3) {
    facts.push({ id: `f${facts.length + 1}`, kind: thisWeek > lastWeek ? "attUp" : "attDown", vars: { now: thisWeek, before: lastWeek }, step: null });
  }
  if (unmarked.length && !scope.classId) {
    facts.push({ id: `f${facts.length + 1}`, kind: "unmarked", vars: { n: unmarked.length, of: classes.length }, step: null });
  }

  // ---- fees ----
  const clsById = Object.fromEntries(classes.map((c) => [c.id, c]));
  const fees = students.map((s) => ({ s, ...feeDue(s, clsById[s.classId], today) }));
  const owing = fees.filter((f) => f.amount > 0);
  const pending = owing.reduce((a, f) => a + f.amount, 0);
  // expected so far = every student's due terms (paid or not); collected = expected - pending
  let expected = 0;
  for (const f of fees) {
    const paidDue = (f.s.paidTerms || []).length;
    expected += (paidDue + f.terms.length) * (Number(clsById[f.s.classId]?.termFee) || 0);
  }
  const collectedPct = expected ? Math.round(((expected - pending) * 100) / expected) : null;
  const feesByClass = classes.map((c) => ({ label: c.id, value: owing.filter((f) => f.s.classId === c.id).reduce((a, f) => a + f.amount, 0) }));
  const two = owing.filter((f) => f.terms.length >= 2);
  if (!scope.classId && owing.length) {
    const top = [...feesByClass].sort((a, b) => b.value - a.value)[0];
    facts.push({ id: `f${facts.length + 1}`, kind: "feesTop", vars: { cls: top.label, amount: top.value, total: pending, owing: owing.length },
      step: step("openFees", { classId: top.label }) });
  }
  if (!scope.classId && two.length) {
    facts.push({ id: `f${facts.length + 1}`, kind: "feesTwo", vars: { n: two.length }, step: step("openFees", { classId: "all" }) });
  }

  // ---- admissions ----
  const count = (st) => enquiries.filter((e) => e.status === st).length;
  const enqChart = ["new", "contacted", "admitted", "closed"].map((st) => ({ label: st, value: count(st) }));
  const stale = enquiries.filter((e) => e.status === "new" && e.date <= isoDay(addDays(today, -2)));
  if (stale.length) facts.push({ id: `f${facts.length + 1}`, kind: "staleEnq", vars: { n: stale.length }, step: step("openEnquiries", {}) });
  const decided = count("admitted") + count("closed");
  if (decided) facts.push({ id: `f${facts.length + 1}`, kind: "conversion", vars: { admitted: count("admitted"), decided }, step: null });

  return {
    kpi: {
      students: students.length,
      todayPresent: todayC.p,
      todayMarked: todayC.t,
      classesMarked: classes.filter((c) => att?.[day]?.[c.id]).length,
      classes: classes.length,
      avg10,
      thisWeek,
      lastWeek,
      pending,
      owing: owing.length,
      collectedPct,
      newEnq: count("new"),
    },
    charts: { attendance: series, feesByClass, enquiries: enqChart },
    facts,
    steps,
  };
}

/**
 * Words for a fact. `nameOf(studentId)` decides how students appear: their name on the screen,
 * or a code like [S7] when the text goes to an AI model (names stay on the device).
 */
export function factText(f, tr, { nameOf, classOf, day, money }) {
  const v = f.vars;
  const fill = (key, map) => Object.entries(map).reduce((s, [k, x]) => s.split(`\${${k}}`).join(String(x)), tr(key));
  switch (f.kind) {
    case "streak": return fill("f_streak", { who: nameOf(v.student), cls: classOf(v.cls), n: v.n, since: day(v.since) });
    case "lowClass": return fill("f_lowclass", { cls: classOf(v.cls), pct: v.pct, avg: v.avg });
    case "attUp": return fill("f_att_up", { now: v.now, before: v.before });
    case "attDown": return fill("f_att_down", { now: v.now, before: v.before });
    case "unmarked": return fill("f_unmarked", { n: v.n, of: v.of });
    case "feesTop": return fill("f_fees_top", { cls: classOf(v.cls), amount: money(v.amount), total: money(v.total), owing: v.owing });
    case "feesTwo": return fill("f_fees_two", { n: v.n });
    case "staleEnq": return fill("f_stale_enq", { n: v.n });
    case "conversion": return fill("f_conversion", { admitted: v.admitted, decided: v.decided });
    default: return "";
  }
}
