# Kart Smash Ridge — Independent QA Review (29 Dec bugfix)

Reviewer: independent QA (no source edited). Method: `diff -u` orig vs fixed for all
10 kart files, line-by-line audit of every hunk against VIDEO-BUG-EVIDENCE.md +
both CODE-AUDIT files, CSS box computation at 640×360 / 844×390, inspection of the
post-fix QA screenshots already in this folder, `tsc` + test run.

## Verdict: **FAIL — do not ship as-is** (1× S1 camera regression)

Most fixes are correctly implemented, but the headline camera-occlusion fix moves
the camera to the **wrong side of the obstruction**, so the kart stays hidden
behind walls/blocks — the exact S1 from the videos (BUG-01/02/03/05). The post-fix
screenshots in this folder already show it: `qa-small-640x360-play1.png` (purple
void, no kart), `qa-small-640x360-play2.png` and `qa-large-1280x720-play2.png`
(kart invisible behind purple wall, only name sprites visible).

## Commands run

```
cd src && npx tsc --noEmit   → exit 0
npm test                     → 6/6 pass (tests/kart-physics.test.ts)
```
Diff scope: only `page.tsx` (615 diff lines, +109 net), `physics.ts` (51),
`racers.ts` (11) changed. KartHome/giftbox/kart-home.css/lib/loading/
map-visuals/weapons-visual are byte-identical. No JSX structure change, no
feature removed (freeze OK except the claimed steer/drift relocation, driver
scale, and the deliberate player aim-assist bend — see BUG-Q8 note).

## PASS / FAIL per claimed area

| Area | Verdict | Notes |
|---|---|---|
| Camera first-hit occlusion | **FAIL (S1)** | BUG-Q1 below |
| Camera min-distance / render-only | PASS w/ caveat | Render-only `camRender` (page.tsx:2638-2652), pull capped at 175u from kart, fast-in/slow-out smoothing, wall-hug raise (`camDist<200`, :2650) and inside-geometry raise (:2651). Caveat: min-dist only caps pull-in; if clamped `camPos` itself is <175u away the raise is the only guard — spawn/countdown still very close (`qa-large-1280x720-play1.png` driver fills bottom ~45%). |
| Camera respawn snap | PASS | Teleport >420u snaps heading+pos (page.tsx:2580-2583); covers host/offline/guest (guest interp jump normally >420 in one frame). |
| Beast (octo) camera | PASS (code) | Eased `camOctoK`, +72 dist/+26 height/+18 lookY (page.tsx:2586,2594-2595,2662). No beast screenshot evidence; occlusion FAIL applies to beast too. |
| Camera shake | PASS | Sine phase instead of white noise, decay always applied (page.tsx:2654-2660). Still applied after occlusion, but 14u sample radius covers ±7u shake. |
| Controls steer pair compact left | PASS @100%, **FAIL @130% ctl** | BUG-Q2. Boxes below. |
| Physics kb decay/cap | PASS | Cap 780→620 (physics.ts:29), decay up on all surfaces (:47-51); dhol travel ≈177u snow / 135u asphalt (was 450/300). MG kb 0.06→0.035 (page.tsx:1331). |
| Physics wall bounce/turn | PASS | Restitution 0.32→0.18, min bounce 90→140, tangent friction 0.12→0.06 (physics.ts:30,261-263); head-on rebound ≈66 u/s. Bot chase turn 3.5→3.0, drift 4.8→4.1 (physics.ts:185); snow bot/player turn ratio 1.43→1.22. |
| Bot fireGap real | PASS w/ over-nerf risk | Latch removed (page.tsx:784), fireP=clamp(0.42/fireGap,.18,.75) (:844). See BUG-Q4. |
| Bot anti-focus / mercy | PARTIAL | Mercy hp<45 ×0.4 (:837-844); anti-focus counts stale/target-agnostic `aiFire` (BUG-Q6). |
| Player aim assist / bot turret nerf | PASS | Player 55% lead blend <520u <0.5 rad (page.tsx:912-918); bot gate 1.05→0.7 rad, lead ×0.7 (:908-910). Caveat: lead ignores knockback velocity; assist also bends mine lob (dhol unaffected). Guest humans get it too (host sim, `k.bot===false`). |
| Difficulty table | PASS | Medium .94/.16→.90/.22, Hard 1.02/.07→.97/.12, Extreme 1.10/.03→1.03/.05 (page.tsx:73-75). Easy unchanged. |
| Map lane widening | **FAIL (mostly illusory)** | BUG-Q3. |
| Driver scale | PASS | 1.0→1.08, y −2→0 (racers.ts:290). Minor: bunny-ear characters now reach higher into the y=162 name sprite. |
| Gift toast gate | PASS w/ gaps | empty/ammoout 2.5s, gift 900ms, wasted 4s (page.tsx:2956-2961,3033-3053); results screen clears toast/feed/banner (:3198). Gaps BUG-Q7. |
| HUD diffing | PASS | Board JSON-key gate, fps functional set, hud quantized (time/count ceil, cd 1/20, octo ceil) + identity return (page.tsx:4063-4080). Display already ceil'd these values, so no visible change. |
| Render interpolation | PASS | Prev-snap before each 60Hz step, alpha=physAcc·60, teleport guard >220u, angle via angDiff (page.tsx:4004-4007,4022-4034). Host/offline only — guest branch (page.tsx:3962) untouched, no double interpolation. Minor: prevSnap not reset on race restart/paused (stale alpha freezes kart between two states; ≤1-step visual offset). |
| LOS splash/dhol | PARTIAL | Implemented (page.tsx:687-698,705,937) but sampling gaps (BUG-Q5). |
| Comeback / respawn weapon | PARTIAL | Respawn MG×12 + shield 3s (page.tsx:769) PASS. Comeback gate narrower than claimed (BUG-Q6b). |
| Online guest impact | PASS | All sim changes are host-authoritative; guest receives weapon/ammo/etc. via existing snapshot fields, camera/toast/HUD fixes are local and apply on guest too. No protocol change. |
| UI freeze | PASS | Append-only CSS (page.tsx:7949-7967), no redesign/removal. Steer pair + drift relocation is the claimed control fix. |
| Tests | PASS but thin | 6/6 physics tests pass. Zero coverage of camera/CSS/bot logic (unexported in page.tsx) — which is how BUG-Q1 shipped. |

