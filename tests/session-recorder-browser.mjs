// Exercise recording, finalization, serialization and a simulated quota failure with a real MediaRecorder.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox']});
try {
 const page=await browser.newPage();await page.goto((process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176')+'/privacy.html');
 const data=await page.evaluate(async()=>{
  const {SessionRecorder}=await import('/src/share/session-recorder.ts');const {RecordingStore,openRecordingStore}=await import('/src/share/recording-store.ts');
  const canvas=document.createElement('canvas');canvas.width=160;canvas.height=90;document.body.append(canvas);const ctx=canvas.getContext('2d');let i=0;
  const timer=setInterval(()=>{ctx.fillStyle=`hsl(${i++} 90% 50%)`;ctx.fillRect(0,0,160,90);},100);
  const stream=canvas.captureStream(10),r=new SessionRecorder();await r.start(stream,{id:'session',width:160,height:90,mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:200000});
  let duplicateRejected=false;try{await r.start(stream,{id:'duplicate',width:160,height:90});}catch{duplicateRejected=true;}
  await new Promise(resolve=>setTimeout(resolve,4500));const [a,b]=await Promise.all([r.stop(),r.stop()]);
  const original=RecordingStore.prototype.append;RecordingStore.prototype.append=function(id,blob){if(id==='fail')return Promise.reject(new DOMException('disk full','QuotaExceededError'));return original.call(this,id,blob);};
  const bad=new SessionRecorder();await bad.start(stream,{id:'fail',width:160,height:90,mimeType:'video/webm;codecs=vp8'});await new Promise(resolve=>setTimeout(resolve,2500));const failure=await bad.stop();RecordingStore.prototype.append=original;
  clearInterval(timer);stream.getTracks().forEach(t=>t.stop());const store=await openRecordingStore();const blob=await store.blob('session');const v=document.createElement('video');v.src=URL.createObjectURL(blob);await new Promise((resolve,reject)=>{v.onloadeddata=resolve;v.onerror=reject;});const size=[v.videoWidth,v.videoHeight];URL.revokeObjectURL(v.src);await store.remove('session');await store.remove('fail');store.close();
  return {a,b,duplicateRejected,failure,bytes:blob.size,size};
 });
 assert.equal(data.duplicateRejected,true);assert.deepEqual(data.a,data.b);assert.equal(data.a.info.state,'complete');assert.ok(data.a.info.chunks>=2);assert.equal(data.bytes,data.a.info.bytes);assert.deepEqual(data.size,[160,90]);assert.equal(data.failure.info.state,'interrupted');assert.match(data.failure.error,/disk full/);console.log('Session recording and simulated quota failure:',JSON.stringify(data));
}finally{await browser.close();}
