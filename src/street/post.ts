// Post-processing for the slice: ambient occlusion (GTAO), bloom on lamps, signs and lit windows, a restrained grade
// (vignette, slight cool shadows / warm highlights, fine grain), then tone mapping and sRGB output.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const Grade = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.42 }, uGrain: { value: 0.018 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain; varying vec2 vUv;
    float gh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 3.1) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // split tone: cool in the shadows, warm in the highlights (dusk, sodium/LED mix)
      c *= mix(vec3(0.9, 0.96, 1.1), vec3(1.1, 1.0, 0.86), smoothstep(0.03, 0.5, l));
      c = mix(vec3(l), c, 1.08); // a little more saturation
      vec2 q = vUv - 0.5;
      c *= 1.0 - uVig * dot(q, q) * 2.2;
      c += (gh(vUv * 1000.0) - 0.5) * uGrain * (0.3 + l);
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }`,
};

export class Post {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  gtao: GTAOPass | null = null;
  grade: ShaderPass;
  constructor(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, opts: { ao: boolean }) {
    const size = renderer.getSize(new T.Vector2());
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    if (opts.ao) {
      this.gtao = new GTAOPass(scene, camera, size.x, size.y);
      this.gtao.output = GTAOPass.OUTPUT.Default;
      this.gtao.blendIntensity = 0.85;
      this.gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
      this.composer.addPass(this.gtao);
    }
    this.bloom = new UnrealBloomPass(new T.Vector2(size.x, size.y), 0.3, 0.4, 1.3);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(Grade);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }
  setSize(w: number, h: number) {
    this.composer.setSize(w, h);
  }
  render(t: number) {
    this.grade.uniforms.uTime.value = t % 100;
    this.composer.render();
  }
}
