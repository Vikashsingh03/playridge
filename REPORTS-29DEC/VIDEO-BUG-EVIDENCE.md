# Kart Smash Ridge — Video Bug Evidence (29 Dec)

Analyst: Bug Analysis agent. No source code edited.
Method: existing 10s contact sheets + new 2s sheets for both full matches + 1s sheet
v2 2:00–2:40 (Beast window) + HUD top-strip crops (8 samples/match, 2×) +
results frames 2× + ffmpeg scene-cut detection (`scene>0.45`) for jitter/teleport
quantification. All frames 848×506.

## Videos

| ID | File | Dur | Map | Content |
|---|---|---|---|---|
| v1 | `d6601c64…efae4.mp4` | 207.1s | Candy / Sugar S-Curve | menu 0:00, loading 0:02, countdown 0:04–0:08, match timer 3:00→0:00 ≈ video 0:08–3:08, RESULTS ≈3:08–3:18, menu 3:19+ |
| v2 | `e083d911…f5be.mp4` | 189.3s | Snow / Frost King | loading 0:00, countdown 0:02–0:04, match ≈0:04–3:04, RESULTS 3:04–end |
| v3 | `b0a120ee…cdba.mp4` | 189.3s | Snow / Frost King | **DUPLICATE of v2 (content)** — see BUG-00 |

Timer conversion (approx, ±1s): v1 timer ≈ 3:00 − (video − 0:08); v2 timer ≈ 3:00 − (video − 0:04).
Timestamps below = video mm:ss / in-game timer.

## Evidence files (this folder)
`v1-contact.jpg v2-contact.jpg v3-contact.jpg` (10s) ·
`v1-start-0-50-2s.jpg v1-mid-50-120-2s.jpg v1-late-120-190-2s.jpg v1-end-185-207-2s.jpg` ·
`v2-start-0-60-2s.jpg v2-mid-60-125-2s.jpg v2-beast-120-160-1fps.jpg v2-end-150-189-2s.jpg` ·
`v1-hud-top-crops.jpg v2-hud-top-crops.jpg v1-results-192.jpg v2-results-186.jpg` ·
`frames/v{1,2}-<sec>.jpg` worst single frames. Sheets are row-major, left→right, top→bottom.

Severity: S1 = unplayable/lose sight of kart · S2 = major (control/combat broken) ·
S3 = moderate (UX/balance) · S4 = polish.

---

## BUG-00 — v3 is a re-encoded duplicate of v2 — S4 (evidence hygiene)
Same duration 189.312s, same 9371 video frames, identical contact sheets.
Not pixel-identical (different MD5/size 37,324,120 vs 37,342,507 B): sampled
frames at 15/91/137s match at PSNR 25.2/28.3/27.8 dB = same recording,
re-compressed (e.g. re-sent). **Do not count v3 as a second match.** All v2
bugs below apply to v3 at identical timestamps.

## BUG-01 — Camera inside kart / kart fills screen, driver/kart interior only — S1
Actual: chase camera collapses into/through the kart; screen is purple bodywork,
seat-back, crown or ring; road/enemies invisible. Expected: stable chase cam
behind+above kart, kart ≤ ~25% frame height.
- v2 0:02–0:04 / 3:00 countdown+GO: front-inside view, only dome+crown.
- v2 0:16/2:49, 0:22/2:43, 0:28/2:36, 0:30/2:34, 1:18/1:46, 2:12/0:53,
  2:16/0:49, 2:35/0:30, 2:42/0:22, 3:02/0:03: driver back/seat fills 60–100% frame.
- v1 0:12/2:55 (front, nose fills bottom half), 1:00/2:08, 1:10/1:57,
  1:14/1:54, 1:38/1:30, 1:44/1:24, 1:50/1:18, 1:54/1:14, 2:02/1:05,
  2:28/0:40 (worst v1: whole frame = kart), 2:58/0:10.
- Frequency: present in roughly 1 in 4–5 sampled 2s frames in both matches —
  this is the dominant visual state, not a rare clip.

