// Split from the single-file prototype (reference/fault-line-nyc.html), behavior unchanged.
import { joy, keys, touchBtn } from '../combat/player';
import { cv } from '../core/renderer';
import { S, cam, input } from '../core/state';
import { $, clamp, isTouch } from '../core/util';
import { lookBy } from '../camera/follow';
import { closeWardrobe, openWardrobe } from './menu';
import { GUN_IN } from '../combat/gunInput';
/* ================= input ================= */
window.addEventListener('keydown', (e) => {
  if (S.mode !== 'play' && document.activeElement && document.activeElement.tagName === 'INPUT') return;
  keys[e.code] = true;
  if (S.mode === 'play') {
    // a firearm in hand: J fires (held for automatic fire); R reloads; 1-3 pick a slot, 4 or X the fists; G drops; B loadout
    if (e.code === 'KeyJ' && GUN_IN.firearm) {
      GUN_IN.fire = true;
      if (!e.repeat) GUN_IN.tap = true;
    } else if (e.code === 'KeyJ' && !e.repeat) input.aim = 'p';
    if (!e.repeat && GUN_IN.key) {
      if (e.code === 'KeyR') GUN_IN.key('reload');
      else if (e.code === 'Digit1') GUN_IN.key('slot', 0);
      else if (e.code === 'Digit2') GUN_IN.key('slot', 1);
      else if (e.code === 'Digit3') GUN_IN.key('slot', 2);
      else if (e.code === 'Digit4' || e.code === 'KeyX') GUN_IN.key('slot', -1);
      else if (e.code === 'KeyG') GUN_IN.key('drop');
      else if (e.code === 'KeyB') GUN_IN.key('loadout');
    }
    if (e.code === 'KeyK' && !e.repeat) input.aim = 'k';
    if (e.code === 'KeyL' && !e.repeat) input.aim = 'e';
    if (e.code === 'KeyH' && !e.repeat) input.aim = 'h';
    if (e.code === 'KeyE' && !e.repeat) input.aim = 's';
    if (e.code === 'KeyC' && !e.repeat) openWardrobe();
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  }
  if (e.code === 'Escape' && S.mode === 'wardrobe') closeWardrobe();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyJ') GUN_IN.fire = false;
});
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  GUN_IN.fire = false;
  GUN_IN.ads = false;
});
export let lookId = null,
  lx = 0,
  ly = 0,
  dragMoved = 0,
  mdown = false,
  locked = false;
