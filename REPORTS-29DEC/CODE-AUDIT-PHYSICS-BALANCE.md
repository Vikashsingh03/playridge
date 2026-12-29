# Kart Smash Ridge — Physics / Balance Audit (READ-ONLY)

Date: 29 Dec 2026. Scope: `src/app/games/kart-smash/{page,physics,lib,racers,giftbox,weapons-visual,map-visuals}.ts(x)`.
No source edited. Note: `physics.ts` is already integrated into `page.tsx:33-38` (substeps, kb channel,
bounce) — this audit is of the current integrated state, so several old failure modes are fixed and the
remaining ones below are what is still live. `racers.ts`/`giftbox.ts`/`weapons-visual.ts`/`map-visuals.ts`
are visual-only; all colliders/damage/AI live in `page.tsx` + `physics.ts`.

## TL;DR root causes (ranked)

1. **Aim asymmetry (0 KO):** bots get predictive lead + turret aim up to 60° off kart heading
   (`page.tsx:888-895`); the player fires exactly along kart heading with zero lead (`page.tsx:888,917`).
   A crossing target at bot speed 343 u/s moves ~117u during a 300u bullet flight — a centred player
   shot is a guaranteed miss, and turning to aim also steers the kart.
2. **Bot fire-rate limiter is a no-op (health melts):** `fireP = min(1, 1.35/fireGap)` (`page.tsx:823`)
   is 1.0 on Medium/Hard/Extreme, and `aiFire` is latched between think ticks (`page.tsx:770`), so bots
   fire at raw weapon cooldown continuously. `DIFF.fireGap` (`page.tsx:71-76`) changes almost nothing.
3. **No anti-focus:** 5 bots, all aggressive/hunter (`page.tsx:659`), target nearest/leader with no
   per-target cap (`page.tsx:758-766,782-784,820`). Two MG bots = ~69 DPS vs 100 HP = dead in ~1.45 s.
4. **Knockback displacement is huge:** kb is a separate position channel decaying at 1.6–3.2/s
   (`physics.ts:47-51,225-232`), so a 720 dhol hit (`page.tsx:912`, no falloff) travels
   720/rate = **450u on snow, 300u asphalt/tunnel, 257u candy** — steering cannot counter it. This is
   the combat "redirect/teleport" feel.
5. **Splash/dhol ignore walls:** `explode()` (`page.tsx:686-696`) and dhol (`page.tsx:908-913`) have no
   line-of-sight check — hiding behind a block still takes full radial damage (mine r=211 incl. +26).
6. **Invisible colliders above visuals:** kart wall filter blocks up to `baseY+80` (`page.tsx:1107-1111,
   1201-1205`) but deck rails render 46 high (`page.tsx:1860-1863`) → 34u of invisible wall above the
   rail; ramp side walls (l=3/4, `page.tsx:323-328`) apply at any height ≤230 beside a ramp.
7. **Player unstuck = literal teleport-redirect:** pinned/slow (<34 u/s, 0.7 s) → instant
   `angle = bestA; velocity = 350` in a sampled direction (`page.tsx:1126-1147`), mid-combat included.
8. **Tests referenced but absent:** `src/package.json:10` runs `tests/kart-physics.test.ts` etc., but
   there is no `src/tests/` directory in this snapshot — zero runnable coverage (see §5).

---

## 1) Movement / physics step

### Timestep — good, with two caveats
- Fixed 60 Hz accumulator, `rawDt` capped 0.5 s, max 30 steps/frame, backlog dropped
  (`page.tsx:3923-3926`). Render `dt` clamped 0.001–0.1 (`page.tsx:3868`) affects camera/HUD only.
- Caveat A: **no render interpolation for offline/host** — `simView` (`page.tsx:3043`) copies sim state
  directly; only guests interpolate (`page.tsx:3072-3081`). On 90/120 Hz phones the kart repeats a
  frame then jumps 6.1u (365/60) — perceived shake/judder, worse under knockback (up to 22u/step).
- Caveat B: post-KO slow-mo multiplies accumulator by 0.35 for 650 ms (`page.tsx:2990,3923`) — slows
  the whole sim including respawn timers; intentional but reads as input lag right after a KO.

