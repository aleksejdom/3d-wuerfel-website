import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Oversized landmarks for the game world, three per branch (a wrench, scaffolding and a bolt for metalworking …).
 * Every prop is built from simple shapes around its own origin (y = 0 is the ground, long axis = x) and comes with
 * collision circles [x, z, radius, height] in the same local space. Things without circles can be driven over or through.
 */
export interface WorldProp { group: THREE.Group; circles: [number, number, number, number][] }

const std = (color: string, roughness = 0.7, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const STEEL = () => std('#c5c9ce', 0.3, 1);
const DARK = () => std('#2b2d31', 0.55, 0.4);
const WOOD = () => std('#c79a63', 0.75);
const WOOD_D = () => std('#9b6f42', 0.8);

class B {
  group = new THREE.Group(); circles: [number, number, number, number][] = [];
  add(geo: THREE.BufferGeometry, mat: THREE.Material, p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0], s: [number, number, number] | number = 1) {
    const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r);
    if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(...s);
    m.castShadow = m.receiveShadow = true; this.group.add(m); return m;
  }
  box(w: number, h: number, d: number, mat: THREE.Material, p?: [number, number, number], r?: [number, number, number]) { return this.add(new THREE.BoxGeometry(w, h, d), mat, p, r); }
  /** cylinder along the local x axis */
  rod(r1: number, r2: number, len: number, mat: THREE.Material, p: [number, number, number] = [0, 0, 0], seg = 20, r: [number, number, number] = [0, 0, 0]) {
    return this.add(new THREE.CylinderGeometry(r1, r2, len, seg).rotateZ(-Math.PI / 2), mat, p, r);
  }
  post(r1: number, r2: number, h: number, mat: THREE.Material, p: [number, number, number] = [0, 0, 0], seg = 20) { return this.add(new THREE.CylinderGeometry(r1, r2, h, seg).translate(0, h / 2, 0), mat, p); }
  /** collision circles along the x axis from x0 to x1 */
  line(x0: number, x1: number, r: number, top: number, z = 0) { const n = Math.max(1, Math.round(Math.abs(x1 - x0) / (r * 1.3))); for (let i = 0; i <= n; i++) this.circles.push([x0 + ((x1 - x0) * i) / n, z, r, top]); }
  done(): WorldProp { return { group: this.group, circles: this.circles }; }
}

// ---------- Metall ----------
function wrench() {
  const b = new B(), steel = STEEL(), sh = new THREE.Shape();
  // outline in the x/y plane, later laid flat: open jaw on the right, ring on the left
  const J = 1.45, g = 0.42;                                    // jaw radius, half slot angle
  sh.moveTo(-2.6, -0.42); sh.lineTo(2.3, -0.42);
  sh.absarc(3.4, 0, J, Math.PI + 0.3, 2 * Math.PI - g, false);
  sh.lineTo(3.25, -0.6); sh.lineTo(3.25, 0.6); sh.lineTo(3.4 + Math.cos(g) * J, Math.sin(g) * J);
  sh.absarc(3.4, 0, J, g, Math.PI - 0.3, false);
  sh.lineTo(-2.6, 0.42);
  sh.absarc(-3.4, 0, 1.1, 0.39, 2 * Math.PI - 0.39, false);
  const hole = new THREE.Path();
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI * 2; hole[i ? 'lineTo' : 'moveTo'](-3.4 + Math.cos(a) * 0.62, Math.sin(a) * 0.62); }
  sh.holes.push(hole);
  b.add(new THREE.ExtrudeGeometry(sh, { depth: 0.42, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 20 }).rotateX(-Math.PI / 2), steel, [0, 0.08, 0]);
  b.box(4.2, 0.06, 0.4, DARK(), [-0.2, 0.57, 0]);              // recessed grip
  b.line(-2.6, 2.2, 0.5, 0.9); b.circles.push([3.4, 0, 1.45, 0.9], [-3.4, 0, 1.1, 0.9]);
  return b.done();
}
function scaffold() {
  const b = new B(), steel = STEEL(), W = 4.2, D = 2.8, H = 4.6;
  for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) { b.post(0.09, 0.09, H, steel, [x, 0, z], 10); b.post(0.2, 0.24, 0.12, DARK(), [x, 0, z], 10); b.circles.push([x, z, 0.24, H]); }
  for (const y of [2.3, 4.5]) {
    for (const z of [-D / 2, D / 2]) b.rod(0.07, 0.07, W, steel, [0, y, z], 8);
    for (const x of [-W / 2, W / 2]) b.rod(0.07, 0.07, D, steel, [x, y, 0], 8, [0, Math.PI / 2, 0]);
  }
  const diag = Math.hypot(W, 2.2);
  for (const z of [-D / 2, D / 2]) b.rod(0.05, 0.05, diag, steel, [0, 1.2, z], 8, [0, 0, (z < 0 ? 1 : -1) * Math.atan2(2.2, W)]);
  b.box(W - 0.1, 0.08, D - 0.3, WOOD(), [0, 2.42, 0]);                           // deck: the car fits underneath
  b.box(W - 0.1, 0.08, D * 0.45, WOOD(), [0, 4.62, -0.5]);
  return b.done();
}
function bolt() {
  const b = new B(), steel = STEEL();
  b.rod(0.62, 0.62, 4.4, steel, [0.3, 1.25, 0], 20);
  for (let i = 0; i < 9; i++) b.add(new THREE.TorusGeometry(0.64, 0.09, 6, 20).rotateY(Math.PI / 2), steel, [0.4 + i * 0.26, 1.25, 0]);   // thread
  b.rod(1.25, 1.25, 0.95, steel, [-2.35, 1.25, 0], 6);
  b.add(new THREE.TorusGeometry(0.95, 0.5, 6, 6).rotateX(-Math.PI / 2), steel, [1.4, 0.42, 2.9], [0, 0.3, 0], [1, 0.85, 1]);              // nut lying next to it
  b.line(-2.4, 2.4, 0.75, 2.4); b.circles.push([1.4, 2.9, 1.3, 0.9]);
  return b.done();
}

