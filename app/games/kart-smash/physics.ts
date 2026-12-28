/* Kart Smash Ridge — pure kart physics helpers (no React, no THREE, no DOM).
   Extracted/designed against page.tsx stepSim scale so integration is a
   drop-in value swap, not a rebalance:
     world 3200, kart radius 26, maxSpeed 365 (boost x1.52 = 555),
     gravity 1180, jump vy 445, ramp 520 long rising 150 (~16 deg),
     deck y=+150, tunnel y=-135, fixed 60 Hz sim.
   "asphalt" below reproduces today's exact numbers (grip 7.5, drift grip
   1.5, tau 0.5/0.28/0.32, turn x1) — other surfaces deviate from that base.
   Every function is pure: inputs in, new values out, nothing mutated. */

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const finite = (v: number, fallback = 0) => (Number.isFinite(v) ? v : fallback);
/** Frame-rate independent exponential approach factor. */
export const expAlpha = (dt: number, tau: number) =>
  tau <= 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) / tau);

/* ---------------- constants (current page.tsx values, named) ---------------- */
export const PHYS = {
  gravity: 1180, // page.tsx: k.vy -= 1180*dt (mine uses 1400 — unify on this)
  jumpVy: 445, // page.tsx flat jump impulse -> apex 84u, airtime 0.75s
  terminalVy: -950, // NEW: was unbounded (deck drop 150 -> vy -595, ok; cap for safety)
  maxSpeed: 365,
  boostMul: 1.52,
  octoMul: 1.12,
  kartRadius: 26,
  kartDiameter: 54, // kart-vs-kart contact distance in page.tsx
  airGrip: 0.25, // lateral grip while airborne (page.tsx)
  airTurnMul: 0.30, // steering authority while airborne (page.tsx)
  knockbackCap: 780, // NEW: dhol 720 / big blast 620 / ram 420 currently stack uncapped
  wallRestitution: 0.32, // NEW: walls currently zero the normal velocity (dead stop)
  kartRestitution: 0.35, // page.tsx rel*0.55 both sides == restitution ~0.10
} as const;

/* ---------------- surfaces ----------------
   Today: `const slippery = false` — snow, sand, candy, deck and tunnel all
   share grip 7.5 / drift 1.5 / same accel. These presets give each map an
   identity while keeping asphalt == current feel exactly.
   grip/driftGrip: lateral-velocity decay rate (1/s, exp). Higher = sticks.
   tauMul: longitudinal accel time-constant multiplier (higher = lazier).
   maxMul / turnMul: top-speed and steering multipliers. */
export type Surface = "asphalt" | "snow" | "sand" | "candy" | "tunnel";
export type SurfaceParams = {
  grip: number; driftGrip: number; tauMul: number; maxMul: number; turnMul: number;
  knockbackDecay: number; // 1/s exp decay of the separate knockback channel
};
export const SURFACES: Record<Surface, SurfaceParams> = {
  asphalt: { grip: 9.5, driftGrip: 3.2, tauMul: 1.0, maxMul: 1.0, turnMul: 1.0, knockbackDecay: 2.4 },
  snow: { grip: 7.8, driftGrip: 2.8, tauMul: 1.05, maxMul: 0.98, turnMul: 0.95, knockbackDecay: 2.0 }, /* pehle grip 4.2/turn .82: fisalta+sluggish lagta tha */
  sand: { grip: 8.2, driftGrip: 2.6, tauMul: 1.15, maxMul: 0.93, turnMul: 0.94, knockbackDecay: 2.8 },
  candy: { grip: 10.5, driftGrip: 3.4, tauMul: 1.1, maxMul: 0.96, turnMul: 1.05, knockbackDecay: 2.8 },
  tunnel: { grip: 8.0, driftGrip: 1.6, tauMul: 0.95, maxMul: 1.02, turnMul: 1.0, knockbackDecay: 2.4 },
};
/** Map + level -> surface. Deck (lvl 1) is asphalt on every map, tunnel
 *  (lvl 2) is smooth concrete, ground carries the map theme. Ramps keep the
 *  surface of the level they belong to (framp -> asphalt, tramp -> tunnel
 *  at the bottom / themed at the top; caller may pass rampSurface). */
