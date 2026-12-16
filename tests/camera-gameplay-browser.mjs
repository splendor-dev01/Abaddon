// Solo-authority integration with genuine browser input. Steps the real update loop deterministically
// because the software renderer is too slow for a real-time frame-rate assertion.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const base = process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5176';
const browser = await chromium.launch({ executablePath: process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(), args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({viewport:{width:800,height:450}});
  const errors=[]; page.on('pageerror', e=>errors.push(e.message));
  await page.goto(base, {timeout:120000});
  await page.waitForFunction(() => document.getElementById('loading')?.hidden === true, null, {timeout:240000});
  await page.evaluate(() => { const f=window.__fl; f.CAPTURE.hold=true; f.pickFaction('h'); f.enterCity(); document.querySelector('#command').hidden=true; document.querySelector('#intro').hidden=true; document.body.classList.remove('incmd'); for(let i=0;i<20;i++) f.update(.05); });
  const initial=await page.evaluate(() => {const f=window.__fl; return {mode:f.S.mode,kind:f.CW.link?.kind,kit:f.CW.v?.players[f.CW.link?.me]?.kit,gun:f.GUN_IN.firearm,fov:f.camera.fov};});
  assert.equal(initial.mode,'play'); assert.equal(initial.kind,'local'); assert.equal(initial.gun,true,JSON.stringify(initial));
  // Lock pointer via a real click, then aim with an actual right-button hold.
  await page.mouse.click(400,220);
  await page.waitForFunction(() => !!document.pointerLockElement, null, {timeout:10000});
  await page.waitForFunction(async () => (await import('/src/ui/input.ts')).locked, null, {timeout:10000});
  await page.mouse.down({button:'right'});
  const aimed=await page.evaluate(async () => { const f=window.__fl; for(let i=0;i<30;i++) f.update(.05); const {MOVE_MUL}=await import('/src/combat/gunInput.ts'); return {ads:f.GUN_IN.ads,fov:f.camera.fov,move:MOVE_MUL.v,dist:f.cam.dist,yaw:f.cam.yaw}; });
  assert.equal(aimed.ads,true); assert.ok(aimed.fov<initial.fov*.85,JSON.stringify({initial,aimed}));
  await page.keyboard.down('ArrowLeft');
  await page.evaluate(()=>{for(let i=0;i<5;i++) window.__fl.update(.05);});
  await page.keyboard.up('ArrowLeft');
  const rotated=await page.evaluate(()=>window.__fl.cam.yaw);
  assert.ok(rotated>aimed.yaw);
  const p0=await page.evaluate(()=>({x:window.__fl.player.x,z:window.__fl.player.z}));
  await page.keyboard.down('KeyW');
  await page.evaluate(()=>{for(let i=0;i<12;i++) window.__fl.update(.05);});
  await page.keyboard.up('KeyW');
  const p1=await page.evaluate(()=>({x:window.__fl.player.x,z:window.__fl.player.z}));
  assert.ok(Math.hypot(p1.x-p0.x,p1.z-p0.z)>.05,JSON.stringify({p0,p1}));
  await page.evaluate(()=>window.__fl.render());
  await page.mouse.wheel(0,400);
  const changed=await page.evaluate(()=>window.__fl.cam.dist);
  assert.ok(changed>aimed.dist,JSON.stringify({changed,aimed}));
  await page.mouse.up({button:'right'});
  const released=await page.evaluate(async () => {const f=window.__fl; for(let i=0;i<45;i++) f.update(.05); const {MOVE_MUL}=await import('/src/combat/gunInput.ts'); return {ads:f.GUN_IN.ads,fov:f.camera.fov,move:MOVE_MUL.v,dist:f.cam.dist};});
  assert.equal(released.ads,false); assert.ok(Math.abs(released.fov-initial.fov)<.1); assert.equal(released.dist,changed); assert.ok(aimed.move<released.move*.6);
  // Shooting runs through the local authority, not a mock.
  const before=await page.evaluate(()=>{const f=window.__fl,k=f.CW.v.players[f.CW.link.me].kit; return {id:k.w[k.sel],mag:k.ammo[k.w[k.sel]].m};});
  await page.keyboard.press('KeyJ');
  await page.evaluate(()=>{for(let i=0;i<4;i++) window.__fl.update(.05);});
  const after=await page.evaluate(()=>{const f=window.__fl,k=f.CW.v.players[f.CW.link.me].kit; return k.ammo[k.w[k.sel]].m;});
  assert.equal(after,before.mag-1,JSON.stringify({before,after}));
  await page.keyboard.press('Digit4');
  await page.evaluate(()=>{for(let i=0;i<30;i++) window.__fl.update(.05);});
  const holstered=await page.evaluate(()=>({gun:window.__fl.GUN_IN.firearm,fov:window.__fl.camera.fov}));
  assert.equal(holstered.gun,false); assert.ok(Math.abs(holstered.fov-initial.fov)<.1);
  assert.deepEqual(errors,[]);
  console.log('Desktop real-input solo gameplay:',JSON.stringify({initial:{kind:initial.kind,gun:initial.gun,fov:initial.fov},aimed,movement:Math.hypot(p1.x-p0.x,p1.z-p0.z),changed,released,before,after,holstered}));
} finally {await browser.close();}
