import { Color, Scene, type ColorRepresentation, type Object3D } from 'three';

/** Only resources explicitly adopted by this mission are disposed; shared city assets remain untouched. */
export class MissionEnvironment {
  readonly scene = new Scene();
  private owned: Array<() => void> = [];
  private closed = false;
  readonly id: string;
  constructor(id: string) { if (!id) throw new Error('Mission environment requires an id.'); this.id = id; }
  setBackground(color: ColorRepresentation) { if (this.closed) throw new Error('Mission environment is closed.'); this.scene.background = new Color(color); }
  add(object: Object3D) { if (this.closed) throw new Error('Mission environment is closed.'); this.scene.add(object); }
  own(dispose: () => void) { if (this.closed) { dispose(); throw new Error('Mission environment is closed.'); } this.owned.push(dispose); }
  dispose() {
    if (this.closed) return;
    this.closed = true;
    this.scene.clear();
    const failures: unknown[] = [];
    for (const dispose of this.owned.reverse()) try { dispose(); } catch (e) { failures.push(e); }
    this.owned = [];
    if (failures.length) throw new AggregateError(failures,'Mission environment cleanup failed.');
  }
}
export type EnvironmentBuilder = (environment: MissionEnvironment, signal: AbortSignal) => void | Promise<void>;
/** Builders may be asynchronous, but cancellation or a failed load always releases owned resources. */
export async function loadMissionEnvironment(id: string, build: EnvironmentBuilder, signal: AbortSignal): Promise<MissionEnvironment> {
  if (signal.aborted) throw new DOMException('Mission loading cancelled.', 'AbortError');
  const environment = new MissionEnvironment(id);
  try {
    await build(environment,signal);
    if (signal.aborted) throw new DOMException('Mission loading cancelled.', 'AbortError');
    return environment;
  } catch (error) {
    try { environment.dispose(); } catch (cleanup) { throw new AggregateError([error,cleanup], 'Mission loading and cleanup failed.'); }
    throw error;
  }
}
