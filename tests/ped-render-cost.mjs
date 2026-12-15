// Exercises the real pedestrian simulation with both normal and optional debug rendering.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.ABADDON_BASE_URL||'http://127.0.0.1:5181';
const browser=await chromium.launch({...(process.env.ABADDON_CHROMIUM?{executablePath:process.env.ABADDON_CHROMIUM}:{}),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 for(const debug of [false,true]){
  const page=await browser.newPage({viewport:{width:640,height:360}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`${base}/?adapt=0&quality=medium&perfmon=0${debug?'&boxpeds=1':''}`);
  await page.waitForFunction(()=>document.querySelector('#loading')?.hidden===true,null,{timeout:240000});
  const result=await page.evaluate(async()=>{
   __fl.CAPTURE.hold=true;
   const url=performance.getEntriesByType('resource').find(e=>e.name.includes('/src/crowds/peds.ts'))?.name;
   const m=await import(url);if(m.PEDS!==__fl.PEDS)throw new Error('module mismatch');
   let writes=0;for(const mesh of [m.pedTorso,m.pedHead,m.pedLegL,m.pedLegR]){const fn=mesh.setMatrixAt;mesh.setMatrixAt=function(...args){writes++;return fn.apply(this,args)}}
   m.updPeds(1/60,0);const pos=m.PEDS.map(p=>[p.x,p.z]);writes=0;
   for(let i=0;i<10;i++)m.updPeds(1/60,(i+1)/60);
   return {writes,moved:m.PEDS.filter((p,i)=>Math.hypot(p.x-pos[i][0],p.z-pos[i][1])>.01).length,count:m.PEDS.length};
  });
  assert.ok(result.count>0 && result.moved>0,JSON.stringify(result));
  if(debug)assert.ok(result.writes>0,'debug figures must receive transforms');else assert.equal(result.writes,0,'hidden debug figures must not receive transforms');
  assert.deepEqual(errors,[]);console.log(debug?'debug figures':'normal crowd',result);await page.close();
 }
} finally {await browser.close()}
