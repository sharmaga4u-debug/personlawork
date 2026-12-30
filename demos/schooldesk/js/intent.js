// Understands what a person types or says ("Student B and D absent", "notice to class 6: holiday
// tomorrow", "is my child present today?") and turns it into an intent for the agent.
// Rule-based and free: no AI service. It knows a fixed set of phrasings in English plus common Telugu
// words. An AI model could replace parse() later; the agent and the access rules would not change.

/** Names people may type or say to sign in (demo). A real school uses phone number + OTP instead. */
export const SIGN_IN_NAMES = {
  "u-pr": ["demo principal", "principal", "ప్రిన్సిపాల్"],
  "u-t1": ["demo teacher 1", "teacher 1", "teacher one", "class 5 teacher", "టీచర్ 1"],
  "u-t2": ["demo teacher 2", "teacher 2", "teacher two", "class 6 teacher", "టీచర్ 2"],
  "u-p1": ["parent of demo student a", "parent of student a", "parent a", "student a parent"],
  "u-p2": ["parent of demo student g", "parent of student g", "parent g", "student g parent"],
};

export const norm = (s) => String(s ?? "").toLowerCase().replace(/[.,!?;"'()]/g, " ").replace(/\s+/g, " ").trim();

/** Which demo user does this name mean? Longest matching phrase wins. Returns a user id or null. */
export function matchName(text) {
  const t = norm(text);
  if (!t) return null;
  let best = null;
  let len = 0;
  for (const [id, names] of Object.entries(SIGN_IN_NAMES)) {
    for (const n of names) {
      if ((t === n || t.includes(n)) && n.length > len) {
        best = id;
        len = n.length;
      }
    }
  }
  return best;
}

const has = (t, ...words) => words.some((w) => t.includes(w));
const W = {
  absent: ["absent", "not present", "not come", "didn't come", "did not come", "గైర్హాజరు", "రాలేదు"],
  allPresent: ["all present", "everyone present", "everybody present", "అందరూ హాజరు", "అందరూ వచ్చారు"],
  fees: ["fee", "fees", "due", "owe", "ఫీజు", "బాకీ"],
  attendance: ["attendance", "present", "హాజరు"],
  homework: ["homework", "home work", "హోంవర్క్"],
  notice: ["notice", "notices", "announcement", "నోటీసు"],
  enquiry: ["enquir", "inquir", "admission", "ఎంక్వైరీ", "అడ్మిషన్"],
  home: ["home", "dashboard", "summary", "today", "హోమ్"],
  child: ["my child", "my son", "my daughter", "నా పిల్ల", "మా అబ్బాయి", "మా అమ్మాయి"],
  help: ["help", "what can i", "how do i", "సహాయం"],
  signOut: ["sign out", "log out", "logout", "signout"],
};

/** Class names said in different ways: "class 5", "5th", "5-a", "class 5 a" -> class id by grade number. */
export function findClass(t, classes) {
  const m = t.match(/(?:class|grade|క్లాస్)\s*(\d{1,2})|(\d{1,2})\s*(?:st|nd|rd|th)\b|\b(\d{1,2})\s*-?\s*a\b/);
  const n = m && (m[1] || m[2] || m[3]);
  if (!n) return null;
  return classes.find((c) => new RegExp(`\\b${n}\\b`).test(c.name))?.id || null;
}

/**
 * Students named in a sentence, from one class: "student b", "b and d", "roll 2", "demo student c".
 * Single letters are only taken after "student(s)" or in a list after it, so "a" in normal speech is ignored.
 */
export function findStudents(t, students) {
  const out = new Set();
  const letterOf = (s) => s.name.match(/ ([A-Z])$/)?.[1]?.toLowerCase();
  for (const m of t.matchAll(/roll\s*(?:no\s*)?(\d{1,2})/g)) {
    for (const s of students) if (s.roll === Number(m[1])) out.add(s.id);
  }
  const list = t.match(/students?\s+((?:[a-z](?:\s*(?:,|and|&|మరియు)\s*|\s+))*[a-z])\b/);
  if (list) {
    for (const L of list[1].split(/\s*(?:,|and|&|మరియు)\s*|\s+/)) {
      for (const s of students) if (letterOf(s) === L) out.add(s.id);
    }
  }
  for (const s of students) if (t.includes(norm(s.name))) out.add(s.id);
  return [...out];
}

/**
 * text -> { intent, ...args }. user decides what makes sense (a parent saying "fees" means their child's fees).
 * The agent still checks every intent against the access rules before doing anything.
 */
export function parse(text, user, { classes = [], students = [] } = {}) {
  const t = norm(text);
  if (!t) return { intent: "empty" };
  if (has(t, ...W.signOut)) return { intent: "signOut" };
  if (has(t, ...W.help)) return { intent: "help" };

  // notice to <class|all>: <message>
  const nm = String(text).match(/^\s*(?:post\s+(?:a\s+)?)?(?:notice|announcement|నోటీసు)\s*(?:to\s+([^:–-]+?))?\s*[:–-]\s*(.+)$/i);
  if (nm) {
    const to = nm[1] && !/all|every/i.test(nm[1]) ? findClass(norm(nm[1]), classes) || "?" : "all";
    return { intent: "postNotice", to, text: nm[2].trim() };
  }
  // homework <subject>: <text>
  const hm = String(text).match(/^\s*(?:give\s+)?(?:homework|home work|hw|హోంవర్క్)\s+(?:for\s+)?([^:–-]{1,30}?)\s*[:–-]\s*(.+)$/i);
  if (hm) return { intent: "postHomework", subject: hm[1].trim(), text: hm[2].trim() };

  if (user?.role === "teacher") {
    const mine = students.filter((s) => s.classId === user.classId);
    if (has(t, ...W.allPresent)) return { intent: "markAttendance", absent: [] };
    if (has(t, ...W.absent)) {
      const absent = findStudents(t, students);
      return { intent: "markAttendance", absent, outside: absent.filter((id) => !mine.some((s) => s.id === id)) };
    }
  } else if (has(t, ...W.absent) && findStudents(t, students).length) {
    return { intent: "markAttendance", absent: findStudents(t, students), outside: [] }; // agent will refuse for non-teachers
  }

  if (user?.role === "parent") {
    if (has(t, ...W.fees)) return { intent: "childFees" };
    if (has(t, ...W.homework)) return { intent: "childHomework" };
    if (has(t, ...W.notice)) return { intent: "open", view: "notices" };
    if (has(t, ...W.enquiry)) return { intent: "open", view: "enquire" };
    if (has(t, ...W.attendance, ...W.child, "school today", "today")) return { intent: "childToday" };
  }

  if (has(t, ...W.fees)) return { intent: "fees", classId: findClass(t, classes) };
  if (has(t, ...W.enquiry)) return { intent: "open", view: "enquiries" };
  if (has(t, ...W.homework)) return { intent: "open", view: "homework" };
  if (has(t, ...W.notice)) return { intent: "open", view: "notices" };
  if (has(t, ...W.attendance)) return { intent: "open", view: user?.role === "teacher" ? "attendance" : "home" };
  if (has(t, ...W.home)) return { intent: "open", view: "home" };
  return { intent: "unknown" };
}

/** Example commands shown in Help, per role. */
export const EXAMPLES = {
  principal: ["fees due in class 5", "show admission enquiries", "notice to class 6: school trip on Friday", "notice to all: holiday on Monday"],
  teacher: ["student B and D absent", "all present", "homework maths: exercise 4.2", "notice to class: bring drawing book"],
  parent: ["is my child present today?", "fees", "homework", "notices"],
};