### Drive model
- `stepDrive` (`physics.ts:156-178`): forward speed exponential-approaches `throttle*maxSpeed`
  (tau 0.5 accel / 0.28 decel / 0.32 boost), lateral grip exp decay (asphalt 7.5, snow 4.2, sand 6.0,
  candy 9.0; drift 1.0–2.3; air 0.25). Max speed 365, boost ×1.52=555, octo ×1.12 (`physics.ts:22-24`).
- Player auto-throttle 0.85 → cruise 310 u/s unless gas held (`page.tsx:1064,1073`); bots throttle =
  input magnitude up to 1.0 (`page.tsx:1081`) with Medium speed mul 0.94 → **343 u/s sustained, faster
  than a cruising player**. Hard 372, Extreme 402 — faster than player gas (365).
- Steering: player direct 2.45 rad/s max (drift 3.4) scaled 0.55–1.0 by speed (`physics.ts:181-188`);
  bots chase-heading 3.5 rad/s (drift 4.8). On snow (turnMul 0.82, `physics.ts:48`) player max
  2.01 rad/s vs bot 2.87 rad/s — bots out-turn the player by ~43% on the default map.
- Input smoothing: stick tau 0.1 s (`page.tsx:1057-1059`), steer tau 0.07 s (`page.tsx:1070`) — fine.
- Slope accel ±0.45·g·sin (`physics.ts:144-145`) sampled ±48u (`page.tsx:1092-1096`); surface from
  level only (`physics.ts:57-61`).

### Substeps / collision resolution
- Kart translation: `moveKartSubsteps` (`physics.ts:372-408`) splits so each substep ≤13u
  (`physics.ts:358-360`, cap 8), resolving bounds+walls after every substep with closest-point
  circle-AABB (`physics.ts:269-291`) and bounce restitution 0.32 above 90 u/s into-wall speed,
  tangent friction 0.12 (`physics.ts:253-265`). At boost+kb cap (555+780=1335 u/s) = 22.25u/step →
  2 substeps. Thin 26u rails cannot be tunnelled by karts. Good.
- **Double resolution:** after height/lvl update, a second full wall pass runs (`page.tsx:1197-1213`)
  with the same bounce. Normally a no-op (vn≥0 early-out, `physics.ts:259`), but in concave corners /
  wall junctions the two passes + sequential per-wall order can alternate push-out axes step-to-step —
  corner shake. Head-on pin cycle: bounce 365→117 u/s rebound, auto-throttle re-accelerates into the
  wall, repeat — reads as vibration against rails/blocks while trying to escape combat.
- **Kart-vs-kart runs after walls with no wall re-check** (`page.tsx:1223-1234`): positional split
  `(54-d)/2` each (`physics.ts:311`) can shove a kart into/through a rail or block; next step's
  AABB resolve pops it out — if the centre crossed the wall midline it pops out the *other* side
  (teleport through rail). Restitution 0.35, tangent friction 0.08 (`physics.ts:31,313-316`).
  Coincident karts (d<0.01) get arbitrary +x normal (`physics.ts:310`) — sudden sideways pop.
- **Height snap eject:** floor >52u above kart → axis-slide, else full revert + reverse velocity 210
  (`page.tsx:1155-1169`). Hitting a ramp side/deck edge at speed = instant 210 u/s reversal — another
  combat redirect, triggered by kb pushing you into a ramp side.
- **Player unstuck assist** (`page.tsx:1119-1149`): speed is `hypot(vx,vz)` excluding kb, throttle>0.5,
  <34 u/s for 0.7 s → instant heading snap + 350 u/s velocity. Being pinned by dhol/blast against a
  wall in combat satisfies this. Bots get a gentler reverse (`page.tsx:1051-1055`).

### Knockback values (all into kb channel, cap 780, `physics.ts:29,216-224`)
| Source | Impulse | Ref | Travel (snow/asphalt) |
|---|---|---|---|
| Dhol | 720 flat, **no distance falloff** | `page.tsx:912` | 450u / 300u |
| Mine blast (big) | 620·fall, fall≥0.45, +vy pop 240·fall | `physics.ts:236-246` | ≤387u / 258u |
| Rocket blast | 460·fall, +vy 90·fall | `physics.ts:240-244` | ≤287u / 192u |
| Boost ram | 420 | `page.tsx:1230-1231` | 262u / 175u |
| MG bullet | vx·0.06 = 52.8 | `page.tsx:1286` | 33u / 22u per hit, stacks at 7.7 hits/s |
| Shielded | ×0.25 | `physics.ts:219` | — |

