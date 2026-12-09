import * as THREE from 'three';
import { gsap } from 'gsap';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { brushedMap, speckleMap } from './pbr';

/**
 * Explosion of true wireless earbuds with their charging case (Agenturen, section 04).
 * Built procedurally: case base with red accent ring, hinged lid, two earbuds, and inside
 * a speaker driver (label 0 · Treiber), the battery (label 1 · Akku) and the board with
 * the chip (label 2 · Chip). Scrolling moves everything apart along its own path.
 */
export function initEarbuds(el: HTMLElement, renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  camera.fov = 30; camera.near = 0.1; camera.far = 60; camera.updateProjectionMatrix();
  const target = new THREE.Vector3(0, 1.75, 0);
  camera.position.set(4.8, 4.5, 10.4);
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
  // soft-touch polycarbonate, anodised accent, liquid silicone, stainless grille, FR4 board with traces
  const fine = speckleMap('softtouch', 3);
  const shell = new THREE.MeshPhysicalMaterial({ color: '#18181c', roughness: 0.5, roughnessMap: fine, bumpMap: fine, bumpScale: 0.25, clearcoat: 0.55, clearcoatRoughness: 0.32 });
  const matte = new THREE.MeshStandardMaterial({ color: '#202024', roughness: 0.7, bumpMap: fine, bumpScale: 0.2 });
  const silicone = new THREE.MeshPhysicalMaterial({ color: '#2d2d33', roughness: 0.72, sheen: 0.4, sheenColor: new THREE.Color('#666670') });
  const red = new THREE.MeshPhysicalMaterial({ color: '#e5432e', metalness: 0.8, roughness: 0.3, roughnessMap: brushedMap(), anisotropy: 0.5, clearcoat: 0.4 });
  const steel = new THREE.MeshPhysicalMaterial({ color: '#c9ccd1', metalness: 1, roughness: 0.25, roughnessMap: brushedMap(), anisotropy: 0.6 });
  const grille = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#000000';
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { x.beginPath(); x.arc(8 + i * 16 + (j % 2) * 8, 8 + j * 16, 4.5, 0, Math.PI * 2); x.fill(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
  })();
  const mesh = new THREE.MeshStandardMaterial({ color: '#4a4b50', metalness: 0.85, roughness: 0.4, alphaMap: grille, alphaTest: 0.5, side: THREE.DoubleSide });
  const pcbTex = (() => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d')!;
    x.fillStyle = '#123a26'; x.fillRect(0, 0, 1024, 512);
    let seed = 9; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    x.strokeStyle = '#1f5a3a'; x.lineWidth = 3;
    for (let i = 0; i < 70; i++) { let px = r() * 1024, py = r() * 512; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 4; k++) { if (k % 2) px += (r() - 0.5) * 300; else py += (r() - 0.5) * 200; x.lineTo(px, py); } x.stroke(); }
    x.fillStyle = '#c9a24e'; for (let i = 0; i < 120; i++) { x.beginPath(); x.arc(r() * 1024, r() * 512, 3 + r() * 3, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = '#e8e6df'; x.font = '600 22px monospace'; x.fillText('U1  ANC-SOC  REV B', 560, 470); x.fillText('BT 5.3', 60, 60);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const board = new THREE.MeshPhysicalMaterial({ map: pcbTex, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.2 });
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
  add(base, ring(2.5, 1.4, 0.4, 0.78, 0.09), shell, 0, 0.47, 0);                              // walls
  add(base, new RoundedBoxGeometry(2.5, 0.16, 1.4, 6, 0.08), shell, 0, 0.08, 0);              // floor
  add(base, ring(2.52, 1.42, 0.42, 0.07), red, 0, 0.86, 0);
  const inner = new THREE.MeshStandardMaterial({ color: '#0d0d0f', roughness: 0.92, bumpMap: fine, bumpScale: 0.3 });
  // insert with the two pockets: lifts out first so the inner parts can follow
  const insert = new THREE.Group(); group.add(insert);
  add(insert, new RoundedBoxGeometry(2.3, 0.04, 1.2, 3, 0.015), inner, 0, 0.9, 0);
  const pocket = new THREE.CircleGeometry(0.34, 32);
  [-0.58, 0.58].forEach((x) => { const p = add(insert, pocket, chipM, x, 0.922, 0.05); p.rotation.x = -Math.PI / 2; p.scale.set(1, 1.25, 1); });
  [-0.58, 0.58].forEach((x) => { const m = add(insert, new THREE.CylinderGeometry(0.05, 0.05, 0.01, 20), new THREE.MeshStandardMaterial({ color: '#d2a95a', metalness: 1, roughness: 0.3 }), x, 0.925, -0.25); void m; });
  add(base, new RoundedBoxGeometry(0.34, 0.08, 0.04, 2, 0.02), steel, 0, 0.3, 0.705);       // USB-C port surround
  add(base, new RoundedBoxGeometry(0.06, 0.06, 0.02, 2, 0.01), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#7dffb0', emissiveIntensity: 1.2 }), 0, 0.62, 0.705); // status LED

  // lid on a hinge at the back top edge, open at rest
  const hinge = new THREE.Group(); hinge.position.set(0, 0.9, -0.7); group.add(hinge);
  add(hinge, new RoundedBoxGeometry(2.5, 0.5, 1.4, 6, 0.24), shell, 0, 0.2, 0.7);
  add(hinge, ring(2.52, 1.42, 0.42, 0.05), red, 0, 0.0, 0.7);
  add(hinge, new RoundedBoxGeometry(2.2, 0.02, 1.12, 3, 0.01), inner, 0, -0.06, 0.7);
  hinge.rotation.x = -1.92;

  // ear tip profile (lathe, opening at +Y): flange, dome, rolled rim, then back down the open bore
  const tipGeo = new THREE.LatheGeometry([
    [0.105, 0.0], [0.17, 0.005], [0.205, 0.04], [0.215, 0.09], [0.2, 0.15], [0.165, 0.2], [0.125, 0.235],
    [0.092, 0.25], [0.07, 0.246], [0.06, 0.225], [0.058, 0.12], [0.07, 0.02],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 56);
  tipGeo.computeVertexNormals();
  silicone.side = THREE.DoubleSide;
  const hole = new THREE.MeshBasicMaterial({ color: '#050506' });
  const guardTex = grille.clone(); guardTex.repeat.set(1.4, 1.4); guardTex.needsUpdate = true;
  const guard = new THREE.MeshStandardMaterial({ color: '#b9bcc2', metalness: 1, roughness: 0.3, alphaMap: guardTex, alphaTest: 0.5, side: THREE.DoubleSide });
  // earbud: head + ear tip + stem with red tip
  const caps: THREE.Group[] = [];
  const bud = (side: 1 | -1) => {
    const g = new THREE.Group();
    // head in two halves: the front half (with ear tip) comes off to reveal the driver
    const back = add(g, new THREE.SphereGeometry(0.34, 40, 28, Math.PI, Math.PI), shell, 0, 0, 0); back.scale.set(1, 0.92, 0.86);
    const cap = new THREE.Group(); g.add(cap); caps.push(cap);
    const front = add(cap, new THREE.SphereGeometry(0.34, 40, 28, 0, Math.PI), shell, 0, 0, 0); front.scale.set(1, 0.92, 0.86);
    // ear tip: hollow silicone dome with an open sound bore, on a nozzle with a steel wax-guard mesh
    const tip = new THREE.Group(); cap.add(tip);
    const dir = new THREE.Vector3(-0.5 * side, 0.1, 0.86).normalize();
    tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    tip.position.copy(dir).multiplyScalar(0.25);
    add(tip, new THREE.CylinderGeometry(0.075, 0.1, 0.16, 32), shell, 0, 0.0, 0);                        // nozzle
    add(tip, new THREE.TorusGeometry(0.078, 0.012, 10, 40), red, 0, 0.075, 0).rotation.x = Math.PI / 2;  // retaining lip
    add(tip, tipGeo, silicone, 0, 0.02, 0);
    add(tip, new THREE.CircleGeometry(0.056, 32), hole, 0, 0.2, 0).rotation.x = -Math.PI / 2;            // dark bore behind the mesh
    add(tip, new THREE.CircleGeometry(0.056, 32), guard, 0, 0.215, 0).rotation.x = -Math.PI / 2;         // wax guard
    add(cap, new THREE.CircleGeometry(0.06, 20), mesh, 0.21 * side, 0.12, 0.25).rotation.y = 0.5 * side;  // mic grille
    add(g, new THREE.TorusGeometry(0.34, 0.008, 8, 64), red, 0, 0, 0).scale.set(1, 0.92, 1);         // parting line
    const stem = add(g, new THREE.CapsuleGeometry(0.11, 0.78, 8, 20), shell, 0.06 * side, -0.55, 0); stem.rotation.z = -0.08 * side;
    add(g, new THREE.CylinderGeometry(0.112, 0.112, 0.05, 24), red, 0.1 * side, -0.97, 0).rotation.z = -0.08 * side;
    // stem details: voice mic slot, pressure vent on the back, charging contacts at the foot
    const slot = add(g, new THREE.CapsuleGeometry(0.014, 0.09, 4, 10), hole, 0.085 * side, -0.78, 0.105); slot.rotation.z = -0.08 * side;
    add(g, new THREE.CircleGeometry(0.05, 24), guard, 0, 0.1, -0.283).rotation.y = Math.PI;
    [-0.035, 0.035].forEach((dx) => add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.012, 16), gold, 0.103 * side + dx, -1.0, 0));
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
  driver.rotation.x = Math.PI / 2; driver.scale.setScalar(0.92);
  budR.add(driver);                                // sits inside the right earbud's head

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

  // staged explosion on straight, collision-free paths (group space):
  // lid off → buds up and aside → earbud cap off, driver out → insert up → board up → battery up
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  type Step = { obj: THREE.Object3D; from: number; to: number; off: THREE.Vector3 };
  const steps: Step[] = [
    { obj: hinge, from: 0.0, to: 0.16, off: V(0, 1.6, -1.2) },
    { obj: budL, from: 0.12, to: 0.28, off: V(0, 1.15, 0) }, { obj: budL, from: 0.26, to: 0.42, off: V(-1.95, 0.15, 0.25) },
    { obj: budR, from: 0.14, to: 0.30, off: V(0, 1.15, 0) }, { obj: budR, from: 0.28, to: 0.44, off: V(1.95, 0.15, 0.25) },
    { obj: caps[1], from: 0.44, to: 0.56, off: V(0, 0, 0.62) },
    { obj: driver, from: 0.52, to: 0.66, off: V(0, 0, 0.34) },
    { obj: insert, from: 0.42, to: 0.56, off: V(0, 2.45, 0) },
    { obj: pcb, from: 0.56, to: 0.72, off: V(0, 1.95, 0) },
    { obj: battery, from: 0.68, to: 0.86, off: V(0, 1.45, 0) },
  ];
  const bases = new Map<THREE.Object3D, THREE.Vector3>();
  steps.forEach((st) => { if (!bases.has(st.obj)) bases.set(st.obj, st.obj.position.clone()); });
  const turnR = budR.rotation.clone(), turnL = budL.rotation.clone();
  const labelObj: Record<number, THREE.Object3D> = { 0: driver, 1: battery, 2: pcb };
  const state = { p: 0 };
  const labels = [...el.querySelectorAll<HTMLElement>('[data-label]')];
  const section = el.closest('section') ?? el;
  gsap.to(state, { p: 1, ease: 'none', scrollTrigger: { trigger: section, start: 'top 70%', end: 'bottom 60%', scrub: 0.6 } });
  const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  const o3 = (st: { obj: THREE.Object3D; from: number; to: number; off: THREE.Vector3 }) => st.obj.position.addScaledVector(st.off, ease((state.p - st.from) / (st.to - st.from)));
  el.dataset.ready = 'true';

  let t = 0;
  return (dt: number) => {
    t += dt;
    bases.forEach((b, o) => o.position.copy(b));
    steps.forEach((st) => { o3(st); });
    // once beside the case the buds turn so the opened right bud faces the viewer
    const k = ease((state.p - 0.3) / 0.2);
    budR.rotation.set(turnR.x, turnR.y * (1 - k) - 0.25 * k, turnR.z);
    budL.rotation.set(turnL.x, turnL.y * (1 - k) + 0.6 * k, turnL.z);
    const f = Math.min(1, state.p * 1.5);
    [budL, budR, insert, pcb, battery].forEach((o, i) => (o.position.y += Math.sin(t * 1.2 + i) * 0.02 * f));
    group.rotation.y = -0.42 + state.p * 0.2;
    const r = el.getBoundingClientRect();
    labels.forEach((lab) => {
      const obj = labelObj[Number(lab.dataset.label)];
      if (!obj) return;
      const v = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()).project(camera);
      lab.style.transform = `translate(${(v.x * 0.5 + 0.5) * r.width}px, ${(-v.y * 0.5 + 0.5) * r.height}px)`;
      lab.style.opacity = String(Math.min(1, Math.max(0, (state.p - 0.62) * 4)));
    });
  };
}
