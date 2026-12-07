import * as THREE from 'three';
import { gsap } from 'gsap';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Explosion of true wireless earbuds with their charging case (Agenturen, section 04).
 * Built procedurally: case base with red accent ring, hinged lid, two earbuds, and inside
 * a speaker driver (label 0 · Treiber), the battery (label 1 · Akku) and the board with
 * the chip (label 2 · Chip). Scrolling moves everything apart along its own path.
 */
export function initEarbuds(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 30; camera.near = 0.1; camera.far = 60; camera.updateProjectionMatrix();
  const target = new THREE.Vector3(0, 1.35, 0);
  camera.position.set(4.0, 3.7, 8.2);
  camera.lookAt(target);
  scene.traverse((o) => {
    const l = o as THREE.DirectionalLight;
    if (l.isDirectionalLight) {
      l.position.set(3, 7, 5); l.intensity = 2.2;
      Object.assign(l.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
      l.shadow.camera.updateProjectionMatrix(); l.shadow.mapSize.set(2048, 2048); l.shadow.normalBias = 0.02;
    }
    const g = o as THREE.Mesh;
    if (g.isMesh && (g.material as THREE.Material).type === 'ShadowMaterial') ((g.material as THREE.ShadowMaterial).opacity = 0.35);
  });
  const rimL = new THREE.PointLight('#ff3b24', 30, 12, 1.6); rimL.position.set(-3, 2.2, -2.5); scene.add(rimL);
  const rimR = new THREE.PointLight('#ff6a4d', 14, 10, 1.6); rimR.position.set(3.2, 0.6, -1.5); scene.add(rimR);

  // materials
  const shell = new THREE.MeshPhysicalMaterial({ color: '#16161a', roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.25 });
  const matte = new THREE.MeshStandardMaterial({ color: '#202024', roughness: 0.7 });
  const silicone = new THREE.MeshStandardMaterial({ color: '#2b2b30', roughness: 0.85 });
  const red = new THREE.MeshStandardMaterial({ color: '#e5432e', metalness: 0.55, roughness: 0.28, emissive: '#6e0f05', emissiveIntensity: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: '#c9ccd1', metalness: 1, roughness: 0.22 });
  const mesh = new THREE.MeshStandardMaterial({ color: '#3a3b40', metalness: 0.7, roughness: 0.5 });
  const board = new THREE.MeshStandardMaterial({ color: '#17201b', roughness: 0.5 });
  const chipM = new THREE.MeshStandardMaterial({ color: '#0c0c0e', roughness: 0.3, metalness: 0.2 });
  const gold = new THREE.MeshStandardMaterial({ color: '#d2a95a', metalness: 1, roughness: 0.3 });
  const cell = new THREE.MeshStandardMaterial({ color: '#2a2c31', roughness: 0.45, metalness: 0.3 });

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o;
  };

  // flat ring along the outline of a rounded box (accent at the parting line)
  const rr = (w: number, d: number, r: number) => {
    const s = new THREE.Shape(), x = -w / 2, y = -d / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
    return s;
  };
  const ring = (w: number, d: number, r: number, h: number, inset = 0.05) => {
    const s = rr(w, d, r); s.holes.push(rr(w - inset * 2, d - inset * 2, Math.max(0.02, r - inset)) as unknown as THREE.Path);
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 12 });
    g.rotateX(-Math.PI / 2); g.translate(0, -h / 2, 0);
    return g;
  };

  const group = new THREE.Group();
  group.rotation.y = -0.42;
  group.position.x = -0.25;
  scene.add(group);

  // case base (height 0.9) with a red ring at the parting line and two pockets on top
  const base = new THREE.Group(); group.add(base);
  add(base, new RoundedBoxGeometry(2.5, 0.9, 1.4, 6, 0.4), shell, 0, 0.45, 0);
  add(base, ring(2.52, 1.42, 0.42, 0.07), red, 0, 0.86, 0);
  const inner = new THREE.MeshStandardMaterial({ color: '#0d0d0f', roughness: 0.92 });
  add(base, new RoundedBoxGeometry(2.2, 0.02, 1.12, 3, 0.01), inner, 0, 0.9, 0);
  const pocket = new THREE.CircleGeometry(0.34, 32);
  [-0.58, 0.58].forEach((x) => { const p = add(base, pocket, chipM, x, 0.912, 0.05); p.rotation.x = -Math.PI / 2; p.scale.set(1, 1.25, 1); });
  add(base, new RoundedBoxGeometry(0.34, 0.08, 0.04, 2, 0.02), steel, 0, 0.3, 0.705);       // USB-C port surround

  // lid on a hinge at the back top edge, open at rest
  const hinge = new THREE.Group(); hinge.position.set(0, 0.9, -0.7); group.add(hinge);
  add(hinge, new RoundedBoxGeometry(2.5, 0.5, 1.4, 6, 0.24), shell, 0, 0.2, 0.7);
  add(hinge, ring(2.52, 1.42, 0.42, 0.05), red, 0, 0.0, 0.7);
  add(hinge, new RoundedBoxGeometry(2.2, 0.02, 1.12, 3, 0.01), inner, 0, -0.06, 0.7);
  hinge.rotation.x = -1.92;

  // earbud: head + ear tip + stem with red tip
  const bud = (side: 1 | -1) => {
    const g = new THREE.Group();
    const head = add(g, new THREE.SphereGeometry(0.34, 40, 28), shell, 0, 0, 0); head.scale.set(1, 0.92, 0.86);
    const tip = add(g, new THREE.SphereGeometry(0.2, 32, 20), silicone, -0.18 * side, 0.04, 0.22); tip.scale.set(0.9, 0.9, 1.1);
    add(g, new THREE.CircleGeometry(0.06, 20), mesh, 0.21 * side, 0.12, 0.25).rotation.y = 0.5 * side;  // mic grille
    const stem = add(g, new THREE.CapsuleGeometry(0.11, 0.78, 8, 20), shell, 0.06 * side, -0.55, 0); stem.rotation.z = -0.08 * side;
    add(g, new THREE.CylinderGeometry(0.112, 0.112, 0.05, 24), red, 0.1 * side, -0.97, 0).rotation.z = -0.08 * side;
    return g;
  };
  const budL = bud(-1), budR = bud(1);
  budL.position.set(-0.58, 1.18, 0.05); budL.rotation.y = 0.35;
  budR.position.set(0.58, 1.18, 0.05); budR.rotation.y = -0.35;
  group.add(budL, budR);

  // driver (inside the right earbud): frame, cone, dust cap, magnet stack
  const driver = new THREE.Group();
  add(driver, new THREE.TorusGeometry(0.25, 0.035, 12, 40), matte).rotation.x = Math.PI / 2;
  const cone = new THREE.LatheGeometry([new THREE.Vector2(0.05, 0.05), new THREE.Vector2(0.12, 0.03), new THREE.Vector2(0.24, 0)], 40);
  add(driver, cone, mesh);
  add(driver, new THREE.SphereGeometry(0.07, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), steel, 0, 0.03, 0);
  add(driver, new THREE.CylinderGeometry(0.15, 0.15, 0.08, 32), steel, 0, -0.06, 0);
  add(driver, new THREE.CylinderGeometry(0.1, 0.1, 0.1, 32), red, 0, -0.14, 0);
  driver.position.copy(budR.position); driver.rotation.set(0.9, 0, -0.6);
  group.add(driver);

  // battery (inside the case)
  const battery = new THREE.Group();
  add(battery, new RoundedBoxGeometry(1.1, 0.34, 0.56, 4, 0.06), cell);
  add(battery, new THREE.BoxGeometry(1.104, 0.08, 0.564), red, 0, 0.06, 0);
  add(battery, new THREE.BoxGeometry(0.12, 0.05, 0.2), gold, 0.62, 0, 0);
  battery.position.set(-0.35, 0.35, -0.15);
  group.add(battery);

  // board with the chip (inside the case)
  const pcb = new THREE.Group();
  add(pcb, new RoundedBoxGeometry(1.5, 0.05, 0.8, 2, 0.02), board);
  add(pcb, new THREE.BoxGeometry(0.34, 0.06, 0.34), chipM, 0.05, 0.05, 0);
  add(pcb, new THREE.BoxGeometry(0.2, 0.002, 0.2), new THREE.MeshStandardMaterial({ color: '#2a2a2e', metalness: 0.6, roughness: 0.35 }), 0.05, 0.081, 0);
  for (let i = 0; i < 12; i++) add(pcb, new THREE.BoxGeometry(0.06 + (i % 3) * 0.03, 0.04, 0.04 + (i % 2) * 0.03), i % 4 ? chipM : gold, -0.55 + (i % 6) * 0.2, 0.045, i > 5 ? 0.28 : -0.28);
  [-0.6, -0.48, -0.36].forEach((x) => add(pcb, new THREE.BoxGeometry(0.06, 0.012, 0.22), gold, x, 0.03, 0));
  add(pcb, new THREE.CylinderGeometry(0.05, 0.05, 0.05, 16), red, 0.55, 0.05, 0.22);
  pcb.position.set(0.25, 0.62, 0.08);
  group.add(pcb);

  // explosion paths (group space)
  type Part = { obj: THREE.Object3D; base: THREE.Vector3; off: THREE.Vector3; rot?: [THREE.Euler, THREE.Euler] };
  const parts: Part[] = [
    { obj: hinge, base: hinge.position.clone(), off: new THREE.Vector3(-0.15, 1.25, -0.9) },
    { obj: budL, base: budL.position.clone(), off: new THREE.Vector3(-1.75, 1.55, 0.6), rot: [budL.rotation.clone(), new THREE.Euler(0.15, 0.9, 0.35)] },
    { obj: budR, base: budR.position.clone(), off: new THREE.Vector3(-0.55, 2.0, 0.35), rot: [budR.rotation.clone(), new THREE.Euler(0.1, -0.2, 0.25)] },
    { obj: driver, base: driver.position.clone(), off: new THREE.Vector3(0.55, 1.45, 1.0), rot: [driver.rotation.clone(), new THREE.Euler(1.2, 0.3, -0.9)] },
    { obj: battery, base: battery.position.clone(), off: new THREE.Vector3(1.4, 1.05, -0.4), rot: [battery.rotation.clone(), new THREE.Euler(0.25, -0.35, 0.15)] },
    { obj: pcb, base: pcb.position.clone(), off: new THREE.Vector3(1.05, 0.25, 1.35), rot: [pcb.rotation.clone(), new THREE.Euler(0.55, -0.25, 0.2)] },
  ];
  const labelObj: Record<number, THREE.Object3D> = { 0: driver, 1: battery, 2: pcb };
  const state = { p: 0 };
  const labels = [...el.querySelectorAll<HTMLElement>('[data-label]')];
  const section = el.closest('section') ?? el;
  gsap.to(state, { p: 1, ease: 'none', scrollTrigger: { trigger: section, start: 'top 70%', end: 'bottom 60%', scrub: 0.6 } });
  const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  const tmp = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  el.dataset.ready = 'true';

  let t = 0;
  return (dt: number) => {
    t += dt;
    parts.forEach((pt, i) => {
      const k = ease((state.p - i * 0.04) / 0.8);
      pt.obj.position.copy(pt.base).addScaledVector(pt.off, k);
      pt.obj.position.y += Math.sin(t * 1.3 + i) * 0.025 * k;      // a little float once apart
      if (pt.rot) { qa.setFromEuler(pt.rot[0]); qb.setFromEuler(pt.rot[1]); pt.obj.quaternion.copy(tmp.slerpQuaternions(qa, qb, k)); }
    });
    group.rotation.y = -0.42 + state.p * 0.25;
    const r = el.getBoundingClientRect();
    labels.forEach((lab) => {
      const obj = labelObj[Number(lab.dataset.label)];
      if (!obj) return;
      const v = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()).project(camera);
      lab.style.transform = `translate(${(v.x * 0.5 + 0.5) * r.width}px, ${(-v.y * 0.5 + 0.5) * r.height}px)`;
      lab.style.opacity = String(Math.min(1, Math.max(0, (state.p - 0.45) * 3)));
    });
  };
}
