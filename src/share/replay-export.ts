/* Offline replay export for a frozen, already reconstructed scene. This is not a scene recorder. */
import { PerspectiveCamera, Vector2, WebGLRenderer } from 'three';
import { encodeOfflineVideo, type OfflineVideoOptions, type OfflineVideoResult } from './offline-video';
import { ScenePoseReplay } from './scene-pose-replay';
import type { ReplayFrame } from './replay-timeline';

export type ReplayExportOptions = {
  renderer: WebGLRenderer;
  camera: PerspectiveCamera;
  replay: ScenePoseReplay;
  /** A forward-only reader of a complete reconstructed scene's poses. */
  sample: (time: number) => Promise<ReplayFrame>;
  /** Must render the reconstructed scene and its postprocessing, not advance the live simulation. */
  render: (time: number) => void | Promise<void>;
  /** Resize or restore postprocessing render targets after the renderer size changes. */
  resizePostprocessing?: () => void;
  fps: number;
  frames: number;
  sink: OfflineVideoOptions['sink'];
  audio?: OfflineVideoOptions['audio'];
  signal?: AbortSignal;
  progress?: OfflineVideoOptions['progress'];
};

/** Temporarily renders native UHD frames, restoring the live renderer and scene even on cancellation or failure.
 * The caller must freeze all live simulation/resize handling for the entire operation. */
export async function exportReplayUhd(o: ReplayExportOptions): Promise<OfflineVideoResult> {
  if (o.signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError');
  const gl = o.renderer.getContext();
  if (gl.isContextLost()) throw new Error('The graphics context is lost.');
  const maxRenderbuffer = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number;
  const maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
  if (maxRenderbuffer < 3840 || maxViewport[0] < 3840 || maxViewport[1] < 2160 || o.renderer.capabilities.maxTextureSize < 3840)
    throw new Error('This device cannot render a native 3840×2160 replay.');
  const size = o.renderer.getSize(new Vector2()), pixelRatio = o.renderer.getPixelRatio(), aspect = o.camera.aspect;
  let begun = false;
  try {
    o.replay.begin(); begun = true;
    o.renderer.setPixelRatio(1);
    o.renderer.setSize(3840, 2160, false);
    if (o.renderer.domElement.width !== 3840 || o.renderer.domElement.height !== 2160 || gl.drawingBufferWidth !== 3840 || gl.drawingBufferHeight !== 2160)
      throw new Error('The browser could not allocate a native 3840×2160 drawing buffer.');
    o.camera.aspect = 3840 / 2160; o.camera.updateProjectionMatrix();
    o.resizePostprocessing?.();
    return await encodeOfflineVideo({
      canvas: o.renderer.domElement, fps: o.fps, frames: o.frames, sink: o.sink, audio: o.audio,
      signal: o.signal, progress: o.progress,
      render: async time => {
        if (gl.isContextLost()) throw new Error('The graphics context was lost during replay export.');
        o.replay.applyFrame(await o.sample(time));
        await o.render(time);
      },
    });
  } finally {
    try { if (begun) o.replay.end(); }
    finally {
      o.camera.aspect = aspect; o.camera.updateProjectionMatrix();
      o.renderer.setPixelRatio(pixelRatio); o.renderer.setSize(size.x, size.y, false);
      o.resizePostprocessing?.();
    }
  }
}
