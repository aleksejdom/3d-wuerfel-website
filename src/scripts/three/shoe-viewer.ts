import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

/**
 * Running shoe for the Agenturen AR section: /models/laufschuh.glb (own unbranded design with a layered sole),
 * falling back to the older scan /models/schuh.glb when that file is missing.
 *  - ad3d:material <blau|rot|gruen|lila> → colourway: the blue areas of the model's own texture are recoloured
 *    in a canvas, whites, greys and black rubber stay as they are
 *  - ad3d:export → GLB of the current colourway in real size (about 29 cm long)
 */
export const SHOE_SRC = '/models/laufschuh.glb';
const SHOE_FALLBACK = '/models/schuh.glb';
export const SHOE_COLORS = ['blau', 'rot', 'gruen', 'lila'] as const;
const HUES: Record<string, [number, number]> = { rot: [2, 1], gruen: [128, 0.85], lila: [268, 0.95] };   // target hue, saturation factor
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
  // One texture per colourway, each with its OWN image source. (Texture.clone() shares the source, so swapping
  // the image on a clone changed every colourway at once: that was the colour getting stuck.)
  const recolour = (key: string): THREE.Texture => {
    const hit = cache.get(key);
    if (hit) return hit;
    const img = baseTex!.image as CanvasImageSource & { width: number; height: number };
    const size = Math.min(2048, img.width);
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(img, 0, 0, size, size);
    const id = x.getImageData(0, 0, size, size), d = id.data;
    const [target, satK] = HUES[key];
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), dl = max - min;
      if (dl < 0.02) continue;
      let h = max === r ? ((g - b) / dl) % 6 : max === g ? (b - r) / dl + 2 : (r - g) / dl + 4;
      h = (h * 60 + 360) % 360;
      if (h < 172 || h > 262) continue;                      // only the blue family is recoloured
      const sat = dl / max, strong = Math.min(1, Math.max(0, (sat - 0.14) / 0.22));
      const nh = (target + (h - 215) * 0.6 + 360) % 360;
      const ns = sat * (0.12 + 0.88 * strong) * (1 - strong + strong * satK);   // bluish whites turn neutral
      const cc = max * ns, hp = nh / 60, xx = cc * (1 - Math.abs((hp % 2) - 1)), m = max - cc;
      const [r1, g1, b1] = hp < 1 ? [cc, xx, 0] : hp < 2 ? [xx, cc, 0] : hp < 3 ? [0, cc, xx] : hp < 4 ? [0, xx, cc] : hp < 5 ? [xx, 0, cc] : [cc, 0, xx];
      d[i] = (r1 + m) * 255; d[i + 1] = (g1 + m) * 255; d[i + 2] = (b1 + m) * 255;
    }
    x.putImageData(id, 0, 0);
    const t = baseTex!.clone();
    t.source = new THREE.Source(c);
    t.needsUpdate = true;
    cache.set(key, t);
    return t;
  };

  const onLoad = (gltf: { scene: THREE.Group }) => {
    const root = gltf.scene;
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const s = LENGTH / Math.max(size.x, size.z);
    root.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    root.scale.setScalar(s);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      const src = m.material as THREE.MeshStandardMaterial;
      baseTex = src.map; if (baseTex) cache.set('blau', baseTex);
      if (src.map) src.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      mat = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, roughness: src.roughnessMap ? 1 : 0.86, metalness: 0, envMapIntensity: 0.45 });   // matte knit, EVA foam, rubber
      if (mat.normalMap) mat.normalScale.set(1.25, 1.25);
      m.material = mat;
    });
    shoe.add(root);
    setColor(wanted);                               // a colour picked while the model was still loading
    el.dataset.ready = 'true';
    // prepare the other colourways while idle so every later switch is instant
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 600));
    Object.keys(HUES).forEach((k, i) => setTimeout(() => idle(() => recolour(k)), 400 * (i + 1)));
  };
  const loader = new GLTFLoader();
  loader.load(SHOE_SRC, onLoad, undefined, () => loader.load(SHOE_FALLBACK, onLoad));

  // synchronous switch: the last tap always decides, nothing loads in between
  let wanted = (SHOE_COLORS as readonly string[]).includes(el.dataset.material ?? '') ? el.dataset.material! : 'blau';
  function setColor(key: string) {
    if (!(SHOE_COLORS as readonly string[]).includes(key)) return;
    wanted = key;
    if (!mat || !baseTex) return;
    mat.map = key === 'blau' ? baseTex : recolour(key);
    mat.needsUpdate = true;
  }

  el.addEventListener('ad3d:material', ((e: CustomEvent<string>) => setColor(e.detail)) as EventListener);
  el.addEventListener('ad3d:export', ((e: CustomEvent<(buf: ArrayBuffer) => void>) => {
    new GLTFExporter().parseAsync(shoe, { binary: true }).then((r) => e.detail(r as ArrayBuffer));
  }) as EventListener);

  return () => controls.update();
}
