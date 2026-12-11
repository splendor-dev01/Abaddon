// Low-detail building blocks, merged into large chunks so the whole distant city costs a handful of draw calls.
//
// Far blocks used to be one group each (walls + roofs: two draw calls), shown or hidden one by one as their detailed
// versions stream in and out around the player: several hundred draw calls a frame for the skyline alone. Here the
// blocks are built exactly as before, then merged into chunks. Each vertex keeps its block's number, and a tiny
// texture says which blocks are hidden: the vertex shader moves a hidden block's triangles out of view. The geometry,
// materials and look are unchanged; only the number of draw calls goes down.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The handle stored in place of a block's group: setting `visible` shows or hides that block in its chunk. */
export type MergedHandle = { visible: boolean };

export class MergedBlocks {
  private U = { uTileHide: { value: null as T.DataTexture | null }, uTileN: { value: 1 } };
  private data: Uint8Array;
  private variants = new Map<T.Material, T.Material>();
  private buckets = new Map<string, { mat: T.Material; geos: T.BufferGeometry[] }>();
  private n = 0;
  constructor(
    private name: string,
    private max: number,
    private chunk: number,
  ) {
    this.data = new Uint8Array(max * 4);
    const tex = new T.DataTexture(this.data, max, 1, T.RGBAFormat, T.UnsignedByteType);
    tex.magFilter = tex.minFilter = T.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.U.uTileHide.value = tex;
    this.U.uTileN.value = max;
  }
  /** The same material plus the per-block hide test in the vertex shader (one shared shader for every instance). */
  private variant(m: any): T.Material {
    let c = this.variants.get(m);
    if (c) return c;
    c = m.clone() as T.Material;
    const ob = m.onBeforeCompile,
      U = this.U;
    const key = m.customProgramCacheKey.bind(m);
    c.onBeforeCompile = (sh: any, r: any) => {
      ob.call(m, sh, r);
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aTile; uniform sampler2D uTileHide; uniform float uTileN;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nif (texture2D(uTileHide, vec2((aTile + 0.5) / uTileN, 0.5)).r > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);',
        );
    };
    c.customProgramCacheKey = () => key() + '-tilehide';
    this.variants.set(m, c);
    return c;
  }
  /** Take a built block (its meshes are moved into the chunks) and return the handle that shows or hides it. */
  add(g: T.Object3D, x: number, z: number): MergedHandle {
    const index = this.n++;
    if (index >= this.max) throw new Error(this.name + ': more blocks than planned');
    const ci = Math.floor(x / this.chunk),
      cj = Math.floor(z / this.chunk);
    g.updateMatrixWorld(true);
    g.traverse((o: any) => {
      if (!o.isMesh) return;
      const geo = (o.geometry as T.BufferGeometry).clone();
      (o.geometry as T.BufferGeometry).dispose();
      geo.applyMatrix4(o.matrixWorld);
      geo.setAttribute('aTile', new T.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(index), 1));
      const key = ci + ',' + cj + ':' + o.material.uuid + ':' + (geo.index ? 'i' : 'n') + ':' + Object.keys(geo.attributes).sort().join();
      let b = this.buckets.get(key);
      if (!b) this.buckets.set(key, (b = { mat: o.material, geos: [] }));
      b.geos.push(geo);
    });
    let vis = true;
    const data = this.data,
      tex = this.U.uTileHide.value!;
    return {
      get visible() {
        return vis;
      },
      set visible(v: boolean) {
        if (v === vis) return;
        vis = v;
        data[index * 4] = v ? 0 : 255;
        tex.needsUpdate = true;
      },
    };
  }
  /** Merge the blocks into chunk meshes and add them to the scene. */
  finish(scene: T.Object3D) {
    for (const b of this.buckets.values()) {
      const geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos);
      if (!geo) {
        console.warn(this.name + ': a chunk could not be merged');
        continue;
      }
      if (geo !== b.geos[0]) for (const g of b.geos) g.dispose();
      geo.computeBoundingSphere();
      const m = new T.Mesh(geo, this.variant(b.mat));
      m.name = this.name;
      m.matrixAutoUpdate = false;
      scene.add(m);
    }
    this.buckets.clear();
  }
}
