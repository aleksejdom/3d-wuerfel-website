import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeMaterial } from './materials';
import { boxUV, photoConcrete, photoWood } from './pbr';

const WOODS: Record<string, 'eiche' | 'nussbaum' | 'esche'> = { eiche: 'eiche', nussbaum: 'nussbaum', esche: 'esche', holz: 'eiche' };
/** lamella finish: photographed veneers for the woods, satin lacquer for the colours */
function lamellaMat(key: string): THREE.Material {
  if (WOODS[key]) return photoWood(WOODS[key], key === 'esche' ? '#f2e9dc' : '#e2c8a2');
  const m = makeMaterial(key);
  if ((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) Object.assign(m, { roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  else m.roughness = Math.min(m.roughness, 0.6);
  return m;
}

/**
 * Reception set for the Schreiner AR section, from the uploaded scene (/models/empfang.glb):
 * lamella counter with a white diagonal cover, concrete back wall with canopy, a vertical strip
 * of plants on the wall, a vase with branches, and a laptop on the counter.
 *  - ad3d:material <key> → lamella finish (woods or lacquer colours)
 *  - ad3d:length <cm>    → counter length (the counter is scaled along its run, wall stays)
 *  - ad3d:export         → GLB of the current configuration in metres
 */
export const RECEPTION_SRC = '/models/empfang.glb';
const IN = 0.0254;                 // the scene is modelled in inches
const BASE_CM = 287;               // counter length as modelled

export function initReception(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 34; camera.near = 0.05; camera.far = 40; camera.updateProjectionMatrix();
  camera.position.set(3.4, 2.1, 6.6);
  const target = new THREE.Vector3(0, 1.25, 0);
  camera.lookAt(target);
  scene.traverse((o) => {
    const l = o as THREE.DirectionalLight;
    if (l.isDirectionalLight) {
      l.position.set(2.2, 5, 4.5);
      Object.assign(l.shadow.camera, { left: -3, right: 3, top: 3.5, bottom: -1, near: 0.5, far: 15 });
      l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.normalBias = 0.02;
    }
  });

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.5;
  controls.minAzimuthAngle = -1.2; controls.maxAzimuthAngle = 1.2;   // stay in front of the wall
  controls.minDistance = 2.2; controls.maxDistance = 9;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  const concrete = photoConcrete('#a59f97');
  // mineral solid surface: warm white, satin, a hint of translucency at the edges
  const solid = new THREE.MeshPhysicalMaterial({ color: '#efece6', roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.25, sheen: 0.2, sheenColor: new THREE.Color('#ffffff') });
  // leaves: muted natural greens with a waxy sheen and light passing through, not flat game colours
  const leaf = (c: string) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.48, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color('#c8e0a8'), transmission: 0.08, thickness: 0.2, side: THREE.DoubleSide });
  const greens = ['#3d5a32', '#4c6b3a', '#33502c', '#5c7546', '#46613a'].map(leaf);
  const olive = new THREE.MeshPhysicalMaterial({ color: '#8b8a6a', roughness: 0.62, sheen: 0.4, sheenColor: new THREE.Color('#d9d4b0'), side: THREE.DoubleSide });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d6d8db', metalness: 1, roughness: 0.18 });
  const leather = new THREE.MeshPhysicalMaterial({ color: '#2f2a27', roughness: 0.55, sheen: 0.3, sheenColor: new THREE.Color('#6b5d55') });
  const rubber = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.7 });
  const brass = new THREE.MeshStandardMaterial({ color: '#c8a35c', metalness: 1, roughness: 0.28 });
  let lamella: THREE.Material = lamellaMat('eiche');

  const set = new THREE.Group(); set.name = 'Empfang';
  set.rotation.y = Math.PI;                 // modelled facing −z; the visitor side faces the camera
  set.scale.setScalar(IN);
  scene.add(set);
  const desk = new THREE.Group(); desk.name = 'Theke';
  let deskMeshes: THREE.Mesh[] = [];
  let vase: THREE.Object3D | null = null, laptop: THREE.Group | null = null;
  const branches: THREE.Mesh[] = [];

  new GLTFLoader().load(RECEPTION_SRC, (gltf) => {
    const root = gltf.scene;
    let gi = 0;
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const named = (m: THREE.Object3D) => { let n: THREE.Object3D | null = m; while (n && !/\d{3}$/.test(n.name)) n = n.parent; return n?.name ?? m.name; };
    set.add(root);
    set.add(desk);
    set.updateMatrixWorld(true);
    let macBox: THREE.Box3 | null = null;
    meshes.forEach((m) => {
      const n = named(m);
      m.castShadow = true; m.receiveShadow = true;
      if (/^Mac_Manitor/.test(n)) macBox = new THREE.Box3().setFromObject(m).applyMatrix4(set.matrixWorld.clone().invert());
      if (/^Mac_/.test(n)) { m.removeFromParent(); return; }      // replaced by a plain laptop below
      if (/Reception_Desk/.test(n)) { m.geometry = boxUV(m.geometry, m.matrixWorld, { grain: 1, tile: 0.8 }); m.material = lamella; deskMeshes.push(m); }
      else if (/Reception_Add/.test(n)) { m.material = solid; deskMeshes.push(m); }
      else if (/Wall/.test(n)) { m.geometry = boxUV(m.geometry, m.matrixWorld, { grain: 0, tile: 2.2 }); m.material = concrete; }
      else if (/Structure/.test(n)) m.material = chrome;            // office chair frame
      else if (/Seating/.test(n)) m.material = leather;
      else if (/Wheel/.test(n)) m.material = rubber;
      else if (/Vase/.test(n)) { m.material = brass; vase = m; }
      else if (/Dried_Branch/.test(n)) { m.material = olive; m.castShadow = false; branches.push(m); }
      else { m.material = greens[gi++ % greens.length]; }
    });
    // counter parts (and what stands on it) into their own group so the length scales them along x
    [...deskMeshes, ...(vase ? [vase] : []), ...branches].forEach((m) => desk.attach(m));
    // laptop where the desktop computer stood, screen towards the staff side
    laptop = makeLaptop();
    laptop.scale.setScalar(1 / IN);
    // on the raised counter top, left of the white cover, opened towards the staff side
    const db = new THREE.Box3();
    deskMeshes.forEach((m) => { if (m.material !== solid) db.expandByObject(m); });
    db.applyMatrix4(set.matrixWorld.clone().invert());
    const mb = macBox as THREE.Box3 | null;
    laptop.position.set(mb ? (mb.min.x + mb.max.x) / 2 : (db.min.x + db.max.x) / 2, db.max.y, mb ? Math.min((mb.min.z + mb.max.z) / 2, db.min.z + 9) : db.min.z + 9);
    desk.add(laptop);
    el.dataset.ready = 'true';
  });

  function makeLaptop() {
    const g = new THREE.Group(); g.name = 'Laptop';
    const alu = new THREE.MeshStandardMaterial({ color: '#b9bcc0', metalness: 0.9, roughness: 0.32 });
    const screen = new THREE.MeshStandardMaterial({ color: '#0d1014', roughness: 0.15, emissive: '#1d2a3a', emissiveIntensity: 0.6 });
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.012, 0.22, 2, 0.004), alu);
    base.position.y = 0.006; g.add(base);
    const lid = new THREE.Group(); lid.position.set(0, 0.012, -0.108); lid.rotation.x = -0.32; g.add(lid);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.21, 0.008, 2, 0.004), alu); back.position.y = 0.105; lid.add(back);
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.18), screen); disp.position.set(0, 0.108, 0.0045); lid.add(disp);
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
    return g;
  }

  el.addEventListener('ad3d:material', ((e: CustomEvent<string>) => {
    lamella = lamellaMat(e.detail);
    deskMeshes.forEach((m) => { if (m.material !== solid) m.material = lamella; });
  }) as EventListener);
  el.addEventListener('ad3d:length', ((e: CustomEvent<number>) => {
    const s = e.detail / BASE_CM;
    desk.scale.x = s;
    // keep laptop and vase their real size: undo the stretch on them
    if (laptop) laptop.scale.set(1 / IN / s, 1 / IN, 1 / IN);
    [vase, ...branches].forEach((v) => { if (!v) return; v.scale.x = (v.userData.sx ??= v.scale.x) / s; });
  }) as EventListener);
  el.addEventListener('ad3d:export', ((e: CustomEvent<(buf: ArrayBuffer) => void>) => {
    new GLTFExporter().parseAsync(set, { binary: true }).then((r) => e.detail(r as ArrayBuffer));
  }) as EventListener);

  return () => controls.update();
}
