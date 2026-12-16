/* ABADDON — clips: the last 15-30 seconds of play as a video, ready to share.
 *
 * How it works (no server, no paid service, nothing encoded in JavaScript):
 *  - right after each frame is drawn, a small copy of the game canvas (at most 720 px on the long side, 30 frames a
 *    second, with the ABADDON mark and the game's address) is painted on a 2D canvas;
 *  - that canvas is a MediaStream (captureStream), and two MediaRecorders take turns on it, each restarted every
 *    30 s, 15 s apart, so one of them always holds the last 15-30 s. The browser's own encoder does the work;
 *  - a clip stops the older recorder (that gives a complete file), and it starts again at once;
 *  - highlights (a City Pulse won, an incident stopped or a getaway, an escape, a paid race, a new car) make a clip
 *    by themselves a few seconds after the moment, at most one every 45 s; N (or the clip button) makes one now;
 *  - a clip waits in a card: Share (the phone's share sheet with the video, where the browser supports sharing
 *    files), or Save (a download) with the game's link copied to post with it.
 * Clips stay on this device. Nothing is uploaded. Settings → "Record highlight clips" turns it all off. */
import { renderer } from '../core/renderer';
import { S } from '../core/state';
import { isTouch } from '../core/util';

const KEY = 'abaddon.clips';
const WINDOW = 30; // s each recorder runs before it starts again
const GAP = 45; // s between automatic clips
export const CLIPS = {
  /** Recording is possible in this browser. */
  ok: typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype,
  on: true,
  mime: '',
  last: null as null | { blob: Blob; title: string; secs: number; url: string },
  /** For tests: how many clips were made and what went wrong. */
  made: 0,
  err: '',
};
try {
  CLIPS.on = localStorage.getItem(KEY) !== '0';
} catch (e) {}

// Avoid running the old rolling encoders at the same time as the opt-in session recorder.
let suspended = false;
export function suspendClips(value: boolean) {
  suspended = value;
  if (value && stream) stop();
}
let cv: HTMLCanvasElement | null = null;
let cx: CanvasRenderingContext2D | null = null;
let stream: MediaStream | null = null;
type Rec = { r: MediaRecorder; t0: number; chunks: Blob[]; want: null | ((b: Blob, secs: number) => void) };
const recs: Rec[] = [];
let frameAt = 0;
let autoAt = -1e9;
let pending: { at: number; title: string } | null = null;
let card: HTMLDivElement | null = null;
let btn: HTMLButtonElement | null = null;

