import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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
  uniform vec2 uRes; uniform float uTime; uniform float uScroll; uniform vec3 uA; uniform vec3 uB; uniform vec2 uFocus; uniform float uBoost; uniform float uSky; uniform vec3 uSkyC; uniform float uRoom;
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
    col += uA * pow(n, 2.6 - uBoost * 1.1) * (0.55 + uBoost * 0.9);
    col += uA.gbr * pow(fbm(p * 2.4 - q + t), 3.0) * uBoost * 0.7;
    col += uA * pool * 0.16;
    col += vec3(1.0) * pow(pool, 3.0) * 0.035;
    // fine perspective grid that drifts with the scroll
    vec2 g = vec2(p.x / (0.55 + uv.y), 1.0 / (0.55 + uv.y) + t * 2.0);
    float grid = (1.0 - smoothstep(0.0, 0.035, abs(fract(g.x * 3.0) - 0.5))) + (1.0 - smoothstep(0.0, 0.05, abs(fract(g.y * 1.5) - 0.5)));
    col += uA * grid * 0.045 * smoothstep(0.55, 0.0, uv.y);
    col *= 1.0 - 0.55 * dot(p, p);                                   // vignette
    // evening sky for full street scenes: haze at the horizon, deep blue above, a few soft clouds
    vec3 sky = mix(uSkyC, vec3(0.035, 0.06, 0.11), smoothstep(0.42, 1.0, uv.y));
    sky += vec3(0.20, 0.12, 0.07) * smoothstep(0.75, 0.40, uv.y) * smoothstep(0.30, 0.46, uv.y) * 0.5;
    sky += vec3(0.05, 0.06, 0.08) * smoothstep(0.45, 0.8, fbm(p * vec2(1.4, 3.2) + vec2(uTime * 0.006, 0.0))) * smoothstep(0.45, 0.9, uv.y);
    col = mix(col, sky, uSky);
    col = mix(col, vec3(0.016, 0.016, 0.02) * (1.0 - 0.5 * dot(p, p)), uRoom);     // darkened room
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

export interface LandingModel { key: string; src: string; hide?: string[]; labels?: { match?: string; at?: [number, number, number]; text: string }[]; focusZoom?: number; yaw?: [number, number]; still?: boolean; frameSkip?: string[]; scene?: boolean; room?: boolean; textures?: { material: string; src: string }[]; xray?: string[]; variants?: { key: string; variant?: string; tint?: string }[] }
interface Loaded { wrap: THREE.Group; h: number; parts: { mesh: THREE.Object3D; base: THREE.Vector3; offset: THREE.Vector3 }[]; setVariant: (k: string) => void; wire: THREE.Group; tags: Tag[]; xray: THREE.Mesh[]; zoom: number; span: number; yaw?: [number, number]; still?: boolean; scene?: boolean; room?: boolean }
interface Tag { el: HTMLButtonElement; mesh: THREE.Object3D; at: THREE.Vector3; line: SVGLineElement; dot: SVGCircleElement; ax: number; ay: number; y: number }

