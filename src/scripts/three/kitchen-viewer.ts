import * as THREE from 'three';
import { gsap } from 'gsap';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { boxUV, photoConcrete, photoWood } from './pbr';

/**
 * Fitted kitchen in elm (Schreiner & Holzbau, section 04), from the uploaded model (/models/kueche.glb).
 * Every cabinet is split into its single boards; scrolling builds the kitchen board by board:
 * frame and plinth first, then the base units, worktop, sink, hob and oven, wall units, hood.
 * Labels 0 … 2 (worktop, base units, wall units) appear once their parts have landed.
 */
export const KITCHEN_SRC = '/models/kueche.glb';

type Piece = { mesh: THREE.Object3D; to: THREE.Vector3; from: THREE.Vector3; rot: THREE.Euler; t0: number; label?: number };

/** seeded random, so the cloud of boards looks the same on every visit */
function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

/** Split a (non-indexed) geometry into its connected parts: one part per board, handle or panel. */
function islands(g: THREE.BufferGeometry) {
  const pos = g.attributes.position, tris = pos.count / 3;
  const parent = new Int32Array(tris).map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const seen = new Map<string, number>();
  for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
    const i = t * 3 + k;
    const key = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    const o = seen.get(key);
    if (o === undefined) seen.set(key, t); else { const a = find(o), b = find(t); if (a !== b) parent[a] = b; }
  }
  const groups = new Map<number, number[]>();
  for (let t = 0; t < tris; t++) { const r = find(t); (groups.get(r) ?? groups.set(r, []).get(r)!).push(t); }
  return [...groups.values()].map((ts) => {
    const ng = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(g.attributes)) {
      const src = a as THREE.BufferAttribute, arr = new Float32Array(ts.length * 3 * src.itemSize);
      ts.forEach((t, j) => { for (let v = 0; v < 3; v++) for (let c = 0; c < src.itemSize; c++) arr[(j * 3 + v) * src.itemSize + c] = src.getComponent(t * 3 + v, c); });
      ng.setAttribute(k, new THREE.BufferAttribute(arr, src.itemSize));
    }
    return ng;
  });
}

/** Expand quantized attributes to float and bake a transform, so geometry can be cut and moved freely. */
function bake(m: THREE.Mesh, toRoot: THREE.Matrix4) {
  const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
  for (const [k, a] of Object.entries(g.attributes)) {
    const src = a as THREE.BufferAttribute;
    if (src.array instanceof Float32Array && !src.normalized) continue;
    const arr = new Float32Array(src.count * src.itemSize);
    for (let i = 0; i < src.count; i++) for (let c = 0; c < src.itemSize; c++) arr[i * src.itemSize + c] = src.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(arr, src.itemSize));
  }
  g.applyMatrix4(toRoot);
  return g;
}

