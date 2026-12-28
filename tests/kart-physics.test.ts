import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PHYS, SURFACES, surfaceFor, stepVertical, jumpVelocity, jumpApex,
  ballisticAirtime, rampLaunch, crestLaunch, landingSpeedKeep, jumpTimers,
  slopeAccel, stepDrive, turnRate, updateDrift, addKnockback, decayKnockback,
  explosionImpulse, bounceVelocity, resolveCircleAabb, kartKartCollision,
  kartTilt, substepCount, moveKartSubsteps,
} from "../app/games/kart-smash/physics";

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

test("surfaces: asphalt grip numbers, themes differ", () => {
  assert.equal(SURFACES.asphalt.grip, 9.5);
  assert.equal(SURFACES.asphalt.driftGrip, 3.2);
  assert.equal(surfaceFor("snow", 0), "snow");
  assert.equal(surfaceFor("desert", 0), "sand");
  assert.equal(surfaceFor("candy", 0), "candy");
  assert.equal(surfaceFor("snow", 1), "asphalt"); // deck
  assert.equal(surfaceFor("desert", 2), "tunnel");
  assert.ok(SURFACES.snow.grip < SURFACES.asphalt.grip);
  assert.ok(SURFACES.sand.maxMul < 1 && SURFACES.candy.grip > SURFACES.asphalt.grip);
});

test("gravity/jump: apex, airtime, tunnel-roof headroom, terminal cap", () => {
  assert.ok(near(jumpApex(PHYS.jumpVy), 83.9, 0.2));
  assert.ok(near(ballisticAirtime(PHYS.jumpVy), 0.754, 0.01));
  assert.ok(ballisticAirtime(0, -150) > 0.5); // deck drop fall time
  assert.ok(jumpApex(jumpVelocity(365)) < 108); // tunnel roof clearance
  assert.equal(jumpVelocity(0), 445);
  const fall = stepVertical({ y: 500, vy: -5000, groundY: 0, dt: 1 / 60 });
  assert.ok(fall.vy >= PHYS.terminalVy);
  const land = stepVertical({ y: 5, vy: -400, groundY: 0, dt: 1 / 60 });
  assert.deepEqual([land.y, land.grounded], [0, true]);
  assert.ok(land.landImpact > 400);
});

test("ramp launch: crest at speed goes airborne, slow/small drop sticks", () => {
  const l = rampLaunch(365, Math.atan2(150, 520));
  assert.ok(l.vy > 95 && l.vy < 110 && l.forward < 365);
  assert.equal(crestLaunch({ prevGroundY: 150, groundY: 150, forwardSpeed: 365, slopeAngle: 0.28, dt: 1 / 60 }).airborne, true);
  assert.equal(crestLaunch({ prevGroundY: 10, groundY: 9, forwardSpeed: 365, slopeAngle: 0, dt: 1 / 60 }).airborne, false);
  assert.equal(landingSpeedKeep(200), 1);
  assert.ok(landingSpeedKeep(595) < 0.8 && landingSpeedKeep(5000) >= 0.7);
});

test("jump timers: coyote + buffer fire once", () => {
  let s = jumpTimers({ coyote: 0, buffer: 0, grounded: true, jumpPressed: false, dt: 1 / 60 });
  s = jumpTimers({ ...s, grounded: false, jumpPressed: true, dt: 1 / 60 }); // pressed just after leaving ground
  assert.equal(s.fire, true);
  const late = jumpTimers({ coyote: 0, buffer: 0, grounded: false, jumpPressed: true, dt: 1 / 60 });
  assert.equal(late.fire, false);
});

