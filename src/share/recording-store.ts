/* Durable, ordered chunks for session recordings. Nothing here uploads media.
 * A recording has its own ID and monotonically numbered chunks. Metadata and each chunk are committed atomically,
 * so an interrupted session never claims to contain a chunk that was not written. */
export type RecordingState = 'recording' | 'complete' | 'interrupted';
export type RecordingInfo = {
  id: string;
  createdAt: number;
  updatedAt: number;
  mime: string;
  width: number;
  height: number;
  state: RecordingState;
  chunks: number;
  bytes: number;
};
type Chunk = { id: string; index: number; data: Blob };
const NAME = 'abaddon-recordings';
const VERSION = 1;

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('Recording storage request failed'));
  });
}
function complete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error || new Error('Recording storage transaction failed'));
  });
}
export async function openRecordingStore(): Promise<RecordingStore> {
  if (typeof indexedDB === 'undefined') throw new Error('Recording storage is not available in this browser.');
  const r = indexedDB.open(NAME, VERSION);
  r.onupgradeneeded = () => {
    const db = r.result;
    db.createObjectStore('recordings', { keyPath: 'id' });
    db.createObjectStore('chunks', { keyPath: ['id', 'index'] });
  };
  return new RecordingStore(await request(r));
}
export class RecordingStore {
  constructor(private db: IDBDatabase) {}
  close() { this.db.close(); }
  async create(info: Pick<RecordingInfo, 'id' | 'mime' | 'width' | 'height'>): Promise<RecordingInfo> {
    const now = Date.now();
    const item: RecordingInfo = { ...info, createdAt: now, updatedAt: now, state: 'recording', chunks: 0, bytes: 0 };
    const tx = this.db.transaction('recordings', 'readwrite');
    const done = complete(tx);
    tx.objectStore('recordings').add(item);
    await done;
    return item;
  }
  /** Concurrent calls are serialized by IndexedDB's read/write transaction order. */
  async append(id: string, data: Blob): Promise<RecordingInfo> {
    if (!data.size) throw new Error('Cannot append an empty recording chunk.');
    const tx = this.db.transaction(['recordings', 'chunks'], 'readwrite');
    const done = complete(tx);
    const records = tx.objectStore('recordings');
    const item: RecordingInfo | undefined = await request(records.get(id));
    if (!item || item.state !== 'recording') {
      tx.abort();
      await done.catch(() => {});
      throw new Error('Recording is not open.');
    }
    const chunk: Chunk = { id, index: item.chunks, data };
    tx.objectStore('chunks').add(chunk);
    item.chunks++;
    item.bytes += data.size;
    item.updatedAt = Date.now();
    records.put(item);
    await done;
    return item;
  }
  async finish(id: string, state: Exclude<RecordingState, 'recording'>): Promise<RecordingInfo> {
    const tx = this.db.transaction('recordings', 'readwrite');
    const done = complete(tx);
    const records = tx.objectStore('recordings');
    const item: RecordingInfo | undefined = await request(records.get(id));
    if (!item || item.state !== 'recording') {
      tx.abort();
      await done.catch(() => {});
      throw new Error('Recording is not open.');
    }
    item.state = state;
    item.updatedAt = Date.now();
    records.put(item);
    await done;
    return item;
  }
  async list(): Promise<RecordingInfo[]> {
    const tx = this.db.transaction('recordings', 'readonly');
    const items: RecordingInfo[] = await request(tx.objectStore('recordings').getAll());
    return items.sort((a, b) => b.createdAt - a.createdAt);
  }
  /** The first and last container chunks are both required; interrupted files may not be playable. */
  async blob(id: string): Promise<Blob> {
    const tx = this.db.transaction(['recordings', 'chunks'], 'readonly');
    const info: RecordingInfo | undefined = await request(tx.objectStore('recordings').get(id));
    if (!info) throw new Error('Recording not found.');
    const chunks: Chunk[] = await request(tx.objectStore('chunks').getAll(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])));
    if (chunks.length !== info.chunks || chunks.some((c, i) => c.index !== i)) throw new Error('Recording is missing chunks.');
    return new Blob(chunks.map(c => c.data), { type: info.mime });
  }
  async remove(id: string): Promise<void> {
    const tx = this.db.transaction(['recordings', 'chunks'], 'readwrite');
    const done = complete(tx);
    tx.objectStore('recordings').delete(id);
    tx.objectStore('chunks').delete(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]));
    await done;
  }
}
