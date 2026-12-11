// Sky and image-based lighting for the slice, from two CC0 Poly Haven HDRIs (public/assets/street/assets.json):
// "Modern Evening Street" lights and reflects the scene (a real street at dusk), "Cedar Bridge Sunset 2" is the
// visible overcast dusk sky. The lighting HDRI is stored as RGBE in a PNG (left half mantissas, right half exponent)
// because the artifact host does not serve .hdr files; it is decoded here into a half-float texture.
import * as T from 'three';

const BASE = import.meta.env.BASE_URL + 'assets/street/';

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('image ' + url));
    im.src = url;
  });
}

/** Decode the RGBE pair PNG into an equirectangular half-float texture. */
export async function loadRGBE(file: string) {
  const im = await loadImage(BASE + file);
  const W = im.width / 2,
    H = im.height;
  const c = document.createElement('canvas');
  c.width = im.width;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(im, 0, 0);
  const px = g.getImageData(0, 0, im.width, H).data;
  const out = new Uint16Array(W * H * 4);
  const toH = T.DataUtils.toHalfFloat;
  for (let y = 0; y < H; y++) {
    const row = (H - 1 - y) * W; // DataTexture row 0 is the bottom
    for (let x = 0; x < W; x++) {
      const i = (y * im.width + x) * 4,
        j = (y * im.width + W + x) * 4;
      const e = px[j];
      const f = e > 0 ? Math.pow(2, e - 136) : 0;
      const o = (row + x) * 4;
      out[o] = toH(px[i] * f);
      out[o + 1] = toH(px[i + 1] * f);
      out[o + 2] = toH(px[i + 2] * f);
      out[o + 3] = toH(1);
    }
  }
  const t = new T.DataTexture(out, W, H, T.RGBAFormat, T.HalfFloatType);
  t.mapping = T.EquirectangularReflectionMapping;
  t.colorSpace = T.LinearSRGBColorSpace;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export async function loadEnvironment(renderer: T.WebGLRenderer, manifest: any) {
  const eq = await loadRGBE(manifest.hdri.env.file);
  const pm = new T.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(eq).texture;
  pm.dispose();
  eq.dispose();
  return env;
}

/** Sky dome: the upper hemisphere of the sky HDRI (stored / scale as sRGB JPEG), fading to haze at the horizon. */
export function skyDome(manifest: any) {
  const t = new T.TextureLoader().load(BASE + manifest.hdri.sky.file);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = T.RepeatWrapping;
  const u = {
    tSky: { value: t },
    uScale: { value: manifest.hdri.sky.scale },
    uK: { value: 0.35 },
    uRot: { value: 0 },
    uHaze: { value: new T.Color(0.32, 0.36, 0.44) },
    uTint: { value: new T.Color(1, 1, 1) }, // colour balance of the sky (lavender for the clear-dusk look)
  };
  const m = new T.ShaderMaterial({
    uniforms: u,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
      vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform sampler2D tSky; uniform float uScale, uK, uRot; uniform vec3 uHaze, uTint; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float u = atan(d.z, d.x) * 0.15915494 + 0.5 + uRot;
        float v = asin(clamp(d.y, 0.0, 1.0)) / 1.5707963;
        vec3 c = texture2D(tSky, vec2(u, max(v, 0.004))).rgb * uScale * uK * uTint;
        // atmospheric haze near the horizon and below it (the street canyon hides the ground anyway)
        float hz = 1.0 - smoothstep(0.0, 0.12, d.y);
        c = mix(c, uHaze * uK * 2.2, hz * 0.6);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: T.BackSide,
    depthWrite: false,
    toneMapped: true,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(4000, 48, 24), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'sky';
  mesh.userData.u = u;
  return mesh;
}
