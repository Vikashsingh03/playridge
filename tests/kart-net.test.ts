import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeRoomCode, brokerFromCode, sanitizeInput, sanitizeKartRow,
  sanitizeMembers, sanitizeRoster, assignCharacters, migrationRank,
  migrationDelayMs, shouldMigrate, interpAlpha, interpPos, pingQuality, streakToast,
  respawnGraceBlocks, clearHeldInput, wrapAngle,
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
  assert.deepEqual(r, [1800, -1800, 600, -532, 100, 1, 99, 0, 4, 4, 63, 5, 2000, 99999, 4, 0, 0, 0, 0, 0]); // angle wrapped, purana +-4000 clamp nahi
  // respawn tenths (index 16) survives, clamped 0..100
  assert.equal(sanitizeKartRow([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, -1, 0, 0, 0, 0, 25], 1600)[16], 25);
  assert.equal(sanitizeKartRow([0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, -1, 0, 0, 0, 0, 9999], 1600)[16], 100);
  assert.equal(sanitizeKartRow("junk", 1600).length, 20);
  // guest HUD timers (17 fireCd hundredths, 18 octo, 19 beast tenths) survive + clamp
  const tr = sanitizeKartRow([0,0,0,0,100,1,0,0,3,10,48,-1,0,0,0,0,0,65,73,9999], 1600);
  assert.deepEqual(tr.slice(17), [65, 73, 150]);
  assert.deepEqual(sanitizeKartRow([0,0,0,0,100,1,0,0,3,10,0,-1,0,0,0,0], 1600).slice(17), [0, 0, 0]); // purana host: timers 0
  // beast flag is bit 32: it must survive the clamp (0..63), alone and combined
  assert.equal(sanitizeKartRow([0, 0, 0, 0, 100, 1, 0, 0, 0, 0, 32, -1, 0, 0, 0, 0], 1600)[10], 32);
  assert.equal(sanitizeKartRow([0, 0, 0, 0, 100, 1, 0, 0, 0, 0, 63, -1, 0, 0, 0, 0], 1600)[10], 63);
  assert.equal(sanitizeKartRow([0, 0, 0, 0, 100, 1, 0, 0, 0, 0, -5, -1, 0, 0, 0, 0], 1600)[10], 0);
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

test("beast event allowlisted, event y copied + clamped", async () => {
  const { sanitizeEvents } = await import("../app/games/kart-smash/lib");
  const evs = sanitizeEvents([
    { k: "beast", x: 10, z: 20, a: 2 },
    { k: "rocket", x: 0, z: 0, y: 184, a: 1 }, // flyover muzzle height survives
    { k: "dhol", x: 0, z: 0, y: -135, r: 240, a: 0 }, // tunnel level survives
    { k: "mg", x: 0, z: 0, y: 99999, a: 0 },
    { k: "boom", x: 0, z: 0, y: "high" },
  ], 6, 1600);
  assert.deepEqual(evs.map((e) => e.k), ["beast", "rocket", "dhol", "mg", "boom"]);
  assert.equal(evs[1].y, 184);
  assert.equal(evs[2].y, -135);
  assert.equal(evs[3].y, 600); // clamped like a kart row's y
  assert.equal(evs[4].y, undefined);
});

test("diff sanitize: only the four real difficulties pass", async () => {
  const { sanitizeDifficulty } = await import("../app/games/kart-smash/lib");
  assert.equal(sanitizeDifficulty("Hard"), "Hard");
  assert.equal(sanitizeDifficulty("Extreme", "Easy"), "Extreme");
  assert.equal(sanitizeDifficulty("Impossible"), "Medium");
  assert.equal(sanitizeDifficulty("hard"), "Medium"); // case-sensitive, no cast-through
  assert.equal(sanitizeDifficulty(undefined, "Easy"), "Easy"); // keep current on missing
  assert.equal(sanitizeDifficulty(null, "bogus" as never), "Medium"); // bad fallback too
  assert.equal(sanitizeDifficulty(3), "Medium");
});

test("forged leave: sender must be the leaver", async () => {
  const { acceptLeave } = await import("../app/games/kart-smash/lib");
  assert.equal(acceptLeave({ from: "g1", id: "g1", myId: "me" }), true);
  assert.equal(acceptLeave({ from: "g1", id: "host", myId: "me" }), false); // forge host leave -> migration
  assert.equal(acceptLeave({ from: "g1", id: "g2", myId: "me" }), false); // kick another guest
  assert.equal(acceptLeave({ from: undefined, id: "host", myId: "me" }), false); // old one-field form
  assert.equal(acceptLeave({ from: "me", id: "me", myId: "me" }), false); // own echo
  assert.equal(acceptLeave({ from: 7, id: 7, myId: "me" }), false);
  assert.equal(acceptLeave({ from: "", id: "", myId: "me" }), false);
});

