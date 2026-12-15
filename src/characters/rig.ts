// Fighter rig: skinned human + chest emblem. The emblem textures are from the prototype.
import * as T from 'three';
import { TAU } from '../core/util';
import { Human } from './humans';
import { fighterLook } from './skins';
import { addGear } from './gear';
export const embCache = {};
// insignia placement on the Emblem bone (bone space, metres): x across the chest, y out of it, z along the bone
export const EMB_X = { hero: 0.075, destroyer: -0.085 },
  EMB_Y = { hero: 0.028, destroyer: 0.03 },
  EMB_Z = { hero: 0.0, destroyer: -0.06 };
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

/**
 * A combatant: a skinned MakeHuman body in its skin set (see humans.ts / skins.ts), with the emblem as a badge on
 * the chest. Replaces the prototype's box-and-sphere rig; pose.ts drives it from motion-capture clips.
 */
/** The faction insignia (tools/characters/insignia.py): the Hero's globe, the Destroyer's spiked skull. */
const insignia: Record<string, T.Texture> = {};
function insigniaTex(name: string) {
  if (!insignia[name]) {
    const t = new T.TextureLoader().load(import.meta.env.BASE_URL + 'assets/characters/insignia_' + name + '.png');
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    insignia[name] = t;
  }
  return insignia[name];
}
export function makeRig(sk, side = 'h') {
  const look = fighterLook(sk, side);
  const human = new Human(look);
  const fac = look.base === 'hero' ? 'hero' : look.base === 'destroyer' ? 'destroyer' : '';
  // the Hero wears a glowing globe on the right of his chest (on the black, beside the white panel); the Destroyer a
  // smaller skull patch on the left of her jacket
  const size = fac === 'hero' ? 0.115 : fac === 'destroyer' ? 0.07 : 0.1;
  const em = new T.Mesh(
    new T.PlaneGeometry(size, size),
    new T.MeshBasicMaterial({
      map: fac ? insigniaTex(fac) : emblemTex(sk.em, sk.gl),
      transparent: true,
      toneMapped: false,
      depthWrite: false,
      alphaTest: fac ? 0.05 : 0,
    }),
  );
  const eb = human.bones.Emblem;
  // The reference woman already has her emblem in the crop-top texture; avoid a second floating badge.
  if (eb && look.base !== 'duo_female' && look.base !== 'male_villain' && look.base !== 'hero_male_white' && look.base !== 'hero_female_white' && side !== 'p' && side !== 'g' && !(sk && sk.inm)) {
    // the Emblem bone points out of the chest (its +Y); turn the plane to face along it, upright
    em.rotation.set(-Math.PI / 2, 0, Math.PI);
    if (fac === 'hero') em.position.set(EMB_X.hero, EMB_Y.hero, EMB_Z.hero);
    else if (fac === 'destroyer') em.position.set(EMB_X.destroyer, EMB_Y.destroyer, EMB_Z.destroyer);
    else em.position.set(0, 0.012, 0);
    eb.add(em);
  }
  // police and guards wear cap, badge, patches and a duty belt; inmates the jumpsuit stencils (gear.ts)
  const kind = sk && sk.inm ? 'inmate' : side === 'p' ? 'police' : side === 'g' ? 'guard' : null;
  if (kind && !human.standIn) {
    if (sk.gid == null) sk.gid = Math.floor(Math.random() * 1e6);
    addGear(human, kind, sk.gid);
  }
  return { root: human.root, human, emblem: em, lastAtk: null, cape: human.bones.Cape || null };
}
