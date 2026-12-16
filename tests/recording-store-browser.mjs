// Browser IndexedDB and MediaRecorder integration, independent of GPU-heavy game rendering.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox']});
try {
 const context=await browser.newContext(),page=await context.newPage();
 await page.goto((process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176')+'/privacy.html');
 const result=await page.evaluate(async()=>{
  const {openRecordingStore}=await import('/src/share/recording-store.ts');
  const store=await openRecordingStore();
  await store.create({id:'ordered',mime:'text/plain',width:10,height:10});
  await Promise.all(Array.from({length:25},(_,i)=>store.append('ordered',new Blob([String(i).padStart(2,'0')]))));
  const ordered=await (await store.blob('ordered')).text();
  let emptyRejected=false;try{await store.append('ordered',new Blob([]));}catch{emptyRejected=true;}
  await store.finish('ordered','complete');
  let closedRejected=false;try{await store.append('ordered',new Blob(['bad']));}catch{closedRejected=true;}
  await store.create({id:'other',mime:'text/plain',width:10,height:10});await store.append('other',new Blob(['preserved']));
  await store.remove('ordered');const other=await (await store.blob('other')).text();
  await store.create({id:'real',mime:'video/webm',width:160,height:90});
  const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;document.body.append(canvas);const ctx=canvas.getContext('2d');
  const stream=canvas.captureStream(10),rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:200000});
  let writes=Promise.resolve(),writeError='';rec.ondataavailable=e=>{if(e.data.size)writes=writes.then(()=>store.append('real',e.data)).catch(e=>{writeError=String(e);});};
  const stopped=new Promise((resolve,reject)=>{rec.onstop=resolve;rec.onerror=e=>reject(e.error);});rec.start(2000);
  let frame=0;const timer=setInterval(()=>{ctx.fillStyle=`hsl(${frame++%360} 70% 50%)`;ctx.fillRect(0,0,160,90);ctx.fillStyle='white';ctx.fillText(String(frame),5,15);},100);
  await new Promise(r=>setTimeout(r,32000));clearInterval(timer);rec.stop();await stopped;await writes;stream.getTracks().forEach(t=>t.stop());
  if(writeError)throw Error(writeError);const info=await store.finish('real','complete');store.close();
  const reopened=await openRecordingStore();const blob=await reopened.blob('real');const video=document.createElement('video');video.src=URL.createObjectURL(blob);video.muted=true;
  await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(Error('stored recording not playable'));});
  const decoded={width:video.videoWidth,height:video.videoHeight,size:blob.size};URL.revokeObjectURL(video.src);
  const list=await reopened.list();await reopened.remove('other');await reopened.remove('real');reopened.close();
  return {ordered,emptyRejected,closedRejected,other,info,decoded,list};
 });
 assert.equal(result.ordered,Array.from({length:25},(_,i)=>String(i).padStart(2,'0')).join(''));
 assert.equal(result.emptyRejected,true);assert.equal(result.closedRejected,true);assert.equal(result.other,'preserved');
 assert.equal(result.info.state,'complete');assert.ok(result.info.chunks>=10,JSON.stringify(result.info));assert.equal(result.decoded.size,result.info.bytes);assert.equal(result.decoded.width,160);assert.equal(result.decoded.height,90);
 assert.deepEqual(result.list.map(x=>x.id).sort(),['other','real']);console.log('Recording store and >30 second playable capture:',JSON.stringify(result));
 await context.close();
} finally {await browser.close();}
