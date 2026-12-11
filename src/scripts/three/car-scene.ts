import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { gsap } from 'gsap';
import { makeCubeMaterial, SECOND_FINISH } from './cube-materials';
import { buildVehicle, VEHICLE_FOR, type VehicleKind } from './vehicles';
import { floorTexture } from './floors';

/**
 * Start page game: a small toy car follows the mouse (on touch: the finger that grabbed it)
 * and smashes the cubes it drives into. "Alle Würfel zurückholen" drops them back in.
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
const CUBES_DESKTOP = 18;
const CUBES_MOBILE = 10;
const CAR = { len: 1.15, wid: 0.62, hgt: 0.34 };
const MAX_SPEED = 9;
const TURN = 5.5;                 // rad/s at full speed
const BREAK_SPEED = 2.2;          // slower bumps only push the cubes
const K = 1.3;                    // car scale

interface Cube {
  mesh: THREE.Mesh;
  rb: RAPIER.RigidBody;
  blob: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  lost: boolean;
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

  const camera = new THREE.PerspectiveCamera(mobile ? 40 : 34, 1, 0.1, 100);
  const placeCamera = () => {
    if (mobile) { camera.position.set(0, 13.5, 8.5); camera.lookAt(0, 0, 0.2); }
    else { camera.position.set(0, 9.6, 12.2); camera.lookAt(0, 0, -0.4); }
  };
  placeCamera();

  scene.add(new THREE.HemisphereLight('#fffaf2', '#d8cfc2', 0.55));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(-6, 11, -4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.radius = 9;
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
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
  scene.fog = new THREE.Fog(opts.floor, 15, 30);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  world.createCollider(RAPIER.ColliderDesc.cuboid(40, 0.1, 40).setTranslation(0, -0.1, 0).setFriction(1));

  // the playing field is what the camera sees: walls along its edges keep cubes and car in view
  const rc = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const onFloor = (x: number, y: number) => {
    rc.setFromCamera(new THREE.Vector2(x, y), camera);
    const out = new THREE.Vector3();
    rc.ray.intersectPlane(groundPlane, out);
    return out;
  };
  let field = { minX: -6, maxX: 6, minZ: -4, maxZ: 4 };
  let walls: RAPIER.RigidBody[] = [];
  const buildField = () => {
    walls.forEach((w) => world.removeRigidBody(w));
    walls = [];
    const tl = onFloor(-0.94, 0.86), tr = onFloor(0.94, 0.86), bl = onFloor(-0.94, -0.8), br = onFloor(0.94, -0.8);
    // inner rectangle of the visible trapezoid
    field = { minX: Math.max(tl.x, bl.x), maxX: Math.min(tr.x, br.x), minZ: tl.z, maxZ: bl.z };
    const { minX, maxX, minZ, maxZ } = field;
    const wall = (x: number, z: number, hx: number, hz: number) => {
      const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 2, z));
      world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 3, hz).setFriction(0.3), rb);
      walls.push(rb);
    };
    wall((minX + maxX) / 2, minZ - 0.25, (maxX - minX) / 2 + 0.5, 0.25);
    wall((minX + maxX) / 2, maxZ + 0.25, (maxX - minX) / 2 + 0.5, 0.25);
    wall(minX - 0.25, (minZ + maxZ) / 2, 0.25, (maxZ - minZ) / 2 + 0.5);
    wall(maxX + 0.25, (minZ + maxZ) / 2, 0.25, (maxZ - minZ) / 2 + 0.5);
  };


  // ---------- ramps: wedges the car can drive up and jump off ----------
  interface Ramp { c: THREE.Vector3; yaw: number; len: number; wid: number; hgt: number; mesh: THREE.Mesh; rb?: RAPIER.RigidBody }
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
  const addRamp = (x: number, z: number, yaw: number, len = 1.9, wid = 1.3, hgt = 0.55) => {
    // wedge: low edge at local -x, high edge at local +x
    const pts = [
      [-len / 2, 0, -wid / 2], [-len / 2, 0, wid / 2], [len / 2, 0, -wid / 2], [len / 2, 0, wid / 2],
      [len / 2, hgt, -wid / 2], [len / 2, hgt, wid / 2],
    ].map(([a, b, c]) => new THREE.Vector3(a, b, c));
    const mesh = new THREE.Mesh(new ConvexGeometry(pts), rampMat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x, 0, z);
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
    const r: Ramp = { c: new THREE.Vector3(x, 0, z), yaw, len, wid, hgt, mesh };
    ramps.push(r);
    return r;
  };
  const buildRampColliders = () => {
    for (const r of ramps) {
      if (r.rb) world.removeRigidBody(r.rb);
      const geo = r.mesh.geometry.getAttribute('position').array as Float32Array;
      r.rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(r.c.x, 0, r.c.z)
        .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.yaw)));
      world.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(geo))!.setFriction(0.8), r.rb);
    }
  };
  /** ground height under a point and the slope direction there (world space) */
  const groundAt = (x: number, z: number) => {
    let h = 0; let ramp: Ramp | null = null;
    for (const r of ramps) {
      const dx = x - r.c.x, dz = z - r.c.z;
      const cos = Math.cos(r.yaw), sin = Math.sin(r.yaw);
      const u = dx * cos - dz * sin;          // along the ramp (local x)
      const v = dx * sin + dz * cos;          // across (local z)
      if (Math.abs(v) > r.wid / 2 || u < -r.len / 2 || u > r.len / 2) continue;
      const rh = (r.hgt * (u + r.len / 2)) / r.len;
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
  const spawnPos = (i: number, carPos?: THREE.Vector3) => {
    const p = new THREE.Vector3();
    for (let n = 0; n < 30; n++) {
      p.set(
        THREE.MathUtils.lerp(field.minX + 0.8, field.maxX - 0.8, Math.random()),
        0,
        THREE.MathUtils.lerp(field.minZ + 0.8, field.maxZ - 0.8, Math.random()),
      );
      if ((!carPos || p.distanceTo(carPos) > 2) && !nearRamp(p, 0.9)) break;
    }
    p.y = 2.2 + i * 0.35;
    return p;
  };
  const addCube = (i: number) => {
    const mesh = new THREE.Mesh(cubeGeo, plainMaterial(i));
    mesh.castShadow = mesh.receiveShadow = true;
    const p = spawnPos(i, new THREE.Vector3(0, 0, field.maxZ - 1.2));
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
        .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3)))
        .setLinearDamping(0.6).setAngularDamping(1.4).setCcdEnabled(true),
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(S / 2, S / 2, S / 2).setFriction(1).setRestitution(0.02).setDensity(2), rb);
    scene.add(mesh);
    cubes.push({ mesh, rb, blob: addBlob(S * 2.1), lost: false });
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
  const carBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.25, 3));
  world.createCollider(RAPIER.ColliderDesc.cuboid((CAR.len / 2) * K, 0.25 * K, (CAR.wid / 2) * K).setFriction(0.4), carBody);
  const carPos = new THREE.Vector3(0, 0, 3);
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
    c.blob.visible = false;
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
      if (d.m.position.y < d.half) { d.m.position.y = d.half; d.v.y *= -0.3; d.v.x *= 0.7; d.v.z *= 0.7; d.r.multiplyScalar(0.7); }
      d.m.rotation.x += d.r.x * dt; d.m.rotation.y += d.r.y * dt; d.m.rotation.z += d.r.z * dt;
      if (d.life < 0.4) d.m.scale.setScalar(Math.max(0.001, d.life / 0.4));
      if (d.life <= 0) { scene.remove(d.m); debris.splice(i, 1); }
    }
  };

  const recall = () => {
    let i = 0;
    for (const c of cubes) {
      if (!c.lost) continue;
      const p = spawnPos(i++, carPos);
      c.rb.setEnabled(true);
      c.rb.setTranslation({ x: p.x, y: p.y + 2, z: p.z }, true);
      c.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      c.rb.setAngvel({ x: Math.random() * 3, y: Math.random() * 3, z: 0 }, true);
      c.mesh.visible = true;
      c.lost = false;
    }
    lostCount = 0;
    opts.onLostChange?.(0);
  };

  // ---------- input ----------
  const el = renderer.domElement;
  const ndc = new THREE.Vector2();
  const toFloor = (clientX: number, clientY: number) => {
    const r = el.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    rc.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    return rc.ray.intersectPlane(groundPlane, p) ? p : null;
  };
  const clampToField = (p: THREE.Vector3) => {
    p.x = THREE.MathUtils.clamp(p.x, field.minX + 0.4, field.maxX - 0.4);
    p.z = THREE.MathUtils.clamp(p.z, field.minZ + 0.4, field.maxZ - 0.4);
    return p;
  };
  if (!mobile) {
    el.style.cursor = 'crosshair';
    el.addEventListener('pointermove', (e) => {
      const p = toFloor(e.clientX, e.clientY);
      if (p) { target.copy(clampToField(p)); driving = true; }
    });
    el.addEventListener('pointerleave', () => { driving = false; });
  } else {
    // a swipe on the floor scrolls the page; a touch that starts on (or right next to) the car steers it
    el.style.touchAction = 'pan-y';
    let finger: number | null = null;
    const nearCar = (x: number, y: number) => {
      const v = carPos.clone().setY(0.25).project(camera);
      const r = el.getBoundingClientRect();
      const sx = r.left + (v.x * 0.5 + 0.5) * r.width, sy = r.top + (-v.y * 0.5 + 0.5) * r.height;
      return Math.hypot(x - sx, y - sy) < 70;
    };
    el.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      if (finger !== null || !t || !nearCar(t.clientX, t.clientY)) return;
      finger = t.identifier;
      driving = true;
      e.preventDefault();
    }, { passive: false });
    el.addEventListener('touchmove', (e) => {
      if (finger === null) return;
      const t = [...e.changedTouches].find((x) => x.identifier === finger);
      if (!t) return;
      e.preventDefault();
      const p = toFloor(t.clientX, t.clientY);
      if (p) target.copy(clampToField(p));
    }, { passive: false });
    const end = (e: TouchEvent) => {
      if ([...e.changedTouches].some((x) => x.identifier === finger)) { finger = null; driving = false; }
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }

  // ---------- loop ----------
  const clock = new THREE.Clock();
  let running = true;
  let acc = 0;
  const fwd = new THREE.Vector3();
  const joy = { active: false, x: 0, y: 0 };
  const loop = () => {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 1 / 20);

    // joystick (phone): the stick direction sets a target ahead of the car, its tilt the speed
    if (joy.active) { target.set(carPos.x + joy.x * 3.2, 0, carPos.z + joy.y * 3.2); driving = joy.x * joy.x + joy.y * joy.y > 0.02; }
    // drive towards the target: turn first, speed falls off close to it
    const to = new THREE.Vector3().subVectors(target, carPos).setY(0);
    const dist = to.length();
    const wanted = driving && dist > 0.35 ? Math.min(MAX_SPEED, dist * 3.2) : 0;
    const desiredHeading = Math.atan2(-to.z, to.x);
    let diff = desiredHeading - heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const turnRate = TURN * THREE.MathUtils.clamp(Math.abs(speed) / 3 + 0.35, 0.35, 1);
    if (wanted > 0) heading += THREE.MathUtils.clamp(diff, -turnRate * dt, turnRate * dt);
    // slow down while turning sharply, like a real car
    const facing = Math.max(0.15, Math.cos(diff));
    const onRamp = groundAt(carPos.x, carPos.z).ramp;
    const upRamp = !airborne && onRamp && Math.cos(heading - onRamp.yaw) > 0.6 && speed > 1;
    if (upRamp) speed = Math.min(MAX_SPEED * 1.7, speed + 16 * dt);             // the ramp slings the car forward
    else if (airborne) speed = Math.max(speed, MAX_SPEED);                       // keep the momentum in the air
    else speed = THREE.MathUtils.damp(speed, wanted * facing, wanted > speed ? 3.5 : speed > MAX_SPEED ? 1.6 : 6, dt);
    fwd.set(Math.cos(heading), 0, -Math.sin(heading));
    const before = groundAt(carPos.x, carPos.z);
    // the ramp is solid: only its low end can be driven onto, its sides and the high edge stop the car
    const prevPos = carPos.clone();
    carPos.addScaledVector(fwd, speed * dt);
    clampToField(carPos);
    const dir = Math.sign(speed) || 1;
    const side = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const hl = (CAR.len / 2) * K * dir, hw = (CAR.wid / 2) * K;
    const blocked = [[hl, hw], [hl, -hw], [hl, 0], [0, hw], [0, -hw]].some(([a, b]) => {
      const nx = carPos.x + fwd.x * a + side.x * b, nz = carPos.z + fwd.z * a + side.z * b;
      const px = prevPos.x + fwd.x * a + side.x * b, pz = prevPos.z + fwd.z * a + side.z * b;
      const hNext = groundAt(nx, nz).h, hNow = groundAt(px, pz).h;
      return hNext - hNow > 0.12 && hNext > carY + 0.06;
    });
    if (blocked) {
      carPos.copy(prevPos);
      if (Math.abs(speed) > 1.5) gsap.fromTo(car.scale, { x: 0.9 * K }, { x: K, duration: 0.3, ease: 'back.out(4)' });
      speed = -speed * 0.3;
    }
    // height: follow the ramp surface, fly when the ground drops away under a fast car
    const g = groundAt(carPos.x, carPos.z);
    if (!airborne) {
      if (g.h < carY - 0.05 && before.ramp && speed > 1.5) {
        airborne = true;
        const rampDir = new THREE.Vector3(Math.cos(before.ramp.yaw), 0, -Math.sin(before.ramp.yaw));
        vy = Math.min(5.2, Math.max(0, fwd.dot(rampDir)) * speed * (before.ramp.hgt / before.ramp.len) * 1.3 + 1.2);
      } else carY = g.h;
    }
    if (airborne) {
      vy -= 14 * dt;
      carY += vy * dt;
      if (carY <= g.h) {
        carY = g.h;
        airborne = false;
        if (vy < -3) gsap.fromTo(car.scale, { y: 0.82 * K }, { y: K, duration: 0.35, ease: 'back.out(4)' });
        vy = 0;
      }
    }
    // pitch / roll from the slope under the car (or a gentle nose-down in the air)
    let wantPitch = 0, wantRoll = 0;
    if (!airborne && g.ramp) {
      const a = Math.atan2(g.ramp.hgt, g.ramp.len);
      const rampDir = new THREE.Vector3(Math.cos(g.ramp.yaw), 0, -Math.sin(g.ramp.yaw));
      const side = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
      wantPitch = a * fwd.dot(rampDir);
      wantRoll = -a * side.dot(rampDir);
    } else if (airborne) wantPitch = THREE.MathUtils.clamp(vy * 0.06, -0.45, 0.35);
    pitch = THREE.MathUtils.damp(pitch, wantPitch, airborne ? 4 : 14, dt);
    roll = THREE.MathUtils.damp(roll, wantRoll - steerAngle * speed * 0.012, 10, dt);
    carQ.setFromEuler(eul.set(roll, heading, pitch));
    steerAngle = THREE.MathUtils.damp(steerAngle, wanted > 0 ? THREE.MathUtils.clamp(diff, -0.5, 0.5) : 0, 10, dt);

    carBody.setNextKinematicTranslation({ x: carPos.x, y: carY + 0.25 * K, z: carPos.z });
    carBody.setNextKinematicRotation(carQ);

    acc = Math.min(acc + dt, 0.1);
    world.timestep = 1 / 60;
    while (acc >= 1 / 60) { world.step(); acc -= 1 / 60; }

    // car visuals
    car.position.set(carPos.x, carY, carPos.z);
    car.quaternion.copy(carQ);
    wheels.forEach((w) => (w.rotation.z -= (speed * dt) / wheelR));
    emitParticles(dt, airborne ? 1 : THREE.MathUtils.clamp((Math.abs(speed) - MAX_SPEED * 0.7) / (MAX_SPEED * 0.6), 0, 1), fwd);
    steer.forEach((s) => (s.rotation.y = steerAngle));
    carBlob.position.set(carPos.x, groundAt(carPos.x, carPos.z).h + 0.004, carPos.z);
    carBlob.material.opacity = Math.max(0.2, 1 - (carY - groundAt(carPos.x, carPos.z).h) * 0.8);
    carBlob.rotation.z = heading;
    ring.position.set(target.x, groundAt(target.x, target.z).h + 0.012, target.z);
    (ring.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.damp((ring.material as THREE.MeshBasicMaterial).opacity, driving && dist > 0.6 ? 0.7 : 0, 8, dt);

    // cubes: sync + smash on a hard hit
    const front = carPos.clone().addScaledVector(fwd, CAR.len * 0.3 * K);
    for (const c of cubes) {
      if (c.lost) continue;
      const p = c.rb.translation();
      const r = c.rb.rotation();
      c.mesh.position.set(p.x, p.y, p.z);
      c.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      const hgt = Math.max(0, p.y - S / 2);
      c.blob.visible = true;
      c.blob.position.set(p.x + 0.12, 0.003, p.z + 0.1);
      c.blob.scale.setScalar(S * 2.1 * (1 + hgt * 0.5));
      c.blob.material.opacity = Math.max(0, 1 - hgt * 0.6);
      if (Math.abs(speed) > BREAK_SPEED && Math.abs(p.y - (carY + S / 2)) < 0.9) {
        const dx = p.x - front.x, dz = p.z - front.z;
        if (Math.hypot(dx, dz) < S * 0.55 + CAR.wid * 0.5 * K) smash(c, fwd.clone(), Math.abs(speed));
      }
      if (p.y < -5) { c.rb.setTranslation({ x: 0, y: 3, z: 0 }, true); c.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); }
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
    placeCamera();
    camera.updateMatrixWorld();
    buildField();
  };
  resize();
  // desktop: two ramps on one line, high edges facing each other (up the first, over the gap, down the second);
  // phone: one ramp in the middle, driven up away from the viewer
  if (mobile) {
    addRamp(0, Math.min((field.minZ + field.maxZ) / 2 + 1.1, field.maxZ - 2.4), Math.PI / 2, 1.7, 1.2, 0.5);
  } else {
    const w = field.maxX - field.minX;
    const len = 1.9, gap = 2.4;
    const d = Math.min(gap / 2 + len / 2, w / 2 - len / 2 - 0.3);
    const z = (field.minZ + field.maxZ) / 2 + 0.6;
    addRamp(-d, z, 0, len, 1.3, 0.5);
    addRamp(d, z, Math.PI, len, 1.3, 0.5);
  }
  buildRampColliders();
  for (let i = 0; i < (mobile ? CUBES_MOBILE : CUBES_DESKTOP); i++) addCube(i);
  carPos.set(mobile ? 1.2 : -1.6, 0, Math.min(3, field.maxZ - 1));
  target.copy(carPos);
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
        paint.color.set(accent);
        (ring.material as THREE.MeshBasicMaterial).color.set(accent);
        stripeMat.color.set(accent);
      }
    },
    /** swap the vehicle for the branch: the old one drops away, the new one pops in */
    setVehicle(slug: string, kind?: VehicleKind) {
      if (kind) picked = kind; else { branchSlug = slug; floorMat.map = floorTexture(slug); floorMat.needsUpdate = true; if (picked) return; }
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
      if (!v) { joy.active = false; driving = false; target.copy(carPos); return; }
      joy.active = true; joy.x = v.x; joy.y = v.y;
    },
    setFloor(color: string) {
      floorMat.color.copy(floorTint(color));
      (scene.background as THREE.Color).set(color);
      (scene.fog as THREE.Fog).color.set(color);
    },
    recall,
    /** number of cubes in play (the goal of the timed game) */
    get cubeCount() { return cubes.length; },
  };
}
