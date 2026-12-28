const {chromium}=require('playwright-core');
(async()=>{const b=await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',args:['--no-sandbox']});
const p=await b.newPage({viewport:{width:360,height:740},deviceScaleFactor:2});
await p.goto('file:///tmp/leaderboard-demo.html');await p.waitForTimeout(400);
await p.screenshot({path:process.env.HOME+'/workspace/your_files/leaderboard-demo.png'});await b.close();})();
