/* Kart Smash Ridge — pure online/net helpers (no React, no THREE).
   Extracted from page.tsx so the wire rules are unit-testable.
   Honest limits: the transport is a PUBLIC MQTT broker with no auth —
   anyone who knows a room code can publish to its topic. These helpers
   clamp/sanitize everything a peer sends (anti-cheat clamps), but they
   cannot prove identity. Real auth needs a backend-issued token. */

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const dist2 = (ax: number, az: number, bx: number, bz: number) => (ax - bx) ** 2 + (az - bz) ** 2;
export function angDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/* ---------- room codes ---------- */
/* Code = 1 broker digit ("1".."3") + 5 chars from an unambiguous alphabet
   (no I/L/O/0/1, so codes survive being read aloud / typed from a screenshot). */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function normalizeRoomCode(raw: string): { code: string; error: string } {
  const code = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) return { code, error: "Enter the 6-character room code" };
  if (/[ILO01]/.test(code.slice(1)) || ![...code.slice(1)].every((c) => CODE_ALPHABET.includes(c)))
    return { code, error: "That code has characters rooms never use — check for typos (no I, L, O, 0 or 1)" };
  const d = code.charCodeAt(0) - 49;
  if (!(d >= 0 && d <= 2) && !CODE_ALPHABET.includes(code[0]))
    return { code, error: "That room code does not look right — check it and try again" };
  return { code, error: "" };
}
export function brokerFromCode(code: string, brokerCount: number): number | null {
  const d = code.charCodeAt(0) - 49; /* '1' -> 0 */
  return d >= 0 && d < brokerCount ? d : null;
}

/* ---------- peer data sanitizers (anti-cheat clamps) ---------- */
export const sanitizeName = (v: unknown): string =>
  (typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 12) || "Player";
export const sanitizeChar = (v: unknown, total: number): number | undefined => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n < total ? n : undefined;
};

export type NetMember = { id: string; name: string; char?: number };
export type NetRosterEntry = { id: string; name: string; bot: boolean; char?: number };

export function sanitizeMembers(raw: unknown, total: number): NetMember[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: NetMember[] = [];
  for (const r of raw.slice(0, total)) {
    const o = (r || {}) as Record<string, unknown>;
    const id = typeof o.id === "string" ? o.id.slice(0, 40) : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: sanitizeName(o.name), char: sanitizeChar(o.char, total) });
  }
  return out;
}
export function sanitizeRoster(raw: unknown, total: number): NetRosterEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: NetRosterEntry[] = [];
  for (const r of raw.slice(0, total)) {
    const o = (r || {}) as Record<string, unknown>;
    const id = typeof o.id === "string" ? o.id.slice(0, 40) : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: sanitizeName(o.name), bot: o.bot === true, char: sanitizeChar(o.char, total) });
  }
  return out;
}

/* Unique racer assignment: first claim wins, a conflicting / missing pick
   gets the next free racer. Deterministic, so host and guests agree. */
export function assignCharacters(picks: (number | undefined)[], total: number): number[] {
  const used = new Set<number>(), out: number[] = new Array(picks.length).fill(-1);
  picks.forEach((p, i) => {
    if (p !== undefined && p >= 0 && p < total && !used.has(p)) { used.add(p); out[i] = p; }
  });
  let next = 0;
  for (let i = 0; i < out.length; i++) {
    if (out[i] >= 0) continue;
    while (next < total && used.has(next)) next++;
    out[i] = next < total ? next : i % total;
    used.add(out[i]);
  }
  return out;
}

export type NetInput = {
  mx: number; my: number; steer: number;
  gas: boolean; brake: boolean; fire: boolean; drift: boolean;
  jump: boolean; horn: boolean; swap: boolean;
};
/* A guest can only ever send controls — never position/speed/damage.
   Analog axes are clamped to the unit circle, buttons must be real booleans. */
export function sanitizeInput(m: Record<string, unknown>): NetInput {
  const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? clamp(x, -1, 1) : 0; };
  let mx = num(m.mx), my = num(m.my);
  const mag = Math.hypot(mx, my);
  if (mag > 1) { mx /= mag; my /= mag; }
  return {
    mx, my, steer: num(m.steer),
    gas: m.gas === true, brake: m.brake === true, fire: m.fire === true,
    drift: m.drift === true, jump: m.jump === true, horn: m.horn === true, swap: m.swap === true,
  };
}

