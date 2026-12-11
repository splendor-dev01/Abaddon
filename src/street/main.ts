// ABADDON — W 125th St vertical slice (street.html). One street of Harlem built from NYC Open Data and CC0 scans, with
// the game's characters and the game's follow camera. See docs/visual/09-vertical-slice-plan.md.
import '../core/util'; // colour management off, as in the game
import * as T from 'three';
import { renderer, scene, camera, hemi, sun, cv } from '../core/renderer';
import { cam } from '../core/state';
import { camTarget, followCamera } from '../camera/follow';
import { Human, loadHumans, setHumanEnv, CIV_BASES, STREET_BASES } from '../characters/humans';
import { streetLook } from '../characters/skins';
import { BuildingIndex, loadStreetData } from './data';
import { buildBridge } from './bridge';
import { GroundIndex, buildGround } from './ground';
import { Lights, buildBuildings } from './facades';
import { Collider, buildProps } from './props';
import { loadManifest, texturesReady } from './materials';
import { loadEnvironment, skyDome } from './sky';
import { Reflection, LAYER_GROUND, LAYER_NOREFL } from './reflect';
import { WET } from './wet';
import { LightRig, bakeLightPool } from './lightpool';
import { Post } from './post';
import { makeRain } from './rain';
import { Actor, World, animate, bindInput, companionUpdate, keys, makeActor, playerUpdate } from './player';
import { Traffic } from './traffic';
import { Crowd } from './crowd';

const $ = (id: string) => document.getElementById(id)!;
const status = (t: string) => ($('status').textContent = t);
const params = new URLSearchParams(location.search);
const Q = {
  ao: params.get('ao') !== '0',
  refl: params.get('refl') !== '0',
  rain: params.get('rain') !== '0' && params.get('look') !== 'clear',
  peds: params.get('peds') !== '0',
  cars: params.get('cars') !== '0',
  // look=clear: the concept keyframe's mood (clear dusk after rain: lavender sky, low warm sun, wet ground, no rain)
  clear: params.get('look') === 'clear',
};

