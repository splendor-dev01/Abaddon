// Light rain: streaks falling in a box that follows the camera, animated on the GPU. Left out of the reflection pass.
import * as T from 'three';
import { LAYER_NOREFL } from './reflect';

export function makeRain(n = 9000) {
  const pos = new Float32Array(n * 2 * 3),
    seed = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = Math.random(),
      y = Math.random(),
      z = Math.random();
    for (let k = 0; k < 2; k++) {
      pos.set([x, y, z], (i * 2 + k) * 3);
      seed[i * 2 + k] = k; // 0 = head, 1 = tail
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('aEnd', new T.BufferAttribute(seed, 1));
  const u = { uTime: { value: 0 }, uCam: { value: new T.Vector3() }, uBox: { value: new T.Vector3(46, 26, 46) }, uK: { value: 1 } };
  const m = new T.ShaderMaterial({
    uniforms: u,
    vertexShader: `attribute float aEnd; uniform float uTime; uniform vec3 uCam; uniform vec3 uBox; varying float vA;
      void main(){
        vec3 p = position * uBox;
        float sp = 8.5 + position.x * 2.0;
        p.y = mod(p.y - uTime * sp, uBox.y);
        p.x = mod(p.x + uTime * 0.9 - uCam.x + uBox.x * 0.5, uBox.x) + uCam.x - uBox.x * 0.5;
        p.z = mod(p.z - uCam.z + uBox.z * 0.5, uBox.z) + uCam.z - uBox.z * 0.5;
        p.y += uCam.y - uBox.y * 0.45;
        p += aEnd * vec3(0.03, 0.42, 0.0);
        vA = 1.0 - aEnd * 0.8;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform float uK; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.62, 0.68, 0.78) * 0.5, 0.22 * vA * uK); }`,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const lines = new T.LineSegments(g, m);
  lines.frustumCulled = false;
  lines.layers.set(LAYER_NOREFL);
  lines.userData.u = u;
  return lines;
}
