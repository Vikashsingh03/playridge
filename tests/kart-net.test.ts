import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeRoomCode, brokerFromCode, sanitizeInput, sanitizeKartRow,
  sanitizeMembers, sanitizeRoster, assignCharacters, migrationRank,
  migrationDelayMs, shouldMigrate, interpAlpha, interpPos, pingQuality, streakToast,
} from "../app/games/kart-smash/lib";

test("room code: spaces/dashes/lowercase normalize, typos rejected", () => {
  assert.deepEqual(normalizeRoomCode(" 1ab-cd2 "), { code: "1ABCD2", error: "" });
  assert.ok(normalizeRoomCode("1AB").error);
  assert.ok(normalizeRoomCode("1ABCO2").error); // O never used
  assert.ok(normalizeRoomCode("1ABC12").error); // 1 never used in body
  assert.equal(brokerFromCode("1ABCD2", 3), 0);
  assert.equal(brokerFromCode("3ABCD2", 3), 2);
  assert.equal(brokerFromCode("XABCD2", 3), null); // legacy letter code
});

test("input clamp: axes unit circle, buttons strict booleans, no position fields", () => {
  const inp = sanitizeInput({ mx: 99, my: 99, steer: -50, gas: "yes", fire: true, x: 5000, hp: 1 });
  assert.ok(Math.hypot(inp.mx, inp.my) <= 1.0001);
  assert.equal(inp.steer, -1);
  assert.equal(inp.gas, false);
  assert.equal(inp.fire, true);
  assert.ok(!("x" in inp) && !("hp" in inp));
  assert.equal(sanitizeInput({ mx: NaN, my: Infinity }).mx, 0);
});

test("state row clamp: hp/kills/ammo/pos bounded", () => {
  const r = sanitizeKartRow([99999, -99999, 9999, 99999, 500, 1, 500, -3, 99, 500, 999, 99, 99999, 1e9, 99, 500], 1600);
  assert.deepEqual(r, [1800, -1800, 600, 4000, 100, 1, 99, 0, 4, 99, 31, 5, 2000, 99999, 4, 99]);
  assert.equal(sanitizeKartRow("junk", 1600).length, 16);
});

test("members/roster sanitize: dedupe, cap, char range, name trim", () => {
  const m = sanitizeMembers([
    { id: "a", name: "  Ashok Kumar Singh  ", char: 2 },
    { id: "a", name: "dupe", char: 3 },
    { id: "b", name: "", char: 99 },
    { name: "noid" },
  ], 6);
  assert.equal(m.length, 2);
  assert.equal(m[0].name.length, 12);
  assert.equal(m[1].char, undefined);
  const r = sanitizeRoster([{ id: "x", name: "X", bot: "yes", char: 1 }], 6);
  assert.equal(r[0].bot, false);
});

test("character assignment: first claim wins, conflicts get next free, all unique", () => {
  assert.deepEqual(assignCharacters([2, 2, undefined, 0], 6), [2, 1, 3, 0]);
  assert.deepEqual(assignCharacters([undefined, undefined], 6), [0, 1]);
  const all = assignCharacters([5, 5, 5, 5, 5, 5], 6);
  assert.equal(new Set(all).size, 6);
});

test("migration election: next member first, staggered, explicit leave fast", () => {
  const members = [{ id: "host", name: "H" }, { id: "g1", name: "A" }, { id: "g2", name: "B" }];
  assert.equal(migrationRank(members, "host", "g1"), 0);
  assert.equal(migrationRank(members, "host", "g2"), 1);
  assert.equal(migrationRank(members, "host", "host"), -1);
  assert.ok(migrationDelayMs(1) > migrationDelayMs(0));
  assert.equal(shouldMigrate({ role: "guest", rank: 0, silentMs: 500, hostLeft: true }), true);
  assert.equal(shouldMigrate({ role: "guest", rank: 1, silentMs: 500, hostLeft: true }), false);
  assert.equal(shouldMigrate({ role: "guest", rank: 0, silentMs: 6000, hostLeft: false }), false);
  assert.equal(shouldMigrate({ role: "guest", rank: 0, silentMs: 7500, hostLeft: false }), true);
  assert.equal(shouldMigrate({ role: "host", rank: 0, silentMs: 99999, hostLeft: true }), false);
});