export { lookBy }; // shared with the street slice (src/camera/follow.ts)
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') return;
  mdown = true;
  dragMoved = 0;
  lx = e.clientX;
  ly = e.clientY;
  try {
    cv.setPointerCapture(e.pointerId);
  } catch (_) {}
  if (S.mode === 'play' && !locked && cv.requestPointerLock) {
    try {
      const p = cv.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (_) {}
  }
  if (locked && S.mode === 'play') {
    // a firearm: left button fires (hold for automatic), right button aims while held
    if (GUN_IN.firearm && e.button === 0) {
      GUN_IN.fire = true;
      GUN_IN.tap = true;
    } else if (GUN_IN.firearm && e.button === 2) GUN_IN.ads = true;
    else input.aim = e.button === 2 ? 'k' : 'p';
  }
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  if (locked) {
    lookBy(e.movementX || 0, e.movementY || 0);
    return;
  }
  if (!mdown) return;
  const dx = e.clientX - lx,
    dy = e.clientY - ly;
  lx = e.clientX;
  ly = e.clientY;
  dragMoved += Math.abs(dx) + Math.abs(dy);
  if (S.mode === 'menu') {
    cam.orbit -= dx * 0.006;
  } else lookBy(dx, dy);
});
cv.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') return;
  mdown = false;
  if (e.button === 0) GUN_IN.fire = false;
  if (e.button === 2) GUN_IN.ads = false;
  if (!locked && S.mode === 'play' && dragMoved < 6) {
    if (GUN_IN.firearm && e.button === 0) GUN_IN.tap = true;
    else if (!GUN_IN.firearm) input.aim = e.button === 2 ? 'k' : 'p';
  }
});
cv.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    cam.dist = clamp(cam.dist + e.deltaY * 0.005, 3.8, 11);
  },
  { passive: false },
);
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === cv;
});
// touch
(function () {
  if (!isTouch) return;
  // The game fills the whole screen: every tap while not fullscreen (the first one, or after the back gesture left it)
  // asks for fullscreen and landscape. Browsers only allow this from a tap.
  const landscape = () => {
    const d: any = document.documentElement;
    const o: any = screen.orientation;
    const doc: any = document;
    if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
    try {
      const req = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen ? d.webkitRequestFullscreen() : null;
      Promise.resolve(req)
        .then(() => o && o.lock && o.lock('landscape'))
        .catch(() => {});
    } catch (_) {}
  };
  window.addEventListener('pointerup', landscape);
  window.addEventListener('touchend', landscape);
  $('touch').hidden = false;
  $('hint').hidden = true;
  const zone = $('joyZone'),
    base = $('joyBase'),
    knob = $('joyKnob');
  let jid = null,
    ox = 0,
    oy = 0;
  zone.addEventListener('pointerdown', (e) => {
    if (jid !== null) return;
    jid = e.pointerId;
    ox = e.clientX;
    oy = e.clientY;
    base.style.display = 'block';
    base.style.left = ox + 'px';
    base.style.top = oy + 'px';
    knob.style.transform = 'translate(-50%,-50%)';
    zone.setPointerCapture(e.pointerId);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== jid) return;
    let dx = e.clientX - ox,
      dy = e.clientY - oy;
    const m = Math.hypot(dx, dy),
      R = 56;
    if (m > R) {
      dx = (dx / m) * R;
      dy = (dy / m) * R;
    }
    joy.x = dx / R;
    joy.y = dy / R;
    knob.style.transform = 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px))';
  });
  const end = (e) => {
    if (e.pointerId !== jid) return;
    jid = null;
    joy.x = joy.y = 0;
    base.style.display = 'none';
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  const lz = $('lookZone');
  let lid = null,
    tx = 0,
    ty = 0;
  lz.addEventListener('pointerdown', (e) => {
    if (lid !== null) return;
    lid = e.pointerId;
    tx = e.clientX;
    ty = e.clientY;
    lz.setPointerCapture(e.pointerId);
  });
  lz.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lid) return;
    lookBy((e.clientX - tx) * 1.1, (e.clientY - ty) * 1.1);
    tx = e.clientX;
    ty = e.clientY;
  });
  const lend = (e) => {
    if (e.pointerId === lid) lid = null;
  };
  lz.addEventListener('pointerup', lend);
  lz.addEventListener('pointercancel', lend);
  const bind = (id, fn) =>
    $(id).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (S.mode === 'play') fn();
    });
  // with a firearm in hand the attack button fires (held), Elbow becomes Aim (toggle) and Head becomes Reload
  bind('bA', () => {
    if (GUN_IN.firearm) {
      GUN_IN.fire = true;
      GUN_IN.tap = true;
    } else input.aim = 'p';
  });
  const fireUp = () => (GUN_IN.fire = false);
  $('bA').addEventListener('pointerup', fireUp);
  $('bA').addEventListener('pointercancel', fireUp);
  $('bA').addEventListener('pointerleave', fireUp);
  bind('bB', () => {
    input.aim = 'k';
  });
  bind('bC', () => {
    input.aim = 's';
  });
  bind('bF', () => {
    if (GUN_IN.firearm) GUN_IN.ads = !GUN_IN.ads;
    else input.aim = 'e';
  });
  bind('bG', () => {
    if (GUN_IN.firearm && GUN_IN.key) GUN_IN.key('reload');
    else input.aim = 'h';
  });
  bind('bD', () => {
    touchBtn.d = true;
  });
  bind('bE', () => {
    touchBtn.e = true;
  });
})();
