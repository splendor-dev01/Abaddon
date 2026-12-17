// Emulated touch end-to-end local practice. No authenticated progression is implied.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';import binary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await binary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.ABADDON_BASE_URL||'http://127.0.0.1:5201/?overwatchFull=1',{timeout:120000});await page.waitForFunction(()=>document.querySelector('#loading')?.hidden===true,null,{timeout:240000});
 await page.locator('#skip').tap();await page.evaluate(()=>window.__fl.pickFaction('h'));await page.locator('#mSolo').tap();await page.locator('[data-action=briefing]').tap();await page.locator('[data-action=practice]').tap();await page.locator('.mission-practice [data-action=begin]').waitFor({timeout:180000});await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/mobile-briefing.png',timeout:60000});await page.locator('.mission-practice [data-action=begin]').tap();
 await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/mobile-rooftop.png',timeout:60000});
 await page.locator('.mp-menu').tap();await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/mobile-settings.png',timeout:60000});const quality=page.locator('.mp-quality select');await quality.selectOption('low');const low=await page.evaluate(()=>({width:document.querySelector('#view').width,preset:document.querySelector('.mission-practice').dataset.graphicsPreset}));await quality.selectOption('balanced');const balanced=await page.evaluate(()=>document.querySelector('#view').width);assert.equal(low.preset,'low');assert.ok(balanced>low.width,'quality changes drawing buffer');await page.locator('[data-action=resume]').tap();
 const cdp=await page.context().newCDPSession(page),state=()=>page.evaluate(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState));
 const box=await page.locator('.mp-stick').boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2;
 async function walk(x,y,predicate,timeout=180000){await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx,y:cy,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:cx+x*35,y:cy+y*35,id:1}]});try{await page.waitForFunction(predicate,null,{timeout});}catch(e){console.log('walk failure',await state());throw e;}finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}}
 async function swipe(dx,dy){const x=450,y=225;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:2}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx,y:y+dy,id:2}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(350);}
 await walk(0,-1,()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).z< -2.3);
 await walk(1,0,()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).x> -1.1);
 await walk(0,-1,()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).z< -4.5);
 await page.locator('.mission-practice [data-action=interact]').tap();await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).counts.intel,null,{timeout:60000});
 await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/mobile-objective.png',timeout:60000});
 // Move clear of the terminal before sighting the distant witness.
 await walk(1,0,()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).x>3);
 await page.locator('.mission-practice [data-action=aim]').tap();await page.locator('.mission-practice [data-action=zoom]').tap();assert.equal(await page.locator('.mission-practice [data-action=zoom]').innerText(),'3×');
 // Actual canvas touch swipes, corrected using the projected witness position.
 for(let i=0;i<100;i++){
   let s=await state();if(s.counts.identify)break;
   let dx=Math.max(-45,Math.min(45,s.projected.x*35));let dy=Math.max(-25,Math.min(25,-s.projected.y*20));
   if(Math.abs(s.projected.x)<.035&&Math.abs(s.projected.y)<.035){await page.waitForTimeout(1500);continue;}
   await swipe(dx,dy);
 }
 let s=await state();console.log('mobile aim',s);assert.ok(s.counts.identify,'touch aim must identify the witness');
 await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/mobile-aim.png',timeout:60000});
 await page.locator('.mission-practice [data-action=fire]').tap();await page.waitForFunction(()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).counts.resolve,null,{timeout:60000});
 assert.equal(await page.locator('.mp-ammo').textContent(),'04');await page.locator('.mission-practice [data-action=aim]').tap();
 // Restore original heading using real swipes before returning along the clear roof corridor.
 for(let i=0;i<20;i++){s=await state();if(Math.abs(s.yaw)<.08)break;await swipe(s.yaw/0.0055,0);}
 await walk(1,0,()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).x> 7);
 await walk(0,1,()=>JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).z> -3.5);
 await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/mobile-extraction.png',timeout:60000});
 await page.locator('.mission-practice [data-action=interact]').tap();await page.locator('.mp-panel h1').filter({hasText:'EXTRACTION'}).waitFor({timeout:60000});await page.screenshot({path:'docs/solo-operations/OVERWATCH_FULL/mobile-results.png',timeout:60000});
 await page.locator('[data-action=replay]').tap();await page.waitForFunction(()=>Object.keys(JSON.parse(document.querySelector('.mission-practice').dataset.practiceState).counts).length===0,null,{timeout:60000});assert.equal(await page.locator('.mp-ammo').textContent(),'05');await page.locator('.mp-menu').tap();await page.locator('.mp-exit').tap();assert.equal(await page.locator('.ops').isVisible(),true);assert.deepEqual(errors,[]);console.log('Full emulated touch practice completed; no official progress.');
}finally{await browser.close();}
