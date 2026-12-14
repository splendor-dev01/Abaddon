// The cinematic shell around the planet screens (intro, choose your side, home): film grain, the side you lean
// towards lighting up the planet (globe/globe.ts GFX), a sub-bass hit when you choose, and the home screen's one
// glass drawer for everything that is not Play. Styles in ui/cine.css.
import { GFX } from '../globe/globe';

// film grain: one small noise tile, animated in CSS
{
  const n = 128,
    c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!,
    im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = (Math.random() * 255) | 0;
    im.data.set([v, v, v, 22], i * 4);
  }
  g.putImageData(im, 0, 0);
  document.documentElement.style.setProperty('--grain', `url(${c.toDataURL()})`);
}

// choose screen: lean towards a side
for (const [id, k] of [
  ['joinH', 1],
  ['joinV', -1],
] as const) {
  const b = document.getElementById(id);
  if (!b) continue;
  b.addEventListener('pointerenter', () => {
    GFX.lean = k;
    document.body.dataset.lean = k > 0 ? 'h' : 'v';
  });
  b.addEventListener('pointerleave', () => {
    GFX.lean = 0;
    delete document.body.dataset.lean;
  });
  b.addEventListener('click', () => {
    stinger(k > 0);
    GFX.lean = 0;
    delete document.body.dataset.lean;
  });
}

let ac: AudioContext | null = null;
/** The moment you choose: a sub-bass hit with a burst of noise (a rising chord for Save, a falling one for Destroy). */
export function stinger(hero: boolean) {
  try {
    ac = ac || new AudioContext();
    const t = ac.currentTime,
      out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.55, t + 0.02);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    out.connect(ac.destination);
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 1.6);
    o.connect(out);
    o.start(t);
    o.stop(t + 2.4);
    for (const [f, d] of hero
      ? [
          [220, 0],
          [277, 0.05],
          [330, 0.1],
        ]
      : [
          [110, 0],
          [116.5, 0.03],
          [155.6, 0.06],
        ]) {
      const s = ac.createOscillator(),
        gg = ac.createGain();
      s.type = hero ? 'triangle' : 'sawtooth';
      s.frequency.setValueAtTime(f, t + d);
      if (!hero) s.frequency.exponentialRampToValueAtTime(f * 0.7, t + 2);
      gg.gain.setValueAtTime(0.0001, t + d);
      gg.gain.exponentialRampToValueAtTime(hero ? 0.08 : 0.05, t + d + 0.08);
      gg.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
      s.connect(gg).connect(ac.destination);
      s.start(t + d);
      s.stop(t + 2.3);
    }
    const len = ac.sampleRate * 0.6,
      buf = ac.createBuffer(1, len, ac.sampleRate),
      d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const ns = ac.createBufferSource(),
      lp = ac.createBiquadFilter(),
      ng = ac.createGain();
    ns.buffer = buf;
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    ng.gain.value = 0.35;
    ns.connect(lp).connect(ng).connect(ac.destination);
    ns.start(t);
  } catch (e) {}
}

// home screen: one glass drawer, one section at a time
const pane = document.getElementById('cPane');
function openPane(k: string) {
  if (!pane) return;
  const same = !pane.hidden && pane.dataset.on === k;
  pane.hidden = same;
  pane.dataset.on = k;
  for (const s of Array.from(pane.querySelectorAll<HTMLElement>('section'))) s.hidden = s.dataset.pane !== k;
  for (const b of Array.from(document.querySelectorAll<HTMLElement>('#command [data-pane]'))) b.classList.toggle('on', !same && b.dataset.pane === k);
}
for (const b of Array.from(document.querySelectorAll<HTMLElement>('#command [data-pane]'))) {
  if (b.tagName === 'SECTION') continue;
  b.addEventListener('click', () => openPane(b.dataset.pane!));
  b.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && openPane(b.dataset.pane!));
}
document.getElementById('cPaneX')?.addEventListener('click', () => {
  if (pane) pane.hidden = true;
  for (const b of Array.from(document.querySelectorAll('#command [data-pane]'))) b.classList.remove('on');
});

// settings: one glass sheet with categories down the side (the rows themselves are unchanged, settings.ts drives them)
{
  const box = document.getElementById('settings');
  if (box && !box.querySelector('.stabs')) {
    const groups: Record<string, string> = { World: 'World', Graphics: 'Graphics', Controls: 'Controls', Game: 'Game' };
    const byInput: Record<string, string> = { sAuto: 'World', sAdapt: 'Graphics', sStats: 'Graphics', sHudClassic: 'Game', sClips: 'Game', sBulletCam: 'Game' };
    const byHead = (t: string) => (/time|weather/i.test(t) ? 'World' : /graphic|shadow/i.test(t) ? 'Graphics' : /steer/i.test(t) ? 'Controls' : '');
    const panes: Record<string, HTMLElement> = {};
    const nav = document.createElement('nav');
    nav.className = 'stabs';
    const body = document.createElement('div');
    body.className = 'sbody';
    for (const g of Object.keys(groups)) {
      const p = document.createElement('div');
      p.className = 'spane';
      p.dataset.g = g;
      panes[g] = p;
      body.append(p);
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = g;
      b.dataset.g = g;
      nav.append(b);
    }
    let cur = 'World';
    for (const el of Array.from(box.children) as HTMLElement[]) {
      if (el.classList.contains('shead') || el.id === 'sClose') continue;
      const h = el.classList.contains('srow') ? byHead(el.textContent || '') : '';
      const inp = el.querySelector('input');
      if (h) cur = h;
      else if (el.id === 'sLite') cur = 'Graphics';
      else if (inp && byInput[inp.id]) cur = byInput[inp.id];
      else if (el.classList.contains('slegal')) cur = 'Game';
      panes[cur].append(el);
    }
    // a pane with nothing for this device (steering on a PC) loses its tab
    for (const g of Object.keys(panes))
      if (!panes[g].children.length || Array.from(panes[g].children).every((c) => c.classList.contains('touch-only') && !matchMedia('(pointer:coarse)').matches)) {
        nav.querySelector(`[data-g="${g}"]`)?.remove();
      }
    const head = box.querySelector('.shead');
    head?.after(nav, body);
    const show = (g: string) => {
      for (const b of Array.from(nav.children) as HTMLElement[]) b.classList.toggle('on', b.dataset.g === g);
      for (const p of Object.values(panes)) p.hidden = p.dataset.g !== g;
    };
    nav.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b) show(b.dataset.g!);
    });
    show('Graphics');
    box.classList.add('dls');
  }
}
