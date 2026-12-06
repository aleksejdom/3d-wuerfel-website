import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { gsap } from 'gsap';
import { makeMaterial } from './materials';
import { loadLogo, buildHammer, voxelize } from './intro';

export interface SceneService { slug: string; cube: string; kurz: string }
export interface SceneOptions {
  container: HTMLElement;
  label: HTMLElement;
  toast: HTMLElement;
  services: SceneService[];
  material: string;
  accent: string;
  floor: string;
  onHit: (slug: string) => void;
  onModeChange?: (mode: 'desktop' | 'mobile') => void;
  /** number of plain cubes that were thrown into the hole */
  onLostChange?: (count: number) => void;
  /** play the DMW logo intro (hammer) before the cube game */
  intro?: boolean;
  onIntroStage?: (stage: 'idle' | 'hammer' | 'breaking' | 'done') => void;
}

const S = 0.8;                 // every cube has the same size
const HOLE = 1.3;              // floor hole (desktop)
const WALL_Z = -4.2;           // wall (mobile)
const WALL_HOLE = 1.15;
const WALL_HOLE_Y = 2.3;
const PLAIN_DESKTOP = 12;
const PLAIN_MOBILE = 5;
const GLOW = new THREE.Color('#ffb15a');
// collision groups: (membership << 16) | filter
const G_CUBE = (0x0001 << 16) | 0xfff7;   // cubes ignore the ball-only cover over the hole
const G_BALL = (0x0002 << 16) | 0xffff;
const G_COVER = (0x0008 << 16) | 0x0002;  // invisible lid on the hole: only the ball collides
const G_VIEW = (0x0010 << 16) | 0x0003;   // walls along the visible area: cubes and ball
const G_CEIL = (0x0010 << 16) | 0x0002;   // ceiling: ball only (cubes fall in from above)
const RIM = new THREE.Color('#f29a45');

interface Body {
  mesh: THREE.Mesh;
  rb: RAPIER.RigidBody;
  service?: SceneService;
  glow?: THREE.MeshBasicMaterial;
  blob: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  ball?: boolean;
  col: RAPIER.Collider;
  lost?: boolean;
}

/** Radial gradient used as soft contact shadow under every object. */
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

/** 12 thin bars along the cube edges – the glowing frame of a service cube. */
function edgeFrameGeometry(size: number, t: number) {
  const h = size / 2 + t * 0.15;
  const parts: THREE.BufferGeometry[] = [];
  for (const axis of [0, 1, 2]) {
    for (const a of [-h, h]) for (const b of [-h, h]) {
      const dims = [t, t, t];
      dims[axis] = size + t * 0.4;
      const geo = new THREE.BoxGeometry(dims[0], dims[1], dims[2]);
      const p = [0, 0, 0];
      const others = [0, 1, 2].filter((x) => x !== axis);
      p[others[0]] = a; p[others[1]] = b;
      geo.translate(p[0], p[1], p[2]);
      parts.push(geo);
    }
  }
  return mergeGeometries(parts);
}

