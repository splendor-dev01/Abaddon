// Baked light on the pavement: every shop window, street lamp and subway globe of the slice throws a pool of light
// on the ground. Hundreds of real-time lights would be too slow in WebGL, so their footprint is painted once into a
// texture that the ground shader adds (wet.ts), and only the few sources nearest the player get real point lights
// (so characters walking past are lit by them too).
import * as T from 'three';
import { Lights } from './facades';
import { WET } from './wet';

export const POOL_BOX = { x0: -200, x1: 350, z0: -60, z1: 60 };
export const POOL = { ppm: 4 }; // texels per metre (the game uses fewer over its larger districts)

export function bakeLightPool(lights: Lights) {
  const PPM = POOL.ppm;
  const W = (POOL_BOX.x1 - POOL_BOX.x0) * PPM,
    H = (POOL_BOX.z1 - POOL_BOX.z0) * PPM;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  for (const l of lights) {
    if (l.i <= 0) continue;
    const x = (l.x - POOL_BOX.x0) * PPM,
      y = (l.z - POOL_BOX.z0) * PPM,
      r = l.r * PPM;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const col = (a: number) => `rgba(${Math.round(l.c[0] * 255)},${Math.round(l.c[1] * 255)},${Math.round(l.c[2] * 255)},${a})`;
    const k = Math.min(1, l.i);
    gr.addColorStop(0, col(0.75 * k));
    gr.addColorStop(0.35, col(0.38 * k));
    gr.addColorStop(0.7, col(0.08 * k));
    gr.addColorStop(1, col(0));
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.NoColorSpace;
  t.flipY = false; // canvas row 0 = z0
  t.minFilter = T.LinearFilter;
  t.generateMipmaps = false;
  WET.tPool.value = t;
  WET.uPoolBox.value.set(POOL_BOX.x0, POOL_BOX.z0, 1 / (POOL_BOX.x1 - POOL_BOX.x0), 1 / (POOL_BOX.z1 - POOL_BOX.z0));
  return t;
}

/** A small set of real point lights that follow the light sources nearest the player. */
export class LightRig {
  lights: T.PointLight[] = [];
  /** 0 by day .. 1 at night: lamps and shop light switched on with the clock. */
  scale = 1;
  constructor(scene: T.Scene, public sources: Lights, n = 6) {
    for (let i = 0; i < n; i++) {
      const l = new T.PointLight(0xffffff, 0, 9, 2);
      l.castShadow = false;
      scene.add(l);
      this.lights.push(l);
    }
  }
  update(x: number, z: number) {
    const best = this.sources
      .filter((s) => s.i > 0)
      .map((s) => [s, (s.x - x) ** 2 + (s.z - z) ** 2] as const)
      .sort((a, b) => a[1] - b[1])
      .slice(0, this.lights.length);
    this.lights.forEach((l, i) => {
      const b = best[i];
      if (!b) {
        l.intensity = 0;
        return;
      }
      const s = b[0];
      l.position.set(s.x, s.y, s.z);
      l.color.setRGB(s.c[0], s.c[1], s.c[2]);
      l.distance = s.r * 1.6;
      l.intensity = s.i * (s.kind === 'lamp' ? 20 : 7) * this.scale;
    });
  }
}
