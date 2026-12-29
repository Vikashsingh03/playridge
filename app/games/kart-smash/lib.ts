/* Kart Smash Ridge — pure online/net helpers (no React, no THREE).
   Extracted from page.tsx so the wire rules are unit-testable.
   Honest limits: the default transport is a PUBLIC MQTT broker — anyone
   who knows a room code can publish to its topic. These helpers
   clamp/sanitize everything a peer sends (anti-cheat clamps), but they
   cannot prove identity. The client now presents a server-signed token
   (app/api/kart/token) as MQTT credentials; that is only enforced when a
   private broker (KART_MQTT_BROKER_URL) is configured to verify it. */

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const dist2 = (ax: number, az: number, bx: number, bz: number) => (ax - bx) ** 2 + (az - bz) ** 2;
/* Angle hamesha [-pi, pi] mein: bina wrap ke kart angle badhta rehta tha
   aur guest clamp (+-4 rad) par orientation freeze ho jati thi. */
export function wrapAngle(a: number): number {
  if (!Number.isFinite(a)) return 0;
  let x = a % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x < -Math.PI) x += Math.PI * 2;
  return x;
}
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
/* Broker fallback without stranding guests: the room code (and topic) NEVER
   changes when a broker dies. Every peer derives the same deterministic
   broker order from the code digit — primary first, then the next brokers
   in rotation — and a guest who gets no welcome advances the offset and
   searches the next broker with the SAME code. Previously the host alone
   rotated by changing the code digit, so anyone holding the old code was
   pinned to the dead broker / a room that no longer existed. */
export function brokerOrder(primary: number, brokerCount: number, offset = 0): number[] {
  if (!(brokerCount > 0)) return [];
  const start = ((primary + offset) % brokerCount + brokerCount) % brokerCount;
  return Array.from({ length: brokerCount }, (_, i) => (start + i) % brokerCount);
}
/* Offset that makes `current` the first broker tried (last-good broker). */
export function brokerOffsetFor(primary: number, current: number, brokerCount: number): number {
  if (!(brokerCount > 0)) return 0;
  return ((current - primary) % brokerCount + brokerCount) % brokerCount;
}

/* ---------- player level (badge data broadcast online) ---------- */
/* Single source for the level curve; lobby/roster/board carry this number
   so every screen shows every human's real level, not just your own. */
export function levelFromXp(xp: unknown): number {
  const x = typeof xp === "number" && Number.isFinite(xp) ? Math.max(0, xp) : 0;
  return Math.floor(Math.sqrt(x / 100)) + 1;
}
export function sanitizeLevel(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 999 ? n : undefined;
}

/* ---------- peer data sanitizers (anti-cheat clamps) ---------- */
export const sanitizeName = (v: unknown): string =>
  (typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 12) || "Player";
export const sanitizeChar = (v: unknown, total: number): number | undefined => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n < total ? n : undefined;
};

export type NetMember = { id: string; name: string; char?: number; level?: number };
export type NetRosterEntry = { id: string; name: string; bot: boolean; char?: number; level?: number };

export function sanitizeMembers(raw: unknown, total: number): NetMember[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: NetMember[] = [];
  for (const r of raw.slice(0, total)) {
    const o = (r || {}) as Record<string, unknown>;
    const id = typeof o.id === "string" ? o.id.slice(0, 40) : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: sanitizeName(o.name), char: sanitizeChar(o.char, total), level: sanitizeLevel(o.level) });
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
    out.push({ id, name: sanitizeName(o.name), bot: o.bot === true, char: sanitizeChar(o.char, total), level: sanitizeLevel(o.level) });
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

/* Host-side guest-input expiry: guests send controls at 10-20Hz, so a kart
   whose last accepted input is older than this is no longer being driven
   (drop, hidden tab, dead network) — blank its input instead of letting
   the last gas/fire/steer run on until the 20s AFK takeover. */
export const GUEST_INPUT_EXPIRY_MS = 500;
export function isGuestInputStale(lastAtMs: number, nowMs: number, expiryMs = GUEST_INPUT_EXPIRY_MS): boolean {
  return !(lastAtMs > 0) || nowMs - lastAtMs > expiryMs;
}

/* ---------- respawn grace + death input reset ---------- */
/* Respawn/rescue grace: graceT ke andar doosre kart ka damage poora rukta
   hai — attacker BOT ho ya HUMAN (online spawn-camp bhi nahi chalega),
   shield pool bhi kharch nahi hota. Sirf self-damage (apni mine/blast)
   grace mein bhi lagta hai, warna apne hi blast se free bachav milta. */
