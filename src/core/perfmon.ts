// Frame-time monitor: what "smooth" means on the player's own device, measured, not guessed.
//
// Every frame's real time (ms) goes into a window. Every 60 s of play the window is summed up: frames per second,
// the median, 95th and 99th percentile frame times, hitches (a frame over 50 ms: a visible stutter) and stalls (over
// 100 ms: a freeze). That summary is shown in the stats panel (Settings) and posted to /api/perf with the device's
// GPU name and screen size, so the game's real smoothness on real phones and PCs can be read back from the database.
// Nothing personal is sent: a random device id (the one the traffic beacon already uses), numbers, and the GPU's name.
// Automated browsers (tests) do not post unless ?perfmon=1.
import { ENV } from '../environment/env';
import { summarizeFrames, type PerfSum } from './frame-summary';
import { GOV } from './governor';
import { renderer } from './renderer';
import { isTouch } from './util';

const params = new URLSearchParams(location.search);
const POST = params.get('perfmon') === '1' || (!navigator.webdriver && params.get('perfmon') !== '0');
const WIN = 60; // s of play per report
export const PERF = {
  last: null as PerfSum | null, live: null as PerfSum | null, sent: 0, on: true,
  // Main-thread elapsed timings, only collected while the stats panel is enabled. Not GPU timings.
  cpu: { updateMs: 0, trafficMs: 0, pedsMs: 0, renderSubmitMs: 0 },
};
const buf: number[] = [];
let secs = 0, liveAt = 0, skipNext = false;
function summary(): PerfSum | null { return summarizeFrames(buf); }
// Ignore the first interval after the page was hidden, not genuine long foreground frames.
document.addEventListener('visibilitychange', () => { skipNext = true; });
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
  buf.length = 0;
  secs = 0;
}
/** main.ts, every frame while playing: the real frame time in ms. */
export function perfFrame(ms: number, playing: boolean) {
  if (!playing || document.hidden || !(ms > 0)) return;
  if (skipNext) { skipNext = false; return; }
  buf.push(ms);
  secs += ms / 1000;
  if ((liveAt += ms) > 1000) {
    liveAt = 0;
    PERF.live = summary();
  }
  if (secs >= WIN || buf.length >= 60000) flush();
}
addEventListener('pagehide', () => {
  if (secs >= 10) flush();
});