/* Guest-side clamp of a host state kart row:
   [x,z,y,angle*1000,hp,alive,kills,deaths,weapon,ammo,flags,emote,speed,dmg,reserve,reserveAmmo] */
export function sanitizeKartRow(raw: unknown, halfWorld: number): number[] {
  const r = Array.isArray(raw) ? raw : [];
  const n = (i: number, lo: number, hi: number) => {
    const x = Number(r[i]);
    return Number.isFinite(x) ? clamp(x, lo, hi) : 0;
  };
  return [
    n(0, -halfWorld - 200, halfWorld + 200), n(1, -halfWorld - 200, halfWorld + 200),
    n(2, -400, 600), n(3, -4000, 4000), n(4, 0, 100), r[5] === 1 ? 1 : 0,
    Math.floor(n(6, 0, 99)), Math.floor(n(7, 0, 99)),
    Math.floor(n(8, 0, 4)), Math.floor(n(9, 0, 99)), Math.floor(n(10, 0, 31)),
    Math.floor(n(11, -1, 5)), n(12, 0, 2000), Math.floor(n(13, 0, 99999)),
    Math.floor(n(14, 0, 4)), Math.floor(n(15, 0, 99)),
  ];
}

/* ---------- host migration ---------- */
/* Election order = member order (host first). Rank 0 = next host.
   Staggered takeover: the next player acts first; if they are gone too,
   the following player takes over a few seconds later — no split-brain
   race where everyone promotes themselves at once. */
export function migrationRank(members: NetMember[], hostId: string, myId: string): number {
  const rest = members.filter((m) => m.id !== hostId);
  return rest.findIndex((m) => m.id === myId);
}
export function migrationDelayMs(rank: number): number {
  return rank < 0 ? Infinity : 7000 + rank * 4500;
}
export function shouldMigrate(opts: {
  role: string; rank: number; silentMs: number; hostLeft: boolean;
}): boolean {
  if (opts.role !== "guest" || opts.rank < 0) return false;
  /* explicit leave: next host promotes almost immediately (small stagger
     still applies so two guests never both grab it) */
  if (opts.hostLeft) return opts.silentMs >= 400 + opts.rank * 2500;
  return opts.silentMs >= migrationDelayMs(opts.rank);
}

/* ---------- guest interpolation ---------- */
/* Render in the past by an adaptive delay (ping + jitter), interpolate
   between the last two snapshots, extrapolate only briefly past the
   newest one so a hiccup glides instead of freezing, then holds. */
export function interpAlpha(opts: {
  now: number; prevAt: number; currAt: number; pingMs: number; jitterMs: number;
}): number {
  const gap = opts.currAt - opts.prevAt;
  if (!(gap > 0)) return 1;
  const delay = clamp(50 + opts.pingMs * 0.35 + opts.jitterMs * 0.8, 55, 240);
  const renderAt = opts.now - delay;
  const maxAlpha = 1 + clamp(120 / gap, 0, 2); /* <=120ms extrapolation */
  return clamp((renderAt - opts.prevAt) / gap, 0, maxAlpha);
}
/* Teleport guard: respawns / migration resyncs must snap, not slide
   across the arena. Normal 20Hz movement is far below this jump. */
export function interpPos(p: number, c: number, alpha: number, maxJump = 850): number {
  if (Math.abs(c - p) > maxJump) return c;
  return p + (c - p) * alpha;
}

/* ---------- ping / engagement copy (English) ---------- */
export function pingQuality(pingMs: number): { label: string; color: string } {
  if (!pingMs) return { label: "measuring…", color: "#94A3B8" };
  if (pingMs <= 80) return { label: "great", color: "#4ADE80" };
  if (pingMs <= 180) return { label: "okay", color: "#FACC15" };
  return { label: "laggy", color: "#F87171" };
}
export function streakToast(text: string): string {
  if (/DOUBLE/.test(text)) return "Double KO — keep it rolling!";
  if (/TRIPLE/.test(text)) return "Triple KO — you are on fire!";
  if (/RAMPAGE/.test(text)) return "Rampage — nobody can stop you!";
  if (/SHUTDOWN/.test(text)) return "Shutdown — streak ended!";
  if (/FIRST KO/.test(text)) return "First KO — the arena is yours to take!";
  return "";
}

/* ---------- event / board / chat sanitizers (peer-sent payloads) ---------- */
/* control chars + zero-width/bidi spoofing chars (name/text impersonation) */
const stripCtl = (v: unknown, max: number): string =>
  (typeof v === "string" ? v : "")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, "")
    .slice(0, max);