/** Desktop records 60 frames a second, phones 30 (encoding runs in the browser's media encoder, not this thread). */
const FPS = isTouch ? 30 : 60;
function pickMime() {
  const c = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4D401F', 'video/webm;codecs=vp9', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of c) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}
function size() {
  const src = renderer.domElement;
  const long = isTouch ? 1280 : 1920;
  const k = Math.min(1, long / Math.max(src.width, src.height, 1));
  // even sizes: some encoders refuse odd ones
  return [Math.max(2, Math.round((src.width * k) / 2) * 2), Math.max(2, Math.round((src.height * k) / 2) * 2)];
}
function newRec(): Rec | null {
  try {
    const r = new MediaRecorder(stream!, { ...(CLIPS.mime ? { mimeType: CLIPS.mime } : {}), videoBitsPerSecond: isTouch ? 6_000_000 : 14_000_000 });
    const q: Rec = { r, t0: performance.now(), chunks: [], want: null };
    r.ondataavailable = (e) => {
      if (e.data && e.data.size) q.chunks.push(e.data);
    };
    r.onstop = () => {
      const secs = (performance.now() - q.t0) / 1000;
      if (q.want) q.want(new Blob(q.chunks, { type: r.mimeType || CLIPS.mime || 'video/webm' }), secs);
      q.chunks = [];
    };
    r.start();
    return q;
  } catch (e) {
    CLIPS.err = String((e as Error).message || e);
    return null;
  }
}
function start() {
  if (stream || !CLIPS.ok || !CLIPS.on || suspended) return;
  cv = document.createElement('canvas');
  [cv.width, cv.height] = size();
  cx = cv.getContext('2d');
  if (!cx) return;
  CLIPS.mime = pickMime();
  stream = cv.captureStream(FPS);
  const a = newRec();
  if (!a) return stop();
  recs.push(a);
  // the second one starts half a window later
  setTimeout(() => {
    if (stream && recs.length === 1) {
      const b = newRec();
      if (b) recs.push(b);
    }
  }, (WINDOW / 2) * 1000);
}
function stop() {
  for (const q of recs) {
    q.want = null;
    try {
      if (q.r.state !== 'inactive') q.r.stop();
    } catch (e) {}
  }
  recs.length = 0;
  if (stream) for (const t of stream.getTracks()) t.stop();
  stream = null;
  cv = null;
  cx = null;
}
/** Restart a recorder in place (its old file is dropped unless someone asked for it). */
function cycle(q: Rec) {
  const i = recs.indexOf(q);
  try {
    if (q.r.state !== 'inactive') q.r.stop();
  } catch (e) {}
  const n = newRec();
  if (n && i >= 0) recs[i] = n;
  else if (i >= 0) recs.splice(i, 1);
}

/** Right after the game drew a frame (main.ts): copy it, with the mark, at up to FPS frames a second. */
export function clipFrame() {
  if (!stream || !cv || !cx) return;
  const now = performance.now();
  if (now - frameAt < 1000 / FPS - 2) return;
  frameAt = now;
  const src = renderer.domElement;
  const [w, h] = size();
  if (cv.width !== w || cv.height !== h) ((cv.width = w), (cv.height = h));
  cx.drawImage(src, 0, 0, w, h);
  // the mark: who made it and where to play
  const fs = Math.max(11, Math.round(h * 0.034));
  cx.font = `900 ${fs}px system-ui, sans-serif`;
  cx.textBaseline = 'bottom';
  cx.fillStyle = 'rgba(0,0,0,.45)';
  cx.fillText('ABADDON', 13, h - 10 - fs * 0.9 + 1);
  cx.fillStyle = '#fff';
  cx.fillText('ABADDON', 12, h - 10 - fs * 0.9);
  cx.font = `600 ${Math.round(fs * 0.62)}px system-ui, sans-serif`;
  cx.fillStyle = 'rgba(255,255,255,.85)';
  cx.fillText('Play free · ' + location.host, 12, h - 10);
  // recorders run WINDOW seconds, then start again (the other one covers the gap)
  for (const q of recs.slice()) if (!q.want && now - q.t0 > WINDOW * 1000) cycle(q);
}

/** Make a clip of what just happened. */
export function clipNow(title: string) {
  if (!stream || !recs.length) {
    if (title && !CLIPS.on) toast('Clips are off (Settings → Record highlight clips).');
    return false;
  }
  // the recorder that started first holds the most
  const q = recs.reduce((a, b) => (a.t0 < b.t0 ? a : b));
  if (q.want) return false;
  q.want = (blob, secs) => ready(blob, title, secs);
  cycle(q);
  return true;
}
/** A highlight: a clip a few seconds later (so it holds what follows too), at most one every GAP seconds. */
export function highlight(title: string) {
  if (!CLIPS.on || !stream) return;
  const t = performance.now() / 1000;
  if (t - autoAt < GAP || pending) return;
  autoAt = t;
  pending = { at: t + 4, title };
}

/* ---------------------------------------------------------------- the card */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = '') {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
let toastT = 0;
function toast(m: string) {
  if (!card) build();
  const t = document.getElementById('clipToast')!;
  t.textContent = m;
  t.hidden = false;
  toastT = 4;
}
function build() {
  card = el('div', 'clip-card') as HTMLDivElement;
  card.id = 'clipCard';
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Clip ready');
  card.innerHTML =
    '<video muted playsinline loop autoplay></video><div class="clip-b"><small>Clip ready</small><b></b>' +
    '<div class="clip-a"><button type="button" class="clip-share">Share</button><button type="button" class="clip-save">Save</button></div></div>' +
    '<button type="button" class="clip-x" aria-label="Close">×</button>';
  card.querySelector('.clip-x')!.addEventListener('click', dismiss);
  card.querySelector('.clip-share')!.addEventListener('click', share);
  card.querySelector('.clip-save')!.addEventListener('click', () => save(true));
  const t = el('div', 'clip-toast') as HTMLDivElement;
  t.id = 'clipToast';
  t.hidden = true;
  btn = el('button', 'clip-btn', '<i></i>Clip') as HTMLButtonElement;
  btn.id = 'clipBtn';
  btn.type = 'button';
  btn.title = 'Save the last 30 seconds as a video (N)';
  btn.setAttribute('aria-label', 'Clip the last 30 seconds');
  btn.addEventListener('click', () => clipNow('My ABADDON moment'));
  document.body.append(card, t);
  // the Clip button sits next to the Menu button under the minimap (index.html, src/ui/hud2.ts), else on its own
  const row = document.getElementById('hxQuick') || document.getElementById('worldBtn')?.parentElement;
  if (row) {
    btn.className = 'sbtn clip-row';
    row.prepend(btn);
  } else document.body.append(btn);
}
function ready(blob: Blob, title: string, secs: number) {
  if (!card) build();
  if (blob.size < 1000) {
    CLIPS.err = 'empty clip';
    return;
  }
  if (CLIPS.last) URL.revokeObjectURL(CLIPS.last.url);
  const url = URL.createObjectURL(blob);
  CLIPS.last = { blob, title, secs, url };
  CLIPS.made++;
  const v = card!.querySelector('video')!;
  v.src = url;
  v.play().catch(() => {});
  card!.querySelector('b')!.textContent = title;
  card!.hidden = false;
  const sh = card!.querySelector('.clip-share') as HTMLButtonElement;
  sh.hidden = !canShareFiles();
}
function file() {
  const c = CLIPS.last!;
  const ext = c.blob.type.includes('mp4') ? 'mp4' : 'webm';
  return new File([c.blob], `abaddon-clip-${Date.now()}.${ext}`, { type: c.blob.type });
}
function canShareFiles() {
  try {
    return !!(navigator.canShare && CLIPS.last && navigator.canShare({ files: [file()] }));
  } catch (e) {
    return false;
  }
}
const link = () => location.origin + '/';
const caption = () => `${CLIPS.last ? CLIPS.last.title + ' — ' : ''}ABADDON, free in your browser: ${link()}`;
async function share() {
  if (!CLIPS.last) return;
  try {
    await navigator.share({ files: [file()], title: 'ABADDON', text: caption() });
    dismiss();
  } catch (e) {
    // cancelled, or the share sheet refused the file: saving still works
    if ((e as Error).name !== 'AbortError') save(true);
  }
}
function save(copy: boolean) {
  if (!CLIPS.last) return;
  const a = document.createElement('a');
  const f = file();
  a.href = CLIPS.last.url;
  a.download = f.name;
  document.body.append(a);
  a.click();
  a.remove();
  if (copy && navigator.clipboard) navigator.clipboard.writeText(caption()).then(() => toast('Saved. The caption and link are copied: paste them with the video.'), () => toast('Saved to your downloads.'));
  else toast('Saved to your downloads.');
}
function dismiss() {
  if (card) {
    card.hidden = true;
    card.querySelector('video')!.pause();
  }
}

/** Every frame (main.ts): start or stop with play and the setting, fire pending highlights, the N key. */
let nPrev = false;
export function updClips(dt: number, keys: Record<string, boolean>) {
  if (!card) build();
  if (toastT > 0 && (toastT -= dt) <= 0) document.getElementById('clipToast')!.hidden = true;
  const playing = S.mode === 'play' && !S.showroom && !document.hidden;
  btn!.hidden = !(playing && CLIPS.on && CLIPS.ok && !!stream);
  if (playing && CLIPS.on && CLIPS.ok && !suspended) start();
  else if (stream && (!CLIPS.on || document.hidden)) stop();
  if (pending && performance.now() / 1000 >= pending.at) {
    const p = pending;
    pending = null;
    clipNow(p.title);
  }
  if (keys.KeyN && !nPrev && playing) clipNow('My ABADDON moment');
  nPrev = !!keys.KeyN;
}
export function setClipsOn(on: boolean) {
  CLIPS.on = on;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch (e) {}
  if (!on) stop();
}