export function initLanding(root: HTMLElement, models: LandingModel[]) {
  const stage = root.querySelector<HTMLElement>('[data-stage]')!;
  const panels = [...root.querySelectorAll<HTMLElement>('[data-panel]')];
  const n = panels.length;
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); }
  catch { root.classList.add('no-webgl'); panels.forEach((p) => p.classList.add('is-active')); return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.autoClear = false;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;   // static scenes: rendered once
  stage.prepend(renderer.domElement);

  // ---- background shader -------------------------------------------------
  const accent = new THREE.Color(panels[0].dataset.accent || '#8FF0CE');
  const bgU = { uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uScroll: { value: 0 }, uA: { value: accent.clone() }, uB: { value: new THREE.Color('#07080a') }, uFocus: { value: new THREE.Vector2(0.35, 0) }, uBoost: { value: 0 }, uSky: { value: 0 }, uRoom: { value: 0 }, uSkyC: { value: new THREE.Color('#2b3442') } };
  const bgScene = new THREE.Scene(), bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: bgU, vertexShader: VERT_FS, fragmentShader: BG_FRAG, depthTest: false, depthWrite: false })));

  // ---- product scene -----------------------------------------------------
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;
  scene.add(new THREE.HemisphereLight('#ffffff', '#1a1c20', 0.35));
  const key = new THREE.DirectionalLight('#fff4e5', 2.4); key.position.set(3, 6, 4); scene.add(key);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012;
  Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.4, bottom: -1.2, near: 0.5, far: 22 }); key.shadow.camera.updateProjectionMatrix();
  // darkened room: one soft spot that follows the pointer, a faint rim and a dark floor to catch light and shadow
  const spot = new THREE.SpotLight('#ffe6c8', 0, 14, 0.5, 0.9, 1.5); spot.visible = false; spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0006; spot.shadow.normalBias = 0.02; spot.shadow.camera.near = 0.3; spot.shadow.camera.far = 12;
  scene.add(spot, spot.target);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.MeshStandardMaterial({ color: '#232326', roughness: 0.92, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; floor.receiveShadow = true; floor.visible = false; scene.add(floor);
  const hemi = scene.children.find((c) => (c as THREE.HemisphereLight).isHemisphereLight) as THREE.HemisphereLight;
  const texL = new THREE.TextureLoader();
  const marble = () => {
    const base = texL.load('/models/tex/atlas-base.jpg'), rough = texL.load('/models/tex/atlas-rough.jpg');
    [base, rough].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }); base.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshPhysicalMaterial({ color: '#f1e9da', vertexColors: true, roughness: 0.62, clearcoat: 0.18, clearcoatRoughness: 0.45 });
    mat.onBeforeCompile = (sh) => {            // the baked maps have no UVs on this mesh, so stone colour and gloss are projected from three sides
      sh.uniforms.uBase = { value: base }; sh.uniforms.uRough = { value: rough };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position; vON = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uBase; uniform sampler2D uRough; varying vec3 vOP; varying vec3 vON;
          vec3 tri(sampler2D t) { vec3 w = pow(abs(normalize(vON)), vec3(4.0)); w /= (w.x + w.y + w.z); vec3 q = vOP * 0.55;
            return texture2D(t, q.zy).rgb * w.x + texture2D(t, q.xz).rgb * w.y + texture2D(t, q.xy).rgb * w.z; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 stone = tri(uBase); diffuseColor.rgb *= mix(vec3(1.0), stone * 1.22, 0.85);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor * (0.55 + 0.75 * tri(uRough).g), 0.18, 1.0);`);
    };
    return mat;
  };
  const SKY = new THREE.Color('#2b3442'), fog = new THREE.Fog(SKY, 7, 24);        // street scenes fade into an evening sky
  const rim = new THREE.DirectionalLight(accent, 2.2); rim.position.set(-4, 2.5, -4); scene.add(rim);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);

  const ringU = { uTime: bgU.uTime, uA: { value: accent.clone() }, uPulse: { value: 0 } };
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.ShaderMaterial({ uniforms: ringU, vertexShader: VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = -0.01; scene.add(ring);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.ShaderMaterial({ vertexShader: VERT, transparent: true, depthWrite: false,
    fragmentShader: 'varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * pow(smoothstep(1.0, 0.0, r), 1.8)); }' }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = -0.005; scene.add(blob);

  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(260 * 3);
  for (let i = 0; i < 260; i++) { const a = Math.random() * TAU, r = 1.2 + Math.random() * 3.2; dustPos.set([Math.cos(a) * r, Math.random() * 3 - 0.3, Math.sin(a) * r], i * 3); }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: accent, size: 0.018, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const dust = new THREE.Points(dustGeo, dustMat); scene.add(dust);

  // ---- models: real GLBs, normalised to one size; a cut plane separates render and wireframe ----
  // real surface is kept below the plane, the wireframe twin above it
  const cutReal = new THREE.Plane(new THREE.Vector3(0, -1, 0), 99), cutWire = new THREE.Plane(new THREE.Vector3(0, 1, 0), -99);
  const wireMat = new THREE.MeshBasicMaterial({ color: accent, wireframe: true, transparent: true, opacity: 0.55, clippingPlanes: [cutWire] });
  const scan = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.78, 64), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  scan.rotation.x = -Math.PI / 2; scene.add(scan);
  // x-ray look for covering parts: only the silhouette glows, what lies underneath stays fully visible
  const xrayMat = new THREE.ShaderMaterial({
    uniforms: { uA: { value: accent.clone() }, uO: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uA; uniform float uO; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.7); gl_FragColor = vec4(mix(uA, vec3(1.0), f * 0.45), (0.05 + f * 0.8) * uO); }',
  });
  const holder = new THREE.Group(); scene.add(holder);
  // models change behind a short fade, never by scaling
  const veil = document.createElement('div'); veil.className = 's3d__veil'; veil.setAttribute('aria-hidden', 'true'); renderer.domElement.after(veil);
  // exploded view: labels sit in a tidy column with leader lines; a click zooms softly onto the part
  const SVGNS = 'http://www.w3.org/2000/svg';
  const leaders = document.createElementNS(SVGNS, 'svg'); leaders.setAttribute('class', 's3d__leaders'); leaders.setAttribute('aria-hidden', 'true'); stage.append(leaders);
  let focusTag: Tag | null = null;
  const F = { k: 0 }, focusPos = new THREE.Vector3();
  function setFocus(t: Tag | null) {
    if (t === focusTag) return;
    focusTag = t;
    gsap.to(F, { k: t ? 1 : 0, duration: 1.2, ease: 'power2.inOut', overwrite: true });
    root.querySelectorAll('.s3d__tag').forEach((b) => b.setAttribute('aria-pressed', String(!!t && b === t.el)));
    root.classList.toggle('has-focus', !!t);
  }
  const loader = new GLTFLoader();
  const pct = root.querySelector<HTMLElement>('[data-load-pct]');
  const cache = new Map<string, Promise<Loaded>>();
  const prep = (m: THREE.Material) => {
    m.clippingPlanes = [cutReal];
    const sm = m as THREE.MeshStandardMaterial;      // leaf cards: cut-out instead of blending, so they sort correctly
    if (m.name.startsWith('U_')) sm.side = THREE.FrontSide;      // surroundings are one-sided: seen from behind or inside, walls drop away
    if (sm.transparent && sm.map && sm.opacity === 1) { sm.transparent = false; sm.alphaTest = 0.5; sm.depthWrite = true; sm.side = THREE.DoubleSide; }
    return m;
  };
  const load = (m: LandingModel) => {
    let hit = cache.get(m.key);
    if (!hit) {
      hit = loader.loadAsync(m.src, (e) => {
        if (m !== models[0] || !pct) return;
        const total = e.total || Number(pct.dataset.bytes) || 0;
        if (total) pct.textContent = String(Math.min(99, Math.round((e.loaded / total) * 100))).padStart(3, '0');
      }).then(async (gltf) => {
        const model = gltf.scene;
        const meshes: THREE.Mesh[] = [];
        model.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
        meshes.filter((o) => m.hide?.some((h) => o.name.includes(h))).forEach((o) => { o.visible = false; });
        const shown = meshes.filter((o) => o.visible);
        model.updateMatrixWorld(true);
        const box = new THREE.Box3(); shown.filter((o) => !m.frameSkip?.some((k) => o.name.includes(k))).forEach((o) => box.expandByObject(o));
        if (m.room) { const mm = prep(marble()); shown.forEach((o) => { o.material = mm; o.castShadow = o.receiveShadow = true; }); }
        if (m.scene) shown.forEach((o) => { const mt = o.material as THREE.MeshStandardMaterial; o.receiveShadow = true; o.castShadow = !(mt.transparent && mt.opacity < 1); });
        const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        const s = 1.55 / Math.max(size.x, size.y * 1.1, size.z);
        const wrap = new THREE.Group(); wrap.add(model);
        model.position.set(-c.x, -box.min.y, -c.z); wrap.scale.setScalar(s);
        // parts drift away from the model centre when exploded (never below the floor)
        const parts = shown.map((mesh, i) => {
          const pc = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3()).sub(c);
          const dir = new THREE.Vector3(pc.x, Math.max(pc.y, 0), pc.z);
          if (dir.lengthSq() < 1e-8) dir.set(0, 0, 0); else dir.normalize();
          const world = dir.multiplyScalar((0.42 + (i % 3) * 0.08) / s);
          const parentInv = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().copy(mesh.parent!.matrixWorld).invert());
          return { mesh, base: mesh.position.clone(), offset: world.applyMatrix3(parentInv) };
        });
        // material variants (KHR_materials_variants) plus optional tinted clones
        const vnames: string[] = (gltf.userData?.gltfExtensions?.KHR_materials_variants?.variants ?? []).map((v: { name: string }) => v.name);
        const table = new Map<THREE.Mesh, Record<string, THREE.Material>>();
        await Promise.all(shown.map(async (mesh) => {
          const rec: Record<string, THREE.Material> = { __base: prep(mesh.material as THREE.Material) };
          const maps = mesh.userData?.gltfExtensions?.KHR_materials_variants?.mappings ?? [];
          for (const mp of maps) {
            const mat = prep(await gltf.parser.getDependency('material', mp.material) as THREE.Material);
            for (const vi of mp.variants) rec[vnames[vi]] = mat;
          }
          table.set(mesh, rec);
        }));
        // sharper replacement textures (e.g. window backdrops) are streamed in after the model
        m.textures?.forEach((t) => new THREE.TextureLoader().load(t.src, (tex) => {
          tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
          shown.forEach((mesh) => { const mat = mesh.material as THREE.MeshStandardMaterial; if (mat.name === t.material) { mat.map = tex; mat.emissiveMap = tex; mat.emissiveIntensity = 1.15; mat.needsUpdate = true; } });
        }));
        const first = m.variants?.[0];
        const setVariant = (k: string) => {
          const v = m.variants?.find((x) => x.key === k); if (!v) return;
          table.forEach((rec, mesh) => {
            const src = rec[v.variant ?? first?.variant ?? '__base'] ?? rec.__base;
            if (v.tint && /fabric/i.test(mesh.name + (src.name ?? ''))) {
              const id = `__tint_${v.key}`;
              if (!rec[id]) { const t = (src as THREE.MeshPhysicalMaterial).clone(); t.map = null; t.color.set(v.tint); t.sheenColor?.set(v.tint).multiplyScalar(1.6); rec[id] = prep(t); }
              mesh.material = rec[id];
            } else mesh.material = src;
            mesh.userData.real = mesh.material;
          });
        };
        const wire = new THREE.Group();
        shown.forEach((mesh) => { const w = new THREE.Mesh(mesh.geometry, wireMat); mesh.add(w); wire.add(new THREE.Object3D()); w.userData.wire = true; w.visible = false; });
        const wires: THREE.Object3D[] = []; model.traverse((o) => { if (o.userData.wire) wires.push(o); });
        (wire as THREE.Group & { list: THREE.Object3D[] }).list = wires;
        // part labels that follow the pieces in the exploded view
        const tags = (m.labels ?? []).flatMap((l) => {
          const mesh: THREE.Object3D | undefined = l.at ? model : shown.find((o) => o.name.toLowerCase().includes(l.match ?? '~')); if (!mesh) return [];
          const el = document.createElement('button'); el.type = 'button'; el.className = 's3d__tag'; el.textContent = l.text;
          el.setAttribute('aria-pressed', 'false'); el.setAttribute('aria-label', `${l.text}: heranzoomen`); el.style.visibility = 'hidden'; stage.append(el);
          const line = document.createElementNS(SVGNS, 'line'), dot = document.createElementNS(SVGNS, 'circle');
          dot.setAttribute('r', '4'); line.style.display = 'none'; dot.style.display = 'none'; leaders.append(line, dot);
          let at = new THREE.Vector3();
          if (l.at) at.fromArray(l.at); else { const g = (mesh as THREE.Mesh).geometry; g.computeBoundingBox(); at = g.boundingBox!.getCenter(at); }
          const tag: Tag = { el, mesh, at, line, dot, ax: 0, ay: 0, y: 0 };
          el.addEventListener('pointerdown', (e) => e.stopPropagation());
          el.addEventListener('click', () => setFocus(focusTag === tag ? null : tag));
          return [tag];
        });
        shown.forEach((o) => { o.userData.real = o.material; });
        const xray = shown.filter((o) => m.xray?.some((x) => o.name.toLowerCase().includes(x)));
        return { wrap, h: size.y * s, parts, setVariant, wire, tags, xray, zoom: m.focusZoom ?? 0.45, span: Math.max(size.x, size.z) * s, yaw: m.yaw, still: m.still, scene: m.scene, room: m.room };
      });
      cache.set(m.key, hit);
    }
    return hit;
  };

  let current: Loaded | null = null, wantKey = '';
  const setAccent = (hex: string) => {
    const c = new THREE.Color(hex);
    [bgU.uA.value, ringU.uA.value, rim.color, dustMat.color, wireMat.color, xrayMat.uniforms.uA.value as THREE.Color, (scan.material as THREE.MeshBasicMaterial).color].forEach((t) => gsap.to(t, { r: c.r, g: c.g, b: c.b, duration: 0.9, ease: 'power2.out' }));
    root.style.setProperty('--s3d-accent', hex);
  };
  const show = (m: LandingModel) => {
    if (m.key === wantKey) return;
    wantKey = m.key;
    load(m).then((next) => {
      if (wantKey !== m.key || current === next) return;
      const prev = current;
      const swap = () => {
        if (prev) { holder.remove(prev.wrap); prev.tags.forEach((t) => { t.el.style.opacity = '0'; t.el.style.visibility = 'hidden'; t.line.style.display = 'none'; t.dot.style.display = 'none'; }); }
        next.tags.forEach((t) => { t.line.style.display = ''; t.dot.style.display = ''; });
        holder.add(next.wrap); current = next; measure();
        const st = !!next.scene, rm = !!next.room;                 // a full scene brings its own ground and sky: no stage ring, dust or blob shadow
        ring.visible = blob.visible = dust.visible = !st && !rm; scene.fog = st ? fog : null;
        floor.visible = spot.visible = rm; bgU.uRoom.value = rm ? 1 : 0; hemi.intensity = rm ? 0.03 : 0.35; renderer.shadowMap.autoUpdate = rm;
        bgU.uSky.value = st ? 1 : 0;
        scene.environmentIntensity = rm ? 0.035 : st ? 0.5 : 0.9; key.intensity = rm ? 0 : st ? 1.7 : 2.4; key.castShadow = !rm;
        renderer.shadowMap.needsUpdate = true; setTimeout(() => { renderer.shadowMap.needsUpdate = true; }, 400); root.dataset.model = m.key; stage.dataset.ready = 'true';
        gsap.fromTo(ringU.uPulse, { value: 1.6 }, { value: 0, duration: 1.1, ease: 'power2.out' });
        gsap.to(veil, { opacity: 0, duration: 0.55, ease: 'power1.out', delay: 0.05 });
      };
      gsap.killTweensOf(veil);
      if (prev) gsap.to(veil, { opacity: 1, duration: 0.28, ease: 'power1.in', onComplete: swap }); else swap();
    });
  };

  // ---- poses: one per panel (data-pose), joined by a scrubbed GSAP timeline ----
  interface P extends Pose { wire: number; boost: number; xray: number; tags: number; pd?: number }
  const POSES: Record<string, P> = {
    hero:    { rot: 0.5, el: 0.08, dist: 0.92, explode: 0, look: 0.5, glow: 0, wire: 0, tags: 1, xray: 0, boost: 0 },
    header:  { rot: 0.5, el: 0.18, dist: 1.0, explode: 0, look: 0.5, glow: 0.4, wire: 0, tags: 0, xray: 0, boost: 0.15 },
    viewer:  { rot: 1.0, el: 0.16, dist: 0.44, explode: 0, look: 0.74, glow: 0.2, wire: 0, tags: 0, xray: 0, boost: 0 },
    explode: { rot: TAU + 0.7, el: 0.26, dist: 1.12, explode: 0.42, look: 0.52, glow: 0.3, wire: 0, tags: 1, xray: 1, boost: 0 },
    story:   { rot: TAU + 1.25, el: 0.24, dist: 0.95, explode: 0, look: 0.5, glow: 0.3, wire: 0.52, tags: 0, xray: 0, boost: 0 },
    config:  { rot: TAU * 2 + 0.45, el: 0.2, dist: 0.95, explode: 0, look: 0.5, glow: 0.2, wire: 0, tags: 0, xray: 0, boost: 0 },
    ar:      { rot: TAU * 2 - 0.3, el: 0.34, dist: 1.5, explode: 0, look: 0.5, glow: 0, wire: 0, tags: 0, xray: 0, boost: 0 },
    mood:    { rot: TAU * 2 + 0.65, el: 0.06, dist: 0.92, explode: 0, look: 0.5, glow: 1, wire: 0, tags: 0, xray: 0, boost: 1 },
  };
  const poses = panels.map((p) => POSES[p.dataset.pose ?? 'hero'] ?? POSES.hero).map((p) => ({ ...p, pd: p.pd ?? p.dist }));
  const S: P = { ...poses[0] };

  let active = -1, manual = false, variantKey = '';
  const cfgModel = models.find((m) => m.variants?.length);
  function pickVariant(k: string, byHand: boolean) {
    if (byHand) manual = true;
    if (!cfgModel || !k || k === variantKey) return;
    variantKey = k;
    load(cfgModel).then((l) => { l.setVariant(k); if (current === l) gsap.fromTo(l.wrap.rotation, { y: -0.3 }, { y: 0, duration: 0.7, ease: 'back.out(2)' }); });
    root.querySelectorAll<HTMLElement>('[data-mat]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mat === k)));
    const acc = root.querySelector<HTMLElement>(`[data-mat="${k}"]`)?.dataset.accent;
    if (acc && panels[active]?.dataset.config !== undefined) setAccent(acc);
  }
  const setActive = (i: number) => {
    if (i === active) return;
    active = i; manual = false;
    panels.forEach((p, k) => p.classList.toggle('is-active', k === i));
    root.dataset.step = panels[i].dataset.pose ?? '';
    setFocus(null);
    dragHome = true;                          // each chapter starts from its own camera angle again
    gsap.to(T, { tilt: 0, duration: 0.8, ease: 'power2.out' }); gsap.to(Z, { k: 1, duration: 0.8, ease: 'power2.out', overwrite: true });
    measure();
    show(models.find((x) => x.key === panels[i].dataset.model) ?? models[0]);
    setAccent(panels[i].dataset.accent || '#8FF0CE');
    root.querySelectorAll<HTMLElement>('[data-goto]').forEach((b) => b.setAttribute('aria-current', String(Number(b.dataset.goto) === i)));
  };

  const tl = gsap.timeline({
    defaults: { duration: 1, ease: 'power2.inOut' },
    scrollTrigger: {
      trigger: root, start: 'top top', end: 'bottom bottom', scrub: 0.9,
      onToggle: (self) => root.classList.toggle('is-pinned', self.isActive),
      onUpdate: (self) => {
        bgU.uScroll.value = self.progress;
        const f = self.progress * (n - 1), i = Math.round(f);
        setActive(i);
        // konfigurieren: the scroll position inside the panel walks through the variants
        if (panels[i].dataset.config !== undefined && !manual && cfgModel?.variants) {
          const opts = cfgModel.variants;
          pickVariant(opts[Math.min(opts.length - 1, Math.max(0, Math.floor((f - i + 0.5) * opts.length)))].key, false);
        }
      },
    },
  });
  // the prolog scene holds its camera until the fade to chapter I, so it never shrinks or spins away while scrolling
  poses.slice(1).forEach((p, i) => (i === 0 ? tl.to(S, { ...p, duration: 0.5 }, 0.5) : tl.to(S, { ...p }, i)));

  root.querySelectorAll<HTMLButtonElement>('[data-mat]').forEach((b) => b.addEventListener('click', () => pickVariant(b.dataset.mat!, true)));
  root.querySelectorAll<HTMLButtonElement>('[data-goto]').forEach((b) => b.addEventListener('click', () => {
    const top = root.getBoundingClientRect().top + scrollY + (root.offsetHeight - innerHeight) * (Number(b.dataset.goto) / (n - 1));
    scrollTo({ top, behavior: 'smooth' });
  }));

  // ---- drag to turn ---------------------------------------------------------
  let drag = 0, dragVel = 0, dragging = false, lastX = 0, lastY = 0, dragHome = false;
  const T = { tilt: 0 };       // vertical drag tilts the view, e.g. to look at the scene from above
  // the light follows the pointer (mouse without pressing, or the finger); left alone it drifts on its own
  const ptr = { x: 0.35, y: 0.45, tx: 0.35, ty: 0.45, last: -1e9 };
  const aim = (e: PointerEvent) => {
    const r = stage.getBoundingClientRect(), cx = r.left + r.width * (phone ? 0.5 : 0.7), cy = r.top + r.height * (phone ? sceneYNow : 0.5);
    ptr.tx = Math.max(-1.4, Math.min(1.4, (e.clientX - cx) / (r.width * (phone ? 0.5 : 0.3)))); ptr.ty = Math.max(-1.1, Math.min(1.3, -(e.clientY - cy) / (r.height * 0.4))); ptr.last = performance.now();
  };
  addEventListener('pointermove', aim, { passive: true }); stage.addEventListener('pointerdown', aim);
  // zoom like an orbit camera: +/- buttons, pinch with two fingers, ctrl + wheel (trackpad pinch)
  const Z = { k: 1 }, clampZ = (v: number) => Math.max(0.28, Math.min(current?.scene ? 1.12 : 1.5, v));      // a street scene must not shrink to a toy
  const zoomTo = (v: number) => gsap.to(Z, { k: clampZ(v), duration: 0.5, ease: 'power2.out', overwrite: true });
  root.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) => {
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', () => zoomTo(Z.k * (b.dataset.zoom === 'in' ? 0.7 : 1 / 0.7)));
  });
  stage.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); gsap.killTweensOf(Z); Z.k = clampZ(Z.k * Math.exp(e.deltaY * 0.01)); }, { passive: false });
  const fingers = new Map<number, { x: number; y: number }>();
  let pinch0 = 0, pinchK = 1;
  const spread = () => { const [p, q] = [...fingers.values()]; return Math.hypot(p.x - q.x, p.y - q.y); };
  stage.addEventListener('pointerdown', (e) => {
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) { pinch0 = spread(); pinchK = Z.k; gsap.killTweensOf(Z); }
  });
  addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2 && pinch0 > 0) { dragging = false; Z.k = clampZ(pinchK * pinch0 / Math.max(20, spread())); }
  });
  const lift = (e: PointerEvent) => { fingers.delete(e.pointerId); };
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  stage.addEventListener('pointerdown', (e) => { dragging = true; dragHome = false; lastX = e.clientX; lastY = e.clientY; gsap.killTweensOf(T); stage.classList.add('is-drag'); });
  addEventListener('pointermove', (e) => { if (!dragging) return; dragVel = (lastX - e.clientX) * 0.006;      // the model follows the finger: swipe left turns it left drag += dragVel; lastX = e.clientX;
    T.tilt = Math.max(-0.3, Math.min(1.3, T.tilt + (e.clientY - lastY) * 0.005)); lastY = e.clientY; });
  const endDrag = () => { dragging = false; stage.classList.remove('is-drag'); };
  addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);

  // ---- layout: object on the right on wide screens, in the upper half on phones
  let w = 1, h = 1, phone = false;
  // phones: text block on top, the scene gets the free area below it (never behind the text)
  let sceneY = 0.7, sceneYNow = 0.7, fit = 1, fitNow = 1, tagRows = 2;
  function measure() {
    if (!phone) return;
    const copy = panels[Math.max(active, 0)]?.querySelector<HTMLElement>('.s3d__copy');
    const top = Math.min(h * 0.72, (copy ? copy.offsetTop + copy.offsetHeight : h * 0.5) + (current?.room ? 8 : 44)), bottom = h - 22;
    sceneY = (top + bottom) / 2 / h;
    const rows = poses[Math.max(active, 0)].tags > 0.5 ? tagRows * 40 + 6 : 0;      // room for the label chips under the model
    const needH = 215 * (current?.h ?? 1.4), availH = Math.max(90, bottom - rows - top);
    sceneY = (top + bottom - rows) / 2 / h;
    fit = Math.max(0.6, needH / availH, (190 * 1.62 * (current?.span ?? 1.55) / 1.55) / (w - 36));
    if (current?.room) fit *= 0.79;            // a single object in a dark room may fill its area
  }
  const resize = () => {
    w = stage.clientWidth; h = stage.clientHeight; phone = w < 820;
    renderer.setSize(w, h, false);
    bgU.uRes.value.set(w, h);
    camera.aspect = w / h;
    if (!phone) { camera.setViewOffset(w, h, -w * 0.2, 0, w, h); bgU.uFocus.value.set(0.2 * (w / h), 0); stage.style.removeProperty('--scene-y'); }
    else measure();
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(stage); resize();

  // ---- loop -------------------------------------------------------------------
  let visible = true, last = performance.now(), idle = 0, spin = 0, turn = 0;
  const camRight = new THREE.Vector3(), camUp = new THREE.Vector3(), toCam = new THREE.Vector3();
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { last = performance.now(); requestAnimationFrame(loop); } }).observe(root);
  const target = new THREE.Vector3(), tagV = new THREE.Vector3();
  function loop(now: number) {
    if (!visible) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    bgU.uTime.value += dt; idle += dt; spin += dt * 0.05;
    if (!dragging) { drag += dragVel; dragVel *= 0.93; }
    if (dragHome && !dragging) { const home = Math.round(drag / TAU) * TAU; drag += (home - drag) * 0.07; dragVel = 0; if (Math.abs(home - drag) < 0.002) { drag = home; dragHome = false; } }
    if (current?.yaw) {                      // some scenes only have a front: keep the camera on that side
      const c = Math.max(current.yaw[0], Math.min(current.yaw[1], drag)); if (c !== drag) { drag += (c - drag) * (dragging ? 1 : 0.2); dragVel = 0; }
    }
    const hgt = current ? current.h * (1 + S.explode * 0.3) : 1;
    if (current) {
      current.parts.forEach((p) => p.mesh.position.copy(p.base).addScaledVector(p.offset, S.explode));
      const xr = S.xray > 0.3;
      xrayMat.uniforms.uO.value = Math.min(1, Math.max(0, (S.xray - 0.3) / 0.5));
      current.xray.forEach((mesh) => { const want = xr ? xrayMat : mesh.userData.real; if (mesh.material !== want) mesh.material = want; });
      const wires = (current.wire as THREE.Group & { list: THREE.Object3D[] }).list, on = S.wire > 0.004;
      wires.forEach((o) => { o.visible = on; });
      const y = on ? current.h * (1.02 - S.wire * 1.04) : 99;      // cut height: everything above it is wireframe
      cutReal.constant = y; cutWire.constant = -y;
      scan.position.y = Math.min(y, 98); (scan.material as THREE.MeshBasicMaterial).opacity = on ? 0.22 + 0.08 * Math.sin(idle * 3) : 0;
    }
    target.set(0, hgt * S.look, 0);
    if (focusTag) focusTag.mesh.localToWorld(focusPos.copy(focusTag.at));
    if (F.k > 0.001) target.lerp(focusPos, F.k * 0.9);
    if (phone && (Math.abs(sceneY - sceneYNow) > 0.0005 || Math.abs(fit - fitNow) > 0.001 || !stage.style.getPropertyValue('--scene-y'))) {
      sceneYNow += (sceneY - sceneYNow) * 0.12; fitNow += (fit - fitNow) * 0.12;
      camera.setViewOffset(w, h, 0, -(sceneYNow - 0.5) * h, w, h); camera.updateProjectionMatrix();
      bgU.uFocus.value.set(0, 0.5 - sceneYNow);
      stage.style.setProperty('--scene-y', `${(sceneYNow * 100).toFixed(2)}%`);
    }
    const R = (phone ? 8.8 * fitNow * (S.pd ?? S.dist) : 5.0 * S.dist) * Z.k * (1 - (current?.zoom ?? 0.45) * (phone ? 0.72 : 1) * F.k), el = Math.max(0.0, Math.min(current?.scene ? 0.95 : 1.5, S.el + T.tilt)), a = S.rot + (current?.room ? turn - ptr.x * 0.3 : current?.still ? 0 : Math.sin(idle * 0.32) * 0.2) + drag;
    camera.position.set(target.x + Math.sin(a) * Math.cos(el) * R, target.y + Math.sin(el) * R, target.z + Math.cos(a) * Math.cos(el) * R);
    camera.lookAt(target);
    rim.intensity = current?.room ? 0.22 : 2.0 + S.glow * 3.2;
    if (current?.room) {
      if (!dragging) turn += dt * 0.11;                                   // slow turn on its own
      if (now - ptr.last > 3500) { ptr.tx = Math.sin(idle * 0.31) * 0.9; ptr.ty = 0.45 + Math.cos(idle * 0.23) * 0.45; }
      ptr.x += (ptr.tx - ptr.x) * 0.07; ptr.y += (ptr.ty - ptr.y) * 0.07;
      camera.updateMatrixWorld(); camRight.setFromMatrixColumn(camera.matrixWorld, 0); camUp.set(0, 1, 0); toCam.copy(camera.position).sub(target).setY(0).normalize();
      spot.position.copy(target).addScaledVector(toCam, 1.25).addScaledVector(camRight, ptr.x * 3.0).addScaledVector(camUp, 0.3 + ptr.y * 2.4);
      spot.position.y = Math.max(0.25, spot.position.y); spot.target.position.set(0, hgt * 0.55, 0);
      spot.intensity = 34;
    }
    bgU.uBoost.value = S.boost;
    dust.rotation.y = -spin; blob.scale.setScalar(1 + S.explode * 0.4);
    if (current?.tags.length) {
      camera.updateMatrixWorld();
      const o = Math.max(0, Math.min(1, (S.tags - 0.5) / 0.4)), tags = current.tags;
      if (o <= 0) { leaders.style.opacity = '0'; if (tags[0].el.style.visibility !== 'hidden') { tags.forEach((t) => { t.el.style.visibility = 'hidden'; t.el.style.opacity = '0'; }); leaders.style.opacity = '0'; setFocus(null); } }
      else {
        let maxX = 0, maxW = 0;
        tags.forEach((t) => { tagV.copy(t.at); t.mesh.localToWorld(tagV).project(camera); t.ax = ((tagV.x + 1) / 2) * w; t.ay = ((1 - tagV.y) / 2) * h; maxX = Math.max(maxX, t.ax); maxW = Math.max(maxW, t.el.offsetWidth); });
        if (phone) {                            // phones: chips in rows under the model, dots mark the spots
          let x = 16, row = 0; const pos: [number, number][] = [];
          tags.forEach((t) => { const tw = t.el.offsetWidth; if (x + tw > w - 104 && x > 16) { x = 16; row++; } pos.push([x, row]); x += tw + 8; });
          if (row + 1 !== tagRows) { tagRows = row + 1; measure(); }
          tags.forEach((t, i) => {
            t.el.style.visibility = 'visible'; t.el.style.opacity = String(o);
            t.el.style.transform = `translate(${pos[i][0]}px, ${h - 22 - (tagRows - pos[i][1]) * 40}px)`;
            t.line.setAttribute('x1', '0'); t.line.setAttribute('y1', '0'); t.line.setAttribute('x2', '0'); t.line.setAttribute('y2', '0');
            t.dot.setAttribute('cx', String(t.ax)); t.dot.setAttribute('cy', String(t.ay)); t.dot.style.opacity = focusTag && focusTag !== t ? '0.25' : '1';
          });
        } else {
        const colX = Math.min(maxX + 110, w - maxW - 130), gap = 46;
        const sorted = [...tags].sort((p, q) => p.ay - q.ay);
        const mid = sorted.reduce((sum, t) => sum + t.ay, 0) / sorted.length;
        sorted.forEach((t, i) => {             // one column, fixed gap, centred on the parts: labels can never overlap
          t.y = mid + (i - (sorted.length - 1) / 2) * gap;
          t.el.style.visibility = 'visible'; t.el.style.opacity = String(o * (focusTag && focusTag !== t ? 0.45 : 1));
          t.el.style.transform = `translate(${colX}px, ${t.y}px) translateY(-50%)`;
          t.line.setAttribute('x1', String(t.ax)); t.line.setAttribute('y1', String(t.ay)); t.line.setAttribute('x2', String(colX - 6)); t.line.setAttribute('y2', String(t.y));
          t.dot.setAttribute('cx', String(t.ax)); t.dot.setAttribute('cy', String(t.ay)); t.dot.style.opacity = '1';
        });
        }
        leaders.style.opacity = String(o);
      }
    }
    renderer.clear();
    renderer.render(bgScene, bgCam);
    renderer.clearDepth();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  setActive(0);
  models.forEach((m, i) => setTimeout(() => load(m), i * 1200));   // fetch the later models in the background
  requestAnimationFrame(loop);
}

/** Process timeline: the line fills with the scroll, each step lights up when it is reached. */
export function initFlow(el: HTMLElement) {
  const line = el.querySelector<HTMLElement>('[data-flow-line]');
  if (line) gsap.fromTo(line, { scaleY: 0 }, { scaleY: 1, ease: 'none', scrollTrigger: { trigger: el, start: 'top 62%', end: 'bottom 62%', scrub: 0.6 } });
  el.querySelectorAll<HTMLElement>('[data-flow-step]').forEach((s) => ScrollTrigger.create({ trigger: s, start: 'top 62%', onEnter: () => s.classList.add('is-on'), onLeaveBack: () => s.classList.remove('is-on') }));
}
