# Kart Smash Ridge — Code Audit: Camera / Controls / FPS / Gift Toast

Read-only audit of `src/app/games/kart-smash/` (`page.tsx` 7854 lines unless noted).
No source edited. "UI-freeze-safe" = no layout/visual redesign; only logic,
constants, and append-only CSS guards at the very end of the existing style block.

## Top root causes (ranked)

1. **Camera occlusion pull-in is mathematically wrong**: it records the *last*
   obstructed sample (not first), then moves up to 80% of the way to the kart
   (`page.tsx:2575-2583`), landing ~90u from kart centre — inside the kart/driver.
   It also **mutates the persistent `camPos`**, so next frame lerps from the
   pulled-in point → pop/oscillation jitter.
2. **No camera collision for pillars / perimeter / ramp-side walls / portal
   posts**: occlusion tests only `mdef.walls` levels 1–2 (`2571-2574`); flyover
   pillars are level-0 entries in `allWalls()` (`329`), never tested.
3. **No respawn camera snap**: `respawn()` (`749-758`) teleports the kart;
   camera only resets in `beginRace` (`3224-3230`). Camera lerps across the
   arena through walls; kart is off-screen/behind geometry for ~0.5–1s.
4. **Render/physics desync jitter**: fixed 60 Hz physics, no interpolation
   (`3923-3926`, `simView` `3043-3056`); camera uses variable frame `dt`.
   On 90/120 Hz phones kart moves every 2nd frame while camera glides.
5. **White-noise shake** (`2587-2591`): `Math.random()` offset per frame,
   amplitude not dt-scaled, applied *after* occlusion (can push into walls).
6. **HUD React re-render ~8.3×/s of the whole 7854-line component**
   (`3965-3978`: `setBoard`+`setFps`+`setHud` unconditionally), plus
   `Object.entries` allocations per kart/projectile per frame (`2399`, `2463`).
7. **Gift toast has no dedupe/cooldown/priority** (`2976`, timer `4230-4233`);
   "wasted" outcomes (ammo MAX etc., `949/954/974`) toast identically to real
   loot, and held fire re-toasts "No weapon" every 0.3 s (`880-881`, `2956`).
8. **Controls overlap on short landscape**: weapon wrap (top 62 + 88 button +
   name chip + reserve ≥42, `7830-7833`) reaches y≈222, over right-steer
   (top ≈158 at 320px height, `7820`). Pedals ignore `--ks-ctl` (`7824`
   `transform:none`) while steer/weapon scale — inconsistent sizing.

---

## 1. Camera follow / lookAt / lerp / near plane / collision

### 1.1 Setup and constants
- `page.tsx:1504` `new THREE.PerspectiveCamera(58, 1, 5, 4500)` — **near=5, far=4500**
  (ratio 900:1 → poor depth precision, z-fighting on decals/road strips).
  World is `WORLD=3200, HALF=1600` (`44`); far 4500 is needed only for sky/decor.
- Chase constants `map-visuals.ts:52-56` `CAMERA_CLOSE`: dist 392, height 188,
  lookAhead 112, lookY 40, fov 56, tunnel 302/142, count 448/214,
  narrowScale 1.12, midScale 1.05, spawnDist 430.
- Effective (page adds offsets, `2539-2540`): dist = 434 + speed01·26
  (speed01 = speed/380 clamped 1.4, `2533`) → 434–470, ×1.12 narrow aspect
  (<1.55) → up to ~526; height = 208 + speed01·14 → 208–228 (×1.08 narrow).
  Tunnel: 302×camScale / 142. Countdown: 448 / 214.
- Heading: `2531-2532` `camHeading += clamp(angDiff(me.angle, camHeading),
  ±turnRate·dt)`, turnRate 2.15 rad/s (0.7 countdown). Linear rate clamp =
  constant-speed catch-up, abrupt start/stop (no easing) — visible as heading
  "snap-stop" after turns/drift.
- Desired pos `2541-2545`: behind kart along camHeading,
  `y = height + me.y*0.88`. Note 0.88 factor: on flyover (y=150) camera y≈340
  vs kart 150 (190 above); in tunnel (y=-135) camera y≈142-119=23, i.e. above
  ground/roof plane while kart is underground — relies on roof fade
  (`2338-2347`) and occlusion pull-in; at tunnel mouths camera is outside/above
  the roof looking through it.
