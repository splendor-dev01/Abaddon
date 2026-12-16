import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import chromiumBinary from '@sparticuz/chromium';
const browser = await chromium.launch({ executablePath: process.env.ABADDON_CHROMIUM || await chromiumBinary.executablePath(), args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  await page.goto((process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5176') + '/privacy.html');
  const result = await page.evaluate(async () => {
    const { ReplayWriter } = await import('/src/share/replay-writer.ts');
    const { openReplayJournal } = await import('/src/share/replay-journal.ts');
    const p = x => ({position:[x,0,0], rotation:[0,0,0,1], scale:[1,1,1], visible:true});
    const frame = (t,x) => ({time:t, camera:p(x), fov:60, actors:{hero:p(x)}});
    const journal = await openReplayJournal();
    const id = `writer-${Date.now()}-${Math.random()}`;
    await journal.create(id, 'v1');
    const writer = new ReplayWriter(journal,id, 8192,4096,2);
    const a=frame(0,1); writer.record(a); a.camera.position[0]=999;
    writer.record(frame(.1,2)); writer.record(frame(.2,3));
    const stop=writer.stop(); const same=stop===writer.stop(); await stop;
    const chunks=await journal.readChunk(id,0), info=(await journal.list()).find(x=>x.id===id);
    let closed=false; try { writer.record(frame(.3,4)); } catch {closed=true;}
    await journal.remove(id); journal.close();
    let release; const gate=new Promise(resolve=>{release=resolve;});
    const states=[]; const fake={append:async()=>{await gate;},finish:async(_id,state)=>{states.push(state);}};
    const slow=new ReplayWriter(fake,'slow',512,512,1);
    let overflow=false;
    for(let i=0;i<100;i++) {try{slow.record(frame(i,i));}catch{overflow=true;break;}}
    const stopped=slow.stop().then(()=>false,()=>true); release(); const rejected=await stopped;
    const failingStates=[];const broken={append:async()=>{throw new Error('quota');},finish:async(_id,state)=>{failingStates.push(state);}};
    const brokenWriter=new ReplayWriter(broken,'bad',4096,2048,1);brokenWriter.record(frame(0,0));
    let failure='';try{await brokenWriter.stop();}catch(e){failure=e.message;}
    return {same,first:chunks[0].camera.position[0],state:info.state,frames:info.frames,closed,overflow,rejected,states,failure,failingStates};
  });
  assert.deepEqual(result,{same:true,first:1,state:'complete',frames:3,closed:true,overflow:true,rejected:true,states:['interrupted'],failure:'quota',failingStates:['interrupted']});
  console.log('Bounded replay writer:', JSON.stringify(result));
} finally { await browser.close(); }
