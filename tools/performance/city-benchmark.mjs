// Repeatable local smoke benchmark: same viewport, seed, quality and initial city spawn.
// This is not a substitute for physical-device, GPU-timer, network or soak testing.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
const base=process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5181';
const output=process.argv[2] || '.cache/city-perf/run.json';
const duration=Number(process.env.ABADDON_BENCH_MS || 20000);
const browser=await chromium.launch({...(process.env.ABADDON_CHROMIUM?{executablePath:process.env.ABADDON_CHROMIUM}:{}),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
await mkdir(dirname(output),{recursive:true});
try {
 const page=await browser.newPage({viewport:{width:640,height:360},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error' && /shader|webgl/i.test(m.text()))errors.push(m.text())});
 await page.addInitScript(()=>{let x=123456789;Math.random=()=>{x=(1664525*x+1013904223)>>>0;return x/4294967296}});
 const started=Date.now();await page.goto(`${base}/?adapt=0&quality=medium&perfmon=0`);
 await page.waitForFunction(()=>document.getElementById('loading')?.hidden===true,null,{timeout:240000});
 const loadingMs=Date.now()-started;
 await page.evaluate(()=>{window.__fl.pickFaction('h');window.__fl.enterCity();document.querySelector('#command').hidden=true});
 await page.waitForFunction(()=>window.__fl.S.mode==='play' && !window.__fl.player.rig.human.standIn,null,{timeout:120000});
 await page.waitForTimeout(8000);
 await page.screenshot({path:output.replace(/\.json$/,'.png'),timeout:120000});
 const data=await page.evaluate(ms=>new Promise(resolve=>{
  const f=window.__fl, r=f.renderer, gl=r.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
  const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
  let frames=[], last=0, start=performance.now(), calls=[],triangles=[], mem=[];
  let sampleAt=0;
  function tick(now){if(last) frames.push(now-last);last=now;
   if(now-sampleAt>=1000){sampleAt=now;calls.push(r.info.render.calls);triangles.push(r.info.render.triangles);if(performance.memory)mem.push(performance.memory.usedJSHeapSize)}
   if(now-start<ms)requestAnimationFrame(tick);else{
    const a=frames.slice().sort((a,b)=>a-b), q=p=>a[Math.min(a.length-1,Math.floor(a.length*p))];
    const elapsed=frames.reduce((a,b)=>a+b,0),slow=a.slice(Math.floor(a.length*.99));
    resolve({elapsedMs:elapsed,frames:frames.length,fps:frames.length*1000/elapsed,onePercentLowFps:frames.length>=100 ? 1000/(slow.reduce((x,y)=>x+y,0)/slow.length) : null,p50Ms:q(.5),p95Ms:q(.95),p99Ms:q(.99),worstMs:a.at(-1),hitches50:frames.filter(x=>x>50).length,stalls100:frames.filter(x=>x>100).length,wholeFrameDrawCalls:calls,wholeFrameTriangles:triangles,heapBytes:mem,gpu,quality:f.ENV.quality,position:{x:f.player.x,z:f.player.z},peds:f.PEDS.length,cars:f.CARS.length,geometryCount:r.info.memory.geometries,textureCount:r.info.memory.textures,streaming:f.TSTAT,districtStats:f.DIST.stats});
   }}requestAnimationFrame(tick);
 }),duration);
 const result={timestamp:new Date().toISOString(),base,loadingMs,viewport:'640x360, DPR 1',browser:browser.version(),renderer:'Chromium SwiftShader software WebGL',adaptation:'off',quality:'medium',durationTargetMs:duration,errors,...data};
 await writeFile(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
} finally {await browser.close()}