- Position smoothing `2546`: `camPos.lerp(desired, 1-exp(-7·dt))` — correctly
  frame-rate independent. Menu cam same pattern `2524` (rate 8).
- Arena clamp `2547-2548`: `camPos.x/z ∈ [-1510, 1510]` (HALF-90). Kart limit
  is `HALF-WALL-26 = 1520` (`1194`). So when kart hugs a wall facing inward,
  desired camera (434 behind) clamps to 1510 — as little as **10u behind kart
  centre** → camera inside kart, kart fills/clips screen. No min-distance guard.
- lookAt `2592-2596`: `me + heading·112`, `y = 40 + me.y·0.92`. Look target is
  ahead of kart, so kart sits low in frame; when pull-in shortens distance,
  kart moves toward bottom edge and can leave frame bottom.
- FOV `2597-2600`: 56 + speed01·4 + boost 3, eased `dt·4.5` (approx, see §2).
- Spawn camera `3228`: `spawn - heading·430, y=230` — spawns at |1380| put
  camPos at ~1810, outside arena; first `sync` clamps to 1510 → first-frame pop.
  Same in dev `place()` `4084` (y+220).
- **Respawn: no camera reset at all** (`749-758` vs `3224-3230`). Kart teleports
  to farthest spawn; `camHeading`/`camPos` lerp (rate 7, heading 2.15 rad/s)
  across the map, through deck/blocks. This alone explains "kart disappears".

### 1.2 Occlusion pull-in (`2549-2585`) — why camera enters walls/kart
Sampling: 22 points t=1/24…22/24 along camPos→(me.x, me.y+42, me.z).
Tests: deck slab band `126<py<160` (`2563`), tunnel roof band `-18<py<10`
(`2564`), ramps |py-segY|<30 (`2565`), blocks `base<py<base+104` (`2567-2570`,
visual block 88 + cap to ~101, `1871-1873` — ok), walls **only l=1**
(deck rail, `DECK_Y<py<DECK_Y+48`, visual rail 46 tall `1861-1863`) and
**l=2** (tunnel wall, `TUN_Y<py<TUN_Y+152`, visual 150, `1864`).

Defects:
a) **`if (hit) hitT = t` (`2575`) keeps the LAST hit**, i.e. the obstruction
   closest to the kart. Then `f=min(0.8, hitT+0.1)` (`2578`) moves camera
   *past* that obstruction toward the kart. Correct behaviour is first-hit
   minus margin. With a block near the kart, hitT≈0.9 → f=0.8 → remaining
   distance 20% of ~450 ≈ **90u from centre**; kart is ~170 long (racers.ts:6),
   driver head top ~y110 — camera is inside kart/driver geometry. Near plane
   5 (`1504`) means surfaces <5u vanish, rest fills screen → "kart disappears /
   camera inside kart".
b) **Mutates persistent `camPos`** (`2579-2583`) instead of a render-only
   position. Next frame lerps from pulled point toward desired (rate 7), gets
   pulled again → sawtooth oscillation at obstruction boundaries = jitter (§2).
c) **Point sampling, no radius**: camera treated as a point; near plane +
   frustum corners clip into walls even when centre point is clear. Sample
   spacing = dist/24 ≈ 19u; thin geometry (rail 26 thick `152-153`, pillar
   48×48 `1879`) can fall between samples, especially diagonal crossings.
d) **Missing colliders**: flyover pillars 48×48×132 (`1878-1880`, collision
   entries l=0 at `329`) — not in `mdef.walls`, not tested → camera passes
   through pillars under deck. Ramp side walls (l=3/4, generated `323-328`),
   arena perimeter wall (visual at HALF+28, `2617-2620`), tunnel portal posts
   34×150 (`1834-1842`), ramp support pillars 42×42 (`1853`), blocks' accent
   cap overhang (+18, `1873`), props/trees — none tested.
e) **Camera point itself never tested**: if lerp/clamp leaves camPos inside a
   block/pillar but the segment to kart exits quickly, hitT is small, f≈0.1–0.2,
   camera stays inside the wall (screen = wall interior/backface void).
