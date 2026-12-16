/* Fixed-timestep, offline encoding. The caller must reconstruct and render the scene at each time. */
import { ALL_FORMATS, AudioSampleSink, AudioSampleSource, BlobSource, CanvasSource, Input, Mp4OutputFormat, Output, QUALITY_HIGH, StreamTarget, WebMOutputFormat, canEncodeAudio, canEncodeVideo, type InputAudioTrack, type StreamTargetChunk } from 'mediabunny';

export type OfflineVideoOptions = {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  fps: number;
  frames: number;
  /** A seekable sink: writes may arrive with non-sequential byte offsets. Must propagate errors and backpressure. */
  sink: WritableStream<StreamTargetChunk>;
  render: (timeSeconds: number, index: number) => void | Promise<void>;
  /** Captured session audio; timestamps are preserved, with an optional explicit alignment offset in seconds. */
  audio?: { blob: Blob; offsetSeconds?: number };
  signal?: AbortSignal;
  progress?: (framesDone: number, framesTotal: number) => void;
};
export type OfflineVideoResult = { mime: 'video/mp4' | 'video/webm'; frames: number; seconds: number; width: number; height: number; audio: boolean };
const cancelled = () => new DOMException('Export cancelled.', 'AbortError');

/** Awaiting each encoded frame bounds the encoder queue; timestamps depend on frame index, not render speed. */
export async function encodeOfflineVideo(o: OfflineVideoOptions): Promise<OfflineVideoResult> {
  const { width, height } = o.canvas;
  if (width < 2 || height < 2 || width % 2 || height % 2 || !Number.isInteger(o.fps) || o.fps < 1 || o.fps > 60 || !Number.isSafeInteger(o.frames) || o.frames < 1 || (o.audio && !Number.isFinite(o.audio.offsetSeconds ?? 0)))
    throw new Error('Invalid offline video dimensions, frame rate, frame count or audio offset.');
  if (o.signal?.aborted) throw cancelled();
  let input: Input | null = null, audioTrack: InputAudioTrack | null = null;
  try {
    if (o.audio) {
      input = new Input({ source: new BlobSource(o.audio.blob), formats: ALL_FORMATS });
      audioTrack = await input.getPrimaryAudioTrack();
      if (!audioTrack || !(await audioTrack.canDecode())) throw new Error('The session audio track is unavailable or cannot be decoded.');
    }
    const settings = { width, height, frameRate: o.fps, quality: QUALITY_HIGH, latencyMode: 'quality' as const };
    const audioSettings = audioTrack ? { numberOfChannels: await audioTrack.getNumberOfChannels(), sampleRate: await audioTrack.getSampleRate(), quality: QUALITY_HIGH } : undefined;
    const avc = await canEncodeVideo('avc', settings) && (!audioTrack || await canEncodeAudio('aac', audioSettings));
    const webmAudio = !audioTrack || avc || await canEncodeAudio('opus', audioSettings);
    const vp9 = !avc && webmAudio && await canEncodeVideo('vp9', settings);
    const vp8 = !avc && !vp9 && webmAudio && await canEncodeVideo('vp8', settings);
    if (!avc && !vp9 && !vp8) throw new Error(`No supported video${audioTrack ? '/audio' : ''} encoder for ${width}×${height} at ${o.fps} fps.`);
    if (o.signal?.aborted) throw cancelled();
    const format = avc ? new Mp4OutputFormat({ fastStart: 'fragmented' }) : new WebMOutputFormat();
    const output = new Output({ format, target: new StreamTarget(o.sink) });
    const video = new CanvasSource(o.canvas, { codec: avc ? 'avc' : vp9 ? 'vp9' : 'vp8', quality: QUALITY_HIGH, latencyMode: 'quality' });
    output.addVideoTrack(video, { frameRate: o.fps });
    const audio = audioTrack ? new AudioSampleSource({ codec: avc ? 'aac' : 'opus', quality: QUALITY_HIGH }) : null;
    if (audio) output.addAudioTrack(audio);
    const duration = o.frames / o.fps;
    let failed = false;
    const check = () => { if (failed || o.signal?.aborted) throw cancelled(); };
    try {
      await output.start();
      const videoTask = async () => {
        for (let i = 0; i < o.frames; i++) {
          check(); await o.render(i / o.fps, i); check();
          await video.add(i / o.fps, 1 / o.fps); check();
          o.progress?.(i + 1, o.frames);
        }
        video.close();
      };
      const audioTask = async () => {
        if (!audio || !audioTrack || !o.audio) return;
        const offset = o.audio.offsetSeconds ?? 0;
        const sink = new AudioSampleSink(audioTrack);
        for await (const sample of sink.samples()) {
          try {
            check();
            const time = sample.timestamp + offset;
            if (time >= duration) break;
            const first = Math.max(0, Math.ceil(-time * sample.sampleRate));
            const last = Math.min(sample.numberOfFrames, Math.ceil((duration - time) * sample.sampleRate));
            if (last <= first) continue;
            const part = sample.trim(first, last);
            try { part.setTimestamp(Math.max(0, time + first / sample.sampleRate)); await audio.add(part); }
            finally { part.close(); }
          } finally { sample.close(); }
        }
        audio.close();
      };
      // Both tracks are fed concurrently to avoid muxer backpressure deadlocking one behind the other.
      await Promise.all([videoTask(), audioTask()]);
      check(); await output.finalize();
      return { mime: avc ? 'video/mp4' : 'video/webm', frames: o.frames, seconds: duration, width, height, audio: !!audioTrack };
    } catch (error) {
      failed = true;
      if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => {});
      throw error;
    }
  } finally { input?.dispose(); }
}
