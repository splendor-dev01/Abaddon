/* Experimental in-memory capture of local object transforms for an unchanged Three.js scene.
 * This is a building block, not a complete gameplay replay: it does not capture materials, topology,
 * environment or server events. The application must freeze updates while applying a frame. */
import { InstancedBufferAttribute, InstancedMesh, Light, Object3D, PerspectiveCamera } from 'three';
import { sampleReplay, validateReplayFrame, type ReplayFrame, type ReplayPose } from './replay-timeline';

function readPose(o: Object3D): ReplayPose {
  const pose: ReplayPose = { position: [o.position.x,o.position.y,o.position.z], rotation: [o.quaternion.x,o.quaternion.y,o.quaternion.z,o.quaternion.w], scale: [o.scale.x,o.scale.y,o.scale.z], visible: o.visible };
  const mesh = o as InstancedMesh;
  if (mesh.isInstancedMesh) {
    pose.instances = { count: mesh.count, matrices: Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16)) };
    if (mesh.instanceColor) pose.instances.colors = Array.from(mesh.instanceColor.array.slice(0, mesh.count * 3));
  }
  const morph = (o as any).morphTargetInfluences as number[] | undefined;
  if (morph) pose.morph = morph.slice();
  const light = o as Light;
  if (light.isLight) pose.light = { intensity: light.intensity, color: [light.color.r,light.color.g,light.color.b] };
  return pose;
}
function writePose(o: Object3D, p: ReplayPose) {
  o.position.set(...p.position); o.quaternion.set(...p.rotation); o.scale.set(...p.scale); o.visible = p.visible;
  const mesh = o as InstancedMesh;
  if (p.instances) {
    if (!mesh.isInstancedMesh || mesh.instanceMatrix.count < p.instances.count) throw new Error('Replay instance capacity changed.');
    mesh.count = p.instances.count;
    mesh.instanceMatrix.array.set(p.instances.matrices); mesh.instanceMatrix.needsUpdate = true;
    if (p.instances.colors) {
      if (!mesh.instanceColor) mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3), 3);
      if (mesh.instanceColor.count < p.instances.count) throw new Error('Replay instance color capacity changed.');
      mesh.instanceColor.array.set(p.instances.colors); mesh.instanceColor.needsUpdate = true;
    } else mesh.instanceColor = null;
  }
  if (p.morph) {
    const target = (o as any).morphTargetInfluences as number[] | undefined;
    if (!target || target.length !== p.morph.length) throw new Error('Replay morph target layout changed.');
    for (let i = 0; i < target.length; i++) target[i] = p.morph[i];
  }
  if (p.light) {
    const light = o as Light;
    if (!light.isLight) throw new Error('Replay light type changed.');
    light.intensity = p.light.intensity; light.color.setRGB(...p.light.color);
  }
}
export class ScenePoseReplay {
  private nodes = new Map<string, { object: Object3D; parent: Object3D | null }>();
  private saved: Map<string, ReplayPose> | null = null;
  private savedCamera: ReplayPose | null = null;
  private savedFov = 0;
  private previousTime = -Infinity;
  constructor(private camera: PerspectiveCamera, private maxNodes = 10000) {}
  capture(time: number, roots: readonly Object3D[]): ReplayFrame {
    if (this.saved) throw new Error('Cannot capture while a replay is applied.');
    const actors: Record<string, ReplayPose> = Object.create(null);
    for (const root of roots) root.traverse(object => {
      if (object === this.camera || actors[object.uuid]) return;
      const known = this.nodes.get(object.uuid);
      if (known && (known.object !== object || known.parent !== object.parent)) throw new Error('Replay scene topology changed.');
      if (!known) {
        if (this.nodes.size >= this.maxNodes) throw new Error('Replay scene exceeds the tracked-object limit.');
        this.nodes.set(object.uuid, { object, parent: object.parent });
      }
      actors[object.uuid] = readPose(object);
    });
    const frame = { time, camera: readPose(this.camera), fov: this.camera.fov, actors };
    validateReplayFrame(frame, this.previousTime); this.previousTime = time;
    return frame;
  }
  /** Preserve the live pose so cancellation, errors and completed exports can restore it exactly. */
  begin() {
    if (this.saved) throw new Error('Replay already active.');
    for (const { object, parent } of this.nodes.values()) if (object.parent !== parent) throw new Error('Replay scene topology changed since capture.');
    this.saved = new Map();
    for (const [id, { object }] of this.nodes) this.saved.set(id, readPose(object));
    this.savedCamera = readPose(this.camera); this.savedFov = this.camera.fov;
  }
  apply(frames: readonly ReplayFrame[], time: number, maxGap = 0.5) {
    if (!this.saved) throw new Error('Replay is not active.');
    this.applyFrame(sampleReplay(frames, time, maxGap));
  }
  /** Apply a pre-sampled frame, allowing a streaming journal to keep only nearby chunks in memory. */
  applyFrame(frame: ReplayFrame) {
    if (!this.saved) throw new Error('Replay is not active.');
    for (const { object, parent } of this.nodes.values()) if (object.parent !== parent) throw new Error('Replay scene topology changed during playback.');
    writePose(this.camera, frame.camera); this.camera.fov = frame.fov; this.camera.updateProjectionMatrix();
    for (const [id, { object }] of this.nodes) {
      const pose = frame.actors[id];
      if (pose) writePose(object, pose); else object.visible = false;
    }
  }
  end() {
    if (!this.saved || !this.savedCamera) return;
    for (const [id, pose] of this.saved) { const node = this.nodes.get(id); if (node) writePose(node.object, pose); }
    writePose(this.camera, this.savedCamera); this.camera.fov = this.savedFov; this.camera.updateProjectionMatrix();
    this.saved = null; this.savedCamera = null;
  }
}