export function respawnGraceBlocks(graceT: number, victimIdx: number, attackerIdx: number): boolean {
  return graceT > 0 && attackerIdx !== victimIdx;
}
/* Marne par held controls saaf: jo steer/gas/fire marte waqt daba tha woh
   respawn par purana input bankar nahi chalna chahiye. In-place clear
   (pooled input object bhi chalega), wahi object wapas. */
export function clearHeldInput<T extends NetInput>(inp: T): T {
  inp.mx = 0; inp.my = 0; inp.steer = 0;
  inp.gas = false; inp.brake = false; inp.fire = false; inp.drift = false;
  inp.jump = false; inp.horn = false; inp.swap = false;
  return inp;
}

/* Bot difficulty travels in start/welcome/hostchange — never cast it raw:
   an unknown value would make DIFF[diff] undefined on the next migration. */
export type NetDifficulty = "Easy" | "Medium" | "Hard" | "Extreme";
const DIFFICULTIES = new Set<string>(["Easy", "Medium", "Hard", "Extreme"]);
export function sanitizeDifficulty(v: unknown, fallback: NetDifficulty = "Medium"): NetDifficulty {
  if (typeof v === "string" && DIFFICULTIES.has(v)) return v as NetDifficulty;
  return DIFFICULTIES.has(fallback) ? fallback : "Medium";
}

/* Guest-side clamp of a host state kart row:
   [x,z,y,angle*1000,hp,alive,kills,deaths,weapon,ammo,flags,emote,speed,dmg,reserve,reserveAmmo,respawnTenths,fireCdHundredths,octoTenths,beastTenths]
   flags bits: shield1 boost2 magnet4 drift8 octo16 beast32 — clamp must
   reach 63 or the beast bit is stripped before guests ever see it. */
export function sanitizeKartRow(raw: unknown, halfWorld: number): number[] {
  const r = Array.isArray(raw) ? raw : [];
  const n = (i: number, lo: number, hi: number) => {
    const x = Number(r[i]);
    return Number.isFinite(x) ? clamp(x, lo, hi) : 0;
  };
  /* ammo stack cap weapon-wise (rocket/mine x6, mg x36, dhol x4) — pehle
     99 tak jaata tha, migration/guest HUD par x99 dikh sakta tha. Same
     weapon dono slot me ho toh total bhi cap ke andar. */
  const ammoCap = [0, 6, 6, 36, 4];
  const weapon = Math.floor(n(8, 0, 4)), reserve = Math.floor(n(14, 0, 4));
  const ammo = Math.floor(n(9, 0, ammoCap[weapon]));
  const reserveAmmo = Math.min(Math.floor(n(15, 0, ammoCap[reserve])),
    weapon === reserve ? Math.max(0, ammoCap[weapon] - ammo) : ammoCap[reserve]);
  return [
    n(0, -halfWorld - 200, halfWorld + 200), n(1, -halfWorld - 200, halfWorld + 200),
    n(2, -400, 600), Math.round(wrapAngle(n(3, -1e7, 1e7) / 1000) * 1000), n(4, 0, 100), r[5] === 1 ? 1 : 0,
    Math.floor(n(6, 0, 99)), Math.floor(n(7, 0, 99)),
    weapon, ammo, Math.floor(n(10, 0, 63)),
    Math.floor(n(11, -1, 5)), n(12, 0, 2000), Math.floor(n(13, 0, 99999)),
    reserve, reserveAmmo,
    Math.floor(n(16, 0, 100)), /* respawn timer tenths, guest HUD ke liye */
    Math.floor(n(17, 0, 200)), /* fire cooldown hundredths — guest HUD cd ring */
    Math.floor(n(18, 0, 150)), /* octo timer tenths — guest HUD asal countdown */
    Math.floor(n(19, 0, 150)), /* beast timer tenths */
  ];
}

/* Guest-side clamp of host pickup (gift) rows: [x,z,kindOrMinus1,y].
   Sim gift cap 60 hai aur render pool 64 slots ka — purana guest clamp
   sirf 32 rows rakhta tha, isliye index 32+ wale gift guest ko dikhte hi
   nahi the (host par loot ho jata, guest screen par box gayab) aur host
   migration par unki active state bhi restore nahi hoti thi. Cap ab
   pool ke barabar hai; index preserve hota hai (junk row = inactive
   placeholder), kind allowlist ke bahar = inactive, coords/y kart-row
   jaise clamp — rogue host gift spam/teleport nahi kar sakta. */
