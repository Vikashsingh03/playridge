import { test } from "node:test";
import assert from "node:assert/strict";
import { sealProfile, openProfile, PROFILE_DEFAULT } from "../app/games/kart-smash/lib";

test("profile: sealed round-trip survives", () => {
  const p = { coins: 1234, gems: 7, xp: 5678, skins: [0, 2], wheels: [0, 1] };
  assert.deepEqual(openProfile(JSON.stringify(sealProfile(p))), p);
});

test("profile: hand-edited coins reset to defaults", () => {
  const sealed = sealProfile({ coins: 200, gems: 5, xp: 100, skins: [0], wheels: [0] });
  const tampered = JSON.stringify({ ...sealed, coins: 999999 });
  assert.deepEqual(openProfile(tampered), PROFILE_DEFAULT);
  const tamperedSkins = JSON.stringify({ ...sealed, skins: [0, 1, 2, 3, 4, 5] });
  assert.deepEqual(openProfile(tamperedSkins), PROFILE_DEFAULT);
});

test("profile: legacy untagged save accepted but clamped", () => {
  const legacy = JSON.stringify({ coins: 999999999, gems: -3, xp: 500, skins: [0, 99, 2.5], wheels: "x" });
  assert.deepEqual(openProfile(legacy), { coins: 250000, gems: 0, xp: 500, skins: [0], wheels: [0] });
  const honest = JSON.stringify({ coins: 800, gems: 3, xp: 1200, skins: [0, 1], wheels: [0] });
  assert.deepEqual(openProfile(honest), { coins: 800, gems: 3, xp: 1200, skins: [0, 1], wheels: [0] });
});

test("profile: garbage returns null", () => {
  assert.equal(openProfile(null), null);
  assert.equal(openProfile("not json"), null);
  assert.equal(openProfile(JSON.stringify({ coins: "lots" })), null);
});

test("server token: secret env, dev fallback only outside production", async () => {
  const { kartTokenSecret, kartMqttBrokerUrl } = await import("../lib/kart-token-server");
  assert.deepEqual(kartTokenSecret({ KART_TOKEN_SECRET: "s3cret", NODE_ENV: "production" }),
    { secret: "s3cret", devFallback: false });
  assert.equal(kartTokenSecret({ NODE_ENV: "production" }), null); // prod: no fake seal
  assert.equal(kartTokenSecret({ NODE_ENV: "development" })?.devFallback, true);
  assert.equal(kartMqttBrokerUrl({ KART_MQTT_BROKER_URL: "wss://mqtt.example.com:8084/mqtt" }),
    "wss://mqtt.example.com:8084/mqtt");
  assert.equal(kartMqttBrokerUrl({ KART_MQTT_BROKER_URL: "http://insecure" }), null);
  assert.equal(kartMqttBrokerUrl({}), null);
});

test("server token: MQTT sign/verify, tamper + expiry + audience rejected", async () => {
  const { signKartToken, verifyKartToken, KART_MQTT_AUD, KART_PROFILE_AUD } =
    await import("../lib/kart-token-server");
  const now = 1_800_000_000_000;
  const { token, claims } = signKartToken(
    { aud: KART_MQTT_AUD, sub: "me-abc", room: "1ABCD2", role: "guest", ttlSec: 600 },
    "test-secret", now);
  const ok = verifyKartToken(token, "test-secret", { aud: KART_MQTT_AUD, nowMs: now + 1000 });
  assert.equal(ok?.sub, "me-abc");
  assert.equal(ok?.room, "1ABCD2");
  assert.equal(claims.exp - claims.iat, 600);
  // tampered payload / wrong secret / wrong audience / expired
  const tampered = token.slice(0, -2) + (token.endsWith("aa") ? "bb" : "aa");
  assert.equal(verifyKartToken(tampered, "test-secret", { aud: KART_MQTT_AUD, nowMs: now }), null);
  assert.equal(verifyKartToken(token, "other-secret", { aud: KART_MQTT_AUD, nowMs: now }), null);
  assert.equal(verifyKartToken(token, "test-secret", { aud: KART_PROFILE_AUD, nowMs: now }), null);
  assert.equal(verifyKartToken(token, "test-secret", { aud: KART_MQTT_AUD, nowMs: now + 601_000 }), null);
  assert.equal(verifyKartToken("junk", "test-secret", { aud: KART_MQTT_AUD, nowMs: now }), null);
});

