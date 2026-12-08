import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import gsap from 'gsap';
import { boxUV, photoWood } from './pbr';

/**
 * Architect's model of a Stadtvilla (modelled in Blender, /models/stadtvilla.glb).
 * The GLB holds one clip "Vorfuehrung" (20 s): closed 0–2 s, roof + upper floor rise 2–7 s,
 * hold until 13 s, close 13–18 s. The viewer scrubs that clip:
 *  - ad3d:villa "open" / "close"  → ease the house open or shut (clip 2 s ↔ 7 s)
 *  - ad3d:villa "demo"            → play the full 20-second presentation
 * It dispatches ad3d:villa-state with true/false whenever the house ends up open or closed.
 *
 * Clicking a storey flies the camera into a plan view of that floor (the storeys above lift away)
 * and then draws dimension chains around the house and inside the rooms, in real metres.
 */
/** model units → metres: the villa is 12,00 × 9,00 m, rooms 2,85 m high */
const MU = 30;
const fmt = (u: number) => (u * MU).toFixed(2).replace('.', ',');
type FloorKey = 'eg' | 'og';
type Room = { name: string; x0: number; x1: number; z0: number; z1: number; lx: number; lz: number; dimZ: number };
// interior faces of the walls, read from the Blender model (Boden EG / OG, Innenwand, Innenwand OG)
const PLANS: Record<FloorKey, { title: string; y: number; chain: number[]; rooms: Room[]; depthX: number }> = {
  eg: {
    title: 'Erdgeschoss', y: 0.0062, chain: [-0.2, -0.192, 0.018, 0.022, 0.192, 0.2], depthX: -0.012,
    rooms: [
      { name: 'Wohnen', x0: -0.192, x1: 0.018, z0: -0.142, z1: 0.142, lx: -0.1, lz: -0.075, dimZ: 0.125 },
      { name: 'Kochen · Essen', x0: 0.022, x1: 0.192, z0: -0.142, z1: 0.142, lx: 0.107, lz: 0.005, dimZ: 0.125 },
    ],
  },
  og: {
    title: 'Obergeschoss', y: 0.1112, chain: [-0.2, -0.192, -0.002, 0.002, 0.192, 0.2], depthX: -0.178,
    rooms: [
      { name: 'Schlafen', x0: -0.192, x1: -0.002, z0: -0.142, z1: 0.142, lx: -0.1, lz: 0.06, dimZ: 0.12 },
      { name: 'Arbeiten · Ankleide', x0: 0.002, x1: 0.192, z0: -0.142, z1: 0.142, lx: 0.097, lz: -0.035, dimZ: 0.12 },
    ],
  },
};
const HOUSE = { x0: -0.2, x1: 0.2, z0: -0.15, z1: 0.15 };

