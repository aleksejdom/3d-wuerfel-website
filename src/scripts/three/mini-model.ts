import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Small interactive 3D object inside the laptop mockup of the website card:
 * the visitor drags to turn it, as on a real product site. Renders only while on screen.
 */
export function mountMiniModel(el: HTMLElement) {
  const src = el.dataset.miniModel!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  el.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;
  const sun = new THREE.DirectionalLight('#ffffff', 1.4); sun.position.set(2, 4, 3); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true;
  controls.autoRotate = true; controls.autoRotateSpeed = 1.6;
  controls.minPolarAngle = Math.PI * 0.2; controls.maxPolarAngle = Math.PI * 0.5;
  controls.addEventListener('start', () => { controls.autoRotate = false; el.classList.add('is-touched'); });
  controls.addEventListener('end', () => setTimeout(() => (controls.autoRotate = true), 2500));

  const size = () => {
    const w = el.clientWidth, h = el.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / Math.max(h, 1); camera.updateProjectionMatrix();
  };
  size(); new ResizeObserver(size).observe(el);

  new GLTFLoader().load(src, (gltf) => {
    const root = gltf.scene;
    const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3());
    root.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
    scene.add(root);
    const sphere = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere());
    controls.target.copy(sphere.center);
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const dist = sphere.radius / Math.sin(Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * camera.aspect)) / 2) * 0.8;
    camera.position.copy(sphere.center).add(new THREE.Vector3(1, 0.45, 1.1).normalize().multiplyScalar(dist));
    el.dataset.ready = 'true';
  });

  let visible = false;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) loop(); }, { threshold: 0.05 }).observe(el);
  function loop() {
    if (!visible) return;
    controls.update(); renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
}
