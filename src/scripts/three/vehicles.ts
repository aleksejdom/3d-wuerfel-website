import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Toy vehicles for the start page game, one per branch. All share the same footprint
 * (about 1.15 × 0.62, front = +x) so the physics collider stays the same; the body or
 * the decor takes the branch accent through the shared `paint` material.
 */
export type VehicleKind = 'toy' | 'monster' | 'ambulance' | 'mustang' | 'van' | 'skate';
export const VEHICLE_FOR: Record<string, VehicleKind> = {
  schreiner: 'toy', metall: 'monster', medizin: 'ambulance', architektur: 'mustang', sanitaer: 'van', agenturen: 'skate',
};

export interface Vehicle { group: THREE.Group; wheels: THREE.Group[]; steer: THREE.Group[]; radius: number }

const woodTex = (() => {
  let t: THREE.CanvasTexture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#d9b37c'; g.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(${120 + Math.random() * 40},${80 + Math.random() * 30},40,${0.12 + Math.random() * 0.18})`;
      g.lineWidth = 1 + Math.random() * 2; g.beginPath();
      const y = Math.random() * 64; g.moveTo(0, y);
      for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 3);
      g.stroke();
    }
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
})();

export function buildVehicle(kind: VehicleKind, paint: THREE.Material): Vehicle {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: '#1d1b19', roughness: 0.75 });
  const white = new THREE.MeshPhysicalMaterial({ color: '#f3f2ee', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#2c3540', roughness: 0.05, metalness: 0.2, clearcoat: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d9d6d0', roughness: 0.25, metalness: 1 });
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4d6').multiplyScalar(2.2), toneMapped: false });
  const rear = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3b2f').multiplyScalar(1.6), toneMapped: false });
  const sh = <T extends THREE.Object3D>(m: T) => { m.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return m; };
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, r = 0.04, parent: THREE.Object3D = g) => {
    const m = sh(new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d), mat));
    m.position.set(x, y, z); parent.add(m); return m;
  };
  const lamps = (x: number, y: number, z: number, r = 0.05) => {
    for (const s of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.CircleGeometry(r, 20), light); hl.rotation.y = Math.PI / 2; hl.position.set(x, y, s * z); g.add(hl);
      const tl = new THREE.Mesh(new THREE.PlaneGeometry(r * 1.1, r * 1.6), rear); tl.rotation.y = -Math.PI / 2; tl.position.set(-x, y, s * z); g.add(tl);
    }
  };
  const wheels: THREE.Group[] = [], steer: THREE.Group[] = [];
  /** four wheels at ±x, ±z; tyre radius r, width w */
  const addWheels = (x: number, z: number, r: number, w: number, tyreMat: THREE.Material = dark, hubMat: THREE.Material = chrome, hubR = 0.5, xr = x) => {
    const tyre = new THREE.CylinderGeometry(r, r, w, 28).rotateX(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(r * hubR, r * hubR, w * 1.04, 18).rotateX(Math.PI / 2);
    for (const [px, pz] of [[x, z], [x, -z], [-xr, z], [-xr, -z]] as const) {
      const mount = new THREE.Group(); mount.position.set(px, r, pz);
      const wheel = new THREE.Group(); wheel.add(sh(new THREE.Mesh(tyre, tyreMat)), new THREE.Mesh(hub, hubMat));
      mount.add(wheel); g.add(mount); wheels.push(wheel); if (px > 0) steer.push(mount);
    }
    return r;
  };
  let radius = 0.15;

  if (kind === 'toy') {
    // wooden toy car: beech blocks, walnut wheels on dowels, a little peg driver
    const beech = new THREE.MeshStandardMaterial({ map: woodTex(), color: '#ffffff', roughness: 0.62 });
    const walnut = new THREE.MeshStandardMaterial({ map: woodTex(), color: '#7a5233', roughness: 0.6 });
    box(1.1, 0.2, 0.5, beech, 0, 0.24, 0, 0.06);
    box(0.42, 0.2, 0.46, beech, -0.12, 0.43, 0, 0.08);
    box(0.06, 0.06, 0.5, paint, 0.42, 0.36, 0, 0.02);              // painted dashboard stripe
    const head = sh(new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), walnut)); head.position.set(0.14, 0.43, 0); g.add(head);
    const peg = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 18), paint)); peg.position.set(0.14, 0.33, 0); g.add(peg);
    for (const x of [0.33, -0.33]) { const dowel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 10).rotateX(Math.PI / 2), beech); dowel.position.set(x, 0.16, 0); g.add(dowel); }
    radius = addWheels(0.33, 0.31, 0.16, 0.09, walnut, beech, 0.3);
  } else if (kind === 'monster') {
    // monster truck: small pick-up body high on huge knobbly tyres, roll bar and shocks
    radius = addWheels(0.36, 0.36, 0.3, 0.2, dark, chrome, 0.45);
    box(1.0, 0.18, 0.56, paint, 0, 0.56, 0, 0.07);
    box(0.4, 0.2, 0.5, paint, -0.02, 0.72, 0, 0.08);
    box(0.42, 0.12, 0.52, glass, -0.02, 0.73, 0, 0.05);
    box(0.36, 0.04, 0.48, dark, -0.3, 0.66, 0, 0.01);               // bed liner
    for (const x of [0.36, -0.36]) for (const z of [0.2, -0.2]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 10), chrome); s.position.set(x, 0.42, z); s.rotation.x = z > 0 ? 0.4 : -0.4; g.add(s); }
    const bar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 10, 24, Math.PI), chrome); bar.rotation.y = Math.PI / 2; bar.position.set(-0.2, 0.68, 0); g.add(bar);
    lamps(0.5, 0.58, 0.18, 0.045);
  } else if (kind === 'ambulance') {
    // ambulance: white box body, cab in front, accent stripe, red crosses, blue light bar
    radius = addWheels(0.33, 0.29, 0.14, 0.11);
    box(0.72, 0.5, 0.6, white, -0.2, 0.43, 0, 0.06);
    box(0.4, 0.3, 0.58, white, 0.36, 0.33, 0, 0.07);
    box(0.2, 0.15, 0.58, glass, 0.46, 0.44, 0, 0.04);
    box(1.13, 0.06, 0.612, paint, -0.01, 0.3, 0, 0.015);
    const red = new THREE.MeshBasicMaterial({ color: '#d7262b' });
    for (const s of [-1, 1]) for (const [w, h] of [[0.18, 0.06], [0.06, 0.18]]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(w, h), red); c.position.set(-0.22, 0.5, s * 0.302); c.rotation.y = s < 0 ? Math.PI : 0; g.add(c); }
    for (const [w, d] of [[0.2, 0.07], [0.07, 0.2]]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(w, d), red); c.rotation.x = -Math.PI / 2; c.position.set(-0.22, 0.681, 0); g.add(c); }
    const blue = new THREE.MeshBasicMaterial({ color: new THREE.Color('#2a7bff').multiplyScalar(1.8), toneMapped: false });
    box(0.08, 0.06, 0.4, blue, 0.38, 0.51, 0, 0.02);
    lamps(0.561, 0.28, 0.2);
  } else if (kind === 'mustang') {
    // muscle car: long low body, long hood, fastback roof, twin racing stripes
    radius = addWheels(0.38, 0.29, 0.15, 0.13, dark, chrome, 0.55);
    box(1.2, 0.2, 0.6, paint, 0, 0.23, 0, 0.07);
    const roof = sh(new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.16, 0.5, 3, 0.07), paint)); roof.position.set(-0.12, 0.39, 0); roof.scale.set(1, 1, 1); g.add(roof);
    box(0.46, 0.12, 0.52, glass, -0.1, 0.39, 0, 0.05);
    const stripe = new THREE.MeshStandardMaterial({ color: '#f1efe8', roughness: 0.4 });
    for (const z of [-0.06, 0.06]) { box(1.21, 0.012, 0.05, stripe, 0, 0.334, z, 0); box(0.5, 0.012, 0.05, stripe, -0.12, 0.474, z, 0); }
    box(0.06, 0.08, 0.56, chrome, 0.6, 0.18, 0, 0.02); box(0.06, 0.08, 0.56, chrome, -0.6, 0.18, 0, 0.02);
    box(0.12, 0.05, 0.5, dark, -0.56, 0.35, 0, 0.01);               // spoiler
    lamps(0.631, 0.25, 0.2, 0.045);
  } else if (kind === 'van') {
    // plumber's van: tall body, short nose, accent side band with a water drop, ladder on the roof
    radius = addWheels(0.35, 0.29, 0.14, 0.11);
    box(0.85, 0.48, 0.6, white, -0.14, 0.42, 0, 0.07);
    box(0.32, 0.26, 0.58, white, 0.42, 0.31, 0, 0.08);
    box(0.14, 0.18, 0.58, glass, 0.35, 0.53, 0, 0.04);
    box(1.15, 0.1, 0.612, paint, 0, 0.36, 0, 0.02);
    const drop = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.045, 20), drop); d.position.set(-0.2, 0.36, s * 0.31); d.rotation.y = s < 0 ? Math.PI : 0; g.add(d); }
    for (const z of [-0.16, 0.16]) box(0.8, 0.025, 0.025, chrome, -0.16, 0.69, z, 0);
    for (let i = 0; i < 6; i++) box(0.022, 0.02, 0.32, chrome, -0.52 + i * 0.14, 0.69, 0, 0);
    lamps(0.581, 0.28, 0.2);
  } else {
    // skateboard: kicked deck with grip tape, two trucks, four small urethane wheels
    radius = addWheels(0.33, 0.2, 0.075, 0.07, new THREE.MeshStandardMaterial({ color: '#f2e9d8', roughness: 0.5 }), chrome, 0.35);
    const deckShape = new THREE.Shape();
    const L = 0.56, W = 0.25;
    deckShape.moveTo(-L + W, -W); deckShape.lineTo(L - W, -W); deckShape.absarc(L - W, 0, W, -Math.PI / 2, Math.PI / 2, false);
    deckShape.lineTo(-L + W, W); deckShape.absarc(-L + W, 0, W, Math.PI / 2, Math.PI * 1.5, false);
    const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 });
    deckGeo.rotateX(-Math.PI / 2);
    const deck = sh(new THREE.Mesh(deckGeo, [new THREE.MeshStandardMaterial({ color: '#1b1a19', roughness: 0.95 }), paint]));
    deck.position.y = 0.2; g.add(deck);
    for (const x of [0.33, -0.33]) { box(0.06, 0.05, 0.36, chrome, x, 0.16, 0, 0.015); box(0.08, 0.025, 0.12, chrome, x, 0.19, 0, 0.01); }
  }
  return { group: g, wheels, steer, radius };
}
