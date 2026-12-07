import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Skull with brain for the AR section (Medizin & Dental), /models/schaedel.glb.
 * Built from the uploaded "The brain inside the Skull" model: the calvaria is split off along a
 * craniotomy plane and hinged at the back. Clip "Schaedel" (10 s): closed 0–1 s, the skull cap
 * opens 1–3.6 s, holds, closes 6.5–9.1 s. Events as in the villa viewer (ad3d:villa open/close/demo).
 */
export const SKULL_SRC = '/models/schaedel.glb';
const OPEN_FROM = 1, OPEN_TO = 3.6, LENGTH = 10;

export function initSkull(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 30; camera.near = 0.02; camera.far = 6; camera.updateProjectionMatrix();
  camera.position.set(-0.44, 0.3, 0.52);
  const target = new THREE.Vector3(0, 0.13, -0.01);
  camera.lookAt(target);
  scene.traverse((o) => {
    // the shared shadow-catcher plane sits at y = 0, exactly where the lawn plate's top face is:
    // that coplanar pair z-fights and makes the tree shadows flicker, so drop it below the plate
    const g = o as THREE.Mesh;
    
    const l = o as THREE.DirectionalLight;
    if (!l.isDirectionalLight) return;
    l.position.set(-1.0, 2.2, 1.2);
    Object.assign(l.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.5, far: 6 });
    l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0002; l.shadow.normalBias = 0.0025; l.shadow.radius = 3;
  });

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.8;
  controls.minDistance = 0.35; controls.maxDistance = 1.4;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  let mixer: THREE.AnimationMixer | null = null;
  let action: THREE.AnimationAction | null = null;
  let time = 0;            // current clip time
  let goal = 0;            // clip time we are easing toward (open/close)
  let demo = false;        // playing the full presentation
  let lastOpen = false;

  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(SKULL_SRC, (gltf) => {
    const root = gltf.scene;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      const glass = mat.transparent || mat.name === 'Glas';
      m.castShadow = !glass; m.receiveShadow = true;
      if (glass) { mat.depthWrite = false; mat.envMapIntensity = 1.4; }
    });
    scene.add(root);
    mixer = new THREE.AnimationMixer(root);
    const clip = gltf.animations[0];
    if (clip) {
      action = mixer.clipAction(clip);
      action.play();
      mixer.update(0);
    }
    el.dataset.ready = 'true';
  });

  const set = (open: boolean) => {
    if (open !== lastOpen) { lastOpen = open; el.dispatchEvent(new CustomEvent('ad3d:villa-state', { detail: open, bubbles: true })); }
  };

  el.addEventListener('ad3d:villa', ((e: CustomEvent<'open' | 'close' | 'demo'>) => {
    if (e.detail === 'demo') { demo = true; time = 0; controls.autoRotate = true; return; }
    demo = false;
    // start the move from the closed/open rest pose of the clip
    if (time < OPEN_FROM || time > OPEN_TO) time = lastOpen ? OPEN_TO : OPEN_FROM;
    goal = e.detail === 'open' ? OPEN_TO : OPEN_FROM;
    set(e.detail === 'open');
  }) as EventListener);

  const tick = (dt: number) => {
    controls.update();
    if (!mixer || !action) return;
    if (demo) {
      time += dt;
      set(time > 2 && time < 8);
      if (time >= LENGTH) { demo = false; time = 0; goal = 0; }
    } else if (time !== goal) {
      const step = dt;                        // clip runs at real speed: 5 s to open
      time = Math.abs(goal - time) <= step ? goal : time + Math.sign(goal - time) * step;
    }
    action.time = time;
    mixer.update(0);
  };
  return tick;
}