test("interpolation: past-render, capped extrapolation, teleport snap", () => {
  const a = interpAlpha({ now: 1100, prevAt: 1000, currAt: 1050, pingMs: 40, jitterMs: 0 });
  assert.ok(a > 0 && a <= 1 + 120 / 50);
  const late = interpAlpha({ now: 5000, prevAt: 1000, currAt: 1050, pingMs: 40, jitterMs: 0 });
  assert.equal(late, 3); // capped extrapolation, then holds
  assert.equal(interpPos(0, 100, 0.5), 50);
  assert.equal(interpPos(0, 2000, 0.5), 2000); // respawn snap
  assert.equal(interpAlpha({ now: 0, prevAt: 100, currAt: 100, pingMs: 0, jitterMs: 0 }), 1);
});

test("ping + streak copy is honest English", () => {
  assert.equal(pingQuality(0).label, "measuring…");
  assert.equal(pingQuality(50).label, "great");
  assert.equal(pingQuality(500).label, "laggy");
  assert.match(streakToast("DOUBLE KO!"), /Double KO/);
  assert.equal(streakToast("GO!"), "");
});

test("events/board/chat sanitize: clamps, allowlist, dedupe", async () => {
  const { sanitizeEvents, sanitizeBoardRows, sanitizeChat, acceptHostChange } =
    await import("../app/games/kart-smash/lib");
  const evs = sanitizeEvents([
    { k: "kill", a: 1, b: 99, x: 99999, z: -99999, text: "x".repeat(200), color: "red;evil" },
    { k: "nuke", a: 0 },
    "junk",
    { k: "banner", text: "DOUBLE KO!", color: "#FF7A29" },
  ], 6, 1600);
  assert.equal(evs.length, 2);
  assert.equal(evs[0].b, undefined);
  assert.equal(evs[0].x, 1800);
  assert.equal(evs[0].text?.length, 80);
  assert.equal(evs[0].color, undefined);
  assert.equal(evs[1].color, "#FF7A29");
  assert.equal(sanitizeEvents(Array(100).fill({ k: "go" }), 6, 1600).length, 40);

  const board = sanitizeBoardRows([
    { idx: 2, name: "  Ashok Kumar Singh ", color: "#7C3AED", kills: 500, deaths: -1, dmg: 1e9, hp: 500 },
    { idx: 2, name: "dupe" },
    { idx: 99, name: "ghost" },
    { name: "", color: "url(evil)", kills: "3" },
  ], 6, (i) => `Kart ${i + 1}`, () => "#123456");
  assert.equal(board.length, 2);
  assert.deepEqual(
    [board[0].kills, board[0].deaths, board[0].dmg, board[0].hp],
    [99, 0, 99999, 100],
  );
  assert.equal(board[1].name, "Kart 4");
  assert.equal(board[1].color, "#123456");

  assert.equal(sanitizeChat("A", "  hi\u0007 there  ")?.text, "hi there");
  assert.equal(sanitizeChat("A", "   "), null);
  assert.equal(sanitizeChat("A", "x".repeat(300))?.text.length, 120);

  const base = { myId: "me", currentEpoch: 100, memberIds: ["old", "me", "next"] };
  assert.equal(acceptHostChange({ ...base, from: "next", hostId: "next", epoch: 101 }), true);
  assert.equal(acceptHostChange({ ...base, from: "old", hostId: "next", epoch: 101 }), false); // appointing another
  assert.equal(acceptHostChange({ ...base, from: "next", hostId: "next", epoch: 100 }), false); // stale epoch fenced
  assert.equal(acceptHostChange({ ...base, from: "stranger", hostId: "stranger", epoch: 999 }), false); // not a member
  assert.equal(acceptHostChange({ ...base, from: "me", hostId: "me", epoch: 999 }), false);
  // epoch poisoning: giant future epoch rejected, +1 chain off skewed epoch ok
  assert.equal(acceptHostChange({ ...base, from: "next", hostId: "next", epoch: 9e15, nowMs: 1000 }), false);
  assert.equal(acceptHostChange({ ...base, currentEpoch: 9e12, from: "next", hostId: "next", epoch: 9e12 + 1, nowMs: 1000 }), true);
  assert.equal(acceptHostChange({ ...base, from: "next", hostId: "next", epoch: "101" }), false); // wire epoch must be a number
  assert.equal(acceptHostChange({ ...base, from: "next", hostId: "next", epoch: 101.5 }), false);
});

