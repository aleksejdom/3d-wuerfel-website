import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { buildDemoModel, type DemoModel } from './demo-model';

gsap.registerPlugin(ScrollTrigger);

/**
 * Scroll stage of the /3d-website landing page.
 * One WebGL canvas stays pinned (CSS sticky) while the text panels scroll past it:
 *  - a GLSL background (domain-warped noise in the current accent colour) and a GLSL scan ring under the object
 *  - a scrubbed GSAP timeline moves the camera through one pose per panel: turn, zoom, explode, beauty, configure
 *  - the last panels swap the object for one product per branch and tint the shaders in that branch's colour
 * Dragging turns the object at any time.
 */

interface Pose { rot: number; el: number; dist: number; explode: number; look: number; glow: number }
const TAU = Math.PI * 2;

const BG_FRAG = /* glsl */ `
  precision highp float;
  uniform vec2 uRes; uniform float uTime; uniform float uScroll; uniform vec3 uA; uniform vec3 uB; uniform vec2 uFocus;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
  void main() {
    vec2 uv = vUv; vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
    float t = uTime * 0.045 + uScroll * 1.6;
    vec2 q = vec2(fbm(p * 1.3 + t), fbm(p * 1.3 - t + 4.0));
    float n = fbm(p * 1.6 + q * 1.5 + vec2(0.0, t * 0.6));
    // soft light pool behind the object, flowing colour veils around it
    float pool = smoothstep(0.95, 0.0, length(p - uFocus));
    vec3 col = uB;
    col += uA * pow(n, 2.6) * 0.55;
    col += uA * pool * 0.16;
    col += vec3(1.0) * pow(pool, 3.0) * 0.035;
    // fine perspective grid that drifts with the scroll
    vec2 g = vec2(p.x / (0.55 + uv.y), 1.0 / (0.55 + uv.y) + t * 2.0);
    float grid = (1.0 - smoothstep(0.0, 0.035, abs(fract(g.x * 3.0) - 0.5))) + (1.0 - smoothstep(0.0, 0.05, abs(fract(g.y * 1.5) - 0.5)));
    col += uA * grid * 0.045 * smoothstep(0.55, 0.0, uv.y);
    col *= 1.0 - 0.55 * dot(p, p);                                   // vignette
    col += (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.022;             // grain against banding
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }`;