f) Shake applied after occlusion (`2586-2591`) can push camera ±7u into a wall
   the pull-in just avoided.
g) `inTunnel = me.y < -60` (`2538`) vs roof-fade logic uses y<-60 OR near
   tunnel seg (`2340`) — inconsistent; on tunnel ramps camera uses full
   434 dist/208 height while kart is under roof edge → roof between camera
   and kart, pull-in (a) then slams camera close.

### 1.3 Beast Rider (Octo) transform camera
- Transform: `2368-2374` toggles `octo.visible`, hides normal parts except
  driver; `km.pop=1`. Octo group scale 1.16 (`2024`), hull capsule r30 len78
  (`2028`), wheels at x=±46 (`2071-2072`), eye z=82 (`2035`), curl top y≈90
  (`2039-2042`). Group scale `2376`: `0.97·(1+pop·0.16)` → 1.125 at pop,
  decaying `2375` (dt·3.2). Combined transient ≈1.16×1.125 ≈ **1.31×** normal.
- **Camera has zero octo awareness**: dist/height/lookY (`2539-2540`,
  `2592-2596`) identical; `me.octo` never read in camera block. Bigger/taller
  kart + lookY 40 → beast fills lower frame; combined with pull-in f=0.8
  (90u) camera is well inside the 1.31× hull. Name sprite y=162 (`2091`)
  also unchanged.
- Fix (below): +70 dist / +26 height / +18 lookY while `me.octo`, eased by
  existing lerp (desired-pos change only — UI-freeze-safe).

### 1.4 Minimal fix proposals (camera)
```ts
// page.tsx:1504 — depth precision, still << kart detail distance
this.camera = new THREE.PerspectiveCamera(58, 1, 12, 4500);
```
```ts
// Replace 2546-2585: keep camPos as the *desired-track* point; compute a
// render-only pulled position with FIRST hit + margin + min distance.
// Add fields near 1473: camRender = new THREE.Vector3(); camPull = 0;
this.camPos.lerp(desired, 1 - Math.exp(-7 * dt));
this.camPos.x = clamp(this.camPos.x, -HALF + 90, HALF - 90);
this.camPos.z = clamp(this.camPos.z, -HALF + 90, HALF - 90);
const tx = me.x, ty = me.y + 42, tz = me.z;
const mdef = MAPS[this.mapTheme];
let firstHit = 1;
for (let i = 0; i <= 28; i++) {           // include camera point itself
  const t = i / 28;
  const px = this.camPos.x + (tx - this.camPos.x) * t;
  const py = this.camPos.y + (ty - this.camPos.y) * t;
  const pz = this.camPos.z + (tz - this.camPos.z) * t;
  let hit = false;
  for (const sg of mdef.segs) { /* same three tests as 2563-2565 */ }
  if (!hit) for (const w of allWalls(this.mapTheme)) {  // incl. pillars l=0, ramp sides l=3/4
    const base = w.l === 1 ? DECK_Y : w.l === 2 ? TUN_Y : 0;
    const top  = w.l === 1 ? DECK_Y + 48 : w.l === 2 ? TUN_Y + 152 : w.l === 0 ? DECK_Y - 18 : DECK_Y + 48;
    if (py > base - 14 && py < top + 14 &&                       // 14u camera radius
        Math.abs(px - w.x) < w.w / 2 + 14 && Math.abs(pz - w.z) < w.d / 2 + 14) { hit = true; break; }
  }
  if (hit) { firstHit = t; break; }       // FIRST hit, stop
}
// pull target: just before obstruction, but never closer than 175u to kart;
// if obstruction is closer than that, raise camera instead of entering kart.
const segLen = Math.hypot(tx - this.camPos.x, ty - this.camPos.y, tz - this.camPos.z);
const maxF = Math.max(0, 1 - 175 / Math.max(1, segLen));
const wantF = firstHit < 1 ? clamp(firstHit - 0.06, 0, maxF) : 0;
// fast pull-in, slow release = no sawtooth
this.camPull += (wantF - this.camPull) * (1 - Math.exp(-(wantF > this.camPull ? 18 : 3.5) * dt));
this.camRender.set(
  this.camPos.x + (tx - this.camPos.x) * this.camPull,
  this.camPos.y + (ty - this.camPos.y) * this.camPull + (firstHit < 1 && wantF >= maxF ? 60 * this.camPull : 0),
  this.camPos.z + (tz - this.camPos.z) * this.camPull);
this.camera.position.copy(this.camRender);   // shake then applies to render pos only
```
Note: `allWalls()` is cached (`319-332`), so per-frame cost is one array scan
(~30 walls × ≤29 samples, early-break) — comparable to current code.
Block test can fold into the same loop (blocks are in `allWalls`, `322`);
keep block top = base+104 by special-casing `mdef.blocks` if pillar top
(DECK_Y-18=132) over-pulls near ground blocks — acceptable, or tag heights.

