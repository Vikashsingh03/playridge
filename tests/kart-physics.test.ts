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
  assert.ok(SURFACES.sand.maxMul === 1 && SURFACES.sand.turnMul === 1 && SURFACES.candy.grip > SURFACES.asphalt.grip) /* sand slow penalty hata (Desert bug) */;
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
  assert.equal(PHYS.knockbackCap, 520); // veer fix: ladai me kart phenkna band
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
  assert.ok(head.vx > 60 && head.impact === 365); // halka bounce back, dead stop/pin nahi
  const scrape = bounceVelocity({ vx: -40, vz: 300, nx: 1, nz: 0 });
  assert.equal(scrape.vx, 0); assert.ok(scrape.vz <= 300 && scrape.vz > 290); // scrape par slide bache, chipke nahi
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
  assert.ok(t.roll > 0 && Math.abs(t.roll) < 0.1); // lean-in, eases in, no snap
  assert.ok(t.pitch < 0); // uphill (frontH > backH): nose +Z, rotation.x negative = nose up
  const air = kartTilt({ steer: 0, speed: 365, lateral: 0, boost: false, frontH: -500, backH: 500, vy: 300, grounded: false, prevRoll: 0, prevPitch: 0, dt: 0.5 });
  assert.ok(air.pitch < -0.1); // nose up while rising despite floor below
  const fall = kartTilt({ steer: 0, speed: 365, lateral: 0, boost: false, frontH: 0, backH: 0, vy: -300, grounded: false, prevRoll: 0, prevPitch: 0, dt: 0.5 });
  assert.ok(fall.pitch > 0.1); // falling: nose down
  assert.equal(substepCount(1335, 1 / 60), 2);
  assert.equal(substepCount(365, 1 / 60), 1);
});

