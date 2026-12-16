// Browser integration smoke: real game scene and input, with a controlled camera collision probe.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser = await chromium.launch({executablePath: process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(), args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:640,height:360}});
  const errors=[]; page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5177', {timeout:120000});
  await page.waitForFunction(() => document.getElementById('loading')?.hidden === true, null, {timeout:240000});
  await page.evaluate(() => { window.__fl.CAPTURE.hold = true; window.__fl.pickFaction('h'); window.__fl.enterCity(); document.querySelector('#command').hidden = true; });
  await page.waitForFunction(() => !!window.__fl.player?.rig?.human, null, {timeout:120000});
  const result = await page.evaluate(async () => {
    const {followCamera,camTarget,SHOULDER} = await import('/src/camera/follow.ts');
    const {AIM_VIEW,advanceAimView,resetAimView} = await import('/src/camera/aim-view.ts');
    const {CAMERA_PREF} = await import('/src/camera/preferences.ts');
    const {camera} = await import('/src/core/renderer.ts');
    const {cam} = await import('/src/core/state.ts');
    const {GUN_IN} = await import('/src/combat/gunInput.ts');
    const {lookBy} = await import('/src/ui/input.ts');
    const previousYaw=cam.yaw; lookBy(20,0); const look=cam.yaw-previousYaw;
    const dist=cam.dist; AIM_VIEW.requested=true; let fov=camera.fov;
    for(let i=0;i<60;i++) fov=advanceAimView(AIM_VIEW,fov,1/60);
    const aimed=fov; cam.dist=8; const preferred=cam.dist; AIM_VIEW.requested=false;
    for(let i=0;i<120;i++) fov=advanceAimView(AIM_VIEW,fov,1/60);
    const restored=fov; resetAimView(AIM_VIEW,fov); cam.dist=dist;
    camTarget.set(0,1.55,0); cam.yaw=Math.PI/2; cam.pitch=0.05; SHOULDER.cs=0; SHOULDER.side=0; cam.dist=5;
    followCamera(1/60,{x:0,y:0,z:0},{},(x,z,y)=>x>=2 && x<=2.3);
    const wallX=camera.position.x;
    document.querySelector('#sLeftShoulder').checked=true;
    document.querySelector('#sLeftShoulder').dispatchEvent(new Event('change',{bubbles:true}));
    document.querySelector('#sReduceShake').checked=true;
    document.querySelector('#sReduceShake').dispatchEvent(new Event('change',{bubbles:true}));
    const prefs=[CAMERA_PREF.leftShoulder,CAMERA_PREF.reduceShake,localStorage.getItem('abaddon-camera-left')];
    GUN_IN.ads=true; GUN_IN.fire=true; window.dispatchEvent(new Event('blur'));
    const blur=[GUN_IN.ads,GUN_IN.fire];
    return {look,aimed,restored,preferred,wallX,prefs,blur};
  });
  assert.ok(result.look < -0.1); assert.ok(result.aimed < result.restored); assert.equal(result.preferred,8);
  assert.ok(result.wallX < 1.86 && result.wallX > 0, `wall camera ${result.wallX}`);
  assert.deepEqual(result.prefs,[true,true,'1']); assert.deepEqual(result.blur,[false,false]);
  assert.deepEqual(errors,[]); console.log('Browser camera integration:',JSON.stringify(result));
} finally { await browser.close(); }
