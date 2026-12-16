// Experimental opt-in session recording. Enabled only with ?recordingLab=1 until replay/export is ready.
import { renderer } from '../core/renderer';
import { S } from '../core/state';
import { sfxCtx } from '../combat/guns';
import { suspendClips } from './clips';
import { createSessionCapture } from './session-capture';
import { SessionRecorder } from './session-recorder';
import { openRecordingStore } from './recording-store';

const enabled = new URLSearchParams(location.search).get('recordingLab') === '1';
let capture: ReturnType<typeof createSessionCapture> | null = null;
let recorder: SessionRecorder | null = null;
let busy = false;
let activeId = '';
let captureError = '';
let button: HTMLButtonElement | null = null;
let panel: HTMLDivElement | null = null;
let notice: HTMLElement | null = null;
let list: HTMLElement | null = null;
let updateAt = 0;
function status(text: string) { if (notice) notice.textContent = text; }
function mime() {
  return ['video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type)) || '';
}
function uniqueId() { return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function refreshControls() {
  if (!panel) return;
  const start = panel.querySelector('[data-session-start]') as HTMLButtonElement;
  const stop = panel.querySelector('[data-session-stop]') as HTMLButtonElement;
  start.disabled = busy || !!recorder || S.mode !== 'play';
  stop.disabled = busy || !recorder;
  if (button) button.textContent = recorder ? '● Recording' : 'Session video';
}
async function start() {
  if (busy || recorder || S.mode !== 'play') return;
  busy = true; refreshControls();
  let prepared: ReturnType<typeof createSessionCapture> | null = null;
  try {
    if (!window.MediaRecorder || !window.indexedDB || !('captureStream' in HTMLCanvasElement.prototype)) throw new Error('This browser does not support session recording.');
    // Create/resume audio synchronously from the user's click for browsers with gesture policies.
    const audio = sfxCtx();
    const resuming = audio?.state === 'suspended' ? audio.resume() : null;
    const estimate = await navigator.storage?.estimate?.().catch(() => null);
    if (estimate?.quota && estimate.usage != null && estimate.quota - estimate.usage < 100 * 1024 * 1024) throw new Error('Not enough browser storage. Free at least 100 MB first.');
    if (resuming) await resuming;
    if (document.hidden || S.mode !== 'play') throw new Error('Return to the game to start recording.');
    prepared = createSessionCapture(renderer.domElement, audio);
    const current = new SessionRecorder();
    const id = uniqueId();
    suspendClips(true);
    const selected = mime();
    if (!selected) throw new Error('No supported video format with audio was found.');
    await current.start(prepared.stream, { id, width: prepared.width, height: prepared.height, ...(selected ? { mimeType: selected } : {}), videoBitsPerSecond: 12_000_000 });
    activeId = id; capture = prepared; prepared = null; recorder = current; captureError = '';
    status(`Recording ${capture.width}×${capture.height} ${capture.audio ? 'with game audio' : 'without audio'}. Real-time video may include gameplay lag. Stored on this device.`);
    void current.wait().then(result => {
      if (recorder !== current) return;
      capture?.close(); capture = null; recorder = null; activeId = '';
      suspendClips(false);
      status(captureError || result.error || `Saved ${Math.round(result.info.bytes / 1048576 * 10) / 10} MB to this browser. Download it below.`);
      refreshControls(); void refreshList();
    }).catch(error => {
      if (recorder !== current) return;
      capture?.close(); capture = null; recorder = null; activeId = '';
      suspendClips(false); status(`Unable to finish recording: ${error?.message || error}`); refreshControls(); void refreshList();
    });
    if (document.hidden || S.mode !== 'play') void current.stop();
  } catch (error) {
    prepared?.close(); suspendClips(false); status(`Could not start recording: ${(error as Error).message || error}`);
  } finally { busy = false; refreshControls(); }
}
async function stop() {
  if (!recorder || busy) return;
  busy = true; refreshControls(); status('Finishing recording…');
  try { await recorder.stop(); } catch (error) { status(`Could not finish recording: ${(error as Error).message || error}`); }
  finally { busy = false; refreshControls(); }
}
async function refreshList() {
  if (!list) return;
  list.replaceChildren();
  let store;
  try {
    store = await openRecordingStore();
    const recordings = await store.list();
    if (!recordings.length) { list.textContent = 'No saved recordings.'; return; }
    for (const item of recordings) {
      const row = document.createElement('div'); row.className = 'session-recording';
      const label = document.createElement('span');
      label.textContent = `${new Date(item.createdAt).toLocaleString()} · ${item.width}×${item.height} · ${(item.bytes / 1048576).toFixed(1)} MB · ${item.id === activeId ? 'recording' : item.state === 'recording' ? 'possibly interrupted' : item.state}`;
      const download = document.createElement('button'); download.type = 'button'; download.textContent = 'Download';
      download.disabled = item.id === activeId || !item.chunks;
      download.onclick = async () => {
        download.disabled = true;
        try {
          if (item.state !== 'complete') status('This interrupted file may not play completely.');
          const s = await openRecordingStore(); let blob: Blob;
          try { blob = await s.blob(item.id); } finally { s.close(); }
          const url = URL.createObjectURL(blob), a = document.createElement('a');
          a.href = url; a.download = `abaddon-session-${item.id}.${item.mime.includes('mp4') ? 'mp4' : 'webm'}`;
          document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (error) { status(`Download failed: ${(error as Error).message || error}`); }
        finally { download.disabled = false; }
      };
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Delete'; remove.disabled = item.id === activeId;
      remove.onclick = async () => {
        if (!confirm('Delete this recording from this device?')) return;
        try { const s = await openRecordingStore(); try { await s.remove(item.id); } finally { s.close(); } await refreshList(); }
        catch (error) { status(`Delete failed: ${(error as Error).message || error}`); }
      };
      row.append(label, download, remove); list.append(row);
    }
  } catch (error) { list.textContent = `Recordings unavailable: ${(error as Error).message || error}`; }
  finally { store?.close(); }
}
function build() {
  button = document.createElement('button'); button.type = 'button'; button.className = 'clip-btn session-button'; button.textContent = 'Session video';
  button.setAttribute('aria-label', 'Open experimental session recorder');
  panel = document.createElement('div'); panel.id = 'sessionRecorder'; panel.className = 'session-panel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Experimental session recorder');
  panel.innerHTML = '<strong>Session video (experimental)</strong><p>Records what your device draws, including lag, at the displayed resolution. Video and game audio stay on this device; other players may be visible. Long sessions use significant storage. 4K replay export is not available yet.</p><div><button type="button" data-session-start>Start recording</button> <button type="button" data-session-stop>Stop and save</button> <button type="button" data-session-close>Close</button></div><p data-session-status role="status" aria-live="polite"></p><strong>Recordings on this device</strong><div data-session-list></div>';
  notice = panel.querySelector('[data-session-status]'); list = panel.querySelector('[data-session-list]');
  panel.querySelector('[data-session-start]')!.addEventListener('click', () => void start());
  panel.querySelector('[data-session-stop]')!.addEventListener('click', () => void stop());
  panel.querySelector('[data-session-close]')!.addEventListener('click', () => { panel!.hidden = true; button!.focus(); });
  button.addEventListener('click', () => { panel!.hidden = !panel!.hidden; if (!panel!.hidden) { refreshControls(); void refreshList(); } });
  document.body.append(panel, button);
  document.addEventListener('visibilitychange', () => { if (document.hidden && recorder) void stop(); });
  window.addEventListener('pagehide', () => { if (recorder) void stop(); });
}
/** Called after rendering while the lab is recording. */
export function sessionFrame() {
  if (!enabled || !capture || captureError) return;
  try { capture.frame(performance.now()); }
  catch (error) {
    captureError = `Video capture stopped: ${(error as Error).message || error}`;
    void stop();
  }
}
export function updSessionRecorder() {
  if (!enabled) return;
  if (!panel) build();
  button!.hidden = S.mode !== 'play' || !!S.showroom;
  if (recorder && S.mode !== 'play') void stop();
  if (performance.now() > updateAt) { updateAt = performance.now() + 1000; refreshControls(); }
}
