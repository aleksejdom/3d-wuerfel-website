import * as THREE from 'three';
import { gsap } from 'gsap';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Explosion of a fitted kitchen in elm (Schreiner & Holzbau, section 04), from the uploaded room
 * model (/models/kueche.glb). Scrolling moves the parts apart: worktop, hob and sink upwards, base
 * and wall units forwards, oven and hood out of their units. Labels follow parts 0 … 2.
 */
export const KITCHEN_SRC = '/models/kueche.glb';

type Move = { test: RegExp; off: [number, number, number]; label?: number };
const MOVES: Move[] = [
  { test: /countertop/, off: [0, 0.42, 0.06], label: 0 },
  { test: /hob/, off: [0, 0.78, 0.12] },
  { test: /FRANKE/, off: [0, 0.62, 0.1] },
  { test: /rh-335/, off: [0, 0.9, 0.0] },
  { test: /bottom cabinet 452 001/, off: [0, 0, 0.5] },
  { test: /bottom cabinet 452 002/, off: [0, 0, 0.62] },
  { test: /bottom cabinet 452 003/, off: [0, 0, 0.62], label: 1 },
  { test: /bottom cabinet 452 004/, off: [0, 0, 0.5] },
  { test: /Oven/, off: [0, 0, 0.95] },
  { test: /hood/, off: [0, -0.12, 0.7] },
  { test: /top cabinet 452 001/, off: [-0.06, 0.22, 0.38] },
  { test: /top cabinet 452 002/, off: [-0.02, 0.28, 0.46], label: 2 },
  { test: /top cabinet 452 003/, off: [0.02, 0.28, 0.46] },
  { test: /top cabinet 452 004/, off: [0.06, 0.22, 0.38] },
  { test: /skirting/, off: [0, 0.1, -0.08] },
];

export function initKitchen(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 32; camera.near = 0.05; camera.far = 30; camera.updateProjectionMatrix();
  camera.position.set(-1.35, 2.7, 7.5);
  const target = new THREE.Vector3(0.1, 1.45, 0.3);
  camera.lookAt(target);
  scene.traverse((o) => {
    const l = o as THREE.DirectionalLight;
    if (l.isDirectionalLight) {
      l.position.set(2.5, 5, 4);
      Object.assign(l.shadow.camera, { left: -2.5, right: 2.5, top: 3.5, bottom: -1, near: 0.5, far: 14 });
      l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.normalBias = 0.02;
    }
  });

  const tex = (src: string, rep: number) => {
    const t = new THREE.TextureLoader().load(src);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8;
    return t;
  };
  const elm = new THREE.MeshPhysicalMaterial({ map: tex('/models/tex/ulme.jpg', 2.5), roughness: 0.48, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  const concrete = new THREE.MeshStandardMaterial({ map: tex('/models/tex/beton.jpg', 1), color: '#8b8781', roughness: 0.75 });
  const black = new THREE.MeshStandardMaterial({ color: '#1c1c1e', metalness: 0.6, roughness: 0.4 });

  const parts: { obj: THREE.Object3D; base: THREE.Vector3; off: THREE.Vector3; label?: number }[] = [];
  const state = { p: 0 };
  const group = new THREE.Group();
  group.rotation.y = 0.38;
  scene.add(group);

  new GLTFLoader().load(KITCHEN_SRC, (gltf) => {
    const root = gltf.scene;
    root.position.set(1.57, 0, 0);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true; m.receiveShadow = true;
      const swap = (mat: THREE.Material) => {
        const n = mat.name;
        if (/wood/.test(n)) return elm;
        if (/concrete/.test(n)) return concrete;
        if (/brushed_metall|black_matte|metall_black/.test(n)) return black;
        return mat;
      };
      m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
    });
    group.add(root);
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const name = (n: THREE.Object3D | null) => (n?.name ?? '').replace(/_/g, ' ');
      const mv = MOVES.find((x) => x.test.test(name(o)));
      // take the node itself, not its per-material child meshes
      if (!mv || MOVES.some((x) => x.test.test(name(o.parent)))) return;
      // offsets are in kitchen space (x along the run, y up, z into the room): convert to each node's parent space
      const toParent = new THREE.Matrix4().copy(o.parent!.matrixWorld).invert().multiply(root.matrixWorld);
      const off = new THREE.Vector3(...mv.off).applyMatrix3(new THREE.Matrix3().setFromMatrix4(toParent));
      parts.push({ obj: o, base: o.position.clone(), off, label: mv.label });
    });
    el.dataset.ready = 'true';
  });

  const labels = [...el.querySelectorAll<HTMLElement>('[data-label]')];
  const section = el.closest('section') ?? el;
  gsap.to(state, { p: 1, ease: 'none', scrollTrigger: { trigger: section, start: 'top 70%', end: 'bottom 60%', scrub: 0.6 } });

  return () => {
    parts.forEach((pt) => pt.obj.position.copy(pt.base).addScaledVector(pt.off, state.p));
    const r = el.getBoundingClientRect();
    labels.forEach((lab) => {
      const pt = parts.find((p) => p.label === Number(lab.dataset.label));
      if (!pt) return;
      const box = new THREE.Box3().setFromObject(pt.obj);
      const v = box.getCenter(new THREE.Vector3()).project(camera);
      lab.style.transform = `translate(${(v.x * 0.5 + 0.5) * r.width}px, ${(-v.y * 0.5 + 0.5) * r.height}px)`;
      lab.style.opacity = String(Math.min(1, Math.max(0, (state.p - 0.35) * 3)));
    });
  };
}
