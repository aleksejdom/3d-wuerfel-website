import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildGripper, GRIP_CLIP } from './gripper-model';

/**
 * AR exhibit (Metall & Maschinenbau): the gripper from section 04, five times enlarged, hanging from
 * a linear axis on a trade-fair plinth. Plays the same clip that the AR export carries:
 *  - ad3d:villa "open"  → set the part down and open the housing (clip 1 → 4.6 s)
 *  - ad3d:villa "close" → close the housing and pick the part up again (clip 9 → 12.6 s)
 *  - ad3d:villa "demo"  → the whole 13-second clip, including opening and closing the jaws
 *  - ad3d:export        → GLB with the clip, for <model-viewer>
 */
export function initGripViewer(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const g = buildGripper({ stand: true });
  const root = g.root;
  root.name = 'Greifer_Exponat';
  root.scale.setScalar(0.5);                         // 1 mm of the gripper = 5 mm: five times life size
  root.children[0].position.y = 226 * 0.01;          // plinth on the floor
  scene.add(root);

  camera.fov = 30; camera.near = 0.05; camera.far = 20; camera.updateProjectionMatrix();
  camera.position.set(2.1, 1.95, 2.85);
  const target = new THREE.Vector3(-0.08, 1.02, 0);
  camera.lookAt(target);
  scene.traverse((o) => {
    const l = o as THREE.DirectionalLight;
    if (l.isDirectionalLight) {
      l.position.set(2.2, 4.2, 2.6);
      Object.assign(l.shadow.camera, { left: -1.2, right: 1.2, top: 2.2, bottom: -0.2, near: 0.5, far: 10 });
      l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.normalBias = 0.01;
    }
  });

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.6;
  controls.minDistance = 1.0; controls.maxDistance = 5;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  const clip = g.clip();
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.play();
  let time = 0, stopAt = 0, playing = false, demo = false;
  const set = (open: boolean) => el.dispatchEvent(new CustomEvent('ad3d:villa-state', { detail: open, bubbles: true }));
  const playSeg = (a: number, b: number) => { time = a; stopAt = b; playing = true; };

  el.addEventListener('ad3d:villa', ((e: CustomEvent<'open' | 'close' | 'demo'>) => {
    demo = e.detail === 'demo';
    if (demo) { playSeg(0, GRIP_CLIP.length); controls.autoRotate = true; return; }
    if (e.detail === 'open') { playSeg(...(GRIP_CLIP.open as unknown as [number, number])); set(true); }
    else { playSeg(...(GRIP_CLIP.close as unknown as [number, number])); set(false); }
  }) as EventListener);

  el.addEventListener('ad3d:export', ((e: CustomEvent<(buf: ArrayBuffer) => void>) => {
    action.time = 0; mixer.update(0);
    new GLTFExporter().parseAsync(root, { binary: true, animations: [clip] }).then((r) => {
      action.time = time; mixer.update(0);
      e.detail(r as ArrayBuffer);
    });
  }) as EventListener);

  return (dt: number) => {
    controls.update();
    if (playing) {
      time = Math.min(time + dt, stopAt);
      if (demo) set(time > 4 && time < 9.5);
      if (time >= stopAt) { playing = false; if (demo) { demo = false; time = 0; } }
    }
    action.time = time;
    mixer.update(0);
  };
}