const hexColor = (v: unknown): string | undefined =>
  typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : undefined;

export type NetEvent = { k: string; x?: number; z?: number; r?: number; a?: number; b?: number; text?: string; color?: string };
const EVENT_KINDS = new Set([
  "boom", "hit", "shieldhit", "spark", "smoke", "shoot", "mg", "rocket", "mine",
  "empty", "swap", "ammoout", "dhol", "pickup", "octo", "jump", "land",
  "driftboost", "horn", "portal", "respawn", "kill", "bounty", "banner",
  "surge", "go", "over",
]);
/* Host-sent events drive particles/sounds/banners/toasts on guests — clamp
   count, coordinates, indices and text so a rogue host can't spam or crash. */
export function sanitizeEvents(raw: unknown, total: number, halfWorld: number): NetEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: NetEvent[] = [];
  for (const r of raw.slice(0, 40)) {
    const o = (r || {}) as Record<string, unknown>;
    if (typeof o.k !== "string" || !EVENT_KINDS.has(o.k)) continue;
    const num = (v: unknown, lo: number, hi: number) => {
      const x = Number(v);
      return Number.isFinite(x) ? clamp(x, lo, hi) : undefined;
    };
    const idx = (v: unknown) => {
      const x = Number(v);
      return Number.isInteger(x) && x >= 0 && x < total ? x : undefined;
    };
    out.push({
      k: o.k,
      x: num(o.x, -halfWorld - 200, halfWorld + 200),
      z: num(o.z, -halfWorld - 200, halfWorld + 200),
      /* r: hit = attacker angle (-pi..pi); bounty coins (<=80) / ring radius else */
      r: o.k === "hit" ? num(o.r, -Math.PI, Math.PI) : num(o.r, 0, 1000),
      a: idx(o.a), b: idx(o.b),
      text: stripCtl(o.text, 80) || undefined,
      color: hexColor(o.color),
    });
  }
  return out;
}

export type NetBoardRow = { idx: number; name: string; color: string; kills: number; deaths: number; dmg: number; hp: number; alive: boolean };
export function sanitizeBoardRows(
  raw: unknown, total: number,
  fallbackName: (idx: number) => string, fallbackColor: (idx: number) => string,
): NetBoardRow[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>(), out: NetBoardRow[] = [];
  raw.slice(0, total).forEach((r, i) => {
    const o = (r || {}) as Record<string, unknown>;
    const idxRaw = Number(o.idx);
    const idx = Number.isInteger(idxRaw) ? idxRaw : i;
    if (idx < 0 || idx >= total || seen.has(idx)) return;
    seen.add(idx);
    const n = (v: unknown, hi: number) => {
      const x = Number(v);
      return Number.isFinite(x) ? Math.floor(clamp(x, 0, hi)) : 0;
    };
    out.push({
      idx,
      name: stripCtl(o.name, 12).trim() || fallbackName(idx),
      color: hexColor(o.color) || fallbackColor(idx),
      kills: n(o.kills, 99), deaths: n(o.deaths, 99), dmg: n(o.dmg, 99999),
      hp: n(o.hp, 100), alive: o.alive !== false,
    });
  });
  return out;
}

export function sanitizeChat(rawName: unknown, rawText: unknown): { name: string; text: string } | null {
  const text = stripCtl(rawText, 120).trim();
  if (!text) return null;
  return { name: sanitizeName(rawName), text };
}

/* ---------- host-migration fencing (epoch) ---------- */
/* Epoch = wall-clock ms at race start / takeover, strictly increasing.
   A successor bumps it, so packets from the old host (or a rival successor
   with a lower epoch) are fenced out. The future bound stops epoch
   poisoning: one member claiming epoch=9e15 would otherwise fence out
   every later legit host/start for the rest of the room's life. Bound is
   relative to max(current, now) so a +1 chain off an already-skewed epoch
   still migrates, while a giant jump is rejected. */
export const EPOCH_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
export function parseEpoch(v: unknown): number | null {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null;
}
/* Next epoch for start/rematch/takeover: never goes backwards, even if
   this device's clock is behind the previous host's. */
