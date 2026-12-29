import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PHYS, stepDrive, moveKartSubsteps, kartKartCollision, addKnockback,
  decayKnockback, bounceVelocity, turnRate,
} from "../app/games/kart-smash/physics";

test("drive reaches cruise speed, bot mul applied", () => {
  let v = { vx: 0, vz: 0 };
  for (let i = 0; i < 600; i++) {
    const r = stepDrive({ ...v, angle: 0, throttle: 0.92, boost: false, drifting: false, grounded: true, surface: "asphalt", dt: 1 / 60 });
    v = { vx: r.vx, vz: r.vz };
  }
  assert.ok(Math.abs(Math.hypot(v.vx, v.vz) - 365 * 0.92) < 2);
});

test("no tunnelling through 26u rail at boost+knockback speed", () => {
  const walls = [{ x: 200, z: 0, w: 26, d: 800, l: 1 }];
  let s = { x: 0, z: 0, vx: 1335, vz: 0, kbx: 0, kbz: 0 };
  for (let i = 0; i < 60; i++) {
    const r = moveKartSubsteps({ ...s, dt: 1 / 60, bounds: 1520, walls });
    s = { x: r.x, z: r.z, vx: r.vx, vz: r.vz, kbx: r.kbx, kbz: r.kbz };
    assert.ok(s.x <= 200 - 13 + PHYS.kartRadius, `kart crossed rail centre: ${s.x}`);
  }
});

test("knockback cap and decay travel bounded (dhol 460 snow < 200u)", () => {
  const capped = addKnockback({ x: 500, z: 500 }, 500, 500);
  assert.ok(Math.hypot(capped.x, capped.z) <= PHYS.knockbackCap + 0.001);
  let kb = { x: 460, z: 0 }, travel = 0;
  for (let i = 0; i < 600 && (kb.x || kb.z); i++) {
    travel += kb.x / 60;
    kb = decayKnockback(kb, 1 / 60, "snow", true);
  }
  assert.ok(travel < 200, `dhol travel ${travel}`);
});

test("kart-kart collision separates and transfers momentum", () => {
  const hit = kartKartCollision(
    { x: 0, z: 0, vx: 300, vz: 0 }, { x: 40, z: 0, vx: 0, vz: 0 });
  assert.ok(hit);
  assert.ok(Math.hypot(hit!.b.x - hit!.a.x, hit!.b.z - hit!.a.z) >= PHYS.kartDiameter - 0.001);
  assert.ok(hit!.b.vx > 0 && hit!.a.vx < 300);
});

test("wall bounce: slow contact slides, fast contact soft rebound", () => {
  const slow = bounceVelocity({ vx: -100, vz: 50, nx: 1, nz: 0 });
  assert.equal(slow.vx, 0);
  const fast = bounceVelocity({ vx: -365, vz: 0, nx: 1, nz: 0 });
  assert.ok(fast.vx > 0 && fast.vx < 90, `rebound ${fast.vx}`);
});

test("bot chase turn no longer out-turns player by 43% on snow", () => {
  const bot = turnRate({ mode: "chase", drifting: false, grounded: true, surface: "snow", speed: 300 });
  const player = turnRate({ mode: "direct", drifting: false, grounded: true, surface: "snow", speed: 300 });
  assert.ok(bot / player < 1.3, `ratio ${bot / player}`);
});