test("drive: asphalt reproduces current model, snow slides, slope costs", () => {
  const base = { vx: 365, vz: 100, angle: 0, throttle: 1, boost: false, drifting: false, grounded: true, dt: 1 / 60 };
  const asph = stepDrive({ ...base, surface: "asphalt" });
  assert.ok(near(asph.lateral, 100 * Math.exp(-9.5 / 60), 1e-9));
  const snow = stepDrive({ ...base, surface: "snow" });
  assert.ok(Math.abs(snow.lateral) > Math.abs(asph.lateral)); // slide survives longer
  const drift = stepDrive({ ...base, surface: "asphalt", drifting: true });
  assert.ok(Math.abs(drift.lateral) > Math.abs(asph.lateral));
  assert.ok(slopeAccel(150 / 520) < -100); // uphill drag
  assert.ok(stepDrive({ ...base, surface: "asphalt", slope: 150 / 520 }).forward < asph.forward);
  assert.ok(turnRate({ mode: "direct", drifting: false, grounded: true, surface: "snow", speed: 365 }) <
    turnRate({ mode: "direct", drifting: false, grounded: true, surface: "asphalt", speed: 365 }));
});

test("drift: needs slip, tiers pay 0.95 / 1.5, air release pays nothing", () => {
  const straight = updateDrift({ charge: 0, drifting: true, grounded: true, slipAngle: 0, steer: 0, speed: 300, dt: 1 });
  assert.equal(straight.charge, 0);
  let c = 0;
  for (let i = 0; i < 60; i++) c = updateDrift({ charge: c, drifting: true, grounded: true, slipAngle: 0.4, steer: 1, speed: 300, dt: 1 / 60 }).charge;
  assert.ok(c >= 0.75);
  assert.equal(updateDrift({ charge: c, drifting: false, grounded: true, slipAngle: 0, steer: 0, speed: 300, dt: 1 / 60 }).releasedBoost, c >= 1.6 ? 1.5 : 0.95);
  assert.equal(updateDrift({ charge: 2, drifting: false, grounded: false, slipAngle: 0, steer: 0, speed: 300, dt: 1 / 60 }).releasedBoost, 0);
});

test("knockback: capped, shield-scaled, decays slower in air / on snow", () => {
  const kb = addKnockback({ x: 700, z: 0 }, 720, 0);
  assert.ok(Math.hypot(kb.x, kb.z) <= PHYS.knockbackCap + 1e-9);
  assert.equal(addKnockback({ x: 0, z: 0 }, 400, 0, true).x, 100);
  const ground = decayKnockback({ x: 400, z: 0 }, 0.25, "asphalt", true);
  const air = decayKnockback({ x: 400, z: 0 }, 0.25, "asphalt", false);
  const snow = decayKnockback({ x: 400, z: 0 }, 0.25, "snow", true);
  assert.ok(air.x > snow.x && snow.x > ground.x && ground.x > 100); // side-on blast now actually moves you
  const boom = explosionImpulse({ dx: 10, dz: 0, dist: 0, radius: 185, big: true });
  assert.ok(boom.x > 600 && boom.vy > 200);
});

test("collisions: wall bounce/slide, corner normal, kart shunt", () => {
  const head = bounceVelocity({ vx: -365, vz: 0, nx: 1, nz: 0 });
  assert.ok(head.vx > 100 && head.impact === 365); // bounces back, not dead stop
  const scrape = bounceVelocity({ vx: -40, vz: 300, nx: 1, nz: 0 });
  assert.equal(scrape.vx, 0); assert.ok(scrape.vz < 300 && scrape.vz > 250); // slide + friction
  const corner = resolveCircleAabb({ x: 65, z: 65, radius: 26, box: { x: 0, z: 0, w: 100, d: 100 } });
  assert.ok(corner && corner.nx > 0.6 && corner.nz > 0.6); // diagonal normal at corner
  assert.equal(resolveCircleAabb({ x: 500, z: 0, radius: 26, box: { x: 0, z: 0, w: 100, d: 100 } }), null);
  const hit = kartKartCollision(
    { x: 0, z: 0, vx: 365, vz: 0 }, { x: 40, z: 0, vx: 0, vz: 0 });
  assert.ok(hit && hit.impact === 365 && hit.b.vx > 200 && hit.a.vx < 140);
  assert.ok(Math.hypot(hit!.b.x - hit!.a.x, hit!.b.z - hit!.a.z) >= 53.9);
  assert.equal(kartKartCollision({ x: 0, z: 0, vx: 0, vz: 0 }, { x: 200, z: 0, vx: 0, vz: 0 }), null);
});

