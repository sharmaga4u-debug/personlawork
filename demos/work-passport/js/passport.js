// Work cards signed with Ed25519 (WebCrypto, in the browser; nothing leaves the phone except what
// the user shares). A card is:  base64url(JSON payload) "." base64url(signature over those bytes).
// A valid signature proves two things only: the card was not changed after signing, and it was
// signed by the holder of the key shown. It does NOT prove who that person is.

const enc = new TextEncoder();
const dec = new TextDecoder();
export const CARD_VERSION = 1;

export function b64url(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64url(str) {
  if (!/^[A-Za-z0-9_-]*$/.test(str)) throw new Error("bad base64url");
  const s = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** JSON with keys sorted at every level, so the same card always gives the same bytes. */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

export async function newKey() {
  const kp = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const pub = b64url(await crypto.subtle.exportKey("raw", kp.publicKey));
  const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
  return { pub, priv };
}

/** Short, readable key id: first 8 bytes of SHA-256(public key), as XXXX-XXXX-XXXX-XXXX. */
export async function fingerprint(pub) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", unb64url(pub)));
  const hex = [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return hex.match(/.{4}/g).join("-");
}

const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
export const SKILLS = ["electrician", "plumber", "carpenter", "painter", "driver", "cook", "housekeeping", "ac_repair", "tailor", "other"];

/** Cleans what the issuer typed. Returns {card} or {errors:[keys]}. */
export function cleanCard(f, today) {
  const errors = [];
  const worker = str(f?.worker, 60);
  const skill = Array.isArray(f?.skill) ? f.skill[0] : f?.skill;
  const work = str(f?.work, 200);
  const town = str(f?.town, 60);
  const date = String(f?.date ?? "").slice(0, 10);
  const rating = Math.round(Number(f?.rating));
  const note = str(f?.note, 280);
  const issuer = str(f?.issuer, 60);
  if (!worker) errors.push("worker_req");
  if (!SKILLS.includes(skill)) errors.push("skill_req");
  if (!work) errors.push("work_req");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today.toISOString().slice(0, 10)) errors.push("date_bad");
  if (!(rating >= 1 && rating <= 5)) errors.push("rating_bad");
  if (!issuer) errors.push("issuer_req");
  if (errors.length) return { errors };
  return { card: { v: CARD_VERSION, worker, skill, work, town, date, rating, note, issuer } };
}

export async function signCard(card, key) {
  const payload = { ...card, pub: key.pub };
  const bytes = enc.encode(canonical(payload));
  const priv = await crypto.subtle.importKey("jwk", key.priv, { name: "Ed25519" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "Ed25519" }, priv, bytes);
  return `${b64url(bytes)}.${b64url(sig)}`;
}

/** Finds a card token in pasted text or a link (…#card=TOKEN). */
export function extractToken(text) {
  const m = String(text ?? "").match(/(?:card=)?([A-Za-z0-9_-]{40,}\.[A-Za-z0-9_-]{80,90})/);
  return m ? m[1] : null;
}

/**
 * Checks a token. Returns {ok:true, card, fp} or {ok:false, reason, card?}.
 * reason: "format" (not a card), "signature" (changed or forged), "version".
 */
export async function verifyToken(token) {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 2) return { ok: false, reason: "format" };
  let bytes, sig, card;
  try {
    bytes = unb64url(parts[0]);
    sig = unb64url(parts[1]);
    card = JSON.parse(dec.decode(bytes));
  } catch {
    return { ok: false, reason: "format" };
  }
  if (!card || typeof card !== "object" || typeof card.pub !== "string") return { ok: false, reason: "format" };
  if (card.v !== CARD_VERSION) return { ok: false, reason: "version", card };
  if (canonical(card) !== dec.decode(bytes)) return { ok: false, reason: "format", card }; // only canonical cards
  try {
    const pub = await crypto.subtle.importKey("raw", unb64url(card.pub), { name: "Ed25519" }, false, ["verify"]);
    const good = sig.length === 64 && (await crypto.subtle.verify({ name: "Ed25519" }, pub, sig, bytes));
    if (!good) return { ok: false, reason: "signature", card };
  } catch {
    return { ok: false, reason: "format", card };
  }
  return { ok: true, card, fp: await fingerprint(card.pub) };
}
