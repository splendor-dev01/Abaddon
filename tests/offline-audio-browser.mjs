// Decode real recorded audio, align and mux it with fixed-time offline video, then inspect the result.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
try {
 const page=await browser.newPage();await page.goto((process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176')+'/privacy.html');
 const result=await page.evaluate(async()=>{
  const {encodeOfflineVideo}=await import('/src/share/offline-video.ts');const {ALL_FORMATS,Input,BlobSource,AudioSampleSink}=await import('/node_modules/mediabunny/dist/modules/src/index.js');
  const context=new AudioContext();await context.resume();const osc=context.createOscillator(),gain=context.createGain(),dest=context.createMediaStreamDestination();gain.gain.value=.2;osc.frequency.value=440;osc.connect(gain).connect(dest);osc.start();
  const rec=new MediaRecorder(dest.stream,{mimeType:'audio/webm;codecs=opus'}),parts=[];rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};const ended=new Promise(resolve=>rec.onstop=resolve);rec.start();await new Promise(r=>setTimeout(r,2300));rec.stop();await ended;osc.stop();await context.close();
  const audio=new Blob(parts,{type:'audio/webm'}),canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;const ctx=canvas.getContext('2d');const chunks=[];let size=0;
  const out=await encodeOfflineVideo({canvas,fps:4,frames:8,audio:{blob:audio,offsetSeconds:.25},sink:new WritableStream({write(c){chunks.push(c);size=Math.max(size,c.position+c.data.length);}}),render:async(t)=>{ctx.fillStyle=`hsl(${t*100} 80% 50%)`;ctx.fillRect(0,0,320,180);await new Promise(r=>setTimeout(r,80));}});
  const bytes=new Uint8Array(size);for(const c of chunks)bytes.set(c.data,c.position);const blob=new Blob([bytes],{type:out.mime}),input=new Input({source:new BlobSource(blob),formats:ALL_FORMATS});const at=await input.getPrimaryAudioTrack(),vt=await input.getPrimaryVideoTrack();if(!at||!vt)throw Error('Missing track');
  const samples=[];for await(const s of new AudioSampleSink(at).samples()){try{const b=s.toAudioBuffer().getChannelData(0);let sum=0;for(const x of b)sum+=x*x;samples.push({timestamp:s.timestamp,duration:s.duration,rms:Math.sqrt(sum/b.length)});}finally{s.close();}}
  const videoDuration=await vt.computeDuration(),audioDuration=await at.computeDuration();input.dispose();return {out,size,videoDuration,audioDuration,first:samples[0],audible:samples.find(s=>s.rms>.05),last:samples.at(-1)};
 });
 assert.equal(result.out.audio,true);assert.ok(Math.abs(result.videoDuration-2)<.1,JSON.stringify(result));assert.ok(result.audioDuration<=2.1,JSON.stringify(result));assert.ok(result.audible,JSON.stringify(result));assert.ok(result.audible.timestamp>=.15 && result.audible.timestamp<.5,JSON.stringify(result));console.log('Offline video with aligned recorded audio:',JSON.stringify(result));
}finally{await browser.close();}