test("welcome hijack guard: known host / member+newer epoch only", async () => {
  const { acceptWelcome } = await import("../app/games/kart-smash/lib");
  const base = {
    myId: "me", hostId: "host", knownMemberIds: ["host", "me", "g2"],
    currentEpoch: 1000, nowMs: 1000,
  };
  // known host resync/rejoin welcome
  assert.equal(acceptWelcome({ ...base, from: "host", welcomeMemberIds: ["host", "me"], epoch: 1000 }), true);
  // stranger hijack mid-race: fake roster/epoch/board
  assert.equal(acceptWelcome({ ...base, from: "evil", welcomeMemberIds: ["evil", "me"], epoch: 1001 }), false);
  // fellow guest hijack without a newer epoch
  assert.equal(acceptWelcome({ ...base, from: "g2", welcomeMemberIds: ["g2", "me"], epoch: 1000 }), false);
  // missed hostchange: existing member + strictly newer epoch resyncs us
  assert.equal(acceptWelcome({ ...base, from: "g2", welcomeMemberIds: ["g2", "me"], epoch: 1001 }), true);
  // ...but not with a poisoned far-future epoch
  assert.equal(acceptWelcome({ ...base, from: "g2", welcomeMemberIds: ["g2", "me"], epoch: 9e15 }), false);
  // payload must name sender as host slot and include me
  assert.equal(acceptWelcome({ ...base, from: "host", welcomeMemberIds: ["me", "host"], epoch: 1000 }), false);
  assert.equal(acceptWelcome({ ...base, from: "host", welcomeMemberIds: ["host", "g2"], epoch: 1000 }), false);
  // first contact (host not learned yet) is how joining works
  assert.equal(acceptWelcome({ ...base, hostId: "", knownMemberIds: [], from: "host", welcomeMemberIds: ["host", "me"], epoch: undefined }), true);
  assert.equal(acceptWelcome({ ...base, hostId: "", knownMemberIds: [], from: "me", welcomeMemberIds: ["me"], epoch: undefined }), false);
});

test("guest input expiry: 500ms without an accepted input is stale", async () => {
  const { isGuestInputStale, GUEST_INPUT_EXPIRY_MS } = await import("../app/games/kart-smash/lib");
  assert.equal(GUEST_INPUT_EXPIRY_MS, 500);
  assert.equal(isGuestInputStale(1000, 1000), false);
  assert.equal(isGuestInputStale(1000, 1500), false); // exactly at the bound: still live
  assert.equal(isGuestInputStale(1000, 1501), true);
  assert.equal(isGuestInputStale(0, 1000), true); // never sent anything
  assert.equal(isGuestInputStale(2000, 1000), false); // clock skew never expires early
});

test("reward farm guard: one paid reward per code+epoch", async () => {
  const { rewardedRaceId, parseRewardedRaces, markRewardedRace } =
    await import("../app/games/kart-smash/lib");
  assert.equal(rewardedRaceId("1ABCD2", 12345), "1ABCD2:12345");
  assert.equal(rewardedRaceId("", 12345), "offline:12345");
  assert.equal(rewardedRaceId("1ABCD2", 0), ""); // no epoch, no id
  assert.deepEqual(parseRewardedRaces(null), []);
  assert.deepEqual(parseRewardedRaces("junk"), []);
  assert.deepEqual(parseRewardedRaces('["a:1", 7, "", "b:2"]'), ["a:1", "b:2"]);
  const once = markRewardedRace([], "1ABCD2:12345");
  assert.deepEqual(markRewardedRace(once, "1ABCD2:12345"), once); // rejoin same race: no second entry
  assert.deepEqual(markRewardedRace(once, "1ABCD2:99999"), ["1ABCD2:12345", "1ABCD2:99999"]); // rematch pays
  const many = Array.from({ length: 25 }, (_, i) => `c:${i}`);
  assert.equal(markRewardedRace(many, "c:new").length, 20); // capped, oldest dropped
});

test("broker fallback: same code, deterministic order, guest search rotation", async () => {
  const { brokerOrder, brokerOffsetFor } = await import("../app/games/kart-smash/lib");
  // primary from code digit, then rotation — every peer derives the same list
  assert.deepEqual(brokerOrder(0, 3, 0), [0, 1, 2]);
  assert.deepEqual(brokerOrder(1, 3, 0), [1, 2, 0]);
  assert.deepEqual(brokerOrder(2, 3, 0), [2, 0, 1]);
  // guest with an old code advances offset to search the next broker
  assert.deepEqual(brokerOrder(0, 3, 1), [1, 2, 0]);
  assert.deepEqual(brokerOrder(0, 3, 3), [0, 1, 2]); // full cycle wraps
  // last-good broker becomes first on reconnect
  assert.equal(brokerOffsetFor(0, 2, 3), 2);
  assert.deepEqual(brokerOrder(0, 3, brokerOffsetFor(0, 2, 3)), [2, 0, 1]);
  assert.equal(brokerOffsetFor(2, 0, 3), 1);
  assert.deepEqual(brokerOrder(0, 0, 0), []);
});

