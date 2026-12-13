// Two cheap touches that make characters sit in the scene and read against it (docs/research/graphics-and-textures.md):
//  - a soft contact shadow under each person, so feet touch the ground even where the sun's shadow map is coarse;
//  - a rim of sky light along each person's silhouette, so a dark outfit separates from a dark street.
// Both cost one small draw call or a few shader instructions per person and run on phones too.
import * as T from 'three';
import { envHooks, skyU } from '../environment/env';
import { SH } from '../environment/shadows';

/** Rim colour shared by every character material, set from the sky's horizon colour by the clock. */
const RIM = { uRimCol: { value: new T.Color(0.2, 0.22, 0.26) } };
envHooks.push((day: number, night: number) => {
  const hor = (skyU as any).hor?.value as T.Color;
  if (hor) RIM.uRimCol.value.copy(hor).multiplyScalar(0.1 + 0.3 * day + 0.06 * (1 - night));
});

/** Add the sky rim to a lit (standard or physical) material, keeping any shader patch it already has. */
export function addRim(m: T.Material) {
  if (!m || (m as any).userData.rim || !(m as any).isMeshStandardMaterial) return;
  (m as any).userData.rim = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    prev && prev.call(m, sh, r);
    sh.uniforms.uRimCol = RIM.uRimCol;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimCol;')
      .replace(
        '#include <opaque_fragment>',
        `{ // light from the sky behind the person, strongest where the surface turns away from the camera
          float rimF = pow(1.0 - saturate(dot(normal, geometryViewDir)), 4.0);
          outgoingLight += uRimCol * (0.4 + 0.6 * diffuseColor.rgb) * rimF;
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|rim';
  m.needsUpdate = true;
}

let blobTex: T.Texture = null;
function blobTexture() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  blobTex = new T.CanvasTexture(c);
  return blobTex;
}
const blobGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let blobMat: T.MeshBasicMaterial = null;

/** A soft dark disc on the ground under a person (child of their root, which stands on the ground). */
export function contactShadow() {
  blobMat ||= new T.MeshBasicMaterial({
    color: 0x000000,
    alphaMap: blobTexture(),
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const m = new T.Mesh(blobGeo, blobMat.clone());
  m.name = 'contact_shadow';
  m.position.y = 0.02;
  m.scale.set(0.95, 1, 0.95);
  m.renderOrder = 1;
  m.frustumCulled = false;
  return m;
}
const _v = new T.Vector3();
/**
 * Keep the disc under the hips, smaller and fainter as they rise off the ground (jumps, falls). When people cast real
 * sun shadows (any shadow profile but Off) the disc is only the occlusion right at the feet, where shadow maps are too
 * coarse to darken the ground: small and faint. With shadows off it stays the person's only grounding.
 */
export function placeContactShadow(blob: T.Mesh, root: T.Object3D, hips: T.Object3D, scale: number) {
  if (!hips) return;
  hips.getWorldPosition(_v);
  root.worldToLocal(_v);
  const lift = Math.max(0, _v.y - 0.95 * scale);
  const k = Math.max(0, 1 - lift / 1.4);
  blob.position.x = _v.x;
  blob.position.z = _v.z;
  const real = SH.profile !== 'off';
  (blob.material as T.MeshBasicMaterial).opacity = (real ? 0.3 : 0.5) * k;
  const s = (real ? 0.62 : 0.95) * scale * (0.7 + 0.3 * k);
  blob.scale.set(s, 1, s);
}
