// Synthetic scene validates real UHD rendering, fixed video timestamps and renderer restoration; not full game coverage.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage(); await page.goto((process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176')+'/privacy.html');
 const result=await page.evaluate(async()=>{
  const T=await import('/node_modules/three/build/three.module.js');
  const {ScenePoseReplay}=await import('/src/share/scene-pose-replay.ts');
  const {exportReplayUhd}=await import('/src/share/replay-export.ts');
  const canvas=document.createElement('canvas'),renderer=new T.WebGLRenderer({canvas,preserveDrawingBuffer:true});
  renderer.setPixelRatio(1);renderer.setSize(320,180,false);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1.2,.1,100);camera.position.z=4;
  const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xff5500}));scene.add(mesh);
  const replay=new ScenePoseReplay(camera),a=replay.capture(0,[mesh]);mesh.position.x=1;const b=replay.capture(1,[mesh]);
  const {sampleReplay}=await import('/src/share/replay-timeline.ts');
  const writes=[];let size=0,draws=[],resize=0;
  const output=await exportReplayUhd({renderer,camera,replay,sample:async t=>sampleReplay([a,b],t,2),render:t=>{draws.push([t,canvas.width,canvas.height,mesh.position.x]);renderer.render(scene,camera);},resizePostprocessing:()=>resize++,fps:2,frames:2,sink:new WritableStream({write(c){writes.push(c);size=Math.max(size,c.position+c.data.length);}})});
  const pixels=new Uint8Array(size);for(const c of writes)pixels.set(c.data,c.position);
  const v=document.createElement('video');v.src=URL.createObjectURL(new Blob([pixels],{type:output.mime}));await new Promise((resolve,reject)=>{v.onloadeddata=resolve;v.onerror=()=>reject(new Error('video decode failed'));});
  const decoded=[v.videoWidth,v.videoHeight,v.duration];URL.revokeObjectURL(v.src);
  const restored=[canvas.width,canvas.height,camera.aspect,mesh.position.x];
  let failed=false;try{await exportReplayUhd({renderer,camera,replay,sample:async()=>{throw Error('sample failed');},render:()=>{},fps:1,frames:1,sink:new WritableStream()});}catch{failed=true;}
  const restoredAfterError=[canvas.width,canvas.height,camera.aspect,mesh.position.x];renderer.dispose();return {output,draws,decoded,restored,restoredAfterError,failed,resize};
 });
 assert.deepEqual(result.draws,[[0,3840,2160,0],[.5,3840,2160,.5]]);assert.deepEqual(result.decoded.slice(0,2),[3840,2160]);assert.ok(Math.abs(result.decoded[2]-1)<.1);assert.deepEqual(result.restored,[320,180,1.2,1]);assert.deepEqual(result.restoredAfterError,result.restored);assert.equal(result.failed,true);assert.equal(result.resize,2);console.log('Native UHD replay export (synthetic scene):',JSON.stringify(result));
}finally{await browser.close();}
