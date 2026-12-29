# Kart Smash Ridge — Bug Report & Fixes (29 Dec 2026)

Evidence: 3 recordings analysed frame-by-frame (2s sheets, 1s Beast window,
scene-cut detection). Video 3 = re-encoded duplicate of video 2 (same
189.312s/9371 frames, PSNR 25–28 dB) — 2 distinct matches: Candy 207s
(6th, 0 KO, 42 DMG), Snow 189s (6th, 0 KO, 352 DMG). Full timestamps:
VIDEO-BUG-EVIDENCE.md. UI/design freeze respected: only page.tsx,
physics.ts, racers.ts changed (+ new tests); no redesign, no feature
removed, no Smash Karts assets/code/branding.

## S1 — camera / kart disappearing (BUG-01/02/03/05)
Evidence: camera inside kart ~1 in 4–5 samples both matches (v1 2:28/0:40,
v2 2:16/0:49); grey/teal void 7 samples (v2 0:48, 1:02); pillar/flyover
occlusion (v2 2:58/0:07, v1 0:48/2:20); Beast Rider blind ~12s
(v2 2:14–2:25, timer 0:51–0:40).
Root cause: occlusion recorded last obstructed sample then moved 80%
toward kart (~90u from centre, inside kart), mutated persistent camPos
(sawtooth), ignored pillars/perimeter/ramp-side walls, no respawn snap,
arena clamp left camera ~10u behind wall-hugging kart, Beast form had
zero camera adjustment, near plane 5.
Fix (page.tsx): render-only pulled camera, pull PAST obstruction
(lastHit+margin, QA-corrected), 175u min distance, raise-over when cap
blocks clearing, all allWalls() + deck/tunnel/ramp + gift boxes tested
with 14u radius, fast-in/slow-release smoothing, respawn/teleport snap
(>420u), Beast camera +72 dist/+26 height/+18 lookY eased, camera height
capped under flyover, near plane 5→12, smooth sine shake (was white
noise), frame-rate-independent FOV/heading easing.
Status: code-fixed + headless screenshots (kart visible at wall/deck);
real-phone verification pending.

## S1/S2 — jitter / kart redirect / shake (BUG-06)
Evidence: scene-cut hits v1 63, v2 183 (~1/sec); front↔rear flips.
Root causes: no render interpolation (60Hz physics on 90/120Hz),
white-noise shake, knockback travel 450u (dhol snow), unstuck assist
snapped heading + set 350 u/s, height-eject reversed 210 u/s, kart-kart
push after walls popped through rails, wall restitution 0.32.
Fix: host/offline render interpolation with teleport guard; sine shake;
knockback cap 780→620, decay raised all surfaces (dhol 720 flat →
460 with falloff, travel ~177u snow); unstuck = impulse, no heading
snap, not in combat; eject 210→120; kart-kart re-clamped vs walls;
restitution 0.18, tangent friction 0.06, bounce min 140.
Status: physics tests 6/6 pass; phone feel unverified.

## S2 — controls split (BUG-09)
Evidence: left steer bottom-left, right steer ~78% width inside weapon
cluster, every frame.
Fix (append-only CSS): steer pair compact together bottom-left above
BRAKE (58–72px, 8px gap), drift moved clear, pedals respect control-size
setting, transform origins fixed for 130% size. Verified boxes
640×360: steerL x12, steerR x78 (gap 8), drift x151, no overlaps;
1280×720 same layout scaled. No UI redesign.

## S2 — bot balance / 0 KO / health melt (BUG-12)
Evidence: both matches 6th/0 KO/0 deaths, player DMG 42/352 vs bots
157–654, LV2 vs LV5–14.
Root causes: bots predictive lead + 60° turret, player straight-line
zero-lead; bot fireGap was a no-op (fireP=1.0, latched) = raw cooldown
DPS, no anti-focus; splash/dhol ignored walls; bot speed/turn edges;
comeback gave shield only; respawn unarmed.
Fix: player aim assist (55% lead blend <520u, <0.5 rad — NOTE: this
bends shots; confirm acceptable), bot lead ×0.7, turret gate 0.7 rad,
fireP=clamp(0.62/fireGap) + unlatch, anti-focus + mercy (hp<45),
LOS-checked splash/dhol, difficulty parity (Medium .90 speed/.22 aim
err, Hard .97/.12, Extreme 1.03/.05), bot turn 3.5→3.0, player cruise
0.85→0.92 throttle, player MG dmg 5→6, mine 45→40/radius 185→160,
rocket lock 600→520/homing 1.9→1.5, ram kb 420→340, comeback weapon
loot (0-KO human from 45s), respawn MG×12 + 3s shield.
Status: code-fixed; match outcome on phone unverified — balance may
need one tuning pass after real play.

## S2 — FPS 12–61 unstable (BUG-07)
Fix: HUD/board/FPS state diffing (no whole-component re-render 8×/s),
render interpolation, near-plane. Existing DPR/quality ladder kept.
Phone FPS unverified (headless swiftshader ≠ phone GPU).

## S3 — gift spam (BUG-10), driver (BUG-08), congestion (BUG-11), HUD (BUG-13)
- Toast gate: empty/ammo 2.5s cooldown, wasted gift 4s, real gift
  0.9s; toast/feed/banner cleared on RESULTS (was rendering over it).
- Driver scale 1.0→1.08, raised (video: too small, invisible from rear).
- Map blocks shrunk on all 3 maps (lanes widened; QA notes some lanes
  only modestly wider — layout/design preserved per freeze).
- Invisible colliders aligned to visuals (rail 46 vs 80).
- HUD clutter (BUG-13): NOT changed — UI freeze; FPS counter/leader
  banner remain. Needs Vikash's word to declutter.

## Unresolved / honest list
1. Phone smoothness/FPS/camera feel — cannot verify here; needs device.
2. Balance outcome (KO rate) — needs real matches; numbers are reasoned,
   not playtested on phone.
3. HUD declutter — frozen by UI rule.
4. LOS sampling partial (thin rails don't block blast, by design).
5. Aim assist bends player shots — confirm wanted.
6. Screenshots in this folder predate final flyover-height tweak;
   layout/controls unchanged by it.
