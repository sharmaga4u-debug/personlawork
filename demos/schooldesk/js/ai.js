// SchoolDesk AI layer: works with ANY of these, chosen in "✨ AI settings":
//   gemini     Google Gemini API (free tier available at aistudio.google.com)
//   anthropic  Anthropic Claude API
//   openai     any OpenAI-compatible API: OpenAI, Groq, OpenRouter, a local Ollama, ...
// The school brings its own key (or we keep it for them). In this demo the key stays in this
// browser and goes only to the provider picked.
//
// Safety rules, enforced in code below, whatever the model writes:
//  1. The model gets facts that the code already worked out (insights.js), never raw records.
//  2. Students appear as codes like [S7]; their names never leave the device.
//  3. Every number in the model's text must be one of the numbers in the facts, or the line is dropped.
//  4. A suggested step must be one of the step ids we offered; anything else is dropped.
//  5. A drafted notice is only a draft: the principal sees it and must press "Yes" before it is posted.

export const PROVIDERS = {
  gemini: { label: "Google Gemini", model: "gemini-3.6-flash", keyHelp: "https://aistudio.google.com/apikey" },
  anthropic: { label: "Anthropic Claude", model: "claude-opus-5-5", keyHelp: "https://platform.claude.com/" },
  openai: { label: "OpenAI-compatible (OpenAI, Groq, OpenRouter, Ollama…)", model: "", base: "https://api.openai.com/v1", keyHelp: "" },
};

export const ready = (cfg) => !!(cfg && PROVIDERS[cfg.provider] && (cfg.key || cfg.provider === "openai") && (cfg.model || PROVIDERS[cfg.provider].model));

/** Builds the HTTP request for a provider (kept separate so it can be tested without a network). */
export function buildRequest(cfg, system, user) {
  const p = cfg.provider;
  const model = cfg.model || PROVIDERS[p]?.model;
  if (p === "gemini") {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      },
    };
  }
  if (p === "anthropic") {
    return {
      url: "https://api.anthropic.com/v1/messages",
      init: {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": cfg.key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true", // demo only: the key belongs to whoever typed it on this device
          "anthropic-beta": "server-side-fallback-2026-07-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 2000,
          system,
          messages: [{ role: "user", content: user }],
          output_config: { effort: "low" },
          fallbacks: "default", // if the model declines, Anthropic retries on a fallback model
        }),
      },
    };
  }
  if (p === "openai") {
    const base = String(cfg.base || PROVIDERS.openai.base).replace(/\/+$/, "");
    return {
      url: `${base}/chat/completions`,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(cfg.key ? { Authorization: `Bearer ${cfg.key}` } : {}) },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          response_format: { type: "json_object" },
        }),
      },
    };
  }
  throw new Error("unknown provider");
}

/** The text of the model's reply, from each provider's response shape. */
export function readReply(provider, j) {
  if (provider === "gemini") return (j?.candidates?.[0]?.content?.parts || []).map((x) => x.text || "").join("");
  if (provider === "anthropic") {
    if (j?.stop_reason === "refusal") throw new Error("The model declined this request.");
    return (j?.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  }
  if (provider === "openai") return j?.choices?.[0]?.message?.content || "";
  return "";
}

export async function callAI(cfg, system, user, fetchFn = fetch) {
  const { url, init } = buildRequest(cfg, system, user);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetchFn(url, { ...init, signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.error?.message || `HTTP ${r.status}`);
    return readReply(cfg.provider, j);
  } finally {
    clearTimeout(timer);
  }
}

/** Takes the JSON object out of a reply, even if the model wrapped it in ``` fences or added words. */
export function parseJSON(text) {
  const s = String(text || "");
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    return JSON.parse(s.slice(a, b + 1));
  } catch {
    return null;
  }
}

// ---------- prompts ----------
const LANG = { en: "English", te: "Telugu (simple, everyday Telugu; keep numbers as digits)" };

export function systemPrompt(lang, role = "principal") {
  return [
    `You are SchoolDesk's assistant for a school ${role}. Reply in ${LANG[lang] || "English"}.`,
    "Use ONLY the facts and numbers given to you. Do not calculate new numbers, do not guess causes, do not add names.",
    "Every number you write must appear exactly in the facts. Students are given as codes like [S7]: write the code, never invent a name.",
    "Be short, warm and practical, like a good school administrator. No more than 25 words per line.",
    "Reply with JSON only.",
  ].join("\n");
}