Respawn snap (in `processEvents`, case "respawn" `2986`, or where view kart
teleports): if event kart is me, snap like `3227-3228`:
```ts
case "respawn": /* existing fx */ if (e.a === my && sc) {
  const k = simRef.current?.karts[my];
  if (k) { sc.camHeading = k.angle;
    sc.camPos.set(k.x - Math.cos(k.angle) * CAMERA_CLOSE.spawnDist, 230,
                  k.z - Math.sin(k.angle) * CAMERA_CLOSE.spawnDist); }
} break;
```
Guest side: same snap when `interpPos` teleport guard triggers for own kart
(`lib.ts:164-167`, guestView `3081`) — or simpler: in camera block, if
`|me - prevMe| > 400` snap camPos/camHeading (covers host/guest/respawn).

Octo camera (desired-pos only, `2539-2540` + lookAt `2594`):
```ts
const octoK = me.octo ? 1 : 0; // ease via existing camPos lerp
const dist = (...) * camScale + octoK * 72;
const height = (...) * (aspect < 1.55 ? 1.08 : 1) + octoK * 26;
// lookAt y: CAMERA_CLOSE.lookY + me.y * 0.92 + octoK * 18
```

---

## 2. Camera jitter sources

| # | Source | Location | Mechanism |
|---|--------|----------|-----------|
| 1 | No render interpolation | physics `3923-3926` fixed 1/60; `simView` `3047` copies latest state | At 120 Hz, kart static 2 frames then jumps 1/60 step; camera lerps every frame → relative judder. At 30 fps, 2 steps/frame. Guest view *does* interpolate (`3075-3082`) — host/offline (the common case) does not. |
| 2 | Occlusion sawtooth | `2577-2583` mutates camPos | Pull-in → lerp back out → pull-in, frame-rate oscillation near walls/deck. |
| 3 | White-noise shake | `2587-2591` | `Math.random()` ±shake (5–7u, `2941/2946/2963/2990`) each frame, no dt scaling: at 120 Hz shake looks twice as "fast"; decay `exp(-7.5dt)` only while >0.2, then hard stop. Also x/y only. |
| 4 | dt clamp mismatch | loop `3868` dt∈[0.001,0.1]; sync `2315` dt=min(dt,0.05) | After a >50 ms hitch, physics catches up ≤0.5 s (`3923`) but camera advances only 50 ms → camera lag then catch-up surge. |
| 5 | Heading rate clamp | `2532` 2.15 rad/s linear | Constant-rate catch-up with abrupt stop; during drift angle changes faster than 2.15 rad/s, camera lags then sweeps. |
| 6 | Approx FOV/opacity easing | `2599` `dt*4.5`, `2342-2347` `dt*7`, menu `2528` `dt*3` | `x += (t-x)*dt*k` is frame-rate dependent (vs `1-exp(-k·dt)` used at `2546`); at low fps factor→0.225/0.35 steps = visible pulsing of FOV/roof fade. |
| 7 | Kart visual noise | body bob `2387` sin(time·22)·0.9; flames `2394` random scale; squash/pop `2360/2375` | Small but adds perceived vibration vs smooth camera, esp. pop on octo toggle. |
| 8 | Guest own-kart extrapolation | `3078` alpha+0.45 capped 1.6; angle `3082` capped 1.25 | Own kart overshoots snapshots, then corrects — rubber-band jitter online. |
| 9 | Sun shadow cell snap | `2602-2608` 60u cells | Desktop shadow camera jumps 60u → shadow edge shimmer (not camera, but reads as jitter). |
| 10 | Quality tier changes | `3872-3875`, `2256-2282` | DPR step (e.g. 1.25→1.05) mid-race = one-frame scale pop; shadow toggle recompiles materials (`2275-2282`) = hitch. |

