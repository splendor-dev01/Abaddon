/* Long-running, local MediaRecorder pipeline. The caller owns the stream and chooses when to start and stop it.
 * This is not an offline replay/exporter: it records frames supplied by the stream in real time. */
import { openRecordingStore, type RecordingInfo, type RecordingStore } from './recording-store';

export type SessionResult = { info: RecordingInfo; error: string | null };
export class SessionRecorder {
  private recorder: MediaRecorder | null = null;
  private store: RecordingStore | null = null;
  private info: RecordingInfo | null = null;
  private writes: Promise<void> = Promise.resolve();
  private failure: string | null = null;
  private final: Promise<SessionResult> | null = null;
  private resolveFinal: ((result: SessionResult) => void) | null = null;
  private rejectFinal: ((reason: unknown) => void) | null = null;
  private starting = false;
  private pendingBytes = 0;
  private writeFailed = false;
  private discardNew = false;
  private stopRequested = false;
  private static readonly MAX_PENDING_BYTES = 64 * 1024 * 1024;

  /** The storage record is created before recording starts; no audio or video is uploaded. */
  async start(stream: MediaStream, options: { id: string; width: number; height: number; mimeType?: string; videoBitsPerSecond?: number }): Promise<void> {
    if (this.recorder || this.starting) throw new Error('A session is already recording.');
    this.starting = true;
    let store: RecordingStore | null = null;
    let info: RecordingInfo | null = null;
    try {
      store = await openRecordingStore();
      const recorder = new MediaRecorder(stream, {
        ...(options.mimeType ? { mimeType: options.mimeType } : {}),
        ...(options.videoBitsPerSecond ? { videoBitsPerSecond: options.videoBitsPerSecond } : {}),
      });
      info = await store.create({ id: options.id, mime: recorder.mimeType || options.mimeType || 'video/webm', width: options.width, height: options.height });
      this.store = store;
      this.info = info;
      this.failure = null;
      this.writeFailed = false;
      this.discardNew = false;
      this.stopRequested = false;
      this.pendingBytes = 0;
      this.writes = Promise.resolve();
      this.recorder = recorder;
      this.final = new Promise((resolve, reject) => { this.resolveFinal = resolve; this.rejectFinal = reject; });
      // Attach a handler immediately, including when recording fails before stop() is called.
      this.final.catch(() => {});
      recorder.ondataavailable = event => {
        if (!event.data.size || this.writeFailed || this.discardNew) return;
        const data = event.data;
        if (this.pendingBytes + data.size > SessionRecorder.MAX_PENDING_BYTES) {
          this.discardNew = true;
          this.failure = 'Recording storage is too slow to keep up; the recording was stopped.';
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }
        this.pendingBytes += data.size;
        this.writes = this.writes.then(async () => {
          if (!this.writeFailed) this.info = await store!.append(options.id, data);
        }).catch(error => {
          this.writeFailed = true;
          this.failure = `Recording storage failed: ${String(error?.message || error)}`;
          if (recorder.state !== 'inactive') recorder.stop();
        }).finally(() => { this.pendingBytes -= data.size; });
      };
      recorder.onerror = event => { this.failure = `Recording failed: ${String((event as any).error?.message || 'media encoder error')}`; };
      recorder.onstop = () => {
        if (!this.stopRequested && !this.failure) this.failure = 'Recording stopped unexpectedly.';
        void this.finish();
      };
      recorder.start(2000);
    } catch (error) {
      if (info && store) await store.remove(info.id).catch(() => {});
      store?.close();
      this.recorder = null;
      this.store = null;
      this.info = null;
      this.final = null;
      throw error;
    } finally { this.starting = false; }
  }
  private async finish() {
    try {
      await this.writes;
      if (!this.store || !this.info) throw new Error('Recording storage is unavailable.');
      if (!this.info.chunks && !this.failure) this.failure = 'The browser did not produce any recording data.';
      this.info = await this.store.finish(this.info.id, this.failure ? 'interrupted' : 'complete');
      this.resolveFinal?.({ info: this.info, error: this.failure });
    } catch (error) { this.rejectFinal?.(error); }
    finally {
      this.store?.close();
      this.store = null;
      this.recorder = null;
      this.resolveFinal = null;
      this.rejectFinal = null;
    }
  }
  /** Settles even if the browser or storage stops the recorder without an explicit stop request. */
  wait(): Promise<SessionResult> {
    return this.final || Promise.reject(new Error('No session recording has started.'));
  }
  /** Repeated stop calls await the same result. The caller remains responsible for stopping stream tracks. */
  stop(): Promise<SessionResult> {
    if (!this.final) return Promise.reject(new Error('No session recording has started.'));
    if (this.recorder && this.recorder.state !== 'inactive') { this.stopRequested = true; this.recorder.stop(); }
    return this.final;
  }
}
