import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Dental treatment unit for the Medizin AR section, /models/behandlungsstuhl.glb:
 * a modelled unit (leather, brushed aluminium, control panel textures) in real size, set on the floor,
 * so the same GLB is placed 1:1 in the practice room in AR.
 */
export const CHAIR_SRC = '/models/behandlungsstuhl.glb';
const REAL_LENGTH = 2.0;   // metres, longest horizontal side (sanity check only)

export function initChair(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 32; camera.near = 0.05; camera.far = 30; camera.updateProjectionMatrix();
  camera.position.set(2.6, 1.9, 3.0);
  const target = new THREE.Vector3(0, 0.7, 0);
  camera.lookAt(target);
  scene.traverse((o) => {
    const l = o as THREE.DirectionalLight;
    if (!l.isDirectionalLight) return;
    l.position.set(-2.2, 4.5, 2.6);
    Object.assign(l.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 12 });
    l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0003; l.shadow.normalBias = 0.01;
  });
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true; controls.enablePan = true; controls.zoomToCursor = true; // zoom right into instruments or lamp
  controls.autoRotate = true; controls.autoRotateSpeed = 0.7;
  controls.minDistance = 2; controls.maxDistance = 7;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  new GLTFLoader().load(CHAIR_SRC, (gltf) => {
    const root = gltf.scene;
    // the model is built in metres; only rescale a file that is clearly in other units
    const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3());
    const longest = Math.max(size.x, size.z);
    if (longest < REAL_LENGTH * 0.5 || longest > REAL_LENGTH * 2) root.scale.setScalar(REAL_LENGTH / longest);
    const b2 = new THREE.Box3().setFromObject(root), c = b2.getCenter(new THREE.Vector3());
    root.position.set(-c.x, -b2.min.y, -c.z);
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(root);
    const h = b2.max.y - b2.min.y;
    target.set(0, h * 0.45, 0); controls.target.copy(target);
    // frame the whole unit tightly: distance from the bounding sphere and the narrower field of view
    const fit = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere());
    const vfov = THREE.MathUtils.degToRad(camera.fov), hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dist = fit.radius / Math.sin(Math.min(vfov, hfov) / 2) * 0.92;
    const dir = camera.position.clone().sub(target).normalize();
    camera.position.copy(target).addScaledVector(dir, dist);
    controls.minDistance = dist * 0.18; controls.maxDistance = dist * 1.6;
    el.dataset.ready = 'true';
  });
  return () => controls.update();
}
