import * as THREE from 'three';

export interface DuskSkyRig {
  mesh: THREE.Mesh;
  envMap: THREE.Texture;
  sunDirection: THREE.Vector3;
  update: (elapsed: number) => void;
  dispose: () => void;
}

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = clamp(dir.y, -0.25, 1.0);
    float hy = max(dir.y, 0.0);

    // Rich civic-twilight dusk vertical gradient
    vec3 zenith = vec3(0.065, 0.105, 0.195);     // deep indigo-slate
    vec3 midSky = vec3(0.155, 0.225, 0.365);     // dusty cobalt
    vec3 horizonCool = vec3(0.28, 0.31, 0.42);   // cool slate-mauve opposite sun
    vec3 horizonWarm = vec3(0.86, 0.46, 0.24);   // rich amber-apricot sunset band
    vec3 horizonGlow = vec3(1.0, 0.69, 0.39);    // sunlit core

    vec3 sunHoriz = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
    vec3 dirHoriz = normalize(vec3(dir.x, 0.0001, dir.z));
    float sunAzimuth = clamp(dot(dirHoriz, sunHoriz) * 0.5 + 0.5, 0.0001, 1.0);
    float sunAzSharp = pow(sunAzimuth, 3.2);
    float sunAzWide = pow(sunAzimuth, 1.45);

    vec3 horizon = mix(horizonCool, horizonWarm, sunAzWide * 0.88);
    horizon = mix(horizon, horizonGlow, sunAzSharp * 0.42);

    // Blend vertical bands
    float lowBand = pow(max(1.0 - hy, 0.0001), 4.2);
    float midBand = smoothstep(0.0, 0.52, hy);
    vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, hy));
    col = mix(col, zenith, midBand);

    // Warm dusky mauve belt near low-mid sky toward sunset
    vec3 mauve = vec3(0.48, 0.29, 0.34);
    float beltDiff = (hy - 0.14) * 5.8;
    float belt = exp(-(beltDiff * beltDiff)) * sunAzWide;
    col = mix(col, mauve, belt * 0.48);
    col += horizonGlow * lowBand * sunAzSharp * 0.42;

    // Soft solar scattering halo & subtle crisp low sun disk
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0001);
    col += vec3(1.0, 0.62, 0.32) * pow(sunDot, 10.0) * 0.45;
    col += vec3(1.0, 0.82, 0.56) * pow(sunDot, 120.0) * 1.1;
    col += vec3(1.0, 0.94, 0.84) * smoothstep(0.9985, 0.9996, sunDot) * 2.2;

    // Layered drifting dusk stratus/cirrus clouds
    if (dir.y > 0.015) {
      vec2 uv = dir.xz / (dir.y + 0.16);
      vec2 drift = vec2(uTime * 0.006, uTime * 0.0025);
      float c1 = fbm(uv * 1.15 + drift);
      float c2 = fbm(uv * 2.6 - drift * 1.4 + vec2(4.2, -2.1));
      float cloud = smoothstep(0.48, 0.78, c1 * 0.72 + c2 * 0.28);
      // Fade clouds gently near extreme horizon haze and zenith
      cloud *= smoothstep(0.015, 0.14, dir.y) * (1.0 - smoothstep(0.32, 0.92, dir.y));

      vec3 cloudShadow = vec3(0.11, 0.13, 0.21);
      vec3 cloudLit = mix(vec3(0.46, 0.36, 0.42), vec3(0.98, 0.58, 0.32), pow(sunAzimuth, 1.8));
      float rim = clamp((1.0 - c2) * 0.85 + pow(sunDot, 3.0) * 0.8, 0.0, 1.0);
      vec3 cloudCol = mix(cloudShadow, cloudLit, rim);
      col = mix(col, cloudCol, cloud * 0.56);
    }

    // Subtle below-horizon urban glow (matches fog & street bounce)
    if (y < 0.0) {
      vec3 groundHaze = vec3(0.11, 0.12, 0.16) + vec3(0.12, 0.07, 0.03) * sunAzWide;
      col = mix(horizon * 0.42, groundHaze, smoothstep(0.0, 0.18, -y));
    }

    // Very subtle twinkling first dusk stars near zenith opposite sun
    if (dir.y > 0.35) {
      vec2 suv = floor(dir.xz / dir.y * 210.0);
      float st = hash(suv);
      if (st > 0.9986) {
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + st * 400.0);
        float vis = smoothstep(0.35, 0.82, dir.y) * (1.0 - sunAzSharp * 0.8);
        col += vec3(0.75, 0.84, 1.0) * vis * twinkle * 0.55;
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createDuskSky(renderer: THREE.WebGLRenderer): DuskSkyRig {
  // Low golden-hour sun positioned to the WSW, casting crisp diagonal shadows across rooftop
  const sunDirection = new THREE.Vector3(-0.84, 0.19, 0.51).normalize();

  const uniforms = {
    uSunDir: { value: sunDirection.clone() },
    uTime: { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(480, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    name: 'MAT_SkyDome_DuskGLSL',
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.name = 'ENV_SkyDome_CustomShader';
  mesh.userData = { excludeFromExport: true };
  mesh.frustumCulled = false;

  // Bake PBR environment map via PMREMGenerator so puddles & metals reflect the full dusk sky accurately
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();

  const envScene = new THREE.Scene();
  // Use a sphere comfortably inside PMREM's near/far clip planes (and pass explicit far = 200)
  const envSkyGeo = new THREE.SphereGeometry(52, 24, 16);
  const envSky = new THREE.Mesh(envSkyGeo, skyMat);
  envSky.renderOrder = -1;
  envScene.add(envSky);

  // Subtle dark lower urban bounce hemisphere so undersides & metals feel grounded
  const darkBase = new THREE.MeshBasicMaterial({ color: '#181e2a', side: THREE.DoubleSide });
  const floorGeo = new THREE.CircleGeometry(46, 24);
  const floor = new THREE.Mesh(floorGeo, darkBase);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -18;
  envScene.add(floor);

  const rt = pmrem.fromScene(envScene, 0.028, 0.1, 200);
  const envMap = rt.texture;

  // Clean up temporary reflection generator resources
  envSkyGeo.dispose();
  floorGeo.dispose();
  darkBase.dispose();
  pmrem.dispose();

  return {
    mesh,
    envMap,
    sunDirection,
    update(elapsed: number) {
      uniforms.uTime.value = elapsed;
    },
    dispose() {
      skyGeo.dispose();
      skyMat.dispose();
      rt.dispose();
    },
  };
}