// ---------- Schreiner ----------
function hammer() {
  const b = new B(), steel = STEEL();
  b.rod(0.26, 0.32, 6.4, WOOD(), [-0.6, 0.62, 0], 14);
  b.box(1.25, 1.25, 2.3, steel, [3.0, 0.63, -0.15]);
  b.box(1.0, 1.0, 0.5, DARK(), [3.0, 0.63, -1.45]);                              // striking face
  for (const x of [2.75, 3.25]) b.box(0.36, 0.5, 1.5, steel, [x, 0.5, 1.6], [0.5, 0, 0]);   // claw
  b.line(-3.6, 2.2, 0.42, 1.0); b.circles.push([3.0, -0.4, 1.15, 1.4], [3.0, 1.5, 0.7, 1.2]);
  return b.done();
}
function boards() {
  const b = new B();
  const tones = ['#d9b07c', '#c79a63', '#e2c08e', '#b98a55', '#d2a56e'];
  for (let i = 0; i < 5; i++) b.box(6.6, 0.26, 1.15, std(tones[i], 0.75), [Math.sin(i * 2.1) * 0.35, 0.14 + i * 0.27, Math.cos(i * 1.7) * 0.12], [0, Math.sin(i * 1.3) * 0.07, 0]);
  // a hand saw lies on top
  b.box(3.6, 0.04, 0.85, STEEL(), [0.3, 1.5, 0], [0, 0.35, 0]);
  b.box(1.0, 0.16, 1.1, WOOD_D(), [-1.75, 1.52, -0.75], [0, 0.35, 0]);
  b.line(-3.1, 3.1, 0.68, 1.5);
  return b.done();
}
function pencil(body: THREE.Material, flat = false) {
  const b = new B();
  const seg = flat ? 4 : 6, r = 0.46;
  b.rod(r, r, 5.6, body, [-0.3, r, 0], seg);
  b.rod(0.03, r, 1.2, WOOD(), [3.1, r, 0], seg);                                 // sharpened wood
  b.rod(0.02, 0.14, 0.36, DARK(), [3.55, r, 0], 10);                             // lead
  b.rod(r * 1.02, r * 1.02, 0.5, STEEL(), [-3.35, r, 0], 16);
  b.rod(r * 0.95, r * 0.95, 0.55, std('#e88a9a', 0.85), [-3.85, r, 0], 16);
  b.line(-3.8, 3.1, 0.52, 1.0);
  return b.done();
}

