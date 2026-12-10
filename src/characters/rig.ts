<<<<<<< HEAD
// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { G, MAT_GLOW, MAT_LIT, gb, gbAdd, gbGeo } from '../core/geom';
import { TAU, col } from '../core/util';
=======
// Fighter rig: skinned human + chest emblem. The emblem textures are from the prototype.
import * as T from 'three';
import { TAU } from '../core/util';
import { Human } from './humans';
import { fighterLook } from './skins';
>>>>>>> origin/main
export const embCache = {};
export function emblemTex(id, color) {
  const key = id + color;
  if (embCache[key]) return embCache[key];
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.translate(32, 32);
  if (id === 0) {
    g.beginPath();
    g.moveTo(6, -28);
    g.lineTo(-14, 4);
    g.lineTo(-2, 4);
    g.lineTo(-8, 28);
    g.lineTo(14, -6);
    g.lineTo(2, -6);
    g.closePath();
    g.fill();
  } else if (id === 1) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 11 : 27,
        a = -Math.PI / 2 + (i * Math.PI) / 5;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
  } else if (id === 2) {
    g.beginPath();
    g.arc(0, -4, 20, 0, TAU);
    g.fill();
    g.fillRect(-11, 10, 22, 14);
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(-8, -4, 5, 0, TAU);
    g.arc(8, -4, 5, 0, TAU);
    g.fill();
    g.fillRect(-1.5, 12, 3, 12);
    g.fillRect(-7, 12, 2.5, 12);
    g.fillRect(4.5, 12, 2.5, 12);
  } else if (id === 3) {
    g.beginPath();
    g.ellipse(0, 0, 27, 15, 0, 0, TAU);
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 8, 0, TAU);
    g.fill();
  } else if (id === 4) {
    g.beginPath();
    g.moveTo(0, -28);
    g.bezierCurveTo(18, -8, 24, 6, 12, 20);
    g.bezierCurveTo(8, 28, -8, 28, -12, 20);
    g.bezierCurveTo(-24, 6, -10, -6, 0, -28);
    g.fill();
  } else {
    g.beginPath();
    g.moveTo(-22, -24);
    g.lineTo(22, -24);
    g.lineTo(22, 0);
    g.quadraticCurveTo(22, 20, 0, 28);
    g.quadraticCurveTo(-22, 20, -22, 0);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.moveTo(0, -14);
    g.lineTo(0, 18);
    g.moveTo(-10, -2);
    g.lineTo(10, -2);
    g.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  embCache[key] = t;
  return t;
}