test("level badge data: levelFromXp curve + member/roster/board sanitize", async () => {
  const { levelFromXp, sanitizeLevel, sanitizeMembers, sanitizeRoster, sanitizeBoardRows } =
    await import("../app/games/kart-smash/lib");
  assert.equal(levelFromXp(0), 1);
  assert.equal(levelFromXp(99), 1);
  assert.equal(levelFromXp(100), 2);
  assert.equal(levelFromXp(10000), 11);
  assert.equal(levelFromXp("junk"), 1);
  assert.equal(sanitizeLevel(7), 7);
  assert.equal(sanitizeLevel(0), undefined);
  assert.equal(sanitizeLevel(100000), undefined);
  assert.equal(sanitizeLevel(2.5), undefined);
  const m = sanitizeMembers([{ id: "a", name: "A", char: 1, level: 12 }, { id: "b", name: "B", level: 99999 }], 6);
  assert.equal(m[0].level, 12);
  assert.equal(m[1].level, undefined);
  const r = sanitizeRoster([{ id: "x", name: "X", bot: false, char: 0, level: 5 }], 6);
  assert.equal(r[0].level, 5);
  const b = sanitizeBoardRows([{ idx: 1, name: "Y", level: 9 }], 6, () => "P", () => "#123456");
  assert.equal(b[0].level, 9);
});

test("respawn grace: bot AND human attacker blocked, self-damage still lands", () => {
  // victim idx 2, grace chal raha hai (respawn par 4s, rescue par 1.5s)
  assert.equal(respawnGraceBlocks(4, 2, 0), true); // bot attacker
  assert.equal(respawnGraceBlocks(4, 2, 5), true); // human attacker (online spawn-camp)
  assert.equal(respawnGraceBlocks(0.01, 2, 5), true); // grace khatam hone se pehle tak
  assert.equal(respawnGraceBlocks(4, 2, 2), false); // apni mine/blast = self-damage lagega
  assert.equal(respawnGraceBlocks(0, 2, 0), false); // grace khatam: bot maar sakta hai
  assert.equal(respawnGraceBlocks(0, 2, 5), false); // grace khatam: human maar sakta hai
  assert.equal(respawnGraceBlocks(-1, 2, 5), false);
});

test("death held-input reset: clearHeldInput zeroes every control in place", () => {
  const inp = { mx: 0.7, my: -0.7, steer: 1, gas: true, brake: true, fire: true, drift: true, jump: true, horn: true, swap: true };
  const out = clearHeldInput(inp);
  assert.equal(out, inp); // pooled object: wahi reference
  assert.deepEqual(inp, { mx: 0, my: 0, steer: 0, gas: false, brake: false, fire: false, drift: false, jump: false, horn: false, swap: false });
  // respawn ke baad fresh press normal chale: clear ke baad set karna kaam kare
  inp.steer = -1; inp.gas = true;
  assert.equal(inp.steer, -1);
  assert.equal(inp.gas, true);
});

test("gift rows: index 32+ guest tak pahunche, cap/clamp/allowlist sahi", async () => {
  const { sanitizePickupRows, MAX_PICKUP_ROWS } = await import("../app/games/kart-smash/lib");
  assert.equal(MAX_PICKUP_ROWS, 64); // render pool 64, sim gift cap 60
  // host 60 gift bhejta hai: purana 32-clamp index 32..59 gayab kar deta tha
  const host = Array.from({ length: 60 }, (_, i) => [i * 10 - 300, 100 - i, i % 9, i % 3 === 0 ? 150 : 0]);
  host[32] = [320, -320, 8, 150]; host[59] = [-590, 590, 6, -135];
  const guest = sanitizePickupRows(host, 1360, 9);
  assert.equal(guest.length, 60);
  assert.deepEqual(guest[32], [320, -320, 8, 150]); // 33rd gift sync hota hai
  assert.deepEqual(guest[59], [-590, 590, 6, -135]); // aakhri gift bhi
  assert.equal(guest.filter((r) => r[2] >= 0).length, 60);
  // inactive gift (-1) index ke saath bacha rehta hai (migration restore)
  const mixed = sanitizePickupRows([[0, 0, -1, 0], "junk", [99999, -99999, 99, 99999], [10, 20, 2.5, -99999]], 1360, 9);
  assert.deepEqual(mixed[0], [0, 0, -1, 0]);
  assert.deepEqual(mixed[1], [0, 0, -1, 0]); // junk row: index preserve, inactive
  assert.deepEqual(mixed[2], [1560, -1560, -1, 600]); // coords/y clamp, kind allowlist bahar = inactive
  assert.deepEqual(mixed[3], [10, 20, -1, -400]); // fractional kind bhi inactive
  // rogue host flood: cap 64 se aage nahi
  assert.equal(sanitizePickupRows(Array(500).fill([0, 0, 0, 0]), 1360, 9).length, 64);
  assert.deepEqual(sanitizePickupRows("junk", 1360, 9), []);
});

test("wrapAngle: many turns stay in [-pi, pi], guest orientation freeze nahi", () => {
  for (const turns of [1, 5, 50, -50]) {
    const a = wrapAngle(0.7 + turns * Math.PI * 2);
    assert.ok(Math.abs(a - 0.7) < 1e-9, `${turns} turns -> ${a}`);
  }
  assert.equal(wrapAngle(NaN), 0);
  assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-9 || Math.abs(wrapAngle(Math.PI * 3) + Math.PI) < 1e-9);
});