export function nextEpoch(currentEpoch: number, nowMs: number = Date.now()): number {
  const cur = parseEpoch(currentEpoch) ?? 0;
  const now = Number.isFinite(nowMs) ? Math.floor(nowMs) : 0;
  return Math.max(now, cur + 1);
}
/* Packet belongs to the race we are in (state/over/input/rematch/afk). */
export function isCurrentEpoch(v: unknown, currentEpoch: number): boolean {
  const e = parseEpoch(v);
  return e !== null && currentEpoch > 0 && e === currentEpoch;
}
/* Packet starts a newer race / takeover (start/hostchange/missed-hostchange
   adoption): strictly newer, but not implausibly far in the future. */
export function isNewerEpoch(v: unknown, currentEpoch: number, nowMs: number = Date.now()): boolean {
  const e = parseEpoch(v);
  if (e === null || e <= currentEpoch) return false;
  const ceiling = Math.max(currentEpoch, Number.isFinite(nowMs) ? nowMs : 0) + EPOCH_MAX_FUTURE_SKEW_MS;
  return e <= ceiling;
}
/* Accept a hostchange only when the sender IS the claimed host, the host
   is an existing member (not me), and its epoch passes fencing. */
export function acceptHostChange(opts: {
  from: unknown; hostId: unknown; myId: string;
  epoch: unknown; currentEpoch: number; memberIds: string[]; nowMs?: number;
}): boolean {
  if (typeof opts.hostId !== "string" || !opts.hostId || opts.hostId.length > 40) return false;
  if (opts.from !== opts.hostId) return false; /* nobody appoints someone else */
  if (opts.hostId === opts.myId) return false;
  if (!isNewerEpoch(opts.epoch, opts.currentEpoch, opts.nowMs)) return false;
  return opts.memberIds.includes(opts.hostId);
}

/* ---------- per-sender rate limiting (flood guard) ---------- */
/* Public broker, no auth: a peer who knows the code can flood chat/input/
   ping and make every client burn CPU (and a ping flood makes victims
   publish pongs). Token bucket per (sender, kind): legit rates are
   input/state 20Hz, ping 1Hz, chat human-speed, lobby/control rare —
   limits sit ~1.5-3x above legit so real play never trips them, while a
   flooder is capped to a trickle. Pure + clock-injected for tests.
   Sender ids are spoofable, so the bucket map is size-capped: a flood of
   fake ids evicts the oldest bucket instead of growing memory. */
export type RateKind = "input" | "state" | "ping" | "chat" | "control" | "generic";
export const RATE_LIMITS: Record<RateKind, { burst: number; refillPerSec: number }> = {
  input: { burst: 40, refillPerSec: 30 },
  state: { burst: 40, refillPerSec: 30 },
  ping: { burst: 5, refillPerSec: 3 },
  chat: { burst: 5, refillPerSec: 0.5 },
  control: { burst: 12, refillPerSec: 2 },
  generic: { burst: 10, refillPerSec: 5 },
};
export function rateKindFor(type: unknown): RateKind {
  switch (type) {
    case "input": return "input";
    case "state": return "state";
    case "ping": case "pong": return "ping";
    case "chat": return "chat";
    case "join": case "leave": case "lobby": case "welcome": case "error":
    case "pick": case "mode": case "start": case "over": case "hostchange":
    case "afk": case "rematch": return "control";
    default: return "generic";
  }
}
type Bucket = { tokens: number; at: number };
export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  constructor(private maxBuckets = 256) {}
  /* true = accept this message, false = drop it (over rate) */
  allow(sender: unknown, kind: RateKind, nowMs: number = Date.now()): boolean {
    const id = (typeof sender === "string" ? sender.slice(0, 40) : "") || "?";
    const key = `${kind}:${id}`;
    const lim = RATE_LIMITS[kind] ?? RATE_LIMITS.generic;
    const now = Number.isFinite(nowMs) ? nowMs : 0;
    let b = this.buckets.get(key);
    if (!b) {
      if (this.buckets.size >= this.maxBuckets) {
        const oldest = this.buckets.keys().next().value;
        if (oldest !== undefined) this.buckets.delete(oldest);
      }
      b = { tokens: lim.burst, at: now };
      this.buckets.set(key, b);
    } else {
      /* refresh recency so active legit senders survive eviction */
      this.buckets.delete(key);
      this.buckets.set(key, b);
      const elapsed = Math.max(0, now - b.at); /* clock skew never grants tokens */
      b.tokens = Math.min(lim.burst, b.tokens + (elapsed / 1000) * lim.refillPerSec);
      b.at = Math.max(b.at, now);
    }
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }
  get size(): number { return this.buckets.size; }
  clear(): void { this.buckets.clear(); }
}