// ---------- Medizin ----------
function capsule(accent: THREE.Material) {
  const b = new B(), white = std('#f4f3ef', 0.25, 0, { }), R = 1.05;
  b.rod(R, R, 1.7, accent, [-0.85, R, 0], 24); b.add(new THREE.SphereGeometry(R, 24, 16), accent, [-1.7, R, 0]);
  b.rod(R * 0.97, R * 0.97, 1.7, white, [0.85, R, 0], 24); b.add(new THREE.SphereGeometry(R * 0.97, 24, 16), white, [1.7, R, 0]);
  b.line(-1.7, 1.7, R, 2.1);
  return b.done();
}
function syringe(accent: THREE.Material) {
  const b = new B(), R = 0.72, glass = new THREE.MeshPhysicalMaterial({ color: '#eef6f8', roughness: 0.08, transparent: true, opacity: 0.38, depthWrite: false });
  b.rod(R * 0.82, R * 0.82, 2.6, accent, [0.2, R, 0], 20);                        // liquid
  b.rod(R, R, 4.4, glass, [-0.6, R, 0], 24).castShadow = false;
  b.rod(0.18, R, 0.5, std('#f4f3ef', 0.4), [1.85, R, 0], 20);
  b.rod(0.035, 0.05, 2.4, STEEL(), [3.3, R, 0], 8);                              // needle
  b.box(0.18, R * 2.2, R * 3.3, std('#f4f3ef', 0.4), [-2.85, R, 0]);
  b.rod(R * 0.8, R * 0.8, 0.3, DARK(), [-1.15, R, 0], 20);
  b.rod(0.13, 0.13, 3.0, std('#f4f3ef', 0.4), [-2.8, R, 0], 10);
  b.rod(R * 0.95, R * 0.95, 0.2, std('#f4f3ef', 0.4), [-4.35, R, 0], 20);
  b.line(-4.3, 2.0, R, 1.5);
  return b.done();
}
/**
 * Molar as one closed surface: crown with four cusps and fissures, neck and two roots are blended in a distance field,
 * then a sphere is shrink-wrapped onto it from the centre of the tooth. Built once, shared by every instance.
 */
let toothGeo: THREE.BufferGeometry | null = null;
function toothGeometry() {
  if (toothGeo) return toothGeo;
  const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
  const ell = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
    const k = Math.hypot((x - cx) / rx, (y - cy) / ry, (z - cz) / rz); return (k - 1) * Math.min(rx, ry, rz);
  };
  // tapered capsule from a (radius ra) to b (radius rb)
  const cone = (x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb: number) => {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
    return Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - (ra + (rb - ra) * t);
  };
  const sdf = (x: number, y: number, z: number) => {
    let d = ell(x, y, z, 0, 3.35, 0, 1.55, 1.05, 1.3);                                   // crown body, widest above the neck
    for (const [cx, cz, r] of [[-0.78, -0.62, 0.62], [0.74, -0.6, 0.58], [-0.76, 0.62, 0.6], [0.78, 0.6, 0.56]]) d = smin(d, Math.hypot(x - cx, y - 4.0, z - cz) - r, 0.5);
    d = smax(d, -(Math.hypot(y - 4.72, z * 0.9) - 0.3), 0.3);                             // long fissure
    d = smax(d, -(Math.hypot(y - 4.72, x * 0.9) - 0.26), 0.3);                            // cross fissure
    d = smax(d, -(Math.hypot(x, y - 4.75, z) - 0.42), 0.35);                              // central pit
    d = smin(d, ell(x, y, z, 0, 2.35, 0, 1.2, 0.75, 1.0), 0.5);                           // neck and root trunk
    d = smin(d, cone(x, y, z, -0.62, 2.1, 0, -1.0, 0.12, 0.08, 0.6, 0.13), 0.32);         // roots, slightly splayed and bent
    d = smin(d, cone(x, y, z, 0.6, 2.1, 0, 1.12, 0.3, -0.1, 0.56, 0.12), 0.32);
    return d;
  };
  const g0 = new THREE.IcosahedronGeometry(1, 28); g0.deleteAttribute('normal'); g0.deleteAttribute('uv');
  const geo = mergeVertices(g0, 1e-4);
  const pos = geo.getAttribute('position'), col = new Float32Array(pos.count * 3);
  const C = [0, 2.45, 0], enamel = new THREE.Color('#f7f4ec'), shade = new THREE.Color('#e6ddcb'), root = new THREE.Color('#e3cfa4'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i), dy = pos.getY(i), dz = pos.getZ(i);
    let t = 4.2; while (t > 0.05 && sdf(C[0] + dx * t, C[1] + dy * t, C[2] + dz * t) > 0) t -= 0.03;   // outermost surface along the ray
    let lo = t, hi = t + 0.03; for (let n = 0; n < 12; n++) { const m = (lo + hi) / 2; if (sdf(C[0] + dx * m, C[1] + dy * m, C[2] + dz * m) > 0) hi = m; else lo = m; }
    const x = C[0] + dx * lo, y = C[1] + dy * lo, z = C[2] + dz * lo; pos.setXYZ(i, x, y, z);
    // enamel ends in a wavy line at the neck, the roots are warmer; fissures a touch darker
    const neck = 2.45 + 0.12 * Math.sin(Math.atan2(z, x) * 2);
    const e = THREE.MathUtils.smoothstep(y, neck - 0.08, neck + 0.08);
    const pit = THREE.MathUtils.smoothstep(y, 4.1, 4.5) * (1 - THREE.MathUtils.smoothstep(Math.min(Math.abs(x), Math.abs(z)), 0.05, 0.4));
    c.copy(root).lerp(enamel, e).lerp(shade, pit * 0.8); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  return (toothGeo = geo);
}
function tooth() {
  const b = new B();
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.18, sheen: 0.4, sheenColor: new THREE.Color('#fff6e0') });
  b.add(toothGeometry(), mat, [0, -0.05, 0], [0, 0, 0.06]);
  b.circles.push([0, 0, 1.45, 4.7]);
  return b.done();
}

