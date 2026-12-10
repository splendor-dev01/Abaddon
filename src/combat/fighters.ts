// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
<<<<<<< HEAD
=======
import { disposeHuman } from '../characters/humans';
>>>>>>> origin/main
import { makeRig } from '../characters/rig';
import { HERO_P, TONES, VILL_P } from '../characters/skins';
import { scene } from '../core/renderer';
import { HERO, VILL, pick } from '../core/util';
/* ================= fighters ================= */
export const FIGHTERS = [],
  CIVS = [];
export let uidc = 0;
export const NAMES_A = [
    'Kestrel',
    'Marrow',
    'Halcyon',
    'Ironwood',
    'Vesper',
    'Cinder',
    'Tallow',
    'Nightjar',
    'Gantry',
    'Ashfall',
    'Sable',
    'Brindle',
    'Quill',
    'Rook',
  ],
  NAMES_B = ['7', '12', '21', '3', '88', '5', '40', '9'];
export function botSkin(side) {
  const P = side === 'h' ? HERO_P : VILL_P,
    p = pick(P);
  const tn = pick(TONES);
  const alt = Math.random() < 0.35;
  return {
    su: alt ? p.ac : p.su,
    ac: alt ? p.su : p.ac,
    gl: p.gl,
    tn,
    hg: Math.floor(Math.random() * 6),
    cp: Math.floor(Math.random() * 3),
    bd: Math.floor(Math.random() * 3),
    em: Math.floor(Math.random() * 6),
<<<<<<< HEAD
=======
    sk: Math.floor(Math.random() * 5),
    gd: Math.random() < 0.5 ? 0 : 1,
>>>>>>> origin/main
  };
}
export function mkFighter(o) {
  const f = {
    id: ++uidc,
    type: o.type,
    side: o.side,
    name: o.name || '',
    skin: o.skin,
    x: o.x || 0,
    z: o.z || 0,
    y: 0,
    vx: 0,
    vz: 0,
    vy: 0,
    yaw: o.yaw || 0,
    hp: o.hp || 70,
    max: o.hp || 70,
    speed: 0,
    phase: Math.random() * 6,
    atk: null,
    hurt: 0,
    hurtImm: 0,
    dead: 0,
    deadT: 0,
    cd: 0.5 + Math.random(),
    combo: 0,
    comboT: 0,
    dodge: 0,
    dodgeCd: 0,
    skillCd: 0,
    inv: 0,
    kb: 0,
    target: null,
    think: 0,
    strafe: 1,
    strafeT: 0,
    active: o.type !== 'player',
    combat: 0,
    rig: null,
    bar: null,
    tag: null,
    respawn: 0,
    seq: 0,
    lastQ: 0,
    hitN: 0,
    tx: 0,
    tz: 0,
    ty: 0,
    tyaw: 0,
    px: 0,
    pz: 0,
  };
  attachRig(f);
  FIGHTERS.push(f);
  return f;
}
export function attachRig(f) {
  if (f.rig) {
    scene.remove(f.rig.root);
<<<<<<< HEAD
  }
  f.rig = makeRig(f.skin);
=======
    disposeHuman(f.rig.human);
  }
  f.rig = makeRig(f.skin, f.side);
>>>>>>> origin/main
  scene.add(f.rig.root);
  if (!f.bar) {
    const g = new T.Group();
    const bk = new T.Mesh(
      new T.PlaneGeometry(1.1, 0.12),
      new T.MeshBasicMaterial({
        color: 0x05070d,
        transparent: true,
        opacity: 0.7,
        depthTest: false,
        toneMapped: false,
      }),
    );
    const fl = new T.Mesh(
      new T.PlaneGeometry(1, 0.08),
      new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false, toneMapped: false }),
    );
    fl.position.z = 0.001;
    bk.renderOrder = 20;
    fl.renderOrder = 21;
    g.add(bk, fl);
    g.userData.fill = fl;
    scene.add(g);
    f.bar = g;
  }
  if (f.type === 'remote' || f.type === 'player') {
    if (f.tag) scene.remove(f.tag);
    f.tag = nameSprite(f.name, f.side);
    scene.add(f.tag);
  }
}
export function nameSprite(name, side) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  g.font = '700 30px "Instrument Sans",system-ui,sans-serif';
  g.textAlign = 'center';
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(5,7,13,.9)';
  g.strokeText(name, 128, 40);
  g.fillStyle = side === 'h' ? HERO : VILL;
  g.fillText(name, 128, 40);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false }));
  s.scale.set(2.2, 0.55, 1);
  s.renderOrder = 22;
  return s;
}
export function removeFighter(f) {
  scene.remove(f.rig.root);
<<<<<<< HEAD
=======
  disposeHuman(f.rig.human);
>>>>>>> origin/main
  if (f.bar) scene.remove(f.bar);
  if (f.tag) scene.remove(f.tag);
  const i = FIGHTERS.indexOf(f);
  if (i >= 0) FIGHTERS.splice(i, 1);
}
export const cleanName = (s) =>
  String(s || '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 16);