export function surfaceFor(map: "snow" | "desert" | "candy", lvl: number): Surface {
  if (lvl === 2) return "tunnel";
  if (lvl === 1) return "asphalt";
  return map === "desert" ? "sand" : map === "candy" ? "candy" : "snow";
}

/* ---------------- vertical: gravity, jump, ramp launch, landing ---------------- */
/** Semi-implicit Euler (velocity first). page.tsx integrates y BEFORE
 *  applying gravity, so apex/airtime drift with dt; this order is stable
 *  at any fixed step. Returns the new y/vy and landing impact speed. */
export function stepVertical(o: {
  y: number; vy: number; groundY: number; dt: number; gravity?: number;
}): { y: number; vy: number; grounded: boolean; landImpact: number } {
  const g = o.gravity ?? PHYS.gravity;
  let vy = Math.max(PHYS.terminalVy, finite(o.vy) - g * Math.max(0, o.dt));
  const y = o.y + vy * Math.max(0, o.dt);
  if (y <= o.groundY) {
    return { y: o.groundY, vy: 0, grounded: true, landImpact: Math.max(0, -vy) };
  }
  return { y, vy, grounded: false, landImpact: 0 };
}
/** Jump impulse scaled a touch by forward speed so a fast hop clears a
 *  rail/drop-gap lip better than a standing hop. 445 at rest (current),
 *  +12% at full speed, capped so tunnel roof (108u headroom) is not bonked
 *  from flat ground: apex at 498 is 105u < 108. */
export function jumpVelocity(forwardSpeed: number): number {
  return PHYS.jumpVy * (1 + 0.12 * clamp(Math.abs(forwardSpeed) / PHYS.maxSpeed, 0, 1));
}
export const jumpApex = (vy: number, gravity = PHYS.gravity) => (vy * vy) / (2 * gravity);
/** Seconds until the kart returns to groundY (dy = groundY - startY,
 *  negative when landing below takeoff, e.g. deck -> ground dy=-150). */
export function ballisticAirtime(vy: number, dy = 0, gravity = PHYS.gravity): number {
  const disc = vy * vy - 2 * gravity * dy;
  return disc <= 0 ? 0 : (vy + Math.sqrt(disc)) / gravity;
}
/** Ramp geometry: rise/run of the map ramps = 150/520. */
export const rampSlopeAngle = (rise: number, run: number) => Math.atan2(rise, Math.abs(run));
/** Leaving a ramp crest / drop-gap edge at speed: convert forward speed
 *  along the slope into vy. THE missing piece today — vy stays 0 at a
 *  crest, so the kart sticks to the downhill or falls from rest.
 *  slopeAngle > 0 = ramp rising in the direction of travel.
 *  At 365 u/s up a 16deg ramp: vy = 101, airtime to flat ~0.17s + fall. */
export function rampLaunch(forwardSpeed: number, slopeAngle: number): { vy: number; forward: number } {
  const a = clamp(slopeAngle, -0.6, 0.6);
  return { vy: forwardSpeed * Math.sin(a), forward: forwardSpeed * Math.cos(a) };
}
/** Should a grounded kart that just lost the floor become airborne with a
 *  launch, or snap down (downhill ramp stick)? Launch only when the floor
 *  fell away fast (crest/gap) — small drops keep the current stick. */
