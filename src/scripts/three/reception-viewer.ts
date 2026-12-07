import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeMaterial } from './materials';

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

  const tex = (src: string, rep: number) => {
    const t = new THREE.TextureLoader().load(src);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
    return t;
  };
  const concrete = new THREE.MeshStandardMaterial({ map: tex('/models/tex/beton.jpg', 0.02), color: '#a39b91', roughness: 0.9 });
  const solid = new THREE.MeshPhysicalMaterial({ color: '#f1efea', roughness: 0.35, clearcoat: 0.5 });
  const greens = ['#3f6b35', '#56803f', '#2f5a2c', '#6a8f4a'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide }));
  const olive = new THREE.MeshStandardMaterial({ color: '#8a9a5f', roughness: 0.7, side: THREE.DoubleSide });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d6d8db', metalness: 1, roughness: 0.18 });
  const leather = new THREE.MeshPhysicalMaterial({ color: '#2f2a27', roughness: 0.55, sheen: 0.3, sheenColor: new THREE.Color('#6b5d55') });
  const rubber = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.7 });
  const brass = new THREE.MeshStandardMaterial({ color: '#c8a35c', metalness: 1, roughness: 0.28 });
  let lamella: THREE.Material = makeMaterial('eiche');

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
      if (/Reception_Desk/.test(n)) { m.material = lamella; deskMeshes.push(m); }
      else if (/Reception_Add/.test(n)) { m.material = solid; deskMeshes.push(m); }
      else if (/Wall/.test(n)) m.material = concrete;
      else if (/Structure/.test(n)) m.material = chrome;            // office chair frame
      else if (/Seating/.test(n)) m.material = leather;
      else if (/Wheel/.test(n)) m.material = rubber;
      else if (/Vase/.test(n)) { m.material = brass; vase = m; }
      else if (/Dried_Branch/.test(n)) { m.material = olive; m.castShadow = false; branches.push(m); }
      else { m.material = greens[gi++ % greens.length]; m.castShadow = false; }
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
    lamella = makeMaterial(e.detail);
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
