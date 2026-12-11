// Small indexed-geometry builder for the street slice: quads and boxes with normals, metric UVs (1 unit = 1 m;
// each material scales its textures by their real-world size), linear vertex colours and optional extra attributes.
import * as T from 'three';

export type V3 = [number, number, number];
export type Extra = Record<string, number[]>; // attribute name -> per-vertex value (same for the 4 corners)

export class MeshBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  extra: Record<string, { size: number; data: number[] }> = {};
  constructor(extra: Record<string, number> = {}) {
    for (const k in extra) this.extra[k] = { size: extra[k], data: [] };
  }
  get count() {
    return this.pos.length / 3;
  }
  vert(p: V3, n: V3, u: number, v: number, c: V3, ex?: Extra, exUV?: Record<string, number[]>) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.col.push(c[0], c[1], c[2]);
    for (const k in this.extra) {
      const e = this.extra[k];
      const val = (exUV && exUV[k]) || (ex && ex[k]);
      for (let i = 0; i < e.size; i++) e.data.push(val ? val[i] : 0);
    }
  }
  /** Quad p0 p1 p2 p3 counter-clockwise seen from the front (bottom-left, bottom-right, top-right, top-left). */
  quad(p0: V3, p1: V3, p2: V3, p3: V3, n: V3, uvs: number[], c: V3, ex?: Extra, perVert?: Record<string, number[][]>) {
    const b = this.count;
    const P = [p0, p1, p2, p3];
    for (let i = 0; i < 4; i++) {
      let pv: Record<string, number[]> | undefined;
      if (perVert) {
        pv = {};
        for (const k in perVert) pv[k] = perVert[k][i];
      }
      this.vert(P[i], n, uvs[2 * i], uvs[2 * i + 1], c, ex, pv);
    }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** Triangle with explicit vertices (used for polygon caps). */
  tri(p0: V3, p1: V3, p2: V3, n: V3, uvs: number[], c: V3) {
    const b = this.count;
    this.vert(p0, n, uvs[0], uvs[1], c);
    this.vert(p1, n, uvs[2], uvs[3], c);
    this.vert(p2, n, uvs[4], uvs[5], c);
    this.idx.push(b, b + 1, b + 2);
  }
  /**
   * Oriented box. o = centre of the bottom face; t = unit right axis (horizontal), n = unit outward axis (horizontal);
   * size w (along t), h (up), d (along n). UVs are metric. skip: faces to leave out ('b' bottom, 't' top, 'k' back).
   */
  box(o: V3, t: V3, n: V3, w: number, h: number, d: number, c: V3, skip = '', ex?: Extra) {
    const P = (a: number, y: number, z: number): V3 => [o[0] + t[0] * a + n[0] * z, o[1] + y, o[2] + t[2] * a + n[2] * z];
    const a0 = -w / 2,
      a1 = w / 2,
      z0 = -d / 2,
      z1 = d / 2;
    const nt: V3 = [-t[0], 0, -t[2]],
      nn: V3 = [-n[0], 0, -n[2]];
    // front (+n)
    this.quad(P(a0, 0, z1), P(a1, 0, z1), P(a1, h, z1), P(a0, h, z1), n, [a0, 0, a1, 0, a1, h, a0, h], c, ex);
    if (!skip.includes('k')) this.quad(P(a1, 0, z0), P(a0, 0, z0), P(a0, h, z0), P(a1, h, z0), nn, [a1, 0, a0, 0, a0, h, a1, h], c, ex);
    // right (+t) and left (-t)
    this.quad(P(a1, 0, z1), P(a1, 0, z0), P(a1, h, z0), P(a1, h, z1), t, [z1, 0, z0, 0, z0, h, z1, h], c, ex);
    this.quad(P(a0, 0, z0), P(a0, 0, z1), P(a0, h, z1), P(a0, h, z0), nt, [z0, 0, z1, 0, z1, h, z0, h], c, ex);
    if (!skip.includes('t')) this.quad(P(a0, h, z1), P(a1, h, z1), P(a1, h, z0), P(a0, h, z0), [0, 1, 0], [a0, z1, a1, z1, a1, z0, a0, z0], c, ex);
    if (!skip.includes('b')) this.quad(P(a0, 0, z0), P(a1, 0, z0), P(a1, 0, z1), P(a0, 0, z1), [0, -1, 0], [a0, z0, a1, z0, a1, z1, a0, z1], c, ex);
  }
  /** Axis-free box between two points (for bars, rails, ladder sides): square section of side s. */
  bar(a: V3, b: V3, s: number, c: V3) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz) || 1e-6;
    const d: V3 = [dx / L, dy / L, dz / L];
    const up: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = norm(cross(d, up)),
      v = cross(u, d);
    const h = s / 2;
    const corner = (p: V3, i: number): V3 => {
      const su = i === 0 || i === 3 ? -h : h,
        sv = i < 2 ? -h : h;
      return [p[0] + u[0] * su + v[0] * sv, p[1] + u[1] * su + v[1] * sv, p[2] + u[2] * su + v[2] * sv];
    };
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const nrm = norm([
        u[0] * ((i === 0 || i === 3 ? -1 : 1) + (j === 0 || j === 3 ? -1 : 1)) + v[0] * ((i < 2 ? -1 : 1) + (j < 2 ? -1 : 1)),
        u[1] * ((i === 0 || i === 3 ? -1 : 1) + (j === 0 || j === 3 ? -1 : 1)) + v[1] * ((i < 2 ? -1 : 1) + (j < 2 ? -1 : 1)),
        u[2] * ((i === 0 || i === 3 ? -1 : 1) + (j === 0 || j === 3 ? -1 : 1)) + v[2] * ((i < 2 ? -1 : 1) + (j < 2 ? -1 : 1)),
      ]);
      this.quad(corner(a, i), corner(b, i), corner(b, j), corner(a, j), nrm, [0, 0, 0, L, s, L, s, 0], c);
    }
  }
  /** Append another builder's geometry. */
  merge(o: MeshBuilder) {
    const b = this.count;
    this.pos.push(...o.pos);
    this.nor.push(...o.nor);
    this.uv.push(...o.uv);
    this.col.push(...o.col);
    for (const i of o.idx) this.idx.push(i + b);
    for (const k in this.extra) {
      const src = o.extra[k];
      if (src) this.extra[k].data.push(...src.data);
      else for (let i = 0; i < o.count * this.extra[k].size; i++) this.extra[k].data.push(0);
    }
  }
  build(): T.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
    for (const k in this.extra) g.setAttribute(k, new T.Float32BufferAttribute(this.extra[k].data, this.extra[k].size));
    g.setIndex(this.count > 65535 ? new T.Uint32BufferAttribute(this.idx, 1) : new T.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
export function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function norm(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
/** sRGB hex -> linear [r, g, b] (colour management is off in this project; see src/core/util.ts). */
export function lin(hex: number, k = 1): V3 {
  const f = (c: number) => {
    c /= 255;
    return (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)) * k;
  };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scale3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