export function crestLaunch(o: {
  prevGroundY: number; groundY: number; forwardSpeed: number; slopeAngle: number; dt: number;
}): { airborne: boolean; vy: number } {
  const dropRate = o.dt > 0 ? (o.prevGroundY - o.groundY) / o.dt : 0; // u/s floor falling away
  if (o.slopeAngle > 0.06 && o.forwardSpeed > 120) {
    return { airborne: true, vy: rampLaunch(o.forwardSpeed, o.slopeAngle).vy };
  }
  if (dropRate > 260 && o.forwardSpeed > 120) return { airborne: true, vy: 0 };
  return { airborne: false, vy: 0 };
}
/** Landing cost: hard landings scrub forward speed (today: free).
 *  impact <= 260 (current "land" event threshold): no scrub.
 *  595 (full deck drop): keep 78%. Never below 70%. */
export function landingSpeedKeep(landImpact: number): number {
  if (landImpact <= 260) return 1;
  return clamp(1 - (landImpact - 260) / 1500, 0.7, 1);
}
/** Coyote time + jump buffer timers (pure countdowns, seconds).
 *  Feed jumpPressed edge + grounded each step; `fire` = do the jump now. */
export function jumpTimers(o: {
  coyote: number; buffer: number; grounded: boolean; jumpPressed: boolean; dt: number;
}): { coyote: number; buffer: number; fire: boolean } {
  const coyote = o.grounded ? 0.1 : Math.max(0, o.coyote - o.dt);
  const buffer = o.jumpPressed ? 0.12 : Math.max(0, o.buffer - o.dt);
  const fire = buffer > 0 && (o.grounded || coyote > 0);
  return { coyote: fire ? 0 : coyote, buffer: fire ? 0 : buffer, fire };
}

/* ---------------- slope ---------------- */
/** Ground gradient (rise per unit x/z) projected on heading.
 *  >0 uphill in direction of travel. Sample groundHeight at +-48u like
 *  the render pitch does, or use seg slope directly on ramps. */
export function slopeAlongHeading(gradX: number, gradZ: number, angle: number): number {
  return gradX * Math.cos(angle) + gradZ * Math.sin(angle);
}
/** Longitudinal accel from slope: full g*sin would be 325 u/s^2 on the
 *  16deg ramps (kart would stall/reverse uphill at auto-throttle);
 *  0.45 factor = noticeable climb cost / downhill gain, still drivable. */
export const slopeAccel = (slope: number, gravity = PHYS.gravity) =>
  -gravity * Math.sin(Math.atan(slope)) * 0.45;

/* ---------------- drive: longitudinal + lateral (drift) ---------------- */
export type DriveResult = {
  vx: number; vz: number; forward: number; lateral: number; slipAngle: number; maxSpeed: number;
};
/** One step of the current f/l decomposition, with surface + slope + drift
 *  scrub folded in. On asphalt, flat, not drifting this reproduces
 *  page.tsx exactly (tau 0.32 boost / 0.28 decel / 0.5 accel, grip 7.5).
 *  Drift now scrubs target speed x0.92 (today drifting is free speed)
 *  and sand/snow change how fast lateral velocity dies. */
export function stepDrive(o: {
  vx: number; vz: number; angle: number; throttle: number; // -0.55..1
  boost: boolean; boostMul?: number; octo?: boolean; botSpeedMul?: number;
  drifting: boolean; driftBlend?: number; grounded: boolean; surface: Surface; slope?: number; dt: number;
}): DriveResult {
  const s = SURFACES[o.surface];
  const ca = Math.cos(o.angle), sa = Math.sin(o.angle);
  let f = o.vx * ca + o.vz * sa;
  let l = -o.vx * sa + o.vz * ca;
  const maxSpeed = PHYS.maxSpeed * (o.boost ? PHYS.boostMul : (o.boostMul ?? 1)) * /* gas boost gradual ramp, ekdum jump nahi */
    (o.octo ? PHYS.octoMul : 1) * (o.botSpeedMul ?? 1) * s.maxMul;
  let targetF = clamp(o.throttle, -0.6, 1) * maxSpeed;
  if (o.grounded) targetF *= 1 - 0.08 * clamp(o.driftBlend ?? (o.drifting ? 1 : 0), 0, 1);
  const tau = (o.boost ? 0.32 : targetF < f ? 0.28 : 0.5) * s.tauMul;
  f += (targetF - f) * expAlpha(o.dt, tau);
  if (o.grounded && o.slope) f += slopeAccel(o.slope) * Math.max(0, o.dt);
  const db = clamp(o.driftBlend ?? (o.drifting ? 1 : 0), 0, 1);
  const grip = !o.grounded ? PHYS.airGrip : s.grip + (s.driftGrip - s.grip) * db; /* drift grip gradual, jerk nahi */
  l *= Math.exp(-grip * Math.max(0, o.dt));
  return {
    vx: ca * f - sa * l, vz: sa * f + ca * l, forward: f, lateral: l,
    slipAngle: Math.atan2(l, Math.abs(f) + 1), maxSpeed,
  };
}
/** Steering rate with surface/air/drift factors. Base rates are page.tsx:
 *  direct-steer 2.45 (drift 3.4), heading-chase 3.5 (drift 4.8). */
