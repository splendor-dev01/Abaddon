// Offline practice only: local outcomes are never submitted to the campaign service.
// Uses the game's renderer, fighter rigs, mocap posing, movement, camera and held weapon.
import * as T from 'three';
import { SOLO_MISSION } from '../core/hooks';
import { camera, cv, renderer, scene } from '../core/renderer';
import { cam, S } from '../core/state';
import { followCamera, camTarget, lookBy } from '../camera/follow';
import { keys, joy, playerInput } from '../combat/player';
import { FIGHTERS, mkFighter, removeFighter, botSkin } from '../combat/fighters';
import { pose } from '../characters/pose';
import { fighterLook, DUO_SET, FACTION_SET } from '../characters/skins';
import { loadHumans } from '../characters/humans';
import { holdWeapon, loadWeapons, weaponsReady, dropHeld, sfxCtx } from '../combat/guns';
import { initGunSound, playAt } from '../combat/gunsound';
import { loadHarrowEnvironment } from './harrow-environment';
import { startPracticeAmbience } from './practice-ambience';
import { createMissionGraphics } from './mission-graphics';
import { isTouch } from '../core/util';
import { MISSION_DESIGNS } from './catalog';
import { advanceMission, beginMission, tickMission } from './mission-framework';
import './practice.css';