## BUG-02 — Kart disappears / camera in void (solid grey or teal, HUD only) — S1
Actual: 3D world gone, flat colour + HUD; player blind. Expected: kart+arena always rendered.
- v2 0:48 / 2:15 grey void (only HP bar sliver).
- v2 1:02 / 2:02 grey void, floating "-11 HP · PIXEL" text.
- v2 2:14/0:51, 2:18/0:47, 2:19/0:46, 2:20/0:45 teal void (Beast window, BUG-05).
- v2 2:21 / 0:44 black/under-map void, road strip at top only.
No full-void sample in v1, but v1 2:58/0:10 is near-equivalent (wall top + driver bottom).

## BUG-03 — Camera clips/occluded by pillars, flyover, walls, signs — S1
Actual: camera goes behind/inside arena geometry; pillar/flyover deck fills
frame, kart hidden or sliver. Expected: camera collision / fade occluders / pull-in.
- v1 0:48/2:20 pillar hides left half; 1:16/1:52 yellow wing/wheel of another
  kart fills right half; 2:12/0:56 ramp wall; 2:58/0:10 ramp wall across top.
- v2 0:20/2:44, 0:54/2:11, 1:10/1:54, 1:50/1:14, 2:37/0:28, 2:38/0:27,
  2:58/0:07 (pillar centre-frame, kart gone behind it), 3:00/0:05 (between pillars).
- v2 0:46/2:18 "FROST KING" sign deck occludes top; v1 0:44/2:24 under-flyover
  dark ceiling across top third. Flyover decks cut across frame in most
  underpass samples (v1 0:34–0:48, v2 0:50–0:58, 1:10–1:16).

## BUG-04 — Foreground props/enemies occlude kart (gift boxes, cones, wheels, arms) — S2
Actual: gift box / cone / bot wheel / orange arm at camera plane fills 30–70%
frame. Expected: props never between camera and kart at that scale; near-plane fade.
- v1 0:20/2:48, 1:04/2:04 gift box huge centre; 1:34/1:34 cyan bot wheel left;
  2:22/0:46, 2:30/0:37 gift/bot right edge.
- v2 0:24/2:40 cone huge; 0:42/2:22 bomb/eye sphere fills frame; 1:38/1:26 and
  2:29/0:36 gift box fully hides kart; 1:42/1:22 orange gift-handle fills frame;
  2:23/0:42, 2:34/0:31 orange arm/cone fills side/bottom.

## BUG-05 — BEAST RIDER activation breaks camera/world for ~10s — S1 (worst sequence)
v2, 1s samples (`v2-beast-120-160-1fps.jpg`), timer 0:53→0:40:
| Video | Timer | Actual |
|---|---|---|
| 2:12 | 0:53 | camera inside kart, ring huge at top |
| 2:13 | 0:52 | ring close-up, kart barely readable |
| 2:14 | 0:51 | **teal void, kart gone** |
| 2:15 | 0:50 | only ring arc + diagonal road (camera under/inside) |
| 2:16 | 0:49 | inside purple kart, frame filled |
| 2:17 | 0:48 | "BEAST RIDER! 10s" banner over black interior + red blob |
| 2:18–2:20 | 0:47–0:45 | **teal void ×3 consecutive seconds** |
| 2:21 | 0:44 | black void / under map |
| 2:22 | 0:43 | beast front at camera plane, ring at bottom |
| 2:23 | 0:42 | orange arm fills right side |
| 2:24 | 0:41 | inside beast: brown ring top, two red blobs, teal |
| 2:25 | 0:40 | side clip: ring+driver huge left, black box |
| 2:26 | 0:39 | first normal rear view again |
≈12 of 14 seconds unusable, spanning exactly the 10s Beast duration — the
power-up makes the player blind for its whole window. Expected: beast form
visible from normal chase cam. Related earlier form-flips: gold/black beast-like
kart appears/disappears between samples at v2 0:06/2:59, 0:12/2:52, 0:44/2:20,
1:00/2:04, 1:04/2:00 alternating with purple kart — form state is not readable.

