// Opt-in session recorder against the real game facade; game frames are manually rendered under software WebGL.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
try {
 const page=await browser.newPage({viewport:{width:640,height:360}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto((process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176')+'/?recordingLab=1',{timeout:120000});
 await page.waitForFunction(()=>document.querySelector('#loading')?.hidden===true,null,{timeout:240000});
 await page.evaluate(()=>{const f=window.__fl;f.CAPTURE.hold=true;f.pickFaction('h');f.enterCity();document.querySelector('#command').hidden=true;document.querySelector('#intro').hidden=true;document.body.classList.remove('incmd');for(let i=0;i<15;i++)f.update(.05);});
 console.log('Setup diagnostic',await page.evaluate(()=>({search:location.search,mode:window.__fl.S.mode,view:window.__fl.S.view,panel:!!document.querySelector('#sessionRecorder'),button:document.querySelector('[aria-label="Open experimental session recorder"]')?.outerHTML})),errors);
 const button=page.getByRole('button',{name:'Open experimental session recorder'});await button.click();
 const panel=page.locator('#sessionRecorder');await panel.locator('[data-session-start]').click();
 await page.waitForFunction(()=>document.querySelector('[data-session-status]')?.textContent?.startsWith('Recording '),null,{timeout:30000});
 const during=await panel.locator('[data-session-status]').textContent();
 for(let i=0;i<3;i++){await page.evaluate(()=>{window.__fl.update(.05);window.__fl.render();});await page.waitForTimeout(600);}
 await panel.locator('[data-session-stop]').click();await page.waitForFunction(()=>document.querySelector('[data-session-status]')?.textContent?.startsWith('Saved '),null,{timeout:30000});
 await page.waitForFunction(()=>document.querySelector('.session-recording button')?.textContent==='Download',null,{timeout:30000});
 const saved=await panel.locator('.session-recording span').textContent();assert.match(during,/with game audio/);assert.match(saved,/complete/);
 const [download]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name:'Download'}).first().click()]);const downloadBytes=await readFile(await download.path());assert.ok(downloadBytes.byteLength>1000);
 const inspected=await page.evaluate(async()=>{const m=await import('/src/share/recording-store.ts');const s=await m.openRecordingStore();const items=await s.list();const item=items.at(0);const blob=await s.blob(item.id);const v=document.createElement('video');v.src=URL.createObjectURL(blob);await new Promise((ok,bad)=>{v.onloadeddata=ok;v.onerror=()=>bad(Error(JSON.stringify({code:v.error?.code,message:v.error?.message,item,size:blob.size})));});const out={info:item,width:v.videoWidth,height:v.videoHeight,size:blob.size};URL.revokeObjectURL(v.src);await s.remove(item.id);s.close();return out;});
 assert.ok(inspected.size>1000,JSON.stringify(inspected));assert.equal(downloadBytes.byteLength,inspected.size);assert.equal(inspected.width,inspected.info.width);assert.equal(inspected.height,inspected.info.height);assert.deepEqual(errors,[]);console.log('Experimental in-game session video:',JSON.stringify({during,saved,inspected}));
}finally{await browser.close();}
