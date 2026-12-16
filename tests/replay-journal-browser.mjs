// Persistent replay timeline: atomic chunks, chronological validation, bounded sampling, reopen and corruption handling.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser=await chromium.launch({executablePath:process.env.ABADDON_CHROMIUM||await chromiumBinary.executablePath(),args:['--no-sandbox']});
try {
 const page=await browser.newPage();await page.goto((process.env.ABADDON_BASE_URL||'http://127.0.0.1:5176')+'/privacy.html');
 const result=await page.evaluate(async()=>{
  const {openReplayJournal}=await import('/src/share/replay-journal.ts');
  const p=x=>({position:[x,0,0],rotation:[0,0,0,1],scale:[1,1,1],visible:true});
  const frame=(time,x)=>({time,camera:p(x),fov:60,actors:{hero:p(x)}});
  let journal=await openReplayJournal();await journal.create('timeline','assets-v1');await journal.append('timeline',[frame(0,0),frame(.1,1)]);await journal.append('timeline',[frame(.2,2),frame(.3,3)]);
  let outOfOrder=false;try{await journal.append('timeline',[frame(.25,4)]);}catch{outOfOrder=true;}
  for(let i=1;i<=20;i++)await journal.append('timeline',[frame(.3+i*.1,3+i)]);
  const complete=await journal.finish('timeline','complete');let closed=false;try{await journal.append('timeline',[frame(10,5)]);}catch{closed=true;}
  await journal.create('later','assets-v1');await journal.append('later',[frame(2,20),frame(2.2,22)]);journal.close();journal=await openReplayJournal();
  const boundary=await journal.sample('timeline',.15),early=await journal.sample('later',0),late=await journal.sample('timeline',20),list=await journal.list(),chunk=await journal.readChunk('timeline',0);
  const cursor=await journal.cursor('timeline','assets-v1');
  const streamed=[];for(const t of [0,.05,.15,.3,.35,1.55,2.3,3]) streamed.push((await cursor.sample(t)).camera.position[0]);
  let backwards=false,wrongVersion=false,incomplete=false;try{await cursor.sample(1);}catch{backwards=true;}try{await journal.cursor('timeline','other');}catch{wrongVersion=true;}try{await journal.cursor('later','assets-v1');}catch{incomplete=true;}
  journal.close();const db=await new Promise((ok,bad)=>{const r=indexedDB.open('abaddon-replay-journal');r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error);});
  await new Promise((ok,bad)=>{const tx=db.transaction('chunks','readwrite'),store=tx.objectStore('chunks'),get=store.get(['timeline',0]);get.onsuccess=()=>{const c=get.result;c.encoding='json';c.data=new Blob(['not json']);store.put(c);};tx.oncomplete=ok;tx.onerror=()=>bad(tx.error);});db.close();journal=await openReplayJournal();
  let corrupt=false;try{await journal.readChunk('timeline',0);}catch{corrupt=true;}
  await journal.remove('timeline');const after=await journal.list();await journal.remove('later');journal.close();
  return {complete,outOfOrder,closed,boundary:boundary.camera.position[0],early:early.time,late:late.time,list,chunk:chunk.length,corrupt,after,streamed,backwards,wrongVersion,incomplete};
 });
 assert.deepEqual(result.streamed.map(x=>Math.round(x*100)/100),[0,.5,1.5,3,3.5,15.5,23,23]);assert.equal(result.backwards,true);assert.equal(result.wrongVersion,true);assert.equal(result.incomplete,true);
 assert.equal(result.complete.state,'complete');assert.equal(result.complete.frames,24);assert.equal(result.complete.chunks,22);assert.equal(result.outOfOrder,true);assert.equal(result.closed,true);assert.ok(Math.abs(result.boundary-1.5)<1e-6);assert.equal(result.early,2);assert.ok(Math.abs(result.late-2.3)<1e-6);assert.equal(result.chunk,2);assert.equal(result.corrupt,true);assert.deepEqual(result.list.map(x=>x.id).sort(),['later','timeline']);assert.deepEqual(result.after.map(x=>x.id),['later']);console.log('Durable replay journal:',JSON.stringify(result));
}finally{await browser.close();}