MG kb stacking: 52.8/hit every 0.13 s with decay 1.6/s (snow) → equilibrium kb ≈ 52.8/(0.13·1.6) ≈
254 u/s continuous shove while under fire — you cannot drive out of an MG stream on snow.

---

## 2) Map colliders / layout

Maps defined `page.tsx:157-270`; colliders = `walls + blocks + ramp side walls + pillars`
(`page.tsx:320-332`). World 3200², bounds ±(1600-54-26)=±1520 (`page.tsx:44,1113`).

- **Chokepoints:** deck/tunnel roads 340–360 wide; on-road blocks leave single-file lanes:
  snow deck block 90 wide → 125u lanes (`page.tsx:175`), tunnel blocks 200×110 → 125u (`page.tsx:176`);
  desert deck 240×100 → 120u, tunnel → 125u (`page.tsx:212-213`); candy deck 80×220 → 130u,
  tunnel 110×220/240×110 → 125u (`page.tsx:250-251`). Lane = ~2.3 kart diameters (54) minus kb travel
  300–450u → one dhol in a tunnel/deck lane pins you to a wall/block, and 6 karts funnel there because
  bot orbit radius is 200–260 (`page.tsx:804`) and gifts sit on these roads.
- **Invisible blockers:**
  - Deck rail visual 46 high (`page.tsx:1862`) vs collider to deck+80 (`page.tsx:1109,1203`): 34u
    invisible wall; jump apex is 84 (`physics.ts:20`) so you *barely* clear it — most jumps bonk
    invisibly. Ground/tunnel blocks render 88+14 cap (`page.tsx:1867-1875`) vs collider to +80:
    reverse mismatch, kart clips through the top 8–22u visually.
  - Ramp side walls l=3/4 (`page.tsx:326-327`): for l=3, `baseY=min(k.y,150)` so filter
    `k.y<=baseY+80` is true at *any* height ≤230 beside the ramp (`page.tsx:1109`) — invisible wall
    floating beside/below ramp edges; same l=4 in tunnel mouths.
  - Pillars 48×48 (`page.tsx:329`) do render (`page.tsx:1878-1881`) — matched. Ramp support pillars
    render 42×42 at `off=Wd/2-52` (`page.tsx:1846-1855`) but have **no collider** — drive-through
    visuals (opposite mismatch).
  - Projectile wall heights differ from kart heights (topY base+95, l=3: 195, l=4: 30,
    `page.tsx:1270-1271`) — shots blocked by air above rails that karts can jump, and vice versa.
- **Level logic:** `groundHeight` hint thresholds y>80 / y<-60 (`page.tsx:280-295`); wall level tags
  0/1/2/3/4 (`page.tsx:296-297`). Deck-over-ground and tunnel-under-ground overlaps resolve by hint —
  a kart knocked off deck edge keeps lvl=1 until landing (`page.tsx:1187-1194`), so ground blocks
  don't collide mid-fall but deck rails do until y>230 filter… actually rail filter `k.y<=230` keeps
  colliding during the fall beside the deck — side-scrape while falling.
- **Spawns:** 6 ground spawns at map edges facing centre (`page.tsx:183,221,259`), gift 250u ahead
  toward centre (`page.tsx:676-679`). All six converge on centre → opening congestion; spawn gift is
  shared race loot, bots route to it optimally.
- **Respawn:** farthest spawn from nearest enemy (`page.tsx:745-757`), 2.5 s dead (`page.tsx:723`),
  shield 2 s, **no weapon**. Predictable (only 6 points), and the 250u gift may be on 4–6 s respawn
  (`page.tsx:1319`) → respawn unarmed into armed bots. No spawn protection beyond shield vs damage
  (kb still applies at 0.25×).

## 3) Bot AI / damage balance — why 0 KO and health melts

### Difficulty table (`page.tsx:71-76`), default Medium (`page.tsx:2740`)
| | speed | aimErr | fireGap | react | dmg |
|---|---|---|---|---|---|
| Easy | 0.82 | ±0.30 rad (17°) | 1.7 | 0.34 | 0.7 |
| Medium | 0.94 | ±0.16 (9.2°) | 1.15 | 0.22 | 0.9 |
| Hard | 1.02 | ±0.07 (4°) | 0.8 | 0.14 | 1.0 |
| Extreme | 1.10 | ±0.03 (1.7°) | 0.55 | 0.09 | 1.15 |

