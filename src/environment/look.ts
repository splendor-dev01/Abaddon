// The W 125th St slice's look, brought to the whole game (docs/visual/08 §8.10). Three parts:
//  1. Image-based lighting from the CC0 Poly Haven HDRI "Modern Evening Street" (the slice's light source): every
//     PBR material in the city picks up its ambient light and reflections. Its strength follows the game clock.
//  2. A sky dome that keeps the game's time-of-day colours (env.ts) but takes its clouds from the CC0 HDRI
//     "Cedar Bridge Sunset 2", so the sky has real structure at every hour instead of a flat gradient.
//  3. Post-processing from the slice: bloom on lamps, signs and lit windows, and the slice's colour grade. Off on
//     the "low" quality setting, which renders exactly as before.
// Everything is optional at run time: if the HDRIs fail to load, the game keeps its previous lighting.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SH } from './shadows';
import { LEGACY_LIGHT, camera, hemi, renderer, scene } from '../core/renderer';
import { ENV, envHooks, sky, skyU } from './env';
import { loadRGBE } from '../street/sky';
import { isTouch } from '../core/util';

const BASE = import.meta.env.BASE_URL + 'assets/street/';
export const LOOK = { ready: false, envK: 1, post: null as EffectComposer | null, bloom: null as UnrealBloomPass | null, grade: null as ShaderPass | null, ao: null as GTAOPass | null };

const Grade = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.38 }, uGrain: { value: 0.014 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain; varying vec2 vUv;
    float gh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 3.1) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c *= mix(vec3(0.9, 0.96, 1.1), vec3(1.1, 1.0, 0.86), smoothstep(0.03, 0.5, l));
      c = mix(vec3(l), c, 1.08);
      vec2 q = vUv - 0.5;
      c *= 1.0 - uVig * dot(q, q) * 2.2;
      c += (gh(vUv * 1000.0) - 0.5) * uGrain * (0.3 + l);
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }`,
};

/** Sky shader: env.ts colours and sun, with cloud structure from the sky HDRI. */
function skyMaterial(tex: T.Texture, scale: number) {
  const u = Object.assign(skyU, { tSky: { value: tex }, uScale: { value: scale }, uCloud: { value: 1 } });
  return new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: u,
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 top,hor,sun,sunCol; uniform float sunAmt, uScale, uCloud; uniform sampler2D tSky;
      void main(){
        vec3 d = normalize(vP);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 c = mix(hor, top, smoothstep(0.0, 0.6, pow(h, 0.75)));
        if (d.y < 0.0) c = hor * 0.92;
        // clouds: the photo's brightness relative to its mean, so the game's colours stay in charge of the hour
        float u = atan(d.z, d.x) * 0.15915494 + 0.5;
        float v = asin(h) / 1.5707963;
        vec3 ph = texture2D(tSky, vec2(u, max(v, 0.004))).rgb * uScale;
        float lum = dot(ph, vec3(0.2126, 0.7152, 0.0722));
        float k = clamp(lum / 0.55, 0.25, 2.2);
        vec3 cl = c * mix(vec3(1.0), ph / max(lum, 1e-3), 0.35) * k;
        c = mix(c, cl, uCloud * smoothstep(-0.02, 0.08, d.y));
        float s = max(dot(d, normalize(sun)), 0.0);
        c += sunCol * (pow(s, 6.0) * 0.32 + pow(s, 60.0) * 0.45) * sunAmt + vec3(1.0, 0.95, 0.82) * pow(s, 1400.0) * sunAmt * 1.6;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

export async function initLook() {
  try {
    const manifest = await (await fetch(BASE + 'assets.json')).json();
    const eq = await loadRGBE(manifest.hdri.env.file);
    const pm = new T.PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(eq).texture;
    pm.dispose();
    eq.dispose();
    const skyTex = await new T.TextureLoader().loadAsync(BASE + manifest.hdri.sky.file);
    skyTex.colorSpace = T.SRGBColorSpace;
    skyTex.wrapS = T.RepeatWrapping;
    sky.material = skyMaterial(skyTex, manifest.hdri.sky.scale);
    LOOK.ready = true;
  } catch (e) {
    console.warn('City look: HDRI lighting unavailable, keeping the previous lighting', e);
  }
  // phones render straight to the screen: the bloom chain alone is about ten extra full-screen passes in half-float
  // targets, more than the whole scene costs a phone GPU (tone mapping still happens in every material)
  if (!isTouch) buildPost();
}

function buildPost() {
  const size = renderer.getSize(new T.Vector2());
  // the composer's own targets have no multisampling, so without this the renderer's antialias is lost and every
  // edge in the city shows stair steps: render the scene into a 4x multisampled half-float target instead
  const rt = new T.WebGLRenderTarget(size.x, size.y, { type: T.HalfFloatType, samples: 4 });
  const c = new EffectComposer(renderer, rt);
  c.addPass(new RenderPass(scene, camera));
  // ground-truth ambient occlusion, ULTRA shadows only (environment/shadows.ts): it draws the scene a second time for
  // normals and depth, so it is a desktop extra. Small radius and a partial blend: contact darkening where walls meet
  // the pavement and under cars, not black corners, and never in place of the sun's shadows.
  LOOK.ao = new GTAOPass(scene, camera, size.x, size.y);
  LOOK.ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.6, thickness: 1.2, scale: 1, samples: 12 });
  LOOK.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  LOOK.ao.blendIntensity = 0.55;
  LOOK.ao.enabled = !!(SH.p && SH.p.ao);
  c.addPass(LOOK.ao);
  SH.onChange.push(() => LOOK.ao && (LOOK.ao.enabled = !!(SH.p && SH.p.ao)));
  LOOK.bloom = new UnrealBloomPass(new T.Vector2(size.x, size.y), 0.28, 0.45, 1.25);
  c.addPass(LOOK.bloom);
  LOOK.grade = new ShaderPass(Grade);
  c.addPass(LOOK.grade);
  c.addPass(new OutputPass());
  LOOK.post = c;
  resizeLook();
}

export function resizeLook() {
  if (!LOOK.post) return;
  const s = renderer.getSize(new T.Vector2());
  LOOK.post.setPixelRatio(renderer.getPixelRatio());
  LOOK.post.setSize(s.x, s.y);
}

/** Render the city: through the post chain unless the quality setting is "low". */
export function renderCity(t: number) {
  if (LOOK.post && ENV.quality !== 'low') {
    LOOK.grade!.uniforms.uTime.value = t % 100;
    LOOK.post.render();
  } else renderer.render(scene, camera);
}

// time of day: the HDRI is a dusk street, so its light is scaled to the hour (full by day, a little at night where
// street lamps and windows take over), and the old flat hemisphere fill is reduced where the HDRI now supplies it
envHooks.push((day, night) => {
  if (!LOOK.ready) return;
  const rain = ENV.rain ? 0.7 : 1;
  (scene as any).environmentIntensity = (0.03 + 0.84 * day + 0.08 * (1 - night)) * rain * ENV.fillK;
  // bloom is for light sources: by day sunlit paint and concrete pass the old threshold and haze the whole frame
  if (LOOK.bloom) {
    LOOK.bloom.threshold = 1.0 + 3.5 * day;
    LOOK.bloom.strength = 0.12 + 0.22 * (1 - day);
  }
  hemi.intensity *= 0.55;
  if (skyU && (skyU as any).uCloud) (skyU as any).uCloud.value = ENV.rain ? 0.5 : 1;
  void LEGACY_LIGHT;
});