/** dimension drawing for one floor: lines, ticks and labels, all drawn on top of the model */
function buildPlan(key: FloorKey) {
  const plan = PLANS[key];
  const g = new THREE.Group();
  const mats: THREE.MeshBasicMaterial[] = [];
  const ink = '#1c1b19';
  const flat = (geo: THREE.BufferGeometry, mat: THREE.MeshBasicMaterial) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2; m.renderOrder = 20; g.add(m); return m;
  };
  const lineMat = () => { const m = new THREE.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0, depthTest: false, depthWrite: false }); mats.push(m); return m; };
  const y = plan.y + 0.002;
  /** straight segment in the floor plane */
  const seg = (x1: number, z1: number, x2: number, z2: number, w = 0.0014, mat = lineMat()) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const m = flat(new THREE.PlaneGeometry(len, w), mat);
    m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    m.rotation.z = -Math.atan2(z2 - z1, x2 - x1);
    return m;
  };
  /** architectural tick: a short 45° slash */
  const tick = (x: number, z: number) => { const d = 0.0045; seg(x - d, z + d, x + d, z - d, 0.0018); };
  const label = (lines: [string, string?], x: number, z: number, vertical = false, size = 1) => {
    const c = document.createElement('canvas'); c.width = lines[0].length > 12 ? 768 : 512; c.height = lines[1] ? 190 : 110;
    const ctx = c.getContext('2d')!;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // white tag behind the text so every value reads on wood, lawn and floor alike
    const f0 = `600 ${lines[1] ? 62 : 70}px "Inter Tight", "Inter", system-ui, sans-serif`, f1 = '500 50px "JetBrains Mono", ui-monospace, monospace';
    ctx.font = f0; let tw = ctx.measureText(lines[0]).width;
    if (lines[1]) { ctx.font = f1; tw = Math.max(tw, ctx.measureText(lines[1]).width); }
    const bw = Math.min(c.width - 4, tw + 44), bh = c.height - 8;
    ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.beginPath(); ctx.roundRect((c.width - bw) / 2, 4, bw, bh, 18); ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = f0; ctx.fillText(lines[0], c.width / 2, lines[1] ? 62 : c.height / 2 + 2);
    if (lines[1]) { ctx.font = f1; ctx.fillStyle = '#4a4741'; ctx.fillText(lines[1], c.width / 2, 140); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false }); mats.push(mat);
    const w = 0.12 * size * (c.width / 512), m = flat(new THREE.PlaneGeometry(w, (w * c.height) / c.width), mat);
    m.position.set(x, y + 0.001, z); m.renderOrder = 21;
    if (vertical) m.rotation.z = Math.PI / 2;
  };
  /** dimension line along x at depth z, from xs[0] to xs[n] with a tick at every point */
  const chainX = (xs: number[], z: number, labelled: boolean[], off = 0) => {
    seg(xs[0] - 0.006, z, xs[xs.length - 1] + 0.006, z);
    xs.forEach((x) => tick(x, z));
    xs.slice(1).forEach((x, i) => { if (labelled[i]) label([`${fmt(x - xs[i])} m`], (x + xs[i]) / 2, z + off, false, 0.62); });
  };
  const chainZ = (zs: number[], x: number, labelled: boolean[], off = 0) => {
    seg(x, zs[0] - 0.006, x, zs[zs.length - 1] + 0.006);
    zs.forEach((z) => tick(x, z));
    zs.slice(1).forEach((z, i) => { if (labelled[i]) label([`${fmt(z - zs[i])} m`], x + off, (z + zs[i]) / 2, true, 0.62); });
  };
  // outside: room chain (walls 24 cm / 12 cm unlabelled) and the overall length, top and left
  const { x0, x1, z0, z1 } = HOUSE;
  chainX(plan.chain, z0 - 0.03, plan.chain.slice(1).map((_, i) => i % 2 === 1));
  chainX([x0, x1], z0 - 0.06, [true]);
  chainZ([z0, z0 + 0.008, z1 - 0.008, z1], x0 - 0.03, [false, true, false]);
  chainZ([z0, z1], x0 - 0.06, [true]);
  // extension lines from the facade out to the dimension chains
  [x0, x1].forEach((x) => seg(x, z0 - 0.004, x, z0 - 0.066, 0.0006));
  [z0, z1].forEach((z) => seg(x0 - 0.004, z, x0 - 0.066, z, 0.0006));
  // inside: clear width of each room, one clear depth, room name with floor area
  plan.rooms.forEach((r) => {
    chainX([r.x0, r.x1], r.dimZ, [true]);
    const area = ((r.x1 - r.x0) * (r.z1 - r.z0) * MU * MU).toFixed(1).replace('.', ',');
    label([r.name, `${area} m²`], r.lx, r.lz, false, 1.1);
  });
  chainZ([PLANS[key].rooms[0].z0, PLANS[key].rooms[0].z1], plan.depthX, [true]);
  label([plan.title, 'Raumhöhe 2,85 m'], x0 - 0.04, z0 - 0.1, false, 0.9);
  g.visible = false;
  return { group: g, fade: (to: number, d = 0.6) => gsap.to(mats, { opacity: to, duration: d, stagger: 0.004, ease: 'power1.out', onStart: () => { g.visible = true; }, onComplete: () => { if (!to) g.visible = false; } }) };
}
export const VILLA_SRC = '/models/stadtvilla.glb';
const OPEN_FROM = 2, OPEN_TO = 7, LENGTH = 20;

