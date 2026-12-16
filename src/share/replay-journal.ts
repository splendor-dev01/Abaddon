/* Persistent, chunked timeline storage for replay snapshots. This does not record scene assets or topology. */
import { sampleReplay, validateReplayFrame, type ReplayFrame } from './replay-timeline';

export type ReplayJournalInfo = {
  id: string; format: 1; assetVersion: string; createdAt: number; updatedAt: number;
  state: 'recording' | 'complete' | 'interrupted'; chunks: number; frames: number; bytes: number; lastTime: number;
};
type JournalChunk = { id: string; index: number; first: number; last: number; count: number; encoding: 'json' | 'gzip'; data: Blob };
const DB = 'abaddon-replay-journal', VERSION = 1, MAX_CHUNK_BYTES = 8 * 1024 * 1024, MAX_FRAMES = 120;
function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve,reject) => { r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error || new Error('Replay storage request failed.')); });
}
function done(tx: IDBTransaction): Promise<void> {
  const result = new Promise<void>((resolve,reject) => { tx.oncomplete=()=>resolve(); tx.onabort=tx.onerror=()=>reject(tx.error || new Error('Replay storage transaction failed.')); });
  // A request may fail before its transaction-completion promise is awaited.
  result.catch(() => {}); return result;
}
async function encoded(frames: readonly ReplayFrame[]): Promise<{ data: Blob; encoding: JournalChunk['encoding'] }> {
  const text = JSON.stringify(frames), bytes = new TextEncoder().encode(text);
  if (bytes.byteLength > MAX_CHUNK_BYTES) throw new Error('Replay chunk is too large.');
  const raw = new Blob([bytes], { type: 'application/json' });
  if (typeof CompressionStream === 'undefined') return { data: raw, encoding: 'json' };
  const compressed = await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return compressed.size < raw.size ? { data: compressed, encoding: 'gzip' } : { data: raw, encoding: 'json' };
}
async function decoded(chunk: JournalChunk): Promise<ReplayFrame[]> {
  if (!(chunk.data instanceof Blob) || chunk.data.size > MAX_CHUNK_BYTES || (chunk.encoding !== 'gzip' && chunk.encoding !== 'json')) throw new Error('Invalid replay chunk.');
  let blob = chunk.data;
  if (chunk.encoding === 'gzip') {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress the saved replay.');
    // Enforce the uncompressed limit while reading, before allocating the full result.
    const reader = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const parts: ArrayBuffer[] = []; let total = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_CHUNK_BYTES) throw new Error('Replay chunk is too large.');
        parts.push(Uint8Array.from(value).buffer);
      }
    } catch (error) { await reader.cancel().catch(() => {}); throw error; }
    finally { reader.releaseLock(); }
    blob = new Blob(parts);
  }
  if (blob.size > MAX_CHUNK_BYTES) throw new Error('Replay chunk is too large.');
  let frames: ReplayFrame[];
  try { frames = JSON.parse(await blob.text()); } catch { throw new Error('Corrupt replay chunk.'); }
  if (!Array.isArray(frames) || !frames.length || frames.length > MAX_FRAMES || frames.length !== chunk.count) throw new Error('Corrupt replay frame count.');
  let last = -Infinity; for (const frame of frames) { validateReplayFrame(frame,last); last=frame.time; }
  if (frames[0].time !== chunk.first || last !== chunk.last) throw new Error('Corrupt replay timestamps.');
  return frames;
}
export async function openReplayJournal(): Promise<ReplayJournal> {
  if (typeof indexedDB === 'undefined') throw new Error('Replay storage is unavailable.');
  const r = indexedDB.open(DB,VERSION);
  r.onupgradeneeded = () => {
    const db = r.result; db.createObjectStore('replays',{keyPath:'id'});
    const chunks = db.createObjectStore('chunks',{keyPath:['id','index']}); chunks.createIndex('time',['id','first'],{unique:true});
  };
  return new ReplayJournal(await req(r));
}
export class ReplayJournal {
  constructor(private db: IDBDatabase) {}
  close() { this.db.close(); }
  async create(id: string, assetVersion: string): Promise<ReplayJournalInfo> {
    if (!id || !assetVersion || id.length > 200 || assetVersion.length > 200) throw new Error('Invalid replay identity or asset version.');
    const now=Date.now(), info: ReplayJournalInfo={id,format:1,assetVersion,createdAt:now,updatedAt:now,state:'recording',chunks:0,frames:0,bytes:0,lastTime:-1};
    const tx=this.db.transaction('replays','readwrite'), committed=done(tx); tx.objectStore('replays').add(info); await committed; return info;
  }
  /** Write and metadata commit in the same transaction; callers must await it for backpressure. */
  async append(id: string, frames: readonly ReplayFrame[]): Promise<ReplayJournalInfo> {
    if (!frames.length || frames.length > MAX_FRAMES) throw new Error('Invalid replay chunk length.');
    let previous=-Infinity; for (const f of frames) { validateReplayFrame(f,previous); previous=f.time; }
    // Clone before the async compression step so subsequent scene updates cannot mutate an in-flight chunk.
    const serialized=JSON.parse(JSON.stringify(frames)) as ReplayFrame[];
    const payload=await encoded(serialized);
    const tx=this.db.transaction(['replays','chunks'],'readwrite'), committed=done(tx), items=tx.objectStore('replays');
    try {
      const info: ReplayJournalInfo | undefined=await req(items.get(id));
      if (!info || info.state !== 'recording') throw new Error('Replay is not open.');
      if (serialized[0].time <= info.lastTime) throw new Error('Replay chunks are out of order.');
      const chunk: JournalChunk={id,index:info.chunks,first:serialized[0].time,last:serialized.at(-1)!.time,count:serialized.length,...payload};
      tx.objectStore('chunks').add(chunk);
      info.chunks++; info.frames+=serialized.length; info.bytes+=payload.data.size; info.lastTime=chunk.last; info.updatedAt=Date.now(); items.put(info);
      await committed; return info;
    } catch (error) { try { tx.abort(); } catch {} await committed.catch(()=>{}); throw error; }
  }
  async finish(id: string, state: 'complete' | 'interrupted'): Promise<ReplayJournalInfo> {
    const tx=this.db.transaction('replays','readwrite'), committed=done(tx), items=tx.objectStore('replays');
    try {
      const info: ReplayJournalInfo | undefined=await req(items.get(id));
      if (!info || info.state !== 'recording') throw new Error('Replay is not open.');
      if (state === 'complete' && !info.frames) throw new Error('An empty replay cannot be completed.');
      info.state=state; info.updatedAt=Date.now(); items.put(info); await committed; return info;
    } catch (error) { try { tx.abort(); } catch {} await committed.catch(()=>{}); throw error; }
  }
  async list(): Promise<ReplayJournalInfo[]> {
    const tx=this.db.transaction('replays','readonly'); const infos: ReplayJournalInfo[]=await req(tx.objectStore('replays').getAll());
    return infos.sort((a,b)=>b.createdAt-a.createdAt);
  }
  /** A forward-only reader caches at most two chunks for long fixed-timestep exports. */
  async cursor(id: string, assetVersion: string): Promise<ReplayCursor> {
    const tx=this.db.transaction('replays','readonly'), info: ReplayJournalInfo | undefined=await req(tx.objectStore('replays').get(id));
    if (!info || info.format !== 1) throw new Error('Replay is unavailable or uses an unsupported format.');
    if (info.assetVersion !== assetVersion) throw new Error('Replay assets do not match this game version.');
    if (info.state !== 'complete' || !info.chunks || !info.frames) throw new Error('Only a complete replay can be exported.');
    return new ReplayCursor(this,info);
  }
  async readChunk(id: string, index: number): Promise<ReplayFrame[]> {
    if (!Number.isSafeInteger(index) || index < 0) throw new Error('Invalid replay chunk index.');
    const tx=this.db.transaction('chunks','readonly'), chunk: JournalChunk | undefined=await req(tx.objectStore('chunks').get([id,index]));
    if (!chunk) throw new Error('Replay chunk not found.');
    return decoded(chunk);
  }
  /** Samples one bounded chunk and, at a chunk boundary, one adjacent chunk; does not load the whole session. */
  async sample(id: string, time: number, maxGap=0.5): Promise<ReplayFrame> {
    if (!Number.isFinite(time) || time < 0 || !Number.isFinite(maxGap) || maxGap <= 0) throw new Error('Invalid replay time.');
    const tx=this.db.transaction('chunks','readonly'), index=tx.objectStore('chunks').index('time');
    let cursor=await req(index.openCursor(IDBKeyRange.bound([id,0],[id,time]),'prev'));
    if (!cursor) cursor=await req(index.openCursor(IDBKeyRange.bound([id,0],[id,Number.MAX_VALUE]),'next'));
    if (!cursor) throw new Error('Replay contains no frames.');
    const current=cursor.value as JournalChunk, frames=await this.readChunk(id,current.index);
    if (time > current.last) {
      const nextTx=this.db.transaction('chunks','readonly');
      const next: JournalChunk | undefined=await req(nextTx.objectStore('chunks').get([id,current.index+1]));
      if (next) { const following=await decoded(next); if (following[0].time <= current.last) throw new Error('Replay chunks are out of order.'); frames.push(following[0]); }
    }
    return sampleReplay(frames,time,maxGap);
  }
  async remove(id: string): Promise<void> {
    const tx=this.db.transaction(['replays','chunks'],'readwrite'), committed=done(tx);
    tx.objectStore('replays').delete(id); tx.objectStore('chunks').delete(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER])); await committed;
  }
}

