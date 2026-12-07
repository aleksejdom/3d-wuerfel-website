import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildEar, EAR_CLIP, S } from './ear-model';

/**
 * Ear model for the AR section (Medizin & Dental): enlarged ear on the consultation table.
 * Drives the same "Schnitt" clip that the AR export carries, so the page and AR behave alike:
 *  - ad3d:villa "open" / "close" → scrub the opening segment (1 s ↔ 3.6 s) forward or back
 *  - ad3d:villa "demo"           → play the whole 10-second clip once
 *  - ad3d:export                 → GLB with the clip, for <model-viewer>
 */
export function initEarViewer(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const ear = buildEar();
  const root = ear.root;
  root.name = 'Ohrmodell';
  // ~33 cm wide on the table (about 5.5× life size), standing on its lower face
  root.scale.setScalar(0.34);
  root.children[0].position.set(0, 36 * S, (55 * S) / 2);
  scene.add(root);

  camera.fov = 30; camera.near = 0.02; camera.far = 10; camera.updateProjectionMatrix();
  camera.position.set(0.62, 0.38, 0.76);
  const target = new THREE.Vector3(-0.02, 0.18, 0.02);
  camera.lookAt(target);
  scene.traverse((o) => {
    const l = o as THREE.DirectionalLight;
    if (l.isDirectionalLight) {
      l.position.set(1.4, 2.4, 1.8);
      Object.assign(l.shadow.camera, { left: -0.5, right: 0.5, top: 0.5, bottom: -0.5, near: 0.5, far: 6 });
      l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.normalBias = 0.002;
    }
  });

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.7;
  controls.minDistance = 0.6; controls.maxDistance = 2.4;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  const clip = ear.clip();
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.play();
  const [A, B] = EAR_CLIP.open;
  let time = 0, goal = 0, demo = false, lastOpen = false;
  const set = (open: boolean) => {
    if (open !== lastOpen) { lastOpen = open; el.dispatchEvent(new CustomEvent('ad3d:villa-state', { detail: open, bubbles: true })); }
  };

  el.addEventListener('ad3d:villa', ((e: CustomEvent<'open' | 'close' | 'demo'>) => {
    if (e.detail === 'demo') { demo = true; time = 0; controls.autoRotate = true; return; }
    demo = false;
    if (time < A || time > B) time = lastOpen ? B : A;
    goal = e.detail === 'open' ? B : A;
    set(e.detail === 'open');
  }) as EventListener);

  el.addEventListener('ad3d:export', ((e: CustomEvent<(buf: ArrayBuffer) => void>) => {
    // export from the closed pose so the AR model starts as a head section with the ear
    action.time = 0; mixer.update(0);
    new GLTFExporter().parseAsync(root, { binary: true, animations: [clip], maxTextureSize: 1024 }).then((r) => {
      action.time = time; mixer.update(0);
      e.detail(r as ArrayBuffer);
    });
  }) as EventListener);

  return (dt: number) => {
    controls.update();
    if (demo) {
      time += dt;
      set(time > 2 && time < 8);
      if (time >= EAR_CLIP.length) { demo = false; time = 0; goal = 0; }
    } else if (time !== goal) {
      time = Math.abs(goal - time) <= dt ? goal : time + Math.sign(goal - time) * dt;
    }
    action.time = time;
    mixer.update(0);
  };
}
