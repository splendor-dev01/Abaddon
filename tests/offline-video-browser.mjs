// Synthetic offline render test: deliberately slow frame generation must not affect encoded timing or dimensions.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage();await page.goto((process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176')+'/privacy.html');
 const result=await page.evaluate(async()=>{
  const {encodeOfflineVideo}=await import('/src/share/offline-video.ts');
  const canvas=document.createElement('canvas');canvas.width=3840;canvas.height=2160;const ctx=canvas.getContext('2d');let chunks=[],total=0,rendered=[],progress=[];
  const sink=new WritableStream({write(chunk){chunks.push(chunk);total=Math.max(total,chunk.position+chunk.data.byteLength);}});
  const started=performance.now();const out=await encodeOfflineVideo({canvas,fps:2,frames:3,sink,render:async(t,i)=>{rendered.push(t);await new Promise(r=>setTimeout(r,350));ctx.fillStyle=['#f00','#0f0','#00f'][i];ctx.fillRect(0,0,canvas.width,canvas.height);},progress:(n)=>progress.push(n)});
  const elapsed=(performance.now()-started)/1000,bytes=new Uint8Array(total);for(const c of chunks)bytes.set(c.data,c.position);const blob=new Blob([bytes],{type:out.mime});const video=document.createElement('video');video.muted=true;video.src=URL.createObjectURL(blob);await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=()=>reject(Error(video.error?.message));});const decoded={width:video.videoWidth,height:video.videoHeight,duration:video.duration};URL.revokeObjectURL(video.src);
  let invalid=false;try{await encodeOfflineVideo({canvas,fps:0,frames:1,sink:new WritableStream(),render(){}});}catch{invalid=true;}
  const c=new AbortController();c.abort();let aborted=false;try{await encodeOfflineVideo({canvas,fps:2,frames:1,sink:new WritableStream(),signal:c.signal,render(){}});}catch(e){aborted=e.name==='AbortError';}
  return {out,elapsed,rendered,progress,decoded,size:blob.size,invalid,aborted};
 });
 assert.deepEqual(result.rendered,[0,.5,1]);assert.deepEqual(result.progress,[1,2,3]);assert.equal(result.decoded.width,3840);assert.equal(result.decoded.height,2160);assert.ok(Math.abs(result.decoded.duration-1.5)<.1,JSON.stringify(result));assert.ok(result.elapsed>=1.05);assert.equal(result.invalid,true);assert.equal(result.aborted,true);console.log('Synthetic 4K fixed-timestamp offline encoding:',JSON.stringify(result));
}finally{await browser.close();}