/** Forward-only, sequential reader. Data is validated during decompression and at every chunk boundary. */
export class ReplayCursor {
  private index = 0;
  private current: ReplayFrame[] | null = null;
  private following: ReplayFrame[] | null = null;
  private lastRead = -Infinity;
  constructor(private journal: ReplayJournal, readonly info: ReplayJournalInfo) {}
  async sample(time: number, maxGap = 0.5): Promise<ReplayFrame> {
    if (!Number.isFinite(time) || time < 0 || time < this.lastRead) throw new Error('Replay export timestamps must move forward.');
    if (!Number.isFinite(maxGap) || maxGap <= 0) throw new Error('Invalid replay gap limit.');
    if (!this.current) this.current = await this.journal.readChunk(this.info.id,0);
    while (true) {
      if (!this.following && this.index + 1 < this.info.chunks) {
        this.following = await this.journal.readChunk(this.info.id,this.index + 1);
        if (this.following[0].time <= this.current.at(-1)!.time) throw new Error('Replay chunks are out of order.');
      }
      if (!this.following || time < this.following[0].time) break;
      this.current = this.following; this.following = null; this.index++;
    }
    this.lastRead = time;
    if (this.following && time > this.current.at(-1)!.time) return sampleReplay([...this.current,this.following[0]],time,maxGap);
    return sampleReplay(this.current,time,maxGap);
  }
}
