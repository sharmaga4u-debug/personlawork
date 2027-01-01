/* Shared sample content for the school website templates.
   Everything here is SAMPLE text. The school name can be previewed with
   ?school=Name in the address bar or the box on the gallery page; it is kept
   only in this browser (localStorage), never sent or saved anywhere else. */
(function () {
  "use strict";

  var DEFAULT_NAME = "Sunrise Demo School";
  var qs = new URLSearchParams(location.search);
  var fromUrl = (qs.get("school") || "").trim().slice(0, 60);
  if (fromUrl) { try { localStorage.setItem("ss-name", fromUrl); } catch (e) {} }
  var saved = "";
  try { saved = localStorage.getItem("ss-name") || ""; } catch (e) {}
  var name = fromUrl || saved || DEFAULT_NAME;

  var words = name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  var skip = { of: 1, the: 1, and: 1, high: 1, school: 1 };
  var initials = words.filter(function (w) { return !skip[w.toLowerCase()]; }).slice(0, 2)
    .map(function (w) { return w[0].toUpperCase(); }).join("") || "S";

  var S = {
    name: name,
    initials: initials,
    tagline: "Learning with care, growing with confidence",
    since: "Est. 1998",
    classes: "Nursery to Class 10",
    board: "State Board",
    address: "School Road, Your Town, Telangana 500000",
    phone: "+91 00000 00000",
    email: "office@yourschool.example",
    hours: "Mon to Sat, 8:30 am to 3:30 pm",
    principal: "The Principal",
    message: "Every child who walks through our gate is known by name. We keep classes small, teachers close and parents informed, so that children learn with confidence and grow up kind, curious and responsible.",
    stats: [
      { n: "25+", t: "Years of teaching" },
      { n: "850", t: "Students" },
      { n: "40", t: "Teachers" },
      { n: "1:25", t: "Teacher to student" }
    ],
    notices: [
      { d: "06 Jan", t: "School reopens after Sankranti holidays on 19 January." },
      { d: "10 Jan", t: "Admissions open for 2027-28, Nursery to Class 9." },
      { d: "24 Jan", t: "Republic Day celebrations: parents are welcome at 8 am." },
      { d: "02 Feb", t: "Class 10 pre-final exams begin. Timetable on the notice board." }
    ],
    events: [
      { d: "26", m: "Jan", t: "Republic Day", s: "Flag hoisting, march past and cultural programme" },
      { d: "14", m: "Feb", t: "Science Fair", s: "Projects by Classes 6 to 10, open to parents" },
      { d: "08", m: "Mar", t: "Annual Day", s: "Dance, drama and prize distribution" }
    ],
    programs: [
      { i: "🧸", t: "Pre-primary", s: "Nursery, LKG, UKG", d: "Play-based learning, phonics, numbers, rhymes and lots of outdoor time." },
      { i: "📘", t: "Primary", s: "Classes 1 to 5", d: "Strong reading, writing and maths, with English, Telugu and Hindi." },
      { i: "🔬", t: "Middle school", s: "Classes 6 to 8", d: "Science labs, computers, projects and regular feedback to parents." },
      { i: "🎓", t: "High school", s: "Classes 9 and 10", d: "Board exam preparation, weekly tests and personal guidance." }
    ],
    facilities: [
      { i: "🔬", t: "Science labs" },
      { i: "💻", t: "Computer lab" },
      { i: "📚", t: "Library" },
      { i: "⚽", t: "Playground" },
      { i: "🚌", t: "School buses" },
      { i: "📹", t: "CCTV campus" },
      { i: "🎨", t: "Art and music" },
      { i: "🩺", t: "First aid room" }
    ],
    steps: [
      { t: "Enquire", d: "Fill the form below or call the office." },
      { t: "Visit", d: "See the campus and meet the teachers." },
      { t: "Interaction", d: "A short, friendly chat with your child." },
      { t: "Admission", d: "Submit documents and pay the admission fee." }
    ],
    gallery: ["Annual Day", "Sports Meet", "Science Fair", "Classroom", "Library", "Field Trip"]
  };
  window.SCHOOL = S;

  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  /* Simple school building drawing, coloured by the template. */
  S.building = function (c) {
    c = c || {};
    var wall = c.wall || "#f3e7c9", roof = c.roof || "#b3412f", trim = c.trim || "#1f2a44", sky = c.sky || "none", flag = c.flag || "#ff9933";
    var win = "";
    for (var r = 0; r < 2; r++) for (var i = 0; i < 6; i++) {
      var x = 70 + i * 50 + (i > 2 ? 60 : 0), y = 130 + r * 55;
      win += '<rect x="' + x + '" y="' + y + '" width="26" height="32" rx="3" fill="' + trim + '" opacity=".85"/>';
    }
    return '<svg viewBox="0 0 480 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="School building illustration">' +
      (sky !== "none" ? '<rect width="480" height="300" fill="' + sky + '"/>' : "") +
      '<circle cx="410" cy="55" r="26" fill="#ffd166"/>' +
      '<rect x="40" y="110" width="400" height="160" fill="' + wall + '"/>' +
      '<polygon points="30,112 240,40 450,112" fill="' + roof + '"/>' +
      '<rect x="200" y="80" width="80" height="190" fill="' + wall + '" stroke="' + trim + '" stroke-width="3"/>' +
      '<polygon points="190,84 240,52 290,84" fill="' + roof + '"/>' +
      '<circle cx="240" cy="112" r="14" fill="#fff" stroke="' + trim + '" stroke-width="3"/>' +
      '<line x1="240" y1="112" x2="240" y2="103" stroke="' + trim + '" stroke-width="2"/><line x1="240" y1="112" x2="247" y2="112" stroke="' + trim + '" stroke-width="2"/>' +
      '<rect x="218" y="200" width="44" height="70" rx="4" fill="' + trim + '"/>' + win +
      '<line x1="240" y1="52" x2="240" y2="12" stroke="' + trim + '" stroke-width="3"/>' +
      '<rect x="240" y="12" width="30" height="7" fill="' + flag + '"/><rect x="240" y="19" width="30" height="7" fill="#fff"/><rect x="240" y="26" width="30" height="7" fill="#138808"/>' +
      '<rect x="0" y="268" width="480" height="32" fill="#7cc36a"/>' +
      '<circle cx="30" cy="240" r="30" fill="#4f9d47"/><circle cx="455" cy="238" r="32" fill="#4f9d47"/>' +
      "</svg>";
  };

  S.photo = function (label, hue) {
    return '<div class="ph" style="--h:' + hue + '"><span>' + esc(label) + '</span><small>Your photo here</small></div>';
  };

  function fill(id, html) { var el = document.getElementById(id); if (el) el.innerHTML = html; }

  S.render = function (opts) {
    opts = opts || {};
    document.title = name + " | " + (opts.title || "School website template");
    var nodes = document.querySelectorAll("[data-s]");
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute("data-s");
      if (S[k] != null && typeof S[k] !== "function" && typeof S[k] !== "object") nodes[i].textContent = S[k];
    }
    fill("s-stats", S.stats.map(function (x) { return '<div class="stat"><b>' + esc(x.n) + "</b><span>" + esc(x.t) + "</span></div>"; }).join(""));
    fill("s-notices", S.notices.map(function (x) { return '<li><time>' + esc(x.d) + "</time><span>" + esc(x.t) + "</span></li>"; }).join(""));
    fill("s-ticker", S.notices.map(function (x) { return "<span>📢 " + esc(x.t) + "</span>"; }).join(""));
    fill("s-events", S.events.map(function (x) {
      return '<div class="event"><div class="date"><b>' + esc(x.d) + "</b><span>" + esc(x.m) + "</span></div><div><h4>" + esc(x.t) + "</h4><p>" + esc(x.s) + "</p></div></div>";
    }).join(""));
    fill("s-programs", S.programs.map(function (x) {
      return '<div class="program"><div class="pi">' + x.i + "</div><h4>" + esc(x.t) + '</h4><div class="ps">' + esc(x.s) + "</div><p>" + esc(x.d) + "</p></div>";
    }).join(""));
    fill("s-facilities", S.facilities.map(function (x) { return '<div class="fac"><span>' + x.i + "</span>" + esc(x.t) + "</div>"; }).join(""));
    fill("s-steps", S.steps.map(function (x, n) { return '<div class="step"><b>' + (n + 1) + "</b><h4>" + esc(x.t) + "</h4><p>" + esc(x.d) + "</p></div>"; }).join(""));
    fill("s-gallery", S.gallery.map(function (g, n) { return S.photo(g, (opts.hue || 200) + n * 28); }).join(""));
    fill("s-building", S.building(opts.colors));
    var logos = document.querySelectorAll(".logo-mark");
    for (var j = 0; j < logos.length; j++) logos[j].textContent = initials;
    var yr = document.querySelectorAll("[data-year]");
    for (var y = 0; y < yr.length; y++) yr[y].textContent = new Date().getFullYear();

    var form = document.getElementById("enquiry");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var f = new FormData(form);
      var msg = "New admission enquiry\nParent: " + (f.get("parent") || "") + "\nChild: " + (f.get("child") || "") +
        "\nClass: " + (f.get("cls") || "") + "\nPhone: " + (f.get("phone") || "");
      showSent(msg);
      form.reset();
    });

    var tog = document.querySelector(".menu-toggle"), nav = document.querySelector(".site-nav");
    if (tog && nav) tog.addEventListener("click", function () { nav.classList.toggle("open"); });
  };

  function showSent(msg) {
    var box = document.createElement("div");
    box.className = "sent-overlay";
    box.innerHTML = '<div class="sent-card"><h3>Enquiry received ✅</h3>' +
      '<p>On the real website this message goes straight to the school office on WhatsApp and into SchoolDesk admissions:</p>' +
      "<pre>" + esc(msg) + '</pre><button type="button">Close</button></div>';
    document.body.appendChild(box);
    box.querySelector("button").addEventListener("click", function () { box.remove(); });
  }

  /* Small banner so nobody mistakes a template for a real school site. */
  document.addEventListener("DOMContentLoaded", function () {
    var bar = document.createElement("div");
    bar.className = "tpl-bar";
    bar.innerHTML = '<span>Template preview · sample content</span><a href="../">All designs</a><a href="../../schooldesk/">SchoolDesk app</a>';
    document.body.insertBefore(bar, document.body.firstChild);
  });
})();