<<<<<<< HEAD
export function makeRig(sk) {
  const su = col(sk.su),
    ac = col(sk.ac),
    gl = col(sk.gl),
    tn = col(sk.tn),
    dark = su.clone().multiplyScalar(0.55),
    black = col('#14161c');
  const root = new T.Group(),
    hips = new T.Group();
  hips.position.y = 0.95;
  root.add(hips);
  const torso = new T.Group();
  torso.position.y = 0.05;
  hips.add(torso);
  const tb = gb(),
    tg = gb();
  gbAdd(tb, G.box, 0, 0.47, 0, su, { sx: 0.5, sy: 0.4, sz: 0.28 });
  gbAdd(tb, G.box, 0, 0.21, 0, dark, { sx: 0.42, sy: 0.2, sz: 0.25 });
  gbAdd(tb, G.box, 0, 0.09, 0, ac, { sx: 0.46, sy: 0.07, sz: 0.29 });
  gbAdd(tb, G.sph, -0.31, 0.63, 0, ac, { sx: 0.11, sy: 0.1, sz: 0.12 });
  gbAdd(tb, G.sph, 0.31, 0.63, 0, ac, { sx: 0.11, sy: 0.1, sz: 0.12 });
  gbAdd(tb, G.cyl, 0, 0.7, 0, tn, { sx: 0.06, sy: 0.1, sz: 0.06 });
  gbAdd(tg, G.box, -0.17, 0.47, 0.142, gl, { sx: 0.022, sy: 0.3, sz: 0.01 });
  gbAdd(tg, G.box, 0.17, 0.47, 0.142, gl, { sx: 0.022, sy: 0.3, sz: 0.01 });
  gbAdd(tg, G.box, 0, 0.09, 0.148, gl, { sx: 0.06, sy: 0.035, sz: 0.01 });
  torso.add(new T.Mesh(gbGeo(tb), MAT_LIT));
  torso.add(new T.Mesh(gbGeo(tg), MAT_GLOW));
  // head
  const neck = new T.Group();
  neck.position.set(0, 0.74, 0);
  torso.add(neck);
  const hb = gb(),
    hg = gb();
  gbAdd(hb, G.sph, 0, 0.17, 0, tn, { sx: 0.16, sy: 0.18, sz: 0.17 });
  const hy = 0.17;
  if (sk.hg !== 2 && sk.hg !== 1) {
    gbAdd(hb, G.box, -0.06, hy + 0.02, 0.15, black, { sx: 0.035, sy: 0.035, sz: 0.02 });
    gbAdd(hb, G.box, 0.06, hy + 0.02, 0.15, black, { sx: 0.035, sy: 0.035, sz: 0.02 });
  }
  if (sk.hg === 0) {
    gbAdd(hb, G.sph, 0, hy + 0.07, -0.02, ac, { sx: 0.175, sy: 0.12, sz: 0.18 });
  } else if (sk.hg === 1) {
    gbAdd(hb, G.sph, 0, hy + 0.02, 0, su, { sx: 0.2, sy: 0.2, sz: 0.2 });
    gbAdd(hb, G.box, 0, hy - 0.1, 0.07, ac, { sx: 0.2, sy: 0.08, sz: 0.16 });
    gbAdd(hg, G.box, 0, hy + 0.0, 0.18, gl, { sx: 0.2, sy: 0.055, sz: 0.05 });
  } else if (sk.hg === 2) {
    gbAdd(hb, G.sph, 0, hy + 0.06, -0.01, su, { sx: 0.18, sy: 0.13, sz: 0.185 });
    gbAdd(hb, G.box, 0, hy - 0.06, 0.1, su, { sx: 0.27, sy: 0.12, sz: 0.17 });
    gbAdd(hg, G.box, -0.065, hy + 0.015, 0.17, gl, { sx: 0.07, sy: 0.025, sz: 0.03 });
    gbAdd(hg, G.box, 0.065, hy + 0.015, 0.17, gl, { sx: 0.07, sy: 0.025, sz: 0.03 });
  } else if (sk.hg === 3) {
    gbAdd(hb, G.box, 0, hy + 0.02, 0.07, su, { sx: 0.32, sy: 0.09, sz: 0.2 });
    gbAdd(hb, G.cone, -0.12, hy + 0.2, 0, ac, { sx: 0.05, sy: 0.3, sz: 0.05, rz: 0.45 });
    gbAdd(hb, G.cone, 0.12, hy + 0.2, 0, ac, { sx: 0.05, sy: 0.3, sz: 0.05, rz: -0.45 });
    gbAdd(hg, G.box, -0.06, hy + 0.02, 0.17, gl, { sx: 0.05, sy: 0.025, sz: 0.03 });
    gbAdd(hg, G.box, 0.06, hy + 0.02, 0.17, gl, { sx: 0.05, sy: 0.025, sz: 0.03 });
  } else if (sk.hg === 4) {
    gbAdd(hb, G.sph, 0, hy + 0.03, -0.06, su, { sx: 0.21, sy: 0.22, sz: 0.22 });
    gbAdd(hb, G.cone, 0, hy + 0.17, -0.14, su, { sx: 0.1, sy: 0.26, sz: 0.1, rx: -0.6 });
    gbAdd(hg, G.box, -0.06, hy + 0.02, 0.15, gl, { sx: 0.045, sy: 0.025, sz: 0.03 });
    gbAdd(hg, G.box, 0.06, hy + 0.02, 0.15, gl, { sx: 0.045, sy: 0.025, sz: 0.03 });
  } else {
    gbAdd(hb, G.sph, 0, hy + 0.08, -0.02, ac, { sx: 0.175, sy: 0.1, sz: 0.18 });
    gbAdd(hg, G.tor, 0, hy + 0.33, 0, gl, { sx: 0.2, sy: 0.2, sz: 0.2, rx: Math.PI / 2 });
  }
  const head = new T.Mesh(gbGeo(hb), MAT_LIT);
  neck.add(head);
  neck.add(new T.Mesh(gbGeo(hg), MAT_GLOW));
  // arms
  const ub = gb();
  gbAdd(ub, G.box, 0, -0.17, 0, su, { sx: 0.14, sy: 0.34, sz: 0.14 });
  const upperGeo = gbGeo(ub);
  const fb = gb();
  gbAdd(fb, G.box, 0, -0.14, 0, su, { sx: 0.12, sy: 0.28, sz: 0.12 });
  gbAdd(fb, G.box, 0, -0.2, 0, ac, { sx: 0.14, sy: 0.15, sz: 0.14 });
  gbAdd(fb, G.sph, 0, -0.31, 0, ac, { sx: 0.08, sy: 0.08, sz: 0.08 });
  const foreGeo = gbGeo(fb);
  function arm(side) {
    const a = new T.Group();
    a.position.set(side * 0.33, 0.62, 0);
    torso.add(a);
    a.add(new T.Mesh(upperGeo, MAT_LIT));
    const f = new T.Group();
    f.position.y = -0.34;
    a.add(f);
    f.add(new T.Mesh(foreGeo, MAT_LIT));
    return { a, f };
  }
  const aL = arm(-1),
    aR = arm(1);
  // legs
  const tb2 = gb();
  gbAdd(tb2, G.box, 0, -0.23, 0, su, { sx: 0.2, sy: 0.46, sz: 0.21 });
  const thighGeo = gbGeo(tb2);
  const sb = gb();
  gbAdd(sb, G.box, 0, -0.2, 0, dark, { sx: 0.17, sy: 0.38, sz: 0.18 });
  gbAdd(sb, G.box, 0, -0.4, 0.05, ac, { sx: 0.2, sy: 0.14, sz: 0.3 });
  const shinGeo = gbGeo(sb);
  function leg(side) {
    const l = new T.Group();
    l.position.set(side * 0.13, 0, 0);
    hips.add(l);
    l.add(new T.Mesh(thighGeo, MAT_LIT));
    const s = new T.Group();
    s.position.y = -0.46;
    l.add(s);
    s.add(new T.Mesh(shinGeo, MAT_LIT));
    return { l, s };
  }
  const lL = leg(-1),
    lR = leg(1);
  // cape + emblem
  let cape = null;
  if (sk.cp > 0) {
    const len = sk.cp === 1 ? 0.6 : 1.0;
    const cg = new T.PlaneGeometry(0.5, len);
    cg.translate(0, -len / 2, 0);
    cape = new T.Mesh(
      cg,
      new T.MeshLambertMaterial({ color: col(sk.ac === sk.su ? '#222' : sk.ac), side: T.DoubleSide }),
    );
    const cp = new T.Group();
    cp.position.set(0, 0.66, -0.16);
    torso.add(cp);
    cp.add(cape);
    cape = cp;
  }
  const em = new T.Mesh(
    new T.PlaneGeometry(0.2, 0.2),
    new T.MeshBasicMaterial({ map: emblemTex(sk.em, sk.gl), transparent: true, toneMapped: false }),
  );
  em.position.set(0, 0.5, 0.1435);
  torso.add(em);
  const bw = [0.88, 1, 1.14][sk.bd];
  root.scale.set(0.93 * bw, 0.93 * (sk.bd === 2 ? 1.04 : 1), 0.93 * bw);
  root.traverse((o: any) => {
    if (o.isMesh) {
      o.castShadow = true;
    }
  });
  return {
    root,
    hips,
    torso,
    neck,
    armL: aL.a,
    foreL: aL.f,
    armR: aR.a,
    foreR: aR.f,
    legL: lL.l,
    shinL: lL.s,
    legR: lR.l,
    shinR: lR.s,
    cape,
  };
=======
/**
 * A combatant: a skinned MakeHuman body in its skin set (see humans.ts / skins.ts), with the emblem as a badge on
 * the chest. Replaces the prototype's box-and-sphere rig; pose.ts drives it from motion-capture clips.
 */
export function makeRig(sk, side = 'h') {
  const human = new Human(fighterLook(sk, side));
  const em = new T.Mesh(
    new T.PlaneGeometry(0.1, 0.1),
    new T.MeshBasicMaterial({ map: emblemTex(sk.em, sk.gl), transparent: true, toneMapped: false, depthWrite: false }),
  );
  const eb = human.bones.Emblem;
  if (eb) {
    // the Emblem bone points out of the chest (its +Y); turn the plane to face along it, upright
    em.rotation.set(-Math.PI / 2, 0, Math.PI);
    em.position.set(0, 0.012, 0);
    eb.add(em);
  }
  return { root: human.root, human, emblem: em, lastAtk: null, cape: human.bones.Cape || null };
>>>>>>> origin/main
}
