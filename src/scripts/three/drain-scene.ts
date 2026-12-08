import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { tileMaterial } from './tiles';
import { aoRenderer, brushedMap, photoConcrete, speckleMap } from './pbr';
import { showerFittings } from './demo-model';

/**
 * Shower drain in a floor section (Sanitär & Bad).
 * 1  finished shower, hotspot on the drain → camera moves down to floor level
 * 2  a clean cut opens the floor, cover / hair sieve / odour trap lift out and can be clicked
 * 3  a slider puts the parts back; "Reinigung zeigen" lifts only the parts that come out for cleaning
 */

type PartKey = 'abdeckung' | 'haarsieb' | 'geruch' | 'rinne';
export const DRAIN_PARTS: Record<PartKey, { label: string; text: string; lift: number }> = {
  abdeckung: { label: 'Abdeckung', text: 'Liegt bündig in der Fliesenebene und lässt sich zur Reinigung einfach nach oben abheben.', lift: 0.2 },
  haarsieb: { label: 'Haarsieb', text: 'Fängt Haare und Schmutz direkt unter der Abdeckung ab. Herausnehmen, ausspülen, wieder einsetzen.', lift: 0.13 },
  geruch: { label: 'Geruchsverschluss', text: 'Hält mit stehendem Wasser Gerüche aus dem Abwasser zurück. Beim Edelstahl-Modell zum Reinigen herausziehbar.', lift: 0.075 },
  rinne: { label: 'Rinnenkörper', text: 'Fest im Estrich eingebaut und mit Dichtmanschette dicht an die Verbundabdichtung angeschlossen.', lift: 0 },
};
export const DRAIN_MODELS = {
  edelstahl: { label: 'Edelstahl-Rinne', removable: ['abdeckung', 'haarsieb', 'geruch'] as PartKey[] },
  befliesbar: { label: 'Befliesbare Rinne', removable: ['abdeckung', 'haarsieb'] as PartKey[] },
};
type ModelKey = keyof typeof DRAIN_MODELS;

const LAYERS = [
  // name, top, bottom, colour
  { key: 'fliese', label: 'Fliese', y0: -0.01, y1: 0 },
  { key: 'kleber', label: 'Fliesenkleber', y0: -0.018, y1: -0.01 },
  { key: 'abdichtung', label: 'Verbundabdichtung', y0: -0.022, y1: -0.018 },
  { key: 'estrich', label: 'Estrich mit Gefälle', y0: -0.082, y1: -0.022 },
  { key: 'daemmung', label: 'Trittschalldämmung', y0: -0.112, y1: -0.082 },
  { key: 'decke', label: 'Rohdecke', y0: -0.27, y1: -0.112 },
] as const;

const X0 = -0.72, X1 = 0.72, Z0 = -0.5, Z1 = 0.5;   // floor area
const DZ = -0.3;                                       // drain axis (z)
const DL = 0.46;                                       // half drain length
const GAP0 = DZ - 0.055, GAP1 = DZ + 0.055;            // pocket for the drain in the layers
const POCKET_Y = -0.2;

/** Box geometry from extents with UVs in metres (box mapping), so tile textures keep their scale when the cut changes. */
function slab(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const w = Math.max(x1 - x0, 0.0001), h = Math.max(y1 - y0, 0.0001), d = Math.max(z1 - z0, 0.0001);
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x0 + w / 2, y0 + h / 2, z0 + d / 2);
  const p = geo.attributes.position as THREE.BufferAttribute, n = geo.attributes.normal as THREE.BufferAttribute, uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    if (ay > 0.5) uv.setXY(i, p.getX(i), p.getZ(i));
    else if (ax > 0.5) uv.setXY(i, p.getZ(i), p.getY(i));
    else uv.setXY(i, p.getX(i), p.getY(i));
  }
  return geo;
}

