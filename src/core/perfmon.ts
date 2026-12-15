// Frame-time monitor: what "smooth" means on the player's own device, measured, not guessed.
//
// Every frame's real time (ms) goes into a window. Every 60 s of play the window is summed up: frames per second,
// the median, 95th and 99th percentile frame times, hitches (a frame over 50 ms: a visible stutter) and stalls (over
// 100 ms: a freeze). That summary is shown in the stats panel (Settings) and posted to /api/perf with the device's
// GPU name and screen size, so the game's real smoothness on real phones and PCs can be read back from the database.
// Nothing personal is sent: a random device id (the one the traffic beacon already uses), numbers, and the GPU's name.
// Automated browsers (tests) do not post unless ?perfmon=1.
import { ENV } from '../environment/env';
import { GOV } from './governor';
import { renderer } from './renderer';
import { isTouch } from './util';

const params = new URLSearchParams(location.search);
const POST = params.get('perfmon') === '1' || (!navigator.webdriver && params.get('perfmon') !== '0');
const WIN = 60; // s of play per report
export type PerfSum = { secs: number; frames: number; fps: number; p50: number; p95: number; p99: number; hitch: number; stall: number; worst: number };
export const PERF = { last: null as PerfSum | null, live: null as PerfSum | null, sent: 0, on: true };

const buf = new Float32Array(8192);
let n = 0,
  secs = 0,
  liveAt = 0;
function summary(): PerfSum | null {
  if (n < 30) return null;
  const a = Array.from(buf.subarray(0, n)).sort((x, y) => x - y);
  const q = (k: number) => a[Math.min(n - 1, Math.floor(n * k))];
  let hitch = 0,
    stall = 0;
  for (let i = 0; i < n; i++) {
    if (buf[i] > 50) hitch++;
    if (buf[i] > 100) stall++;
  }
  const r = (x: number) => Math.round(x * 10) / 10;
  return { secs: r(secs), frames: n, fps: r(n / Math.max(0.001, secs)), p50: r(q(0.5)), p95: r(q(0.95)), p99: r(q(0.99)), hitch, stall, worst: r(a[n - 1]) };
}
let gpu = '';
function gpuName() {
  if (gpu) return gpu;
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '').slice(0, 120);
  } catch (e) {
    gpu = 'unknown';
  }
  return gpu;
}
function post(s: PerfSum) {
  if (!POST) return;
  let device = '';
  try {
    device = localStorage.getItem('abaddon.device') || '';
  } catch (e) {}
  if (!device) return;
  const body = JSON.stringify({
    device,
    gpu: gpuName(),
    touch: isTouch,
    w: innerWidth,
    h: innerHeight,
    dpr: Math.round((devicePixelRatio || 1) * 100) / 100,
    q: ENV.quality,
    scale: Math.round(GOV.scale * 100) / 100,
    build: (import.meta as any).env?.VITE_BUILD || '',
    ...s,
  });
  try {
    if (navigator.sendBeacon) navigator.sendBeacon('/api/perf', new Blob([body], { type: 'application/json' }));
    else fetch('/api/perf', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body }).catch(() => {});
    PERF.sent++;
  } catch (e) {}
}
function flush() {
  const s = summary();
  if (s) {
    PERF.last = s;
    post(s);
  }
  n = 0;
  secs = 0;
}
/** main.ts, every frame while playing: the real frame time in ms. */
export function perfFrame(ms: number, playing: boolean) {
  if (!playing || document.hidden || !(ms > 0)) return;
  if (ms > 2000) return; // a tab switch or a debugger pause, not a frame
  if (n < buf.length) buf[n++] = ms;
  secs += ms / 1000;
  if ((liveAt += ms) > 1000) {
    liveAt = 0;
    PERF.live = summary();
  }
  if (secs >= WIN) flush();
}
addEventListener('pagehide', () => {
  if (secs >= 10) flush();
});
