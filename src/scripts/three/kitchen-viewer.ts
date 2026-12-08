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

type Piece = { mesh: THREE.Object3D; to: THREE.Vector3; from: THREE.Vector3; t0: number; label?: number };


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
  // blueprint of the finished kitchen: thin outlines that fade while the boards arrive
  const ghostMat = new THREE.LineBasicMaterial({ color: '#8c8478', transparent: true, opacity: 0.4, depthWrite: false });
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

    // 1) collect the parts. Cabinets and frame are cut into single boards and every board gets a role
    //    from its shape inside its unit (bottom, side, back, top, shelf, front, handle). Each part comes in
    //    along ONE straight axis into free space, so nothing passes through what is already standing.
    const tops = [...(root.children.length === 1 ? root.children[0].children : root.children)];
    const built = new THREE.Group(); root.add(built);
    const ghost = new THREE.Group(); root.add(ghost);
    type Raw = { obj: THREE.Object3D; order: number; dir: THREE.Vector3; dist: number; label?: number; kind?: 'baseFront' | 'wallFront' };
    const raw: Raw[] = [];
    const FRONT = new THREE.Vector3(0, 0, 1), BACK = new THREE.Vector3(0, 0, -1), UP = new THREE.Vector3(0, 1, 0);
    const units = tops.map((node) => {
      const b = new THREE.Box3().setFromObject(node).applyMatrix4(inv);
      return { node, n: node.name.replace(/_/g, ' '), box: b };
    });
    // left-to-right index of each unit within its row
    const rowIndex = (u: (typeof units)[number]) => {
      const row = units.filter((x) => x.n.split(' ')[0] === u.n.split(' ')[0]).sort((a, b) => a.box.min.x - b.box.min.x);
      return row.indexOf(u);
    };
    units.forEach((u) => {
      const { node, n, box } = u;
      const meshes: THREE.Mesh[] = [];
      node.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      if (/cabinet|frame/.test(n)) {
        const isFrame = /frame/.test(n), isWall = /top cabinet/.test(n);
        const ui = rowIndex(u) * 0.1;
        const c0 = box.getCenter(new THREE.Vector3()), s0 = box.getSize(new THREE.Vector3());
        meshes.forEach((m) => {
          const wood = /wood/.test((m.material as THREE.Material).name);
          const g = bake(m, inv.clone().multiply(m.matrixWorld));
          islands(g).forEach((part) => {
            part.computeBoundingBox();
            const pb = part.boundingBox!, c = pb.getCenter(new THREE.Vector3()), sz = pb.getSize(new THREE.Vector3());
            part.translate(-c.x, -c.y, -c.z);
            const mesh = new THREE.Mesh(wood ? boxUV(part, new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)) : part, wood ? elm : black);
            mesh.position.copy(c); mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false;
            built.add(mesh);
            if (wood) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(part, 30), ghostMat); l.position.copy(c); ghost.add(l); }
            // role of the board inside its unit
            const thin = sz.x <= sz.y && sz.x <= sz.z ? 'x' : sz.y <= sz.z ? 'y' : 'z';
            let sub = 4, dir = FRONT, front = false;
            if (!wood) { sub = 6; front = true; }                                   // handle, after its front
            else if (thin === 'y') sub = c.y < box.min.y + s0.y * 0.25 ? 0 : c.y > box.max.y - s0.y * 0.15 ? 3 : 4;   // bottom / top / shelf
            else if (thin === 'x') sub = 1;                                         // side
            else if (c.z < c0.z) { sub = 2; dir = BACK; }                           // back panel from behind
            else { sub = 5; front = true; }                                         // door / drawer front
            const phase = isFrame ? 0 : isWall ? (front ? 7 : 6) : (front ? 3 : 1);
            raw.push({ obj: mesh, order: phase + ui + sub * 0.01 + c.x * 0.0001, dir, dist: dir === BACK ? 0.7 : 1.0, kind: front && wood ? (isWall ? 'wallFront' : 'baseFront') : undefined });
          });
        });
        node.removeFromParent();
        return;
      }
      // appliances, worktop, splashback: one piece each
      meshes.forEach((m) => {
        m.castShadow = true; m.receiveShadow = true;
        const swap = (mat: THREE.Material) => /concrete/.test(mat.name) ? concrete : /brushed_metall|black_matte|metall_black/.test(mat.name) ? black : mat;
        m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material);
      });
      const c = box.getCenter(new THREE.Vector3());
      const pivot = new THREE.Group(); pivot.position.copy(c); pivot.visible = false; built.add(pivot);
      pivot.attach(node);
      const fromTop = /countertop|FRANKE|hob|rh-335/.test(n);
      const order = /Oven/.test(n) ? 2 : /skirting/.test(n) ? 4 : /countertop/.test(n) ? 5 : /FRANKE/.test(n) ? 5.3 : /hob/.test(n) ? 5.4 : /rh-335/.test(n) ? 5.6 : /hood/.test(n) ? 8 : 5.8;
      raw.push({ obj: pivot, order, dir: fromTop ? UP : /skirting/.test(n) ? BACK : FRONT, dist: fromTop ? 0.6 : 0.9, label: /countertop/.test(n) ? 0 : undefined });
    });

    // 2) labels on the biggest front of the base and of the wall units
    const sorted = raw.sort((a, b) => a.order - b.order);
    const area = (o: THREE.Object3D) => { const v = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()); return v.x * v.y; };
    const biggest = (k: Raw['kind']) => sorted.filter((x) => x.kind === k).sort((a, b) => area(b.obj) - area(a.obj))[0];
    const base = biggest('baseFront'), wall = biggest('wallFront');
    if (base) base.label = 1;
    if (wall) wall.label = 2;

    // 3) one after another, overlapping a little: a few parts are in motion at any time
    const N = sorted.length;
    sorted.forEach((x, i) => {
      const to = x.obj.position.clone();
      pieces.push({ mesh: x.obj, to, from: to.clone().addScaledVector(x.dir, x.dist), t0: (i / N) * 0.86, label: x.label });
    });
    apply();
    el.dataset.ready = 'true';
  });

  const ease = (t: number) => 1 - Math.pow(1 - t, 3);
  const DUR = 0.09;
  const local = (pc: Piece) => Math.min(1, Math.max(0, (state.p - pc.t0) / DUR));
  function apply() {
    pieces.forEach((pc) => {
      const t = local(pc);
      pc.mesh.visible = state.p > pc.t0;
      pc.mesh.position.lerpVectors(pc.from, pc.to, ease(t));
    });
    ghostMat.opacity = 0.4 * Math.max(0, 1 - state.p * 1.15);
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