## BUG-06 — Jitter / shake / instant camera-or-kart redirect (teleport-like cuts) — S1/S2
Actual: view orientation flips front↔side↔rear between 2s samples throughout
(e.g. v1 0:54 front → 0:56 rear → 1:00 front-inside; v2 0:08 front → 0:10 side →
0:12 front). Scene-cut detector (`scene>0.45`, i.e. >45% frame change in one
frame — far beyond normal driving): **v1: 63 hits; v2: 183 hits.**
Clusters (video s): v1 46.5, 58.8–62.9, 70.2, 72.0, 74.4, 76.7–78.3, 83.8,
103.1, 106.1, 111.3, 126.1–127.4, 132.1, 139.8–142.7, 178.7–179.1, 182.0–182.4;
v2 near-continuous 23.4–43.3, 50.6, 59.4–59.9, 68.1, 78.6, 88.6, 132.3–145.1
(Beast), 156.7, 159.9, 162.2–162.8, 167.2–171.8, 177.6, 182.5–183.6, 185.2.
Caveat: detector also fires on flashes/banners, but density (v2 ≈ 1 hit/sec of
match) + orientation flips in stills confirm real camera/kart snapping, not
just effects. Expected: smooth damped chase cam; kart heading changes only via steering.

## BUG-07 — FPS unstable 12–61, uncapped — S2
HUD FPS (top-right, crops): v1 @video 0:10/0:30/1:00/1:30/2:00/2:30/2:50/3:00 =
**12, 44, 24, 26, 57, 60, 23, 61 FPS**. v2 same offsets ≈ **30, 50, 51, 25,
57, 36, 50, 24 FPS** (first digit blurred on 2 samples). Swings of 35+ FPS
between samples, lows of 12–26 FPS in combat, and 61 FPS shows no 60 cap.
Expected: stable frame pacing (cap + quality scaling); dips correlate with
jitter feel (BUG-06). Note recording itself is ~49.5fps avg (9371 frames/189s).

