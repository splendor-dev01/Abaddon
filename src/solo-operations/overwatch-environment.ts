// User-created OVERWATCH // DUSK scene, adapted for offline Solo practice only.
import * as T from 'three';
import { renderer } from '../core/renderer';
import { isTouch, LITE } from '../core/util';
import { loadMissionEnvironment } from './environment';
import { createMaterialLibrary, updateTerminalScreenCanvas } from './overwatch/textures';
import { createDuskSky } from './overwatch/sky';
import { buildArchitecture } from './overwatch/props/architecture';
import { buildHvacSystems } from './overwatch/props/hvac';
import { buildPipesAndCatwalk } from './overwatch/props/pipesAndCatwalk';
import { buildTacticalProps } from './overwatch/props/tactical';
import { buildCityEnvironment } from './overwatch/city';
import { batchStatic } from './overwatch/batch-static';

export async function loadOverwatchEnvironment(signal:AbortSignal) {
  return loadMissionEnvironment('overwatch-rooftop', (env, abort) => {
    const scene=env.scene;
    const low=LITE || (isTouch && ((navigator as Navigator & {deviceMemory?:number}).deviceMemory || 4)<=3);
    scene.userData.quality=low?'low':'standard'; scene.userData.shadowInterval=low?800:400;
    scene.background=new T.Color(0x172436);scene.fog=new T.FogExp2(0x293246,.0039);
    const mats=createMaterialLibrary(renderer.capabilities.getMaxAnisotropy());
    env.own(()=>mats.dispose());
    const sky=createDuskSky(renderer); env.own(()=>sky.dispose());scene.add(sky.mesh);scene.environment=sky.envMap;
    const arch=buildArchitecture(mats), hvac=buildHvacSystems(mats), pipes=buildPipesAndCatwalk(mats), tactical=buildTacticalProps(mats), city=buildCityEnvironment(mats);
    const rooftop=new T.Group();rooftop.name='overwatch-playable-rooftop';rooftop.add(arch.group,hvac.group,pipes.group,tactical.group);
    scene.add(rooftop,city.group);
    // Keep moving parts independent; consolidate compatible opaque static geometry.
    const dynamic=[...arch.swayNodes.map(s=>s.node),...hvac.spinningFans.map(f=>f.node),tactical.terminalWhip,tactical.windsockPivot,...tactical.intelItems.map(item=>item.group),city.targetDishPivot,city.helicopter.root];
    const batchedGeometry=new Set([...batchStatic(rooftop,dynamic),...batchStatic(city.group,dynamic)]);
    // Own generated geometry and cloned city materials/textures as well as the material library.
    env.own(()=>{
      const geometries=new Set<T.BufferGeometry>(batchedGeometry), materials=new Set<T.Material>(), textures=new Set<T.Texture>();
      for(const root of [rooftop,city.group]) root.traverse(object=>{
        const renderable=object as T.Mesh;
        if(renderable.geometry)geometries.add(renderable.geometry);
        const material=renderable.material;if(!material)return;
        for(const mat of (Array.isArray(material)?material:[material])) {
          materials.add(mat);
          for(const v of Object.values(mat))if(v instanceof T.Texture)textures.add(v);
        }
      });
      geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());
    });
    if(abort.aborted)throw new DOMException('Mission loading cancelled.','AbortError');
    const ambient=new T.HemisphereLight(0x6b92c9,0x2d241f,.96);scene.add(ambient);
    const moon=new T.DirectionalLight(0xffa062,2.75);moon.position.copy(sky.sunDirection).multiplyScalar(55);moon.castShadow=true;
    moon.shadow.mapSize.set(low?512:1024,low?512:1024);Object.assign(moon.shadow.camera,{left:-35,right:35,top:35,bottom:-35,near:.5,far:140});scene.add(moon);
    const sunset=new T.DirectionalLight(0x8caee0,.7);sunset.position.set(20,20,-30);scene.add(sunset);
    const textures:T.Texture[]=[];for(const v of Object.values(mats))if(v instanceof T.Texture)textures.push(v);
    scene.userData.graphics={ambient,moon,sunset,textures};
    const occluders:T.Object3D[]=[];rooftop.traverse(object=>{if(object instanceof T.Mesh && object.visible && object.castShadow)occluders.push(object)});
    city.group.traverse(object=>{if(object instanceof T.Mesh && object.visible && !Array.isArray(object.material) && !object.material.transparent && object.material.colorWrite)occluders.push(object);});
    scene.userData.occluders=occluders;
    const heliTarget=new T.Vector3(),heliLook=new T.Vector3();let lastTerminalUpdate=-1;
    scene.userData.overwatch={
      bounds:{minX:-13.1,maxX:13.1,minZ:-10.1,maxZ:10.1},
      spawn:{x:-5.6,z:6.8},terminal:{x:tactical.terminalPosition.x,z:tactical.terminalPosition.z},
      extraction:{x:tactical.extractionPosition.x,z:tactical.extractionPosition.z},
      target:{x:24,z:-76.8,y:11.15},
      colliders:[...arch.colliders,...hvac.colliders,...pipes.colliders,...tactical.colliders], ramps:pipes.ramps,
      update(dt:number,elapsed:number,counts:Record<string,number>){
        sky.update(elapsed);for(const fan of hvac.spinningFans)fan.node.rotation[fan.axis]+=fan.speed*dt;
        for(const s of arch.swayNodes){s.node.rotation.z=Math.sin(elapsed*1.9+s.phase)*s.amp;s.node.rotation.x=Math.cos(elapsed*1.3+s.phase)*s.amp*.6;}
        tactical.terminalWhip.rotation.z=Math.sin(elapsed*2.4)*.018;
        tactical.windsockPivot.rotation.y=-.35+Math.sin(elapsed*1.8)*.14;
        for(const b of [...arch.beacons,...city.faaBeacons]){const pulse=Math.pow(Math.max(0,Math.sin(elapsed*2.1+b.phase)),8);b.mat.emissiveIntensity=.4+pulse*4.6;(b.sprite.material as T.SpriteMaterial).opacity=.08+pulse*.82;}
        city.trafficSystem.update(elapsed);city.targetDishPivot.rotation.y=Math.sin(elapsed*.28)*.22;
        const stage=counts.resolve?'extract':counts.intel?'acquire':'terminal';
        if(elapsed<lastTerminalUpdate || elapsed-lastTerminalUpdate>.1){updateTerminalScreenCanvas(mats.terminalScreenCanvas,mats.terminalScreenTexture,stage,0,elapsed,0);lastTerminalUpdate=elapsed;}
        tactical.terminalBeaconMat.emissive.set(counts.intel?'#10b981':'#22d3ee');
        for(let i=0;i<tactical.lzBeacons.length;i++){const b=tactical.lzBeacons[i],wave=Math.pow(Math.max(0,Math.sin(elapsed*5.4-i*1.1)),3);b.mat.emissive.set(counts.resolve?'#10b981':'#b45309');b.mat.emissiveIntensity=counts.resolve?1.8+wave*5.2:.45;(b.sprite.material as T.SpriteMaterial).opacity=counts.resolve?.35+wave*.6:.14;}
        tactical.lzLight.intensity+=( (counts.resolve?14:0)-tactical.lzLight.intensity)*Math.min(1,dt*3);
        const heli=city.helicopter;heli.mainRotor.rotation.y+=dt*28;heli.tailRotor.rotation.x+=dt*42;
        if(counts.resolve){heliTarget.set(26.5+Math.sin(elapsed*.6)*1.4,13.2+Math.sin(elapsed*1.1)*.65,-1.5+Math.cos(elapsed*.5)*1.6);heliLook.set(8.8,1,-1.2);}
        else {const angle=elapsed*.085-.6;heliTarget.set(Math.cos(angle)*148,52+Math.sin(elapsed*.35)*3,Math.sin(angle)*148-25);heliLook.set(Math.cos(angle+.08)*148,52,Math.sin(angle+.08)*148-25);}
        heli.root.position.lerp(heliTarget,Math.min(1,dt*(counts.resolve?.55:1.2)));heli.root.lookAt(heliLook);
      }
    };
  },signal);
}
