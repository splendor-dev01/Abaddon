// Wet ground for the street slice: darker, glossier surfaces after rain, puddles in the low spots of the scanned
// height map, rain ripples in the puddles, the planar reflection (reflect.ts) mixed in with Fresnel, and the baked
// pools of light that shop windows and street lamps throw on the pavement (lightpool.ts).
import * as T from 'three';

export const WET = {
  tLight: { value: null as T.Texture | null }, // lightly blurred reflection (puddles)
  tSoft: { value: null as T.Texture | null }, // strongly blurred reflection (wet film)
  uRes: { value: new T.Vector2(1, 1) },
  uWet: { value: 1 }, // 0 dry .. 1 just rained
  uRain: { value: 0 }, // ripple strength
  uTime: { value: 0 },
  tPool: { value: null as T.Texture | null },
  uPoolBox: { value: new T.Vector4(0, 0, 1, 1) }, // x0, z0, 1/w, 1/h
  uPoolK: { value: 1.8 },
};

export type WetOpts = { height?: T.Texture; heightSize?: number; puddle?: number; film?: number; joints?: number; darken?: number };

export function wetGround(m: T.MeshStandardMaterial, o: WetOpts = {}) {
  const u = {
    ...WET,
    tHeight: { value: o.height || null },
    uHSize: { value: 1 / (o.heightSize || 3) },
    uPuddle: { value: o.puddle ?? 0.5 },
    uFilm: { value: o.film ?? 0.35 },
    uJoints: { value: o.joints ?? 0 },
    uDarken: { value: o.darken ?? 0.62 },
  };
  const hasH = !!o.height;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGW;
        uniform sampler2D tLight, tSoft, tPool${hasH ? ', tHeight' : ''};
        uniform vec2 uRes; uniform float uWet, uRain, uTime, uHSize, uPuddle, uFilm, uJoints, uDarken, uPoolK;
        uniform vec4 uPoolBox;
        float wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float puddleMask() {
          ${hasH ? 'float h = texture2D(tHeight, vGW.xz * uHSize).r;' : 'float h = 0.5;'}
          // large-scale variation so puddles cluster (gutters, dips) instead of tiling with the texture
          float big = sin(vGW.x * 0.21 + sin(vGW.z * 0.37) * 1.7) * 0.5 + 0.5;
          big *= sin(vGW.z * 0.29 + vGW.x * 0.05) * 0.5 + 0.5;
          float th = mix(0.2, 0.62, uPuddle) * (0.55 + 0.9 * big);
          return smoothstep(th + 0.04, th - 0.06, h) * uWet;
        }
        vec2 ripples(vec2 p) {
          vec2 acc = vec2(0.0);
          for (int k = 0; k < 3; k++) {
            vec2 cell = floor(p * 1.6 + float(k) * 0.37);
            vec2 f = fract(p * 1.6 + float(k) * 0.37) - 0.5;
            float r = wh(cell + float(k) * 7.1);
            vec2 c = vec2(wh(cell + 1.3), wh(cell + 2.7)) - 0.5;
            float t = fract(uTime * 0.9 + r);
            float d = length(f - c * 0.6);
            float ring = sin((d - t * 0.45) * 60.0) * smoothstep(0.0, 0.05, t) * (1.0 - t) * smoothstep(0.45 * t + 0.08, 0.45 * t, d);
            acc += normalize(f - c * 0.6 + 1e-4) * ring;
          }
          return acc * 0.06;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float pud = puddleMask();
        ${o.joints ? `{ // scored joints of 5-ft concrete sidewalk flags
          vec2 g = abs(fract(vGW.xz / 1.524) - 0.5);
          float j = smoothstep(0.494, 0.4985, max(g.x, g.y));
          diffuseColor.rgb *= 1.0 - 0.45 * j * uJoints;
        }` : ''}
        diffuseColor.rgb *= mix(1.0, uDarken, uWet) * mix(1.0, 0.8, pud);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.55, uWet);
        roughnessFactor = mix(roughnessFactor, 0.04, pud);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // puddles are flat water; rain rings disturb them
        vec3 flatN = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        normal = normalize(mix(normal, flatN, pud * 0.85));
        vec2 rp = ripples(vGW.xz) * uRain * pud;
        normal = normalize(normal + (viewMatrix * vec4(rp.x, 0.0, rp.y, 0.0)).xyz);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec2 pu = (vGW.xz - uPoolBox.xy) * uPoolBox.zw;
        if (pu.x > 0.0 && pu.x < 1.0 && pu.y > 0.0 && pu.y < 1.0) totalEmissiveRadiance += diffuseColor.rgb * texture2D(tPool, pu).rgb * uPoolK;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{ // planar reflection, distorted by the surface normal, weighted by Fresnel
          vec3 V = normalize(cameraPosition - vGW);
          vec3 Nw = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(Nw, V), 0.0, 1.0), 5.0);
          vec2 suv = gl_FragCoord.xy / uRes;
          vec2 dist = Nw.xz * (0.045 * (1.0 - pud * 0.6)) + rp * 0.5;
          vec3 rl = texture2D(tLight, suv + dist).rgb;
          vec3 rs = texture2D(tSoft, suv + dist * 1.6).rgb;
          float wFilm = uFilm * uWet * mix(0.35, 1.0, fres);
          float wPud = pud * mix(0.55, 1.0, fres);
          vec3 refl = mix(rs, rl, clamp(pud * 1.4, 0.0, 1.0));
          float w = clamp(wFilm * (1.0 - pud) + wPud, 0.0, 0.95);
          outgoingLight = outgoingLight * (1.0 - w * 0.85) + refl * w;
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'wet-' + (hasH ? 'h' : 'n') + (o.joints ? 'j' : '');
  m.userData.wet = u;
  return m;
}