## CSS boxes (safe-area 0, ctl 100%)

640×360: steer 57.6px, L x12–69.6, R x77.6–135.2, y216.4–274; drift x151.2–207.2
y218–274; brake x14–120 y292–348; gas x506–626 y286–348; jump x436–492;
weapon wrap x532–628, bottom ≈210. **No overlaps**; right-steer no longer under
weapon cluster. Coach pill (pointer-events:none) visually covers drift/jump —
pre-existing, visible in qa-small play1.
844×390: steer 62.4px, L x12–74.4, R x82.4–144.8, y241.6–304; drift x160.8–216.8;
brake x14–140.6 y322–378; gas x686.5–830; jump x616.5–672.5; weapon bottom ≈210.
**No overlaps.**

## Bugs found

### BUG-Q1 — S1 — Camera occlusion stops on the wrong side of the obstruction
`page.tsx:2611-2636`: samples camPos→kart, takes FIRST hit, sets
`wantF = clamp(firstHit - 0.06, 0, maxF)` and renders at that fraction. That
position is still **before** the wall/block/deck, so the obstruction remains
between camera and kart and fills the frame — kart hidden. The original code's
direction (move *past* the obstruction toward the kart) was correct; its defects
were the 0.8 cap landing ~90u from centre (inside kart), mutating persistent
`camPos`, and missing colliders. The fix kept render-only + 175u cap + allWalls
(all good) but inverted the target fraction. Evidence: post-fix
`qa-small-640x360-play1.png` (void), `qa-small-640x360-play2.png`,
`qa-large-1280x720-play2.png` (kart behind purple wall).
Correct shape: track LAST hit, `wantF = clamp(lastHit + 0.04, 0, maxF)`; if
`maxF` prevents clearing the obstruction (obstruction within 175u of kart),
raise camera (existing raise) or accept closer-than-175 with raise. Re-shoot the
QA screenshots and assert kart visible before shipping.

