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
  { test: /rh-335/, off: [0, 0.42, 0.06] },          // tap sits on the worktop and travels with it
  { test: /hob/, off: [0, 0.78, 0.12] },
  { test: /FRANKE/, off: [0, 0.62, 0.1] },
  { test: /Oven/, off: [0, 0, 0.95] },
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
    rigCabinets(root);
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

  // drawers slide out, wall-unit doors swing open (driven by the same scroll progress)
  const anims: ((p: number) => void)[] = [];
  const labelObj: Record<number, THREE.Object3D> = {};
  function rigCabinets(root: THREE.Object3D) {
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const nodes: THREE.Object3D[] = [];
    root.traverse((o) => { if (/^(bottom|top)_cabinet_452_00\d$/.test(o.name)) nodes.push(o); });
    nodes.forEach((node) => {
      const top = node.name.startsWith('top');
      const idx = Number(node.name.slice(-1));
      // bake every mesh of the unit into kitchen space (x along the run, y up, z towards the room)
      const meshes: THREE.Mesh[] = [];
      node.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      const baked = meshes.map((m) => {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        // quantized (normalized int16) attributes would clamp when transformed: expand to float first
        for (const [k, a] of Object.entries(g.attributes)) {
          const src = a as THREE.BufferAttribute;
          if (src.array instanceof Float32Array && !src.normalized) continue;
          const arr = new Float32Array(src.count * src.itemSize);
          for (let i = 0; i < src.count; i++) for (let c = 0; c < src.itemSize; c++) arr[i * src.itemSize + c] = src.getComponent(i, c);
          g.setAttribute(k, new THREE.BufferAttribute(arr, src.itemSize));
        }
        g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
        return { g, mat: m.material as THREE.Material, wood: (m.material as THREE.Material) === elm };
      });
      node.removeFromParent();
      const box = new THREE.Box3();
      baked.forEach((b) => { if (!b.wood) return; b.g.computeBoundingBox(); box.union(b.g.boundingBox!); });
      const frontZ = box.max.z - 0.03;
      const carcass = new THREE.Group(); root.add(carcass);
      const front = new THREE.Group();
      baked.forEach(({ g, mat, wood }) => {
        if (!wood) { const m = new THREE.Mesh(g, mat); m.castShadow = true; front.add(m); return; }   // handle
        const pos = g.attributes.position, keepF: number[] = [], keepC: number[] = [];
        for (let i = 0; i < pos.count; i += 3) {
          const f = pos.getZ(i) > frontZ && pos.getZ(i + 1) > frontZ && pos.getZ(i + 2) > frontZ;
          (f ? keepF : keepC).push(i, i + 1, i + 2);
        }
        const pick = (ids: number[]) => {
          const ng = new THREE.BufferGeometry();
          for (const [k, a] of Object.entries(g.attributes)) {
            const src = a as THREE.BufferAttribute, arr = new Float32Array(ids.length * src.itemSize);
            ids.forEach((id, j) => { for (let c = 0; c < src.itemSize; c++) arr[j * src.itemSize + c] = src.getComponent(id, c); });
            ng.setAttribute(k, new THREE.BufferAttribute(arr, src.itemSize));
          }
          return ng;
        };
        const fm = new THREE.Mesh(pick(keepF), mat), cm = new THREE.Mesh(pick(keepC), mat);
        fm.castShadow = cm.castShadow = true; fm.receiveShadow = cm.receiveShadow = true;
        front.add(fm); carcass.add(cm);
      });
      const W = box.max.x - box.min.x, H = box.max.y - box.min.y, D = box.max.z - box.min.z;
      if (!top) {
        // drawer: the front pulls out with an elm drawer box behind it
        const drawer = new THREE.Group(); root.add(drawer); drawer.add(front);
        const t = 0.016, dh = Math.min(H * 0.62, 0.32), dd = D - 0.09, x0 = box.min.x + 0.03, x1 = box.max.x - 0.03, y0 = box.min.y + 0.05, zb = frontZ - 0.005;
        const plank = (w: number, h: number, d: number, x: number, y: number, z: number) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), elm); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; drawer.add(m);
        };
        plank(t, dh, dd, x0 + t / 2, y0 + dh / 2, zb - dd / 2);
        plank(t, dh, dd, x1 - t / 2, y0 + dh / 2, zb - dd / 2);
        plank(x1 - x0, dh, t, (x0 + x1) / 2, y0 + dh / 2, zb - dd + t / 2);
        plank(x1 - x0, t, dd, (x0 + x1) / 2, y0 + t / 2, zb - dd / 2);
        const out = Math.min(dd * 0.8, 0.42) * (idx === 1 ? 0.85 : 1);
        anims.push((p) => { drawer.position.z = out * Math.min(1, Math.max(0, (p - 0.08) / 0.75)); });
        if (idx === 3) labelObj[1] = drawer;
      } else {
        // wall unit: door swings open on its hinge side
        const left = idx % 2 === 1;
        const hinge = new THREE.Group(); root.add(hinge);
        hinge.position.set(left ? box.min.x : box.max.x, 0, box.max.z);
        hinge.add(front); front.position.set(-hinge.position.x, 0, -hinge.position.z);
        anims.push((p) => { hinge.rotation.y = (left ? -1 : 1) * 1.75 * Math.min(1, Math.max(0, (p - 0.15) / 0.7)); });
        if (idx === 2) labelObj[2] = hinge;
        void W;
      }
    });
  }

  const labels = [...el.querySelectorAll<HTMLElement>('[data-label]')];
  const section = el.closest('section') ?? el;
  gsap.to(state, { p: 1, ease: 'none', scrollTrigger: { trigger: section, start: 'top 70%', end: 'bottom 60%', scrub: 0.6 } });

  return () => {
    parts.forEach((pt) => pt.obj.position.copy(pt.base).addScaledVector(pt.off, state.p));
    anims.forEach((f) => f(state.p));
    const r = el.getBoundingClientRect();
    labels.forEach((lab) => {
      const obj = parts.find((p) => p.label === Number(lab.dataset.label))?.obj ?? labelObj[Number(lab.dataset.label)];
      if (!obj) return;
      const box = new THREE.Box3().setFromObject(obj);
      const v = box.getCenter(new THREE.Vector3()).project(camera);
      lab.style.transform = `translate(${(v.x * 0.5 + 0.5) * r.width}px, ${(-v.y * 0.5 + 0.5) * r.height}px)`;
      lab.style.opacity = String(Math.min(1, Math.max(0, (state.p - 0.35) * 3)));
    });
  };
}