export const MAX_PICKUP_ROWS = 64;
export function sanitizePickupRows(raw: unknown, halfWorld: number, kindCount = 9): number[][] {
  if (!Array.isArray(raw)) return [];
  const kinds = Number.isInteger(kindCount) && kindCount > 0 ? kindCount : 9;
  return raw.slice(0, MAX_PICKUP_ROWS).map((r) => {
    const row = Array.isArray(r) ? r : [];
    const num = (i: number, lo: number, hi: number) => {
      const x = Number(row[i]);
      return Number.isFinite(x) ? clamp(x, lo, hi) : 0;
    };
    const kind = Number(row[2]);
    return [
      num(0, -halfWorld - 200, halfWorld + 200),
      num(1, -halfWorld - 200, halfWorld + 200),
      Number.isInteger(kind) && kind >= 0 && kind < kinds ? kind : -1,
      num(3, -400, 600),
    ];
  });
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

export type NetEvent = { k: string; x?: number; z?: number; y?: number; r?: number; a?: number; b?: number; amt?: number; text?: string; color?: string };
const EVENT_KINDS = new Set([
  "boom", "hit", "shieldhit", "spark", "smoke", "shoot", "mg", "rocket", "mine",
  "empty", "swap", "ammoout", "dhol", "pickup", "octo", "beast", "jump", "land",
  "driftboost", "horn", "portal", "respawn", "kill", "bounty", "banner", "heal",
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
      /* y must be copied, not dropped: mg/rocket muzzle + dhol ring sit at
         the kart's level (flyover/tunnel), same clamp as a kart row's y */
      y: num(o.y, -400, 600),
      /* r: hit/shieldhit = attacker angle (-pi..pi); bounty coins (<=80) / ring radius else */
      r: (o.k === "hit" || o.k === "shieldhit") ? num(o.r, -Math.PI, Math.PI) : num(o.r, 0, 1000),
      a: idx(o.a), b: idx(o.b),
      /* amt: hit/shieldhit/heal HP number — floating label ke liye, clamp 0..100 */
      amt: num(o.amt, 0, 100),
      text: stripCtl(o.text, 80) || undefined,
      color: hexColor(o.color),
    });
  }
  return out;
}

export type NetBoardRow = { idx: number; name: string; color: string; kills: number; deaths: number; dmg: number; hp: number; alive: boolean; level?: number };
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
      hp: n(o.hp, 100), alive: o.alive !== false, level: sanitizeLevel(o.level),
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

/* A leave only counts when the sender IS the leaver: without this anyone
   who knows the code could forge {leave, id: host} and force a migration,
   or kick a guest into bot control on the host. Publishers stamp both
   `from` and `id` with their own id. (Ids are still spoofable on a public
   broker — this stops the trivial one-field forgery, not impersonation.) */
export function acceptLeave(opts: { from: unknown; id: unknown; myId: string }): boolean {
  return typeof opts.id === "string" && !!opts.id && opts.id.length <= 40
    && opts.from === opts.id && opts.id !== opts.myId;
}

/* Welcome is how a guest learns the host, so it cannot require a known
   host — but once the host IS known, a welcome from anyone else is a
   hijack attempt (it carries members/roster/epoch/final board). Accept
   only: first contact (no host yet), the known host (resync/rejoin), or
   an existing member with a strictly newer epoch (missed hostchange,
   new host resyncing us). The payload must also name the sender as
   members[0] (the host slot) and include me. */
export function acceptWelcome(opts: {
  from: unknown; myId: string; hostId: string;
  knownMemberIds: string[]; welcomeMemberIds: string[];
  epoch: unknown; currentEpoch: number; nowMs?: number;
}): boolean {
  if (typeof opts.from !== "string" || !opts.from || opts.from.length > 40) return false;
  if (opts.from === opts.myId) return false;
  if (opts.welcomeMemberIds[0] !== opts.from) return false;
  if (!opts.welcomeMemberIds.includes(opts.myId)) return false;
  if (!opts.hostId) return true;
  if (opts.from === opts.hostId) return true;
  return opts.knownMemberIds.includes(opts.from)
    && isNewerEpoch(opts.epoch, opts.currentEpoch, opts.nowMs);
}