### Fire decision (`page.tsx:818-830`) — the melt
- `fireP = min(1, 1.35/fireGap)`: Medium/Hard/Extreme = **1.0**, Easy = 0.79. Rolled per think tick
  (react·0.8–1.3 s) and **latched** (`page.tsx:770`: between thinks `inp.fire = k.aiFire`), so
  effective fire rate = weapon cooldown, identical to a player holding fire. fireGap is decorative.
- Range 640, heading gate 1.2 rad (69°) — but `fireWeapon` re-aims bots with predictive lead if
  target within 1.05 rad (60°) of heading and <580 (`page.tsx:889-895`). Bots effectively have a
  120° turret; player has 0° (`page.tsx:888` aim = kart angle, MG spread zero `page.tsx:917`).
- Dhol override: d<250 → fire (mercy-scaled) regardless of heading (`page.tsx:828`); mine override
  160<d<520, p=0.65/think (`page.tsx:829`). Opening grace only 2.5 s (`page.tsx:823`; comment says 4 s).
- Mercy: target human hp<30 or ≥3 KO behind leader → fireP×0.6 (`page.tsx:822-823`) — still latched
  60% of thinks on Medium, and does nothing about 3 bots focusing a full-HP player.
- Targeting: nearest (level-penalised) or hunter→leader (`page.tsx:782-784,820`); orbit 200
  (aggressive) / 260 (hunter) (`page.tsx:804-808`) = inside dhol 240 and point-blank MG/rocket range.
  No focus cap, no "don't all shoot the human", no accuracy penalty while bot is moving/turning.
- Bots also loot/swap optimally: gift seeking when unarmed/low (`page.tsx:776-799`), reserve swap by
  range (`page.tsx:787-790`), repair/shield seek hp<50–55 (`page.tsx:778,798`), waypoint routing
  across levels (`page.tsx:335-362,832-834`), wall avoidance (`page.tsx:853-861`).

### Weapon table (HP = 100 for everyone, `page.tsx:663,754`)
| Weapon | Dmg | CD | DPS | Ammo/gift | Speed/range | Ref |
|---|---|---|---|---|---|---|
| MG bullet | 5 | 0.13 | **38.5** | 30 (=150 dmg) | 880 u/s, life 0.72 → 634u | `page.tsx:916-918` |
| Rocket | 34 splash r110 (+26) | 0.5 | 68 | 6 | 500→660 homing, turn 1.9 rad/s, life 2.2 | `page.tsx:896-897,1241-1255` |
| Mine/bomb | 45 splash r185 (+26) | 0.65 | 69 | 4 | lob 540/vy300, instant explode on land/touch | `page.tsx:900-902,1257-1262` |
| Dhol | 26→16.9, r240, kb720 | 0.9 | 29 + huge kb | 4 | instant 360°, no LOS | `page.tsx:905-913` |
| Boost ram | 18, kb420 | ramCd 0.9 | — | — | impact>240 | `page.tsx:1230-1231` |

- TTK on player (Medium, dmg×0.9): 1 MG bot ≈ 2.9 s of hits; 2 bots ≈ 1.45 s; rocket bot 34·0.9=30.6
  → 4 rockets, homing-corrected so aimErr barely matters; mine 45·0.9=40.5 centre.
