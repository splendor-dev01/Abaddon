// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import * as T from 'three';
import { disposeHuman, onBaseLoaded } from '../characters/humans';
import { makeRig } from '../characters/rig';
import { HERO_P, STREET_SET, TONES, VILL_P, fighterLook } from '../characters/skins';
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
    // bots are real people in streetwear, like the default player (the armour sets stay in the wardrobe)
    sk: STREET_SET,
    gd: Math.random() < 0.5 ? 0 : 1,
    hr: Math.floor(Math.random() * 3), // one of the real hairstyles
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
// a character model loaded on demand (the other-gender Hero or Destroyer): re-dress everyone who was waiting for it
onBaseLoaded.push((name) => {
  for (const f of FIGHTERS) {
    if (!f.rig || !f.skin) continue;
    // drawn in a stand-in body (Human.standIn), or in another look until this model was there (faction alternates)
    const h = f.rig.human;
    if ((h.standIn || h.base !== name) && fighterLook(f.skin, f.side).base === name) attachRig(f);
  }
});
export function attachRig(f) {
  if (f.rig) {
    scene.remove(f.rig.root);
    // The emblem geometry/material are per-rig; textures are shared and must not be disposed here.
    if (f.rig.emblem) {
      f.rig.emblem.geometry.dispose();
      f.rig.emblem.material.dispose();
    }
    disposeHuman(f.rig.human);
  }
  f.rig = makeRig(f.skin, f.side);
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
/** The name tag over a real player: their name on a dark pill edged in their team's colour, with the team above. */
export function nameSprite(name, side) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d');
  const col = side === 'h' ? HERO : side === 'p' ? '#cfe0ff' : VILL;
  const label = side === 'h' ? 'HERO' : side === 'p' ? 'POLICE' : 'VILLAIN';
  const text = String(name || 'Player').slice(0, 18);
  g.font = '800 54px "Instrument Sans",system-ui,sans-serif';
  const w = Math.min(500, Math.max(200, g.measureText(text).width + 56));
  const x0 = 256 - w / 2;
  g.beginPath();
  g.roundRect(x0, 52, w, 92, 46);
  g.fillStyle = 'rgba(5,7,13,.78)';
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = col;
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(text, 256, 100, w - 40);
  g.font = '800 30px "Instrument Sans",system-ui,sans-serif';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(5,7,13,.9)';
  g.strokeText(label, 256, 26);
  g.fillStyle = col;
  g.fillText(label, 256, 26);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  const s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false, sizeAttenuation: false }));
  s.scale.set(0.26, 0.081, 1);
  s.renderOrder = 22;
  return s;
}
export function removeFighter(f) {
  scene.remove(f.rig.root);
  disposeHuman(f.rig.human);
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
