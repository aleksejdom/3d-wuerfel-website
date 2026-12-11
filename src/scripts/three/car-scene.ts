import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { gsap } from 'gsap';
import { makeCubeMaterial, SECOND_FINISH } from './cube-materials';
import { buildVehicle, VEHICLE_FOR, type VehicleKind } from './vehicles';
import { floorTexture } from './floors';
import { buildBranchProps } from './world-props';

/**
 * Start page game: drive a small vehicle through a hilly open world (W A S D / arrow keys, joystick on phones),
 * a chase camera follows it. Trees stop the car, ramps and cliff edges send it flying, and every cube it hits
 * at speed shatters. "Alle Würfel zurückholen" drops them back in.
 */
export interface SceneOptions {
  container: HTMLElement;
  material: string;
  accent: string;
  floor: string;
  /** branch slug: picks the vehicle (toy car, monster truck, ambulance …) */
  branch?: string;
  onModeChange?: (mode: 'desktop' | 'mobile') => void;
  /** number of smashed cubes */
  onLostChange?: (count: number) => void;
}

const S = 0.8;                    // cube size
const CUBES_DESKTOP = 16;
const CUBES_MOBILE = 10;
const CAR = { len: 1.15, wid: 0.62, hgt: 0.34 };
const MAX_SPEED = 10.5;
const HALF = 26;                  // the world reaches from -HALF to HALF on x and z
const TURN = 5.5;                 // rad/s at full speed
const BREAK_SPEED = 2.2;          // slower bumps only push the cubes
const K = 1.3;                    // car scale

interface Cube {
  mesh: THREE.Mesh;
  rb: RAPIER.RigidBody;
  blob: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  lost: boolean;
  beacon: THREE.Mesh;
}

function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  grd.addColorStop(0, 'rgba(40,28,15,0.55)');
  grd.addColorStop(0.5, 'rgba(40,28,15,0.22)');
  grd.addColorStop(1, 'rgba(40,28,15,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** A chunky toy car built from simple shapes; the body takes the branch accent colour. */
function buildCar(accent: string) {
  const car = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: accent, roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: '#1d1b19', roughness: 0.7 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#2c3540', roughness: 0.05, metalness: 0.2, transmission: 0, clearcoat: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d9d6d0', roughness: 0.25, metalness: 1 });
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4d6').multiplyScalar(2.2), toneMapped: false });
  const rear = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3b2f').multiplyScalar(1.6), toneMapped: false });
  const shadow = (m: THREE.Mesh) => { m.castShadow = true; m.receiveShadow = true; return m; };

  const body = shadow(new THREE.Mesh(new RoundedBoxGeometry(CAR.len, CAR.hgt * 0.62, CAR.wid, 4, 0.09), paint));
  body.position.y = 0.2;
  const cabin = shadow(new THREE.Mesh(new RoundedBoxGeometry(CAR.len * 0.5, CAR.hgt * 0.55, CAR.wid * 0.86, 4, 0.1), paint));
  cabin.position.set(-0.06, 0.39, 0);
  const windows = new THREE.Mesh(new RoundedBoxGeometry(CAR.len * 0.52, CAR.hgt * 0.36, CAR.wid * 0.88, 3, 0.06), glass);
  windows.position.set(-0.06, 0.4, 0);
  const bumperF = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.1, CAR.wid * 0.94, 2, 0.03), chrome));
  bumperF.position.set(CAR.len / 2, 0.13, 0);
  const bumperR = bumperF.clone(); bumperR.position.x = -CAR.len / 2;
  car.add(body, cabin, windows, bumperF, bumperR);
  for (const z of [-0.19, 0.19]) {
    const hl = new THREE.Mesh(new THREE.CircleGeometry(0.055, 20), light);
    hl.rotation.y = Math.PI / 2; hl.position.set(CAR.len / 2 + 0.002, 0.24, z);
    const tl = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.1), rear);
    tl.rotation.y = -Math.PI / 2; tl.position.set(-CAR.len / 2 - 0.002, 0.24, z);
    car.add(hl, tl);
  }
  const wheels: THREE.Group[] = [];
  const steer: THREE.Group[] = [];
  const tyre = new THREE.CylinderGeometry(0.15, 0.15, 0.12, 24).rotateX(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.075, 0.075, 0.125, 16).rotateX(Math.PI / 2);
  for (const [x, z] of [[0.36, 0.3], [0.36, -0.3], [-0.36, 0.3], [-0.36, -0.3]] as const) {
    const mount = new THREE.Group(); mount.position.set(x, 0.15, z);
    const wheel = new THREE.Group();
    wheel.add(shadow(new THREE.Mesh(tyre, dark)), new THREE.Mesh(hub, chrome));
    mount.add(wheel);
    car.add(mount);
    wheels.push(wheel);
    if (x > 0) steer.push(mount);
  }
  return { car, wheels, steer, paint };
}