test("substep collision: thin rail cannot be tunnelled at boost+knockback speed", () => {
  const rail = [{ x: 0, z: 0, w: 26, d: 800 }]; // thin rail
  /* 2000 u/s for 50ms = 100u: end position x=40 is past the rail's far
     face (13+kartRadius), so end-only collision would miss it entirely */
  const r = moveKartSubsteps({ x: -60, z: 0, vx: 1220, vz: 0, kbx: 780, kbz: 0, dt: 0.05, walls: rail });
  assert.ok(r.substeps > 1 && r.hits > 0);
  assert.ok(r.x <= -(13 + PHYS.kartRadius) + 0.001, `kart stayed on near side, x=${r.x}`);
  assert.ok(r.vx < 0 && r.kbx < 0); // both channels bounced
  /* sliding: tangential speed mostly kept while scraping along the rail */
  const slide = moveKartSubsteps({ x: -40, z: -200, vx: 300, vz: 365, kbx: 0, kbz: 0, dt: 1 / 60, walls: rail });
  assert.ok(slide.x <= -(13 + PHYS.kartRadius) + 0.001 && slide.z > -200 && slide.vz > 250);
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

import { cameraOcclusion, wheelSteerAngle } from "../app/games/kart-smash/physics";
test("camera occlusion: camera wall ke paar ya deck ke neeche, peeche kabhi nahi", () => {
  assert.deepEqual(cameraOcclusion(-1, 500, 0), { pull: 0, drop: 0 });
  const mid = cameraOcclusion(0.3, 500, 0);
  assert.ok(mid.pull > 0.3, "pull occluder ke paar hona chahiye");
  assert.deepEqual(cameraOcclusion(0.8, 500, 0, "deck"), { pull: 0, drop: 1 }); // kart flyover ke neeche
  const solid = cameraOcclusion(0.8, 335, 0, "solid"); // wall kart ke paas: min-dist 130 bacha, lift page par
  assert.ok(Math.abs((1 - solid.pull) * 335 - 130) < 1 && solid.drop === 0, "camera kart ke andar nahi ghusna chahiye");
  const solidDeck = cameraOcclusion(0.8, 335, 150, "solid");
  assert.ok(Math.abs((1 - solidDeck.pull) * 335 - 130) < 1 && solidDeck.drop === 0);
  const close = cameraOcclusion(0.5, 200, 0, "solid");
  assert.ok(close.pull > 0 && Math.abs((1 - close.pull) * 200 - 130) < 1, "paas camera par bhi min-dist");
  const up = cameraOcclusion(0.8, 500, 150);
  assert.ok(up.pull > 0 && up.drop === 0);
});
test("wheel visual: steer right par tyre right (sign ulta nahi)", () => {
  assert.ok(wheelSteerAngle(1) < 0);
  assert.ok(wheelSteerAngle(-1) > 0);
  assert.ok(wheelSteerAngle(0) === 0);
});

test("gas/brake: GAS boostMul tez ramp, BRAKE tez decel (bug 53/54)", () => {
  const cruise = { vx: 321, vz: 0, angle: 0, drifting: false, grounded: true, surface: "asphalt" as const, dt: 0.5 };
  const gas = stepDrive({ ...cruise, throttle: 1, boost: false, boostMul: 1.52 });
  const plain = stepDrive({ ...cruise, throttle: 1, boost: false });
  assert.ok(gas.forward > 480, `GAS 0.5s mein cruise se saaf upar, mila ${gas.forward}`);
  assert.ok(gas.maxSpeed > plain.maxSpeed * 1.5); // GAS asal boost hai, sirf throttle nahi
  const braking = stepDrive({ vx: 365, vz: 0, angle: 0, throttle: 0, boost: false, brake: true, drifting: false, grounded: true, surface: "asphalt", dt: 0.5 });
  const coasting = stepDrive({ vx: 365, vz: 0, angle: 0, throttle: 0, boost: false, drifting: false, grounded: true, surface: "asphalt", dt: 0.5 });
  assert.ok(braking.forward < coasting.forward * 0.6, `brake ${braking.forward} vs coast ${coasting.forward}`);
  assert.ok(braking.forward > 0); // brake-phase mein reverse nahi, sirf rukna
});

test("collision radius: ek canonical radius — wall/kart/projectile/blast", async () => {
  const { projectileHitsKart, blastHitsKart } = await import("../app/games/kart-smash/physics");
  // visual kart ~144 wide (half 72) race scale par; radius uska core hai,
  // purane 26/36 se bada, par deck (~289) par do kart pass kar sakein itna chhota
  assert.equal(PHYS.kartRadius, 36);
  assert.equal(PHYS.kartDiameter, 2 * PHYS.kartRadius);
  assert.ok(PHYS.kartRadius < 55 && 2 * PHYS.kartDiameter < 361);
  // wall: centre wall face se kartRadius door rukta hai (outer/inner ek jaise)
  const wall = resolveCircleAabb({ x: -30, z: 0, radius: PHYS.kartRadius, box: { x: 0, z: 0, w: 26, d: 800 } });
  assert.ok(wall && Math.abs(wall.x - (-(13 + PHYS.kartRadius))) < 1e-9);
  // kart-kart: contact par separation = diameter, usse door koi hit nahi
  const hit = kartKartCollision({ x: 0, z: 0, vx: 0, vz: 0 }, { x: 60, z: 0, vx: 0, vz: 0 });
  assert.ok(hit && Math.abs((hit.b.x - hit.a.x) - PHYS.kartDiameter) < 1e-9);
  assert.equal(kartKartCollision({ x: 0, z: 0, vx: 0, vz: 0 }, { x: PHYS.kartDiameter + 1, z: 0, vx: 0, vz: 0 }), null);
  // projectile: kartRadius+projRadius ke andar hit (purana flat 40 side-shot miss karta tha)
  assert.equal(projectileHitsKart(PHYS.kartRadius + PHYS.projRadius - 1, 0, 0, 0, "bullet"), true);
  assert.equal(projectileHitsKart(41, 0, 0, 0, "rocket"), true); // radius 36+6 ke andar hit
  assert.equal(projectileHitsKart(PHYS.kartRadius + PHYS.projRadius + 1, 0, 0, 0, "bullet"), false);
  assert.equal(projectileHitsKart(PHYS.kartRadius + PHYS.mineRadius - 1, 0, 0, 0, "mine"), true);
  assert.equal(projectileHitsKart(PHYS.kartRadius + PHYS.mineRadius + 1, 0, 0, 0, "mine"), false);
  // blast: edge kart circle ko chhue toh hit, purane +26 par kinara bachta tha
  assert.equal(blastHitsKart(110 + PHYS.kartRadius, 110), true);
  assert.equal(blastHitsKart(110 + 30, 110), true);
  assert.equal(blastHitsKart(110 + PHYS.kartRadius + 1, 110), false);
});

test("reverse/brake: boost reverse nahi badhata, GAS+BRAKE par brake jeetta hai", () => {
  const revBoost = stepDrive({ vx: -100, vz: 0, angle: 0, throttle: -0.6, boost: true, drifting: false, grounded: true, surface: "asphalt", dt: 2 });
  assert.ok(revBoost.forward > -225 && revBoost.forward < -200, `reverse boost ${revBoost.forward}, base -219 hona chahiye (purana -333)`);
  const revGas = stepDrive({ vx: -100, vz: 0, angle: 0, throttle: -0.6, boost: false, boostMul: 1.52, drifting: false, grounded: true, surface: "asphalt", dt: 2 });
  assert.ok(revGas.forward > -225, `reverse GAS ${revGas.forward}`);
  const fwdBoost = stepDrive({ vx: 300, vz: 0, angle: 0, throttle: 1, boost: true, drifting: false, grounded: true, surface: "asphalt", dt: 2 });
  assert.ok(fwdBoost.forward > 540, "aage boost barkarar");
  const gasBrake = stepDrive({ vx: 365, vz: 0, angle: 0, throttle: 0, boost: false, boostMul: 1.52, brake: true, drifting: false, grounded: true, surface: "asphalt", dt: 0.5 });
  const brakeOnly = stepDrive({ vx: 365, vz: 0, angle: 0, throttle: 0, boost: false, brake: true, drifting: false, grounded: true, surface: "asphalt", dt: 0.5 });
  assert.ok(Math.abs(gasBrake.forward - brakeOnly.forward) < 1, `GAS+BRAKE ${gasBrake.forward} vs BRAKE ${brakeOnly.forward}`);
});

test("camera deck: flyover ke neeche jump par drop, deck par pull barkarar", () => {
  for (const y of [61, 84, 105]) assert.deepEqual(cameraOcclusion(0.5, 300, y, "deck"), { pull: 0, drop: 1 }, `kartY ${y} jump-under-deck drop`);
  assert.equal(cameraOcclusion(0.5, 300, 150, "deck").drop, 0); // deck par hai: drop nahi
  assert.deepEqual(cameraOcclusion(0.8, 500, 0, "deck"), { pull: 0, drop: 1 }); // zameen purana behaviour
});

test("corner wedge: do deewaron ke kone mein overlap nahi bachta", () => {
  const walls = [
    { x: 0, z: 0, w: 170.76, d: 97.2 },
    { x: 146.38, z: 81.75, w: 111.13, d: 261.67 },
  ];
  const r = moveKartSubsteps({ x: 115.59, z: 78.01, vx: 0, vz: 0, kbx: 0, kbz: 0, dt: 1 / 60, walls });
  for (const w of walls) {
    const cx = Math.max(w.x - w.w / 2, Math.min(r.x, w.x + w.w / 2));
    const cz = Math.max(w.z - w.d / 2, Math.min(r.z, w.z + w.d / 2));
    assert.ok(Math.hypot(r.x - cx, r.z - cz) >= PHYS.kartRadius - 0.05, `wall overlap bacha: ${r.x},${r.z}`);
  }
  /* deewar push bounds ke bahar nahi phenkta */
  const b = moveKartSubsteps({ x: 95, z: 0, vx: 0, vz: 0, kbx: 0, kbz: 0, dt: 1 / 60, bounds: 100, walls: [{ x: 130, z: 0, w: 26, d: 400 }] });
  assert.ok(Math.abs(b.x) <= 100, `bounds ke bahar x=${b.x}`);
});

test("NaN guard: NaN velocity/position kart ko hamesha ke liye gayab nahi karta", () => {
  const d = stepDrive({ vx: NaN, vz: NaN, angle: NaN, throttle: 1, boost: false, drifting: false, grounded: true, surface: "asphalt", dt: 1 / 60 });
  assert.ok(Number.isFinite(d.vx) && Number.isFinite(d.vz));
  const v = stepVertical({ y: NaN, vy: NaN, groundY: 0, dt: 1 / 60 });
  assert.ok(Number.isFinite(v.y) && Number.isFinite(v.vy));
  const m = moveKartSubsteps({ x: NaN, z: 10, vx: NaN, vz: 0, kbx: 0, kbz: 0, dt: 1 / 60 });
  assert.ok(Number.isFinite(m.x) && Number.isFinite(m.z));
});