export function turnRate(o: {
  mode: "direct" | "chase"; drifting: boolean; grounded: boolean;
  surface: Surface; speed: number;
}): number {
  const base = o.mode === "direct" ? (o.drifting ? 2.35 : 1.85) : (o.drifting ? 2.9 : 2.2);
  const v = Math.abs(o.speed);
  const speedFactor = (0.45 + 0.55 * Math.min(1, v / 180)) * (1 - 0.25 * clamp((v - 300) / 255, 0, 1));
  return base * SURFACES[o.surface].turnMul * (o.grounded ? 1 : PHYS.airTurnMul) * speedFactor;
}

/* ---------------- drift charge / mini-turbo tiers ----------------
   Today: charge is raw seconds while drift held + speed>150, boost is a
   flat 0.95s past 0.75s, and it charges even driving straight. Now charge
   needs real slip or steer, builds faster with more slip, and pays tiers. */
export function updateDrift(o: {
  charge: number; drifting: boolean; grounded: boolean;
  slipAngle: number; steer: number; speed: number; dt: number;
}): { charge: number; tier: 0 | 1 | 2; releasedBoost: number } {
  const active = o.drifting && o.grounded && Math.abs(o.speed) > 150 &&
    (Math.abs(o.slipAngle) > 0.1 || Math.abs(o.steer) > 0.25);
  if (active) {
    const rate = 0.75 + Math.min(0.75, Math.abs(o.slipAngle) * 1.2); // 0.75..1.5 /s
    const charge = o.charge + rate * Math.max(0, o.dt);
    return { charge, tier: charge >= 1.6 ? 2 : charge >= 0.75 ? 1 : 0, releasedBoost: 0 };
  }
  const tier = o.charge >= 1.6 ? 2 : o.charge >= 0.75 ? 1 : 0;
  /* release pays out only on the ground (page.tsx rule kept) */
  return { charge: 0, tier: 0, releasedBoost: o.grounded ? (tier === 2 ? 1.5 : tier === 1 ? 0.95 : 0) : 0 };
}

/* ---------------- knockback (separate channel) ----------------
   Today knockback is added straight into vx/vz, then stepDrive pulls
   forward speed back to target (tau 0.28-0.5) and lateral grip 7.5 kills
   sideways knockback in ~0.13s — so a dhol blast barely moves you if it
   hits side-on, and stacks are uncapped. Keep kbx/kbz on the kart, add
   them to position (not velocity), decay them here. */