Fixes (minimal):
- Interpolate host/offline render state: keep prev/curr kart transforms around
  the physics accumulator and lerp by `physAcc/(1/60)` in `simView`
  (`3939`). ~30 lines, biggest single smoothness win. Cheaper partial:
  smooth only camera target (`me.x/z/angle` exp-lerp rate ~25) — but kart
  itself still steps against world.
- Shake: smooth noise — `shakePhase += dt*38; offset = sin(phase)*shake`,
  `cos(phase*1.3)*shake*0.7`; decay always: `shake *= exp(-7.5*dt)` outside
  the `>0.2` gate.
- Replace `dt*k` factors (`2342,2345,2347,2528,2599`) with `1-Math.exp(-k*dt)`.
- Heading: exp-approach with rate cap:
  `camHeading += clamp(angDiff(...)*(1-exp(-6*dt)), -2.6*dt, 2.6*dt)`.

---

## 3. Mobile controls (left/right/brake/gas-"turbo")

No dedicated turbo button exists: boost is a pickup (`979`, 4 s) / drift-release
(`1088`); right pedal is GAS (`4488`, label via `map-visuals.ts:76-77`
BRAKE/GAS). JSX `4483-4515`: steer L/R `4485-4486`, brake `4487`, gas `4488`,
drift `4489`, jump `4490`, weapon wrap `4491-4513` (fire + name + reserve).
Handlers are pointer-capture multi-touch correct (`4316-4366`): steer
fall-back to opposite finger (`4342`), pedals/fire/drift/jump/swap tracked
per-pointerId. `touch-action:none` (`7146`, `7549`).

**Effective (last-wins) CSS** — note ~40 override layers between `5519` and
`7847`; only final values below matter. `PEDAL_CLEAN_CSS` is appended *after*
KS_CSS (`4914`, map-visuals.ts:64-81) so its pedal bg/labels win, but it sets
no geometry.
- Steer: `7820-7822` 64–80px square (`clamp(64px,19vh,80px)!important`),
  bottom 98+safe, left/right 14+safe. ≤430px height: 60–72px, bottom 92 (`7843`).
- Brake: `7825` w clamp(106,15vw,134) h clamp(58,16vh,68), bottom 12, left 14.
- Gas: `7826` w clamp(120,17vw,150) h clamp(64,18vh,76), bottom 12, right 14.
- Drift/Jump: 60px (`7827-7828`), bottom 84, offset right/left of pedals by
  pedal width+28. ≤430h: 56px (`7845`).
- Weapon: wrap top 62 right 12 w108 (`7830`), button 88px (`7831`), name chip
  (`7832`), reserve min-h 42 (`7833`). ≤430h: top 58, 78px (`7840-7841`).
- Control-size setting 70–130% (`4768`, `--ks-ctl` `4382`): steer scales
  (`6146`, origin bottom corner `6147`), weapon scales (`6152`, origin
  top-right), **pedals do not** — `7824` `.ks-pedal{transform:none}` kills
  `6148`. Drift/jump never scale. At 130% steer = 83–104px growing upward/
  inward from bottom corner → into drift/jump (bottom 84) and weapon wrap.

Overlap risks (landscape, safe-area=0):
- **568×320 / 640×360 (small)**: steer top = 320-98-64 = **158** (right side
  x from 490). Weapon wrap bottom ≈ 62+88+5+~24(name)+5+42(reserve) ≈ **226**
  > 158, x-overlap (wrap right 12 w108 vs steer right 14 w64) → **reserve
  button overlaps right-steer** whenever reserve exists. Even without reserve,
  name chip bottom ≈184 > 158 → chip over steer top edge. z: steer 16
  (`5646`), weapon wrap 16 (`7170`), drift/jump 17 (`7548`) — DOM order decides
  steer vs weapon (weapon later → wins touches), so steer-right top strip is
  dead/covered.
- **844×390**: steer top=390-98-74≈218; wrap bottom 226 → still ~8px overlap
  with reserve. ≤430h rules (`7840-7845`) shrink button to 78 but wrap bottom
  ≈58+78+5+22+5+42=210 vs steer top 390-92-70=228 → ok at 390h, still overlap
  at 320h (steer top 320-92-60=168 < 210).
