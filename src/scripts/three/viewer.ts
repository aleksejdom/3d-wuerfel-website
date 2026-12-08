import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { buildDemoModel, type DemoModel } from './demo-model';
import { initVilla } from './villa-viewer';
import { initChair } from './chair-viewer';
import { initEarViewer } from './ear-viewer';
import { initSkull } from './skull-viewer';
import { initGripViewer } from './grip-viewer';
import { initKitchen } from './kitchen-viewer';
import { initReception } from './reception-viewer';
import { initShoe } from './shoe-viewer';
import { initEarbuds } from './earbuds-viewer';
import { makeCubeMaterial } from './cube-materials';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { aoRenderer } from './pbr';

gsap.registerPlugin(ScrollTrigger);

type Mode = 'konfig' | 'compare' | 'room' | 'explode' | 'orbit' | 'fly' | 'cube';

function baseScene(el: HTMLElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  el.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.8;
  scene.add(new THREE.HemisphereLight('#ffffff', '#cfc8bb', 0.7));
  const key = new THREE.DirectionalLight('#fff4e5', 2);
  key.position.set(3, 6, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 5;
  scene.add(key);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.18 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 100);
  const resize = () => {
    const w = el.clientWidth, h = el.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(el);
  resize();
  return { renderer, scene, camera };
}

function frame(camera: THREE.PerspectiveCamera, model: DemoModel, dist = 2.1) {
  const c = new THREE.Vector3(0, model.size.y / 2, 0);
  const r = Math.max(model.size.x, model.size.y * 1.6) * dist;
  camera.position.set(r * 0.55, c.y + r * 0.32, r * 0.85);
  camera.lookAt(c);
  return c;
}

/** Lines-only copy of the model for the "CAD" / "sketch" side of the compare slider. */
function lineCopy(model: DemoModel, color: string, fill: string) {
  const g = new THREE.Group();
  const fillMat = new THREE.MeshBasicMaterial({ color: fill, polygonOffset: true, polygonOffsetFactor: 1 });
  const lineMat = new THREE.LineBasicMaterial({ color });
  model.parts.forEach((p) => {
    const m = new THREE.Mesh(p.mesh.geometry, fillMat);
    m.position.copy(p.mesh.position); m.rotation.copy(p.mesh.rotation);
    m.add(new THREE.LineSegments(new THREE.EdgesGeometry(p.mesh.geometry, 20), lineMat));
    g.add(m);
  });
  return g;
}

export function initViewer(el: HTMLElement) {
  const mode = el.dataset.mode as Mode;
  const kind = el.dataset.kind || 'sideboard';
  const material = el.dataset.material || 'eiche';
  const { renderer, scene, camera } = baseScene(el);
  if (kind === 'villa') { const t = initVilla(el, renderer, scene, camera); return runLoop(el, t, aoRenderer(renderer, scene, camera, el)); }
  if (kind === 'empfang') { const t = initReception(el, renderer, scene, camera); return runLoop(el, t, aoRenderer(renderer, scene, camera, el)); }
  if (kind === 'kueche') { const t = initKitchen(el, renderer, scene, camera); phoneZoom(el, camera, mode); return runLoop(el, t, aoRenderer(renderer, scene, camera, el)); }
  if (kind === 'greifer') { const t = initGripViewer(el, renderer, scene, camera); return runLoop(el, t, aoRenderer(renderer, scene, camera, el)); }
  if (kind === 'stuhl') return runLoop(el, initChair(el, renderer, scene, camera), aoRenderer(renderer, scene, camera, el));
  if (kind === 'schaedel') { const t = initSkull(el, renderer, scene, camera); return runLoop(el, t, aoRenderer(renderer, scene, camera, el)); }
  if (kind === 'schuh') return runLoop(el, initShoe(el, renderer, scene, camera), () => renderer.render(scene, camera));
  if (kind === 'earbuds') { const t = initEarbuds(el, renderer, scene, camera); return runLoop(el, t, aoRenderer(renderer, scene, camera, el)); }
  if (kind === 'ohr') return runLoop(el, initEarViewer(el, renderer, scene, camera), () => renderer.render(scene, camera));
  if (kind === 'villa' || kind === 'haus') renderer.toneMappingExposure = 1.05;
  const model = buildDemoModel(kind, material);
  scene.add(model.group);
  const center = frame(camera, model, mode === 'room' ? 2.6 : mode === 'explode' && (kind === 'ventil' || kind === 'geraet' || kind === 'haus' || kind === 'armatur') ? 2.6 : 2.1);
  let render = () => renderer.render(scene, camera);
  let tick: (t: number) => void = () => {};

  // drag-to-rotate (konfig) / orbit controls (orbit)
  if (mode === 'konfig' && kind === 'dusche') {
    // shower corner: look into the open corner, sway gently, drag to turn within a limited range
    camera.fov = 40; camera.updateProjectionMatrix();
    camera.position.set(1.75, 1.5, 3.05);
    camera.lookAt(-0.05, 1.02, -0.15);
    let dragging = false, lastX = 0, target = 0, t = 0;
    el.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (!dragging) return; target = Math.max(-0.55, Math.min(0.35, target + (e.clientX - lastX) * 0.004)); lastX = e.clientX; });
    el.addEventListener('pointerup', () => (dragging = false));
    tick = (dt) => {
      t += dt;
      const sway = dragging ? 0 : Math.sin(t * 0.35) * 0.12;
      model.group.rotation.y += (target + sway - model.group.rotation.y) * 0.06;
    };
    el.addEventListener('ad3d:tiles', ((e: CustomEvent<string>) => {
      gsap.fromTo(model.group.scale, { x: 0.985, y: 0.985, z: 0.985 }, { x: 1, y: 1, z: 1, duration: 0.5, ease: 'back.out(3)' });
      model.setTiles?.(e.detail);
    }) as EventListener);
  }

  if (mode === 'konfig' && kind !== 'dusche') {
    let dragging = false, lastX = 0, vel = 0.004;
    el.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (!dragging) return; vel = (e.clientX - lastX) * 0.004; lastX = e.clientX; });
    el.addEventListener('pointerup', () => (dragging = false));
    tick = () => { model.group.rotation.y += vel; if (!dragging) vel += (0.0025 - vel) * 0.03; };
    el.addEventListener('ad3d:material', ((e: CustomEvent<string>) => {
      gsap.fromTo(model.group.scale, { x: 0.97, y: 0.97, z: 0.97 }, { x: 1, y: 1, z: 1, duration: 0.5, ease: 'back.out(3)' });
      model.setMaterial(e.detail);
    }) as EventListener);
  }

  if (mode === 'orbit') {
    if (kind === 'walkin') { camera.position.set(2.6, 1.7, 3.4); center.set(0, 0.95, 0.45); camera.lookAt(center); }
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(center);
    controls.enableDamping = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.2;
    controls.enablePan = false;
    controls.minDistance = 1.5; controls.maxDistance = 8;
    controls.addEventListener('start', () => (controls.autoRotate = false));
    tick = () => controls.update();
    el.addEventListener('ad3d:material', ((e: CustomEvent<string>) => model.setMaterial(e.detail)) as EventListener);
    el.addEventListener('ad3d:length', ((e: CustomEvent<number>) => model.setLength?.(e.detail)) as EventListener);
    // AR: hand out the current configuration (material + length) as a binary glTF in real size (metres)
    el.addEventListener('ad3d:export', ((e: CustomEvent<(buf: ArrayBuffer) => void>) => {
      const clone = model.group.clone(true);
      clone.rotation.set(0, 0, 0);
      clone.updateMatrixWorld(true);
      new GLTFExporter().parseAsync(clone, { binary: true, maxTextureSize: 1024 }).then((r) => e.detail(r as ArrayBuffer));
    }) as EventListener);
  }

  if (mode === 'cube') {
    // a single glowing wooden cube for the CTA
    scene.remove(model.group);
    // same photoreal finish as the cubes of the start scene, bevelled edges catch the light
    const cube = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 4, 0.06), makeCubeMaterial(material));
    cube.castShadow = true;
    scene.add(cube);
    // warm accent rim light from behind
    const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#ff8a3d';
    const rim = new THREE.PointLight(accent, 14, 6);
    rim.position.set(-0.9, 0.4, -1.3);
    scene.add(rim);
    scene.children.forEach((o) => { if ((o as THREE.Mesh).material instanceof THREE.ShadowMaterial) o.visible = false; });
    camera.position.set(0, 0.6, 4.2);
    camera.lookAt(0, 0, 0);
    tick = (dt) => { cube.rotation.y += dt * 0.35; cube.rotation.x = 0.55 + Math.sin(performance.now() / 2400) * 0.06; cube.position.y = Math.sin(performance.now() / 1500) * 0.06; };
  }

  if (mode === 'compare') {
    const style = el.dataset.style === 'sketch' ? { line: '#1b1b1b', fill: '#ffffff' } : { line: '#3b4148', fill: '#c9ccd0' };
    const left = new THREE.Scene();
    left.background = new THREE.Color(style.fill === '#ffffff' ? '#ffffff' : '#dfe1e3');
    left.add(lineCopy(model, style.line, style.fill));
    let split = 0.5;
    el.addEventListener('ad3d:split', ((e: CustomEvent<number>) => { split = e.detail; }) as EventListener);
    model.group.rotation.y = -0.35;
    (left.children[0] as THREE.Group).rotation.y = -0.35;
    render = () => {
      const w = el.clientWidth, h = el.clientHeight, x = Math.round(w * split);
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, x, h); renderer.setViewport(0, 0, w, h);
      renderer.render(left, camera);
      renderer.setScissor(x, 0, w - x, h);
      renderer.render(scene, camera);
      renderer.setScissorTest(false);
    };
  }

  if (mode === 'room') {
    // a simple room with a niche – placeholder until a real customer photo is set in the CMS
    const wallMat = new THREE.MeshStandardMaterial({ color: '#ece7df', roughness: 1 });
    const floorMat = new THREE.MeshStandardMaterial({ color: '#cbb79a', roughness: 0.8 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), wallMat); back.position.set(0, 2, -0.35); back.receiveShadow = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.z = 2; floor.receiveShadow = true;
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4, 0.7), wallMat); sideL.position.set(-1.45, 2, 0); sideL.castShadow = sideL.receiveShadow = true;
    const sideR = sideL.clone(); sideR.position.x = 1.45;
    scene.add(back, floor, sideL, sideR);
    model.group.scale.set(1, 0, 1);
    let shown = false;
    el.addEventListener('ad3d:toggle', () => {
      shown = !shown;
      gsap.to(model.group.scale, { y: shown ? 1 : 0, duration: 1.1, ease: shown ? 'power3.out' : 'power2.in' });
    });
  }

  if (mode === 'explode' && kind === 'haus') {
    // look into the rooms from above, like an architectural cutaway
    camera.fov = 30; camera.updateProjectionMatrix();
    camera.position.set(1.2, 2.75, 1.5);
    camera.lookAt(0, 0.5, 0);
    model.setCutaway?.(true);
    // level switches: show or hide roof, upper and ground floor
    el.closest('section')?.querySelectorAll<HTMLButtonElement>('[data-level]').forEach((b) => b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on));
      model.setLevel?.(Number(b.dataset.level), on);
      el.querySelector<HTMLElement>(`[data-label="${b.dataset.level}"]`)?.toggleAttribute('hidden', !on);
    }));
  }
  phoneZoom(el, camera, mode);
  if (mode === 'explode') {
    const labels = [...el.querySelectorAll<HTMLElement>('[data-label]')];
    const state = { p: 0 };
    const section = el.closest('section') ?? el;
    gsap.to(state, { p: 1, ease: 'none', scrollTrigger: { trigger: section, start: 'top 70%', end: 'bottom 60%', scrub: 0.6 } });
    model.group.rotation.y = -0.5;
    tick = () => {
      model.parts.forEach((part) => part.mesh.position.copy(part.base).addScaledVector(part.offset, state.p));
      const r = el.getBoundingClientRect();
      labels.forEach((lab) => {
        const idx = Number(lab.dataset.label);
        const part = model.parts.find((p) => p.label === idx);
        if (!part) return;
        const v = part.mesh.getWorldPosition(new THREE.Vector3()).project(camera);
        lab.style.transform = `translate(${(v.x * 0.5 + 0.5) * r.width}px, ${(-v.y * 0.5 + 0.5) * r.height}px)`;
        lab.style.opacity = String(Math.min(1, Math.max(0, (state.p - 0.35) * 3)));
      });
    };
  }

  if (mode === 'fly') {
    let playing = true;
    el.addEventListener('ad3d:play', () => (playing = !playing));
    const r = Math.max(model.size.x, 1.6) * 1.9;
    let t = 0;
    tick = (dt) => {
      if (!playing) return;
      t += dt * 0.25;
      camera.position.set(Math.sin(t) * r, center.y + 0.4 + Math.sin(t * 0.7) * 0.5, Math.cos(t) * r);
      camera.lookAt(center);
    };
  }

  if ((kind === 'haus' && mode === 'explode') || kind === 'dusche' || kind === 'walkin') render = aoRenderer(renderer, scene, camera, el);
  runLoop(el, (dt) => tick(dt), () => render());
}

/** phones: exploded views without labels get 15 % more model on screen */
function phoneZoom(el: HTMLElement, camera: THREE.PerspectiveCamera, mode: string) {
  if (mode !== 'explode' || !matchMedia('(max-width: 900px)').matches) return;
  camera.zoom = 1.15; camera.updateProjectionMatrix();
}

/** Render only while the viewer is (nearly) visible. */
function runLoop(el: HTMLElement, tick: (dt: number) => void, render: () => void) {
  let running = false;
  const clock = new THREE.Clock();
  const loop = () => {
    if (!running) return;
    tick(clock.getDelta());
    render();
    requestAnimationFrame(loop);
  };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !running) { running = true; clock.getDelta(); loop(); }
    else if (!e.isIntersecting) running = false;
  }, { rootMargin: '200px' }).observe(el);
}

/** Lazy-initialise every [data-viewer] when it comes near the viewport. */
export function initViewers() {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      initViewer(e.target as HTMLElement);
    });
  }, { rootMargin: '400px' });
  document.querySelectorAll<HTMLElement>('[data-viewer]').forEach((el) => io.observe(el));
}
