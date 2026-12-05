import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { gsap } from 'gsap';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { makeMaterial } from './materials';

export interface SceneService { slug: string; cube: string; kurz: string }
export interface SceneOptions {
  container: HTMLElement;
  label: HTMLElement;          // floating glass label
  toast: HTMLElement;          // miss / bonus messages
  services: SceneService[];
  material: string;
  accent: string;
  floor: string;
  onHit: (slug: string) => void;
  onModeChange?: (mode: 'desktop' | 'mobile') => void;
}

const S = 0.8;                 // cube edge
const HOLE = 1.35;             // floor hole edge (desktop)
const WALL_Z = -4.2;           // wall position (mobile)
const WALL_HOLE = 1.15;        // wall hole edge (mobile)
const WALL_HOLE_Y = 2.3;
const PLAIN_CUBES_DESKTOP = 12;
const PLAIN_CUBES_MOBILE = 5;

interface Body {
  mesh: THREE.Mesh;
  rb: RAPIER.RigidBody;
  service?: SceneService;
  edges?: LineSegments2;
  ball?: boolean;
}

export async function createCubeScene(opts: SceneOptions) {
  await RAPIER.init();
  const { container } = opts;
  const mobile = matchMedia('(pointer: coarse)').matches || container.clientWidth < 760;
  opts.onModeChange?.(mobile ? 'mobile' : 'desktop');

  // ---------- renderer / scene ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;

  const camera = new THREE.PerspectiveCamera(mobile ? 42 : 34, 1, 0.1, 100);
  if (mobile) { camera.position.set(0, 5.4, 11.5); camera.lookAt(0, 1.5, -1.4); }
  else { camera.position.set(-3.2, 9.6, 12.2); camera.lookAt(-3.2, 0, -0.4); }

  scene.add(new THREE.HemisphereLight('#ffffff', '#d9d2c5', 0.9));
  const sun = new THREE.DirectionalLight('#fff6ea', 2.2);
  sun.position.set(4, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -10; sun.shadow.camera.right = 10;
  sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -10;
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // ---------- physics world ----------
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const fixed = (x: number, y: number, z: number, hx: number, hy: number, hz: number) => {
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.8), rb);
  };

  const floorMat = new THREE.MeshStandardMaterial({ color: opts.floor, roughness: 0.95 });
  const wallMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(opts.floor).multiplyScalar(0.93), roughness: 0.95 });
  const rimMat = new THREE.MeshBasicMaterial({ color: opts.accent, transparent: true, opacity: 0.85 });
  /** Flat square frame used as glowing rim around a hole. */
  const rimFrame = (size: number, width: number) => {
    const sh = new THREE.Shape();
    const o = size / 2 + width, i = size / 2;
    sh.moveTo(-o, -o); sh.lineTo(o, -o); sh.lineTo(o, o); sh.lineTo(-o, o);
    const hp = new THREE.Path(); hp.moveTo(-i, -i); hp.lineTo(-i, i); hp.lineTo(i, i); hp.lineTo(i, -i);
    sh.holes.push(hp);
    return new THREE.Mesh(new THREE.ShapeGeometry(sh), rimMat);
  };
  const holeCenter = new THREE.Vector3();
  const F = 30; // half floor size

  if (!mobile) {
    // floor with a square hole in the middle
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
    // shaft
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(HOLE, 4, HOLE), new THREE.MeshStandardMaterial({ color: '#141414', roughness: 1, side: THREE.BackSide }));
    shaft.position.y = -2.001;
    scene.add(shaft);
    const rim = rimFrame(HOLE, 0.05);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.004;
    scene.add(rim);
    holeCenter.set(0, 0, 0);
    // physics floor: four slabs around the hole
    const w = (F - h) / 2;
    fixed(0, -0.5, h + w, F, 0.5, w);
    fixed(0, -0.5, -(h + w), F, 0.5, w);
    fixed(h + w, -0.5, 0, w, 0.5, h);
    fixed(-(h + w), -0.5, 0, w, 0.5, h);
    // invisible boundary so cubes stay in view
    fixed(0, 3, -5.5, 14, 3, 0.2); fixed(0, 3, 5, 14, 3, 0.2);
    fixed(-6.5, 3, 0, 0.2, 3, 8); fixed(8.2, 3, 0, 0.2, 3, 8);
  } else {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(F * 2, F * 2), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    fixed(0, -0.5, 0, F, 0.5, F);
    // wall with a square hole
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
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(WALL_HOLE, WALL_HOLE, 4), new THREE.MeshStandardMaterial({ color: '#141414', roughness: 1, side: THREE.BackSide }));
    tunnel.position.set(0, WALL_HOLE_Y, WALL_Z - 2.001);
    scene.add(tunnel);
    const rim = rimFrame(WALL_HOLE, 0.05);
    rim.position.set(0, WALL_HOLE_Y, WALL_Z + 0.004);
    scene.add(rim);
    holeCenter.set(0, WALL_HOLE_Y, WALL_Z);
    // physics wall around the hole
    const t = 0.15;
    fixed(0, (WALL_HOLE_Y - h) / 2, WALL_Z - t, F, (WALL_HOLE_Y - h) / 2, t);            // below
    fixed(0, WALL_HOLE_Y + h + 4, WALL_Z - t, F, 4, t);                                    // above
    fixed(-(h + F / 2), WALL_HOLE_Y, WALL_Z - t, F / 2, h, t);                              // left
    fixed(h + F / 2, WALL_HOLE_Y, WALL_Z - t, F / 2, h, t);                                 // right
    fixed(-2.7, 3, 0, 0.2, 6, 8); fixed(2.7, 3, 0, 0.2, 6, 8); fixed(0, 3, 3.2, 6, 6, 0.2);
  }

  // ---------- cubes ----------
  const bodies: Body[] = [];
  const cubeGeo = new THREE.BoxGeometry(S, S, S, 1, 1, 1);
  const edgeGeo = new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(cubeGeo));
  const GLOW = '#ffb347';
  const glowMats: LineMaterial[] = [];
  let material = makeMaterial(opts.material);

  const spawnPos = (i: number) => {
    if (mobile) return new THREE.Vector3((Math.random() - 0.5) * 4, 2 + i * 0.6, -1.4 + Math.random() * 3.6);
    let p: THREE.Vector3;
    do { p = new THREE.Vector3(-4 + Math.random() * 10.5, 2.5 + i * 0.45, -3.6 + Math.random() * 7.4); }
    while (Math.abs(p.x) < 1.6 && Math.abs(p.z) < 1.6);
    return p;
  };

  const addCube = (i: number, service?: SceneService) => {
    const mesh = new THREE.Mesh(cubeGeo, material);
    mesh.castShadow = mesh.receiveShadow = true;
    const p = spawnPos(i);
    const rb = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
        .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3)))
        .setLinearDamping(0.15).setAngularDamping(0.3).setCcdEnabled(true),
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(S / 2, S / 2, S / 2).setFriction(0.7).setRestitution(0.15).setDensity(1.2), rb);
    const b: Body = { mesh, rb, service };
    if (service) {
      const lm = new LineMaterial({ color: GLOW, linewidth: 3, transparent: true, opacity: 0.95 });
      glowMats.push(lm);
      const edges = new LineSegments2(edgeGeo, lm);
      edges.scale.setScalar(1.006);
      mesh.add(edges);
      b.edges = edges;
    }
    mesh.userData.body = b;
    scene.add(mesh);
    bodies.push(b);
  };

  opts.services.forEach((s, i) => addCube(i, s));
  for (let i = 0; i < (mobile ? PLAIN_CUBES_MOBILE : PLAIN_CUBES_DESKTOP); i++) addCube(i + opts.services.length);

  // ---------- interaction ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const grabPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.4);
  const target = new THREE.Vector3();
  let grabbed: Body | null = null;
  let hovered: Body | null = null;
  let selected: Body | null = null;   // mobile: chosen cube
  let aimStart: { x: number; y: number } | null = null;
  let aim = { dx: 0, dy: 0, power: 0 };
  let inFlight: { body: Body; at: number } | null = null;
  let misses = 0;
  let locked = false;

  const setNdc = (e: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  };
  const pick = () => {
    const hit = raycaster.intersectObjects(bodies.map((b) => b.mesh), false)[0];
    return hit ? (hit.object.userData.body as Body) : null;
  };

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
    return new THREE.Vector3(THREE.MathUtils.clamp(-aim.dx / 90, -4, 4), 3.4 + p * 3.2, -(4 + p * 10));
  };

  const updateArrow = () => {
    if (!selected || !aimStart) { arrow.visible = false; guideDots.forEach((d) => (d.visible = false)); return; }
    const pos = selected.mesh.position;
    const v = launchVelocity();
    const dir = v.clone().normalize();
    const len = 0.6 + aim.power * 1.8;
    arrow.visible = aim.power > 0.03;
    arrow.position.copy(pos).addScaledVector(dir, S * 0.6);
    arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    arrowShaft.scale.y = len; arrowShaft.position.y = len / 2;
    arrowHead.position.y = len + 0.15;
    shaftMat.color.set(opts.accent).lerp(new THREE.Color('#ffffff'), 1 - aim.power);
    // short billiard-style guide beyond the arrow tip
    guideDots.forEach((d, i) => {
      const t = 0.05 + i * 0.035;
      d.visible = aim.power > 0.1;
      d.position.set(pos.x + v.x * t, pos.y + v.y * t - 4.9 * t * t, pos.z + v.z * t);
      (d.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - i / guideDots.length);
    });
  };

  const showLabel = (b: Body | null) => {
    if (!b?.service) { opts.label.classList.remove('is-on'); return; }
    opts.label.querySelector('[data-title]')!.textContent = b.service.cube.replace(/­/g, '');
    opts.label.querySelector('[data-sub]')!.textContent = b.service.kurz;
    opts.label.classList.add('is-on');
  };

  const placeLabel = () => {
    const b = selected ?? grabbed ?? hovered;
    if (!b?.service) return;
    const p = b.mesh.position.clone().add(new THREE.Vector3(0, S * 1.1, 0)).project(camera);
    const r = renderer.domElement.getBoundingClientRect();
    opts.label.style.transform = `translate(${(p.x * 0.5 + 0.5) * r.width}px, ${(-p.y * 0.5 + 0.5) * r.height}px) translate(-50%, -100%)`;
  };

  const el = renderer.domElement;
  el.style.touchAction = 'none';

  el.addEventListener('pointerdown', (e) => {
    if (locked) return;
    setNdc(e);
    const b = pick();
    if (!b) { selected = null; showLabel(null); return; }
    el.setPointerCapture(e.pointerId);
    if (mobile) {
      selected = b;
      aimStart = { x: e.clientX, y: e.clientY };
      aim = { dx: 0, dy: 0, power: 0 };
      b.rb.wakeUp();
      gsap.to(b.mesh.scale, { x: 1.08, y: 1.08, z: 1.08, duration: 0.2 });
      showLabel(b);
    } else {
      grabbed = b;
      grabbed.rb.wakeUp();
      grabPlane.constant = -Math.max(1.4, b.mesh.position.y + 0.6);
      showLabel(b);
      el.style.cursor = 'grabbing';
    }
  });

  el.addEventListener('pointermove', (e) => {
    setNdc(e);
    if (mobile) {
      if (aimStart && selected) {
        aim.dx = e.clientX - aimStart.x;
        aim.dy = e.clientY - aimStart.y;
        aim.power = THREE.MathUtils.clamp(aim.dy / 180, 0, 1);
      }
      return;
    }
    if (grabbed) { raycaster.ray.intersectPlane(grabPlane, target); return; }
    const b = pick();
    if (b !== hovered) { hovered = b; showLabel(b); el.style.cursor = b ? 'grab' : 'default'; }
  });

  const release = () => {
    if (mobile && selected && aimStart) {
      gsap.to(selected.mesh.scale, { x: 1, y: 1, z: 1, duration: 0.2 });
      if (aim.power > 0.08) {
        const v = launchVelocity();
        selected.rb.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
        selected.rb.setAngvel({ x: -3 - aim.power * 4, y: (Math.random() - 0.5) * 2, z: 0 }, true);
        inFlight = { body: selected, at: performance.now() };
        selected = null;
        showLabel(null);
      }
      aimStart = null;
      aim.power = 0;
    }
    if (grabbed) { grabbed = null; el.style.cursor = 'grab'; if (!hovered) showLabel(null); }
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', () => { if (!grabbed) { hovered = null; showLabel(null); } });

  // ---------- bonus: pyramid → ball ----------
  let ball: Body | null = null;
  let restTimer = 0;
  const spawnBall = () => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), new THREE.MeshPhysicalMaterial({ color: opts.accent, roughness: 0.25, clearcoat: 1 }));
    mesh.castShadow = true;
    const rb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, -1.2, 0).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.ball(0.42).setDensity(4).setRestitution(0.5), rb);
    rb.setLinvel({ x: 1.5, y: 9, z: 1.5 }, true);
    ball = { mesh, rb, ball: true };
    mesh.userData.body = ball;
    scene.add(mesh);
    bodies.push(ball);
    toast('Pyramide erkannt! Werfen Sie den Ball.', 3200);
  };
  const checkPyramid = (dt: number) => {
    if (mobile || ball) return;
    const top = bodies.some((b) => !b.ball && b.mesh.position.y > S * 2.2 && b !== grabbed &&
      new THREE.Vector3().copy(b.rb.linvel() as THREE.Vector3Like).length() < 0.05);
    restTimer = top ? restTimer + dt : 0;
    if (restTimer > 1.2) spawnBall();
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
    const tl = gsap.timeline({ onComplete: () => opts.onHit(b.service!.slug) });
    tl.to(camera.position, {
      x: holeCenter.x, y: mobile ? holeCenter.y : 2.2, z: mobile ? holeCenter.z + 1.4 : 0.6,
      duration: 0.9, ease: 'power3.in',
      onUpdate: () => camera.lookAt(mobile ? look.clone().setZ(WALL_Z - 3) : look.clone().setY(-3)),
    });
    tl.to(container, { '--fade': 1, duration: 0.35 }, '-=0.3');
  };

  // ---------- loop ----------
  const clock = new THREE.Clock();
  let running = true;
  const tmpQ = new THREE.Quaternion();
  let acc = 0;
  const loop = () => {
    if (!running) return;
    const dt = clock.getDelta();

    if (grabbed) {
      const p = grabbed.rb.translation();
      grabbed.rb.setLinvel({ x: (target.x - p.x) * 14, y: (target.y - p.y) * 14, z: (target.z - p.z) * 14 }, true);
      const av = grabbed.rb.angvel();
      grabbed.rb.setAngvel({ x: av.x * 0.85, y: av.y * 0.85, z: av.z * 0.85 }, true);
    }

    // magnet + self-alignment close to the wall hole (mobile)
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

    // fixed 60 Hz physics steps, so slow devices don't get slow motion
    acc = Math.min(acc + dt, 0.1);
    world.timestep = 1 / 60;
    while (acc >= 1 / 60) { world.step(); acc -= 1 / 60; }

    for (const [i, b] of bodies.entries()) {
      const p = b.rb.translation();
      const r = b.rb.rotation();
      b.mesh.position.set(p.x, p.y, p.z);
      b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      const fellInFloorHole = !mobile && p.y < -0.7;
      const throughWall = mobile && p.z < WALL_Z - 0.7;
      if (fellInFloorHole || throughWall) {
        if (b.service) hit(b);
        else if (b.ball) { b.rb.setTranslation({ x: 0, y: -1, z: 0 }, true); b.rb.setLinvel({ x: 1, y: 9, z: 1.5 }, true); }
        else respawn(b, i);
        if (inFlight?.body === b) inFlight = null;
      }
      if (p.y < -10) respawn(b, i);
      if (b.edges) {
        const d = b.mesh.position.distanceTo(holeCenter);
        const lm = b.edges.material as LineMaterial;
        lm.linewidth = THREE.MathUtils.clamp(5.5 - d * 0.55, 2.5, 5.5);
        lm.opacity = 0.75 + Math.sin(clock.elapsedTime * 3 + i) * 0.2;
      }
    }
    rimMat.opacity = 0.55 + Math.sin(clock.elapsedTime * 2.4) * 0.25;
    checkPyramid(dt);
    updateArrow();
    placeLabel();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  };

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    glowMats.forEach((m) => m.resolution.set(w, h));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(container);
  resize();

  // pause when the scene is off screen
  new IntersectionObserver(([entry]) => {
    const vis = entry.isIntersecting;
    if (vis && !running) { running = true; clock.getDelta(); loop(); }
    else if (!vis) running = false;
  }).observe(container);
  loop();

  return {
    mode: mobile ? 'mobile' as const : 'desktop' as const,
    /** Swap the material of every cube with a small wave. */
    setMaterial(key: string, accent?: string) {
      const next = makeMaterial(key);
      const sorted = [...bodies].filter((b) => !b.ball).sort((a, b) => a.mesh.position.x - b.mesh.position.x);
      sorted.forEach((b, i) => {
        gsap.timeline({ delay: i * 0.03 })
          .to(b.mesh.scale, { x: 0.86, y: 0.86, z: 0.86, duration: 0.12 })
          .add(() => { b.mesh.material = next; })
          .to(b.mesh.scale, { x: 1, y: 1, z: 1, duration: 0.35, ease: 'back.out(3)' });
        b.rb.wakeUp();
        b.rb.applyImpulse({ x: 0, y: 1.2, z: 0 }, true);
      });
      material.dispose();
      material = next;
      if (accent) { rimMat.color.set(accent); opts.accent = accent; }
    },
    setFloor(color: string) { floorMat.color.set(color); wallMat.color.set(color).multiplyScalar(0.93); },
    reset() { bodies.forEach((b, i) => (b.ball ? null : respawn(b, i))); },
  };
}
