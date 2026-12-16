// Instanced traffic-style matrices/colors and lights are captured as discrete state, not incorrectly paired across culling changes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox']});
try {
 const page=await browser.newPage();await page.goto((process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176')+'/privacy.html');
 const result=await page.evaluate(async()=>{
  const T=await import('/node_modules/three/build/three.module.js'),{ScenePoseReplay}=await import('/src/share/scene-pose-replay.ts');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,100),root=new T.Group();scene.add(root);const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),2),light=new T.PointLight(0xff0000,2);root.add(mesh,light);mesh.count=1;
  mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(1,0,0));mesh.setColorAt(0,new T.Color(1,0,0));
  const replay=new ScenePoseReplay(camera),first=replay.capture(0,[root]);mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(7,0,0));mesh.setColorAt(0,new T.Color(0,1,0));light.intensity=5;light.color.setRGB(0,1,0);const second=replay.capture(.2,[root]);
  const read=()=>{const matrix=new T.Matrix4(),color=new T.Color();mesh.getMatrixAt(0,matrix);mesh.getColorAt(0,color);return {x:matrix.elements[12],color:color.toArray(),intensity:light.intensity,light:light.color.toArray(),count:mesh.count};};
  const final=read();replay.begin();replay.apply([first,second],.1);const midpoint=read();replay.apply([first,second],.2);const end=read();replay.end();const restored=read();
  return {midpoint,end,restored,final};
 });
 assert.deepEqual(result.midpoint,{x:1,color:[1,0,0],intensity:2,light:[1,0,0],count:1});assert.deepEqual(result.end,{x:7,color:[0,1,0],intensity:5,light:[0,1,0],count:1});assert.deepEqual(result.restored,result.final);console.log('Instanced meshes and light state replay:',JSON.stringify(result));
}finally{await browser.close();}