## BUG-08 — Driver too small / proportions vs kart; kart reads flat & driverless from rear — S3
Actual: in side views (v1 0:10/2:57, 0:16/2:52, 1:32/1:36; v2 0:14/2:50,
1:52/1:12, 1:58/1:06, 2:36/0:29) driver is a tiny head/torso on a long flat
purple slab; rear views (majority) show no driver at all — just seat-back.
Front views driver suddenly huge. Expected: consistent driver scale, visible
from chase cam (that's the character the player identifies with).

## BUG-09 — Steering buttons split across screen — S2 (controls)
Actual (every gameplay frame): left-arrow at extreme bottom-left (~2% width,
above BRAKE), right-arrow at ~78% width mid-height above TURBO/weapon cluster.
Thumbs must cover opposite corners; right steer sits inside the weapon-button
cluster (friendly-fire taps). Expected: left+right adjacent under one thumb
(or both bottom corners at same height). BRAKE bottom-left / TURBO bottom-right
is fine; steering asymmetry is the bug.

## BUG-10 — Gift/comeback message spam — S3
Actual: green 2-line banner across top-centre in the majority of 2s samples
from mid-match on, often consecutive samples (v1 1:40–1:58 four of five;
2:02–2:08, 2:16–2:24; v2 1:46–2:04, 2:28–2:34). Text is long ("Comeback Gift
Lv3 (best gifts, most ammo): Energy Shield blocks 35 damage (5s shield) —
Rapid Blaster x35 kept!") and repeats near-identically. It also renders **on
the RESULTS screen**: v1 ≈3:08 gift banner over RESULTS; v2 3:06 "Out of
ammo — grab the next gift box!" over RESULTS title. Expected: short toast,
queued/coalesced, cleared at match end.

## BUG-11 — Map congestion: gift boxes + bots block lanes — S3
Actual: clusters of black/orange gift boxes and karts choke ramps/underpasses
(v1 0:18/2:50, 2:24/0:44, 2:26/0:41; v2 1:24/1:40 yellow bot overlapping
player, 2:39/0:26). Combined with BUG-04, player frequently cannot see or
pass. Bots also overlap/interpenetrate player kart (v2 1:24, v1 1:34 cyan wheel).

## BUG-12 — Bot damage/health & balance: player 0 KO both matches, bots LV5–14 vs Player LV2 — S2
Results (enlarged crops):
- v1 RESULTS ≈3:12: **6th, Player 0 KO, 42 DMG, 0 deaths, LV2.** Bots:
  VORTEX 3KO/440DMG/LV14, TURBO 2/549/LV7, BLAZE 1/557/LV10, PIXEL 0/230/LV5,
  DASH 0/157/LV12.
- v2 RESULTS ≈3:06: **6th, Player 0 KO, 352 DMG, 0 deaths, LV2.** Bots:
  VORTEX 2/654/LV14, DASH 2/398/LV12, PIXEL 1/326/LV5, TURBO 1/253/LV7,
  BLAZE 1/248/LV10.
Player never dies (0 deaths, HP repeatedly 100 / "HP MAX, gift wasted" v2
2:00/1:05, shield-blocked popups v2 0:18, 2:42, 3:00) yet deals 42 DMG in a
whole v1 match vs bots' 157–557. Leaderboard KO: player 0 from start to end in
both; position falls 1st→6th by ~1:30 timer (v1) / 2nd→6th by 0:36 (v2) and
never recovers despite constant Lv3 comeback gifts. Reads as: player damage
output/aim ineffective (likely compounded by BUG-01/06/09 — can't see/steer/
aim), bots farming each other, comeback gifts not converting. Expected: new
player can score ≥1 KO; bot levels/damage closer to player.

## BUG-13 — HUD clutter / readability — S3
Leaderboard (6 rows) + position + timer + leader banner + gift banner + FPS +
3 top-right buttons + weapon cluster + BRAKE/TURBO/steer occupy all four edges;
centre-top banners stack 3 deep (timer+leader+gift, see HUD crops). "LEADER
X — KO them +40 coin" banner is permanent. FPS counter + "1 TOPT 23m"-style
labels are debug-looking. Expected: declutter, hide FPS in release, transient leader banner.

## BUG-14 — Minor: countdown/loading & end flow — S4
Camera already inside kart during countdown (BUG-01 at 0:02). v1 menu shows
"Sign in with Google" + PLAY + arena tabs fine; phone notification shade at
v1 3:23+ is recorder's, not a game bug. Results podium icons are flat kart
silhouettes not matching in-game karts (polish only).

---

## Counts
- Bug classes: **14** (BUG-01…14) + duplicate-video finding (BUG-00).
- S1: 4 classes (01 camera-in-kart, 02 void, 03 geometry occlusion, 05 Beast)
  — with 06 jitter S1/S2. S2: 04, 07, 09, 12. S3: 08, 10, 11, 13. S4: 00, 14.
- Hard instances sampled: void frames 7 (all v2); Beast-blind ≈12s continuous;
  scene-cut hits v1 63 / v2 183; FPS range 12–61; gift banner in >50% of
  mid/late 2s samples; results 6th/0KO in 2 of 2 distinct matches.
- Worst timestamps: **v2 2:14–2:25 (timer 0:51–0:40) Beast void** ·
  v2 1:02/2:02 & 0:48/2:15 grey void · v1 2:28/0:40 & v2 2:16/0:49 camera-in-kart ·
  v2 0:42/2:22 sphere fills frame · v1 1:16/1:52 other-kart clip.
- Fix order implied by evidence: camera collision+distance floor (01/02/03/05)
  → camera smoothing/redirect (06) → FPS pacing (07) → steering layout (09)
  → damage/aim + bot balance (12) → banner/HUD (10/13).
