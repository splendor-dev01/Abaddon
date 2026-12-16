// Full real-time game loop smoke in software Chromium; not a hardware performance benchmark.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:640,height:360}});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5176',{timeout:120000});
  await page.waitForFunction(()=>document.getElementById('loading')?.hidden===true,null,{timeout:240000});
  await page.evaluate(()=>{const f=window.__fl;f.pickFaction('h');f.enterCity();document.querySelector('#command').hidden=true;document.querySelector('#intro').hidden=true;document.body.classList.remove('incmd');});
  await page.waitForFunction(()=>window.__fl.CW.link && window.__fl.GUN_IN.firearm,null,{timeout:120000});
  const before=await page.evaluate(()=>({t:window.__fl.S.time,x:window.__fl.player.x,z:window.__fl.player.z,frame:window.__fl.renderer.info.render.frame,kind:window.__fl.CW.link.kind}));
  await page.waitForFunction(t=>window.__fl.S.time>t+.05,before.t,{timeout:120000,polling:1000});
  const after=await page.evaluate(()=>({t:window.__fl.S.time,frame:window.__fl.renderer.info.render.frame,lost:window.__fl.renderer.getContext().isContextLost(),fov:window.__fl.camera.fov,kind:window.__fl.CW.link.kind}));
  assert.equal(after.kind,'local'); assert.equal(after.lost,false); assert.ok(after.t>before.t+.05,JSON.stringify({before,after}));
  assert.ok(after.frame>before.frame,JSON.stringify({before,after}));
  assert.deepEqual(errors,[]); console.log('Real-time game-loop browser smoke:',JSON.stringify({before,after}));
} finally {await browser.close();}