// ---------- Architektur ----------
function setSquare(accent: THREE.Material) {
  const b = new B(), shape = new THREE.Shape();
  shape.moveTo(-3, 0); shape.lineTo(3, 0); shape.lineTo(0, 3); shape.closePath();
  const hole = new THREE.Path(); hole.moveTo(-1.3, 0.55); hole.lineTo(1.3, 0.55); hole.lineTo(0, 1.85); hole.closePath(); shape.holes.push(hole);
  const mat = (accent as THREE.MeshStandardMaterial).clone(); mat.transparent = true; mat.opacity = 0.78; mat.side = THREE.DoubleSide;
  b.add(new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false }).translate(0, 0, -0.08), mat, [0, 0, 0], [-0.12, 0, 0]);
  for (let i = -5; i <= 5; i++) b.box(0.03, i % 5 === 0 ? 0.34 : 0.2, 0.18, std('#1d1b19', 0.6), [i * 0.5, 0.2, 0.02], [-0.12, 0, 0]);   // scale marks
  b.line(-2.8, 2.8, 0.35, 3.2);
  return b.done();
}
function blueprint() {
  const b = new B(), blue = std('#2f5bd8', 0.6);
  const c = document.createElement('canvas'); c.width = 512; c.height = 384; const g = c.getContext('2d')!;
  g.fillStyle = '#2f5bd8'; g.fillRect(0, 0, 512, 384); g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1;
  for (let x = 0; x <= 512; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 384); g.stroke(); }
  for (let y = 0; y <= 384; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(96, 80, 300, 220); g.strokeRect(96, 80, 140, 110); g.beginPath(); g.moveTo(236, 190); g.lineTo(396, 190); g.moveTo(300, 190); g.lineTo(300, 300); g.stroke();
  g.beginPath(); g.arc(236, 300, 44, Math.PI, Math.PI * 1.5); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const sheet = b.add(new THREE.PlaneGeometry(6, 4.6).rotateX(-Math.PI / 2), std('#ffffff', 0.7, 0, { map: t }), [0, 0.06, 2.3]); sheet.castShadow = false;   // the unrolled plan can be driven over
  b.rod(0.55, 0.55, 6, blue, [0, 0.55, -0.4], 24);
  for (const x of [-3.02, 3.02]) b.rod(0.5, 0.5, 0.04, std('#f4f3ef', 0.6), [x, 0.55, -0.4], 24);
  b.line(-3, 3, 0.6, 1.2, -0.4);
  return b.done();
}
function bricks() {
  const b = new B(), tones = ['#b5553a', '#c2603f', '#a84c34', '#bb5a3c'];
  let n = 0;
  for (let y = 0; y < 3; y++) for (let x = 0; x < (y === 2 ? 2 : 3); x++) for (let z = 0; z < 2; z++) {
    b.box(1.7, 0.78, 0.82, std(tones[n++ % 4], 0.85), [(x - (y === 2 ? 0.5 : 1)) * 1.78 + (y % 2) * 0.45, 0.4 + y * 0.82, (z - 0.5) * 0.9], [0, Math.sin(n * 1.9) * 0.04, 0]);
  }
  b.line(-2.3, 2.6, 1.0, 2.6);
  return b.done();
}