/** Prompt for the morning briefing. facts: [{id, text}] (already worded, students as codes). steps: [{id, text}]. */
export function briefingPrompt(kpiLines, facts, steps) {
  return [
    "School numbers today:",
    ...kpiLines.map((l) => `- ${l}`),
    "",
    "Facts (id: text):",
    ...facts.map((f) => `- ${f.id}: ${f.text}`),
    "",
    "Possible next steps (id: what it does):",
    ...steps.map((s) => `- ${s.id}: ${s.text}`),
    "",
    'Write a briefing for the principal. JSON: {"briefing":[{"text":"...","facts":["f1"]}],"steps":[{"text":"...","step":"st1"}]}',
    "briefing: the 3 most important points, most urgent first. steps: up to 3, each must use one of the step ids above.",
  ].join("\n");
}

/** Prompt for a question typed or spoken in the Ask bar. */
export function askPrompt(question, kpiLines, facts, steps, classes) {
  return [
    `The principal asks: "${String(question).slice(0, 500)}"`,
    "",
    "School numbers today:",
    ...kpiLines.map((l) => `- ${l}`),
    "Facts:",
    ...facts.map((f) => `- ${f.id}: ${f.text}`),
    "Possible next steps:",
    ...steps.map((s) => `- ${s.id}: ${s.text}`),
    `Class ids: ${classes.map((c) => `${c.id} = ${c.name}`).join(", ")}`,
    "",
    'JSON: {"answer":"...","steps":[{"text":"...","step":"st1"}],"notice":null}',
    "answer: 1 to 3 short sentences using only the facts. If the facts do not answer the question, say so plainly and say what SchoolDesk can show instead.",
    'If, and only if, the principal asks you to write/draft a notice or message to parents, fill notice: {"to":"all" or a class id,"title":"...","text":"..."} (text under 400 characters, in the reply language). It will be shown for approval, not sent.',
  ].join("\n");
}

// ---------- checking what the model wrote ----------
/** All numbers in a text, normalised (₹15,000 -> 15000; 4.5 -> 4.5). Student codes like [S7] are ignored. */
export function numbersIn(text) {
  const clean = String(text || "").replace(/\[S\d+\]/gi, " ");
  return (clean.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => n.replace(/,/g, "")).map((n) => String(Number(n)));
}

/**
 * Keeps only lines whose numbers all come from the facts and whose step ids are ours.
 * Returns {lines:[{text}], steps:[{text, step}], answer, notice, dropped}.
 */
export function checkReply(out, { allowedNumbers, stepIds, classIds }) {
  const ok = new Set(allowedNumbers.map((n) => String(Number(n))));
  let dropped = 0;
  const fine = (t) => {
    const good = typeof t === "string" && t.trim() && numbersIn(t).every((n) => ok.has(n));
    if (!good) dropped++;
    return good;
  };
  const lines = (Array.isArray(out?.briefing) ? out.briefing : []).slice(0, 5).filter((b) => fine(b?.text)).map((b) => ({ text: b.text.trim().slice(0, 300) }));
  const steps = (Array.isArray(out?.steps) ? out.steps : []).slice(0, 4)
    .filter((s) => {
      if (!stepIds.includes(s?.step)) {
        dropped++;
        return false;
      }
      return fine(s?.text);
    })
    .map((s) => ({ text: s.text.trim().slice(0, 120), step: s.step }));
  let answer = typeof out?.answer === "string" ? out.answer.trim().slice(0, 600) : "";
  if (answer && !fine(answer)) answer = "";
  let notice = null;
  const n = out?.notice;
  if (n && typeof n === "object" && typeof n.text === "string" && n.text.trim()) {
    // a draft written at the principal's request: shown for approval, so its numbers (dates, times) are not limited
    notice = { to: n.to === "all" || classIds.includes(n.to) ? n.to : "all", title: String(n.title || "").trim().slice(0, 80), text: n.text.trim().slice(0, 600) };
  }
  return { lines, steps, answer, notice, dropped };
}

/** Puts names back in place of [S7] codes, on this device only. */
export function unmask(text, nameOf) {
  return String(text || "").replace(/\[S(\d+)\]/gi, (_, n) => nameOf(`s${n}`) || `S${n}`);
}