async function boot() {
  status('Loading W 125th St data…');
  const [data, manifest] = await Promise.all([loadStreetData(), loadManifest()]);
  const bld = new BuildingIndex(data.buildings);
  const gi = new GroundIndex(data);
  const lights: Lights = [];
  const colliders: Collider[] = [];
  status('Building the street…');
  scene.add(buildGround(data));
  scene.add(buildBuildings(data, bld, lights));
  scene.add(buildProps(data, gi, lights, colliders));
  // art-directed bridge backdrop (a stand-in that read as a grey box tower and has no real counterpart on
  // W 125th St): off by default since 2026-12-11, kept for comparison with ?bridge=1
  if (params.get('bridge') === '1') scene.add(buildBridge(392, -6));
  bakeLightPool(lights);
  const world = new World(bld, gi, colliders);

  // ---- light: dusk HDRI for ambient and reflections, overcast sky, a low warm sun behind the clouds in the WNW
  status('Lighting…');
  const env = await loadEnvironment(renderer, manifest);
  scene.environment = env;
  (scene as any).environmentIntensity = 0.068;
  const sky = skyDome(manifest);
  sky.userData.u.uK.value = 0.26;
  scene.add(sky);
  scene.background = null;
  scene.fog = new T.FogExp2(0x404a5c, 0.0042);
  (scene.fog as T.FogExp2).color.setRGB(0.055, 0.065, 0.085);
  hemi.color.setRGB(0.46, 0.52, 0.68);
  hemi.groundColor.setRGB(0.14, 0.115, 0.095);
  hemi.intensity = 0.017 * Math.PI;
  sun.color.setRGB(1.0, 0.64, 0.4);
  sun.intensity = 0.065 * Math.PI;
  sun.shadow.radius = 4;
  if (Q.clear) {
    const su = sky.userData.u;
    su.uK.value = 0.36;
    su.uTint.value.setRGB(0.76, 0.83, 1.25);
    su.uHaze.value.setRGB(0.5, 0.4, 0.38); // peach at the horizon
    hemi.color.setRGB(0.5, 0.5, 0.72);
    hemi.intensity = 0.022 * Math.PI;
    sun.color.setRGB(1.0, 0.56, 0.32);
    sun.intensity = 0.13 * Math.PI;
    (scene.fog as T.FogExp2).color.setRGB(0.075, 0.07, 0.085);
  }
  renderer.toneMapping = T.AgXToneMapping;
  renderer.toneMappingExposure = Number(params.get('exp') || 1.28);
  camera.layers.enable(LAYER_GROUND);
  camera.layers.enable(LAYER_NOREFL);
  const rig = new LightRig(scene, lights, 6);

  // ---- characters
  status('Loading characters…');
  setHumanEnv(env, 0.55);
  await loadHumans((k) => status(`Loading characters… ${Math.round(k * 100)}%`), [...STREET_BASES, ...(Q.peds ? CIV_BASES : [])]);
  // the playable pair in streetwear (street_male / street_female, built by tools/characters/build_humans.py)
  const male = makeActor(new Human(streetLook(false)), 1, 14, -13.1, Math.PI / 2);
  const female = makeActor(new Human(streetLook(true)), 2, 14, -12.0, Math.PI / 2);
  for (const a of [male, female]) {
    scene.add(a.rig.root);
    a.y = gi.height(a.x, a.z);
  }
  let lead: Actor = male,
    follow: Actor = female;
  const traffic = Q.cars ? new Traffic(scene, gi, lights, data.hydrants) : null;
  const crowd = Q.peds ? new Crowd(scene, world, gi, Number(params.get('crowd') || 56)) : null;
  const rain = makeRain();
  rain.visible = Q.rain;
  scene.add(rain);
  WET.uRain.value = Q.rain ? 1 : 0;

  // ---- camera: the game's follow camera, framed low and looking east down the sidewalk
  cam.yaw = Number(params.get('yaw') || -Math.PI / 2);
  cam.pitch = Number(params.get('pitch') || 0.16);
  cam.dist = Number(params.get('dist') || 4.4);
  camTarget.set(male.x, male.y + 1.55, male.z); // start on the player instead of swooping in from the origin

  const refl = new Reflection(renderer);
  refl.enabled = Q.refl;
  const post = new Post(renderer, scene, camera, { ao: Q.ao });
  const resize = () => {
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    refl.setSize(w * pr, h * pr);
    post.setSize(w, h);
    WET.uRes.value.set(w * pr, h * pr);
  };
  addEventListener('resize', resize);
  resize();
  WET.tLight.value = refl.blurB.texture;
  WET.tSoft.value = refl.soft.texture;

  bindInput(cv, (code) => {
    if (code === 'Tab') {
      [lead, follow] = [follow, lead];
      $('who').textContent = lead === male ? 'Male' : 'Female';
    }
    if (code === 'KeyR') {
      rain.visible = !rain.visible;
      WET.uRain.value = rain.visible ? 1 : 0;
    }
    if (code === 'KeyH') $('help').hidden = !$('help').hidden;
  });
  $('who').textContent = 'Male';

  status('Preparing textures…');
  await texturesReady();
  $('loading').hidden = true;
  (window as any).__street = { crowd, traffic, scene, camera, renderer, world, male, female, cam, keys, post, refl, rig, sky, rain, WET, hemi, sun, T, ready: true };

  const clock = new T.Clock();
  let t = 0;
  const frame = () => {
    const dt = Math.min(0.05, clock.getDelta());
    t += dt;
    playerUpdate(lead, world, dt);
    companionUpdate(follow, lead, world, dt);
    animate(lead, dt);
    animate(follow, dt);
    traffic && traffic.update(dt, t);
    crowd && crowd.update(dt, [lead, follow]);
    followCamera(dt, lead, keys, (x, z, y) => world.solid(x, z, y));
    rig.update(lead.x, lead.z);
    // shadow camera follows the player
    sun.position.set(lead.x - 60, Q.clear ? 16 : 28, lead.z - 18); // lower sun = warm rim light in the clear look
    sun.target.position.set(lead.x, 0, lead.z);
    sky.position.copy(camera.position);
    WET.uTime.value = t;
    rain.userData.u.uTime.value = t;
    rain.userData.u.uCam.value.copy(camera.position);
    const gm = scene.getObjectByName('bld:glass') as T.Mesh;
    if (gm) ((gm.material as any).userData.u.uTime.value = t);
    camera.updateMatrixWorld();
    crowd && crowd.cull(camera);
    refl.render(scene, camera);
    post.render(t);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error(e);
  status('Could not start the street: ' + (e && e.message ? e.message : e));
});
