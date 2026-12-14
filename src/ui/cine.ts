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