export async function createCubeScene(opts: SceneOptions) {
  await RAPIER.init();
  const { container } = opts;
  const mobile = matchMedia('(pointer: coarse)').matches || container.clientWidth < 760;
  opts.onModeChange?.(mobile ? 'mobile' : 'desktop');

  // ---------- renderer / scene ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const bgColor = new THREE.Color(opts.floor);
  scene.background = opts.intro ? null : bgColor;
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(mobile ? 42 : 34, 1, 0.1, 100);
  if (mobile) { camera.position.set(0, 5.4, 11.5); camera.lookAt(0, 1.5, -1.4); }
  else { camera.position.set(-3.2, 9.6, 12.2); camera.lookAt(-3.2, 0, -0.4); }
  camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  // a fixed copy of the game camera: spawn points and view walls are always computed for the game view
  const rayCam = camera.clone();
  const gamePos = camera.position.clone();
  const gameQuat = camera.quaternion.clone();

  // soft, warm studio light like the reference: big soft key from the back left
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

  // bloom: only the HDR glow (edges, hole rim) is bright enough to bloom
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.35, 1.7);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- physics ----------
  const world = new RAPIER.World({ x: 0, y: -14, z: 0 }); // a bit stronger than real gravity feels more solid on screen
  world.integrationParameters.numSolverIterations = 8;
  const fixed = (x: number, y: number, z: number, hx: number, hy: number, hz: number) => {
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(1), rb);
  };

  const floorMat = new THREE.MeshStandardMaterial({ color: opts.floor, roughness: 0.92 });
  const wallMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(opts.floor).multiplyScalar(0.93), roughness: 0.95 });
  const rimMat = new THREE.MeshBasicMaterial({ color: GLOW.clone().multiplyScalar(3), toneMapped: false });
  const rimFrame = (size: number, width: number) => {
    const sh = new THREE.Shape();
    const o = size / 2 + width, i = size / 2;
    sh.moveTo(-o, -o); sh.lineTo(o, -o); sh.lineTo(o, o); sh.lineTo(-o, o);
    const hp = new THREE.Path(); hp.moveTo(-i, -i); hp.lineTo(-i, i); hp.lineTo(i, i); hp.lineTo(i, -i);
    sh.holes.push(hp);
    return new THREE.Mesh(new THREE.ShapeGeometry(sh), rimMat);
  };
  // warm light shining out of the hole
  const holeLight = new THREE.PointLight('#ffc27a', 0, 4, 1.6);
  scene.add(holeLight);
  const holeCenter = new THREE.Vector3();
  let holeRim: THREE.Mesh | null = null;
  let holeCover: THREE.Mesh | null = null;
  let startLid: RAPIER.RigidBody | null = null;
  let holeOpen = mobile;
  let startedAt = performance.now();
  const F = 30;

  if (!mobile) {
    const shape = new THREE.Shape();
    shape.moveTo(-F, -F); shape.lineTo(F, -F); shape.lineTo(F, F); shape.lineTo(-F, F);
    const h = HOLE / 2;
    const hole = new THREE.Path();
    hole.moveTo(-h, -h); hole.lineTo(-h, h); hole.lineTo(h, h); hole.lineTo(h, -h);
    shape.holes.push(hole);
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(HOLE, 4, HOLE), new THREE.MeshStandardMaterial({ color: '#2a2118', roughness: 1, side: THREE.BackSide }));
    shaft.position.y = -2.001;
    scene.add(shaft);
    const rim = rimFrame(HOLE, 0.06);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.004;
    rim.visible = false;
    scene.add(rim);
    holeRim = rim;
    // the hole stays closed until the cubes have landed
    holeCover = new THREE.Mesh(new THREE.PlaneGeometry(HOLE + 0.14, HOLE + 0.14), floorMat);
    holeCover.rotation.x = -Math.PI / 2;
    holeCover.position.y = 0.002;
    holeCover.receiveShadow = true;
    scene.add(holeCover);
    startLid = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.05, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(HOLE / 2 + 0.1, 0.05, HOLE / 2 + 0.1).setFriction(1), startLid);
    holeCenter.set(0, 0, 0);
    holeLight.position.set(0, -0.25, 0);
    holeLight.intensity = 0;
    const w = (F - h) / 2;
    fixed(0, -0.5, h + w, F, 0.5, w);
    fixed(0, -0.5, -(h + w), F, 0.5, w);
    fixed(h + w, -0.5, 0, w, 0.5, h);
    fixed(-(h + w), -0.5, 0, w, 0.5, h);
    fixed(0, 3, -5.5, 14, 3, 0.2); fixed(0, 3, 5, 14, 3, 0.2);
    fixed(-6.5, 3, 0, 0.2, 3, 8); fixed(8.2, 3, 0, 0.2, 3, 8);
  } else {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(F * 2, F * 2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    fixed(0, -0.5, 0, F, 0.5, F);
    const shape = new THREE.Shape();
    shape.moveTo(-F, 0); shape.lineTo(F, 0); shape.lineTo(F, 12); shape.lineTo(-F, 12);
    const h = WALL_HOLE / 2;
    const hole = new THREE.Path();
    hole.moveTo(-h, WALL_HOLE_Y - h); hole.lineTo(-h, WALL_HOLE_Y + h); hole.lineTo(h, WALL_HOLE_Y + h); hole.lineTo(h, WALL_HOLE_Y - h);
    shape.holes.push(hole);
    const wall = new THREE.Mesh(new THREE.ShapeGeometry(shape), wallMat);
    wall.position.z = WALL_Z;
    wall.receiveShadow = true;
    scene.add(wall);
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(WALL_HOLE, WALL_HOLE, 4), new THREE.MeshStandardMaterial({ color: '#2a2118', roughness: 1, side: THREE.BackSide }));
    tunnel.position.set(0, WALL_HOLE_Y, WALL_Z - 2.001);
    scene.add(tunnel);
    const rim = rimFrame(WALL_HOLE, 0.05);
    rim.position.set(0, WALL_HOLE_Y, WALL_Z + 0.004);
    scene.add(rim);
    holeCenter.set(0, WALL_HOLE_Y, WALL_Z);
    holeLight.position.set(0, WALL_HOLE_Y, WALL_Z - 0.3);
    holeLight.intensity = 1.6;
    const t = 0.15;
    fixed(0, (WALL_HOLE_Y - h) / 2, WALL_Z - t, F, (WALL_HOLE_Y - h) / 2, t);
    fixed(0, WALL_HOLE_Y + h + 4, WALL_Z - t, F, 4, t);
    fixed(-(h + F / 2), WALL_HOLE_Y, WALL_Z - t, F / 2, h, t);
    fixed(h + F / 2, WALL_HOLE_Y, WALL_Z - t, F / 2, h, t);
    fixed(-2.7, 3, 0, 0.2, 6, 8); fixed(2.7, 3, 0, 0.2, 6, 8); fixed(0, 3, 3.2, 6, 6, 0.2);
  }

  // ball-only lid over the floor hole
  if (!mobile) {
    const lid = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.05, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(HOLE / 2 + 0.05, 0.05, HOLE / 2 + 0.05).setCollisionGroups(G_COVER), lid);
  }
  // invisible walls along the visible part of the floor (rebuilt on resize) – nothing leaves the viewport
  let viewWalls: RAPIER.RigidBody[] = [];
  const buildViewWalls = () => {
    if (mobile) return;
    viewWalls.forEach((w) => world.removeRigidBody(w));
    viewWalls = [];
    const rc = new THREE.Raycaster();
    const at = (x: number, y: number, h: number) => {
      rc.setFromCamera(new THREE.Vector2(x, y), rayCam);
      const out = new THREE.Vector3();
      rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), out);
      return out;
    };
    // bottom edge on the floor, top edge at ball height (raised objects appear higher on screen)
    const bl = at(-0.97, -0.95, 0), br = at(0.97, -0.95, 0), tl = at(-0.97, 0.9, 1.6), tr = at(0.97, 0.9, 1.6);
    const wall = (a: THREE.Vector3, b: THREE.Vector3) => {
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(mid.x, 3, mid.z)
        .setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(b.z - a.z, b.x - a.x))));
      world.createCollider(RAPIER.ColliderDesc.cuboid(len / 2 + 0.5, 3.5, 0.25).setCollisionGroups(G_VIEW).setFriction(0.3), rb);
      viewWalls.push(rb);
    };
    wall(bl, br); wall(br, tr); wall(tr, tl); wall(tl, bl);
    const ceil = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 4.2, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.2, 30).setCollisionGroups(G_CEIL), ceil);
    viewWalls.push(ceil);
  };

  // everything that belongs to the game scene is hidden during the intro
  const decor = scene.children.filter((o) => (o as THREE.Mesh).isMesh);

  // ---------- cubes ----------
  const bodies: Body[] = [];
  const cubeGeo = new RoundedBoxGeometry(S, S, S, 3, 0.035);
  const frameGeo = edgeFrameGeometry(S, 0.026);
  const blobGeo = new THREE.PlaneGeometry(1, 1);
  const blobTex = blobTexture();
  let material = makeMaterial(opts.material);
  const serviceMaterial = (base: THREE.MeshStandardMaterial) => {
    const m = base.clone();
    m.emissive = new THREE.Color('#ffb46a');
    m.emissiveIntensity = 0.05;
    return m;
  };
  let serviceMat = serviceMaterial(material);

  const spawnPos = (i: number) => {
    if (mobile) return new THREE.Vector3((Math.random() - 0.5) * 4, 2 + i * 0.6, -1.4 + Math.random() * 3.6);
    // a random point in the visible part of the floor (right of the headline), away from the hole
    const rc = new THREE.Raycaster();
    const p = new THREE.Vector3();
    for (let n = 0; n < 30; n++) {
      rc.setFromCamera(new THREE.Vector2(-0.05 + Math.random() * 0.88, -0.75 + Math.random() * 1.3), rayCam);
      rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p);
      if (Math.abs(p.x) > 1.4 || Math.abs(p.z) > 1.4) break;
    }
    p.y = 2.5 + i * 0.45;
    return p;
  };

  const addBlob = (size: number) => {
    const b = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, toneMapped: false }));
    b.rotation.x = -Math.PI / 2;
    b.scale.setScalar(size);
    b.renderOrder = 1;
    scene.add(b);
    return b;
  };

  const addCube = (i: number, service?: SceneService) => {
    const mesh = new THREE.Mesh(cubeGeo, service ? serviceMat : material);
    mesh.castShadow = mesh.receiveShadow = true;
    const p = spawnPos(i);
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
        .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3)))
        .setLinearDamping(0.45).setAngularDamping(1.4).setCcdEnabled(true),
    );
    const col = world.createCollider(RAPIER.ColliderDesc.cuboid(S / 2, S / 2, S / 2).setFriction(1).setRestitution(0.01).setDensity(3.5).setCollisionGroups(G_CUBE), rb);
    const b: Body = { mesh, rb, col, service, blob: addBlob(S * 2.1) };
    if (service) {
      const glow = new THREE.MeshBasicMaterial({ color: GLOW.clone().multiplyScalar(3.2), toneMapped: false });
      mesh.add(new THREE.Mesh(frameGeo, glow));
      b.glow = glow;
    }
    mesh.userData.body = b;
    scene.add(mesh);
    bodies.push(b);
  };

  opts.services.forEach((s, i) => addCube(i, s));
  for (let i = 0; i < (mobile ? PLAIN_MOBILE : PLAIN_DESKTOP); i++) addCube(i + opts.services.length);

  // ---------- intro: DMW logo, hammer, crumbling ----------
  type IntroStage = 'idle' | 'hammer' | 'breaking' | 'done';
  let introStage: IntroStage = opts.intro ? 'idle' : 'done';
  const LOGO = 1.6;
  const logoC = mobile ? new THREE.Vector3(0, LOGO / 2 + 0.05, 0.6) : new THREE.Vector3(1.6, LOGO / 2 + 0.05, 1.6);
  const introDir = (mobile ? new THREE.Vector3(2.4, 2.3, 5.4).multiplyScalar(1.3) : new THREE.Vector3(2.7, 2.3, 4.4));
  const logoMat = makeMaterial('eiche');
  let logo: Awaited<ReturnType<typeof loadLogo>> | null = null;
  const hammer = buildHammer();
  hammer.root.scale.setScalar(0.55);
  scene.add(hammer.root);
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.2 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.001;
  catcher.receiveShadow = true;
  const voxels: { rb: RAPIER.RigidBody }[] = [];
  let voxelMesh: THREE.InstancedMesh | null = null;
  const hammerTarget = new THREE.Vector3();
  let swinging = false;
  // orientations that show one letter of the Blender model face-on: D (+x), M (+z), W (−z)
  const faceQ = (() => {
    const d = introDir.clone().normalize();
    const up = new THREE.Vector3(0, 1, 0).sub(d.clone().multiplyScalar(d.y)).normalize();
    const target = new THREE.Matrix4().makeBasis(d, up, new THREE.Vector3().crossVectors(d, up));
    return ([[new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)], [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)], [new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)]] as const)
      .map(([a, u]) => {
        const src = new THREE.Matrix4().makeBasis(a, u, new THREE.Vector3().crossVectors(a, u));
        return new THREE.Quaternion().setFromRotationMatrix(target.clone().multiply(src.transpose()));
      });
  })();
  const setStage = (st: IntroStage) => { introStage = st; opts.onIntroStage?.(st); };

  const hideGame = () => {
    decor.forEach((o) => (o.visible = false));
    bodies.forEach((b) => { b.rb.setEnabled(false); b.mesh.visible = false; b.blob.visible = false; });
  };
  if (opts.intro) {
    hideGame();
    logo = await loadLogo(LOGO, logoMat);
    logo.mesh.position.copy(logoC);
    scene.add(logo.mesh, catcher);
    camera.position.copy(logoC).add(introDir);
    camera.lookAt(logoC.clone().add(new THREE.Vector3(0, 0.1, 0)));
    camera.updateMatrixWorld();
  }

  /** The cube game starts: show the floor and drop all cubes from above. */
  const startGame = () => {
    setStage('done');
    scene.background = bgColor;
    decor.forEach((o) => (o.visible = true));
    if (holeCover) holeCover.visible = true;
    if (holeRim) holeRim.visible = false;
    scene.remove(catcher);
    bodies.forEach((b, i) => {
      const p = spawnPos(i);
      b.rb.setEnabled(true);
      b.rb.setTranslation({ x: p.x, y: p.y + 2, z: p.z }, true);
      b.rb.setLinvel({ x: 0, y: -2, z: 0 }, true);
      b.mesh.visible = true;
    });
    startedAt = performance.now();
  };

  const toGameCamera = (duration: number, done: () => void) => {
    const fromPos = camera.position.clone();
    const fromQ = camera.quaternion.clone();
    const t = { k: 0 };
    gsap.to(t, {
      k: 1, duration, ease: 'power2.inOut',
      onUpdate: () => { camera.position.lerpVectors(fromPos, gamePos, t.k); camera.quaternion.slerpQuaternions(fromQ, gameQuat, t.k); },
      onComplete: done,
    });
  };

  const beginHammer = () => {
    if (introStage !== 'idle') return;
    setStage('hammer');
    const zoom = logoC.clone().add(introDir.clone().multiplyScalar(0.86));
    gsap.to(camera.position, { x: zoom.x, y: zoom.y, z: zoom.z, duration: 1.1, ease: 'power2.inOut', onUpdate: () => camera.lookAt(logoC.clone().add(new THREE.Vector3(0, 0.1, 0))) });
    hammer.root.visible = true;
    hammer.pivot.rotation.z = -0.5;
    hammerTarget.copy(logoC).add(new THREE.Vector3(0.6, 0.5, 0.4));
    if (!mobile) el.style.cursor = 'none';
  };

  const breakLogo = (impact: THREE.Vector3) => {
    if (!logo || introStage !== 'hammer') return;
    setStage('breaking');
    const n = mobile ? 8 : 10;
    const step = LOGO / n;
    const cells = voxelize(LOGO, n, logo.insideSolid);
    const geo = new RoundedBoxGeometry(step * 0.97, step * 0.97, step * 0.97, 1, step * 0.08);
    voxelMesh = new THREE.InstancedMesh(geo, logoMat, cells.length);
    voxelMesh.castShadow = voxelMesh.receiveShadow = true;
    const m = new THREE.Matrix4();
    cells.forEach((c, i) => {
      const wp = c.clone().applyQuaternion(logo!.mesh.quaternion).add(logo!.mesh.position);
      const rb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(wp.x, wp.y, wp.z).setLinearDamping(0.3).setAngularDamping(0.8));
      world.createCollider(RAPIER.ColliderDesc.cuboid(step * 0.48, step * 0.48, step * 0.48).setFriction(0.9).setRestitution(0.05).setDensity(2), rb);
      const away = wp.clone().sub(impact);
      const strength = Math.max(0, 1.6 - away.length()) * 2.2;
      away.normalize();
      rb.setLinvel({ x: away.x * strength + (Math.random() - 0.5) * 0.8, y: away.y * strength + Math.random() * 1.2, z: away.z * strength + (Math.random() - 0.5) * 0.8 }, true);
      rb.setAngvel({ x: (Math.random() - 0.5) * 5, y: (Math.random() - 0.5) * 5, z: (Math.random() - 0.5) * 5 }, true);
      voxels.push({ rb });
      m.setPosition(wp);
      voxelMesh!.setMatrixAt(i, m);
    });
    scene.add(voxelMesh);
    scene.remove(logo.mesh);
    gsap.to(hammer.material, { opacity: 0, duration: 0.5, delay: 0.25, onComplete: () => { hammer.root.visible = false; } });
    el.style.cursor = '';
    // let the pieces fall, then fly to the game view and clear them away
    gsap.delayedCall(1.6, () => {
      toGameCamera(1.6, () => {
        const sc = { v: 1 };
        gsap.to(sc, {
          v: 0.001, duration: 0.5, ease: 'power2.in',
          onUpdate: () => syncVoxels(sc.v),
          onComplete: () => {
            voxels.forEach((v) => world.removeRigidBody(v.rb));
            voxels.length = 0;
            if (voxelMesh) scene.remove(voxelMesh);
            voxelMesh = null;
            startGame();
          },
        });
      });
    });
  };

  const syncVoxels = (scale = 1) => {
    if (!voxelMesh) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(scale, scale, scale);
    voxels.forEach((v, i) => {
      const t = v.rb.translation(), r = v.rb.rotation();
      m.compose(new THREE.Vector3(t.x, t.y, t.z), q.set(r.x, r.y, r.z, r.w), sv);
      voxelMesh!.setMatrixAt(i, m);
    });
    voxelMesh.instanceMatrix.needsUpdate = true;
  };

  const introPointer = (type: 'down' | 'move', e: PointerEvent) => {
    if (introStage !== 'hammer') return;
    setNdc(e);
    // the hammer moves on a plane just in front of the block, facing the camera
    const toCam = camera.getWorldDirection(new THREE.Vector3()).negate();
    const front = logoC.clone().addScaledVector(toCam, LOGO * 0.6);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(toCam, front);
    raycaster.ray.intersectPlane(plane, hammerTarget);
    if (type === 'down' && !swinging) {
      swinging = true;
      gsap.timeline({ onComplete: () => { swinging = false; } })
        .to(hammer.pivot.rotation, { z: -0.85, duration: 0.12, ease: 'power2.out' })
        .to(hammer.pivot.rotation, { z: 0, duration: 0.1, ease: 'power3.in' })
        .add(() => {
          const toCam = camera.getWorldDirection(new THREE.Vector3()).negate();
          const front = logoC.clone().addScaledVector(toCam, LOGO * 0.6);
          if (hammerTarget.distanceTo(front) < LOGO * 0.8) breakLogo(hammerTarget.clone().addScaledVector(toCam, -LOGO * 0.45));
        })
          .to(hammer.pivot.rotation, { z: -0.5, duration: 0.35, ease: 'power2.out' });
    }
  };

  const updateIntro = (time: number, dt: number) => {
    if (logo && introStage !== 'breaking') {
      // turn the block so that D, W and M face the viewer one after another (hold, turn, hold …)
      const k = introStage === 'hammer' ? 3 : time / 2.6;
      const i = Math.floor(k) % 3, f = THREE.MathUtils.smoothstep(k % 1, 0.55, 1);
      logo.mesh.quaternion.slerpQuaternions(faceQ[i], faceQ[(i + 1) % 3], introStage === 'hammer' ? 0 : f);
      logo.mesh.position.y = logoC.y + Math.sin(time * 1.3) * 0.04;
    }
    if (hammer.root.visible) {
      hammer.root.position.lerp(hammerTarget, 1 - Math.pow(0.0004, dt));
      hammer.root.quaternion.copy(camera.quaternion);
    }
    syncVoxels();
  };


  // ---------- interaction ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pointer = new THREE.Vector3();
  const target = new THREE.Vector3();
  let grabbed: Body | null = null;
  let hovered: Body | null = null;
  let selected: Body | null = null;
  let aimStart: { x: number; y: number } | null = null;
  let aim = { dx: 0, dy: 0, power: 0 };
  const aimFrom = new THREE.Vector3();
  const aimDir = new THREE.Vector3();
  let inFlight: { body: Body; at: number } | null = null;
  let misses = 0;
  let locked = false;
  let lastMove = 0;

  const setNdc = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  };
  const pick = () => {
    const hit = raycaster.intersectObjects(bodies.filter((b) => !b.lost).map((b) => b.mesh), false)[0];
    return hit ? (hit.object.userData.body as Body) : null;
  };

  /**
   * Stacking aid: find the highest cube near the pointer. When the grabbed cube is close to it,
   * it hovers above that pile and snaps onto the top cube so stacking is easy.
   */
  const findSupport = (x: number, z: number, except: Body) => {
    let best: Body | null = null, top = 0;
    for (const b of bodies) {
      if (b === except || b.lost || b.ball) continue;
      const p = b.mesh.position;
      if (Math.hypot(p.x - x, p.z - z) < S * 1.15 && p.y + S / 2 > top) { top = p.y + S / 2; best = b; }
    }
    return { best, top };
  };
  const grabPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.2);
  let hoverY = 1.2;
  let snapTo: Body | null = null;
  // landing marker shown on top of the cube the grabbed one will snap onto
  const marker = new THREE.Mesh(
    (() => {
      const sh = new THREE.Shape();
      const o = S / 2 + 0.05, i = S / 2 - 0.01;
      sh.moveTo(-o, -o); sh.lineTo(o, -o); sh.lineTo(o, o); sh.lineTo(-o, o);
      const hp = new THREE.Path(); hp.moveTo(-i, -i); hp.lineTo(-i, i); hp.lineTo(i, i); hp.lineTo(i, -i);
      sh.holes.push(hp);
      return new THREE.ShapeGeometry(sh);
    })(),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#f29a45').multiplyScalar(1.6), toneMapped: false, transparent: true, opacity: 0.9, depthTest: false }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.renderOrder = 5;
  marker.visible = false;
  scene.add(marker);

  // aim arrow (mobile)
  const arrow = new THREE.Group();
  const shaftMat = new THREE.MeshBasicMaterial({ color: opts.accent, transparent: true, opacity: 0.9, depthTest: false });
  const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 12), shaftMat);
  const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 18), shaftMat);
  arrow.add(arrowShaft, arrowHead);
  arrow.visible = false;
  arrow.renderOrder = 10;
  scene.add(arrow);
  const guideDots: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), new THREE.MeshBasicMaterial({ color: opts.accent, transparent: true, depthTest: false }));
    d.visible = false; d.renderOrder = 10;
    guideDots.push(d); scene.add(d);
  }
  const launchVelocity = () => {
    const p = aim.power;
    if (!mobile) return new THREE.Vector3(aimDir.x * (4 + p * 15), 1.5 + p * 3, aimDir.z * (4 + p * 15));
    return new THREE.Vector3(THREE.MathUtils.clamp(-aim.dx / 90, -4, 4), 3.4 + p * 3.2, -(4 + p * 10));
  };
  // the old 3D arrow is replaced by the flat slingshot arrow (updateSling)
  const updateArrow = () => { arrow.visible = false; guideDots.forEach((d) => (d.visible = false)); };


  // ---------- slingshot visuals (desktop ball) ----------
  // flat arrow on the floor in front of the ball, a stretched band behind it to the pull handle
  const sling = new THREE.Group();
  sling.visible = false;
  scene.add(sling);
  const flat = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 6;
    return m;
  };
  const arrowMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, toneMapped: false, depthTest: false });
  const bandMat = new THREE.MeshBasicMaterial({ color: '#2a2520', transparent: true, opacity: 0.55, depthTest: false });
  const shaftGeo = new THREE.PlaneGeometry(1, 0.2).translate(0.5, 0, 0);
  const headShape = new THREE.Shape();
  headShape.moveTo(0, -0.34); headShape.lineTo(0.55, 0); headShape.lineTo(0, 0.34); headShape.lineTo(0, -0.34);
  const aShaft = flat(shaftGeo, arrowMat);
  const aHead = flat(new THREE.ShapeGeometry(headShape), arrowMat);
  // moving chevrons on the shaft show the direction of the shot
  const chevShape = new THREE.Shape();
  chevShape.moveTo(-0.08, -0.12); chevShape.lineTo(0.04, 0); chevShape.lineTo(-0.08, 0.12);
  chevShape.lineTo(-0.03, 0.12); chevShape.lineTo(0.09, 0); chevShape.lineTo(-0.03, -0.12); chevShape.lineTo(-0.08, -0.12);
  const chevMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, toneMapped: false });
  const chevrons = [0, 1, 2, 3].map(() => flat(new THREE.ShapeGeometry(chevShape), chevMat));
  const band = flat(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), bandMat);
  const handle = flat(new THREE.RingGeometry(0.16, 0.24, 40), new THREE.MeshBasicMaterial({ color: '#2a2520', transparent: true, opacity: 0.75, depthTest: false }));
  const handleDot = flat(new THREE.CircleGeometry(0.07, 24), new THREE.MeshBasicMaterial({ color: '#2a2520', transparent: true, opacity: 0.75, depthTest: false }));
  const pathDots = Array.from({ length: 7 }, () => flat(new THREE.CircleGeometry(0.05, 16), new THREE.MeshBasicMaterial({ color: '#2a2520', transparent: true, depthTest: false })));
  sling.add(aShaft, aHead, band, handle, handleDot, ...chevrons, ...pathDots);
  const weak = new THREE.Color('#f3c48a'), strong = new THREE.Color('#e8590c');
  let pullOffset = 0;

  const updateSling = (time: number) => {
    const active = (mobile || selected?.ball) && aimStart;
    sling.visible = !!active;
    if (!active || !selected) { pullOffset = 0; return; }
    const pw = aim.power;
    const ball0 = selected.mesh.position;
    const dir = aimDir.clone();
    const ang = -Math.atan2(dir.z, dir.x);
    const y = 0.02;
    // the ball is pulled back a little into the band
    pullOffset = pw * 0.28;
    // band: from the ball back to the handle under the cursor
    const back = new THREE.Vector3(pointer.x, y, pointer.z);
    const bx = ball0.x - dir.x * pullOffset, bz = ball0.z - dir.z * pullOffset;
    const bl = Math.hypot(back.x - bx, back.z - bz);
    band.position.set(bx, y, bz);
    band.rotation.z = -Math.atan2(back.z - bz, back.x - bx);
    band.scale.set(bl, 0.16 - pw * 0.08, 1);
    handle.position.copy(back);
    handleDot.position.copy(back);
    // arrow in front of the ball, longer and warmer with more power
    const len = 0.5 + pw * 3;
    const start = new THREE.Vector3(ball0.x + dir.x * 0.55, y, ball0.z + dir.z * 0.55);
    aShaft.position.copy(start); aShaft.rotation.z = ang; aShaft.scale.x = len;
    aHead.position.set(start.x + dir.x * len, y, start.z + dir.z * len); aHead.rotation.z = ang;
    const c = weak.clone().lerp(strong, pw);
    arrowMat.color.copy(c);
    chevMat.color.set('#ffffff');
    chevrons.forEach((ch, i) => {
      const t = ((time * 1.4 + i / chevrons.length) % 1) * len;
      ch.visible = pw > 0.08 && t < len - 0.1;
      ch.position.set(start.x + dir.x * t, y + 0.001, start.z + dir.z * t);
      ch.rotation.z = ang;
    });
    // dotted path beyond the arrow: roughly where the ball will roll
    pathDots.forEach((d, i) => {
      const dist = len + 0.55 + i * (0.35 + pw * 0.35);
      d.visible = pw > 0.1;
      d.position.set(start.x + dir.x * dist, y, start.z + dir.z * dist);
      (d.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - i / pathDots.length);
    });
    const kraft = `Kraft ${Math.round(pw * 100)} %`;
    if (selected.service) {
      opts.label.querySelector('[data-title]')!.textContent = selected.service.cube.replace(/\u00ad/g, '');
      opts.label.querySelector('[data-sub]')!.textContent = pw < 0.08 ? 'Zurückziehen zum Zielen' : `${kraft} · Loslassen`;
    } else {
      opts.label.querySelector('[data-title]')!.textContent = kraft;
      opts.label.querySelector('[data-sub]')!.textContent = pw < 0.08 ? 'Weiter zurückziehen' : 'Loslassen zum Werfen';
    }
    opts.label.classList.add('is-on');
  };

  const showLabel = (b: Body | null) => {
    if (b?.ball && !mobile) {
      opts.label.querySelector('[data-title]')!.textContent = 'Ball';
      opts.label.querySelector('[data-sub]')!.textContent = 'Anklicken, nach hinten ziehen, loslassen';
      opts.label.classList.add('is-on');
      return;
    }
    if (!b?.service) { opts.label.classList.remove('is-on'); return; }
    opts.label.querySelector('[data-title]')!.textContent = b.service.cube.replace(/­/g, '');
    opts.label.querySelector('[data-sub]')!.textContent = b.service.kurz;
    opts.label.classList.add('is-on');
  };
  const placeLabel = () => {
    const b = selected ?? grabbed ?? hovered;
    if (!b?.service && !b?.ball && !(mobile && b && b === selected)) return;
    const r = renderer.domElement.getBoundingClientRect();
    if (b.ball || !b.service) {
      // below the ball, so it never covers the aiming arrow
      const q = b.mesh.position.clone().project(camera);
      opts.label.style.transform = `translate(${(q.x * 0.5 + 0.5) * r.width}px, ${(-q.y * 0.5 + 0.5) * r.height + 46}px) translate(-50%, 0)`;
      return;
    }
    const p = b.mesh.position.clone().add(new THREE.Vector3(0, S * 1.1, 0)).project(camera);
    opts.label.style.transform = `translate(${(p.x * 0.5 + 0.5) * r.width}px, ${(-p.y * 0.5 + 0.5) * r.height}px) translate(-50%, -100%)`;
  };

  const el = renderer.domElement;
  el.style.touchAction = 'none';


  el.addEventListener('pointerdown', (e) => {
    if (introStage !== 'done') { introPointer('down', e); return; }
    if (locked) return;
    setNdc(e);
    const b = pick();
    if (!b) { selected = null; showLabel(null); return; }
    el.setPointerCapture(e.pointerId);
    if (mobile || b.ball) {
      selected = b;
      aimStart = { x: e.clientX, y: e.clientY };
      raycaster.ray.intersectPlane(floorPlane, aimFrom);
      pointer.copy(aimFrom);
      aimDir.set(0, 0, -1);
      aim = { dx: 0, dy: 0, power: 0 };
      b.rb.wakeUp();
      gsap.to(b.mesh.scale, { x: 1.08, y: 1.08, z: 1.08, duration: 0.2 });
      showLabel(b);
    } else {
      grabbed = b;
      b.rb.wakeUp();
      b.col.setSensor(true); // carried cubes pass through others instead of knocking piles over
      hoverY = Math.max(b.mesh.position.y, 1.2);
      grabPlane.constant = -hoverY;
      raycaster.ray.intersectPlane(grabPlane, pointer);
      showLabel(b);
      el.style.cursor = 'grabbing';
    }
  });

  el.addEventListener('pointermove', (e) => {
    if (introStage !== 'done') { introPointer('move', e); return; }
    setNdc(e);
    lastMove = performance.now();
    if (aimStart && selected) {
      aim.dx = e.clientX - aimStart.x;
      aim.dy = e.clientY - aimStart.y;
      if (mobile) {
        aim.power = THREE.MathUtils.clamp(aim.dy / 180, 0, 1);
        // same slingshot visuals as the desktop ball: handle under the finger, arrow along the shot
        raycaster.ray.intersectPlane(floorPlane, pointer);
        const v = launchVelocity();
        aimDir.set(v.x, 0, v.z).normalize();
      }
      else {
        // slingshot: pull back on the floor, the ball flies the opposite way
        raycaster.ray.intersectPlane(floorPlane, pointer);
        aimDir.subVectors(aimFrom, pointer).setY(0);
        aim.power = THREE.MathUtils.clamp(aimDir.length() / 3.5, 0, 1);
        aimDir.normalize();
      }
      return;
    }
    if (mobile) return;
    if (grabbed) {
      // follow the cursor on a plane at the current carry height, so the cube stays under the cursor
      grabPlane.constant = -hoverY;
      raycaster.ray.intersectPlane(grabPlane, pointer);
      return;
    }
    raycaster.ray.intersectPlane(floorPlane, pointer);
    const b = pick();
    if (b !== hovered) { hovered = b; showLabel(b); el.style.cursor = b ? 'grab' : 'default'; }
  });

  const release = () => {
    if (selected && aimStart) {
      gsap.to(selected.mesh.scale, { x: 1, y: 1, z: 1, duration: 0.2 });
      if (aim.power > 0.08) {
        const v = launchVelocity();
        selected.rb.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
        selected.rb.setAngvel({ x: -3 - aim.power * 4, y: (Math.random() - 0.5) * 2, z: 0 }, true);
        if (mobile) inFlight = { body: selected, at: performance.now() };
        selected = null;
        showLabel(null);
      }
      aimStart = null;
      aim.power = 0;
    }
    if (grabbed) {
      grabbed.col.setSensor(false);
      // a calm release sets the cube down gently, so it can be stacked
      if (snapTo && marker.visible) {
        // place it precisely on top of the pile, aligned with the cube below
        const sp = snapTo.mesh.position;
        const yaw = new THREE.Euler().setFromQuaternion(snapTo.mesh.quaternion, 'YXZ').y;
        grabbed.rb.setTranslation({ x: sp.x, y: sp.y + S + 0.03, z: sp.z }, true);
        grabbed.rb.setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), true);
        grabbed.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        grabbed.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
        // the cube below gets settled too, so the tower does not wobble
        snapTo.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
        snapTo.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } else if (performance.now() - lastMove > 90) {
        grabbed.rb.setLinvel({ x: 0, y: -0.5, z: 0 }, true);
        grabbed.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } else {
        // a throw: keep the direction but cap the speed, heavy cubes don't fly far
        const v = grabbed.rb.linvel();
        const sp = Math.hypot(v.x, v.y, v.z), max = 6;
        if (sp > max) grabbed.rb.setLinvel({ x: (v.x / sp) * max, y: (v.y / sp) * max, z: (v.z / sp) * max }, true);
      }
      grabbed = null;
      snapTo = null;
      marker.visible = false;
      el.style.cursor = 'grab';
      if (!hovered) showLabel(null);
    }
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', () => { if (!grabbed && !aimStart) { hovered = null; showLabel(null); } });

  // ---------- easter egg: 3 cubes stacked → ball ----------
  let ball: Body | null = null;
  let restTimer = 0;
  const spawnBall = () => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 40, 28), new THREE.MeshPhysicalMaterial({ color: opts.accent, roughness: 0.22, clearcoat: 1 }));
    mesh.castShadow = true;
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.6, 0).setCcdEnabled(true).setLinearDamping(0.05));
    const col = world.createCollider(RAPIER.ColliderDesc.ball(0.42).setDensity(7).setRestitution(0.35).setFriction(0.6).setCollisionGroups(G_BALL), rb);
    rb.setLinvel({ x: -1.2, y: 7, z: 1.4 }, true);
    ball = { mesh, rb, col, ball: true, blob: addBlob(1.4) };
    mesh.userData.body = ball;
    scene.add(mesh);
    bodies.push(ball);
    gsap.fromTo(holeLight, { intensity: 12 }, { intensity: 2.2, duration: 1.2 });
    toast('Turm erkannt! Ball anklicken, zurückziehen und loslassen.', 4200);
  };
  const checkStack = (dt: number) => {
    if (mobile || ball) return;
    const tall = bodies.some((b) => {
      if (b.ball || b === grabbed || b.mesh.position.y < S * 2.25) return false;
      const v = b.rb.linvel();
      return Math.hypot(v.x, v.y, v.z) < 0.06;
    });
    restTimer = tall ? restTimer + dt : 0;
    if (restTimer > 1) spawnBall();
  };

  // ---------- toast ----------
  let toastTimer = 0;
  function toast(text: string, ms = 2600, action?: { label: string; run: () => void }) {
    opts.toast.querySelector('[data-text]')!.textContent = text;
    const btn = opts.toast.querySelector('button')!;
    btn.hidden = !action;
    btn.textContent = action?.label ?? '';
    btn.onclick = () => action?.run();
    opts.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => opts.toast.classList.remove('is-on'), ms);
  }

  // ---------- hit / respawn ----------
  const respawn = (b: Body, i = 0) => {
    const p = spawnPos(i);
    b.rb.setTranslation({ x: p.x, y: p.y + 3, z: p.z }, true);
    b.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.rb.setAngvel({ x: Math.random() * 3, y: Math.random() * 3, z: 0 }, true);
  };
  const hit = (b: Body) => {
    if (locked || !b.service) return;
    locked = true;
    showLabel(null);
    const look = holeCenter.clone();
    gsap.to(holeLight, { intensity: 14, duration: 0.5 });
    gsap.timeline({ onComplete: () => opts.onHit(b.service!.slug) }).to(camera.position, {
      x: holeCenter.x, y: mobile ? holeCenter.y : 2.2, z: mobile ? holeCenter.z + 1.4 : 0.6,
      duration: 0.9, ease: 'power3.in',
      onUpdate: () => camera.lookAt(mobile ? look.clone().setZ(WALL_Z - 3) : look.clone().setY(-3)),
    });
  };
  // plain cubes thrown into the hole are gone until "Alle Würfel zurückholen"
  const lose = (b: Body, flash = true) => {
    b.lost = true;
    b.rb.setEnabled(false);
    b.mesh.visible = false;
    b.blob.visible = false;
    if (hovered === b) hovered = null;
    if (flash) gsap.fromTo(holeLight, { intensity: 6 }, { intensity: mobile ? 1.6 : 2.2, duration: 0.6 });
    opts.onLostChange?.(bodies.filter((x) => x.lost).length);
  };
  const recall = () => {
    bodies.filter((b) => b.lost).forEach((b, i) => {
      const p = spawnPos(i);
      b.rb.setTranslation({ x: p.x, y: 6 + i * 0.9, z: p.z }, true);
      b.rb.setLinvel({ x: 0, y: -2, z: 0 }, true);
      b.rb.setAngvel({ x: Math.random() * 4, y: Math.random() * 4, z: Math.random() * 2 }, true);
      b.rb.setEnabled(true);
      b.mesh.visible = true;
      b.lost = false;
    });
    opts.onLostChange?.(0);
  };
  const fellIn = (p: { x: number; y: number; z: number }) => (!mobile && p.y < -0.7) || (mobile && p.z < WALL_Z - 0.7);

  /** Opens the floor hole once every cube has landed and none lies on top of it. */
  const tryOpenHole = () => {
    if (holeOpen) return;
    const age = performance.now() - startedAt;
    if (age < 1500) return;
    const calm = bodies.every((b) => b.lost || b === grabbed || Math.hypot(b.rb.linvel().x, b.rb.linvel().y, b.rb.linvel().z) < 0.08);
    if (!calm && age < 6000) return;
    const lim = HOLE / 2 + S / 2;
    const onTop = bodies.filter((b) => !b.lost && b !== grabbed && Math.abs(b.mesh.position.x) < lim && Math.abs(b.mesh.position.z) < lim);
    // nudge anything lying on the lid away from it first
    if (onTop.length) {
      onTop.forEach((b) => {
        const dir = new THREE.Vector3(b.mesh.position.x, 0, b.mesh.position.z).normalize();
        if (!dir.lengthSq()) dir.set(1, 0, 0);
        b.rb.applyImpulse({ x: dir.x * 4, y: 2.5, z: dir.z * 4 }, true);
      });
      return;
    }
    holeOpen = true;
    if (startLid) world.removeRigidBody(startLid);
    if (holeCover) gsap.to(holeCover.scale, { x: 0.001, y: 0.001, duration: 0.7, ease: 'power3.in', onComplete: () => { holeCover!.visible = false; } });
    if (holeRim) { holeRim.visible = true; gsap.fromTo(holeRim.scale, { x: 0.4, y: 0.4, z: 1 }, { x: 1, y: 1, z: 1, duration: 0.9, ease: 'back.out(1.7)' }); }
    gsap.fromTo(holeLight, { intensity: 0 }, { intensity: 2.2, duration: 1.2, delay: 0.3 });
  };

  // ---------- ball hits: plain cubes explode ----------
  // splinter pool: irregular convex chunks and long thin wood splinters (built once, reused)
  const withUv = (g: THREE.BufferGeometry) => {
    const pos = g.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) { uv[i * 2] = (pos.getX(i) + pos.getZ(i)) * 1.2 + 0.5; uv[i * 2 + 1] = pos.getY(i) * 1.2 + 0.5; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return g;
  };
  /**
   * Voronoi fracture of one cube: the cells fill the cube exactly (same total volume).
   * The metric is squashed along Y, so the cells become long splinters along the wood grain.
   */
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
        const n = new THREE.Vector3(2 * (b.x - a.x), 2 * k2 * (b.y - a.y), 2 * (b.z - a.z));
        planes.push([n, q(b) - q(a)]);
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
  // a few ready-made fracture patterns, chosen at random per explosion
  const patterns = [fracture(14, 0.35), fracture(18, 0.3), fracture(12, 0.4)];
  const debris: { m: THREE.Mesh; v: THREE.Vector3; r: THREE.Vector3; life: number; half: number }[] = [];
  const explode = (b: Body, hitDir?: THREE.Vector3) => {
    const c = b.mesh.position.clone();
    const impact = hitDir ?? (ball ? new THREE.Vector3().subVectors(c, ball.mesh.position).setY(0).normalize() : new THREE.Vector3());
    const pattern = patterns[Math.floor(Math.random() * patterns.length)];
    for (const cell of pattern) {
      const m = new THREE.Mesh(cell.geo, b.mesh.material as THREE.Material);
      m.castShadow = true;
      m.position.copy(c).add(cell.center.clone().applyQuaternion(b.mesh.quaternion));
      m.quaternion.copy(b.mesh.quaternion);
      scene.add(m);
      // pieces fly away from the centre and along the ball's direction
      const out = cell.center.clone().applyQuaternion(b.mesh.quaternion).normalize();
      const v = out.multiplyScalar(1.5 + Math.random() * 2).addScaledVector(impact, 1.2 + Math.random() * 1.8).add(new THREE.Vector3(0, 1.8 + Math.random() * 1.8, 0));
      debris.push({ m, v, r: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12), life: 2.6 + Math.random() * 1.2, half: cell.geo.boundingSphere!.radius * 0.45 });
    }
    lose(b, false);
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
  const checkBallHits = () => {
    if (!ball || ball.lost) return;
    const v = ball.rb.linvel();
    if (Math.hypot(v.x, v.y, v.z) < 3.5) return;
    for (const b of bodies) {
      if (b === ball || b.lost || b.service) continue;
      if (b.mesh.position.distanceTo(ball.mesh.position) < 0.42 + S * 0.62) explode(b);
    }
  };

  // ---------- loop ----------
  const clock = new THREE.Clock();
  let running = true;
  let acc = 0;
  const tmpQ = new THREE.Quaternion();
  const yawQ = new THREE.Quaternion();
  const loop = () => {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.1);
    const time = clock.elapsedTime;

    if (introStage !== 'done') {
      acc = Math.min(acc + dt, 0.1);
      world.timestep = 1 / 60;
      while (acc >= 1 / 60) { world.step(); acc -= 1 / 60; }
      updateIntro(time, dt);
      renderer.render(scene, camera);
      requestAnimationFrame(loop);
      return;
    }

    if (grabbed) {
      // 1) whatever cube the cursor points at (as seen on screen) wins – its pile becomes the target
      const others = bodies.filter((b) => b !== grabbed && !b.lost && !b.ball).map((b) => b.mesh);
      const rayHit = raycaster.intersectObjects(others, false)[0];
      let support: Body | null = null;
      if (rayHit) support = (rayHit.object.userData.body as Body);
      // 2) otherwise keep a support we already snapped to until the pointer clearly leaves it
      else if (snapTo && Math.hypot(snapTo.mesh.position.x - pointer.x, snapTo.mesh.position.z - pointer.z) < S * 1.8) support = snapTo;
      // 3) otherwise anything close to the pointer on the floor
      else support = findSupport(pointer.x, pointer.z, grabbed).best;
      // climb to the top cube of that pile
      if (support) {
        let climbed = true;
        while (climbed) {
          climbed = false;
          for (const b of bodies) {
            if (b === grabbed || b === support || b.lost || b.ball) continue;
            const d = Math.hypot(b.mesh.position.x - support.mesh.position.x, b.mesh.position.z - support.mesh.position.z);
            if (d < S * 0.7 && b.mesh.position.y > support.mesh.position.y + S * 0.5) { support = b; climbed = true; }
          }
        }
      }
      const snap = !!support && (rayHit !== undefined || Math.hypot(support.mesh.position.x - pointer.x, support.mesh.position.z - pointer.z) < S * 1.2);
      snapTo = snap ? support : null;
      const top = support ? support.mesh.position.y + S / 2 : 0;
      // carry height: above the highest cube nearby, so the cube never scrapes over a pile
      let nearTop = 0;
      for (const b of bodies) {
        if (b === grabbed || b.lost || b.ball) continue;
        if (Math.hypot(b.mesh.position.x - target.x, b.mesh.position.z - target.z) < S * 1.8) nearTop = Math.max(nearTop, b.mesh.position.y + S / 2);
      }
      hoverY += (Math.max(top, nearTop) + S / 2 + 0.12 - hoverY) * 0.25;
      hoverY = Math.max(hoverY, 1.2);
      target.set(pointer.x, hoverY, pointer.z);
      const best = snapTo;
      if (snap && best) {
        // magnet: centre exactly over the top cube of the pile
        target.x = best.mesh.position.x;
        target.z = best.mesh.position.z;
        marker.visible = true;
        marker.position.set(best.mesh.position.x, top + 0.01, best.mesh.position.z);
        marker.rotation.z = new THREE.Euler().setFromQuaternion(best.mesh.quaternion, 'YXZ').y;
      } else marker.visible = false;
      const p = grabbed.rb.translation();
      grabbed.rb.setLinvel({ x: (target.x - p.x) * 9, y: (target.y - p.y) * 9, z: (target.z - p.z) * 9 }, true);
      const r = grabbed.rb.rotation();
      tmpQ.set(r.x, r.y, r.z, r.w);
      const yaw = snap && best
        ? new THREE.Euler().setFromQuaternion(best.mesh.quaternion, 'YXZ').y
        : Math.round(new THREE.Euler().setFromQuaternion(tmpQ, 'YXZ').y / (Math.PI / 2)) * (Math.PI / 2);
      yawQ.setFromEuler(new THREE.Euler(0, yaw, 0));
      tmpQ.slerp(yawQ, 0.2);
      grabbed.rb.setRotation(tmpQ, true);
      grabbed.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    if (mobile && inFlight && !inFlight.body.service) {
      // plain cubes break when they hit the wall (anywhere but the hole)
      const b = inFlight.body;
      const p = b.rb.translation();
      const inHole = Math.abs(p.x) < WALL_HOLE / 2 && Math.abs(p.y - WALL_HOLE_Y) < WALL_HOLE / 2;
      if (p.z < WALL_Z + S * 0.62 && !inHole) { explode(b, new THREE.Vector3(0, 0, 1.4)); inFlight = null; }
    }
    if (mobile && inFlight) {
      const b = inFlight.body;
      const p = b.rb.translation();
      const d = new THREE.Vector3(p.x, p.y, p.z).distanceTo(holeCenter);
      const radius = 1.4 + misses * 0.5;
      if (d < radius && p.z > WALL_Z - 0.2) {
        const v = b.rb.linvel();
        const pull = 0.12 + misses * 0.06;
        b.rb.setLinvel({ x: v.x + (holeCenter.x - p.x) * pull * 10, y: v.y + (holeCenter.y - p.y) * pull * 10, z: Math.min(v.z, -4) }, true);
        const r = b.rb.rotation();
        tmpQ.set(r.x, r.y, r.z, r.w).slerp(new THREE.Quaternion(), 0.25);
        b.rb.setRotation(tmpQ, true);
        b.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      if (performance.now() - inFlight.at > 3200 && !locked) {
        misses++;
        inFlight = null;
        toast(misses > 1 ? 'Knapp daneben – die Zielhilfe wird stärker.' : 'Knapp daneben – noch ein Versuch?', 3000,
          b.service ? { label: 'Direkt öffnen', run: () => opts.onHit(b.service!.slug) } : undefined);
      }
    }

    acc = Math.min(acc + dt, 0.1);
    world.timestep = 1 / 60;
    while (acc >= 1 / 60) { world.step(); acc -= 1 / 60; }

    for (const [i, b] of bodies.entries()) {
      if (b.lost) continue;
      const p = b.rb.translation();
      const r = b.rb.rotation();
      b.mesh.position.set(p.x, p.y, p.z);
      b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      // contact shadow: darker and tighter close to the floor
      const hgt = Math.max(0, p.y - (b.ball ? 0.42 : S / 2));
      const overHole = !mobile && Math.abs(p.x) < HOLE / 2 && Math.abs(p.z) < HOLE / 2;
      b.blob.visible = p.y > -0.2 && !overHole;
      b.blob.position.set(p.x + 0.12, 0.003, p.z + 0.1);
      b.blob.scale.setScalar((b.ball ? 1.3 : S * 2.1) * (1 + hgt * 0.5));
      b.blob.material.opacity = Math.max(0, 1 - hgt * 0.6);
      if (fellIn(p)) {
        if (b.service) hit(b);
        else if (b.ball) { b.rb.setTranslation({ x: 0, y: 1, z: 0 }, true); b.rb.setLinvel({ x: -1, y: 5, z: 1.5 }, true); }
        else lose(b);
        if (inFlight?.body === b) inFlight = null;
      }
      if (p.y < -10) respawn(b, i);
      if (b.glow) {
        const d = b.mesh.position.distanceTo(holeCenter);
        const pulse = 0.85 + Math.sin(time * 2.6 + i) * 0.15;
        b.glow.color.copy(GLOW).multiplyScalar((1.9 + THREE.MathUtils.clamp(2.4 - d * 0.5, 0, 1.8)) * pulse);
      }
    }
    rimMat.color.copy(RIM).multiplyScalar(1.7 + Math.sin(time * 2.2) * 0.35);
    checkStack(dt);
    tryOpenHole();
    updateArrow();
    updateSling(time);
    if ((mobile || selected?.ball) && selected && aimStart) {
      // hold the ball still while aiming
      selected.rb.setLinvel({ x: 0, y: Math.min(0, selected.rb.linvel().y), z: 0 }, true);
      selected.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    if (pullOffset && selected) selected.mesh.position.addScaledVector(aimDir, -pullOffset);
    placeLabel();
    updateDebris(dt);
    checkBallHits();
    composer.render();
    requestAnimationFrame(loop);
  };

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    rayCam.aspect = w / h;
    rayCam.updateProjectionMatrix();
    rayCam.updateMatrixWorld();
    buildViewWalls();
  };
  new ResizeObserver(resize).observe(container);
  resize();

  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !running) { running = true; clock.getDelta(); loop(); }
    else if (!entry.isIntersecting) running = false;
  }).observe(container);
  loop();

  // test hook (only with ?debug): screen positions of all cubes
  if (location.search.includes('debug')) {
    (window as unknown as { __ad3d: unknown }).__ad3d = {
      spawnBall: () => { if (!ball) spawnBall(); },
      logoView: (dir: [number, number, number]) => { introStage = 'breaking'; logo?.mesh.quaternion.identity(); camera.position.copy(logoC).add(new THREE.Vector3(...dir).setLength(6)); camera.lookAt(logoC); },
      intro: () => {
        const v = logoC.clone().project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { stage: introStage, x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, voxels: voxels.length };
      },
      explodeOne: () => { const b = bodies.find((x) => !x.service && !x.ball && !x.lost); if (b) explode(b); },
      state: () => ({ hoverY, snapY: snapTo?.mesh.position.y ?? null, grabbedY: grabbed?.mesh.position.y ?? null, hit: raycaster.intersectObjects(bodies.filter((b) => b !== grabbed && !b.lost && !b.ball).map((b) => b.mesh), false).map((h) => +h.object.position.y.toFixed(2)) }),
      cubes: () => bodies.filter((b) => !b.lost).map((b) => {
        const v = b.mesh.position.clone().project(camera);
        const r = renderer.domElement.getBoundingClientRect();
        return { service: !!b.service, ball: !!b.ball, y: +b.mesh.position.y.toFixed(2), sx: r.left + (v.x * 0.5 + 0.5) * r.width, sy: r.top + (-v.y * 0.5 + 0.5) * r.height };
      }),
    };
  }

  return {
    mode: mobile ? 'mobile' as const : 'desktop' as const,
    setMaterial(key: string, accent?: string) {
      const next = makeMaterial(key);
      const nextService = serviceMaterial(next);
      const sorted = [...bodies].filter((b) => !b.ball).sort((a, b) => a.mesh.position.x - b.mesh.position.x);
      sorted.forEach((b, i) => {
        gsap.timeline({ delay: i * 0.03 })
          .to(b.mesh.scale, { x: 0.86, y: 0.86, z: 0.86, duration: 0.12 })
          .add(() => { b.mesh.material = b.service ? nextService : next; })
          .to(b.mesh.scale, { x: 1, y: 1, z: 1, duration: 0.35, ease: 'back.out(3)' });
        b.rb.wakeUp();
        b.rb.applyImpulse({ x: 0, y: 1.6, z: 0 }, true);
      });
      material = next; serviceMat = nextService;
      if (accent) opts.accent = accent;
    },
    setFloor(color: string) {
      floorMat.color.set(color);
      wallMat.color.set(color).multiplyScalar(0.93);
      (scene.background as THREE.Color).set(color);
    },
    reset() { bodies.forEach((b, i) => (b.ball ? null : respawn(b, i))); },
    beginHammer,
    skipIntro() {
      if (introStage === 'done') return;
      gsap.killTweensOf(camera.position);
      hammer.root.visible = false;
      if (logo) scene.remove(logo.mesh);
      voxels.forEach((v) => world.removeRigidBody(v.rb));
      voxels.length = 0;
      if (voxelMesh) scene.remove(voxelMesh);
      el.style.cursor = '';
      camera.position.copy(gamePos);
      camera.quaternion.copy(gameQuat);
      startGame();
    },
    recall,
  };
}
