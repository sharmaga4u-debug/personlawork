// Price engine. Plain functions, no AI: the agent only shows what this file computes.
// Every rate below is a SAMPLE for the demo. A dealer replaces them with their own rate sheet.

/** @typedef {{key:string, group:string, unit:string, value:number, label:{en:string, te:string}}} Rate */

const U = {
  rft: { en: "per running ft", te: "ప్రతి రన్నింగ్ అడుగు" },
  ftw: { en: "per ft width", te: "వెడల్పు ప్రతి అడుగు" },
  each: { en: "each", te: "ఒక్కొక్కటి" },
  pct: { en: "%", te: "%" },
};
const r = (key, group, unit, value, en, te) => ({ key, group, unit, value, label: { en, te } });

/** @type {Rate[]} SAMPLE rates in INR. Not market prices. */
export const SAMPLE_RATES = [
  r("k_base_mr", "kitchen", "rft", 5500, "Base cabinets, MR plywood", "కింది క్యాబినెట్లు, MR ప్లైవుడ్"),
  r("k_base_bwp", "kitchen", "rft", 7000, "Base cabinets, BWP plywood", "కింది క్యాబినెట్లు, BWP ప్లైవుడ్"),
  r("k_base_hdhmr", "kitchen", "rft", 6200, "Base cabinets, HDHMR board", "కింది క్యాబినెట్లు, HDHMR బోర్డు"),
  r("k_wall", "kitchen", "rft", 4500, "Wall cabinets", "పై క్యాబినెట్లు"),
  r("k_finish_acrylic", "kitchen", "rft", 1500, "Acrylic shutters (extra)", "అక్రిలిక్ షట్టర్లు (అదనం)"),
  r("k_finish_pu", "kitchen", "rft", 2500, "PU paint shutters (extra)", "PU పెయింట్ షట్టర్లు (అదనం)"),
  r("k_loft", "kitchen", "rft", 2500, "Loft", "లాఫ్ట్"),
  r("k_top_granite", "kitchen", "rft", 1800, "Granite countertop", "గ్రానైట్ కౌంటర్‌టాప్"),
  r("k_top_quartz", "kitchen", "rft", 3500, "Quartz countertop", "క్వార్ట్జ్ కౌంటర్‌టాప్"),
  r("k_corner", "kitchen", "each", 6000, "Corner unit", "కార్నర్ యూనిట్"),
  r("k_softclose", "kitchen", "rft", 600, "Soft-close hinges and channels", "సాఫ్ట్-క్లోజ్ హింజెస్, ఛానెల్స్"),
  r("k_addon_tall", "kitchen", "each", 25000, "Tall pantry unit", "పొడవైన ప్యాంట్రీ యూనిట్"),
  r("k_addon_carousel", "kitchen", "each", 18000, "Corner carousel", "కార్నర్ కరౌసెల్"),
  r("k_addon_bottle", "kitchen", "each", 7000, "Bottle pull-out", "బాటిల్ పుల్-అవుట్"),
  r("k_addon_tandem", "kitchen", "each", 12000, "Tandem drawer set", "టాండమ్ డ్రాయర్ సెట్"),
  r("w_mr", "wardrobe", "ftw", 4500, "Wardrobe, MR plywood (7 ft high)", "వార్డ్‌రోబ్, MR ప్లైవుడ్ (7 అడుగుల ఎత్తు)"),
  r("w_bwp", "wardrobe", "ftw", 5500, "Wardrobe, BWP plywood (7 ft high)", "వార్డ్‌రోబ్, BWP ప్లైవుడ్ (7 అడుగుల ఎత్తు)"),
  r("w_hdhmr", "wardrobe", "ftw", 5000, "Wardrobe, HDHMR board (7 ft high)", "వార్డ్‌రోబ్, HDHMR బోర్డు (7 అడుగుల ఎత్తు)"),
  r("w_sliding", "wardrobe", "ftw", 1200, "Sliding doors (extra)", "స్లైడింగ్ తలుపులు (అదనం)"),
  r("w_finish_acrylic", "wardrobe", "ftw", 1200, "Acrylic finish (extra)", "అక్రిలిక్ ఫినిష్ (అదనం)"),
  r("w_finish_pu", "wardrobe", "ftw", 2000, "PU paint finish (extra)", "PU పెయింట్ ఫినిష్ (అదనం)"),
  r("w_loft", "wardrobe", "ftw", 1800, "Loft above wardrobe", "వార్డ్‌రోబ్ పైన లాఫ్ట్"),
  r("w_drawer", "wardrobe", "each", 3500, "Inside drawer", "లోపలి డ్రాయర్"),
  r("w_mirror", "wardrobe", "each", 4000, "Full-length mirror", "పూర్తి పొడవు అద్దం"),
  r("install_pct", "common", "pct", 5, "Installation and transport", "ఇన్‌స్టలేషన్, రవాణా"),
  r("gst_pct", "common", "pct", 18, "GST (confirm the rate with your accountant)", "GST (రేటు మీ అకౌంటెంట్‌తో నిర్ధారించుకోండి)"),
];

export const UNITS = U;

export function rateMap(rates) {
  const m = {};
  for (const x of rates) m[x.key] = Number(x.value) || 0;
  return m;
}

