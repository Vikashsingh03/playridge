const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args:['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs=[]; page.on('pageerror',e=>errs.push(String(e)));
  await page.goto('http://localhost:3100/games/ludo-ridge', { waitUntil:'networkidle' });
  await page.waitForTimeout(600);
  await page.screenshot({ path: process.env.HOME + '/workspace/your_files/ludo-mobile-menu.png' });
  // PLAY NOW -> gameplay 4p computer
  await page.click('.lr-playnow'); await page.waitForTimeout(900);
  await page.screenshot({ path: process.env.HOME + '/workspace/your_files/ludo-mobile-game.png' });
  console.log('ludo state', JSON.stringify(await page.evaluate(()=>window.__ludoRidge.state())));
  // back to menu, snakes setup + start
  await page.evaluate(()=>{ document.querySelector('.lr-topbar .lr-iconbtn').click(); });
  await page.waitForTimeout(400);
  await page.click('text=SNAKES'); await page.waitForTimeout(500);
  await page.screenshot({ path: process.env.HOME + '/workspace/your_files/ludo-snakes-setup.png' });
  await page.click('text=Start Race'); await page.waitForTimeout(900);
  await page.screenshot({ path: process.env.HOME + '/workspace/your_files/ludo-snakes-game.png' });
  console.log('snakes state', JSON.stringify(await page.evaluate(()=>window.__ludoRidge.snakes())));
  // snakes bot full game
  await page.evaluate(()=>window.__ludoRidge.startSnakesBots());
  let done=false;
  for(let i=0;i<120;i++){ await page.waitForTimeout(1000); const st=await page.evaluate(()=>window.__ludoRidge.snakes()); if(st && st.phase==='over'){ console.log('SNAKES BOTS DONE', JSON.stringify(st)); done=true; break; } }
  if(!done) console.log('SNAKES BOTS TIMEOUT', JSON.stringify(await page.evaluate(()=>window.__ludoRidge.snakes())));
  await page.waitForTimeout(600);
  await page.screenshot({ path: process.env.HOME + '/workspace/your_files/ludo-snakes-winner.png' });
  console.log('errors', errs);
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
