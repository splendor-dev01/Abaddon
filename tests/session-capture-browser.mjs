// A synthetic game canvas and Web Audio tone exercise actual recording, storage, video decode and recorded sound.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
try {
 const page=await browser.newPage();await page.goto((process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176')+'/privacy.html');
 const data=await page.evaluate(async()=>{
  const {createSessionCapture}=await import('/src/share/session-capture.ts');const {gameAudioOutput}=await import('/src/share/audio-bus.ts');const {SessionRecorder}=await import('/src/share/session-recorder.ts');const {openRecordingStore}=await import('/src/share/recording-store.ts');
  const source=document.createElement('canvas');source.width=320;source.height=180;document.body.append(source);const ctx=source.getContext('2d');const audio=new AudioContext();await audio.resume();
  const osc=audio.createOscillator(),g=audio.createGain();g.gain.value=.2;osc.frequency.value=440;osc.connect(g).connect(gameAudioOutput(audio));osc.start();
  const capture=createSessionCapture(source,audio,20),rec=new SessionRecorder();await rec.start(capture.stream,{id:'av-test',width:capture.width,height:capture.height,mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:500000});
  let i=0;const timer=setInterval(()=>{ctx.fillStyle=`hsl(${i++*8} 80% 50%)`;ctx.fillRect(0,0,320,180);capture.frame(performance.now());},50);
  await new Promise(r=>setTimeout(r,3500));clearInterval(timer);const result=await rec.stop();const frames=capture.frames;capture.close();capture.close();osc.stop();await audio.close();
  const store=await openRecordingStore();const blob=await store.blob('av-test');const video=document.createElement('video');video.src=URL.createObjectURL(blob);document.body.append(video);await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=reject;});
  const playback=new AudioContext();await playback.resume();const media=playback.createMediaElementSource(video),analyser=playback.createAnalyser();media.connect(analyser).connect(playback.destination);await video.play();await new Promise(r=>setTimeout(r,700));const samples=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(samples);const rms=Math.sqrt(samples.reduce((a,x)=>a+x*x,0)/samples.length);const dimensions=[video.videoWidth,video.videoHeight];video.pause();URL.revokeObjectURL(video.src);await playback.close();await store.remove('av-test');store.close();
  return {result,frames,rms,dimensions};
 });
 assert.equal(data.result.info.state,'complete');assert.ok(data.frames>30,JSON.stringify(data));assert.deepEqual(data.dimensions,[320,180]);assert.ok(data.rms>.02,JSON.stringify(data));console.log('Capture, stored video decode and audio:',JSON.stringify(data));
}finally{await browser.close();}
