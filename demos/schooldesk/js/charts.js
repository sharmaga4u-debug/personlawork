// "Chart" component for the A2UI renderer (SchoolDesk catalog extension). Plain SVG/HTML, no library.
// The agent only sends {kind, title, points:{path}, unit, max}; the numbers come from the data model.
const NS = "http://www.w3.org/2000/svg";
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const svg = (tag, attrs) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
function fmt(v, unit) {
  if (v == null) return "-";
  if (unit === "₹") return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0, notation: v >= 100000 ? "compact" : "standard" }).format(v);
  return `${v}${unit || ""}`;
}

export function Chart(c, { s, scope, r }) {
  const box = el("figure", `sd-chart sd-chart-${c.kind || "bar"}`);
  const title = el("figcaption", "sd-chart-title");
  const body = el("div", "sd-chart-body");
  box.append(title, body);
  r.bind(s, () => {
    title.textContent = r.value(s, c.title, scope) || "";
    const pts = (r.value(s, c.points, scope) || []).filter((p) => p && typeof p.value === "number");
    body.replaceChildren();
    if (!pts.length) {
      body.append(el("div", "sd-chart-empty", "—"));
      return;
    }
    const max = c.max || Math.max(...pts.map((p) => p.value), 1);
    if ((c.kind || "bar") === "bar") {
      for (const p of pts) {
        const row = el("div", "sd-bar");
        const track = el("div", "sd-bar-track");
        const fill = el("div", "sd-bar-fill");
        fill.style.width = `${Math.max(0, Math.min(100, (p.value * 100) / max))}%`;
        track.append(fill);
        row.append(el("span", "sd-bar-label", p.label), track, el("span", "sd-bar-value", fmt(p.value, c.unit)));
        row.setAttribute("aria-label", `${p.label}: ${fmt(p.value, c.unit)}`);
        body.append(row);
      }
      return;
    }
    // line: values over time, with the latest value called out
    const W = 320;
    const H = 120;
    const pad = { l: 6, r: 6, t: 12, b: 6 };
    const lo = c.max ? Math.max(0, Math.min(...pts.map((p) => p.value)) - 10) : 0;
    const x = (i) => pad.l + (pts.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (pts.length - 1));
    const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / Math.max(1, max - lo));
    const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": pts.map((p) => `${p.label} ${fmt(p.value, c.unit)}`).join(", "), class: "sd-line" });
    const d = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
    g.append(svg("path", { d: `${d} L${x(pts.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`, class: "sd-line-area" }));
    g.append(svg("path", { d, class: "sd-line-path" }));
    pts.forEach((p, i) => {
      const dot = svg("circle", { cx: x(i), cy: y(p.value), r: i === pts.length - 1 ? 4.5 : 3, class: i === pts.length - 1 ? "sd-dot sd-dot-last" : "sd-dot" });
      const tip = svg("title", {});
      tip.textContent = `${p.label}: ${fmt(p.value, c.unit)}`;
      dot.append(tip);
      g.append(dot);
    });
    const last = pts[pts.length - 1];
    const head = el("div", "sd-line-head");
    head.append(el("strong", "", fmt(last.value, c.unit)), el("span", "", ` · ${last.label}`));
    const axis = el("div", "sd-line-axis");
    axis.append(el("span", "", pts[0].label), el("span", "", last.label));
    body.append(head, g, axis);
  });
  return box;
}