function slotTexture(kind: 'slots' | 'holes') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 64);
  g.fillStyle = '#000';
  if (kind === 'slots') for (let x = 8; x < 512; x += 16) g.fillRect(x, 14, 6, 36);
  else for (let x = 6; x < 512; x += 10) for (let y = 8; y < 60; y += 10) { g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function initDrain(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('[data-drain-stage]')!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  stage.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  scene.add(new THREE.HemisphereLight('#ffffff', '#cfd4da', 0.6));
  const key = new THREE.DirectionalLight('#fff6ea', 2.1);
  key.position.set(2.5, 4, 2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5 });
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 30);
  const look = new THREE.Vector3();
  const CAM = {
    overview: { pos: new THREE.Vector3(1.75, 1.35, 2.05), look: new THREE.Vector3(-0.08, 0.35, -0.2) },
    floor: { pos: new THREE.Vector3(0.78, 0.34, 0.42), look: new THREE.Vector3(-0.1, -0.03, -0.32) },
  };
  camera.position.copy(CAM.overview.pos); look.copy(CAM.overview.look);

  // materials
  const tile = tileMaterial('gross', 'weiss');
  const mats: Record<string, THREE.Material> = {
    fliese: tile,
    // real build-up materials: combed tile adhesive, liquid membrane, sand-cement screed, EPS, concrete slab
    kleber: new THREE.MeshStandardMaterial({ color: '#d2ccc0', roughness: 1, bumpMap: speckleMap('kleber', 0.7), bumpScale: 1.2 }),
    abdichtung: new THREE.MeshPhysicalMaterial({ color: '#2f6fc0', roughness: 0.45, clearcoat: 0.3, bumpMap: speckleMap('membran', 1.6), bumpScale: 0.4 }),
    estrich: photoConcrete('#cfc7b9'),
    daemmung: new THREE.MeshStandardMaterial({ color: '#f1ecd8', roughness: 0.95, bumpMap: speckleMap('eps', 0.35), bumpScale: 1.4 }),
    decke: photoConcrete('#9d9a94'),
  };
  const steel = new THREE.MeshPhysicalMaterial({ color: '#d4d8dc', metalness: 1, roughness: 0.3, roughnessMap: brushedMap(), anisotropy: 0.7 });
  const plastic = new THREE.MeshStandardMaterial({ color: '#5a6067', roughness: 0.55 });
  const coverSlots = new THREE.MeshStandardMaterial({ color: '#d9dde1', metalness: 0.95, roughness: 0.22, alphaMap: slotTexture('slots'), alphaTest: 0.5, side: THREE.DoubleSide });
  const sieveMat = new THREE.MeshStandardMaterial({ color: '#9aa1a8', metalness: 0.9, roughness: 0.35, alphaMap: slotTexture('holes'), alphaTest: 0.5, side: THREE.DoubleSide });
  const water = new THREE.MeshPhysicalMaterial({ color: '#7fb4d8', roughness: 0.05, transmission: 0.6, transparent: true, opacity: 0.55 });
  const wallMat = tile;

  const world = new THREE.Group();
  scene.add(world);
  // walls (not cut)
  const wallBack = new THREE.Mesh(slab(X0, X1, 0, 1.9, Z0 - 0.06, Z0), wallMat);
  const wallLeft = new THREE.Mesh(slab(X0 - 0.06, X0, 0, 1.9, Z0 - 0.06, Z1), wallMat);
  [wallBack, wallLeft].forEach((m) => { m.receiveShadow = true; world.add(m); });
  // shower set on the back wall, same detailed fittings as the configurator
  const fit = new THREE.Group(); fit.position.y = -0.18; world.add(fit);
  showerFittings((m) => { m.castShadow = true; m.receiveShadow = true; fit.add(m); return m; }, fit, new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.06 }), -0.25, Z0);

  // floor layers: rebuilt whenever the cut moves
  const layerMeshes: { mesh: THREE.Mesh; build: (cx: number) => THREE.BufferGeometry }[] = [];
  const addLayer = (mat: THREE.Material, build: (cx: number) => THREE.BufferGeometry) => {
    const mesh = new THREE.Mesh(build(X1), mat);
    mesh.receiveShadow = mesh.castShadow = true;
    world.add(mesh);
    layerMeshes.push({ mesh, build });
  };
  LAYERS.forEach((l) => {
    const m = mats[l.key];
    const deep = l.y1 <= -0.075; // layers that reach the trap pocket depth
    if (l.key === 'decke') {
      addLayer(m, (cx) => slab(X0, cx, l.y0, POCKET_Y, Z0, Z1));
      addLayer(m, (cx) => slab(X0, cx, POCKET_Y, l.y1, Z0, GAP0));
      addLayer(m, (cx) => slab(X0, cx, POCKET_Y, l.y1, GAP1, Z1));
      return;
    }
    if (l.y0 >= -0.022) {
      // tile, adhesive, membrane: open only above the drain channel
      addLayer(m, (cx) => slab(X0, cx, l.y0, l.y1, Z0, DZ - 0.062));
      addLayer(m, (cx) => slab(X0, cx, l.y0, l.y1, DZ + 0.062, Z1));
      addLayer(m, (cx) => slab(X0, Math.min(cx, -DL - 0.01), l.y0, l.y1, DZ - 0.062, DZ + 0.062));
      addLayer(m, (cx) => slab(DL + 0.01, Math.max(cx, DL + 0.0102), l.y0, l.y1, DZ - 0.062, DZ + 0.062));
      return;
    }
    addLayer(m, (cx) => slab(X0, cx, l.y0, l.y1, Z0, GAP0));
    addLayer(m, (cx) => slab(X0, cx, l.y0, l.y1, GAP1, Z1));
    if (deep) addLayer(m, (cx) => slab(X0, Math.min(cx, -0.05), l.y0, l.y1, GAP0, GAP1));
    else {
      // screed around the channel and below it
      addLayer(m, (cx) => slab(X0, cx, l.y0, l.y1, GAP0, DZ - 0.044));
      addLayer(m, (cx) => slab(X0, cx, l.y0, l.y1, DZ + 0.044, GAP1));
      addLayer(m, (cx) => slab(X0, Math.min(cx, -0.05), l.y0, -0.078, DZ - 0.044, DZ + 0.044));
    }
  });

  // drain parts (rebuilt with the cut as well)
  type Part = { key: PartKey; group: THREE.Group; meshes: { mesh: THREE.Mesh; build: (cx: number) => THREE.BufferGeometry }[]; base: number; e: number };
  const parts: Record<PartKey, Part> = {} as Record<PartKey, Part>;
  const addPart = (key: PartKey, pieces: [THREE.Material, (cx: number) => THREE.BufferGeometry][]) => {
    const group = new THREE.Group();
    const meshes = pieces.map(([mat, build]) => {
      const mesh = new THREE.Mesh(build(X1), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.part = key;
      group.add(mesh);
      return { mesh, build };
    });
    world.add(group);
    parts[key] = { key, group, meshes, base: 0, e: 0 };
  };
  const ex = (cx: number) => Math.min(cx, DL);
  // channel body: U profile with flanges, pot and stub below the outlet
  const profile = (cx: number) => {
    const s = new THREE.Shape();
    const pts: [number, number][] = [[-0.06, -0.010], [-0.06, -0.0135], [-0.0435, -0.0135], [-0.0435, -0.078], [0.0435, -0.078], [0.0435, -0.0135], [0.06, -0.0135], [0.06, -0.010], [0.04, -0.010], [0.04, -0.075], [-0.04, -0.075], [-0.04, -0.010]];
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const L = Math.max(ex(cx) + DL, 0.001);
    const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(-DL, 0, DZ);
    return g;
  };
  const halfCyl = (r: number, y0: number, y1: number, open = false) => (cx: number) => {
    const g = cx < r ? new THREE.CylinderGeometry(r, r, y1 - y0, 40, 1, open, Math.PI, Math.PI) : new THREE.CylinderGeometry(r, r, y1 - y0, 40, 1, open);
    g.translate(0, (y0 + y1) / 2, DZ);
    return g;
  };
  addPart('rinne', [
    [steel, profile],
    [plastic, halfCyl(0.046, -0.17, -0.078, true)],
    [plastic, (cx) => { const g = new THREE.CircleGeometry(0.046, 40, cx < 0.046 ? Math.PI / 2 : 0, cx < 0.046 ? Math.PI : Math.PI * 2); g.rotateX(-Math.PI / 2); g.translate(0, -0.17, DZ); return g; }],
    [plastic, halfCyl(0.022, POCKET_Y - 0.06, -0.17)],
  ]);
  // odour trap: dip tube + bell + standing water
  addPart('geruch', [
    [plastic, halfCyl(0.032, -0.16, -0.085, true)],
    [plastic, (cx) => { const g = new THREE.CylinderGeometry(0.04, 0.04, 0.006, 40, 1, false, cx < 0.04 ? Math.PI : 0, cx < 0.04 ? Math.PI : Math.PI * 2); g.translate(0, -0.082, DZ); return g; }],
    [water, halfCyl(0.044, -0.168, -0.13)],
  ]);
  // hair sieve: perforated tray inside the channel
  addPart('haarsieb', [
    [sieveMat, (cx) => slab(-DL + 0.01, Math.max(ex(cx) - 0.01, -DL + 0.011), -0.032, -0.03, DZ - 0.038, DZ + 0.038)],
    [steel, (cx) => slab(-DL + 0.01, Math.max(ex(cx) - 0.01, -DL + 0.011), -0.032, -0.018, DZ - 0.039, DZ - 0.037)],
    [steel, (cx) => slab(-DL + 0.01, Math.max(ex(cx) - 0.01, -DL + 0.011), -0.032, -0.018, DZ + 0.037, DZ + 0.039)],
  ]);
  // cover: slotted stainless (edelstahl) or a tray with a tile insert (befliesbar)
  const coverTile = new THREE.Mesh(slab(-DL, DL, -0.004, 0, DZ - 0.03, DZ + 0.03), tile);
  addPart('abdeckung', [
    [coverSlots, (cx) => slab(-DL, Math.max(ex(cx), -DL + 0.001), -0.0035, 0, DZ - 0.038, DZ + 0.038)],
    [steel, (cx) => slab(-DL, Math.max(ex(cx), -DL + 0.001), -0.012, -0.0035, DZ - 0.038, DZ - 0.035)],
    [steel, (cx) => slab(-DL, Math.max(ex(cx), -DL + 0.001), -0.012, -0.0035, DZ + 0.035, DZ + 0.038)],
  ]);
  coverTile.userData.part = 'abdeckung';
  coverTile.visible = false;
  parts.abdeckung.group.add(coverTile);

  // state
  let model: ModelKey = 'edelstahl';
  const st = { cut: 0, mode: 'closed' as 'closed' | 'open' };
  const setCut = (v: number) => {
    st.cut = v;
    const cx = X1 + (0 - X1) * v;
    layerMeshes.forEach((l) => { l.mesh.geometry.dispose(); l.mesh.geometry = l.build(cx); });
    Object.values(parts).forEach((p) => p.meshes.forEach((m) => { m.mesh.geometry.dispose(); m.mesh.geometry = m.build(cx); }));
    coverTile.geometry.dispose();
    coverTile.geometry = slab(-DL, Math.max(Math.min(cx, DL), -DL + 0.001), -0.004, 0, DZ - 0.03, DZ + 0.03);
  };
  const applyModel = () => {
    const slotted = model === 'edelstahl';
    parts.abdeckung.meshes[0].mesh.material = slotted ? coverSlots : steel;
    parts.abdeckung.meshes[0].mesh.scale.y = 1;
    coverTile.visible = !slotted;
    DRAIN_PARTS.geruch.text = slotted
      ? 'Hält mit stehendem Wasser Gerüche aus dem Abwasser zurück. Bei diesem Modell zum Reinigen herausziehbar.'
      : 'Membran-Geruchsverschluss, fest im Rinnenkörper eingebaut. Er muss zur Reinigung nicht entnommen werden.';
  };

  // HTML overlay
  const hotspot = root.querySelector<HTMLButtonElement>('[data-drain-hotspot]')!;
  const labels = [...root.querySelectorAll<HTMLButtonElement>('[data-drain-part]')];
  const layerLabels = [...root.querySelectorAll<HTMLElement>('[data-drain-layer]')];
  const range = root.querySelector<HTMLInputElement>('[data-drain-range]')!;
  const cleanBtn = root.querySelector<HTMLButtonElement>('[data-drain-clean]')!;
  const resetBtn = root.querySelector<HTMLButtonElement>('[data-drain-reset]')!;
  const title = root.querySelector<HTMLElement>('[data-drain-title]')!;
  const text = root.querySelector<HTMLElement>('[data-drain-text]')!;
  const steps = [...root.querySelectorAll<HTMLElement>('[data-drain-step]')];
  const setStep = (n: number) => { steps.forEach((s) => s.classList.toggle('is-on', Number(s.dataset.drainStep) <= n)); root.dataset.step = String(n); };
  let selected: PartKey | null = null;
  const select = (k: PartKey | null) => {
    selected = k;
    labels.forEach((l) => l.setAttribute('aria-pressed', String(l.dataset.drainPart === k)));
    Object.values(parts).forEach((p) => p.meshes.forEach((m) => {
      const mat = m.mesh.material as THREE.MeshStandardMaterial;
      if ('emissive' in mat) { mat.emissive?.set(p.key === k ? '#2f6bd8' : '#000000'); mat.emissiveIntensity = p.key === k ? 0.35 : 0; }
    }));
    if (k) { title.textContent = DRAIN_PARTS[k].label; text.textContent = DRAIN_PARTS[k].text; }
    // the selected part pops up a little more
    Object.values(parts).forEach((p) => gsap.to(p, { base: p.key === k && st.mode === 'open' ? 0.03 : 0, duration: 0.5, ease: 'power3.out' }));
  };
  // shared materials are reused by several parts, give each part its own copies so highlighting stays local
  Object.values(parts).forEach((p) => p.meshes.forEach((m) => { m.mesh.material = (m.mesh.material as THREE.Material).clone(); }));
  coverTile.material = tile;

  const explodeTo = (targets: Partial<Record<PartKey, number>>, d = 0.9) =>
    (Object.keys(parts) as PartKey[]).forEach((k) => gsap.to(parts[k], { e: targets[k] ?? 0, duration: d, ease: 'power3.inOut' }));

  const open = () => {
    if (st.mode === 'open') return;
    st.mode = 'open';
    hotspot.classList.add('is-hidden');
    setStep(2);
    const tl = gsap.timeline();
    tl.to(camera.position, { ...xyz(CAM.floor.pos), duration: 1.6, ease: 'power3.inOut' }, 0)
      .to(look, { ...xyz(CAM.floor.look), duration: 1.6, ease: 'power3.inOut' }, 0)
      .to(st, { cut: 1, duration: 1.2, ease: 'power2.inOut', onUpdate: () => setCut(st.cut) }, 0.9)
      .add(() => { explodeTo({ abdeckung: 1, haarsieb: 1, geruch: model === 'edelstahl' ? 1 : 0.0 }); range.value = '0'; range.disabled = false; cleanBtn.disabled = false; root.classList.add('is-open'); }, 1.9)
      .add(() => select('haarsieb'), 2.6);
  };
  const close = () => {
    st.mode = 'closed';
    root.classList.remove('is-open');
    select(null);
    title.textContent = 'Klicken Sie auf die Rinne';
    text.textContent = 'Der Hotspot führt Sie auf Bodenhöhe und öffnet den Boden im Schnitt.';
    range.disabled = true; cleanBtn.disabled = true; range.value = '0';
    explodeTo({}, 0.6);
    const tl = gsap.timeline();
    tl.to(st, { cut: 0, duration: 0.9, ease: 'power2.inOut', onUpdate: () => setCut(st.cut) }, 0.4)
      .to(camera.position, { ...xyz(CAM.overview.pos), duration: 1.4, ease: 'power3.inOut' }, 0.6)
      .to(look, { ...xyz(CAM.overview.look), duration: 1.4, ease: 'power3.inOut' }, 0.6)
      .add(() => { hotspot.classList.remove('is-hidden'); setStep(1); });
  };
  function xyz(v: THREE.Vector3) { return { x: v.x, y: v.y, z: v.z }; }

  hotspot.addEventListener('click', open);
  resetBtn.addEventListener('click', close);
  labels.forEach((l) => l.addEventListener('click', () => select(l.dataset.drainPart as PartKey)));
  range.addEventListener('input', () => {
    setStep(3);
    const v = 1 - Number(range.value) / 100;   // 0 = apart, 100 = assembled
    (Object.keys(parts) as PartKey[]).forEach((k) => {
      const lifts = k === 'abdeckung' || k === 'haarsieb' || (k === 'geruch' && model === 'edelstahl');
      gsap.to(parts[k], { e: lifts ? v : 0, duration: 0.25, ease: 'power2.out' });
    });
  });
  cleanBtn.addEventListener('click', () => {
    setStep(3);
    const rem = DRAIN_MODELS[model].removable;
    const t: Partial<Record<PartKey, number>> = {};
    rem.forEach((k) => (t[k] = 1.15));
    explodeTo(t, 1.0);
    range.value = '0';
    title.textContent = 'Reinigung';
    text.textContent = `Beim Modell „${DRAIN_MODELS[model].label}“ lassen sich ${rem.map((k) => DRAIN_PARTS[k].label).join(', ').replace(/, ([^,]*)$/, ' und $1')} ohne Werkzeug zur Reinigung entnehmen.`;
  });
  root.querySelectorAll<HTMLButtonElement>('[data-drain-model]').forEach((b) => b.addEventListener('click', () => {
    root.querySelectorAll('[data-drain-model]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    model = b.dataset.drainModel as ModelKey;
    applyModel();
    if (st.mode === 'open') explodeTo({ abdeckung: 1, haarsieb: 1, geruch: model === 'edelstahl' ? 1 : 0 });
    if (selected) select(selected);
  }));

  // clicking parts in the canvas
  const ray = new THREE.Raycaster();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(world.children, true).find((h) => h.object.userData.part);
    if (!hit) return;
    if (st.mode === 'closed') open();
    else select(hit.object.userData.part as PartKey);
  });

  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage);
  resize();
  setCut(0);
  applyModel();

  const project = (v: THREE.Vector3, el: HTMLElement) => {
    const p = v.clone().project(camera);
    el.style.transform = `translate(${(p.x * 0.5 + 0.5) * stage.clientWidth}px, ${(-p.y * 0.5 + 0.5) * stage.clientHeight}px)`;
  };
  const partAnchor: Record<PartKey, THREE.Vector3> = {
    abdeckung: new THREE.Vector3(-0.2, 0, DZ), haarsieb: new THREE.Vector3(-0.32, -0.02, DZ + 0.03),
    geruch: new THREE.Vector3(0, -0.09, DZ + 0.03), rinne: new THREE.Vector3(-0.12, -0.06, DZ + 0.045),
  };
  const layerAnchor = (k: string) => {
    const l = LAYERS.find((x) => x.key === k)!;
    return new THREE.Vector3(0, (l.y0 + l.y1) / 2, -0.17);
  };

  const draw = aoRenderer(renderer, scene, camera, stage);
  let running = false;
  const loop = () => {
    if (!running) return;
    requestAnimationFrame(loop);
    (Object.keys(parts) as PartKey[]).forEach((k) => { parts[k].group.position.y = parts[k].e * DRAIN_PARTS[k].lift + parts[k].base; });
    camera.lookAt(look);
    draw();
    project(new THREE.Vector3(0.12, 0.004, DZ), hotspot);
    callouts();
  };
  /*
   * Callouts: every label sits in a column beside the model and is tied to its point by a leader
   * line. Layers go left of the cut, drain parts to the right; labels in a column never overlap.
   */
  const svgNS = 'http://www.w3.org/2000/svg';
  const leaders = document.createElementNS(svgNS, 'svg');
  leaders.classList.add('drain__leaders'); leaders.setAttribute('aria-hidden', 'true');
  stage.append(leaders);
  const toScreen = (v: THREE.Vector3) => { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * stage.clientWidth, y: (-p.y * 0.5 + 0.5) * stage.clientHeight }; };
  const items = [
    ...labels.map((el) => ({ el, side: 1, at: () => { const k = el.dataset.drainPart as PartKey; return partAnchor[k].clone().setY(partAnchor[k].y + parts[k].group.position.y); } })),
    ...layerLabels.map((el) => ({ el, side: -1, at: () => layerAnchor(el.dataset.drainLayer!) })),
  ].map((it) => { it.el.style.margin = '0'; const line = document.createElementNS(svgNS, 'polyline'); const dot = document.createElementNS(svgNS, 'circle'); dot.setAttribute('r', '3'); leaders.append(line, dot); return { ...it, line, dot }; });
  const callouts = () => {
    const W = stage.clientWidth, H = stage.clientHeight;
    leaders.setAttribute('viewBox', `0 0 ${W} ${H}`);
    for (const side of [1, -1]) {
      const group = items.filter((it) => it.side === side && it.el.offsetParent !== null)
        .map((it) => { const a = toScreen(it.at()); return { it, a, w: it.el.offsetWidth, h: it.el.offsetHeight, y: a.y }; })
        .sort((p, q) => p.a.y - q.a.y);
      if (!group.length) continue;
      // one column per side, clear of the anchors
      const colX = side > 0 ? Math.min(W - 16, Math.max(...group.map((g) => g.a.x)) + 70) : Math.max(16, Math.min(...group.map((g) => g.a.x)) - 70);
      // push labels apart top-down, then pull the stack back inside the stage if it overflows
      let prev = -Infinity;
      group.forEach((g) => { g.y = Math.max(g.y, prev + g.h / 2 + 6); prev = g.y + g.h / 2; });
      const over = prev - (H - 12);
      if (over > 0) group.forEach((g) => (g.y -= over));
      group.forEach(({ it, a, w, h, y }) => {
        const x = side > 0 ? Math.min(colX, W - 12 - w) : Math.max(colX - w, 12);
        it.el.style.transform = `translate(${x}px, ${y - h / 2}px)`;
        const edge = side > 0 ? x : x + w;
        const knee = edge - side * 14;
        it.line.setAttribute('points', `${a.x},${a.y} ${knee},${y} ${edge},${y}`);
        it.dot.setAttribute('cx', String(a.x)); it.dot.setAttribute('cy', String(a.y));
      });
    }
  };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !running) { running = true; loop(); }
    else if (!e.isIntersecting) running = false;
  }, { rootMargin: '200px' }).observe(stage);
  setStep(1);
}