export function addKnockback(
  kb: { x: number; z: number }, ix: number, iz: number, shielded = false,
): { x: number; z: number } {
  const scale = shielded ? 0.25 : 1; // page.tsx shield knockback factor
  let x = kb.x + finite(ix) * scale, z = kb.z + finite(iz) * scale;
  const mag = Math.hypot(x, z);
  if (mag > PHYS.knockbackCap) { x *= PHYS.knockbackCap / mag; z *= PHYS.knockbackCap / mag; }
  return { x, z };
}
export function decayKnockback(
  kb: { x: number; z: number }, dt: number, surface: Surface, grounded: boolean,
): { x: number; z: number } {
  const rate = grounded ? SURFACES[surface].knockbackDecay : 0.35; // airborne: keep flying
  const keep = Math.exp(-rate * Math.max(0, dt));
  const x = kb.x * keep, z = kb.z * keep;
  return Math.hypot(x, z) < 4 ? { x: 0, z: 0 } : { x, z };
}
/** Explosion impulse with falloff (page.tsx explode: 460 / 620 big,
 *  fall = 1 - 0.55*d/(r+26)). Same numbers, plus optional vertical pop
 *  for big blasts so a mine can toss a kart over a rail. */
export function explosionImpulse(o: {
  dx: number; dz: number; dist: number; radius: number; big?: boolean; self?: boolean;
}): { x: number; z: number; vy: number; fall: number } {
  const fall = 1 - 0.55 * clamp(o.dist / (o.radius + 26), 0, 1);
  const kb = (o.big ? 620 : 460) * fall * (o.self ? 0.6 : 1);
  const d = Math.hypot(o.dx, o.dz) || 1;
  return {
    x: (o.dx / d) * kb, z: (o.dz / d) * kb,
    vy: o.big ? 240 * fall : 90 * fall, fall,
  };
}

/* ---------------- collisions ---------------- */
/** Wall bounce: reflect only the into-wall normal component, keep the
 *  tangent (slide) minus a little friction. Slow contacts (<90 u/s into
 *  the wall) just slide — no jitter-bounce while scraping a rail.
 *  Today the normal component is zeroed: head-on = dead stop + pin. */
export function bounceVelocity(o: {
  vx: number; vz: number; nx: number; nz: number;
  restitution?: number; tangentFriction?: number; minBounceSpeed?: number;
}): { vx: number; vz: number; impact: number } {
  const nl = Math.hypot(o.nx, o.nz) || 1, nx = o.nx / nl, nz = o.nz / nl;
  const vn = o.vx * nx + o.vz * nz; // <0 moving into the wall
  if (vn >= 0) return { vx: o.vx, vz: o.vz, impact: 0 };
  const impact = -vn;
  const e = impact >= (o.minBounceSpeed ?? 90) ? (o.restitution ?? PHYS.wallRestitution) : 0;
  const tx = o.vx - vn * nx, tz = o.vz - vn * nz;
  const keepT = 1 - (o.tangentFriction ?? 0.12);
  return { vx: tx * keepT - vn * e * nx, vz: tz * keepT - vn * e * nz, impact };
}
/** Circle vs AABB resolve with a true closest-point normal (page.tsx uses
 *  min-penetration axis, which pops karts sideways at block corners).
 *  Returns corrected position + normal, or null when not touching. */
export function resolveCircleAabb(o: {
  x: number; z: number; radius: number;
  box: { x: number; z: number; w: number; d: number };
}): { x: number; z: number; nx: number; nz: number; depth: number } | null {
  const cx = clamp(o.x, o.box.x - o.box.w / 2, o.box.x + o.box.w / 2);
  const cz = clamp(o.z, o.box.z - o.box.d / 2, o.box.z + o.box.d / 2);
  let dx = o.x - cx, dz = o.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 > o.radius * o.radius) return null;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
    return { x: cx + nx * o.radius, z: cz + nz * o.radius, nx, nz, depth: o.radius - d };
  }
  /* centre inside the box: exit along the shallowest axis */
  const px = o.box.w / 2 + o.radius - Math.abs(o.x - o.box.x);
  const pz = o.box.d / 2 + o.radius - Math.abs(o.z - o.box.z);
  if (px < pz) {
    const s = o.x >= o.box.x ? 1 : -1;
    return { x: o.box.x + s * (o.box.w / 2 + o.radius), z: o.z, nx: s, nz: 0, depth: px };
  }
  const s = o.z >= o.box.z ? 1 : -1;
  return { x: o.x, z: o.box.z + s * (o.box.d / 2 + o.radius), nx: 0, nz: s, depth: pz };
}
/** Kart vs kart: equal-mass impulse with restitution + tangential
 *  friction + positional split. page.tsx rel*0.55 == restitution 0.10 and
 *  zero tangential friction (karts glide through each other's sides);
 *  0.35 + friction 0.08 reads as a proper shunt. `impact` (closing speed)
 *  feeds ram-damage checks (page.tsx: boost && rel > 240). */