test("server profile seal: bootstrap clamped, step deltas capped, chain wins", async () => {
  const { signKartToken, verifyKartToken, validateProfileSeal, KART_PROFILE_AUD } =
    await import("../lib/kart-token-server");
  const now = 1_800_000_000_000;
  // bootstrap (legacy local save): tighter legacy caps
  const boot = validateProfileSeal({
    deviceId: "kart-dev1", prev: null, nowMs: now,
    next: { coins: 999999999, gems: 99999, xp: 99999999, skins: [0, 1], wheels: [0] },
  });
  assert.ok(boot.ok && boot.bootstrap);
  if (!boot.ok) return;
  assert.deepEqual([boot.profile.coins, boot.profile.gems, boot.profile.xp], [250000, 5000, 1000000]);
  const { token } = signKartToken(
    { aud: KART_PROFILE_AUD, sub: "kart-dev1", profile: { coins: 500, gems: 5, xp: 1000, skins: [0], wheels: [0] }, ttlSec: 86400 },
    "test-secret", now);
  const prev = verifyKartToken(token, "test-secret", { aud: KART_PROFILE_AUD, nowMs: now });
  assert.ok(prev);
  const seal = (next: unknown, at = now + 120_000, deviceId = "kart-dev1") =>
    validateProfileSeal({ deviceId, next, prev, nowMs: at });
  // honest race reward + shop purchase pass
  assert.ok(seal({ coins: 650, gems: 6, xp: 1300, skins: [0], wheels: [0] }).ok);
  assert.ok(seal({ coins: 100, gems: 5, xp: 1000, skins: [0, 2], wheels: [0, 1] }).ok);
  // hand-edited jump, xp/gem decrease, item removal, device swap all fail
  assert.equal(seal({ coins: 999999, gems: 5, xp: 1000, skins: [0], wheels: [0] }).ok, false);
  assert.equal(seal({ coins: 500, gems: 5, xp: 10, skins: [0], wheels: [0] }).ok, false);
  assert.equal(seal({ coins: 500, gems: 5, xp: 1000, skins: [0], wheels: [] }).ok, true); // wheel 0 re-added by clamp
  assert.equal(seal({ coins: 500, gems: 5, xp: 1000, skins: [0], wheels: [0] }, now + 120_000, "kart-other").ok, false);
  // reward spam right after previous seal is too soon
  assert.equal(seal({ coins: 600, gems: 5, xp: 1100, skins: [0], wheels: [0] }, now + 1000).ok, false);
  // expired-but-genuine prev token may still seal (chain refresh)
  const expiredPrev = verifyKartToken(token, "test-secret",
    { aud: KART_PROFILE_AUD, nowMs: now + 90000_000, allowExpired: true });
  assert.ok(expiredPrev);
});

test("mqtt verify binding: username/clientId match token claims or deny", async () => {
  const { signKartToken, mqttVerifyBindingOk, KART_MQTT_AUD } =
    await import("../lib/kart-token-server");
  const now = 1_800_000_000_000;
  const { claims } = signKartToken(
    { aud: KART_MQTT_AUD, sub: "me-abc", room: "1ABCD2", role: "host", ttlSec: 600 },
    "test-secret", now);
  const username = "kart:1ABCD2:me-abc";
  const clientId = `playridge-kart-me-abc-${claims.jti.slice(0, 8)}`;
  assert.equal(mqttVerifyBindingOk(claims, { username, clientId }), true);
  assert.equal(mqttVerifyBindingOk(claims, {}), true); // broker fields na bheje: token-only
  assert.equal(mqttVerifyBindingOk(claims, { username: "kart:1ABCD2:someone-else" }), false);
  assert.equal(mqttVerifyBindingOk(claims, { username: "kart:2ZZZZ9:me-abc" }), false);
  assert.equal(mqttVerifyBindingOk(claims, { clientId: "playridge-kart-me-abc-deadbeef" }), false);
});
