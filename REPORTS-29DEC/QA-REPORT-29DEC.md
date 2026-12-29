# Kart Smash Ridge — QA Report (29 Dec 2026)

Independent QA agent reviewed the full diff (QA-REVIEW.md in this folder):
verdict was FAIL with 1 S1 — camera pull stopped on the wrong side of
obstructions. That was fixed (pull past lastHit+margin, raise when the
175u cap blocks), plus QA's S2 (steer overlap at 130% control size —
transform origins), bot over-nerf (fireP 0.42→0.62 numerator) and
comeback gate (0-KO human, rank ≥4th). Remaining QA notes are S3/S4 and
listed in BUG-REPORT-29DEC.md unresolved section.

## Verification run (this machine)
- `npx tsc --noEmit` — PASS (exit 0)
- `npm test` — 6/6 PASS (new tests/kart-physics.test.ts: cruise speed,
  no rail tunnelling at boost+kb speed, kb cap/decay travel <200u,
  kart-kart separation, bounce slide/rebound, bot/player turn ratio).
  Note: original ZIP referenced 5 test files that did not exist in it;
  test script now points at the real kart physics suite.
- `npm run build` — PASS (Next.js production build, all routes).
- Headless self-play (Playwright chromium, swiftshader): home + match
  at 640×360 and 1280×720, zero page errors. Steer boxes measured:
  640×360 steerL x12 y216 58px, steerR x78 (gap 8), drift x151,
  brake y292 — no overlaps. Screenshots qa-*.png in this folder.
  Kart visible against wall with raised camera (qa-small play2).
- ZIP integrity: `unzip -t` checked after packaging (see final report).

## Not verified (honest)
- Real phone FPS/smoothness/touch feel — no device here.
- Beast Rider camera in live play (code + math reviewed only).
- Online guest match end-to-end (sim is host-authoritative; no protocol
  change; guest camera/toast/HUD fixes are local).
- Balance/KO outcome over full matches on phone.
