import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { aoRenderer } from './pbr';
import { buildEar, EAR_PARTS, EAR_LIFT, S, type EarPart } from './ear-model';

/**
 * "Ein Blick ins Ohr" (Medizin & Dental, section 04).
 * 1  pinna on a side section of the head
 * 2  "Ohr öffnen": the camera turns to the section, the front half fades away, ear canal, eardrum
 *    and ossicles move apart along the canal axis (short, so orientation is kept)
 * 3  a second tap puts everything back together: the closed section shows how the parts sit
 * Three clickable labels (and the parts themselves) explain Gehörgang, Trommelfell, Gehörknöchelchen.
 */
export function initEar(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('[data-ear-stage]')!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  stage.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight('#ffffff', '#d6dcd9', 0.55));
  const key = new THREE.DirectionalLight('#fff5ec', 1.9);
  key.position.set(2.2, 2.6, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.003;
  Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, near: 0.5, far: 8 });
  scene.add(key);
  const fill = new THREE.DirectionalLight('#e8f4ff', 0.6);
  fill.position.set(-1.5, 0.6, 1.2);
  scene.add(fill);

  const ear = buildEar();
  scene.add(ear.root);

  // dashed explosion axis along the ear canal
  const axisGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(EAR_LIFT * S, 0.3 * S, 0.36), new THREE.Vector3(EAR_LIFT * S, 0.3 * S, -0.5)]);
  const axisMat = new THREE.LineDashedMaterial({ color: '#2b8f72', dashSize: 0.02, gapSize: 0.014, transparent: true, opacity: 0 });
  const axis = new THREE.Line(axisGeo, axisMat);
  axis.computeLineDistances();
  scene.add(axis);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 20);
  const look = new THREE.Vector3();
  const CAM = {
    ear: { pos: new THREE.Vector3(0.95, 0.32, 2.45), look: new THREE.Vector3(-0.12, 0.0, -0.22) },
    section: { pos: new THREE.Vector3(1.38, 0.24, -0.16), look: new THREE.Vector3(0.0, 0.0, -0.4) },
  };
  camera.position.copy(CAM.ear.pos); look.copy(CAM.ear.look);

  // HTML overlay
  const hotspot = root.querySelector<HTMLButtonElement>('[data-ear-hotspot]')!;
  const labels = [...root.querySelectorAll<HTMLButtonElement>('.drain__label[data-ear-part]')];
  const pickers = [...root.querySelectorAll<HTMLButtonElement>('[data-ear-part]')];
  const toggle = root.querySelector<HTMLButtonElement>('[data-ear-toggle]')!;
  const reset = root.querySelector<HTMLButtonElement>('[data-ear-reset]')!;
  const title = root.querySelector<HTMLElement>('[data-ear-title]')!;
  const text = root.querySelector<HTMLElement>('[data-ear-text]')!;
  const steps = [...root.querySelectorAll<HTMLElement>('[data-ear-step]')];
  const intro = { title: title.textContent ?? '', text: text.textContent ?? '' };

  const st = { cut: 0, ex: 0, mode: 'closed' as 'closed' | 'apart' | 'together' };
  const apply = () => { ear.setCut(st.cut); ear.setExplode(st.ex); axisMat.opacity = st.ex * 0.8; };
  const setStep = (n: number) => steps.forEach((s) => s.classList.toggle('is-on', Number(s.dataset.earStep) <= n));
  const setMode = (m: typeof st.mode) => {
    st.mode = m;
    toggle.textContent = m === 'closed' ? 'Ohr öffnen' : m === 'apart' ? 'Zusammensetzen' : 'Wieder auseinander';
    root.classList.toggle('is-open', m !== 'closed');
    hotspot.classList.toggle('is-hidden', m !== 'closed');
    reset.disabled = m === 'closed';
    setStep(m === 'closed' ? 1 : m === 'apart' ? 2 : 3);
  };

  let selected: EarPart | null = null;
  const select = (k: EarPart | null) => {
    selected = k;
    pickers.forEach((l) => l.setAttribute('aria-pressed', String(l.dataset.earPart === k)));
    (Object.keys(ear.parts) as EarPart[]).forEach((p) => ear.parts[p].forEach((m) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.emissive.set(p === k ? '#1f9e7a' : '#000000');
      mat.emissiveIntensity = p === k ? 0.6 : 0;
    }));
    if (k) { title.textContent = EAR_PARTS[k].label; text.textContent = EAR_PARTS[k].text; }
    else { title.textContent = intro.title; text.textContent = intro.text; }
  };

  let tl: gsap.core.Timeline | null = null;
  const run = (fn: (t: gsap.core.Timeline) => void) => { tl?.kill(); tl = gsap.timeline({ onUpdate: apply }); fn(tl); };
  const xyz = (v: THREE.Vector3) => ({ x: v.x, y: v.y, z: v.z });

  const open = () => {
    setMode('apart');
    run((t) => t
      .to(camera.position, { ...xyz(CAM.section.pos), duration: 1.5, ease: 'power3.inOut' }, 0)
      .to(look, { ...xyz(CAM.section.look), duration: 1.5, ease: 'power3.inOut' }, 0)
      .to(st, { cut: 1, duration: 1.0, ease: 'power2.inOut' }, 0.55)
      .to(st, { ex: 1, duration: 0.75, ease: 'power3.out' }, 1.45)
      .add(() => { if (!selected) text.textContent = 'Tippen Sie auf eine Beschriftung oder direkt auf das Modell.'; }));
  };
  const together = () => { setMode('together'); run((t) => t.to(st, { ex: 0, duration: 0.7, ease: 'power3.inOut' })); };
  const apart = () => { setMode('apart'); run((t) => t.to(st, { ex: 1, duration: 0.7, ease: 'power3.out' })); };
  const close = () => {
    setMode('closed');
    select(null);
    run((t) => t
      .to(st, { ex: 0, duration: 0.5, ease: 'power2.inOut' }, 0)
      .to(st, { cut: 0, duration: 0.9, ease: 'power2.inOut' }, 0.35)
      .to(camera.position, { ...xyz(CAM.ear.pos), duration: 1.4, ease: 'power3.inOut' }, 0.5)
      .to(look, { ...xyz(CAM.ear.look), duration: 1.4, ease: 'power3.inOut' }, 0.5));
  };

  toggle.addEventListener('click', () => (st.mode === 'closed' ? open() : st.mode === 'apart' ? together() : apart()));
  hotspot.addEventListener('click', open);
  reset.addEventListener('click', close);
  pickers.forEach((l) => l.addEventListener('click', () => { if (st.mode === 'closed') open(); select(l.dataset.earPart as EarPart); }));

  const ray = new THREE.Raycaster();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hits = ray.intersectObject(ear.root, true).filter((h) => h.object.visible);
    if (st.mode === 'closed') { if (hits.length) open(); return; }
    const hit = hits.find((h) => h.object.userData.part);
    if (hit) select(hit.object.userData.part as EarPart);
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
  setMode('closed');

  const project = (v: THREE.Vector3, el: HTMLElement) => {
    const p = v.clone().project(camera);
    el.style.transform = `translate(${(p.x * 0.5 + 0.5) * stage.clientWidth}px, ${(-p.y * 0.5 + 0.5) * stage.clientHeight}px)`;
  };
  const draw = aoRenderer(renderer, scene, camera, stage);
  let running = false;
  const loop = () => {
    if (!running) return;
    requestAnimationFrame(loop);
    camera.lookAt(look);
    draw();
    project(new THREE.Vector3(0.0, 0.0, 0.06), hotspot);
    labels.forEach((el) => project(ear.anchor(el.dataset.earPart as EarPart), el));
  };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !running) { running = true; loop(); }
    else if (!e.isIntersecting) running = false;
  }, { rootMargin: '200px' }).observe(stage);
}