const KITCHEN = {
  layouts: { straight: 0, lshape: 1, ushape: 2, parallel: 0 },
  materials: ["mr", "bwp", "hdhmr"],
  finishes: ["laminate", "acrylic", "pu"],
  tops: ["none", "granite", "quartz"],
  addons: ["tall", "carousel", "bottle", "tandem"],
  length: [6, 30],
};
const WARDROBE = { materials: ["mr", "bwp", "hdhmr"], finishes: ["laminate", "acrylic", "pu"], width: [3, 14], drawers: [0, 6] };
export const OPTIONS = { kitchen: KITCHEN, wardrobe: WARDROBE };

const first = (v) => (Array.isArray(v) ? v[0] : v);
const clamp = (n, [lo, hi]) => Math.min(hi, Math.max(lo, Math.round(Number(n) || lo)));
const pick = (v, list) => (list.includes(first(v)) ? first(v) : list[0]);

/** Turn whatever the form holds into a clean, bounded config. Unknown values fall back to defaults. */
export function cleanKitchen(c = {}) {
  return {
    layout: pick(c.layout, Object.keys(KITCHEN.layouts)),
    length: clamp(c.length ?? 10, KITCHEN.length),
    wall: !!c.wall,
    loft: !!c.loft,
    material: pick(c.material, KITCHEN.materials),
    finish: pick(c.finish, KITCHEN.finishes),
    top: pick(c.top, KITCHEN.tops),
    softclose: !!c.softclose,
    addons: (Array.isArray(c.addons) ? c.addons : []).filter((a) => KITCHEN.addons.includes(a)),
  };
}
export function cleanWardrobe(c = {}) {
  return {
    width: clamp(c.width ?? 6, WARDROBE.width),
    sliding: first(c.doors) === "sliding",
    material: pick(c.material, WARDROBE.materials),
    finish: pick(c.finish, WARDROBE.finishes),
    loft: !!c.loft,
    drawers: clamp(c.drawers ?? 2, WARDROBE.drawers),
    mirror: !!c.mirror,
  };
}

function line(key, qty, R) {
  return { key, qty, amount: Math.round(qty * (R[key] || 0)) };
}

/** @returns {{lines:{key:string,qty:number,amount:number}[], subtotal:number, install:number, gst:number, total:number}} */
export function quoteKitchen(cfg, rates) {
  const R = rateMap(rates);
  const c = cleanKitchen(cfg);
  const L = c.length;
  const lines = [line(`k_base_${c.material}`, L, R)];
  if (c.wall) lines.push(line("k_wall", L, R));
  if (c.finish !== "laminate") lines.push(line(`k_finish_${c.finish}`, c.wall ? L * 2 : L, R));
  if (c.loft) lines.push(line("k_loft", L, R));
  if (c.top !== "none") lines.push(line(`k_top_${c.top}`, L, R));
  const corners = KITCHEN.layouts[c.layout];
  if (corners) lines.push(line("k_corner", corners, R));
  if (c.softclose) lines.push(line("k_softclose", c.wall ? L * 2 : L, R));
  for (const a of c.addons) lines.push(line(`k_addon_${a}`, 1, R));
  return totals(lines, R);
}

export function quoteWardrobe(cfg, rates) {
  const R = rateMap(rates);
  const c = cleanWardrobe(cfg);
  const W = c.width;
  const lines = [line(`w_${c.material}`, W, R)];
  if (c.sliding) lines.push(line("w_sliding", W, R));
  if (c.finish !== "laminate") lines.push(line(`w_finish_${c.finish}`, W, R));
  if (c.loft) lines.push(line("w_loft", W, R));
  if (c.drawers) lines.push(line("w_drawer", c.drawers, R));
  if (c.mirror) lines.push(line("w_mirror", 1, R));
  return totals(lines, R);
}

function totals(lines, R) {
  const subtotal = lines.reduce((a, l) => a + l.amount, 0);
  const install = Math.round((subtotal * (R.install_pct || 0)) / 100);
  const gst = Math.round(((subtotal + install) * (R.gst_pct || 0)) / 100);
  return { lines, subtotal, install, gst, total: subtotal + install + gst };
}

export function quote(product, cfg, rates) {
  return product === "wardrobe" ? quoteWardrobe(cfg, rates) : quoteKitchen(cfg, rates);
}

/** Rates as CSV (key,label,unit,value) so a dealer can edit them in Excel or Google Sheets. */
export function ratesToCsv(rates) {
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
  return ["key,label,unit,value", ...rates.map((x) => [x.key, q(x.label.en), x.unit, x.value].join(","))].join("\n");
}
/** Reads back only the value column, for keys we know. Returns {rates, changed, errors}. */
export function ratesFromCsv(text, rates) {
  const next = rates.map((x) => ({ ...x }));
  const byKey = Object.fromEntries(next.map((x) => [x.key, x]));
  let changed = 0;
  const errors = [];
  const rows = text.replace(/\r/g, "").split("\n").slice(1);
  for (const row of rows) {
    if (!row.trim()) continue;
    const key = row.split(",")[0].trim();
    const val = row.slice(row.lastIndexOf(",") + 1).trim();
    const n = Number(val);
    if (!byKey[key]) errors.push(`unknown key ${key}`);
    else if (!Number.isFinite(n) || n < 0) errors.push(`bad value for ${key}`);
    else if (byKey[key].value !== n) {
      byKey[key].value = n;
      changed++;
    }
  }
  return { rates: next, changed, errors };
}