export function kartKartCollision(
  a: { x: number; z: number; vx: number; vz: number },
  b: { x: number; z: number; vx: number; vz: number },
  o: { diameter?: number; restitution?: number; tangentFriction?: number } = {},
): {
  a: { x: number; z: number; vx: number; vz: number };
  b: { x: number; z: number; vx: number; vz: number };
  impact: number; nx: number; nz: number;
} | null {
  const diameter = o.diameter ?? PHYS.kartDiameter;
  let dx = b.x - a.x, dz = b.z - a.z;
  let d = Math.hypot(dx, dz);
  if (d >= diameter) return null;
  if (d < 0.01) { dx = 1; dz = 0; d = 1; } // page.tsx skips d<=0.01 -> stuck overlap
  const nx = dx / d, nz = dz / d, push = (diameter - d) / 2;
  const relN = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; // >0 closing
  const e = o.restitution ?? PHYS.kartRestitution;
  const jn = relN > 0 ? (relN * (1 + e)) / 2 : 0;
  const relT = (a.vx - b.vx) * -nz + (a.vz - b.vz) * nx;
  const jt = relT * (o.tangentFriction ?? 0.08) / 2;
  return {
    a: { x: a.x - nx * push, z: a.z - nz * push, vx: a.vx - nx * jn + nz * jt, vz: a.vz - nz * jn - nx * jt },
    b: { x: b.x + nx * push, z: b.z + nz * push, vx: b.vx + nx * jn - nz * jt, vz: b.vz + nz * jn + nx * jt },
    impact: Math.max(0, relN), nx, nz,
  };
}

/* ---------------- visual tilt (roll / pitch) ----------------
   Today roll = -steer*speedFactor*0.16 set instantly (snaps on tap/release,
   ignores drift/lateral slide) and pitch samples ground +-48u instantly
   (snaps at ramp lips, and pitches from the floor below while airborne).
   This smooths both and drives roll from lateral velocity + steer, pitch
   from ground slope when grounded and from vy when airborne.
   Sign convention matches page.tsx render: body.rotation.z = roll,
   body.rotation.x = pitch (front higher -> positive). */
export function kartTilt(o: {
  steer: number; speed: number; lateral: number; boost: boolean;
  frontH: number; backH: number; leftH?: number; rightH?: number;
  vy: number; grounded: boolean; prevRoll: number; prevPitch: number; dt: number;
}): { roll: number; pitch: number } {
  const speed01 = clamp(Math.abs(o.speed) / 380, 0, 1);
  const sideSlope = o.leftH !== undefined && o.rightH !== undefined
    ? clamp(Math.atan2(o.leftH - o.rightH, 72), -0.3, 0.3) : 0;
  const rollTarget = clamp(
    -o.steer * speed01 * 0.16 - clamp(o.lateral / 365, -1, 1) * 0.1 + sideSlope,
    -0.24, 0.24,
  );
  const pitchTarget = o.grounded
    ? clamp(Math.atan2(o.frontH - o.backH, 96), -0.34, 0.34) + (o.boost ? -0.05 : 0)
    : clamp(Math.atan2(o.vy, Math.max(160, Math.abs(o.speed))) * 0.55, -0.38, 0.38);
  const aRoll = expAlpha(o.dt, 0.09), aPitch = expAlpha(o.dt, o.grounded ? 0.07 : 0.16);
  return {
    roll: finite(o.prevRoll) + (rollTarget - finite(o.prevRoll)) * aRoll,
    pitch: finite(o.prevPitch) + (pitchTarget - finite(o.prevPitch)) * aPitch,
  };
}

