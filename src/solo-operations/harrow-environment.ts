/* Original in-progress mission scene. It uses mission-owned resources, not the live city scene. */
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadMissionEnvironment, type MissionEnvironment } from './environment';
import { LITE, isTouch } from '../core/util';
import { WallBuf, missionFacadeMaterial, cityStyle } from '../world/cityFacade';

export async function loadHarrowEnvironment(signal: AbortSignal): Promise<MissionEnvironment> {
  return loadMissionEnvironment('harrow-rooftops', async (env, abort) => {
    const scene=env.scene;
    const lowQuality=LITE || (isTouch && ((navigator as Navigator & {deviceMemory?:number}).deviceMemory || 4)<=3);
    scene.userData.quality=lowQuality?'low':'standard';
    scene.userData.shadowInterval=lowQuality?800:400;
    scene.background=new T.Color(0x172436); scene.fog=new T.FogExp2(0x26364c,.0035);
    const geometries: T.BufferGeometry[]=[], materials: T.Material[]=[];
    env.own(()=>{for(const g of geometries)g.dispose(); for(const m of materials)m.dispose();});
    const box=new T.BoxGeometry(1,1,1); geometries.push(box);
    const material=(color:number,roughness=.8,metalness=0,emissive=0)=>{const m=new T.MeshStandardMaterial({color,roughness,metalness,emissive,emissiveIntensity:emissive ? .7 : 0});materials.push(m);return m;};
    const concrete=material(0x555c60), dark=material(0x222b32), steel=material(0x404e57,.52,.72), glass=material(0x314658,.2,.65), warm=material(0x88765d,.6,.1,0x73512e), tar=material(0x34383b,.76,.08), marker=material(0x387e79,.4,.4,0x1d5550);
    // Original procedural surface wear: local textures, no licensed reference imagery.
    function surface(seed0:number, base:number, contrast:number) {
      const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d')!;
      let n=seed0;const random=()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
      const image=g.createImageData(256,256);for(let i=0;i<image.data.length;i+=4){const v=Math.max(0,Math.min(255,base+(random()-.5)*contrast));image.data[i]=v;image.data[i+1]=v;image.data[i+2]=v;image.data[i+3]=255;}g.putImageData(image,0,0);
      g.strokeStyle='rgba(35,35,35,.18)';g.lineWidth=1;for(let i=0;i<28;i++){const x=random()*256,y=random()*256;g.beginPath();g.moveTo(x,y);g.lineTo(x+random()*35,y+random()*4);g.stroke();}
      const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(3,3);env.own(()=>t.dispose());return t;
    }
    // Reuse the existing game's CC0 Poly Haven texture library, with owned texture objects.
    // Procedural fallbacks keep the mission usable if an asset cannot load.
    async function photo(id:string, repeat:number, seed:number) {
      try {
        const texture=await new T.TextureLoader().loadAsync(import.meta.env.BASE_URL+'assets/textures/'+id+'.jpg');
        texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(repeat,repeat);texture.colorSpace=T.SRGBColorSpace;
        env.own(()=>texture.dispose());return texture;
      } catch { return surface(seed,190,28); }
    }
    // Use matched CC0 colour and normal maps, so wear reacts to scene lighting
    // instead of being painted flat onto the roof and access housing.
    async function streetMap(id:string, channel:'d'|'n'|'arm', repeat:number) {
      try {
        const texture=await new T.TextureLoader().loadAsync(import.meta.env.BASE_URL+'assets/street/tex/'+id+'_'+channel+'.jpg');
        texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.repeat.set(repeat,repeat);
        if(channel==='d')texture.colorSpace=T.SRGBColorSpace;
        env.own(()=>texture.dispose());return texture;
      } catch { return null; }
    }
    const [roofColor,roofNormal,roofArm,wallColor,wallNormal]=await Promise.all([
      streetMap('asphalt_02','d',5),streetMap('asphalt_02','n',5),streetMap('asphalt_02','arm',5),
      streetMap('concrete_wall_003','d',2),streetMap('concrete_wall_003','n',2)
    ]);
    concrete.map=wallColor || await photo('concrete_wall_003',2,19);
    concrete.normalMap=wallNormal;concrete.normalScale.set(.45,.45);
    tar.map=roofColor || await photo('asphalt_02',5,87);
    tar.normalMap=roofNormal;tar.normalScale.set(.5,.5);tar.roughnessMap=roofArm;
    steel.map=surface(38,210,22);
    const occluders:T.Object3D[]=[];scene.userData.occluders=occluders;
    // Separate shadowed structural meshes from decorative ones, both batched by material.
    // InstancedMesh raycasting retains cover checks for every shadow-casting instance.
    const staticBoxes=new Map<T.Material,T.Matrix4[]>(), shadowBoxes=new Map<T.Material,T.Matrix4[]>();
    const cube=(mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,shadow=true)=>{
      const matrix=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion(),new T.Vector3(w,h,d));
      const batches=shadow?shadowBoxes:staticBoxes;const group=batches.get(mat)||[];group.push(matrix);batches.set(mat,group);
    };
    const ambient=new T.HemisphereLight(0x849bb8,0x20201e,1.8);scene.add(ambient);
    const moon=new T.DirectionalLight(0xb4cced,2.1);moon.position.set(-25,45,16);moon.castShadow=true;moon.shadow.mapSize.set(lowQuality?512:1024,lowQuality?512:1024);Object.assign(moon.shadow.camera,{left:-35,right:35,top:35,bottom:-35,near:.5,far:110});scene.add(moon);
    const sunset=new T.DirectionalLight(0xe59870,.8);sunset.position.set(38,8,-40);scene.add(sunset);
    scene.userData.graphics={ambient,moon,sunset,textures:[concrete.map,tar.map,steel.map,roofNormal,roofArm,wallNormal].filter(Boolean)};
    // Optional Solo-only trial: replace the existing HVAC block without changing the
    // established movement bounds. A failed load keeps the original geometry.
    let overwatchHvac: T.Group | null = null;
    if (new URLSearchParams(location.search).get('overwatchPreview') === '1') {
      try {
        const model = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'assets/solo-operations/overwatch/hvac-ahu.glb');
        overwatchHvac = model.scene;
        const owned = overwatchHvac;
        env.own(() => {
          const geometry = new Set<T.BufferGeometry>(), mats = new Set<T.Material>(), textures = new Set<T.Texture>();
          owned.traverse(object => {
            if (!(object instanceof T.Mesh)) return;
            geometry.add(object.geometry);
            for (const mat of (Array.isArray(object.material) ? object.material : [object.material])) {
              mats.add(mat);
              for (const value of Object.values(mat)) if (value instanceof T.Texture) textures.add(value);
            }
          });
          geometry.forEach(item => item.dispose());
          textures.forEach(item => item.dispose());
          mats.forEach(item => item.dispose());
        });
        if (abort.aborted) throw new DOMException('Mission loading cancelled.', 'AbortError');
      } catch (error) {
        if (abort.aborted) throw error;
        console.warn('Overwatch HVAC trial unavailable; using the original unit.', error);
        overwatchHvac = null;
      }
    }
    // Playable roof spans exactly the authority's current movement bounds.
    cube(tar,-5, -.35,.5,14,.7,24);cube(concrete,-12,.55,.5,.6,1.1,24);cube(concrete,2,.55,.5,.6,1.1,24);cube(concrete,-5,.55,12.3,14,1.1,.6);cube(concrete,-5,.55,-11.3,14,1.1,.6);
    // Rooftop access, vents, braces and repeating metal parapet cap.
    cube(concrete,-10,1.4,8,2.5,2.8,3);cube(steel,-10,1.3,6.45,1.15,2.1,.12);cube(dark,-10,2.85,8,3,.18,3.4);
    if (overwatchHvac) {
      overwatchHvac.name='overwatch-hvac-trial';
      overwatchHvac.position.set(-9.8,0,-7);overwatchHvac.scale.set(.65,.7,.58);
      overwatchHvac.traverse(object=>{if(object instanceof T.Mesh){object.castShadow=true;object.receiveShadow=true;occluders.push(object);}});
      scene.add(overwatchHvac);
    } else {
      cube(steel,-9,.6,-7,2.1,1.2,1.6);cube(dark,-9,1.23,-7,2.15,.12,1.65);
      for(let i=0;i<5;i++)cube(steel,-9.7+i*.35,1.31,-7,.16,.08,1.3,false);
    }
    cube(steel,-3,.42,6,2.2,.84,1.1);cube(dark,-3,.88,6,2.25,.08,1.15,false);
    // Seams, service conduits and equipment trim add scale while keeping the path clear.
    for(let i=0;i<7;i++)cube(dark,-5,.008,-9+i*3,13.2,.016,.035,false);
    for(let i=0;i<6;i++)cube(dark,-11.5+i*.44,1.0,-6.14,.22,.09,.06,false);
    for(let i=0;i<5;i++)cube(dark,-3.85+i*.42,.35,6.57,.22,.42,.04,false);
    cube(steel,1.53,.12,-1,.08,.16,18,false);cube(steel,1.4,.28,-1,.08,.16,18,false);
    cube(dark,-10,1.4,6.37,1.28,2.25,.08,false);cube(steel,-10,1.4,6.31,1.04,2,.04,false);
    cube(warm,-9.6,1.3,6.27,.07,.07,.06,false);
    for(let i=0;i<5;i++)cube(steel,-11.5+i*2.2,1.27,-11.05,.06,.14,.35,false);
    cube(steel,-12,1.16,.5,.7,.13,24.2,false);cube(steel,2,1.16,.5,.7,.13,24.2,false);
    // Rain-darkened patches are mission-owned geometry, not a background image.
    // Keep them just above the roof so the reflections read from the actual play camera.
    const puddleMask=document.createElement('canvas');puddleMask.width=puddleMask.height=256;
    const pc=puddleMask.getContext('2d')!;pc.clearRect(0,0,256,256);
    let wetSeed=971;const wetRandom=()=>{wetSeed=(Math.imul(wetSeed,1664525)+1013904223)>>>0;return wetSeed/4294967296;};
    pc.fillStyle='#000';pc.fillRect(0,0,256,256);
    for(let n=0;n<22;n++){
      const x=wetRandom()*256,y=wetRandom()*256,rx=4+wetRandom()*18,ry=2+wetRandom()*7;
      pc.fillStyle=`rgb(${55+Math.floor(wetRandom()*80)},${55+Math.floor(wetRandom()*80)},${55+Math.floor(wetRandom()*80)})`;
      pc.beginPath();for(let i=0;i<14;i++){const a=i*Math.PI*2/14,r=.55+wetRandom()*.65,px=x+Math.cos(a)*rx*r,py=y+Math.sin(a)*ry*r;if(!i)pc.moveTo(px,py);else pc.lineTo(px,py);}pc.closePath();pc.fill();
    }
    const wetMap=new T.CanvasTexture(puddleMask);env.own(()=>wetMap.dispose());
    const wetMaterial=new T.MeshStandardMaterial({color:0x8099a5,metalness:.45,roughness:.25,transparent:true,opacity:.22,alphaMap:wetMap,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});materials.push(wetMaterial);
    const wetGeometry=new T.PlaneGeometry(13.5,23.3);geometries.push(wetGeometry);
    const wetPlane=new T.Mesh(wetGeometry,wetMaterial);wetPlane.rotation.x=-Math.PI/2;wetPlane.position.set(-5,.012,.5);wetPlane.receiveShadow=true;scene.add(wetPlane);
    // An illuminated access light, conduits and service fittings add depth to the rear roof.
    const lamp=material(0xc4a67e,.45,.1,0xc07838);cube(lamp,-9.4,2.35,6.24,.4,.15,.08,false);
    const serviceLight=new T.PointLight(0xffaa62,5,7,2);serviceLight.position.set(-9.4,2.35,6);scene.add(serviceLight);
    for(let i=0;i<5;i++){cube(steel,-11.25,1.6-i*.22,6.24,.38,.045,.08,false);}
    // HVAC grilles on the existing unit: concentric fan housings and safety bars are real 3D geometry.
    if (!overwatchHvac) {
      const fanBase=new T.CylinderGeometry(.34,.34,.055,16);geometries.push(fanBase);
      const fans=new T.InstancedMesh(fanBase,dark,4);for(let i=0;i<4;i++){const m=new T.Matrix4().makeTranslation(-9.55+(i%2)*1.05,1.34,-7.42+Math.floor(i/2)*.82);fans.setMatrixAt(i,m);}fans.instanceMatrix.needsUpdate=true;scene.add(fans);env.own(()=>fans.dispose());
      for(let i=0;i<4;i++){const x=-9.55+(i%2)*1.05,z=-7.42+Math.floor(i/2)*.82;cube(steel,x,1.38,z,.62,.035,.035,false);cube(steel,x,1.38,z,.035,.035,.62,false);}
    }
    // Signal terminal and extraction indicator are physical objects, not HUD-only markers.
    cube(steel,-6,.55,-4,.95,1.1,.65);cube(marker,-6,1.16,-4,.8,.08,.5,false);
    cube(marker,-9,.035,9,1.8,.07,1.8,false);
    // Opposite roof where the fictional character will stand.
    cube(concrete,9,-2,-15,16,4,12);cube(dark,9,.12,-15,16,.24,12);cube(concrete,9,.65,-8.9,16,1.1,.35);
    // Mission-owned architectural geometry, shaded with ABADDON's existing Midtown façade system.
    // Each street block has setbacks, a distinct style, cornices and rooftop plant. The wall
    // mesh is merged by distance row; its shared city material/textures are never disposed here.
    let seed=705;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const missionWalls=missionFacadeMaterial();materials.push(missionWalls);
    for(let row=0;row<3;row++) {
      const walls=new WallBuf(), z=-35-row*31; let x=-94;
      for(let i=0;i<13;i++) {
        if(abort.aborted) throw new DOMException('Mission loading cancelled.','AbortError');
        const width=10+rand()*5,depth=9+rand()*4,height=(row===0?22:34)+rand()*(row===0?18:40);
        const center=x+width/2; x+=width+2.5+rand()*3;
        if(row===0 && (i===5 || i===8)) continue;
        const style=cityStyle({id:1200+row*31+i,h:height,v:(i+row*3)%7});
        style.gf=-30; // these façades are above a street well below the player's roof
        const tier=(cx:number,cz:number,w:number,d:number,bottom:number,top:number)=>{
          const l=cx-w/2,r=cx+w/2,f=cz+d/2,b=cz-d/2;
          walls.quad(l,f,r,f,bottom,top,0,w,false,0,1,style,top);
          walls.quad(r,f,r,b,bottom,top,0,d,false,1,0,style,top);
          walls.quad(r,b,l,b,bottom,top,0,w,false,0,-1,style,top);
          walls.quad(l,b,l,f,bottom,top,0,d,false,-1,0,style,top);
          cube(concrete,cx,top+.05,cz,w+.25,.12,d+.25,false);
        };
        const base=-30, setback=height*.68;
        tier(center,z,width,depth,base,setback);
        const inset=i%3===0?1.7:.55;
        tier(center+(i%2?.45:-.45),z,width-inset*2,depth-inset*2,setback,height-8);
        cube(steel,center,height-7.55,z,width+.25,.25,depth+.25,false);
        if(i%3===0){cube(dark,center,height-6.9,z,3,1.1,2,false);cube(steel,center,height-6.25,z,3.3,.2,2.3,false);}
        if(i%5===0){cube(steel,center+2,height-5.1,z,.1,4.5,.1,false);cube(steel,center+2,height-3.6,z,2.2,.1,.1,false);}
        // Balconies and fire-escape platforms project in front of near residential facades.
        if(row===0&&i%3===1)for(let floor=0;floor<3;floor++){
          const y=-1+floor*3.6;cube(concrete,center-width*.25,y,z+depth/2+.55,width*.3,.12,1.1,false);
          cube(steel,center-width*.25,y+1,z+depth/2+1.05,width*.3,.07,.07,false);
          for(let post=0;post<4;post++)cube(steel,center-width*.4+post*width*.1,y+.5,z+depth/2+1.05,.06,1,.06,false);
        }
      }
      const wallGeometry=walls.geometry();geometries.push(wallGeometry);
      const mesh=new T.Mesh(wallGeometry,missionWalls);mesh.name='harrow-architecture-'+row;mesh.receiveShadow=true;scene.add(mesh);
    }
    // Explicitly opted-in, mission-only asset trial; Live and ordinary practice remain unchanged.
    if(new URLSearchParams(location.search).get('ccityPreview')==='1') {
      const model=await new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'assets/solo-operations/ccity/ccity-preview.glb');
      const city=model.scene;city.name='ccity-asset-trial';city.scale.setScalar(.01);city.position.set(220,-8,50);
      city.traverse((object)=>{if(object instanceof T.Mesh){object.receiveShadow=true;}});
      scene.add(city);scene.userData.ccityPreview=true;
      env.own(()=>{city.traverse((object)=>{if(object instanceof T.Mesh){object.geometry.dispose();for(const m of (Array.isArray(object.material)?object.material:[object.material])){for(const v of Object.values(m))if(v instanceof T.Texture)v.dispose();m.dispose();}}});});
    }
    // A lower street occupies the gap between the exchange and the first city block.
    // These are real meshes at street elevation, visible through the roofline and setbacks.
    const road=material(0x272c30,.98), pavement=material(0x646765,.96), lane=material(0xbba879,.9);
    const signal=material(0x9c7040,.5,.1,0x8b5525);
    cube(road,0,-30.2,-23,190,.35,12,false);
    for(const z of [-29.5,-16.5])cube(pavement,0,-29.95,z,190,.25,1.8,false);
    for(let x=-90;x<90;x+=5){cube(lane,x,-29.99,-23,2.5,.03,.09,false);}
    for(let x=-84;x<90;x+=18){
      cube(steel,x,-27.5,-28.7,.15,5,.15,false);cube(steel,x,-25.05,-28, .12,.12,1.5,false);
      cube(signal,x,-25.15,-27.25,.45,.18,.28,false);
      cube(dark,x+3,-29.45,-28.9,.7,1,.7,false);
    }
    // Scaled-down street traffic silhouettes: stationary dressing, not simulated vehicles.
    for(const [x,z,col] of [[-48,-21,0x3a5059],[-8,-25,0x665a52],[36,-21,0x465159],[75,-25,0x514642]] as [number,number,number][]){
      const body=material(col,.55,.35);cube(body,x,-29.36,z,3.5,.7,1.5,false);cube(glass,x-.2,-28.85,z,1.7,.42,1.3,false);
      for(const dx of [-1.15,1.15])for(const dz of [-.72,.72])cube(dark,x+dx,-29.65,z+dz,.55,.45,.18,false);
    }
    // A water tank and pipework sit at the roof edge, leaving the navigable corridor clear.
    const tankGeo=new T.CylinderGeometry(1.0,1.0,2.2,16);geometries.push(tankGeo);
    const tank=new T.Mesh(tankGeo,steel);tank.position.set(.4,2.1,7.8);tank.castShadow=true;tank.receiveShadow=true;scene.add(tank);
    const lidGeo=new T.ConeGeometry(1.05,.38,16);geometries.push(lidGeo);
    const lid=new T.Mesh(lidGeo,dark);lid.position.set(.4,3.39,7.8);lid.castShadow=true;scene.add(lid);
    for(const x of [-.35,1.15])for(const z of [7.05,8.55])cube(steel,x,.55,z,.13,1.1,.13,false);
    for(let i=0;i<4;i++)cube(steel,1.5,1.3,-8+i*4,.08,2.6,.08,false);
    cube(steel,1.5,2.6,-2,.08,.08,12,false);
    // Low profile roof fixtures, strips and painted safety markings; do not obstruct objectives.
    const stripe=material(0x9d7946,.9);for(let i=0;i<4;i++)cube(stripe,-6.9+i*.6,.012,-5.1,.3,.025,.08,false);
    const red=material(0x8c4d37,.8,.2);cube(red,-11.55,1.75,2,.35,.55,.25,false);
    cube(dark,-11.45,1.45,-1,.5,.8,.32,false);cube(steel,-11.16,1.45,-1,.06,.65,.22,false);
    // Duct supports, cable trays and service racks create usable foreground depth without crossing the player route.
    for(let i=0;i<8;i++){const z=-9+i*2.1;cube(steel,1.36,.27,z,.65,.10,.09,false);cube(dark,1.15,.20,z,.12,.38,.12,false);}
    for(let i=0;i<6;i++){const z=-8+i*.3;cube(dark,-9,1.27,z,1.7,.04,.08,false);}
    cube(steel,-10.9,.3,3.3,1.4,.6,.8,false);cube(dark,-10.9,.63,3.3,1.48,.08,.9,false);
    for(let i=0;i<4;i++)cube(steel,-11.3+i*.25,.72,3.3,.08,.1,.76,false);
    for(let i=0;i<5;i++){cube(steel,-11.65,.35,-3+i*.55,.12,.5,.12,false);}
    // Opposite-roof plant and framed glass give the fictional target a setting rather than an empty platform.
    cube(steel,13,.8,-15,3,1.6,2);cube(dark,13,1.65,-15,3.1,.12,2.1,false);
    for(let i=0;i<6;i++)cube(dark,11.9+i*.42,1.73,-15,.18,.08,1.7,false);
    cube(concrete,3,.6,-16,2,1.2,2);cube(glass,3,1.5,-16,1.6,.65,1.6,false);
    // Service ductwork, cooling equipment and antenna masts on the opposite building.
    // Located away from the witness patrol and the established sightline.
    cube(steel,14.6,.52,-18.6,3.4,1.04,1.3,false);cube(dark,14.6,1.08,-18.6,3.5,.1,1.4,false);
    for(let i=0;i<8;i++)cube(steel,13.1+i*.43,1.15,-18.6,.06,.08,1.15,false);
    cube(steel,16.2,.35,-16.8,.65,.7,3.1,false);cube(steel,15.8,.35,-15.3,1.45,.7,.65,false);
    for(let i=0;i<4;i++){cube(dark,15.7,.8,-15.9+i*.55,.78,.08,.08,false);}
    cube(dark,15.5,2.4,-19.5,.12,4.8,.12,false);cube(steel,15.5,4.35,-19.5,1.5,.07,.07,false);
    cube(steel,15.5,3.75,-19.5,1.15,.07,.07,false);
    for(let i=0;i<4;i++)cube(steel,14.95+i*.36,3.75,-19.5,.04,1.2,.04,false);
    for(const [batches,casts] of [[staticBoxes,false],[shadowBoxes,true]] as [Map<T.Material,T.Matrix4[]>,boolean][]) for(const [mat,matrices] of batches) {
      const inst=new T.InstancedMesh(box,mat,matrices.length);matrices.forEach((matrix,i)=>inst.setMatrixAt(i,matrix));inst.instanceMatrix.needsUpdate=true;inst.castShadow=casts;inst.receiveShadow=true;scene.add(inst);if(casts)occluders.push(inst);env.own(()=>inst.dispose());
    }
    scene.userData.missionPoints={spawn:{x:-8,z:6},terminal:{x:-6,z:-4},target:{x:8,z:-12},extraction:{x:-9,z:9}};
  },signal);
}
