import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { aoRenderer } from './pbr';
import { buildGripper, GRIP_PARTS, UP, type GripPart, type Pose } from './gripper-model';

/**
 * "Ein Greifer, der sich zerlegt und wieder zugreift" (Metall & Maschinenbau, section 04).
 * 1  the gripper picks up a workpiece
 * 2  "Innenleben zeigen": it sets the part down, the housing opens: piston, guide and jaws show
 * 3  "Öffnen / Schließen": the piston stroke drives both jaws via the wedge hook
 * 4  "Zusammenbauen": the housing closes and the gripper picks the workpiece up again
 */
export function initGrip(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('[data-grip-stage]')!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  stage.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;
  scene.add(new THREE.HemisphereLight('#ffffff', '#3a3c40', 0.5));
  const key = new THREE.DirectionalLight('#fff4ea', 2.4);
  key.position.set(2.2, 3.2, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.012; key.shadow.bias = -0.0005;
  Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.5, far: 9 });
  scene.add(key);
  const rim = new THREE.DirectionalLight('#ffb27a', 1.1);
  rim.position.set(-2.4, 1.4, -1.6);
  scene.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.32 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.46; floor.receiveShadow = true;
  scene.add(floor);

  const g = buildGripper();
  g.root.position.y = -0.12;
  scene.add(g.root);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
  const look = new THREE.Vector3();
  const CAM = {
    work: { pos: new THREE.Vector3(1.9, 0.72, 2.95), look: new THREE.Vector3(0, 0.1, 0) },
    inside: { pos: new THREE.Vector3(2.55, 0.85, 1.95), look: new THREE.Vector3(0, 0.22, 0) },
  };
  camera.position.copy(CAM.work.pos); look.copy(CAM.work.look);

  const labels = [...root.querySelectorAll<HTMLButtonElement>('.drain__label[data-grip-part]')];
  const pickers = [...root.querySelectorAll<HTMLButtonElement>('[data-grip-part]')];
  const toggle = root.querySelector<HTMLButtonElement>('[data-grip-toggle]')!;
  const move = root.querySelector<HTMLButtonElement>('[data-grip-move]')!;
  const title = root.querySelector<HTMLElement>('[data-grip-title]')!;
  const text = root.querySelector<HTMLElement>('[data-grip-text]')!;
  const steps = [...root.querySelectorAll<HTMLElement>('[data-grip-step]')];
  const intro = { title: title.textContent ?? '', text: text.textContent ?? '' };

  const pose: Pose = { lift: UP, stroke: 0, explode: 0, carry: false };
  const apply = () => g.setPose(pose);
  let mode: 'busy' | 'assembled' | 'open' = 'busy';
  const setStep = (n: number) => steps.forEach((s) => s.classList.toggle('is-on', Number(s.dataset.gripStep) <= n));
  const setMode = (m: typeof mode) => {
    mode = m;
    toggle.disabled = m === 'busy';
    move.disabled = m !== 'open';
    toggle.textContent = m === 'open' ? 'Zusammenbauen' : 'Innenleben zeigen';
    root.classList.toggle('is-open', m === 'open');
  };

  let selected: GripPart | null = null;
  const select = (k: GripPart | null) => {
    selected = k;
    pickers.forEach((l) => l.setAttribute('aria-pressed', String(l.dataset.gripPart === k)));
    (Object.keys(g.parts) as GripPart[]).forEach((p) => g.parts[p].forEach((m) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.emissive.set(p === k ? '#ff6a1a' : '#000000');
      mat.emissiveIntensity = p === k ? 0.35 : 0;
    }));
    if (k) { title.textContent = GRIP_PARTS[k].label; text.textContent = GRIP_PARTS[k].text; }
    else { title.textContent = intro.title; text.textContent = intro.text; }
  };

  let tl: gsap.core.Timeline | null = null;
  const run = (fn: (t: gsap.core.Timeline) => void, done: () => void) => { tl?.kill(); tl = gsap.timeline({ onUpdate: apply, onComplete: done }); fn(tl); };
  const xyz = (v: THREE.Vector3) => ({ x: v.x, y: v.y, z: v.z });

  const pick = (t: gsap.core.Timeline, at = 0) => t
    .to(pose, { lift: 0, duration: 0.9, ease: 'power2.inOut' }, at)
    .to(pose, { stroke: 1, duration: 0.45, ease: 'power2.in' }, at + 0.95)
    .add(() => { pose.carry = true; }, at + 1.4)
    .to(pose, { lift: UP, duration: 0.9, ease: 'power2.inOut' }, at + 1.5);
  const place = (t: gsap.core.Timeline, at = 0) => t
    .to(pose, { lift: 0, duration: 0.9, ease: 'power2.inOut' }, at)
    .add(() => { pose.carry = false; }, at + 0.9)
    .to(pose, { stroke: 0, duration: 0.4, ease: 'power2.out' }, at + 0.95)
    .to(pose, { lift: UP, duration: 0.8, ease: 'power2.inOut' }, at + 1.4);

  const start = () => { setMode('busy'); setStep(1); run((t) => pick(t, 0.3), () => setMode('assembled')); };
  const openUp = () => {
    setMode('busy'); setStep(2);
    run((t) => {
      place(t, 0);
      t.to(camera.position, { ...xyz(CAM.inside.pos), duration: 1.6, ease: 'power3.inOut' }, 1.6)
        .to(look, { ...xyz(CAM.inside.look), duration: 1.6, ease: 'power3.inOut' }, 1.6)
        .to(pose, { explode: 1, duration: 1.1, ease: 'power3.out' }, 2.0);
    }, () => { setMode('open'); if (!selected) text.textContent = 'Tippen Sie auf „Öffnen / Schließen“ oder auf ein Bauteil.'; });
  };
  const assemble = () => {
    setMode('busy'); setStep(4); select(null);
    run((t) => {
      t.to(pose, { stroke: 0, duration: 0.35 }, 0)
        .to(pose, { explode: 0, duration: 1.0, ease: 'power3.inOut' }, 0.2)
        .to(camera.position, { ...xyz(CAM.work.pos), duration: 1.5, ease: 'power3.inOut' }, 0.4)
        .to(look, { ...xyz(CAM.work.look), duration: 1.5, ease: 'power3.inOut' }, 0.4);
      pick(t, 1.4);
    }, () => { setMode('assembled'); setStep(1); });
  };
  const jaw = () => {
    setStep(3);
    tl?.kill();
    tl = gsap.timeline({ onUpdate: apply });
    tl.to(pose, { stroke: pose.stroke > 0.5 ? 0 : 1, duration: 0.7, ease: 'power2.inOut' });
  };

  toggle.addEventListener('click', () => (mode === 'open' ? assemble() : mode === 'assembled' ? openUp() : null));
  move.addEventListener('click', () => mode === 'open' && jaw());
  pickers.forEach((l) => l.addEventListener('click', () => select(l.dataset.gripPart as GripPart)));
  const ray = new THREE.Raycaster();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObject(g.root, true).find((h) => h.object.userData.part);
    if (hit) select(hit.object.userData.part as GripPart);
  });

  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage);
  resize();
  apply();
  setMode('busy');

  const project = (p: THREE.Vector3, el: HTMLElement) => {
    const q = p.clone().add(g.root.position).project(camera);
    el.style.transform = `translate(${(q.x * 0.5 + 0.5) * stage.clientWidth}px, ${(-q.y * 0.5 + 0.5) * stage.clientHeight}px)`;
  };
  let running = false, started = false;
  const draw = aoRenderer(renderer, scene, camera, stage);
  const loop = () => {
    if (!running) return;
    requestAnimationFrame(loop);
    camera.lookAt(look);
    draw();
    labels.forEach((el) => project(g.anchor(el.dataset.gripPart as GripPart), el));
  };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !running) { running = true; loop(); if (!started) { started = true; start(); } }
    else if (!e.isIntersecting) running = false;
  }, { rootMargin: '0px', threshold: 0.35 }).observe(stage);
}