const RING_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime; uniform vec3 uA; uniform float uPulse;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);
    float rings = 1.0 - smoothstep(0.0, 0.035, abs(fract(r * 4.0 - uTime * 0.18) - 0.5));
    float ticks = step(0.86, fract(a / 6.2831853 * 72.0)) * (1.0 - smoothstep(0.0, 0.015, abs(r - 0.78)));
    float sweep = pow(max(0.0, cos(a - uTime * 0.7)), 24.0) * smoothstep(1.0, 0.2, r);
    float edge = 1.0 - smoothstep(0.0, 0.012, abs(r - 0.92));
    float alpha = (rings * 0.12 + ticks * 0.8 + sweep * 0.22 + edge * 0.55) * smoothstep(1.0, 0.86, r);
    alpha += smoothstep(0.75, 0.0, r) * 0.1 * (0.6 + uPulse);
    gl_FragColor = vec4(uA, alpha);
  }`;

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const VERT_FS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export interface LandingModel { key: string; kind: string; material: string; accent: string; options?: string[] }

export function initLanding(root: HTMLElement, models: LandingModel[]) {
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  const panels = [...root.querySelectorAll<HTMLElement>('[data-panel]')];
  const n = panels.length;
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); }
  catch { root.classList.add('no-webgl'); panels.forEach((p) => p.classList.add('is-active')); return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.autoClear = false;
  stage.prepend(renderer.domElement);

  // ---- background shader -------------------------------------------------
  const accent = new THREE.Color(models[0].accent);
  const bgU = { uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uScroll: { value: 0 }, uA: { value: accent.clone() }, uB: { value: new THREE.Color('#07080a') }, uFocus: { value: new THREE.Vector2(0.35, 0) } };
  const bgScene = new THREE.Scene(), bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: bgU, vertexShader: VERT_FS, fragmentShader: BG_FRAG, depthTest: false, depthWrite: false })));

  // ---- product scene -----------------------------------------------------
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  scene.add(new THREE.HemisphereLight('#ffffff', '#1a1c20', 0.5));
  const key = new THREE.DirectionalLight('#fff4e5', 2.2); key.position.set(3, 6, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(accent, 2.4); rim.position.set(-4, 2.5, -4); scene.add(rim);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);

  const ringU = { uTime: bgU.uTime, uA: { value: accent.clone() }, uPulse: { value: 0 } };
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.ShaderMaterial({ uniforms: ringU, vertexShader: VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = -0.01; scene.add(ring);
  // soft contact shadow so the object sits on the floor
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.ShaderMaterial({ vertexShader: VERT, transparent: true, depthWrite: false,
    fragmentShader: 'varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * pow(smoothstep(1.0, 0.0, r), 1.8)); }' }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = -0.005; scene.add(blob);

  // drifting light dust
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(260 * 3);
  for (let i = 0; i < 260; i++) { const a = Math.random() * TAU, r = 1.2 + Math.random() * 3.2; dustPos.set([Math.cos(a) * r, Math.random() * 3 - 0.3, Math.sin(a) * r], i * 3); }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: accent, size: 0.018, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const dust = new THREE.Points(dustGeo, dustMat); scene.add(dust);

  // ---- models: built on first use, normalised to one size ------------------
  const holder = new THREE.Group(); scene.add(holder);
  const cache = new Map<string, { wrap: THREE.Group; model: DemoModel; h: number }>();
  const get = (m: LandingModel) => {
    let hit = cache.get(m.key);
    if (!hit) {
      const model = buildDemoModel(m.kind, m.material);
      const box = new THREE.Box3().setFromObject(model.group), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const s = 1.55 / Math.max(size.x, size.y * 1.15, size.z);
      const wrap = new THREE.Group(); wrap.add(model.group);
      model.group.position.set(-c.x, -box.min.y, -c.z); wrap.scale.setScalar(s);
      hit = { wrap, model, h: size.y * s }; cache.set(m.key, hit);
    }
    return hit;
  };
  let current = get(models[0]), currentKey = models[0].key;
  holder.add(current.wrap);

  const setAccent = (hex: string) => {
    const c = new THREE.Color(hex);
    [bgU.uA.value, ringU.uA.value, rim.color, dustMat.color].forEach((t) => gsap.to(t, { r: c.r, g: c.g, b: c.b, duration: 0.9, ease: 'power2.out' }));
    root.style.setProperty('--s3d-accent', hex);
  };
  const show = (m: LandingModel) => {
    if (m.key === currentKey) return;
    currentKey = m.key;
    const next = get(m), prev = current;
    gsap.killTweensOf(holder.scale);
    gsap.to(holder.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.28, ease: 'power2.in', onComplete: () => {
      holder.remove(prev.wrap); holder.add(next.wrap); current = next;
      gsap.to(holder.scale, { x: 1, y: 1, z: 1, duration: 0.7, ease: 'back.out(1.6)' });
    } });
    gsap.fromTo(ringU.uPulse, { value: 1.6 }, { value: 0, duration: 1.1, ease: 'power2.out' });
    setAccent(m.accent);
  };

  // ---- poses: one per panel, joined by a scrubbed GSAP timeline -------------
  const S: Pose = { rot: 0.55, el: 0.26, dist: 1, explode: 0, look: 0.5, glow: 0 };
  const story: Pose[] = [
    { rot: 0.55, el: 0.26, dist: 1.0, explode: 0, look: 0.5, glow: 0 },             // hero
    { rot: 0.55 + TAU * 0.8, el: 0.2, dist: 1.0, explode: 0, look: 0.5, glow: 0 },   // drehen
    { rot: TAU * 1.2, el: 0.1, dist: 0.5, explode: 0, look: 0.62, glow: 0.2 },       // zoomen
    { rot: TAU * 1.42, el: 0.36, dist: 1.28, explode: 1, look: 0.55, glow: 0.4 },    // verstehen
    { rot: TAU * 1.78, el: 0.04, dist: 0.86, explode: 0, look: 0.48, glow: 1 },      // verlieben
    { rot: TAU * 2 + 0.55, el: 0.24, dist: 1.0, explode: 0, look: 0.5, glow: 0.2 },  // konfigurieren
  ];
  const poses: Pose[] = panels.map((_, i) => story[i] ?? { rot: TAU * 2 + 0.6 + (i % 2 ? -0.5 : 0.45), el: 0.2 + (i % 2) * 0.1, dist: i % 2 ? 1.0 : 1.1, explode: 0, look: 0.5, glow: 0.3 });
  Object.assign(S, poses[0]);

  let active = -1, manualMat = false;
  const firstBranch = panels.findIndex((p) => p.dataset.model && p.dataset.model !== models[0].key);
  const setActive = (i: number) => {
    if (i === active) return;
    active = i; manualMat = false;
    panels.forEach((p, k) => p.classList.toggle('is-active', k === i));
    root.dataset.step = String(i);
    root.style.setProperty('--s3d-progress', String(i / (n - 1)));
    const m = models.find((x) => x.key === panels[i].dataset.model) ?? models[0];
    show(m);
    if (m.key === models[0].key) setAccent(models[0].accent);
    root.querySelectorAll<HTMLElement>('[data-goto]').forEach((b) => b.setAttribute('aria-current', String(Number(b.dataset.goto) === i)));
  };

  const tl = gsap.timeline({
    defaults: { duration: 1, ease: 'power2.inOut' },
    scrollTrigger: {
      trigger: root, start: 'top top', end: 'bottom bottom', scrub: 0.9,
      onUpdate: (self) => {
        bgU.uScroll.value = self.progress;
        const f = self.progress * (n - 1);
        setActive(Math.round(f));
        // konfigurieren: the scroll position inside the panel walks through the finishes
        const cfg = panels.findIndex((p) => p.dataset.config !== undefined);
        if (cfg >= 0 && Math.round(f) === cfg && !manualMat) {
          const opts = models[0].options ?? [];
          const k = Math.min(opts.length - 1, Math.max(0, Math.floor((f - cfg + 0.5) * opts.length)));
          pickMaterial(opts[k], false);
        }
      },
    },
  });
  poses.slice(1).forEach((p) => tl.to(S, { ...p }));

  let matKey = models[0].material;
  function pickMaterial(k: string, manual: boolean) {
    if (!k || k === matKey) { if (manual) manualMat = true; return; }
    matKey = k; if (manual) manualMat = true;
    get(models[0]).model.setMaterial(k);
    gsap.fromTo(get(models[0]).wrap.rotation, { y: -0.25 }, { y: 0, duration: 0.7, ease: 'back.out(2)' });
    root.querySelectorAll<HTMLElement>('[data-mat]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mat === k)));
  }
  root.querySelectorAll<HTMLButtonElement>('[data-mat]').forEach((b) => b.addEventListener('click', () => pickMaterial(b.dataset.mat!, true)));
  root.querySelectorAll<HTMLButtonElement>('[data-goto]').forEach((b) => b.addEventListener('click', () => {
    const top = root.getBoundingClientRect().top + scrollY + (root.offsetHeight - innerHeight) * (Number(b.dataset.goto) / (n - 1));
    scrollTo({ top, behavior: 'smooth' });
  }));

  // ---- drag to turn ---------------------------------------------------------
  let drag = 0, dragVel = 0, dragging = false, lastX = 0;
  stage.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; stage.classList.add('is-drag'); });
  addEventListener('pointermove', (e) => { if (!dragging) return; dragVel = (e.clientX - lastX) * 0.006; drag += dragVel; lastX = e.clientX; });
  addEventListener('pointerup', () => { dragging = false; stage.classList.remove('is-drag'); });

  // ---- layout: object on the right on wide screens, in the upper half on phones
  let w = 1, h = 1, phone = false;
  const resize = () => {
    w = stage.clientWidth; h = stage.clientHeight; phone = w < 820;
    renderer.setSize(w, h, false);
    bgU.uRes.value.set(w, h);
    camera.aspect = w / h;
    if (phone) camera.setViewOffset(w, h, 0, h * 0.2, w, h); else camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
    camera.updateProjectionMatrix();
    bgU.uFocus.value.set(phone ? 0 : 0.2 * (w / h), phone ? 0.17 : 0);
  };
  new ResizeObserver(resize).observe(stage); resize();

  // ---- loop -------------------------------------------------------------------
  let visible = true, last = performance.now(), idle = 0, spin = 0;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { last = performance.now(); requestAnimationFrame(loop); } }).observe(root);
  const target = new THREE.Vector3();
  function loop(now: number) {
    if (!visible) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    bgU.uTime.value += dt;
    idle += dt; spin += dt * 0.05;
    if (!dragging) { drag += dragVel; dragVel *= 0.93; }
    const m = current.model;
    m.parts.forEach((p) => p.mesh.position.copy(p.base).addScaledVector(p.offset, S.explode));
    const hgt = current.h * (1 + S.explode * 0.35);
    target.set(0, hgt * S.look, 0);
    const R = (phone ? 8.8 : 5.0) * S.dist, a = S.rot + Math.sin(idle * 0.32) * 0.22 + drag;
    camera.position.set(Math.sin(a) * Math.cos(S.el) * R, target.y + Math.sin(S.el) * R, Math.cos(a) * Math.cos(S.el) * R);
    camera.lookAt(target);
    rim.intensity = 2.2 + S.glow * 3.2;
    scene.environmentIntensity = 0.75 + S.glow * 0.35;
    dust.rotation.y = -spin; blob.material.opacity = 1; blob.scale.setScalar(1 + S.explode * 0.5);
    renderer.clear();
    renderer.render(bgScene, bgCam);
    renderer.clearDepth();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  setActive(0);
  stage.dataset.ready = 'true';
  if (firstBranch > 0) setTimeout(() => models.slice(1, 3).forEach(get), 1500);   // warm up the first branch models
  requestAnimationFrame(loop);
  return { refresh: () => ScrollTrigger.refresh() };
}
