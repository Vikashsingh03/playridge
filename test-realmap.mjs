import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: process.env.CHROME, args:['--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport:{width:1280,height:720} });
const errs=[]; page.on('pageerror',e=>errs.push(String(e)));
await page.goto('http://localhost:3100/games/kart-smash',{waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>window.__kartSmash,{timeout:60000});
await page.waitForTimeout(2000);
await page.evaluate(()=>window.__kartSmash.start());
let st;
for(let i=0;i<40;i++){ await page.waitForTimeout(2000); st=await page.evaluate(()=>window.__kartSmash.state()); if(st.phase==='race') break; }
console.log('phase',st.phase,'pickups',st.pickupsActive,'ping',st.ping,'fps',st.fps);
const p0={x:st.karts[st.myIdx].x,z:st.karts[st.myIdx].z};
await page.keyboard.down('w'); await page.waitForTimeout(6000); await page.keyboard.up('w');
st=await page.evaluate(()=>window.__kartSmash.state());
console.log('drove',p0,'->',{x:st.karts[st.myIdx].x,z:st.karts[st.myIdx].z});
await page.evaluate(()=>window.__kartSmash.testGift());
for(let i=0;i<15;i++){ await page.waitForTimeout(1000); st=await page.evaluate(()=>window.__kartSmash.state()); if(st.myWeapon!=='none') break; }
console.log('gift weapon',st.myWeapon,'ammo',st.myAmmo,'pickups',st.pickupsActive);
await page.screenshot({path:'/home/hatch/workspace/your_files/kart-v38-realmap-game.png'});
const before=st.pickupsActive;
for(let i=0;i<30;i++){ await page.waitForTimeout(2000); st=await page.evaluate(()=>window.__kartSmash.state()); if(st.pickupsActive>before) break; }
console.log('gift respawn generate: pickups',before,'->',st.pickupsActive,'ping',st.ping);
await page.evaluate(()=>window.__kartSmash.topView('snow'));
await page.waitForTimeout(1500);
await page.screenshot({path:'/home/hatch/workspace/your_files/kart-v38-realmap-topview.png'});
console.log('errors',errs);
await browser.close();