// ---------- Sanitär ----------
function pipeTunnel(accent: THREE.Material) {
  const b = new B(), R = 1.75, L = 6.4, grey = std('#8f969c', 0.45, 0.6, { side: THREE.DoubleSide });
  b.add(new THREE.CylinderGeometry(R, R, L, 32, 1, true).rotateZ(-Math.PI / 2), grey, [0, R - 0.42, 0]);            // open at both ends: drive through
  for (const x of [-L / 2, L / 2, 0]) b.add(new THREE.TorusGeometry(R + 0.06, 0.16, 10, 32).rotateY(Math.PI / 2), x === 0 ? accent : DARK(), [x, R - 0.42, 0]);
  for (const z of [-R + 0.1, R - 0.1]) b.line(-L / 2 + 0.3, L / 2 - 0.3, 0.42, 3.2, z);
  return b.done();
}
function faucet() {
  const b = new B(), chrome = std('#d9dde1', 0.12, 1);
  b.post(0.75, 0.9, 0.35, chrome); b.post(0.34, 0.4, 3.1, chrome, [0, 0.3, 0]);
  b.add(new THREE.TorusGeometry(1.35, 0.3, 12, 24, Math.PI * 0.62), chrome, [1.35, 3.3, 0], [0, 0, Math.PI * 0.38]);   // spout
  b.box(1.9, 0.2, 0.32, chrome, [0, 3.75, 0]); b.box(0.32, 0.2, 1.9, chrome, [0, 3.75, 0]); b.post(0.2, 0.2, 0.45, chrome, [0, 3.4, 0]);
  b.add(new THREE.SphereGeometry(0.34, 16, 14), new THREE.MeshPhysicalMaterial({ color: '#6fb6ff', roughness: 0.05, transparent: true, opacity: 0.8 }), [2.5, 1.6, 0], [0, 0, 0], [0.8, 1.25, 0.8]);
  b.circles.push([0, 0, 0.9, 4]);
  return b.done();
}
function plunger() {
  const b = new B();
  b.add(new THREE.SphereGeometry(1.3, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), std('#b8452f', 0.6, 0, { side: THREE.DoubleSide }), [0, 0, 0], [0, 0, 0], [1, 0.8, 1]);
  b.post(0.2, 0.3, 0.4, std('#b8452f', 0.6), [0, 0.95, 0]); b.post(0.13, 0.13, 4.2, WOOD(), [0, 1.2, 0], 12);
  b.circles.push([0, 0, 1.3, 1.3]);
  return b.done();
}

// ---------- Agenturen ----------
function megaphone(accent: THREE.Material) {
  const b = new B(), white = std('#f4f3ef', 0.4, 0, { side: THREE.DoubleSide });
  const am = (accent as THREE.MeshStandardMaterial).clone(); am.side = THREE.DoubleSide;
  b.add(new THREE.CylinderGeometry(1.7, 0.5, 3.4, 28, 1, true).rotateZ(-Math.PI / 2), am, [0.9, 1.9, 0], [0, 0, 0.42]);
  b.add(new THREE.TorusGeometry(1.7, 0.1, 8, 28).rotateY(Math.PI / 2), white, [2.45, 2.6, 0], [0, 0, 0.42]);
  b.rod(0.5, 0.56, 1.1, white, [-1.15, 1.0, 0], 20, [0, 0, 0.42]);
  b.box(0.36, 1.3, 0.5, DARK(), [-0.75, 0.55, 0], [0, 0, 0.2]);
  b.circles.push([0.6, 0, 1.5, 3.6], [-1.1, 0, 0.7, 1.6]);
  return b.done();
}
function playSign(accent: THREE.Material) {
  const b = new B();
  b.box(3.6, 2.6, 0.5, accent, [0, 1.75, 0], [-0.1, 0, 0]);
  const tri = new THREE.Shape(); tri.moveTo(-0.5, -0.7); tri.lineTo(0.75, 0); tri.lineTo(-0.5, 0.7); tri.closePath();
  b.add(new THREE.ExtrudeGeometry(tri, { depth: 0.12, bevelEnabled: false }), std('#ffffff', 0.5), [0, 1.78, 0.2], [-0.1, 0, 0]);
  b.box(0.3, 0.5, 1.3, DARK(), [-1.2, 0.25, -0.1]); b.box(0.3, 0.5, 1.3, DARK(), [1.2, 0.25, -0.1]);
  b.line(-1.7, 1.7, 0.5, 3.2);
  return b.done();
}

/** three landmarks for a branch; `accent` is a shared material in the branch colour */
export function buildBranchProps(slug: string, accent: THREE.Material): WorldProp[] {
  switch (slug) {
    case 'metall': return [wrench(), scaffold(), bolt()];
    case 'medizin': return [capsule(accent), syringe(accent), tooth()];
    case 'architektur': return [setSquare(accent), blueprint(), bricks()];
    case 'sanitaer': return [pipeTunnel(accent), faucet(), plunger()];
    case 'agenturen': return [pencil(std('#f2c230', 0.55)), megaphone(accent), playSign(accent)];
    default: return [hammer(), boards(), pencil(std('#c8372d', 0.6), true)];       // Schreiner & Holzbau
  }
}