/* ---------- one reward per race (rejoin farm guard) ---------- */
/* finishRace's in-memory flags reset on leave/rejoin, so leaving a finished
   race and rejoining it (welcome replays the final board) would pay coins/
   XP/gems again. Persist rewarded race ids (room code + epoch; a rematch
   is a new epoch and pays legitimately) and check before granting. */
export function rewardedRaceId(code: string, epoch: number): string {
  return epoch > 0 ? `${code || "offline"}:${epoch}` : "";
}
export function parseRewardedRaces(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x).slice(-20) : [];
  } catch { return []; }
}
export function markRewardedRace(list: string[], id: string): string[] {
  if (!id || list.includes(id)) return list;
  return [...list, id].slice(-20);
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

/* ---------- profile integrity (coin/XP tamper guard) ---------- */
/* Coins/gems/XP are sealed two ways: this local tag (instant, offline)
   plus a server-signed token from app/api/kart/token (HMAC, secret stays
   on the server; each seal step is delta-capped there). On load a valid
   server token wins over the local copy, so a hand-edited balance is
   rolled back. HONEST LIMIT: still no account/DB — a fresh device can
   bootstrap at legacy caps and slow farming at the allowed rate is
   possible. Real fix = server-owned profile; never treat these balances
   as trusted for anything competitive. */
export type KartProfile = { coins: number; gems: number; xp: number; skins: number[]; wheels: number[] };
export const PROFILE_DEFAULT: KartProfile = { coins: 150, gems: 5, xp: 0, skins: [0], wheels: [0] };
/* Generous vs legit earning (~<=200 coins, 1 gem, ~<=300 XP per race):
   caps only bite on values no honest play reaches. Legacy = pre-tag saves,
   accepted once (clamped tighter) and re-sealed on the next write. */
export const PROFILE_CAPS = { coins: 2_000_000, gems: 100_000, xp: 10_000_000 };
export const PROFILE_LEGACY_CAPS = { coins: 250_000, gems: 5_000, xp: 1_000_000 };
const PROFILE_SALT = "playridge:kart-profile:v1";
/* FNV-1a 32-bit, run twice with different seeds -> 16 hex chars. Not crypto
   (see limit above); just makes a hand-edited value fail verification. */
export function integrityTag(parts: readonly (string | number)[]): string {
  const s = `${PROFILE_SALT}|${parts.join("|")}`;
  let out = "";
  for (const seed of [0x811c9dc5, 0x01000193]) {
    let h = seed >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    out += h.toString(16).padStart(8, "0");
  }
  return out;
}
export function clampProfile(p: KartProfile, caps: typeof PROFILE_CAPS): KartProfile {
  const num = (v: unknown, cap: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(cap, Math.max(0, Math.floor(v))) : 0;
  const ids = (v: unknown) => {
    const list = Array.isArray(v)
      ? [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 0 && x < 64))]
      : [];
    return list.includes(0) ? list : [0, ...list];
  };
  return { coins: num(p.coins, caps.coins), gems: num(p.gems, caps.gems), xp: num(p.xp, caps.xp), skins: ids(p.skins), wheels: ids(p.wheels) };
}
function profileTag(p: KartProfile): string {
  return integrityTag([p.coins, p.gems, p.xp, p.skins.join(","), p.wheels.join(",")]);
}
/* Every localStorage write of the profile must go through this. */
export function sealProfile(p: KartProfile): KartProfile & { _v: 1; _t: string } {
  const clean = clampProfile(p, PROFILE_CAPS);
  return { ...clean, _v: 1, _t: profileTag(clean) };
}
/* Read side. Returns null only when there is nothing usable stored.
   Tag present but wrong -> tampered/corrupt: reset to defaults rather
   than honour any of it. No tag -> legacy save: clamp hard, accept. */
export function openProfile(raw: string | null): KartProfile | null {
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.coins !== "number") return null;
  const p = clampProfile(
    { coins: o.coins, gems: o.gems as number, xp: o.xp as number, skins: o.skins as number[], wheels: o.wheels as number[] },
    typeof o._t === "string" ? PROFILE_CAPS : PROFILE_LEGACY_CAPS,
  );
  if (typeof o._t === "string" && o._t !== profileTag(p)) return { ...PROFILE_DEFAULT, skins: [0], wheels: [0] };
  return p;
}