export async function launchPractice(onExit: () => void) {
  if (SOLO_MISSION.current) throw new Error('An operation is already open.');
  const ac = new AbortController();
  // The imported rooftop is the default practice scene; retain an explicit local
  // fallback while the offline practice rollout is being evaluated.
  const useOverwatch = new URLSearchParams(location.search).get('overwatchFull') !== '0';
  const env = useOverwatch ? await (await import('./overwatch-environment')).loadOverwatchEnvironment(ac.signal) : await loadHarrowEnvironment(ac.signal);
  const world = env.scene.userData.overwatch as undefined | {bounds:{minX:number;maxX:number;minZ:number;maxZ:number};spawn:{x:number;z:number};terminal:{x:number;z:number};extraction:{x:number;z:number};target:{x:number;z:number;y:number};colliders:Array<{minX:number;maxX:number;minZ:number;maxZ:number;maxY:number;category:string}>;ramps:Array<{minX:number;maxX:number;minZ:number;maxZ:number;getHeight:(x:number,z:number)=>number}>;update:(dt:number,elapsed:number,counts:Record<string,number>)=>void};
  const spawn=world?.spawn || {x:-8,z:6}, terminal=world?.terminal || {x:-6,z:-4}, extraction=world?.extraction || {x:-9,z:9}, witness=world?.target || {x:8,z:-12,y:0};
  // The faction's bright white ceremonial outfit is not suited to the rooftop operation.
  // Keep the player's chosen body and custom non-faction looks; use the existing tactical kit for that default.
  const missionSkin = S.side==='h' && S.skin.sk===FACTION_SET ? {...S.skin,sk:DUO_SET} : S.skin;
  const targetSkin = botSkin('v');
  try {
    await Promise.all([loadHumans(undefined, [fighterLook(missionSkin,S.side).base, fighterLook(targetSkin,'v').base]),loadWeapons()]);
    if (!weaponsReady()) throw new Error('Weapon assets are unavailable.');
  } catch (e) { env.dispose(); throw e; }
  const previousCam = {...cam}, previousFov = camera.fov, previousTarget = camTarget.clone();
  const previousPosition = camera.position.clone(), previousRotation = camera.quaternion.clone();
  // Remove mission actors from the global combat roster immediately, so the city cannot simulate them.
  function actor(type: string, side: string, skin: any, x: number, z: number): any {
    const f = mkFighter({type,side,skin,x,z});
    FIGHTERS.splice(FIGHTERS.indexOf(f),1);
    if (f.bar) f.bar.visible=false; if (f.tag) f.tag.visible=false;
    env.scene.add(f.rig.root); f.active=true; return f;
  }
  const p=actor('player',S.side,missionSkin,spawn.x,spawn.z), target=actor('bot','v',targetSkin,witness.x,witness.z);
  p.isLocal=false; p.yaw=Math.PI;
  holdWeapon(p,'sniper');
  if (!p.gs?.held) { removeFighter(p); removeFighter(target); env.dispose(); throw new Error('The mission weapon could not be loaded.'); }
  env.scene.add(p.gs.held.root);
  cam.yaw=0; cam.pitch=.22; cam.dist=5.2; camTarget.set(p.x,1.55,p.z);
  const root=document.createElement('div'); root.className='mission-practice';root.dataset.quality=env.scene.userData.quality;
  const icon=(path:string)=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  root.innerHTML=`<div class="mp-header"><div class="mp-overline">OPERATION 01 · THE LAST WITNESS</div><div class="mp-objective"></div></div>
  <button class="mp-menu" aria-label="Open mission menu">${icon('M4 7h16M4 12h16M4 17h16')}</button>
  <div class="mp-settings" hidden><section><div class="mp-label">MISSION PAUSED</div><h2>FIELD SETTINGS</h2><div class="mp-settings-options"></div><button data-action="resume">RESUME</button><button class="mp-exit">EXIT PRACTICE</button></section></div>
  <div class="mp-feedback" aria-live="polite"></div><div class="mp-scope" aria-hidden="true"></div><div class="mp-cross">·</div>
  <div class="mp-status"><span class="mp-status-symbol">✚</span><span>OPERATOR<br><strong>READY</strong></span></div>
  <div class="mp-foot"><div class="mp-weapon-icon">${icon('M2 13h5l2-3h8l2-2 3 1-1 3-4 1-1 3h-3l-1-3H9l-2 4H5l1-4H2z')}</div><div><strong class="mp-ammo">05</strong><span class="mp-reserve"> / 25</span><small>L-50 · MARKSMAN</small></div></div>
  <div class="mp-notice">OFFLINE PRACTICE · NO CAMPAIGN PROGRESS</div><div class="mp-context" hidden><span>E</span> <b></b></div>
  <div class="mp-touch"><div class="mp-stick" aria-label="Move"><i></i></div><div class="mp-touch-actions"><button data-action="interact" aria-label="Interact" hidden>${icon('M12 3v18M5 12h14')}</button><button data-action="reload" aria-label="Reload">${icon('M20 8a8 8 0 1 0 1 6M20 3v5h-5')}</button><button data-action="aim" aria-label="Aim" aria-pressed="false">${icon('M12 3v4M12 17v4M3 12h4M17 12h4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z')}</button><button data-action="zoom" aria-label="Change zoom"><span>2×</span></button><button data-action="fire" aria-label="Fire">${icon('M12 2v5M12 17v5M2 12h5M17 12h5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z')}</button></div></div>
  <div class="mp-panel"><div><div class="mp-label">ABADDON / SOLO OPERATIONS &nbsp; · &nbsp; PRACTICE</div><h1>THE LAST<br>WITNESS</h1><div class="mp-brief-meta">HARROW EXCHANGE &nbsp; / &nbsp; MIDTOWN &nbsp; / &nbsp; MARKSMAN</div><p>A signal from the exchange points to a witness across the rooftops. Trace the source, identify your target and reach extraction.</p><div class="mp-brief-objectives"><span>01 &nbsp; INVESTIGATE</span><span>02 &nbsp; IDENTIFY</span><span>03 &nbsp; EXTRACT</span></div><p class="mp-practice-note">OFFLINE PRACTICE · NO REWARDS OR PROGRESS</p><button data-action="begin">BEGIN PRACTICE <span>→</span></button></div></div>`;
  document.body.append(root);
  const settings=root.querySelector<HTMLElement>('.mp-settings')!;
  const graphics=createMissionGraphics(renderer,env.scene,camera,root,root.querySelector<HTMLElement>('.mp-settings-options')!);
  const objective=root.querySelector<HTMLElement>('.mp-objective')!, cross=root.querySelector<HTMLElement>('.mp-cross')!;
  const panel=root.querySelector<HTMLElement>('.mp-panel')!;
  const ammoText=root.querySelector<HTMLElement>('.mp-ammo')!,reserveText=root.querySelector<HTMLElement>('.mp-reserve')!,contextPrompt=root.querySelector<HTMLElement>('.mp-context')!,touchUse=root.querySelector<HTMLButtonElement>('[data-action=interact]')!;
  const definition={...MISSION_DESIGNS[0],playable:true}; // local practice only; never changes the release catalog
  let stopAmbience: (() => void) | null = null;
  let lastAimVisual=false,lastTargetVisual=false,lastDebugUpdate=0;
  let run=beginMission(definition), started=false, aiming=false, closed=false, interact=false, shot=false, identifyTime=0, cooldown=0, elapsed=0, zoom=1, shots=0, hits=0, ammo=5, reserve=25, reloadTimer=0;
  const raycaster = new T.Raycaster(), aimDirection = new T.Vector3(), aimPoint = new T.Vector3(), projected = new T.Vector3();
  const targetVolume = new T.Sphere(new T.Vector3(), .7);
  const occluders: T.Object3D[] = env.scene.userData.occluders;
  env.scene.updateMatrixWorld(true);
  const scope=root.querySelector<HTMLElement>('.mp-scope')!,feedback=root.querySelector<HTMLElement>('.mp-feedback')!;
  let feedbackTimer=0;
  const info=()=>{
    objective.textContent= !run.counts.intel ? 'Investigate the signal source' : !run.counts.identify ? 'Identify the witness' : !run.counts.resolve ? 'Resolve the contract' : 'Reach extraction';
  }; info();
  const keydown=(e:KeyboardEvent)=>{if(!started||e.repeat)return;if(e.code==='Escape'){toggleSettings();return;}if(!settings.hidden)return;if(e.code==='KeyE')interact=true;if(e.code==='KeyJ')shot=true;if(e.code==='KeyR')reload();};
  const down=(e:PointerEvent)=>{if(!started||!settings.hidden||e.pointerType==='touch')return;if(e.button===2)aiming=true;if(e.button===0)shot=true;};
  const up=(e:PointerEvent)=>{if(e.button===2)aiming=false;};
  const blur=()=>{aiming=false;joy.x=joy.y=0;};
  const wheel=(e:WheelEvent)=>{if(!started||!aiming)return;e.preventDefault();e.stopImmediatePropagation();zoom=Math.max(0,Math.min(2,zoom+(e.deltaY<0?1:-1)));};
  cv.addEventListener('wheel',wheel,{capture:true,passive:false});
  window.addEventListener('keydown',keydown);cv.addEventListener('pointerdown',down);window.addEventListener('pointerup',up);window.addEventListener('blur',blur);
  let touchLook:number|null=null,tx=0,ty=0;
  const td=(e:PointerEvent)=>{if(e.pointerType==='touch' && started && settings.hidden && touchLook===null){touchLook=e.pointerId;tx=e.clientX;ty=e.clientY;}};
  const tm=(e:PointerEvent)=>{if(e.pointerId===touchLook){lookBy(e.clientX-tx,e.clientY-ty);tx=e.clientX;ty=e.clientY;}};
  const tu=(e:PointerEvent)=>{if(e.pointerId===touchLook)touchLook=null;};
  cv.addEventListener('pointerdown',td);cv.addEventListener('pointermove',tm);window.addEventListener('pointerup',tu);window.addEventListener('pointercancel',tu);
  const stick=root.querySelector<HTMLElement>('.mp-stick')!;
  const stickMove=(e:PointerEvent)=>{const r=stick.getBoundingClientRect();joy.x=Math.max(-1,Math.min(1,(e.clientX-(r.left+r.width/2))/(r.width/2)));joy.y=Math.max(-1,Math.min(1,(e.clientY-(r.top+r.height/2))/(r.height/2)));};
  stick.addEventListener('pointerdown',e=>{stick.setPointerCapture(e.pointerId);stickMove(e);});stick.addEventListener('pointermove',e=>{if(stick.hasPointerCapture(e.pointerId))stickMove(e);});
  stick.addEventListener('pointerup',()=>{joy.x=joy.y=0;});stick.addEventListener('pointercancel',()=>{joy.x=joy.y=0;});
  root.addEventListener('click',e=>{const action=(e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.action;if(action==='begin'){started=true;panel.style.display='none';const context=sfxCtx();if(context)stopAmbience=startPracticeAmbience(context);}if(action==='interact')interact=true;if(action==='fire')shot=true;if(action==='reload')reload();if(action==='resume')toggleSettings();if(action==='aim'){aiming=!aiming;root.querySelector('[data-action=aim]')?.setAttribute('aria-pressed',String(aiming));}if(action==='zoom'&&aiming){zoom=(zoom+1)%3;const button=root.querySelector<HTMLElement>('[data-action=zoom]');if(button)button.innerHTML='<span>'+['1×','2×','3×'][zoom]+'</span>';}});
  root.querySelector('.mp-exit')!.addEventListener('click',exit);
  root.querySelector('.mp-menu')!.addEventListener('click',toggleSettings);
  function toggleSettings(){if(!started)return;settings.hidden=!settings.hidden;aiming=false;shot=false;interact=false;touchLook=null;joy.x=joy.y=0;scope.classList.remove('is-active');lastAimVisual=false;root.querySelector('[data-action=aim]')?.setAttribute('aria-pressed','false');for(const k in keys)keys[k]=false;}
  function ammoUI(){ammoText.textContent=String(ammo).padStart(2,'0');reserveText.textContent=reloadTimer>0?' / RELOADING':` / ${reserve}`;}
  function reload(){if(started && !settings.hidden)return;if(started && reloadTimer<=0 && ammo<5 && reserve>0){reloadTimer=3.1;ammoUI();}}
  function exit(){
    if(closed)return;closed=true;SOLO_MISSION.current=null;ac.abort();stopAmbience?.();stopAmbience=null;
    window.removeEventListener('keydown',keydown);cv.removeEventListener('pointerdown',down);window.removeEventListener('pointerup',up);window.removeEventListener('blur',blur);
    cv.removeEventListener('wheel',wheel,true);cv.removeEventListener('pointerdown',td);cv.removeEventListener('pointermove',tm);window.removeEventListener('pointerup',tu);window.removeEventListener('pointercancel',tu);
    for(const k in keys)keys[k]=false;joy.x=joy.y=0;
    dropHeld(p);
    for(const f of [p,target]){
      f.rig.root.removeFromParent();
      if(f.rig.emblem){f.rig.emblem.geometry.dispose();f.rig.emblem.material.dispose();}
      for(const object of [f.bar,f.tag]) if(object) object.traverse((o:any)=>{
        o.geometry?.dispose();
        for(const mat of (Array.isArray(o.material)?o.material:[o.material])) if(mat){mat.map?.dispose();mat.dispose();}
      });
      removeFighter(f);
    }
    Object.assign(cam,previousCam);camTarget.copy(previousTarget);camera.fov=previousFov;camera.position.copy(previousPosition);camera.quaternion.copy(previousRotation);camera.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;
    graphics.dispose();env.dispose();root.remove();onExit();
  }
  function action(kind:string,subject:string){
    const previous=run;run=advanceMission(definition,run,{kind,subject});
    if(run!==previous && Object.keys(run.counts).length>Object.keys(previous.counts).length){
      const completed=definition.objectives.find(o=>run.counts[o.id]&&!previous.counts[o.id]);
      if(completed){feedback.textContent='OBJECTIVE COMPLETE  /  '+completed.text;feedback.classList.add('is-visible');feedbackTimer=3;}
    }
    info();
  }
  function result(){
    started=false;aiming=false;scope.classList.remove('is-active');lastAimVisual=false;root.querySelector('[data-action=aim]')?.setAttribute('aria-pressed','false');stopAmbience?.();stopAmbience=null;panel.style.display='grid';panel.classList.add('mp-debrief');const accuracy=shots?Math.round(hits/shots*100):0;
    panel.innerHTML=`<div><div class="mp-label">OFFLINE PRACTICE / DEBRIEF</div><h1>EXTRACTION<br>COMPLETE</h1><div class="mp-brief-meta">THE LAST WITNESS &nbsp; / &nbsp; HARROW EXCHANGE</div><div class="mp-stats"><div><strong>${Math.floor(run.elapsed/60)}:${String(Math.floor(run.elapsed%60)).padStart(2,'0')}</strong><small>TIME</small></div><div><strong>${Object.keys(run.counts).length}/4</strong><small>OBJECTIVES</small></div><div><strong>${accuracy}%</strong><small>ACCURACY</small></div></div><p class="mp-practice-note">LOCAL PRACTICE · NO REWARDS OR CAMPAIGN PROGRESS</p><div class="mp-result-actions"><button data-action="replay">REPLAY PRACTICE</button><button data-action="return">RETURN TO OPERATIONS</button></div></div>`;
    panel.querySelector('[data-action=return]')!.addEventListener('click',exit);
    panel.querySelector('[data-action=replay]')!.addEventListener('click',()=>{
      run=beginMission(definition);elapsed=0;shots=0;hits=0;ammo=5;reserve=25;reloadTimer=0;cooldown=0;identifyTime=0;aiming=false;interact=false;shot=false;
      p.x=spawn.x;p.z=spawn.z;p.vx=p.vz=0;p.yaw=Math.PI;target.dead=0;target.deadT=0;target.x=witness.x;target.z=witness.z;cam.yaw=0;cam.pitch=.22;camTarget.set(p.x,1.55,p.z);ammoUI();info();
      panel.classList.remove('mp-debrief');panel.style.display='none';started=true;const context=sfxCtx();if(context)stopAmbience=startPracticeAmbience(context);
    });
  }
  // Blend from the normal shoulder camera to an eye-height sight. The rendered centre
  // and the shooting ray both use this camera; there is no second fake target view.
  let sightBlend=0;
  const sightPosition=new T.Vector3(), sightDirection=new T.Vector3(), sightRotation=new T.Quaternion();
  const sightMatrix=new T.Matrix4(), sightTarget=new T.Vector3(), cameraUp=new T.Vector3(0,1,0);
  function updateMissionCamera(dt:number){
    followCamera(dt,p,keys,()=>false);
    sightBlend += ((aiming?1:0)-sightBlend)*(1-Math.exp(-dt*10));
    sightPosition.set(p.x-Math.sin(cam.yaw)*.16,p.y+1.55,p.z-Math.cos(cam.yaw)*.16);
    // The imported rooftop's witness stands on a higher, distant roof; retain the
    // original aiming response for Harrow but allow elevation in this layout.
    sightDirection.set(-Math.sin(cam.yaw),world ? (.22-cam.pitch)*1.5 : (-3.5-(cam.pitch-.22)*35)/50,-Math.cos(cam.yaw)).normalize();
    sightTarget.copy(sightPosition).add(sightDirection);sightMatrix.lookAt(sightPosition,sightTarget,cameraUp);
    sightRotation.setFromRotationMatrix(sightMatrix);
    camera.position.lerp(sightPosition,sightBlend);camera.quaternion.slerp(sightRotation,sightBlend);
    p.rig.root.visible=sightBlend<.92;if(p.gs?.held?.root)p.gs.held.root.visible=sightBlend<.92;
    camera.fov += ((aiming?[40,30,22][zoom]:previousFov)-camera.fov)*Math.min(1,dt*8);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  }
  let lastShadow=0, metricStart=performance.now(), frames=0;
  const runtime={
    update(dt:number){
      if(closed)return;
      world?.update(dt,elapsed,run.counts);
      if(started && settings.hidden){
        run=tickMission(definition,run,dt);elapsed+=dt;cooldown=Math.max(0,cooldown-dt);if(reloadTimer>0){reloadTimer=Math.max(0,reloadTimer-dt);if(reloadTimer===0){const loaded=Math.min(5-ammo,reserve);ammo+=loaded;reserve-=loaded;ammoUI();}}if(feedbackTimer>0 && (feedbackTimer-=dt)<=0)feedback.classList.remove('is-visible');
        const oldX=p.x,oldZ=p.z;playerInput(p,dt);const bounds=world?.bounds || {minX:-11.5,maxX:1.5,minZ:-10.8,maxZ:11.7};p.x=Math.max(bounds.minX,Math.min(bounds.maxX,p.x+p.vx*dt));p.z=Math.max(bounds.minZ,Math.min(bounds.maxZ,p.z+p.vz*dt));
        // Rooftop access housing and equipment block walking, with a small character radius.
        const blocked=(x:number,z:number)=> world ? world.colliders.some(c=>c.category!=='boundary' && c.maxY>.55 && x>c.minX-.3 && x<c.maxX+.3 && z>c.minZ-.3 && z<c.maxZ+.3) : (x < -8.3 && z>6.1 && z<10) || (x < -7.6 && z>-8.2 && z< -5.8) || (x>-4.7 && x< -1.3 && z>5 && z<7);
        if(blocked(p.x,p.z)){
          const x=p.x,z=p.z;
          if(!blocked(x,oldZ)){p.z=oldZ;p.vz=0;}
          else if(!blocked(oldX,z)){p.x=oldX;p.vx=0;}
          else {p.x=oldX;p.z=oldZ;p.vx=p.vz=0;}
        }
        p.y=world?.ramps.find(r=>p.x>=r.minX&&p.x<=r.maxX&&p.z>=r.minZ&&p.z<=r.maxZ)?.getHeight(p.x,p.z) || 0;p.vy=0;p.speed=Math.hypot(p.vx,p.vz);p.gunRaise=aiming;
        if(aiming){const facing=cam.yaw+Math.PI;const diff=Math.atan2(Math.sin(facing-p.yaw),Math.cos(facing-p.yaw));p.yaw+=diff*Math.min(1,dt*12);}
        if(!run.counts.resolve){
          // Patrol between two points and pause at each end, blending through the existing mocap locomotion.
          const phase=elapsed%14; let next=witness.x-1, direction=1, walking=false;
          if(phase>=2&&phase<7){next=witness.x-1+(phase-2)*.4;walking=true;}
          else if(phase>=7&&phase<9)next=witness.x+1;
          else if(phase>=9){next=witness.x+1-(phase-9)*.4;direction=-1;walking=true;}
          target.x=next;target.yaw=direction*Math.PI/2;target.speed=walking?.4:0;
        } else target.speed=0;
        target.z=witness.z;target.y=witness.y;
        // Update camera first so the hit test uses the same view that will be rendered this frame.
        updateMissionCamera(dt);
        // The reticle is a real camera ray, including pitch. Physical cover can occlude the target.
        let onTarget=false;
        if(aiming&&!run.counts.resolve){
          camera.getWorldDirection(aimDirection);raycaster.set(camera.position,aimDirection);targetVolume.center.set(target.x,witness.y+1.2,target.z);
          if(raycaster.ray.intersectSphere(targetVolume,aimPoint)){
            raycaster.far=camera.position.distanceTo(aimPoint);onTarget=raycaster.intersectObjects(occluders,false).length===0;raycaster.far=Infinity;
          }
        }
        if(onTarget!==lastTargetVisual){cross.textContent=onTarget?'◇':'+';cross.style.color=onTarget?'#e9bc75':'#fff';lastTargetVisual=onTarget;}
        if(aiming!==lastAimVisual){scope.classList.toggle('is-active',aiming);lastAimVisual=aiming;}
        if(run.counts.intel&&!run.counts.identify&&onTarget){identifyTime+=dt;if(identifyTime>1.1)action('identify','witness');}else if(!run.counts.identify)identifyTime=Math.max(0,identifyTime-dt*.5);
        const canUse=(!run.counts.intel&&Math.hypot(p.x-terminal.x,p.z-terminal.z)<(world?2.65:1.9))||(!!run.counts.resolve&&Math.hypot(p.x-extraction.x,p.z-extraction.z)<(world?3.1:1.9));contextPrompt.hidden=!canUse;touchUse.hidden=!canUse;contextPrompt.querySelector('b')!.textContent=run.counts.resolve?'EXTRACT':'ACCESS TERMINAL';
        if(interact){if(!run.counts.intel&&Math.hypot(p.x-terminal.x,p.z-terminal.z)<(world?2.65:1.9))action('interact','signal-terminal');else if(run.counts.resolve&&Math.hypot(p.x-extraction.x,p.z-extraction.z)<(world?3.1:1.9)){action('reach','extraction');if(run.status==='completed')result();}interact=false;}
        if(shot){if(cooldown<=0 && ammo>0 && reloadTimer<=0){shots++;ammo--;ammoUI();cooldown=1.2;const c=sfxCtx();if(c){initGunSound(c);playAt('sniper',p.x,p.z);}if(p.gs)p.gs.kick=1;if(onTarget&&run.counts.identify&&!run.counts.resolve){hits++;target.dead=1;target.deadT=0;action('resolve','contract');}}shot=false;}
        if(target.dead>0)target.deadT+=dt;
      }
      if(!started || settings.hidden){const pGround=p.y,tGround=target.y;p.y=0;target.y=0;pose(p,dt);pose(target,dt);p.y=pGround;target.y=tGround;p.rig.root.position.y=pGround;target.rig.root.position.y=tGround;
        // City culling is paused during Solo, so its last visibility decision may be stale.
        p.rig.human.model.visible=true;target.rig.human.model.visible=true;
      }
      if(!started) updateMissionCamera(dt);
      // Coarse read-only telemetry for browser playthroughs, not a source of authority.
      const debugNow=performance.now();if(debugNow-lastDebugUpdate>100){
        lastDebugUpdate=debugNow;projected.set(target.x,witness.y+1.35,target.z).project(camera);
        root.dataset.practiceState=JSON.stringify({x:p.x,z:p.z,yaw:cam.yaw,pitch:cam.pitch,zoom,aiming,targetX:target.x,counts:run.counts,status:run.status,projected:{x:projected.x,y:projected.y}});
      }
    },
    render(){
      const now=performance.now();if(now-lastShadow>env.scene.userData.shadowInterval){renderer.shadowMap.needsUpdate=true;lastShadow=now;}graphics.render();frames++;
      if(now-metricStart>=3000){root.dataset.renderMetrics=JSON.stringify({fps:frames*1000/(now-metricStart),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles});frames=0;metricStart=now;}
    }
  };
  SOLO_MISSION.current=runtime;
  return {dispose:exit};
}
