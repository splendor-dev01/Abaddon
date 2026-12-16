// Touch emulation against the real solo-authority game and touch-control buttons.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser = await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const errors=[]; page.on('pageerror', e=>errors.push(e.message));
  await page.goto(process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5176',{timeout:120000});
  await page.waitForFunction(()=>document.getElementById('loading')?.hidden===true,null,{timeout:240000});
  await page.evaluate(()=>{const f=window.__fl; f.CAPTURE.hold=true; f.pickFaction('h'); f.enterCity(); document.querySelector('#command').hidden=true; document.querySelector('#intro').hidden=true; document.body.classList.remove('incmd'); for(let i=0;i<20;i++) f.update(.05);});
  const start=await page.evaluate(()=>({gun:window.__fl.GUN_IN.firearm,fov:window.__fl.camera.fov,kind:window.__fl.CW.link?.kind}));
  assert.equal(start.kind,'local'); assert.equal(start.gun,true);
  // A contextual nearby-business card may appear at spawn; dismiss it as a player would.
  const close=page.locator('#soloCard button[data-a="x"]');
  if (await close.isVisible()) await close.tap();
  const aim=page.locator('button[data-a="aim"]');
  assert.equal(await aim.isVisible(),true);
  await aim.tap();
  const on=await page.evaluate(()=>{const f=window.__fl; for(let i=0;i<30;i++) f.update(.05); return {ads:f.GUN_IN.ads,fov:f.camera.fov};});
  assert.equal(on.ads,true); assert.ok(on.fov<start.fov*.85);
  await aim.tap();
  const off=await page.evaluate(()=>{const f=window.__fl; for(let i=0;i<35;i++) f.update(.05); return {ads:f.GUN_IN.ads,fov:f.camera.fov};});
  assert.equal(off.ads,false); assert.ok(Math.abs(off.fov-start.fov)<.1);
  // The loadout request passes through the real authority and enters the existing scoped weapon mode.
  const load=await page.evaluate(()=>window.__fl.CW.link.send({t:'loadout',w:['bat','pistol','sniper'],a:[]}));
  assert.equal(load.ok,true,JSON.stringify(load));
  await page.evaluate(()=>{for(let i=0;i<20;i++) window.__fl.update(.05);});
  await aim.tap();
  const scope=await page.evaluate(()=>{const f=window.__fl; for(let i=0;i<35;i++) f.update(.05); return {ads:f.GUN_IN.ads,fov:f.camera.fov,scope:!document.querySelector('#scope').hidden};});
  assert.equal(scope.ads,true); assert.equal(scope.scope,true); assert.ok(scope.fov<start.fov*.34,JSON.stringify(scope));
  await aim.tap();
  const unscoped=await page.evaluate(()=>{const f=window.__fl; for(let i=0;i<35;i++) f.update(.05); return {scope:!document.querySelector('#scope').hidden,fov:f.camera.fov};});
  assert.equal(unscoped.scope,false); assert.ok(Math.abs(unscoped.fov-start.fov)<.1);
  assert.deepEqual(errors,[]);
  console.log('Touch emulation solo gameplay:', JSON.stringify({start,on,off,scope,unscoped}));
} finally {await browser.close();}
