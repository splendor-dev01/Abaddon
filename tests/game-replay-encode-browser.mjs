// Prototype integration: replay the real game actor/camera into a fixed-timestep video at viewport resolution.
// This does not cover the entire scene, multiplayer, audio, or 4K game rendering.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:640,height:360}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176',{timeout:120000});await page.waitForFunction(()=>document.querySelector('#loading')?.hidden===true,null,{timeout:240000});
 const result=await page.evaluate(async()=>{
  const f=window.__fl;f.CAPTURE.hold=true;f.pickFaction('h');f.enterCity();document.querySelector('#command').hidden=true;document.querySelector('#intro').hidden=true;document.body.classList.remove('incmd');for(let i=0;i<15;i++)f.update(.05);
  const {ScenePoseReplay}=await import('/src/share/scene-pose-replay.ts'),{encodeOfflineVideo}=await import('/src/share/offline-video.ts');const rig=f.player.rig.root,r=new ScenePoseReplay(f.camera),x=rig.position.x;
  const a=r.capture(0,[rig]);rig.position.x=x+2;const b=r.capture(.2,[rig]);r.begin();const writes=[];let size=0,positions=[];const started=performance.now();let out;
  try {out=await encodeOfflineVideo({canvas:f.renderer.domElement,frames:2,fps:10,sink:new WritableStream({write(c){writes.push(c);size=Math.max(size,c.position+c.data.length);}}),render:async(t)=>{r.apply([a,b],t);positions.push(rig.position.x-x);f.render();}});}finally{r.end();}
  const elapsed=(performance.now()-started)/1000,buf=new Uint8Array(size);for(const c of writes)buf.set(c.data,c.position);const blob=new Blob([buf],{type:out.mime}),v=document.createElement('video');v.src=URL.createObjectURL(blob);await new Promise((ok,bad)=>{v.onloadeddata=ok;v.onerror=()=>bad(Error(v.error?.message));});const decoded={width:v.videoWidth,height:v.videoHeight,duration:v.duration};URL.revokeObjectURL(v.src);return {out,elapsed,positions,decoded,size,restored:rig.position.x-x};
 });
 assert.equal(result.out.frames,2);assert.ok(Math.abs(result.positions[0])<.01);assert.ok(Math.abs(result.positions[1]-1)<.01);assert.ok(result.elapsed>.2,JSON.stringify(result));assert.ok(Math.abs(result.decoded.duration-.2)<.05,JSON.stringify(result));assert.equal(result.restored,2);assert.ok(result.size>1000);assert.deepEqual(errors,[]);console.log('Actual game pose replay with fixed video timing:',JSON.stringify(result));
}finally{await browser.close();}
