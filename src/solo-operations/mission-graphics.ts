import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

type Preset = 'low'|'balanced'|'high'|'ultra';
const SETTINGS = {
  low:      {scale:.6, shadow:0,    distance:100, aniso:1, lighting:.75, detail:1, post:false},
  balanced: {scale:.8, shadow:512,  distance:145, aniso:2, lighting:.9,  detail:2, post:false},
  high:     {scale:1,  shadow:1024, distance:210, aniso:4, lighting:1,   detail:3, post:true},
  ultra:    {scale:1.2,shadow:2048, distance:300, aniso:8, lighting:1,   detail:3, post:true},
} satisfies Record<Preset,{scale:number;shadow:number;distance:number;aniso:number;lighting:number;detail:number;post:boolean}>;

/** Mission-only renderer changes, restored when returning to the city. */
export function createMissionGraphics(renderer:T.WebGLRenderer, scene:T.Scene, camera:T.PerspectiveCamera, root:HTMLElement, settings:HTMLElement){
  const original={ratio:renderer.getPixelRatio(),shadow:renderer.shadowMap.enabled,far:camera.far};
  const {ambient,moon,sunset,textures}=scene.userData.graphics as {ambient:T.HemisphereLight;moon:T.DirectionalLight;sunset:T.DirectionalLight;textures:T.Texture[]};
  const fog=scene.fog as T.FogExp2;
  const label=document.createElement('label');label.className='mp-quality';label.textContent='QUALITY ';
  const select=document.createElement('select');select.setAttribute('aria-label','Graphics quality');
  for(const preset of Object.keys(SETTINGS)){const option=document.createElement('option');option.value=preset;option.textContent=preset.toUpperCase();select.append(option);}label.append(select);settings.append(label);
  let composer:EffectComposer|null=null, grade:ShaderPass|null=null, current:Preset='balanced';
  function disposePost(){if(!composer)return;for(const p of composer.passes)p.dispose();composer.dispose();composer=null;grade=null;}
  function setupPost(){
    if(composer)return;
    composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));
    grade=new ShaderPass({uniforms:{tDiffuse:{value:null}},vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){vec4 c=texture2D(tDiffuse,vUv); vec2 p=vUv-.5; float vignette=1.0-0.28*dot(p,p); gl_FragColor=vec4(c.rgb*vignette,c.a);}'});
    composer.addPass(grade);composer.addPass(new OutputPass());
  }
  function resize(){const size=renderer.getSize(new T.Vector2());renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2)*SETTINGS[current].scale);renderer.setSize(size.x,size.y,false);if(composer){composer.setPixelRatio(renderer.getPixelRatio());composer.setSize(size.x,size.y);}}
  function apply(preset:Preset){
    current=preset;const s=SETTINGS[preset];select.value=preset;root.dataset.graphicsPreset=preset;
    renderer.shadowMap.enabled=!!s.shadow;renderer.shadowMap.needsUpdate=true;
    if(s.shadow && moon.shadow.mapSize.x!==s.shadow){moon.shadow.map?.dispose();moon.shadow.map=null;moon.shadow.mapSize.set(s.shadow,s.shadow);}
    ambient.intensity=1.8*s.lighting;moon.intensity=2.1*s.lighting;sunset.intensity=.8*s.lighting;sunset.visible=preset!=='low';
    camera.far=s.distance;camera.updateProjectionMatrix();fog.density=preset==='low'?.012:preset==='balanced'?.008:.0035;
    for(const t of textures){t.anisotropy=Math.min(s.aniso,renderer.capabilities.getMaxAnisotropy());t.magFilter=preset==='low'?T.NearestFilter:T.LinearFilter;t.needsUpdate=true;}
    for(let row=0;row<3;row++){const mesh=scene.getObjectByName('harrow-architecture-'+row);if(mesh)mesh.visible=!scene.userData.ccityPreview && row<s.detail;}
    if(s.post)setupPost();else disposePost();resize();
  }
  select.addEventListener('change',()=>apply(select.value as Preset));window.addEventListener('resize',resize);apply(current);
  return {render(){if(composer)composer.render();else renderer.render(scene,camera);},dispose(){window.removeEventListener('resize',resize);disposePost();label.remove();renderer.setPixelRatio(original.ratio);const size=renderer.getSize(new T.Vector2());renderer.setSize(size.x,size.y,false);renderer.shadowMap.enabled=original.shadow;renderer.shadowMap.needsUpdate=true;camera.far=original.far;camera.updateProjectionMatrix();}};
}