export async function createCubeScene(opts: SceneOptions) {
  await RAPIER.init();
  const { container } = opts;
  const mobile = matchMedia('(pointer: coarse)').matches || container.clientWidth < 760;
  opts.onModeChange?.(mobile ? 'mobile' : 'desktop');

  // ---------- renderer / scene ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(opts.floor);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  // chase camera: placed every frame behind the car
  const camera = new THREE.PerspectiveCamera(mobile ? 60 : 52, 1, 0.1, 140);
  camera.position.set(0, 3, 10);

  scene.add(new THREE.HemisphereLight('#fffaf2', '#d8cfc2', 0.55));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(-6, 11, -4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 46 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.radius = 9;
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);       // the light travels with the car so its shadow map always covers the surroundings
  const fill = new THREE.DirectionalLight('#ffffff', 0.5);
  fill.position.set(6, 5, 8);
  scene.add(fill);

  // ---------- physics ----------
  const world = new RAPIER.World({ x: 0, y: -14, z: 0 });
  // branch floor: textured surface tinted toward the page background, fading into it with distance
  const floorTint = (bg: string) => {
    const c = new THREE.Color(bg); const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl);
    // the textures carry their own colours; on a dark page they are dimmed toward the background
    return hsl.l < 0.5 ? new THREE.Color('#ffffff').lerp(c, 0.52) : new THREE.Color('#ffffff').lerp(c, 0.08);
  };
  const floorMat = new THREE.MeshStandardMaterial({ color: floorTint(opts.floor), map: floorTexture(opts.branch ?? ''), roughness: 0.82, metalness: 0 });
  scene.fog = new THREE.Fog(opts.floor, 24, 66);

  // ---------- terrain: rolling hills, two table mountains with cliffs, a rim that closes the world ----------
  const sm = (a: number, b: number, v: number) => { const t = THREE.MathUtils.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const MESA = { x: 15, z: -13, r: 6, h: 3.4 };                    // reached by the long ramp, cliffs all around
  const MESA2 = { x: -15, z: -14, r: 6.5, h: 2.2 };                // a hill road leads up from the start side, the rest drops off
  // flat building sites [x, z, radius, height]: start area and the ground under the ramps
  const FLATS: [number, number, number, number][] = [[0, 2, 6.5, 0], [5.2, -13, 4.4, 0], [-8.75, 6, 6.2, 0], [15, -3, 3.2, 0]];
  const hills = (x: number, z: number) => (0.95 * Math.sin(x * 0.17 + 1.3) * Math.cos(z * 0.15 - 0.4) + 0.55 * Math.sin(x * 0.33 + z * 0.29 + 2) + 0.22 * Math.sin(z * 0.61 - x * 0.47)) * 1.15 + 0.35;
  // places for the oversized branch landmarks [x, z, yaw, which of the three]: level ground at the natural height
  const SLOTS: [number, number, number, number][] = [[8.5, 8.5, 0.5, 0], [-4.5, -10, -0.35, 1], [20, 6.5, 1.2, 2], [-19, 15, -0.9, 0], [1, 18, 0.15, 1], [-21, -1, 1.5, 2]];
  for (const [x, z] of SLOTS) FLATS.push([x, z, 3.6, hills(x, z)]);
  const terrainH = (x: number, z: number) => {
    let h = hills(x, z);
    for (const [fx, fz, fr, fh] of FLATS) h = fh + (h - fh) * sm(fr, fr + 4, Math.hypot(x - fx, z - fz));
    const d1 = Math.hypot(x - MESA.x, z - MESA.z);
    h += (MESA.h - h) * sm(MESA.r + 0.7, MESA.r, d1);
    const dx2 = x - MESA2.x, dz2 = z - MESA2.z, d2 = Math.hypot(dx2, dz2);
    const gentle = Math.max(0, dz2 / (d2 || 1));                      // towards +z (the start side) the slope is drivable
    h += (MESA2.h - h) * sm(MESA2.r + 0.7 + gentle * gentle * 8, MESA2.r, d2);
    const edge = Math.max(Math.abs(x), Math.abs(z));
    // beyond the rim the wall grows into a mountain range with ridges and peaks
    const ridge = Math.abs(Math.sin(x * 0.21 + z * 0.13 + 0.7)) * 5.5 + Math.abs(Math.sin(x * 0.47 - z * 0.39 + 2.1)) * 2.6 + Math.sin(x * 1.3 + 0.4) * Math.sin(z * 1.1 + 1.9) * 0.9;
    return h + sm(HALF - 1.5, HALF + 2.5, edge) * 7 + sm(HALF + 0.5, HALF + 7, edge) * (2.5 + ridge);
  };
  const SEG = 128, SIZE = 80;
  const terrainGeo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
  { const pos = terrainGeo.getAttribute('position'); const rnd = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), edge = Math.max(Math.abs(x), Math.abs(z));
      // out of reach behind the rim the rock is broken up into crags
      const crag = sm(HALF + 0.4, HALF + 3.2, edge) * ((rnd(Math.round(x / 2.5), Math.round(z / 2.5)) - 0.5) * 3.2 + (rnd(x, z) - 0.5) * 1.5);
      pos.setY(i, terrainH(x, z) + crag);
    }
    terrainGeo.computeVertexNormals(); }
  // only level ground carries the branch floor: the rim mountains and the cliffs are rock (strata, lighter towards the peaks)
  {
    const pos = terrainGeo.getAttribute('position'), nor = terrainGeo.getAttribute('normal');
    const rock = new Float32Array(pos.count), rcol = new Float32Array(pos.count * 3), c = new THREE.Color();
    const dark = new THREE.Color('#5d5955'), mid = new THREE.Color('#8b847c'), light = new THREE.Color('#b3aba0'), snow = new THREE.Color('#f5f6f7');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const edge = Math.max(Math.abs(x), Math.abs(z));
      rock[i] = Math.max(sm(HALF - 1.2, HALF + 0.6, edge), sm(0.8, 0.6, nor.getY(i)));
      const strata = 0.5 + 0.5 * Math.sin(y * 2.4 + Math.sin(x * 0.35) * 1.2 + Math.sin(z * 0.31) * 1.2);
      c.copy(dark).lerp(mid, strata).lerp(light, sm(4, 11, y) * 0.5).lerp(snow, sm(8.5, 10.5, y + Math.sin(x * 0.9 + z * 0.7) * 1.2) * sm(0.3, 0.55, nor.getY(i)));
      rcol[i * 3] = c.r; rcol[i * 3 + 1] = c.g; rcol[i * 3 + 2] = c.b;
    }
    terrainGeo.setAttribute('aRock', new THREE.BufferAttribute(rock, 1)); terrainGeo.setAttribute('aRockCol', new THREE.BufferAttribute(rcol, 3));
    floorMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRock; attribute vec3 aRockCol; varying float vRock; varying vec3 vRockCol;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = aRock; vRockCol = aRockCol;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRock; varying vec3 vRockCol;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat rockK = smoothstep(0.35, 0.65, vRock); diffuseColor.rgb = mix(diffuseColor.rgb, vRockCol, rockK);')
        // faceted light on the rock, like the low-poly trees
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (rockK > 0.5) normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));');
    };
  }
  const floor = new THREE.Mesh(terrainGeo, floorMat);
  floor.receiveShadow = true;
  scene.add(floor);
  world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(terrainGeo.getAttribute('position').array), new Uint32Array(terrainGeo.getIndex()!.array)).setFriction(1));

  const rc = new THREE.Raycaster();

  // ---------- ramps: wedges the car can drive up and jump off ----------
  interface Ramp { c: THREE.Vector3; base: number; yaw: number; len: number; wid: number; hgt: number; mesh: THREE.Mesh; rb?: RAPIER.RigidBody }
  // skate-park style ramp: painted body, birch plywood deck with screw rows, steel coping and kick plate
  const rampMat = new THREE.MeshStandardMaterial({ color: '#3a3936', roughness: 0.8 });
  const deckTex = (() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e2cfa8'; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 90; i++) {           // birch grain
      g.strokeStyle = `rgba(150,110,60,${0.06 + Math.random() * 0.1})`; g.lineWidth = 1 + Math.random() * 1.5;
      const y = Math.random() * 256; g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= 512; x += 64) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 4);
      g.stroke();
    }
    for (const y of [0, 128, 256]) { g.fillStyle = 'rgba(90,60,30,.35)'; g.fillRect(0, y - 1.5, 512, 3); }   // sheet joints
    g.fillStyle = 'rgba(60,55,50,.75)';
    for (const y of [10, 118, 138, 246]) for (let x = 24; x < 512; x += 48) { g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill(); }  // screws
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  })();
  const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.7 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.28, metalness: 1 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#c8a776', roughness: 0.75 });
  const stripeMat = new THREE.MeshBasicMaterial({ color: opts.accent });
  const ramps: Ramp[] = [];
  const addRamp = (x: number, z: number, yaw: number, len = 1.9, wid = 1.3, hgt = 0.55, base = terrainH(x, z) - 0.05) => {
    // wedge: low edge at local -x, high edge at local +x
    const pts = [
      [-len / 2, 0, -wid / 2], [-len / 2, 0, wid / 2], [len / 2, 0, -wid / 2], [len / 2, 0, wid / 2],
      [len / 2, hgt, -wid / 2], [len / 2, hgt, wid / 2],
    ].map(([a, b, c]) => new THREE.Vector3(a, b, c));
    const mesh = new THREE.Mesh(new ConvexGeometry(pts), rampMat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, base, z);
    mesh.rotation.y = yaw;
    const slope = Math.atan2(hgt, len), L = Math.hypot(len, hgt);
    const sh = <T extends THREE.Mesh>(m: T) => { m.castShadow = true; m.receiveShadow = true; mesh.add(m); return m; };
    // plywood deck lying on the slope
    const deck = sh(new THREE.Mesh(new THREE.BoxGeometry(L, 0.02, wid * 0.98), deckMat));
    deck.position.set(0, hgt / 2 + 0.012, 0); deck.rotation.z = slope;
    // steel coping along the top edge, kick plate at the bottom
    const coping = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, wid, 18).rotateX(Math.PI / 2), steelMat));
    coping.position.set(len / 2 - 0.02, hgt + 0.012, 0);
    const kick = sh(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, wid * 0.98), steelMat));
    kick.position.set(-len / 2 + 0.1, 0.03, 0); kick.rotation.z = slope;
    // accent band along both side edges of the slope
    for (const zz of [-wid / 2 - 0.002, wid / 2 + 0.002]) {
      const band = new THREE.Mesh(new THREE.PlaneGeometry(L, 0.06), stripeMat);
      band.position.set(0, hgt / 2 - 0.02, zz); band.rotation.set(0, zz < 0 ? Math.PI : 0, zz < 0 ? -slope : slope); mesh.add(band);
    }
    // timber frame visible at the open back: posts and a cross brace
    for (const zz of [-wid / 2 + 0.06, 0, wid / 2 - 0.06]) {
      const post = sh(new THREE.Mesh(new THREE.BoxGeometry(0.06, hgt, 0.06), frameMat)); post.position.set(len / 2 + 0.03, hgt / 2, zz);
    }
    const brace = sh(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, wid), frameMat)); brace.position.set(len / 2 + 0.03, hgt * 0.45, 0);
    // chevrons on the slope show the driving direction
    for (let i = 0; i < 3; i++) {
      const shape = new THREE.Shape();
      shape.moveTo(-0.09, -0.22); shape.lineTo(0.05, 0); shape.lineTo(-0.09, 0.22); shape.lineTo(-0.03, 0.22); shape.lineTo(0.11, 0); shape.lineTo(-0.03, -0.22);
      const chev = new THREE.Mesh(new THREE.ShapeGeometry(shape), stripeMat);
      const u = -len / 2 + len * (0.3 + i * 0.22);
      chev.position.set(u, (hgt * (u + len / 2)) / len + 0.026, 0);
      chev.rotation.set(-Math.PI / 2, 0, 0);
      chev.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), slope);
      mesh.add(chev);
    }
    scene.add(mesh);
    const r: Ramp = { c: new THREE.Vector3(x, 0, z), base, yaw, len, wid, hgt, mesh };
    ramps.push(r);
    return r;
  };
  const buildRampColliders = () => {
    for (const r of ramps) {
      if (r.rb) world.removeRigidBody(r.rb);
      const geo = r.mesh.geometry.getAttribute('position').array as Float32Array;
      r.rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(r.c.x, r.base, r.c.z)
        .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.yaw)));
      world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(geo))!.setFriction(0.8), r.rb);
    }
  };
  /** ground height under a point and the slope direction there (world space) */
  const groundAt = (x: number, z: number) => {
    let h = terrainH(x, z); let ramp: Ramp | null = null;
    for (const r of ramps) {
      const dx = x - r.c.x, dz = z - r.c.z;
      const cos = Math.cos(r.yaw), sin = Math.sin(r.yaw);
      const u = dx * cos - dz * sin;          // along the ramp (local x)
      const v = dx * sin + dz * cos;          // across (local z)
      if (Math.abs(v) > r.wid / 2 || u < -r.len / 2 || u > r.len / 2) continue;
      const rh = r.base + (r.hgt * (u + r.len / 2)) / r.len;
      if (rh > h) { h = rh; ramp = r; }
    }
    return { h, ramp };
  };
  const nearRamp = (p: THREE.Vector3, pad: number) => ramps.some((r) => Math.hypot(p.x - r.c.x, p.z - r.c.z) < r.len / 2 + pad);
  // ---------- cubes ----------
  const cubeGeo = new RoundedBoxGeometry(S, S, S, 3, 0.035);
  const blobGeo = new THREE.PlaneGeometry(1, 1);
  const blobTex = blobTexture();
  let materialKey = opts.material;
  let material = makeCubeMaterial(opts.material);
  const plainMaterial = (i: number) => {
    const second = SECOND_FINISH[materialKey];
    return second && i % second.every === 1 ? makeCubeMaterial(second.key) : material;
  };
  const addBlob = (size: number) => {
    const b = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, toneMapped: false }));
    b.rotation.x = -Math.PI / 2;
    b.scale.setScalar(size);
    b.renderOrder = 1;
    scene.add(b);
    return b;
  };
  const cubes: Cube[] = [];
  // home spots, nearest first (phones only use the first ones): start, jump line, table mountains, hills
  const SPOTS: [number, number][] = [
    [-2.2, -1.5], [2.6, 0.2], [0, -4.6], [-8.75, 6], [3.5, 7], [-14, 2.5], [15, -2.5], [14, -15], [-9, 11], [17.5, -11.5],
    [-15, -14], [10.5, 14.5], [-17, -6.5], [16, 11.5], [-4, -19], [12, -11], [22, -3], [-22, 9], [6.5, 21], [-12, -18],
  ];
  const beaconMat = new THREE.MeshBasicMaterial({ color: opts.accent, transparent: true, opacity: 0.3, depthWrite: false, fog: false });
  const beaconGeo = new THREE.CylinderGeometry(0.05, 0.05, 9, 8, 1, true).translate(0, 4.5, 0);
  const spawnPos = (i: number) => {
    const [x, z] = SPOTS[i % SPOTS.length];
    return new THREE.Vector3(x + (Math.random() - 0.5) * 0.4, groundAt(x, z).h + 2.2, z + (Math.random() - 0.5) * 0.4);
  };
  const addCube = (i: number) => {
    const mesh = new THREE.Mesh(cubeGeo, plainMaterial(i));
    mesh.castShadow = mesh.receiveShadow = true;
    const p = spawnPos(i);
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
        .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3)))
        .setLinearDamping(0.6).setAngularDamping(1.4).setCcdEnabled(true),
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(S / 2, S / 2, S / 2).setFriction(1).setRestitution(0.02).setDensity(2), rb);
    scene.add(mesh);
    const beacon = new THREE.Mesh(beaconGeo, beaconMat); scene.add(beacon);        // a light column shows from afar where cubes are left
    cubes.push({ mesh, rb, blob: addBlob(S * 2.1), lost: false, beacon });
  };

  // ---------- car ----------
  // vehicle per branch, inside a holder group so it can be swapped while driving
  const car = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color: opts.accent, roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.15 });
  let wheels: THREE.Group[] = [], steer: THREE.Group[] = [], wheelR = 0.15;
  let vehicle: THREE.Group | null = null;
  let picked: VehicleKind | null = null, branchSlug = opts.branch;      // a vehicle the player chose wins over the branch default
  const useVehicle = (slug?: string) => {
    const kind = picked ?? (slug ? VEHICLE_FOR[slug] : undefined);
    if (!kind) { const c = buildCar(opts.accent); c.paint.dispose(); c.car.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material === c.paint) m.material = paint; }); vehicle = c.car; wheels = c.wheels; steer = c.steer; wheelR = 0.15; }
    else { const v = buildVehicle(kind, paint); vehicle = v.group; wheels = v.wheels; steer = v.steer; wheelR = v.radius; }
    car.add(vehicle);
  };
  useVehicle(opts.branch);
  car.scale.setScalar(K);
  scene.add(car);
  const carBlob = addBlob(1.6);
  carBlob.scale.set(1.9 * K, 1.2 * K, 1);
  const carBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.25, 4));
  world.createCollider(RAPIER.ColliderDesc.cuboid((CAR.len / 2) * K, 0.25 * K, (CAR.wid / 2) * K).setFriction(0.4), carBody);
  const carPos = new THREE.Vector3(0, 0, 4);
  let heading = Math.PI / 2;      // facing away from the camera (−z)
  let speed = 0;
  let steerAngle = 0;
  const target = new THREE.Vector3().copy(carPos);
  let driving = false;            // desktop: pointer over the scene, touch: finger holds the car
  let carY = 0, vy = 0, airborne = false;
  let pitch = 0, roll = 0;
  const carQ = new THREE.Quaternion();
  const eul = new THREE.Euler(0, 0, 0, 'YZX');

  // speed particles: small streaks left behind the car when it is fast or flying
  const PN = 160;
  const pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3);
  const pVel = Array.from({ length: PN }, () => new THREE.Vector3());
  const pLife = new Float32Array(PN);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  particles.frustumCulled = false;
  scene.add(particles);
  let pNext = 0, pAcc = 0;
  const pTint = new THREE.Color();
  const emitParticles = (dt: number, fast: number, fwdDir: THREE.Vector3) => {
    pAcc += dt * fast * 90;
    pTint.set(opts.accent).lerp(new THREE.Color('#ffffff'), 0.55);
    while (pAcc >= 1) {
      pAcc -= 1;
      const i = pNext; pNext = (pNext + 1) % PN;
      const side = (Math.random() - 0.5) * CAR.wid * K;
      pPos[i * 3] = carPos.x - fwdDir.x * CAR.len * 0.55 * K + Math.sin(heading) * side;
      pPos[i * 3 + 1] = carY + 0.08 + Math.random() * 0.35;
      pPos[i * 3 + 2] = carPos.z - fwdDir.z * CAR.len * 0.55 * K + Math.cos(heading) * side;
      pVel[i].copy(fwdDir).multiplyScalar(-1.5 - Math.random() * 2).add(new THREE.Vector3(0, Math.random() * 0.6, 0));
      pLife[i] = 0.35 + Math.random() * 0.35;
    }
    for (let i = 0; i < PN; i++) {
      if (pLife[i] <= 0) { pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
      pLife[i] -= dt;
      pPos[i * 3] += pVel[i].x * dt; pPos[i * 3 + 1] += pVel[i].y * dt; pPos[i * 3 + 2] += pVel[i].z * dt;
      const a = Math.max(0, pLife[i] / 0.6);
      pCol[i * 3] = pTint.r * a; pCol[i * 3 + 1] = pTint.g * a; pCol[i * 3 + 2] = pTint.b * a;
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  };

  // target ring on the floor where the car is heading
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.2, 0.26, 40),
    new THREE.MeshBasicMaterial({ color: opts.accent, transparent: true, opacity: 0, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  scene.add(ring);

  // ---------- shattering (Voronoi fracture along the grain) ----------
  const withUv = (g: THREE.BufferGeometry) => {
    const pos = g.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) { uv[i * 2] = (pos.getX(i) + pos.getZ(i)) * 1.2 + 0.5; uv[i * 2 + 1] = pos.getY(i) * 1.2 + 0.5; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  };
  const fracture = (cells: number, grain: number) => {
    const h = S / 2;
    const seeds = Array.from({ length: cells }, () => new THREE.Vector3((Math.random() - 0.5) * S, (Math.random() - 0.5) * S, (Math.random() - 0.5) * S));
    const box: [THREE.Vector3, number][] = [
      [new THREE.Vector3(1, 0, 0), h], [new THREE.Vector3(-1, 0, 0), h], [new THREE.Vector3(0, 1, 0), h],
      [new THREE.Vector3(0, -1, 0), h], [new THREE.Vector3(0, 0, 1), h], [new THREE.Vector3(0, 0, -1), h],
    ];
    const k2 = grain * grain;
    const q = (v: THREE.Vector3) => v.x * v.x + k2 * v.y * v.y + v.z * v.z;
    const out: { geo: THREE.BufferGeometry; center: THREE.Vector3 }[] = [];
    const m = new THREE.Matrix3();
    for (const a of seeds) {
      const planes = [...box];
      for (const b of seeds) {
        if (b === a) continue;
        planes.push([new THREE.Vector3(2 * (b.x - a.x), 2 * k2 * (b.y - a.y), 2 * (b.z - a.z)), q(b) - q(a)]);
      }
      const inside = (p: THREE.Vector3) => planes.every(([n, d]) => n.dot(p) <= d + 1e-6);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) for (let l = j + 1; l < planes.length; l++) {
        const [n1, d1] = planes[i], [n2, d2] = planes[j], [n3, d3] = planes[l];
        m.set(n1.x, n1.y, n1.z, n2.x, n2.y, n2.z, n3.x, n3.y, n3.z);
        if (Math.abs(m.determinant()) < 1e-9) continue;
        const p = new THREE.Vector3(d1, d2, d3).applyMatrix3(m.clone().invert());
        if (inside(p) && !pts.some((o) => o.distanceToSquared(p) < 1e-10)) pts.push(p);
      }
      if (pts.length < 4) continue;
      const geo = new ConvexGeometry(pts);
      geo.computeBoundingBox();
      const center = geo.boundingBox!.getCenter(new THREE.Vector3());
      geo.translate(-center.x, -center.y, -center.z);
      geo.computeBoundingSphere();
      out.push({ geo: withUv(geo), center });
    }
    return out;
  };
  const patterns = [fracture(14, 0.35), fracture(18, 0.3), fracture(12, 0.4)];
  const debris: { m: THREE.Mesh; v: THREE.Vector3; r: THREE.Vector3; life: number; half: number }[] = [];

  // short message popping up over a smashed cube
  // every message has its own colour (background, text), all with readable contrast
  const WORDS: [string, string, string][] = [
    ['Produkte erleben', '#1F6B47', '#FFFFFF'], ['Gesehen werden', '#E8590C', '#FFFFFF'], ['Produkt verstehen', '#2F5BD8', '#FFFFFF'],
    ['Mehr verkaufen!', '#D63A25', '#FFFFFF'], ['Produkte konfigurieren', '#138A6A', '#FFFFFF'], ['Mehr Anfragen', '#132447', '#FFFFFF'],
    ['Weniger Retouren', '#B7790A', '#FFFFFF'], ['Spaß haben', '#C93A78', '#FFFFFF'], ['Konkurrenzfähig bleiben', '#5B2DB8', '#FFFFFF'],
    ['Mehr Leads', '#0F8F6A', '#FFFFFF'], ['Mehr Kundenzufriedenheit', '#1D1B19', '#FFFFFF'],
  ];
  let lastWord = -1;
  const popWord = (at: THREE.Vector3) => {
    let i = Math.floor(Math.random() * WORDS.length);
    if (i === lastWord) i = (i + 1) % WORDS.length;
    lastWord = i;
    const v = at.clone().setY(at.y + S * 0.9).project(camera);
    const el = document.createElement('span');
    el.className = 'smash-pop';
    el.textContent = WORDS[i][0];
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `position:absolute;left:${(v.x * 0.5 + 0.5) * 100}%;top:${(-v.y * 0.5 + 0.5) * 100}%;z-index:5;pointer-events:none;
      translate:-50% -100%;white-space:nowrap;padding:10px 18px;border-radius:999px;font:600 17px/1 var(--head, sans-serif);
      background:${WORDS[i][1]};color:${WORDS[i][2]};box-shadow:0 10px 30px -10px rgba(0,0,0,.45)`;
    container.appendChild(el);
    // pop: bursts out of the cube with an elastic overshoot, wobbles, floats up, then pops away
    gsap.timeline({ onComplete: () => el.remove() })
      .fromTo(el, { opacity: 0, y: 10, scale: 0, rotate: (Math.random() - 0.5) * 24 }, { opacity: 1, y: 0, scale: 1, rotate: (Math.random() - 0.5) * 6, duration: 0.7, ease: 'elastic.out(1.1, 0.42)' })
      .to(el, { y: -52, duration: 1.2, ease: 'power1.out' }, '>-0.25')
      .to(el, { scale: 1.18, duration: 0.12, ease: 'power2.out' }, '-=0.28')
      .to(el, { scale: 0, opacity: 0, duration: 0.16, ease: 'back.in(3)' });
  };

  let lostCount = 0;
  const smash = (c: Cube, dir: THREE.Vector3, force: number) => {
    const at = c.mesh.position.clone();
    popWord(at);
    const pattern = patterns[Math.floor(Math.random() * patterns.length)];
    for (const cell of pattern) {
      const m = new THREE.Mesh(cell.geo, c.mesh.material as THREE.Material);
      m.castShadow = true;
      m.position.copy(at).add(cell.center.clone().applyQuaternion(c.mesh.quaternion));
      m.quaternion.copy(c.mesh.quaternion);
      scene.add(m);
      const out = cell.center.clone().applyQuaternion(c.mesh.quaternion).normalize();
      const v = out.multiplyScalar(1.2 + Math.random() * 1.8)
        .addScaledVector(dir, force * (0.5 + Math.random() * 0.6))
        .add(new THREE.Vector3(0, 1.6 + Math.random() * 2, 0));
      debris.push({ m, v, r: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12), life: 2.4 + Math.random() * 1.2, half: cell.geo.boundingSphere!.radius * 0.45 });
    }
    c.lost = true;
    c.mesh.visible = false;
    c.blob.visible = false; c.beacon.visible = false;
    c.rb.setEnabled(false);
    lostCount++;
    opts.onLostChange?.(lostCount);
    // a short bump of the car body sells the impact
    gsap.fromTo(car.scale, { y: 0.9 * K }, { y: K, duration: 0.3, ease: 'back.out(4)' });
  };
  const updateDebris = (dt: number) => {
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.life -= dt;
      d.v.y -= 14 * dt;
      d.m.position.addScaledVector(d.v, dt);
      const dg = terrainH(d.m.position.x, d.m.position.z) + d.half;
      if (d.m.position.y < dg) { d.m.position.y = dg; d.v.y *= -0.3; d.v.x *= 0.7; d.v.z *= 0.7; d.r.multiplyScalar(0.7); }
      d.m.rotation.x += d.r.x * dt; d.m.rotation.y += d.r.y * dt; d.m.rotation.z += d.r.z * dt;
      if (d.life < 0.4) d.m.scale.setScalar(Math.max(0.001, d.life / 0.4));
      if (d.life <= 0) { scene.remove(d.m); debris.splice(i, 1); }
    }
  };

  const recall = () => {
    cubes.forEach((c, i) => {
      if (!c.lost) return;
      const p = spawnPos(i);
      c.rb.setEnabled(true);
      c.rb.setTranslation({ x: p.x, y: p.y + 1, z: p.z }, true);
      c.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      c.rb.setAngvel({ x: Math.random() * 3, y: Math.random() * 3, z: 0 }, true);
      c.mesh.visible = true; c.beacon.visible = true;
      c.lost = false;
    });
    lostCount = 0;
    opts.onLostChange?.(0);
  };

  // ---------- trees: obstacles for car and cubes ----------
  interface Tree { x: number; z: number; r: number; k: number; y: number; rot: number }
  const treeMeshes: THREE.InstancedMesh[] = [];
  const tM = new THREE.Matrix4(), tQ = new THREE.Quaternion(), tV = new THREE.Vector3(), tS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const setTree = (i: number, t: Tree) => { const sc = t.r / 0.2; tQ.setFromAxisAngle(UP, t.rot); tM.compose(tV.set(t.x, t.y, t.z), tQ, tS.set(sc, sc * t.k, sc)); treeMeshes.forEach((m) => { m.setMatrixAt(i, tM); m.instanceMatrix.needsUpdate = true; }); };
  const trees: Tree[] = [];
  {
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const keepOut: [number, number, number][] = [[0, 2, 7.5], [0, 10, 4.5], [5.2, -13, 6], [-8.75, 6, 7.5], [15, -3, 4.5], ...SPOTS.map(([x, z]) => [x, z, 2.2] as [number, number, number]), ...SLOTS.map(([x, z]) => [x, z, 6.2] as [number, number, number])];
    for (let n = 0; n < 400 && trees.length < 26; n++) {
      const x = (rnd() * 2 - 1) * (HALF - 1.5), z = (rnd() * 2 - 1) * (HALF - 1.5), sc = 0.9 + rnd() * 0.9;
      if (keepOut.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr)) continue;
      const d1 = Math.hypot(x - MESA.x, z - MESA.z), d2 = Math.hypot(x - MESA2.x, z - MESA2.z);
      if (Math.abs(d1 - MESA.r) < 1.6 || (d2 < MESA2.r + 9 && d2 > MESA2.r - 1.2)) continue;                 // keep cliffs and the hill road clear
      if (Math.abs(terrainH(x + 0.6, z) - terrainH(x - 0.6, z)) > 0.5 || Math.abs(terrainH(x, z + 0.6) - terrainH(x, z - 0.6)) > 0.5) continue;
      if (trees.some((t) => Math.hypot(x - t.x, z - t.z) < 2.4)) continue;
      trees.push({ x, z, r: 0.2 * sc, k: 1, y: terrainH(x, z) - 0.05, rot: trees.length * 1.7 });
    }
    const trunkGeo = new THREE.CylinderGeometry(0.13, 0.2, 1, 7).translate(0, 0.5, 0);
    const coneGeo = (r: number, h: number, y: number) => new THREE.ConeGeometry(r, h, 8).translate(0, y, 0);
    const parts: [THREE.BufferGeometry, THREE.Material][] = [
      [trunkGeo, new THREE.MeshStandardMaterial({ color: '#7a5a3c', roughness: 0.9 })],
      [coneGeo(0.95, 1.5, 1.5), new THREE.MeshStandardMaterial({ color: '#2f6b4a', roughness: 0.85, flatShading: true })],
      [coneGeo(0.75, 1.3, 2.3), new THREE.MeshStandardMaterial({ color: '#3a7d57', roughness: 0.85, flatShading: true })],
      [coneGeo(0.5, 1.1, 3.05), new THREE.MeshStandardMaterial({ color: '#4a9166', roughness: 0.85, flatShading: true })],
    ];
    for (const [geo, mat] of parts) {
      const im = new THREE.InstancedMesh(geo, mat, trees.length);
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      treeMeshes.push(im); scene.add(im);
    }
    trees.forEach((t, i) => setTree(i, t));
    for (const t of trees) world.createCollider(RAPIER.ColliderDesc.cylinder(1.6, t.r * 1.1).setTranslation(t.x, terrainH(t.x, t.z) + 1.5, t.z));
  }

  // ---------- landmarks: oversized things from the branch lie around the world and change with it ----------
  interface Circle { x: number; z: number; r: number; top: number }
  let propCircles: Circle[] = [], propColliders: RAPIER.Collider[] = [], propRoot: THREE.Group | null = null;
  const propAccent = new THREE.MeshStandardMaterial({ color: opts.accent, roughness: 0.4 });
  const placeProps = (slug: string) => {
    const old = propRoot;
    if (old) gsap.to(old.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.25, ease: 'power2.in', onComplete: () => { scene.remove(old); old.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); } });
    propColliders.forEach((c) => world.removeCollider(c, true)); propColliders = []; propCircles = [];
    propRoot = new THREE.Group(); scene.add(propRoot);
    SLOTS.forEach(([x, z, yaw, which], n) => {
      const prop = buildBranchProps(slug, propAccent)[which];
      const y = terrainH(x, z) - 0.04, cos = Math.cos(yaw), sin = Math.sin(yaw);
      prop.group.position.set(x, y, z); prop.group.rotation.y = yaw; propRoot!.add(prop.group);
      gsap.from(prop.group.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.6, delay: 0.2 + n * 0.05, ease: 'back.out(1.6)' });
      for (const [lx, lz, r, top] of prop.circles) {
        const wx = x + lx * cos + lz * sin, wz = z - lx * sin + lz * cos;
        propCircles.push({ x: wx, z: wz, r, top: y + top });
        propColliders.push(world.createCollider(RAPIER.ColliderDesc.cylinder(top / 2, r).setTranslation(wx, y + top / 2, wz).setFriction(0.6)));
      }
    });
  };
  placeProps(opts.branch ?? 'schreiner');

  // ---------- input: W A S D / arrow keys, joystick on phones ----------
  const el = renderer.domElement;
  if (mobile) el.style.touchAction = 'pan-y';
  const keys = new Set<string>();
  let controls = false;                       // switched on by the page once the round has started
  const KEYMAP: Record<string, string> = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'brake' };
  addEventListener('keydown', (e) => {
    const k = KEYMAP[e.code];
    if (!k || !controls || !running || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    keys.add(k); e.preventDefault();           // arrow keys and space would scroll the page
  });
  addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys.delete(k); });
  addEventListener('blur', () => keys.clear());

  // ---------- loop ----------
  const clock = new THREE.Clock();
  let running = true;
  let acc = 0;
  const fwd = new THREE.Vector3();
  const joy = { active: false, x: 0, y: 0 };
  let camYaw = heading, camH = 0;
  const camPos = new THREE.Vector3(0, 3, 10);
  const loop = () => {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 1 / 20);

    // input: throttle and steering from the keys, or from the phone joystick (up = gas, sideways = steer)
    let inT = (keys.has('up') ? 1 : 0) - (keys.has('down') ? 1 : 0), inS = (keys.has('left') ? 1 : 0) - (keys.has('right') ? 1 : 0);
    if (joy.active) { inT = Math.abs(joy.y) > 0.15 ? -joy.y : 0; inS = Math.abs(joy.x) > 0.15 ? -joy.x : 0; }
    driving = inT !== 0;
    steerAngle = THREE.MathUtils.damp(steerAngle, inS * 0.5, 9, dt);
    fwd.set(Math.cos(heading), 0, -Math.sin(heading));
    const before = groundAt(carPos.x, carPos.z);
    if (!airborne) {
      // steering needs motion; backwards it is mirrored like in a real car
      heading += steerAngle * 5.2 * THREE.MathUtils.clamp(speed / 3.5, -1, 1) * dt;
      if (keys.has('brake')) speed = THREE.MathUtils.damp(speed, 0, 6, dt);
      else if (inT > 0) speed += (speed < 0 ? 26 : 12) * inT * dt;
      else if (inT < 0) speed += (speed > 0.3 ? 24 : 9) * inT * dt;
      else speed = THREE.MathUtils.damp(speed, 0, 1.5, dt);
      // hills: slower uphill, faster downhill
      const ahead = groundAt(carPos.x + fwd.x * 0.6, carPos.z + fwd.z * 0.6).h;
      speed -= THREE.MathUtils.clamp((ahead - before.h) / 0.6, -0.8, 0.8) * 7 * dt;
      const upRamp = before.ramp && Math.cos(heading - before.ramp.yaw) > 0.6 && speed > 1;
      speed = THREE.MathUtils.clamp(speed, -MAX_SPEED * 0.45, MAX_SPEED * (upRamp ? 1.25 : 1));
    }
    fwd.set(Math.cos(heading), 0, -Math.sin(heading));
    const prevPos = carPos.clone();
    carPos.addScaledVector(fwd, speed * dt);
    carPos.x = THREE.MathUtils.clamp(carPos.x, -HALF - 1, HALF + 1); carPos.z = THREE.MathUtils.clamp(carPos.z, -HALF - 1, HALF + 1);
    const dir = Math.sign(speed) || 1;
    const side = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const hl = (CAR.len / 2) * K * dir, hw = (CAR.wid / 2) * K;
    // walls: cliffs, the side and back of a ramp. Anything steeper than about 48 degrees ahead stops the car
    let blocked = [[hl, hw], [hl, -hw], [hl, 0]].some(([a, b]) => {
      const px = carPos.x + fwd.x * a + side.x * b, pz = carPos.z + fwd.z * a + side.z * b;
      const hHere = groundAt(px, pz).h, hNext = groundAt(px + fwd.x * dir * 0.24, pz + fwd.z * dir * 0.24).h;
      return hNext > carY + 0.3 && (hNext - Math.max(hHere, carY)) / 0.24 > 1.1;
    });
    // trees: two circles along the car against every trunk
    if (!blocked && carY - before.h < 2.6) {
      for (const t of trees) {
        if (Math.abs(t.x - carPos.x) > 2 || Math.abs(t.z - carPos.z) > 2) continue;
        for (const o of [0.36, -0.36]) {
          const cx = carPos.x + fwd.x * CAR.len * K * o, cz = carPos.z + fwd.z * CAR.len * K * o;
          const dx = cx - t.x, dz = cz - t.z, d = Math.hypot(dx, dz), min = t.r + hw * 0.95;
          if (d < min) { carPos.x += (dx / (d || 1)) * (min - d); carPos.z += (dz / (d || 1)) * (min - d); if (Math.sign(o) === dir && Math.abs(speed) > 2.2) blocked = true; else speed *= 0.9; }
        }
      }
      if (blocked) { speed = -speed * 0.35; gsap.fromTo(car.scale, { x: 0.86 * K }, { x: K, duration: 0.3, ease: 'back.out(4)' }); blocked = false; }
    }
    // landmarks: same test against their collision circles (flying over a low one is fine)
    {
      let hit = false;
      for (const c of propCircles) {
        if (carY > c.top - 0.15 || Math.abs(c.x - carPos.x) > c.r + 1.6 || Math.abs(c.z - carPos.z) > c.r + 1.6) continue;
        for (const o of [0.36, -0.36]) {
          const cx = carPos.x + fwd.x * CAR.len * K * o, cz = carPos.z + fwd.z * CAR.len * K * o;
          const dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz), min = c.r + hw * 0.9;
          if (d < min) { carPos.x += (dx / (d || 1)) * (min - d); carPos.z += (dz / (d || 1)) * (min - d); if (Math.sign(o) === dir && Math.abs(speed) > 2.2) hit = true; else speed *= 0.92; }
        }
      }
      if (hit) { speed = -speed * 0.35; gsap.fromTo(car.scale, { x: 0.86 * K }, { x: K, duration: 0.3, ease: 'back.out(4)' }); }
    }
    if (blocked) {
      carPos.copy(prevPos);
      if (Math.abs(speed) > 1.5) gsap.fromTo(car.scale, { x: 0.9 * K }, { x: K, duration: 0.3, ease: 'back.out(4)' });
      speed = -speed * 0.3;
    }
    // height: follow the ground; when it falls away faster than gravity pulls, the car flies (ramps, crests, cliffs)
    const g = groundAt(carPos.x, carPos.z);
    if (!airborne) {
      if (g.h < carY + vy * dt - 7 * dt * dt - 0.035) {
        airborne = true;
        if (before.ramp && vy > 0) vy = Math.min(8.5, vy * 1.12 + 0.9);      // a ramp gives a little extra lift
      } else { vy = THREE.MathUtils.clamp((g.h - carY) / dt, -10, 9); carY = g.h; }
    }
    if (airborne) {
      vy -= 14 * dt;
      carY += vy * dt;
      if (carY <= g.h) {
        carY = g.h;
        airborne = false;
        if (vy < -3) gsap.fromTo(car.scale, { y: Math.max(0.6, 1 + vy * 0.035) * K }, { y: K, duration: 0.4, ease: 'back.out(4)' });
        vy = 0;
      }
    }
    // pitch / roll from the ground under the wheels (or a gentle nose-down in the air)
    let wantPitch = 0, wantRoll = 0;
    if (!airborne) {
      const L = CAR.len * K * 0.8, W = CAR.wid * K;
      const hF = groundAt(carPos.x + fwd.x * L / 2, carPos.z + fwd.z * L / 2).h, hB = groundAt(carPos.x - fwd.x * L / 2, carPos.z - fwd.z * L / 2).h;
      const hR = groundAt(carPos.x + side.x * W / 2, carPos.z + side.z * W / 2).h, hLf = groundAt(carPos.x - side.x * W / 2, carPos.z - side.z * W / 2).h;
      wantPitch = THREE.MathUtils.clamp(Math.atan2(hF - hB, L), -0.75, 0.75);
      wantRoll = -THREE.MathUtils.clamp(Math.atan2(hR - hLf, W), -0.6, 0.6);
    } else wantPitch = THREE.MathUtils.clamp(vy * 0.06, -0.5, 0.4);
    pitch = THREE.MathUtils.damp(pitch, wantPitch, airborne ? 4 : 12, dt);
    roll = THREE.MathUtils.damp(roll, wantRoll - steerAngle * speed * 0.012, 10, dt);
    carQ.setFromEuler(eul.set(roll, heading, pitch));

    carBody.setNextKinematicTranslation({ x: carPos.x, y: carY + 0.25 * K, z: carPos.z });
    carBody.setNextKinematicRotation(carQ);

    acc = Math.min(acc + dt, 0.1);
    world.timestep = 1 / 60;
    while (acc >= 1 / 60) { world.step(); acc -= 1 / 60; }

    // chase camera: behind the car, turning after it with a little lag, never below the ground
    let dy = heading - camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    camYaw += dy * (1 - Math.exp(-3.4 * dt));
    camH = THREE.MathUtils.damp(camH, carY, airborne ? 3 : 6, dt);
    const cd = mobile ? 6.6 : 5.9, ch = mobile ? 3.9 : 2.7;
    const cx = carPos.x - Math.cos(camYaw) * cd, cz = carPos.z + Math.sin(camYaw) * cd;
    // pull the camera in when a cliff or the world rim rises behind the car
    let px = cx, pz = cz;
    for (let d = cd; d > 1.7 && groundAt(px, pz).h > camH + ch - 0.4; d -= 0.5) { px = carPos.x - Math.cos(camYaw) * d; pz = carPos.z + Math.sin(camYaw) * d; }
    // trees between camera and car duck down so the car stays in view
    const sx = carPos.x - px, sz = carPos.z - pz, sl2 = sx * sx + sz * sz || 1;
    trees.forEach((t, i) => {
      const u = THREE.MathUtils.clamp(((t.x - px) * sx + (t.z - pz) * sz) / sl2, -0.25, 0.92);
      const off = Math.hypot(t.x - (px + sx * u), t.z - (pz + sz * u));
      const want = off < 1.05 * (t.r / 0.2) + 0.35 ? 0.1 : 1;
      if (Math.abs(want - t.k) > 0.004) { t.k = THREE.MathUtils.damp(t.k, want, want < t.k ? 16 : 5, dt); setTree(i, t); }
    });
    camPos.set(px, Math.max(camH + ch, groundAt(px, pz).h + 1.1), pz);
    camera.position.x = THREE.MathUtils.damp(camera.position.x, camPos.x, 14, dt); camera.position.z = THREE.MathUtils.damp(camera.position.z, camPos.z, 14, dt); camera.position.y = THREE.MathUtils.damp(camera.position.y, camPos.y, 10, dt);
    camera.lookAt(carPos.x + fwd.x * 1.6, camH + 0.75, carPos.z + fwd.z * 1.6);
    sun.position.set(carPos.x - 6, carY + 11, carPos.z - 4); sun.target.position.set(carPos.x, carY, carPos.z);

    // car visuals
    car.position.set(carPos.x, carY, carPos.z);
    car.quaternion.copy(carQ);
    wheels.forEach((w) => (w.rotation.z -= (speed * dt) / wheelR));
    emitParticles(dt, airborne ? 1 : THREE.MathUtils.clamp((Math.abs(speed) - MAX_SPEED * 0.7) / (MAX_SPEED * 0.6), 0, 1), fwd);
    steer.forEach((s) => (s.rotation.y = steerAngle));
    carBlob.position.set(carPos.x, groundAt(carPos.x, carPos.z).h + 0.004, carPos.z);
    carBlob.material.opacity = Math.max(0.2, 1 - (carY - groundAt(carPos.x, carPos.z).h) * 0.8);
    carBlob.rotation.z = heading;

    // cubes: sync + smash on a hard hit
    const front = carPos.clone().addScaledVector(fwd, CAR.len * 0.3 * K);
    for (const c of cubes) {
      if (c.lost) continue;
      const p = c.rb.translation();
      const r = c.rb.rotation();
      c.mesh.position.set(p.x, p.y, p.z);
      c.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      const cg = terrainH(p.x, p.z);
      const hgt = Math.max(0, p.y - S / 2 - cg);
      c.beacon.position.set(p.x, p.y, p.z);
      c.blob.visible = true;
      c.blob.position.set(p.x + 0.12, cg + 0.02, p.z + 0.1);
      c.blob.scale.setScalar(S * 2.1 * (1 + hgt * 0.5));
      c.blob.material.opacity = Math.max(0, 1 - hgt * 0.6);
      if (Math.abs(speed) > BREAK_SPEED && Math.abs(p.y - (carY + S / 2)) < 0.9) {
        const dx = p.x - front.x, dz = p.z - front.z;
        if (Math.hypot(dx, dz) < S * 0.55 + CAR.wid * 0.5 * K) smash(c, fwd.clone(), Math.abs(speed));
      }
      if (p.y < -12) { const h = spawnPos(cubes.indexOf(c)); c.rb.setTranslation({ x: h.x, y: h.y, z: h.z }, true); c.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); }
    }
    updateDebris(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  };

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  };
  resize();
  // the long ramp up the table mountain, a jump line over a gap, a kicker off the cliff and a small one at the start
  addRamp(5.9, -13, 0, 6.6, 2.8, MESA.h + 0.05, 0);
  addRamp(-12.2, 6, 0, 3.4, 2.1, 1.15, 0);
  addRamp(-5.3, 6, Math.PI, 3.4, 2.1, 1.15, 0);
  addRamp(15, -8.4, -Math.PI / 2, 2.4, 2.2, 0.8, MESA.h);
  addRamp(2.4, -2.6, Math.PI / 2, 2.2, 1.5, 0.6, 0);
  buildRampColliders();
  for (let i = 0; i < (mobile ? CUBES_MOBILE : CUBES_DESKTOP); i++) addCube(i);
  carPos.set(0, 0, 4);
  new ResizeObserver(resize).observe(container);

  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !running) { running = true; clock.getDelta(); loop(); }
    else if (!entry.isIntersecting) running = false;
  }).observe(container);
  loop();

  return {
    mode: mobile ? 'mobile' as const : 'desktop' as const,
    setMaterial(key: string, accent?: string) {
      materialKey = key;
      material = makeCubeMaterial(key);
      cubes.forEach((c, i) => {
        gsap.timeline({ delay: i * 0.03 })
          .to(c.mesh.scale, { x: 0.86, y: 0.86, z: 0.86, duration: 0.12 })
          .add(() => { c.mesh.material = plainMaterial(i); })
          .to(c.mesh.scale, { x: 1, y: 1, z: 1, duration: 0.35, ease: 'back.out(3)' });
        if (!c.lost) { c.rb.wakeUp(); c.rb.applyImpulse({ x: 0, y: 1.2, z: 0 }, true); }
      });
      if (accent) {
        beaconMat.color.set(accent); propAccent.color.set(accent);
        paint.color.set(accent);
        (ring.material as THREE.MeshBasicMaterial).color.set(accent);
        stripeMat.color.set(accent);
      }
    },
    /** swap the vehicle for the branch: the old one drops away, the new one pops in */
    setVehicle(slug: string, kind?: VehicleKind) {
      if (kind) picked = kind; else { branchSlug = slug; floorMat.map = floorTexture(slug); floorMat.needsUpdate = true; placeProps(slug); if (picked) return; }
      slug = branchSlug ?? slug;
      const old = vehicle;
      if (old) gsap.to(old.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.2, ease: 'power2.in', onComplete: () => { car.remove(old); } });
      gsap.delayedCall(0.18, () => {
        useVehicle(slug);
        vehicle!.scale.setScalar(0.01);
        gsap.to(vehicle!.scale, { x: 1, y: 1, z: 1, duration: 0.55, ease: 'back.out(2.2)' });
      });
    },
    /** phone joystick: x/y in -1…1 (screen right / down), null when released */
    joystick(v: { x: number; y: number } | null) {
      if (!v) { joy.active = false; return; }
      joy.active = true; joy.x = v.x; joy.y = v.y;
    },
    setFloor(color: string) {
      floorMat.color.copy(floorTint(color));
      (scene.background as THREE.Color).set(color);
      (scene.fog as THREE.Fog).color.set(color);
    },
    recall,
    /** testing aid: place the car and read its state */
    teleport(x: number, z: number, h: number) { carPos.set(x, 0, z); heading = camYaw = h; speed = 0; vy = 0; airborne = false; carY = groundAt(x, z).h; },
    get state() { return { x: +carPos.x.toFixed(2), y: +carY.toFixed(2), z: +carPos.z.toFixed(2), speed: +speed.toFixed(1), airborne }; },
    /** keyboard driving on/off (on once the round has started) */
    enableControls(on: boolean) { controls = on; if (!on) keys.clear(); },
    /** number of cubes in play (the goal of the timed game) */
    get cubeCount() { return cubes.length; },
  };
}
