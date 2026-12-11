// Small indexed-geometry builder for the street slice: quads and boxes with normals, metric UVs (1 unit = 1 m;
// each material scales its textures by their real-world size), linear vertex colours and optional extra attributes.
import * as T from 'three';

export type V3 = [number, number, number];
export type Extra = Record<string, number[]>; // attribute name -> per-vertex value (same for the 4 corners)

/** A growable typed array: far cheaper than pushing numbers into a JS array and converting at the end. */
class Grow<A extends Float32Array | Uint32Array> {
  n = 0;
  constructor(public a: A) {}
  room(k: number) {
    if (this.n + k <= this.a.length) return;
    let len = this.a.length * 2 || 64;
    while (len < this.n + k) len *= 2;
    const b = new (this.a.constructor as any)(len) as A;
    b.set(this.a.subarray(0, this.n));
    this.a = b;
  }
  view() {
    return this.a.subarray(0, this.n) as A;
  }
}
const f32 = (n = 256) => new Grow(new Float32Array(n));

export class MeshBuilder {
  pos = f32(768);
  nor = f32(768);
  uv = f32(512);
  col = f32(768);
  idx = new Grow(new Uint32Array(384));
  extra: Record<string, { size: number; data: Grow<Float32Array> }> = {};
  ek: string[] = [];
  constructor(extra: Record<string, number> = {}) {
    for (const k in extra) this.extra[k] = { size: extra[k], data: f32() };
    this.ek = Object.keys(this.extra);
  }
  get count() {
    return this.pos.n / 3;
  }
  vert(p: V3, n: V3, u: number, v: number, c: V3, ex?: Extra, exUV?: Record<string, number[]>) {
    const P = this.pos,
      N = this.nor,
      U = this.uv,
      C = this.col;
    P.room(3);
    N.room(3);
    U.room(2);
    C.room(3);
    let i = P.n;
    P.a[i] = p[0];
    P.a[i + 1] = p[1];
    P.a[i + 2] = p[2];
    P.n = i + 3;
    i = N.n;
    N.a[i] = n[0];
    N.a[i + 1] = n[1];
    N.a[i + 2] = n[2];
    N.n = i + 3;
    i = U.n;
    U.a[i] = u;
    U.a[i + 1] = v;
    U.n = i + 2;
    i = C.n;
    C.a[i] = c[0];
    C.a[i + 1] = c[1];
    C.a[i + 2] = c[2];
    C.n = i + 3;
    for (let j = 0; j < this.ek.length; j++) {
      const k = this.ek[j];
      const e = this.extra[k];
      const val = (exUV && exUV[k]) || (ex && ex[k]);
      const D = e.data;
      D.room(e.size);
      for (let q = 0; q < e.size; q++) D.a[D.n + q] = val ? val[q] : 0;
      D.n += e.size;
    }
  }
  private tri3(a: number, b: number, c: number) {
    const I = this.idx;
    I.room(3);
    I.a[I.n] = a;
    I.a[I.n + 1] = b;
    I.a[I.n + 2] = c;
    I.n += 3;
  }
  /** Quad p0 p1 p2 p3 counter-clockwise seen from the front (bottom-left, bottom-right, top-right, top-left). */
  quad(p0: V3, p1: V3, p2: V3, p3: V3, n: V3, uvs: number[], c: V3, ex?: Extra, perVert?: Record<string, number[][]>) {
    const b = this.count;
    if (perVert) {
      const P = [p0, p1, p2, p3];
      for (let i = 0; i < 4; i++) {
        const pv: Record<string, number[]> = {};
        for (const k in perVert) pv[k] = perVert[k][i];
        this.vert(P[i], n, uvs[2 * i], uvs[2 * i + 1], c, ex, pv);
      }
    } else {
      this.vert(p0, n, uvs[0], uvs[1], c, ex);
      this.vert(p1, n, uvs[2], uvs[3], c, ex);
      this.vert(p2, n, uvs[4], uvs[5], c, ex);
      this.vert(p3, n, uvs[6], uvs[7], c, ex);
    }
    this.tri3(b, b + 1, b + 2);
    this.tri3(b, b + 2, b + 3);
  }
  /** Triangle with explicit vertices (used for polygon caps). */
  tri(p0: V3, p1: V3, p2: V3, n: V3, uvs: number[], c: V3) {
    const b = this.count;
    this.vert(p0, n, uvs[0], uvs[1], c);
    this.vert(p1, n, uvs[2], uvs[3], c);
    this.vert(p2, n, uvs[4], uvs[5], c);
    this.tri3(b, b + 1, b + 2);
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
    const cat = (d: Grow<Float32Array>, s: Float32Array) => {
      d.room(s.length);
      d.a.set(s, d.n);
      d.n += s.length;
    };
    cat(this.pos, o.pos.view());
    cat(this.nor, o.nor.view());
    cat(this.uv, o.uv.view());
    cat(this.col, o.col.view());
    const oi = o.idx.view();
    this.idx.room(oi.length);
    for (let i = 0; i < oi.length; i++) this.idx.a[this.idx.n + i] = oi[i] + b;
    this.idx.n += oi.length;
    for (const k in this.extra) {
      const src = o.extra[k];
      const n = o.count * this.extra[k].size;
      if (src) cat(this.extra[k].data, src.data.view());
      else cat(this.extra[k].data, new Float32Array(n));
    }
  }
  build(): T.BufferGeometry {
    const g = new T.BufferGeometry();
    // exact-size copies (slice), so the GPU upload and memory hold no unused capacity
    g.setAttribute('position', new T.BufferAttribute(this.pos.view().slice(), 3));
    g.setAttribute('normal', new T.BufferAttribute(this.nor.view().slice(), 3));
    g.setAttribute('uv', new T.BufferAttribute(this.uv.view().slice(), 2));
    g.setAttribute('color', new T.BufferAttribute(this.col.view().slice(), 3));
    for (const k in this.extra) g.setAttribute(k, new T.BufferAttribute(this.extra[k].data.view().slice(), this.extra[k].size));
    const ix = this.idx.view();
    g.setIndex(new T.BufferAttribute(this.count > 65535 ? ix.slice() : Uint16Array.from(ix), 1));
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