export function initKitchen(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 32; camera.near = 0.05; camera.far = 40; camera.updateProjectionMatrix();
  camera.position.set(-1.6, 2.9, 8.2);
  const target = new THREE.Vector3(0.1, 1.5, 0.3);
  camera.lookAt(target);
  renderer.toneMappingExposure = 1.05;
  scene.traverse((o) => {
    const l = o as THREE.DirectionalLight;
    if (l.isDirectionalLight) {
      l.position.set(2.5, 5, 4); l.intensity = 2.4;
      Object.assign(l.shadow.camera, { left: -3, right: 3, top: 4.5, bottom: -1, near: 0.5, far: 16 });
      l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.normalBias = 0.02; l.shadow.radius = 6;
    }
  });
  // soft fill from the other side so the carcass interiors are not black
  const fill = new THREE.DirectionalLight('#e8eefc', 0.6); fill.position.set(-4, 3, 3); scene.add(fill);

  const elm = photoWood('ulme', '#e9d2b2');
  const concrete = photoConcrete('#b9b4ad');
  const black = new THREE.MeshStandardMaterial({ color: '#1c1c1e', metalness: 0.6, roughness: 0.4 });

  const pieces: Piece[] = [];
  const state = { p: 0 };
  const group = new THREE.Group();
  group.rotation.y = 0.38;
  scene.add(group);

  new GLTFLoader().load(KITCHEN_SRC, (gltf) => {
    const root = gltf.scene;
    root.position.set(1.57, 0, 0);
    group.add(root);
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const r = rng(42);

    // 1) collect the top-level parts of the kitchen
    const tops = [...(root.children.length === 1 ? root.children[0].children : root.children)];
    const built = new THREE.Group(); root.add(built);
    type Raw = { obj: THREE.Object3D; order: number; label?: number };
    const raw: Raw[] = [];
    tops.forEach((node) => {
      const n = node.name.replace(/_/g, ' ');
      const meshes: THREE.Mesh[] = [];
      node.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      const woodish = /cabinet|frame/.test(n);
      if (woodish) {
        // cabinets and frame: cut into single boards, each with real-size UVs and grain along its length
        const isTop = /top cabinet/.test(n), isBottom = /bottom cabinet/.test(n);
        meshes.forEach((m) => {
          const wood = /wood/.test((m.material as THREE.Material).name);
          const g = bake(m, inv.clone().multiply(m.matrixWorld));
          islands(g).forEach((part) => {
            part.computeBoundingBox();
            const c = part.boundingBox!.getCenter(new THREE.Vector3());
            part.translate(-c.x, -c.y, -c.z);
            const mesh = new THREE.Mesh(wood ? boxUV(part, new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)) : part, wood ? elm : black);
            mesh.position.copy(c); mesh.castShadow = mesh.receiveShadow = true;
            built.add(mesh);
            const order = /frame/.test(n) ? 0 : isBottom ? 1 : 3;
            raw.push({ obj: mesh, order: order + c.y * 0.1 + (wood ? 0 : 0.05) });
            void isTop;
          });
        });
        node.removeFromParent();
        return;
      }
      // everything else travels in one piece
      meshes.forEach((m) => {
        m.castShadow = true; m.receiveShadow = true;
        const swap = (mat: THREE.Material) => /concrete/.test(mat.name) ? concrete : /brushed_metall|black_matte|metall_black/.test(mat.name) ? black : mat;
        m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
      });
      const box = new THREE.Box3().setFromObject(node).applyMatrix4(inv);
      const c = box.getCenter(new THREE.Vector3());
      const pivot = new THREE.Group(); pivot.position.copy(c); built.add(pivot);
      pivot.attach(node);
      const order = /skirting/.test(n) ? 0.5 : /countertop/.test(n) ? 2 : /FRANKE|hob|rh-335/.test(n) ? 2.4 : /Oven/.test(n) ? 2.6 : /hood/.test(n) ? 4 : 2.8;
      raw.push({ obj: pivot, order, label: /countertop/.test(n) ? 0 : undefined });
    });

    // 2) labels on one board of the base and wall units
    const sorted = raw.sort((a, b) => a.order - b.order);
    // label the biggest board (a front) of the base and the wall units
    const size = (o: THREE.Object3D) => { const v = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); return v.x * v.y; };
    const biggest = (lo: number, hi: number) => sorted.filter((x) => x.order >= lo && x.order < hi).sort((a, b) => size(b.obj) - size(a.obj))[0];
    const base = biggest(1, 2), wall = biggest(3, 4);
    if (base) base.label = 1;
    if (wall) wall.label = 2;

    // 3) start positions: a loose cloud of boards in front of and above the kitchen
    const N = sorted.length;
    sorted.forEach((x, i) => {
      const to = x.obj.position.clone();
      const side = Math.sign(to.x - 0.1) || (r() < 0.5 ? -1 : 1);
      const from = to.clone().add(new THREE.Vector3(side * (0.25 + r() * 0.7), 0.35 + r() * 0.8, 0.9 + r() * 1.3));
      const rot = new THREE.Euler((r() - 0.5) * 0.9, (r() - 0.5) * 1.1, (r() - 0.5) * 0.7);
      pieces.push({ mesh: x.obj, to, from, rot, t0: (i / Math.max(1, N - 1)) * 0.72, label: x.label });
    });
    apply();
    el.dataset.ready = 'true';
  });

  const ease = (t: number) => 1 - Math.pow(1 - t, 3);
  const local = (pc: Piece) => Math.min(1, Math.max(0, (state.p - pc.t0) / 0.24));
  function apply() {
    pieces.forEach((pc) => {
      const e = ease(local(pc));
      pc.mesh.position.lerpVectors(pc.from, pc.to, e);
      pc.mesh.rotation.set(pc.rot.x * (1 - e), pc.rot.y * (1 - e), pc.rot.z * (1 - e));
    });
  }

  const labels = [...el.querySelectorAll<HTMLElement>('[data-label]')];
  const section = el.closest('section') ?? el;
  gsap.to(state, { p: 1, ease: 'none', scrollTrigger: { trigger: section, start: 'top 75%', end: 'bottom 70%', scrub: 0.6 } });

  return () => {
    apply();
    const rect = el.getBoundingClientRect();
    labels.forEach((lab) => {
      const pc = pieces.find((p) => p.label === Number(lab.dataset.label));
      if (!pc) return;
      const v = new THREE.Box3().setFromObject(pc.mesh).getCenter(new THREE.Vector3()).project(camera);
      lab.style.transform = `translate(${(v.x * 0.5 + 0.5) * rect.width}px, ${(-v.y * 0.5 + 0.5) * rect.height}px)`;
      lab.style.opacity = String(Math.min(1, Math.max(0, (local(pc) - 0.8) * 5)));
    });
  };
}
