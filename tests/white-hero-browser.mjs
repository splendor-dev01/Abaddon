// Requires a running Vite server; use ABADDON_BASE_URL and ABADDON_CHROMIUM to override defaults.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.ABADDON_BASE_URL || 'http://127.0.0.1:5173';
const browser = await chromium.launch({ ...(process.env.ABADDON_CHROMIUM ? {executablePath: process.env.ABADDON_CHROMIUM} : {}), args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
 for (const touch of [false, true]) for (const gender of ['male','female']) {
  const ctx = await browser.newContext({viewport:{width:700,height:1000},hasTouch:touch,isMobile:touch});
  const page = await ctx.newPage(); const errors=[], requests=[];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {if(r.url().includes('/assets/characters/'))requests.push(r.url())});
  await page.goto(`${base}/tools/characters/faction.html?heroWhite=1&c=h&gender=${gender}&clip=idle`);
  await page.waitForFunction(() => window.__ready===true, null, {timeout:120000});
  const result=await page.evaluate(async () => {
   const h=window.__rigs[0].human;
   const {defaultSkin,fighterLook}=await import('/src/characters/skins.ts');
   const hs=defaultSkin('h'),vs=defaultSkin('v');
   return {base:h.base,standIn:h.standIn, pieces:Object.keys(h.pieces).filter(k=>h.pieces[k].visible), clips:Object.keys(h.actions),emblem:!!window.__rigs[0].emblem.parent,
    heroMale:fighterLook({...hs,gd:0},'h').base,heroFemale:fighterLook({...hs,gd:1},'h').base,
    villainMale:fighterLook({...vs,gd:0},'v').base,villainFemale:fighterLook({...vs,gd:1},'v').base};
  });
  assert.equal(result.base,`hero_${gender}_white`);assert.equal(result.standIn,false);assert.equal(result.emblem,false);
  assert.equal(result.heroMale,'hero_male_white');assert.equal(result.heroFemale,'hero_female_white');
  assert.equal(result.villainMale,'male_villain');assert.equal(result.villainFemale,'duo_female');
  for(const clip of ['idle','walk','run','punch','kick','jump'])assert.ok(result.clips.includes(clip));
  for(const part of ['duo_jacket','duo_pants','duo_shoes','duo_tee','duo_hair'])assert.ok(result.pieces.includes(part));
  assert.ok(requests.some(u=>u.includes(`/hero_${gender}_white.glb`)));
  assert.ok(!requests.some(u=>/hero_(male|female)_white\.ktx2\.glb/.test(u)));
  assert.deepEqual(errors,[]);
  // The generated bodies inherit all tactical armor meshes. Verify that each can actually be
  // equipped and unequipped by the same Human.setLook path used by the game's wearArmor.
  const armor = await page.evaluate(async () => {
   const h=window.__rigs[0].human;
   const {defaultSkin,fighterLook}=await import('/src/characters/skins.ts');
   const look=fighterLook({...defaultSkin('h'),gd:h.base.includes('female') ? 1 : 0},'h');
   const names=['ar_helmet_l','ar_helmet_h','ar_vest_l','ar_vest_h','ar_suit','ar_gloves','ar_legs','ar_boots'];
   return names.map(name=>{
    const exists=!!h.pieces[name];
    h.setLook({...look,pieces:[...look.pieces,name]});
    const equipped=h.pieces[name]?.visible===true;
    h.setLook(look);
    return {name,exists,equipped,unequipped:h.pieces[name]?.visible===false};
   });
  });
  for(const a of armor) assert.ok(a.exists && a.equipped && a.unequipped, `${gender}: armor ${JSON.stringify(a)}`);
  if(!touch){await page.evaluate(()=>document.querySelector('#info').style.display='none');await page.screenshot({path:`.cache/white-hero/${gender}.png`});}
  console.log(`${touch?'touch':'desktop'} ${gender} white hero loaded; faction routing verified`);
  await ctx.close();
 }
} finally { await browser.close(); }