### BUG-Q2 — S2 — Steer pair overlaps itself at control-size >~106%
Old transform origins survive: `.ks-steer-l{transform-origin:bottom left}`
`.ks-steer-r{transform-origin:bottom right}` (page.tsx:6247), designed for
opposite corners. Now adjacent (page.tsx:7956-7958) with an 8px gap, scaling
grows them into each other. At ctl 130%: 640×360 L x12–86.9 vs R x60.3–135.2 →
**26.6px overlap** (844×390: 29.4px); overlap region taps go to steer-R (later in
DOM), so left-steer loses its right third. Pedal scale restoration
(page.tsx:7960) also makes brake touch steer bottom at 640×360/130%.
Fix: steer-r origin bottom-left (pair grows right as a unit) or include
`--ks-ctl` in the pair offsets.

### BUG-Q3 — S3 — "Lane widening" shrinks the wrong dimension on most blocks
Lane width is set by the block dimension *across* the road; most edits shrink
the *along-road* dimension: snow tunnel 200×110→150×110 (page.tsx:176) lane
stays 125u; desert deck/tunnel (:212-213) lanes stay 120/125u; candy
(:250-251) lanes stay 115/120/125u, and candy deck block also shifted
x −200→−240. Only snow deck 90→70 (lane 125→135) and candy vertical 80→70
(+5/side) actually widen. Shorter blocks do reduce congestion duration, but the
claimed 125→150 tunnel lanes do not exist. To widen, shrink the cross dimension
(e.g. tunnel block d 110→80).

### BUG-Q4 — S3 — Bot MG possibly over-nerfed (fire only on think tick)
`page.tsx:784` clears fire between thinks and think interval is
react·(0.8–1.3) ≈ 0.23s avg on Medium, so a bot fires at most ~4.3 shots/s
*before* the fireP roll; with fireP 0.365 → ~1.6 MG shots/s ≈ 7 DPS (audit
target was ~12.8). Rocket/mine/dhol (cd ≥0.5s) are barely affected. Bots may now
feel harmless with MG on Medium/Easy. Needs a playtest/balance check, not
necessarily a revert.

### BUG-Q5 — S3 — LOS check has holes
`page.tsx:687-698`: 10 samples, only t=0.2–0.8 tested — a wall in the first/last
20% of the segment is ignored; callers also skip LOS entirely at d≤60
(:705,937), so point-blank through-block splash/dhol still lands; thin rails
(min dim ≤30, l≠2) never block. Diagonal corner clips can fall between samples
(spacing up to ~21u at mine radius). Cover works in the common case, not always.

### BUG-Q6 — S3 — Anti-focus + comeback narrower than claimed
Anti-focus (page.tsx:839-843) counts bots whose *last think* set `aiFire`
(stale up to ~0.29s, target-agnostic — a bot shooting someone else counts as an
attacker on the human), and only discounts the 3rd+ attacker to ×0.3; two bots
still focus freely. Comeback (page.tsx:1035) requires strictly last place AND
(≥2 KO behind OR 0 KO after 45s) — a 0-KO player in 5th (bots also 0) still gets
nothing, and last-place bots get the weapon comeback too.

### BUG-Q7 — S4 — Toast gate gaps
Swap toast ungated (page.tsx:3034); held empty-fire still plays tone + bumps
stats every 0.3s (only the toast is gated, :3033); gift toast 900ms gate still
allows near-permanent banner on chained pickups >0.9s apart. Much better than
before; not fully spam-proof.

### BUG-Q8 — S4 — Misc / design flags
- Ramp-side invisible wall remains: wallH 46 with `baseY=min(k.y,DECK_Y)`
  (page.tsx:1139,1236) is always satisfied beside a ramp at any height ≤ deck.
  Kart-kart wall re-check uses +88 for rails too (:1272), can shove a jumping
  kart sideways.
- Camera raise (page.tsx:2639,2650-2651) has no ceiling — can lift camera into
  deck slab above when occluded under flyover.
- Player aim-assist reverses the v38 "goli seedhi, bend nahi" design rule
  (old page.tsx:885 comment removed). Intentional per balance audit, but it is a
  gameplay-feel change Vikash should confirm.
- Interpolation prevSnap stale across race restart/pause (visual only, ≤1 step).
- No test/screenshot assertion covers camera visibility — add one (kart-pixel
  check in kart_qa.mjs) so BUG-Q1 class regressions are caught.

## Bottom line
Physics/balance/controls/HUD/toast/interpolation fixes are real and verified.
Ship-blockers: **BUG-Q1 (S1)** must be fixed and re-screenshotted; BUG-Q2 should
be fixed with it (one CSS line). BUG-Q3/Q4 are claim-vs-reality gaps to correct
or consciously accept.