export function initVilla(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 32; camera.near = 0.05; camera.far = 8; camera.updateProjectionMatrix();
  camera.position.set(0.74, 0.58, 0.94);
  const target = new THREE.Vector3(0, 0.15, -0.02);
  camera.lookAt(target);
  scene.traverse((o) => {
    // the shared shadow-catcher plane sits at y = 0, exactly where the lawn plate's top face is:
    // that coplanar pair z-fights and makes the tree shadows flicker, so drop it below the plate
    const g = o as THREE.Mesh;
    if (g.isMesh && (g.material as THREE.Material).type === 'ShadowMaterial') g.position.y = -0.008;
    const l = o as THREE.DirectionalLight;
    if (!l.isDirectionalLight) return;
    l.position.set(-1.3, 2.1, 0.7);
    Object.assign(l.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 0.5, far: 6 });
    l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0002; l.shadow.normalBias = 0.0025; l.shadow.radius = 3;
  });

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.8;
  controls.minDistance = 0.8; controls.maxDistance = 2.2;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  let mixer: THREE.AnimationMixer | null = null;
  let action: THREE.AnimationAction | null = null;
  let time = 0;            // current clip time
  let goal = 0;            // clip time we are easing toward (open/close)
  let demo = false;        // playing the full presentation
  let lastOpen = false;

  let root: THREE.Object3D | null = null;
  // light, continuous wood floor: one plank-free ash surface with the grain along the long side
  const floorMat = photoWood('esche', '#f6ece0');
  new GLTFLoader().load(VILLA_SRC, (gltf) => {
    root = gltf.scene;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if ((m.material as THREE.Material).name === 'Parkett') {
        m.material = floorMat;
        m.geometry = boxUV(m.geometry, new THREE.Matrix4().makeScale(MU, MU, MU).multiply(m.matrixWorld), { grain: 0, tile: 2.4 });
      }
      const mat = m.material as THREE.MeshStandardMaterial;
      const glass = mat.transparent || mat.name === 'Glas';
      m.castShadow = !glass; m.receiveShadow = true;
      if (glass) { mat.depthWrite = false; mat.envMapIntensity = 1.4; }
    });
    scene.add(root);
    floors = { eg: root.getObjectByName('Erdgeschoss')!, og: root.getObjectByName('Obergeschoss')!, dach: root.getObjectByName('Dach')! };
    mixer = new THREE.AnimationMixer(root);
    const clip = gltf.animations[0];
    if (clip) {
      action = mixer.clipAction(clip);
      action.play();
      mixer.update(0);
    }
    el.dataset.ready = 'true';
  });

  const set = (open: boolean) => {
    if (open !== lastOpen) { lastOpen = open; el.dispatchEvent(new CustomEvent('ad3d:villa-state', { detail: open, bubbles: true })); }
  };

  /* ---------- plan view: click a storey ---------- */
  let floors: Record<'eg' | 'og' | 'dach', THREE.Object3D> | null = null;
  let focus: FloorKey | null = null;
  let flying = false;
  const plans: Partial<Record<FloorKey, ReturnType<typeof buildPlan>>> = {};
  const home = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  const ui = document.createElement('div');
  ui.className = 'plan-ui';
  ui.innerHTML = `<p class="plan-ui__hint">Stockwerk antippen: Grundriss mit Maßen</p>
    <div class="plan-ui__bar" hidden><button type="button" data-floor="eg">Erdgeschoss</button><button type="button" data-floor="og">Obergeschoss</button><button type="button" data-floor="back" aria-label="Zurück zur 3D-Ansicht">3D-Ansicht</button></div>`;
  el.append(ui);
  const bar = ui.querySelector<HTMLElement>('.plan-ui__bar')!, hint = ui.querySelector<HTMLElement>('.plan-ui__hint')!;
  const fly = (pos: THREE.Vector3, target: THREE.Vector3, done?: () => void) => {
    const p0 = camera.position.clone(), t0 = controls.target.clone(), s = { k: 0 };
    flying = true;
    gsap.to(s, {
      k: 1, duration: 1.8, ease: 'power3.inOut',
      onUpdate: () => {
        camera.position.lerpVectors(p0, pos, s.k);
        camera.position.y += Math.sin(s.k * Math.PI) * 0.12; // a slight arc over the house
        controls.target.lerpVectors(t0, target, s.k);
        camera.lookAt(controls.target);
      },
      onComplete: () => { flying = false; done?.(); },
    });
  };
  const planCamera = (key: FloorKey) => {
    // frame the house plus its dimension chains (the chains sit top and left of the house)
    const cx = -0.035, cz = -0.01, w = 0.54, h = 0.56;
    const half = THREE.MathUtils.degToRad(camera.fov / 2);
    const dist = Math.max(h / 2 / Math.tan(half), w / 2 / (Math.tan(half) * camera.aspect)) * 1.08;
    const y = PLANS[key].y;
    return { pos: new THREE.Vector3(cx, y + dist, cz + 0.002), target: new THREE.Vector3(cx, y, cz) };
  };
  const setActive = () => bar.querySelectorAll<HTMLButtonElement>('[data-floor]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.floor === focus)));
  const enter = (key: FloorKey) => {
    if (!floors || !mixer || !action || flying || focus === key) return;
    const prev = focus;
    if (!prev) {
      home.pos.copy(camera.position); home.target.copy(controls.target);
      demo = false; time = goal = 0; action.time = 0; mixer.update(0); set(false);
    }
    focus = key; controls.enabled = false; controls.autoRotate = false;
    hint.hidden = true; bar.hidden = false; setActive();
    if (prev) plans[prev]?.fade(0, 0.3);
    // storeys above the chosen one lift away and disappear; the chosen one (and below) come back
    const above = key === 'eg' ? [floors.og, floors.dach] : [floors.dach];
    const keep = key === 'eg' ? [floors.eg] : [floors.eg, floors.og];
    keep.forEach((o) => { if (!o.visible) { o.visible = true; gsap.fromTo(o.position, { y: 0.5 }, { y: 0, duration: 0.9, ease: 'power3.out' }); } });
    above.forEach((o) => { if (o.visible) gsap.to(o.position, { y: 0.5, duration: 0.8, ease: 'power2.in', onComplete: () => { o.visible = false; } }); });
    const plan = (plans[key] ??= buildPlan(key));
    if (!plan.group.parent) scene.add(plan.group);
    const { pos, target } = planCamera(key);
    fly(pos, target, () => { if (focus === key) plan.fade(1); });
  };
  const leave = (then?: () => void) => {
    if (!focus || !floors || flying) return;
    plans[focus]?.fade(0, 0.3);
    focus = null; bar.hidden = true;
    [floors.og, floors.dach].forEach((o) => { if (!o.visible) { o.visible = true; gsap.fromTo(o.position, { y: 0.5 }, { y: 0, duration: 1, delay: 0.5, ease: 'power3.out' }); } });
    fly(home.pos, home.target, () => { controls.enabled = true; hint.hidden = false; then?.(); });
  };
  bar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-floor]');
    if (!b) return;
    if (b.dataset.floor === 'back') leave(); else enter(b.dataset.floor as FloorKey);
  });
  // click (not drag) on the house picks the storey under the pointer; the roof counts as upper floor
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pick = (e: PointerEvent): FloorKey | null => {
    if (!root || !floors) return null;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(root, true).find((h) => h.object.visible && (h.object as THREE.Mesh).material && (h.object.name !== 'Grundplatte'));
    if (!hit) return null;
    let o: THREE.Object3D | null = hit.object;
    while (o && o !== root) { if (o === floors.eg) return 'eg'; if (o === floors.og || o === floors.dach) return 'og'; o = o.parent; }
    return null;
  };
  let down: { x: number; y: number } | null = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || focus) return;
    const k = pick(e); if (k) enter(k);
  });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (focus || e.buttons) return;
    renderer.domElement.style.cursor = pick(e) ? 'pointer' : '';
  });

  el.addEventListener('ad3d:villa', ((e: CustomEvent<'open' | 'close' | 'demo'>) => {
    if (focus) { const d = e.detail; leave(() => el.dispatchEvent(new CustomEvent('ad3d:villa', { detail: d }))); return; }
    if (flying) return;
    if (e.detail === 'demo') { demo = true; time = 0; controls.autoRotate = true; return; }
    demo = false;
    // start the move from the closed/open rest pose of the clip
    if (time < OPEN_FROM || time > OPEN_TO) time = lastOpen ? OPEN_TO : OPEN_FROM;
    goal = e.detail === 'open' ? OPEN_TO : OPEN_FROM;
    set(e.detail === 'open');
  }) as EventListener);

  const tick = (dt: number) => {
    if (focus || flying) return; // camera and storeys are driven by the plan-view tweens
    controls.update();
    if (!mixer || !action) return;
    if (demo) {
      time += dt;
      set(time > 4.5 && time < 15.5);
      if (time >= LENGTH) { demo = false; time = 0; goal = 0; }
    } else if (time !== goal) {
      const step = dt;                        // clip runs at real speed: 5 s to open
      time = Math.abs(goal - time) <= step ? goal : time + Math.sign(goal - time) * step;
    }
    action.time = time;
    mixer.update(0);
  };
  return tick;
}