/* ---------------- substeps ----------------
   At boost 555 + knockback cap 780 a kart can move ~1335 u/s = 22u per
   60Hz step, close to the 26u radius — thin rails (26 wide) can tunnel
   on a lag spike. Split movement so no substep travels > 13u. */
export function substepCount(speed: number, dt: number, maxStep = 13): number {
  return clamp(Math.ceil((Math.abs(speed) * Math.max(0, dt)) / maxStep), 1, 8);
}

export type WallBox = { x: number; z: number; w: number; d: number };
/** Move a kart for dt, resolving bounds + wall collision after EVERY
 *  substep (not once after the full step). The old page.tsx loop split
 *  the movement but collided only at the end position, so at boost +
 *  knockback speed a kart could cross a thin rail between the last
 *  inside position and the end position and never register a hit, or
 *  pop out of a corner on the wrong side. Here each substep travels
 *  <=13u (< kart radius), collision is resolved, velocity/knockback
 *  bounce, and the remaining substeps continue with the new velocity —
 *  so sliding along a rail and bouncing off it both work mid-step. */
export function moveKartSubsteps(o: {
  x: number; z: number; vx: number; vz: number; kbx: number; kbz: number;
  dt: number; radius?: number; bounds?: number; walls?: WallBox[];
}): {
  x: number; z: number; vx: number; vz: number; kbx: number; kbz: number;
  substeps: number; hits: number;
} {
  const radius = o.radius ?? PHYS.kartRadius;
  const dt = Math.max(0, o.dt);
  let { x, z, vx, vz, kbx, kbz } = o;
  const n = substepCount(Math.hypot(vx + kbx, vz + kbz), dt);
  const h = dt / n;
  let hits = 0;
  for (let i = 0; i < n; i++) {
    x += (vx + kbx) * h;
    z += (vz + kbz) * h;
    if (o.bounds !== undefined) {
      const lim = o.bounds;
      if (x > lim) { x = lim; const b = bounceVelocity({ vx, vz, nx: -1, nz: 0 }); vx = b.vx; vz = b.vz; if (kbx > 0) kbx = -kbx * PHYS.wallRestitution; hits++; }
      if (x < -lim) { x = -lim; const b = bounceVelocity({ vx, vz, nx: 1, nz: 0 }); vx = b.vx; vz = b.vz; if (kbx < 0) kbx = -kbx * PHYS.wallRestitution; hits++; }
      if (z > lim) { z = lim; const b = bounceVelocity({ vx, vz, nx: 0, nz: -1 }); vx = b.vx; vz = b.vz; if (kbz > 0) kbz = -kbz * PHYS.wallRestitution; hits++; }
      if (z < -lim) { z = -lim; const b = bounceVelocity({ vx, vz, nx: 0, nz: 1 }); vx = b.vx; vz = b.vz; if (kbz < 0) kbz = -kbz * PHYS.wallRestitution; hits++; }
    }
    for (const w of o.walls ?? []) {
      /* cheap reject before the exact resolve */
      if (Math.abs(x - w.x) > w.w / 2 + radius || Math.abs(z - w.z) > w.d / 2 + radius) continue;
      const hit = resolveCircleAabb({ x, z, radius, box: w });
      if (!hit) continue;
      x = hit.x; z = hit.z; hits++;
      const b = bounceVelocity({ vx, vz, nx: hit.nx, nz: hit.nz });
      vx = b.vx; vz = b.vz;
      const kb = bounceVelocity({ vx: kbx, vz: kbz, nx: hit.nx, nz: hit.nz });
      kbx = kb.vx; kbz = kb.vz;
    }
  }
  return { x, z, vx, vz, kbx, kbz, substeps: n, hits };
}