test("epoch fencing helpers: next/current/newer", async () => {
  const { parseEpoch, nextEpoch, isCurrentEpoch, isNewerEpoch, EPOCH_MAX_FUTURE_SKEW_MS } =
    await import("../app/games/kart-smash/lib");
  assert.equal(parseEpoch(123), 123);
  assert.equal(parseEpoch("123"), null);
  assert.equal(parseEpoch(0), null);
  assert.equal(parseEpoch(NaN), null);
  assert.equal(nextEpoch(100, 5000), 5000); // clock ahead wins
  assert.equal(nextEpoch(5000, 100), 5001); // clock behind: still strictly newer
  assert.equal(nextEpoch(0, 5000), 5000);
  assert.ok(nextEpoch(5000, 5000) > 5000);
  assert.equal(isCurrentEpoch(5000, 5000), true);
  assert.equal(isCurrentEpoch(4999, 5000), false); // old host/race fenced
  assert.equal(isCurrentEpoch("5000", 5000), false);
  assert.equal(isCurrentEpoch(0, 0), false); // no race yet
  assert.equal(isNewerEpoch(5001, 5000, 5000), true);
  assert.equal(isNewerEpoch(5000, 5000, 5000), false);
  assert.equal(isNewerEpoch(5000 + EPOCH_MAX_FUTURE_SKEW_MS + 1, 5000, 5000), false); // poison jump
  assert.equal(isNewerEpoch(6000, 0, 5000), true); // lobby: first race epoch
});

test("ev/chat hardening: hit angle, bidi spoof strip", async () => {
  const { sanitizeEvents, sanitizeChat } = await import("../app/games/kart-smash/lib");
  const [hit, boom] = sanitizeEvents([
    { k: "hit", a: 0, r: 999 }, { k: "boom", x: 0, z: 0, r: -50 },
  ], 6, 1600);
  assert.equal(hit.r, Math.PI);
  assert.equal(boom.r, 0);
  assert.equal(sanitizeChat("A\u202eB", "hi\u200bthere")?.text, "hithere");
  assert.equal(sanitizeChat("A", "\u200b\ufeff"), null);
});

test("rate limit: legit rates pass, floods capped per sender+kind", async () => {
  const { RateLimiter, rateKindFor, RATE_LIMITS } = await import("../app/games/kart-smash/lib");
  assert.equal(rateKindFor("input"), "input");
  assert.equal(rateKindFor("pong"), "ping");
  assert.equal(rateKindFor("join"), "control");
  assert.equal(rateKindFor("nuke"), "generic");
  assert.equal(rateKindFor(42), "generic");

  const rl = new RateLimiter();
  // legit guest input at 20Hz for 3s: never dropped
  for (let i = 0; i < 60; i++) assert.equal(rl.allow("g1", "input", i * 50), true);
  // legit ping 1Hz
  for (let i = 0; i < 10; i++) assert.equal(rl.allow("g1", "ping", i * 1000), true);

  // chat flood: burst allowed, then capped; other sender/kind unaffected
  const chat = Array.from({ length: 30 }, () => rl.allow("spammer", "chat", 0));
  assert.equal(chat.filter(Boolean).length, RATE_LIMITS.chat.burst);
  assert.equal(rl.allow("g1", "chat", 0), true);
  assert.equal(rl.allow("spammer", "input", 0), true);
  // chat refills slowly: +2s = 1 more, not a fresh burst
  assert.equal(rl.allow("spammer", "chat", 2000), true);
  assert.equal(rl.allow("spammer", "chat", 2000), false);

  // input flood at one instant capped at burst, refills at 30/s
  const inp = Array.from({ length: 200 }, () => rl.allow("bot", "input", 0));
  assert.equal(inp.filter(Boolean).length, RATE_LIMITS.input.burst);
  assert.equal(rl.allow("bot", "input", 1000), true);
  // backwards clock grants nothing
  const back = new RateLimiter();
  for (let i = 0; i < RATE_LIMITS.ping.burst; i++) back.allow("x", "ping", 5000);
  assert.equal(back.allow("x", "ping", 0), false);
  // missing/non-string sender shares one bucket, cannot bypass by omitting id
  const anon = new RateLimiter();
  const a = Array.from({ length: 20 }, () => anon.allow(undefined, "chat", 0));
  assert.equal(a.filter(Boolean).length, RATE_LIMITS.chat.burst);
});

test("rate limit: bucket map capped against fake-id flood", async () => {
  const { RateLimiter } = await import("../app/games/kart-smash/lib");
  const rl = new RateLimiter(16);
  for (let i = 0; i < 500; i++) rl.allow(`fake-${i}`, "generic", 0);
  assert.ok(rl.size <= 16);
  rl.clear();
  assert.equal(rl.size, 0);
});
