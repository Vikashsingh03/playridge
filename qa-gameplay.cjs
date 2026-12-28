const { chromium } = require('playwright-core');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  await p.goto('http://localhost:3107/games/kart-smash', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__kartSmash, null, { timeout: 30000 });
  await sleep(2500);
  await p.evaluate(() => window.__kartSmash.start());
  await sleep(4200); // countdown
  const st = () => p.evaluate(() => window.__kartSmash.state());
  console.log('match start', JSON.stringify(await st()).slice(0, 300));

  // --- inventory rules (deterministic via dev give hook, same giveLoot path as gifts) ---
  const give = (k) => p.evaluate((kind) => window.__kartSmash.give(kind), k);
  console.log('give rocket   ', JSON.stringify(await give('rocket')));       // equip x5
  console.log('give rocket   ', JSON.stringify(await give('rocket')));       // stack -> 10
  console.log('give mine     ', JSON.stringify(await give('mine')));         // reserve x4, rocket kept
  console.log('give mine     ', JSON.stringify(await give('mine')));         // reserve stack -> 8
  console.log('give mg       ', JSON.stringify(await give('mg')));           // slots full -> convert
  console.log('give shield   ', JSON.stringify(await give('shield')));       // utility, no overwrite
  await sleep(400);
  await p.screenshot({ path: '/tmp/kart-hud-reserve.png' });
  // swap with Q
  await p.keyboard.press('q'); await sleep(500);
  let s = await st(); console.log('after Q swap  weapon', s.myWeapon, s.myAmmo, 'reserve', s.myReserve, s.myReserveAmmo);
  await p.screenshot({ path: '/tmp/kart-hud-swapped.png' });
  // tap reserve button back
  const rb = await p.$('.ks-reserve-btn'); console.log('reserve btn visible', !!rb, rb ? await rb.innerText() : '');
  if (rb) { await rb.dispatchEvent('pointerdown'); await sleep(120); await rb.dispatchEvent('pointerup'); await sleep(500); }
  s = await st(); console.log('after tap swap weapon', s.myWeapon, s.myAmmo, 'reserve', s.myReserve, s.myReserveAmmo);

  // --- bomb timing: place, give bomb as current via swap path, fire at bot ahead ---
  await p.evaluate(() => { window.__kartSmash.place(0, 600, -Math.PI / 2, 0); });
  // ensure bomb is current: swap until mine
  s = await st(); if (s.myWeapon !== 'mine') { await p.keyboard.press('q'); await sleep(400); }
  s = await st(); console.log('bomb current?', s.myWeapon, s.myAmmo);
  const before = s.karts.map(k => k.hp);
  const t0 = Date.now(); let hitAt = -1, hitInfo = null;
  await p.keyboard.down(' ');
  for (let i = 0; i < 40; i++) {
    await sleep(50);
    const cur = await st();
    const dropped = cur.karts.map((k, idx) => before[idx] - k.hp).findIndex(d => d > 0);
    if (dropped >= 0 && hitAt < 0) { hitAt = Date.now() - t0; hitInfo = { kart: dropped, dmg: before[dropped] - cur.karts[dropped].hp }; break; }
  }
  await p.keyboard.up(' ');
  console.log('bomb first damage after ms:', hitAt, JSON.stringify(hitInfo));
  await p.screenshot({ path: '/tmp/kart-bomb.png' });

  // --- real gift pickup while stocked ---
  s = await st(); console.log('pre-gift', s.myWeapon, s.myAmmo, s.myReserve, s.myReserveAmmo);
  await p.evaluate(() => window.__kartSmash.testGift());
  await sleep(900);
  s = await st(); console.log('post-gift', s.myWeapon, s.myAmmo, s.myReserve, s.myReserveAmmo);
  const toast = await p.evaluate(() => document.querySelector('.ks-toast')?.textContent || '');
  console.log('toast:', toast);

  // --- play vs bots ~35s: drive + fire, watch ammo economy ---
  await p.keyboard.down('w');
  let shots = 0, prevAmmo = (await st()).myAmmo;
  for (let i = 0; i < 35; i++) {
    if (i % 3 === 0) await p.keyboard.down('a'); else await p.keyboard.up('a');
    if (i % 2 === 0) await p.keyboard.down(' '); else await p.keyboard.up(' ');
    if (i % 9 === 4) await p.evaluate(() => window.__kartSmash.testGift()); // keep looting like a player
    await sleep(1000);
    const cur = await st();
    if (i % 7 === 6) console.log(`t+${i + 1}s hp`, cur.karts[cur.myIdx].hp, 'weapon', cur.myWeapon, cur.myAmmo, 'reserve', cur.myReserve, cur.myReserveAmmo, 'kills', cur.karts.map(k => k.kills).join('/'), 'fps', cur.fps);
  }
  await p.keyboard.up('w'); await p.keyboard.up(' '); await p.keyboard.up('a');
  s = await st();
  console.log('after 35s play: timeLeft', s.timeLeft, 'board', s.karts.map(k => `${k.name}:${k.kills}KO/${k.deaths}D hp${k.hp}`).join(' '));
  await p.screenshot({ path: '/tmp/kart-match.png' });
  // fast-forward to finish
  await p.evaluate(() => window.__kartSmash.setTime(1));
  await sleep(2500);
  s = await st(); console.log('final phase', s.phase, 'screen', s.screen);
  await p.screenshot({ path: '/tmp/kart-result.png' });
  await b.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