- Drift (left 28+106=134, bottom 84, 60px) vs brake (left14 w106-134, bottom12
  h58-68): vertical gap ok; vs steer-l (left14 w64-80, bottom98): x-gap ok
  until `--ks-ctl` 130% (steer w→104, top rises) → touches drift.
- Coach pill bottom 98 max-w 54vw (`7818`) sits between steers — can cover
  drift/jump inner edges on narrow widths; pointer-events none (check
  `6885` — yes none) so visual only.
- Portrait: root rotated 90° (`6473`, `6919-6920` exceptions); vw/vh swap
  hacks at `6480-6481/6863-6865/7118-7120` are overridden by final px clamps
  `7820-7828`, which use vh for steer size — in rotated portrait vh = short
  edge, sizes stay sane; but `15vw/17vw` pedal widths use long edge → pedals
  wider than intended, drift offset formula (`7827`) still consistent.

Minimal append-only guard (end of KS_CSS, after `7847`):
```css
@media (max-height:430px){
  .ks-weapon-wrap{top:calc(52px + env(safe-area-inset-top))}
  .ks-weapon-name{display:none!important}          /* chip is the overlap */
  .ks-reserve-btn{min-height:36px}
  .ks-steer-btn{bottom:calc(84px + env(safe-area-inset-bottom))}
}
.ks-pedal{transform:scale(var(--ks-ctl,1))}        /* restore ctl sizing */
.ks-pedal-l{transform-origin:bottom left}.ks-pedal-r{transform-origin:bottom right}
```
(If name chip must stay, alternative: move reserve into wrap row / cap wrap
height and shift steer-r down — but that changes layout more.)

---

## 4. Driver / kart scale constants

- Kart authored ~170 long × ~120 wide (`racers.ts:6`); rear wheels r29 at
  (±50,-30), front r17.5 at (±39,+29) (`racers.ts:7,272-274`).
- `buildKart` group scale 0.9 (`2010`) — **overwritten every frame** by sync:
  menu `1.22/1.14/1.18`, race `0.97·(1+pop·0.16)` (`2376`). So effective race
  kart ≈165×116, menu ≈207 long. The 0.9 is dead code in practice.
- Driver group scale 1.0, pos (0,-2,-4) (`racers.ts:290`); head group scale
  0.92 at y82 (`327`), head sphere r26 (`331`) → head top ≈82+24=106
  (ears to ~140 bunny `354`: 82+(58+34)·0.92≈167 — DASH ears nearly reach
  name sprite y162, `2091`). Torso capsule r12.5 (`300`).
- Body squash `2380`: xz 1+0.14·squash, y 1-0.22·squash. Shield sphere r60
  (`2085`). Shadow blob r52 scaled z1.35 (`2019-2021`) ≈ kart footprint.
- Octo: scale 1.16 (`2024`), hull capsule r30/len78 (`2028`) → ~160 long
  before group/pop multipliers (see §1.3); wheels x±46 r23.5 (`2071-2075`).
- Gift: holder y76 (`map-visuals.ts:34`), box scale 0.92 (`2168`) ~118 wide
  spec (`map-visuals.ts:33`); pickup radius 82, level tolerance 85 (`1317`).
- Physics kart radius: `PHYS.kartRadius` used `1205` (physics.ts) vs visual
  half-width ~58 — check parity there; camera min-dist proposal 175 (§1.4)
  derives from 170 length + driver.
- Weapon mounts scale 0.82/0.9 at (0,4,-20) (`2106-2107`); projectiles
  0.95/1/1.25 (`2465`); name sprite 138×36 y162 (`2091`), emote 32 y196 (`2093`).

No single KART_SCALE constant — 0.9/0.97/1.22/1.16/0.92 scattered across
`2010/2376/2024/racers.ts:327`. Recommend one exported const set in lib.ts
when next touching scale; not required for bugfix.

---

## 5. FPS / performance hotspots

