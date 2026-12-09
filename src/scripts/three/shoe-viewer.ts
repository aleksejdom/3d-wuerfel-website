import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

/**
 * Running shoe for the Agenturen AR section (/models/schuh.glb, scanned model with its 2K photo textures).
 *  - ad3d:material <blau|rot|gruen|lila> → colourway (texture swap, same model)
 *  - ad3d:export → GLB of the current colourway in real size (about 29 cm long)
 */
export const SHOE_SRC = '/models/schuh.glb';
export const SHOE_COLORS = ['blau', 'rot', 'gruen', 'lila'] as const;
const LENGTH = 0.29;                     // metres, heel to toe

export function initShoe(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 30; camera.near = 0.01; camera.far = 10; camera.updateProjectionMatrix();
  const target = new THREE.Vector3(0, 0.055, 0);
  camera.position.set(0.27, 0.15, 0.4);
  camera.lookAt(target);
  scene.traverse((o) => {
    const l = o as THREE.DirectionalLight;
    if (l.isDirectionalLight) {
      l.position.set(0.6, 1.4, 0.9);
      Object.assign(l.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 4 });
      l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(1024, 1024); l.shadow.normalBias = 0.01;
    }
  });
  const rim = new THREE.DirectionalLight('#ffffff', 0.9);   // neutral edge light: a coloured one made the foam sole look like plastic
  rim.position.set(-0.6, 0.4, -0.8);
  scene.add(rim);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.2;
  controls.minDistance = 0.3; controls.maxDistance = 1.1;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  const shoe = new THREE.Group(); shoe.name = 'Laufschuh';
  scene.add(shoe);
  let mat: THREE.MeshStandardMaterial | null = null;
  const cache = new Map<string, THREE.Texture>();
  let baseTex: THREE.Texture | null = null;
  // each colourway is a copy of the model's own texture with another image (same sampler, uv and flip settings)
  const loadTex = (key: string, done: (t: THREE.Texture) => void) => {
    const hit = cache.get(key);
    if (hit) return done(hit);
    new THREE.ImageLoader().load(`/models/tex/schuh-${key}.jpg?v=2`, (img) => {
      const t = baseTex!.clone();
      t.image = img; t.needsUpdate = true;
      cache.set(key, t); done(t);
    }, undefined, () => console.warn(`[schuh] Textur ${key} nicht geladen`));
  };

  new GLTFLoader().load(SHOE_SRC, (gltf) => {
    const root = gltf.scene;
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const s = LENGTH / size.x;
    root.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    root.scale.setScalar(s);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      const src = m.material as THREE.MeshStandardMaterial;
      baseTex = src.map; if (baseTex) cache.set('blau', baseTex);
      if (src.map) src.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      mat = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughness: 0.86, metalness: 0, envMapIntensity: 0.4 });   // matte knit and EVA foam
      if (mat.normalMap) mat.normalScale.set(1.25, 1.25);
      m.material = mat;
    });
    shoe.add(root);
    setColor(wanted);                               // a colour picked while the model was still loading
    el.dataset.ready = 'true';
  });

  // the last requested colour always wins: clicks before the model is ready are kept,
  // and a texture that finishes loading late never overwrites a newer choice
  let wanted = (SHOE_COLORS as readonly string[]).includes(el.dataset.material ?? '') ? el.dataset.material! : 'blau';
  function setColor(key: string) {
    if (!(SHOE_COLORS as readonly string[]).includes(key)) return;
    wanted = key;
    if (!mat || !baseTex) return;
    loadTex(key, (t) => { if (!mat || wanted !== key) return; mat.map = t; mat.needsUpdate = true; });
  }

  el.addEventListener('ad3d:material', ((e: CustomEvent<string>) => setColor(e.detail)) as EventListener);
  el.addEventListener('ad3d:export', ((e: CustomEvent<(buf: ArrayBuffer) => void>) => {
    new GLTFExporter().parseAsync(shoe, { binary: true }).then((r) => e.detail(r as ArrayBuffer));
  }) as EventListener);

  return () => controls.update();
}