test("tilt: smoothed, drift adds roll, airborne pitch from vy not floor", () => {
  const t = kartTilt({ steer: 1, speed: 365, lateral: 120, boost: false, frontH: 30, backH: 0, vy: 0, grounded: true, prevRoll: 0, prevPitch: 0, dt: 1 / 60 });
  assert.ok(t.roll < 0 && Math.abs(t.roll) < 0.1); // eases in, no snap
  const air = kartTilt({ steer: 0, speed: 365, lateral: 0, boost: false, frontH: -500, backH: 500, vy: 300, grounded: false, prevRoll: 0, prevPitch: 0, dt: 0.5 });
  assert.ok(air.pitch > 0.1); // nose up while rising despite floor below
  assert.equal(substepCount(1335, 1 / 60), 2);
  assert.equal(substepCount(365, 1 / 60), 1);
});

test("substep collision: thin rail cannot be tunnelled at boost+knockback speed", () => {
  const rail = [{ x: 0, z: 0, w: 26, d: 800 }]; // thin rail, kart radius 26
  /* 2000 u/s for 50ms = 100u: end position x=40 is past the rail's far
     face (13+26=39), so end-only collision would miss it entirely */
  const r = moveKartSubsteps({ x: -60, z: 0, vx: 1220, vz: 0, kbx: 780, kbz: 0, dt: 0.05, walls: rail });
  assert.ok(r.substeps > 1 && r.hits > 0);
  assert.ok(r.x <= -39 + 0.001, `kart stayed on near side, x=${r.x}`);
  assert.ok(r.vx < 0 && r.kbx < 0); // both channels bounced
  /* sliding: tangential speed mostly kept while scraping along the rail */
  const slide = moveKartSubsteps({ x: -40, z: -200, vx: 300, vz: 365, kbx: 0, kbz: 0, dt: 1 / 60, walls: rail });
  assert.ok(slide.x <= -39 + 0.001 && slide.z > -200 && slide.vz > 250);
  /* bounds resolve per substep too */
  const b = moveKartSubsteps({ x: 0, z: 0, vx: 2000, vz: 0, kbx: 0, kbz: 0, dt: 0.05, bounds: 50 });
  assert.ok(b.x <= 50 && b.vx < 0);
  /* no walls: plain integration unchanged */
  const free = moveKartSubsteps({ x: 0, z: 0, vx: 365, vz: 0, kbx: 0, kbz: 0, dt: 1 / 60 });
  assert.ok(near(free.x, 365 / 60, 1e-9) && free.hits === 0);
});

test("steering: no spin-in-place — turn rate capped, standstill slow, boost taper", () => {
  const cruise = turnRate({ mode: "direct", drifting: false, grounded: true, surface: "asphalt", speed: 310 });
  assert.ok(cruise < 1.9, `cruise turn ${cruise} rad/s too high`);
  const stand = turnRate({ mode: "direct", drifting: false, grounded: true, surface: "asphalt", speed: 0 });
  assert.ok(stand < 0.9, `standstill turn ${stand} rad/s spins in place`);
  const boost = turnRate({ mode: "direct", drifting: false, grounded: true, surface: "asphalt", speed: 555 });
  assert.ok(boost < cruise, "boost speed must taper steering");
  const drift = turnRate({ mode: "direct", drifting: true, grounded: true, surface: "asphalt", speed: 310 });
  assert.ok(drift > cruise && drift < 2.4);
  // full-lock circle radius at cruise must be wide, not a top spinning in place
  assert.ok(310 / cruise > 150, `turn radius ${310 / cruise} too tight`);
});