Already good: pooled views (`3855-3862`), instanced trails/pickup blobs
(`1566/1611`), mergeStatic vertex-colour baking (`1628-1710`), distance culls
mounts 1600 (`2400`) / pickups 1900 (`2438`), particles pooled 800 (`1574+`),
name canvas cached by hp bucket (`2123-2124`), mobile shadows off (`1499`),
quality ladder with hysteresis (`2256-2304`), **no raycasts anywhere**
(camera occlusion is analytic sampling — keep it that way).

Hotspots:
1. **React**: HUD tick 0.12 s (`3965-3966`) → `setBoard(boardOf(view))`,
   `setFps`, `setHud({...})` (`3969-3978`) — new objects/arrays every tick,
   re-renders entire component incl. ~2700 `ks-` class JSX + inline `<style>`
   string concat (`4914`: KS_CSS+PEDAL+WEAPON, page.tsx is 542 KB). 8.3
   full renders/s on the main thread during race. `setGiftArrow` guarded
   (`4020`) — good pattern, apply to hud/board: only set when changed
   (time/hp/ammo/weapon/reserve/cd-bucket), board only when rows differ.
   Also `hud.cd` changes every tick while firing → weapon button conic-gradient
   repaint (`4493`).
2. **Per-frame allocations in sync**: `Object.entries(km.mounts)` ×6 karts
   (`2399`), `Object.entries(slot.parts)` ×44 proj slots (`2463`),
   `kartTilt({...})` object ×6 (`2383`), `groundHeight` returns object ×18
   (`2358/2381-2382`), `segs.some` closure (`2338`). Small but GC pressure on
   low-end; hoist mount kind list to a const array, reuse tilt/ground scratch.
3. **Physics step allocations** (60 Hz × up to 30 steps/frame `3925`):
   botThink filter/sort ×3 per bot think (`775/779/783` approx), `allWalls()
   .filter` per kart (`1107`), `new Set` projectiles (`1235`), events splice
   (`3928`). Bot think is throttled by aiT (`768`) — verify interval; the
   per-kart wall filter at 60 Hz ×6 is the main one: cache filtered walls
   per (map,lvl).
4. **Pixel ratio**: initial mobile 1.0 / desktop 1.25, base caps 1.25/1.6
   (`1497`); ladder mobile [1.25,1.05,0.9,0.75] desktop [1.6,1.3,1.1,0.9]
   (`2261`). Comment at `1497` claims 1.5/1.75 — stale. Antialias off mobile
   (`1496`). Reasonable; biggest lever is tier-0 mobile 1.25 on big phones.
5. **Shadows**: desktop 1024 PCFSoft tier0, 512 PCF tier1, off tier≥2/mobile
   (`1514-1518`, `2265-2270`); shadow camera 1320×1320 box (`1517`) follows
   in 60u cells (`2602-2608`). Map merged meshes cast (`1552-1562`) — shadow
   pass redraws most of arena on desktop. Fine; mobile unaffected.
6. **Geometry/material counts** (creation sites, before merge): page 45 geo /
   25 mat, racers 12/7 (but `sph()` 28×22 segs `racers.ts:75`, tor 12×36
   `racers.ts:80` — high tri counts per part, ×6 karts, merged but not
   decimated), map-visuals 17/11, weapons 16/4, giftbox 8/7.
   MeshPhysicalMaterial clearcoat (`racers.ts:52-56`, cached `47-60`) is the
   priciest shader; mergeStatic bakes most to MeshStandard vc (`1678-1690`)
   but paint/paintDark/wheelMat stay physical (`2117` keepMats). Environment
   PMREM RoomEnvironment (`1506-1509`) adds IBL cost to all standard mats.
   Textures anisotropy 8 (`map-visuals.ts:107/419`) — cap 4 on mobile tier≥1.
7. **DOM/CSS**: backdrop-filter on HUD chrome; disabled coarse-pointer
   (`7567-7571`) and low-tier (`6912`) — but pedal clean CSS re-adds
   `backdrop-filter:blur(3px)` (`map-visuals.ts:68`) appended after, and
   steer final rule (`7820`) doesn't clear the `5520` blur… `5646` sets
   `backdrop-filter:none` for steer, pedal blur survives via PEDAL_CLEAN_CSS
   (specificity equal, later wins over `7569`? `7569` is `!important` inside
   coarse media — that wins). Verify on device; if blur active on pedals,
   it's a full-screen-composite cost under thumbs.
