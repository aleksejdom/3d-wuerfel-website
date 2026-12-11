import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildVehicle, type VehicleKind } from './vehicles';

/**
 * Small turning 3D previews above the vehicle buttons of the game gate.
 * One transparent canvas covers the whole picker; every slot is drawn into its own viewport,
 * so six previews cost one WebGL context.
 */
export function mountVehiclePreviews(canvas: HTMLCanvasElement, host: HTMLElement, slots: HTMLElement[]) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setScissorTest(true);
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  camera.position.set(0, 1.25, 4.1); camera.lookAt(0, 0.12, 0);

  const views = slots.map((slot, i) => {
    const scene = new THREE.Scene(); scene.environment = env; scene.environmentIntensity = 0.9;
    scene.add(new THREE.HemisphereLight('#ffffff', '#3a3a3a', 0.6));
    const key = new THREE.DirectionalLight('#ffffff', 2.2); key.position.set(2.5, 4, 3); scene.add(key);
    const paint = new THREE.MeshPhysicalMaterial({ color: slot.dataset.accent || '#cccccc', roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.15 });
    const v = buildVehicle((slot.dataset.vkind || 'toy') as VehicleKind, paint).group;
    const box = new THREE.Box3().setFromObject(v), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group(); pivot.add(v);
    v.position.set(-c.x, -box.min.y, -c.z); pivot.scale.setScalar(1.55 / Math.max(size.x, size.z, size.y * 1.3));
    pivot.rotation.y = i * 1.1; scene.add(pivot);
    return { slot, scene, pivot, btn: slot.closest('button') };
  });

  let on = false, last = 0, W = 0, H = 0;
  const frame = (now: number) => {
    if (!on) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const hr = host.getBoundingClientRect();
    if (Math.round(hr.width) !== W || Math.round(hr.height) !== H) { W = Math.round(hr.width); H = Math.round(hr.height); renderer.setSize(W, H, false); }
    renderer.setScissor(0, 0, W, H); renderer.setViewport(0, 0, W, H); renderer.clear();
    for (const v of views) {
      const r = v.slot.getBoundingClientRect(); if (!r.width) continue;
      const active = v.btn?.getAttribute('aria-pressed') === 'true';
      v.pivot.rotation.y += dt * (active ? 1.5 : 0.7);            // the chosen one turns faster
      const x = r.left - hr.left, y = H - (r.bottom - hr.top);
      renderer.setViewport(x, y, r.width, r.height); renderer.setScissor(x, y, r.width, r.height);
      camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
      renderer.render(v.scene, camera);
    }
    requestAnimationFrame(frame);
  };
  return { run(v: boolean) { if (v === on) return; on = v; if (v) { last = performance.now(); requestAnimationFrame(frame); } } };
}
