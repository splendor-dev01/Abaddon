import { captureGameAudio } from './audio-bus';

/** Real-time session capture. Resolution is never upscaled: the output cannot claim detail the game did not render. */
export function createSessionCapture(source: HTMLCanvasElement, context: AudioContext | null, fps = 30) {
  if (!source.width || !source.height) throw new Error('The game has not rendered yet.');
  if (!Number.isFinite(fps) || fps <= 0 || fps > 60) throw new Error('Unsupported capture frame rate.');
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 3840 / source.width, 2160 / source.height);
  canvas.width = Math.max(2, Math.floor(source.width * scale / 2) * 2);
  canvas.height = Math.max(2, Math.floor(source.height * scale / 2) * 2);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Video capture could not be initialized.');
  // Use manual capture where supported to avoid re-encoding duplicate frames; Safari may need automatic capture.
  let video = canvas.captureStream(0);
  let track = video.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  if (typeof track?.requestFrame !== 'function') {
    video.getTracks().forEach(t => t.stop());
    video = canvas.captureStream(fps);
    track = video.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  }
  if (!track) throw new Error('Video capture is unavailable.');
  let audio: ReturnType<typeof captureGameAudio> | null = null;
  let combined: MediaStream;
  try {
    audio = context ? captureGameAudio(context) : null;
    combined = new MediaStream([track, ...(audio?.stream.getAudioTracks() || [])]);
  } catch (error) {
    audio?.close();
    video.getTracks().forEach(t => t.stop());
    throw error;
  }
  let previous = -Infinity, frames = 0, stopped = false;
  return {
    stream: combined, width: canvas.width, height: canvas.height, audio: !!audio,
    get frames() { return frames; },
    /** Called only immediately after a game frame is drawn, not on a separate busy timer. */
    frame(now: number) {
      if (stopped || !source.width || !source.height || now - previous < 1000 / fps - 1) return;
      previous = now;
      const fit = Math.min(canvas.width / source.width, canvas.height / source.height);
      const w = source.width * fit, h = source.height * fit;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      if (typeof track.requestFrame === 'function') track.requestFrame();
      frames++;
    },
    close() {
      if (stopped) return;
      stopped = true;
      audio?.close();
      video.getTracks().forEach(t => t.stop());
    },
  };
}