8. Trail instanceColor update every other frame 180 (`2503-2506`),
   pickupBlobs needsUpdate per pickup per frame (`2439/2450` — set once
   after loop), particle position attr upload when any alive (`2482`).

Quick wins ordered: HUD setState diffing (1) → mount/proj entries hoist (2)
→ wall-filter cache (3) → pickupBlobs single needsUpdate (8).

---

## 6. Gift-"wasted" toast spam

Flow: pickup radius check `1317-1321` → `applyPickup` `994-1023` (random loot
`1001-1002`, comeback override `1004-1011`) → `giveLoot` `940-985` returns
suffix text → event `pickup` with full text `1017/1022` → `processEvents`
`2965-2979`: if mine, **always** `setToast` (`2976`). Toast auto-clear 2.1 s,
timer resets on every new toast (`4229-4233`). Single toast slot (`2758`,
render `4452-4453`) — new toast replaces old, key=Date.now() replays pop
animation (`5199` ks-pop).

Why it spams / feels wasted:
- **No-value outcomes toast like jackpots**: ammo MAX (`949`), reserve MAX
  (`954`), slots-full→+20HP (`973-974`), utility while armed appends
  "— Weapon xN kept" (`984`). Player reads a big toast, gained nothing.
- **No dedupe/cooldown**: gifts respawn 4–6 s (`1319`), magnet pulls gifts
  (`1314-1316`) → chained pickups each replace toast + restart 2.1 s timer;
  toast effectively permanent during loot runs, covering top-centre
  (`7816` top 66px) over timer/feed (`7817`).
- **Held fire with no weapon**: `fireWeapon` empty branch sets fireCd 0.3 and
  emits `empty` (`880-881`); input held → `1220` refires → toast + tone +
  stats bump every 0.3 s (`2956`). Same for `ammoout`→then `empty` chain
  (`927` then `881`). This is the worst spam: 3.3 toasts/s, each resetting
  the 2.1 s timer, so it never disappears while holding fire.
- Competing toasts (swap `2957`, bounty `2999`, streak `3008`, mission
  `2912`) share the slot with no priority — gift toast can erase mission/
  bounty toast instantly and vice versa.
- Online: host events sanitized ≤40 (`lib.ts:206`) but pickup text passes
  through (`lib.ts:224`), guest toasts identically.

Minimal fix — central `showToast(text,color,prio)` with per-key cooldown:
```ts
const toastGateRef = useRef(new Map<string, number>());
function showToast(key: string, text: string, color: string, cooldownMs = 0) {
  const now = performance.now();
  if (now - (toastGateRef.current.get(key) ?? -1e9) < cooldownMs) return;
  toastGateRef.current.set(key, now);
  setToast({ text, color, key: Date.now() });
}
// 2956: showToast("empty", "No weapon — grab a gift box!", "#FF5A3C", 2500);
// 2958: showToast("ammoout", ..., 2500);
// 2976: const wasted = /MAX|kept/.test(e.text);
//       showToast(wasted ? "gift-wasted" : "gift", e.text, e.color || GOLD, wasted ? 4000 : 900);
```
Better still: make `giveLoot` return `{text, gained:boolean}` and suppress
toast (keep burst/ring fx `2966-2967`) when `!gained`. Also shorten toast
life for gift to ~1.4 s (timer `4231` keyed by toast kind) and don't restart
timer for same-key repeats. Sim-side alternative: empty-fire event only on
fire *press edge*, not hold (track prev fire in Kart, `1220`).

---

## Verification checklist for fixes
- Drive into each: arena wall facing inward; block corner; under deck past
  pillar; tunnel entry/exit ramp; deck rail from ground; respawn; octo
  pickup near wall. Camera never <175u from kart, never inside geometry.
- 120 Hz + 30 fps throttled: kart/camera motion uniform, no sawtooth at walls.
- 568×320, 640×360, 844×390, ctl 70/100/130%: no control overlap, reserve
  visible, steer-right fully tappable.
- Hold fire unarmed 5 s: ≤2 toasts. Loot 3 gifts chained: ≤2 toasts, wasted
  outcome suppressed/cooled-down.
- FPS: HUD tick no longer re-renders when nothing changed (React profiler);
  draw calls/triangles via existing dev hook (`4064-4066`).
