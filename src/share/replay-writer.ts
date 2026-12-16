/* Bounded, ordered persistence for a stream of already captured replay frames.
 * This only persists the supplied frames; it does not capture game assets or topology. */
import { ReplayJournal } from './replay-journal';
import { validateReplayFrame, type ReplayFrame } from './replay-timeline';

export class ReplayWriter {
  private frames: ReplayFrame[] = [];
  private bufferBytes = 2;
  private pendingBytes = 0;
  private previousTime = -Infinity;
  private chain: Promise<void> = Promise.resolve();
  private failure: unknown = null;
  private closing: Promise<void> | null = null;
  private accepting = true;

  constructor(private journal: ReplayJournal, private id: string,
    private readonly maxPendingBytes = 16 * 1024 * 1024,
    private readonly chunkBytes = 4 * 1024 * 1024,
    private readonly chunkFrames = 60) {
    if (!id || !Number.isSafeInteger(maxPendingBytes) || !Number.isSafeInteger(chunkBytes) ||
        chunkBytes < 256 || chunkBytes > 8 * 1024 * 1024 || maxPendingBytes < chunkBytes ||
        !Number.isInteger(chunkFrames) || chunkFrames < 1 || chunkFrames > 120)
      throw new Error('Invalid replay writer settings.');
  }

  /** Returns immediately; overflow or invalid input fails explicitly instead of dropping a frame. */
  record(frame: ReplayFrame): void {
    if (!this.accepting) throw new Error('Replay writer is closed.');
    if (this.failure) throw this.failure;
    try {
    validateReplayFrame(frame, this.previousTime);
    // The producer may reuse mutable objects; keep a stable copy across asynchronous writes.
    const json = JSON.stringify(frame);
    const bytes = new TextEncoder().encode(json).byteLength + 1;
    if (bytes + 2 > this.chunkBytes) throw new Error('Replay frame exceeds the chunk size limit.');
    if (this.pendingBytes + this.bufferBytes + bytes > this.maxPendingBytes)
      throw new Error('Replay storage cannot keep up with capture.');
    if (this.frames.length && (this.bufferBytes + bytes > this.chunkBytes || this.frames.length >= this.chunkFrames)) this.flush();
    this.frames.push(JSON.parse(json) as ReplayFrame);
    this.bufferBytes += bytes;
    this.previousTime = frame.time;
    if (this.frames.length >= this.chunkFrames) this.flush();
    } catch (error) { this.failure = error || new Error('Replay capture failed.'); throw error; }
  }

  private flush(): void {
    if (!this.frames.length) return;
    const frames = this.frames, bytes = this.bufferBytes;
    this.frames = []; this.bufferBytes = 2; this.pendingBytes += bytes;
    this.chain = this.chain.then(async () => {
      try { if (!this.failure) await this.journal.append(this.id, frames); }
      catch (error) { this.failure = error || new Error('Replay storage failed.'); }
      finally { this.pendingBytes -= bytes; }
    });
  }

  /** Drains all acknowledged frames. A failed write marks the recording interrupted. */
  stop(): Promise<void> {
    if (this.closing) return this.closing;
    this.accepting = false;
    this.flush();
    this.closing = (async () => {
      await this.chain;
      if (this.failure) {
        await this.journal.finish(this.id, 'interrupted').catch(() => {});
        throw this.failure;
      }
      await this.journal.finish(this.id, 'complete');
    })();
    return this.closing;
  }

  /** Waits for queued writes and marks the saved prefix as interrupted. */
  interrupt(): Promise<void> {
    if (this.closing) return this.closing;
    this.accepting = false;
    this.frames = []; this.bufferBytes = 2;
    this.closing = (async () => {
      await this.chain;
      await this.journal.finish(this.id, 'interrupted');
      if (this.failure) throw this.failure;
    })();
    return this.closing;
  }
}
