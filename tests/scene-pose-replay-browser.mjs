// Replay real game fighter/bone transforms and camera in the live scene, without claiming full-scene coverage.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage({viewport:{width:640,height:360}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176',{timeout:120000});await page.waitForFunction(()=>document.querySelector('#loading')?.hidden===true,null,{timeout:240000});
 const data=await page.evaluate(async()=>{
  const f=window.__fl;f.CAPTURE.hold=true;f.pickFaction('h');f.enterCity();document.querySelector('#command').hidden=true;document.querySelector('#intro').hidden=true;document.body.classList.remove('incmd');for(let i=0;i<15;i++)f.update(.05);
  const {ScenePoseReplay}=await import('/src/share/scene-pose-replay.ts');const rig=f.player.rig.root;let bone;rig.traverse(o=>{if(!bone&&o.isBone)bone=o;});if(!bone)bone=rig.children[0];
  const r=new ScenePoseReplay(f.camera), x=rig.position.x, bx=bone.position.x,cx=f.camera.position.x, oldFov=f.camera.fov;
  const first=r.capture(0,[rig]);rig.position.x=x+4;bone.position.x=bx+2;f.camera.position.x=cx+6;f.camera.fov=50;const second=r.capture(.2,[rig]);
  const final={rig:rig.position.x,bone:bone.position.x,camera:f.camera.position.x,fov:f.camera.fov};r.begin();r.apply([first,second],.1);const middle={rig:rig.position.x,bone:bone.position.x,camera:f.camera.position.x,fov:f.camera.fov};r.end();const restored={rig:rig.position.x,bone:bone.position.x,camera:f.camera.position.x,fov:f.camera.fov};
  const r2=new ScenePoseReplay(f.camera);r2.capture(0,[rig]);const tmp=new f.T.Group();f.scene.add(tmp);const parent=rig.parent;tmp.add(rig);let topologyRejected=false;try{r2.begin()}catch{topologyRejected=true}parent.add(rig);f.scene.remove(tmp);
  rig.position.x=x;bone.position.x=bx;f.camera.position.x=cx;f.camera.fov=oldFov;f.camera.updateProjectionMatrix();return {x,bx,cx,oldFov,middle,final,restored,topologyRejected,nodes:Object.keys(first.actors).length};
 });
 assert.ok(Math.abs(data.middle.rig-(data.x+2))<1e-8);assert.ok(Math.abs(data.middle.bone-(data.bx+1))<1e-8);assert.ok(Math.abs(data.middle.camera-(data.cx+3))<1e-8);assert.equal(data.middle.fov,(data.oldFov+50)/2);assert.deepEqual(data.restored,data.final);assert.equal(data.topologyRejected,true);assert.ok(data.nodes>2);assert.deepEqual(errors,[]);console.log('Real game actor and camera pose replay:',JSON.stringify(data));
}finally{await browser.close();}
