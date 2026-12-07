import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Architect's model of a Stadtvilla (modelled in Blender, /models/stadtvilla.glb).
 * The GLB holds one clip "Vorfuehrung" (20 s): closed 0–2 s, roof + upper floor rise 2–7 s,
 * hold until 13 s, close 13–18 s. The viewer scrubs that clip:
 *  - ad3d:villa "open" / "close"  → ease the house open or shut (clip 2 s ↔ 7 s)
 *  - ad3d:villa "demo"            → play the full 20-second presentation
 * It dispatches ad3d:villa-state with true/false whenever the house ends up open or closed.
 */
export const VILLA_SRC = '/models/stadtvilla.glb';
const OPEN_FROM = 2, OPEN_TO = 7, LENGTH = 20;

export function initVilla(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 32; camera.near = 0.05; camera.far = 8; camera.updateProjectionMatrix();
  camera.position.set(0.74, 0.58, 0.94);
  const target = new THREE.Vector3(0, 0.15, -0.02);
  camera.lookAt(target);
  scene.traverse((o) => {
    // the shared shadow-catcher plane sits at y = 0, exactly where the lawn plate's top face is:
    // that coplanar pair z-fights and makes the tree shadows flicker, so drop it below the plate
    const g = o as THREE.Mesh;
    if (g.isMesh && (g.material as THREE.Material).type === 'ShadowMaterial') g.position.y = -0.008;
    const l = o as THREE.DirectionalLight;
    if (!l.isDirectionalLight) return;
    l.position.set(-1.3, 2.1, 0.7);
    Object.assign(l.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 0.5, far: 6 });
    l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0002; l.shadow.normalBias = 0.0025; l.shadow.radius = 3;
  });

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.8;
  controls.minDistance = 0.8; controls.maxDistance = 2.2;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  let mixer: THREE.AnimationMixer | null = null;
  let action: THREE.AnimationAction | null = null;
  let time = 0;            // current clip time
  let goal = 0;            // clip time we are easing toward (open/close)
  let demo = false;        // playing the full presentation
  let lastOpen = false;

  new GLTFLoader().load(VILLA_SRC, (gltf) => {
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
      set(time > 4.5 && time < 15.5);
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