- TTK for player: MG needs 20/30 hits landed with no lead vs orbiting 343 u/s targets; rocket 3 hits
  (homing helps — player's best KO tool); mine 3 (45+45+falloff); dhol 4–6. **Last-hit-only credit**
  (`page.tsx:723-728`): no assists, so bot crossfire steals KOs the player set up.
- Surge (tadga): ×2 all damage for 22 s then 16 s (`page.tsx:712,1034-1037`); bot-vs-human capped
  45/hit (`page.tsx:715`) but MG becomes 9/hit = 69 DPS/bot. Player also ×2 vs bots.
- Self-damage: explosion self ×0.45 dmg, kb ×0.6 (`page.tsx:693-694`, `physics.ts:240`); mine can
  self-hit after 0.25 s (`page.tsx:1279`).

### Gifts / comeback (`page.tsx:931-1023`)
- Loot random from 15-slot table: rocket/mine/MG ×3 each, dhol ×2, shield/boost/repair/magnet ×1
  (`page.tsx:931-934`) → armed player gets utility (no weapon progress) 4/15 = 27% of gifts.
  Unarmed → weapons-only, dhol excluded before 25 s (`page.tsx:1000-1002`). Ammo stacks to 2 gifts
  (`page.tsx:937-938`); reserve slot + conversion (`page.tsx:940-985`). Repair +55, shield 6 s,
  boost 4 s, magnet 8 s (`page.tsx:977-982`). Surprise box: loot +25 HP + 8 s octo (`page.tsx:1013-1020`).
- Comeback (`page.tsx:1004-1011`): only if strictly last **and** ≥2 KO behind leader **and** 60% roll
  **and** already armed **and** not surprise → shield or repair, **never a weapon** — does not help
  get a KO, and applies equally to the last-place bot. A 0-KO player who is not last (bots also 0)
  gets nothing.

## 4) Hit detection / respawn

- **No projectile tunnelling at 60 Hz:** bullet step 880/60=14.7u vs hit radius 40 (`page.tsx:1283`);
  rocket 11u vs 40; mine 9u vs 54 (`page.tsx:1280`); wall point-check expanded +6 → 38u effective
  thickness vs 14.7u step (`page.tsx:1272`). Point-sample is adequate; swept test unnecessary unless
  bullet speed rises >~1800. Corner clipping on wall edges is the only artifact.
- Hit gates: |target.y+30 − p.y| ≤68 (bullet/rocket) / 75 (mine) (`page.tsx:1279,1282`); explode
  level gate |k.y−ey|≤115 (`page.tsx:689`) — deck (150) vs ground correctly separated, ramp fights
  can splash across ~115u of height difference.
- Rocket homing: locks nearest in 600u, ±1.15 rad cone, turn 1.9 rad/s, accelerates to 660
  (`page.tsx:1241-1255`) — at orbit range 200–260 it is nearly un-dodgeable for the player, while
  player rockets vs bots get the same homing (fair) but bot aimErr is applied at launch only.
- Owner immunity: bullet/rocket never hit owner (`page.tsx:1282`); mine owner-safe only 0.25 s.
- Respawn: see §2. Death clears weapon+reserve (`page.tsx:723`) — dying while armed is a full reset
  vs bots who re-loot via routing within seconds.

## 5) Test coverage

- `src/package.json:10`: `"test": "tsx --test tests/game.test.ts tests/opponents.test.ts
  tests/security.test.ts tests/kart-net.test.ts tests/kart-physics.test.ts"` — **`src/tests/` does
  not exist in this snapshot** (verified: no `tests` dir anywhere in the tree). As shipped here,
  `npm test` fails on missing files; kart physics coverage = 0 runnable tests.
- `physics.ts` is pure/exported and unit-testable (stepDrive, moveKartSubsteps, kartKartCollision,
  addKnockback…), and `lib.ts` likewise — but `stepSim`, `botThink`, `fireWeapon`, `damage`,
  `applyPickup`, maps are unexported inside `page.tsx` (only default export, `page.tsx:2734`), so
  balance/AI behaviour cannot be tested without extraction or a headless sim harness.

---

## Minimal fix proposals (exact numbers, smallest first)

### Balance (player 0 KO / melt) — config-level, no refactor
1. **Make fireGap real:** replace latch with per-shot gate — in `botThink`, set
   `aiFire` only for one think tick and add `k.aiFireCd = D.fireGap·(0.85+rand·0.3)` after each bot
   shot; or simpler: `fireP = clamp(0.42/D.fireGap, 0.18, 0.75)` → Easy 0.25, Medium 0.37, Hard 0.53,
   Extreme 0.75 per think, **and clear aiFire on non-think ticks** (`page.tsx:770`). Target: Medium
   bot MG effective DPS ≈ 38.5·0.37·0.9 ≈ 12.8, two bots ≈ 26 → ~3.9 s to melt, escapable.
2. **Player aim assist (mirror bots, weaker):** if nearest enemy <520, same level, within 0.5 rad of
   heading, blend aim 55% toward lead point `enemy + vel·clamp(d/860,0,0.55)` (`page.tsx:888`).
   Bots: reduce turret gate 1.05→0.7 rad and lead factor ×0.7 (`page.tsx:891-894`); Medium aimErr
   0.16→0.22, Hard 0.07→0.12.
3. **Anti-focus:** in fire decision, if ≥2 other bots already targeted this human within last 1 s,
   fireP×0.35; cap simultaneous bot attackers on one human at 2. Mercy threshold hp<30→hp<45,
   factor 0.6→0.4 (`page.tsx:822-823`).
4. **Bot speed/turn parity:** Medium speed 0.94→0.90 (329 < player gas 365, > cruise 310 only
   slightly), Hard 1.02→0.97, Extreme 1.10→1.03 (`page.tsx:72-75`); bot chase turn 3.5→3.0
   (`physics.ts:185`). Player auto-throttle 0.85→0.92 (cruise 336).
5. **Weapon tweaks:** MG dmg 5→6 for player only via `dmg: k.bot?5:6` at spawn (`page.tsx:918`)
   (20→17 hits); dhol kb 720→460 with falloff `460·(1-0.45·d/240)` (`page.tsx:912`); mine radius
   185→160, dmg 45→40 (`page.tsx:902,1238,1261,1275,1280` — better: single const). Rocket homing
   turn 1.9→1.5 rad/s, lock range 600→520 (`page.tsx:1243,1250`).
6. **LOS for splash/dhol:** segment-vs-AABB check (reuse wall list) in `explode()` and dhol loop;
   blocked → no damage/kb. Kills through-wall melt, makes blocks real cover.
7. **Comeback that helps KO:** last place **or** 0 KO after 45 s → 70% weapon loot biased
   rocket/MG with +50% ammo; keep shield/repair only if hp<50 (`page.tsx:1004-1011`). Exclude bots
   when a human is last. Respawn: grant MG×12 (or rocket×2) + shield 2→3 s (`page.tsx:754-755`).
8. **Assist credit:** track last two damagers; KO credit to killer, assist banner/coin to ≥35 dmg
   contributor — stops bot steal frustration (optional, UI only).

### Physics feel (redirect/teleport/shake)
9. **Knockback travel cap:** raise decay: asphalt/tunnel 2.4→3.4, snow 1.6→2.6, candy 2.8→3.6,
   sand 3.2→4.0 (`physics.ts:47-51`) and cap 780→620 (`physics.ts:29`). Dhol 460 then travels
   177u snow / 135u asphalt. MG kb 0.06→0.035 (`page.tsx:1286`) → equilibrium shove ~90 u/s snow.
10. **Kart-kart vs wall:** after kart-kart pass, re-run wall resolve for moved karts only, or clamp
    positional push so neither kart centre crosses a wall AABB (`page.tsx:1223-1234`). Also apply
    kart-kart *before* the second wall pass instead of after.
11. **Wall bounce softening:** restitution 0.32→0.18, min bounce speed 90→140 (`physics.ts:30,261`)
    → head-on rebound 365→66, no pin-vibration cycle; tangent friction 0.12→0.06.
12. **Unstuck assist:** require also kb speed <60 and no damage taken in last 1.5 s; replace instant
    350 velocity with kb impulse 300 toward bestA and heading lerp over 0.25 s (`page.tsx:1143-1146`).
    Height-eject reverse 210→120 (`page.tsx:1166-1167`).
13. **Invisible colliders:** kart wall height filter `baseY+80` → per-type: rail (l=1) +46, block +88,
    ramp sides (l=3/4) use ramp surface y at kart pos +46 (`page.tsx:1109,1203`); align projectile
    topY to same numbers (`page.tsx:1270-1271`). Add colliders for ramp support pillars or remove
    visuals (`page.tsx:1846-1855`).
14. **Chokepoint widening:** shrink on-road blocks: snow tunnel 200→150 wide (lanes 125→150),
    deck 90→70 (125→135); desert/candy equivalents −40 width (`page.tsx:175-176,212-213,250-251`).
15. **Render interpolation** for offline/host: keep prev sim positions, lerp by accumulator alpha
    (guest path `page.tsx:3072-3081` is the template) — removes 120 Hz judder.

### Tests
16. Restore/create `src/tests/kart-physics.test.ts` (referenced `src/package.json:10`): stepDrive
    top speed/grip, moveKartSubsteps no-tunnel at 1335 u/s vs 26u rail, kartKartCollision momentum,
    addKnockback cap, bounceVelocity slide. Extract `stepSim/botThink/fireWeapon` into `sim.ts`
    (pure, seeded RNG) and add a headless balance test: Medium, 5 bots vs scripted player proxy,
    assert player-proxy TTK-under-focus ≥3.5 s and bot DPS within ±15% of table above.
