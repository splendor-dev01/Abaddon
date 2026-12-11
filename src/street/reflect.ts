// Planar reflection for the wet street. Each frame the scene is drawn once more from the main camera mirrored in the
// plane y = PLANE (between road and sidewalk level), with an oblique near plane so nothing below the plane shows.
// Then the image is blurred twice with a kernel stretched vertically (wet asphalt smears reflections along the view
// direction): a light blur for puddles and a strong one for the wet film. Ground materials sample both in screen
// space (see wet.ts). The camera-mirroring maths follows three.js' Reflector (examples/jsm/objects/Reflector.js, MIT).
import * as T from 'three';

export const PLANE = 0.08;
export const LAYER_GROUND = 2; // ground surfaces: drawn by the main camera, not mirrored
export const LAYER_NOREFL = 3; // rain and other things left out of the reflection

const mirrorCam = new T.PerspectiveCamera();
const n = new T.Vector3(0, 1, 0),
  planePt = new T.Vector3(0, PLANE, 0);
const plane = new T.Plane(),
  clip = new T.Vector4(),
  q = new T.Vector4();
const view = new T.Vector3(),
  target = new T.Vector3(),
  look = new T.Vector3(0, 0, -1),
  rot = new T.Matrix4();

type RT = T.WebGLRenderTarget;
export class Reflection {
  sharp: RT;
  blurA: RT;
  blurB: RT;
  soft: RT;
  quad: T.Mesh;
  qScene = new T.Scene();
  qCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  blurMat: T.ShaderMaterial;
  scale = 0.5;
  enabled = true;
  constructor(public renderer: T.WebGLRenderer) {
    const opt = { type: T.HalfFloatType, depthBuffer: true, samples: 0 };
    this.sharp = new T.WebGLRenderTarget(4, 4, opt);
    this.blurA = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false });
    this.blurB = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false });
    this.soft = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false });
    this.blurMat = new T.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uDir: { value: new T.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
        void main(){
          vec4 s = texture2D(tSrc, vUv) * 0.2270;
          s += (texture2D(tSrc, vUv + uDir * 1.3846) + texture2D(tSrc, vUv - uDir * 1.3846)) * 0.3162;
          s += (texture2D(tSrc, vUv + uDir * 3.2308) + texture2D(tSrc, vUv - uDir * 3.2308)) * 0.0703;
          gl_FragColor = s;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.blurMat);
    this.quad.frustumCulled = false;
    this.qScene.add(this.quad);
  }
  setSize(w: number, h: number) {
    const sw = Math.max(4, Math.floor(w * this.scale)),
      sh = Math.max(4, Math.floor(h * this.scale));
    this.sharp.setSize(sw, sh);
    this.blurA.setSize(Math.max(4, sw >> 1), Math.max(4, sh >> 1));
    this.blurB.setSize(Math.max(4, sw >> 1), Math.max(4, sh >> 1));
    this.soft.setSize(Math.max(4, sw >> 1), Math.max(4, sh >> 1));
  }
  private pass(src: T.Texture, dst: RT, dx: number, dy: number) {
    this.blurMat.uniforms.tSrc.value = src;
    this.blurMat.uniforms.uDir.value.set(dx / dst.width, dy / dst.height);
    this.renderer.setRenderTarget(dst);
    this.renderer.render(this.qScene, this.qCam);
  }
  render(scene: T.Scene, camera: T.PerspectiveCamera) {
    if (!this.enabled) return;
    const r = this.renderer;
    // mirror the camera (Reflector.js)
    const camPos = new T.Vector3().setFromMatrixPosition(camera.matrixWorld);
    view.subVectors(planePt, camPos);
    if (view.dot(n) > 0) return; // camera under the plane
    view.reflect(n).negate().add(planePt);
    rot.extractRotation(camera.matrixWorld);
    look.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    target.subVectors(planePt, look).reflect(n).negate().add(planePt);
    mirrorCam.position.copy(view);
    mirrorCam.up.set(0, 1, 0).applyMatrix4(rot).reflect(n);
    mirrorCam.lookAt(target);
    mirrorCam.far = camera.far;
    mirrorCam.updateMatrixWorld();
    mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
    // oblique near plane = the mirror plane
    plane.setFromNormalAndCoplanarPoint(n, planePt).applyMatrix4(mirrorCam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = mirrorCam.projectionMatrix;
    q.x = (Math.sign(clip.x) + pm.elements[8]) / pm.elements[0];
    q.y = (Math.sign(clip.y) + pm.elements[9]) / pm.elements[5];
    q.z = -1.0;
    q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    clip.multiplyScalar(2.0 / clip.dot(q));
    pm.elements[2] = clip.x;
    pm.elements[6] = clip.y;
    pm.elements[10] = clip.z + 1.0;
    pm.elements[14] = clip.w;
    mirrorCam.layers.set(0);
    const prevTarget = r.getRenderTarget();
    const prevXr = r.xr.enabled,
      prevShadow = r.shadowMap.autoUpdate;
    r.xr.enabled = false;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.sharp);
    r.clear();
    r.render(scene, mirrorCam);
    // separable blur, stronger vertically: light result (puddles) in blurB, strong result (wet film) in soft
    this.pass(this.sharp.texture, this.blurA, 0.8, 0);
    this.pass(this.blurA.texture, this.blurB, 0, 2.2);
    this.pass(this.blurB.texture, this.blurA, 1.6, 0);
    this.pass(this.blurA.texture, this.soft, 0, 6.0);
    r.xr.enabled = prevXr;
    r.shadowMap.autoUpdate = prevShadow;
    r.setRenderTarget(prevTarget);
  }
}
