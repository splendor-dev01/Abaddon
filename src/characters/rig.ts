// Fighter rig: skinned human + chest emblem. The emblem textures are from the prototype.
import * as T from 'three';
import { TAU } from '../core/util';
import { Human } from './humans';
import { fighterLook } from './skins';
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
  if (eb && side !== 'p' && side !== 'g') {
    // the Emblem bone points out of the chest (its +Y); turn the plane to face along it, upright
    em.rotation.set(-Math.PI / 2, 0, Math.PI);
    em.position.set(0, 0.012, 0);
    eb.add(em);
  }
  return { root: human.root, human, emblem: em, lastAtk: null, cape: human.bones.Cape || null };
}
