// Integrated offline practice; this does not claim server verification or rewards.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';import binary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await binary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:640,height:480}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.log('BROWSER:',m.text());});
 await page.goto(process.env.ABADDON_BASE_URL||'http://127.0.0.1:5201/?overwatchFull=1',{timeout:120000});
 await page.waitForFunction(()=>document.querySelector('#loading')?.hidden===true,null,{timeout:240000});
 await page.locator('#skip').click();await page.evaluate(()=>window.__fl.pickFaction('h'));await page.locator('#mSolo').click();await page.locator('.ops [data-action=briefing]').waitFor({state:'visible',timeout:120000});await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/campaign-selection.png',timeout:60000});await page.locator('[data-action=briefing]').click();await page.locator('.ops [data-action=practice]').waitFor({state:'visible',timeout:120000});await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/mission-briefing.png',timeout:60000});await page.locator('[data-action=practice]').click();
 await page.locator('.mission-practice [data-action=begin]').waitFor({timeout:180000});await page.locator('.mission-practice [data-action=begin]').click();
 const snap=()=>page.evaluate(()=>JSON.parse(document.querySelector('.mission-practice')?.dataset.practiceState || 'null'));
 let p=await snap();console.log('spawn',p);assert.ok(p);await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/desktop-rooftop-current.png',timeout:60000});
 await page.waitForFunction(()=>!!document.querySelector('.mission-practice')?.dataset.renderMetrics,null,{timeout:30000});console.log('Software-rendered sample',await page.locator('.mission-practice').getAttribute('data-render-metrics'));
 // Walk diagonally towards the terminal. Poll position, not time, to account for software rendering.
 await page.keyboard.down('KeyW');await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).z < -2.3,null,{timeout:180000});await page.keyboard.up('KeyW');
 await page.keyboard.down('KeyD');await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).x > -1.1,null,{timeout:180000});await page.keyboard.up('KeyD');
 await page.keyboard.down('KeyW');await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).z < -4.5,null,{timeout:180000});await page.keyboard.up('KeyW');
 p=await snap();console.log('terminal',p);await page.keyboard.press('KeyE');await page.waitForFunction(()=>!!JSON.parse(document.querySelector('.mission-practice')?.dataset.practiceState||'null').counts.intel,null,{timeout:30000});
 await page.keyboard.down('KeyD');await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).x > 3,null,{timeout:180000});await page.keyboard.up('KeyD');
 // Actual desktop right-button look and aim; adjust from the rendered witness projection.
 await page.mouse.move(320,240);await page.mouse.down({button:'right'});let mx=320,my=240;
 for(let i=0;i<120;i++){const v=await snap();if(v.counts.identify)break;const dx=Math.max(-40,Math.min(40,v.projected.x*35)),dy=Math.max(-22,Math.min(22,-v.projected.y*20));if(Math.abs(v.projected.x)<.012&&Math.abs(v.projected.y)<.012){await page.waitForTimeout(1000);continue;}mx=Math.max(100,Math.min(540,mx+dx));my=Math.max(100,Math.min(380,my+dy));await page.mouse.move(mx,my);await page.waitForTimeout(400);}
 p=await snap();if(!p.counts.identify){console.log('desktop aim failure',p);await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/desktop-aim-debug.png',timeout:60000});}assert.ok(p.counts.identify,'desktop aim must identify witness');
 p=await snap();console.log('identified',p);await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/desktop-aim-current.png',timeout:60000});
 await page.keyboard.press('KeyJ');await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).counts.resolve,null,{timeout:60000});await page.mouse.up({button:'right'});
 // Restore north-facing movement and walk to the marked extraction zone.
 await page.keyboard.down('ArrowLeft');await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).yaw>=0,null,{timeout:180000});await page.keyboard.up('ArrowLeft');
 await page.keyboard.down('KeyD');await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).x>7,null,{timeout:180000});await page.keyboard.up('KeyD');
 await page.keyboard.down('KeyS');await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).z> -3.5,null,{timeout:180000});await page.keyboard.up('KeyS');
 p=await snap();console.log('extraction',p);await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/desktop-extraction-current.png',timeout:60000});await page.keyboard.press('KeyE');await page.locator('.mp-panel h1').filter({hasText:'EXTRACTION'}).waitFor({timeout:30000});await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/desktop-results-current.png',timeout:60000});await page.locator('[data-action=return]').click();assert.equal(await page.locator('.ops').isVisible(),true);assert.deepEqual(errors,[]);console.log('Offline practice playthrough passed (no server authority).');
}finally{await browser.close();}
