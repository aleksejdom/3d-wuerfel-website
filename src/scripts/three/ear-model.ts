import * as THREE from 'three';
import { speckleMap } from './pbr';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Anatomical ear model (Medizin & Dental), built to scale in millimetres.
 *
 * A block cut out of the side of the head (60 × 72 × 55 mm) with the auricle on its outer face.
 * The section plane is coronal (x = 0, through the ear canal), seen from the front as in an anatomy
 * atlas: lateral (skin, auricle) on the left, medial (inner ear, nerve) on the right.
 * The block is built as two halves, so "opening the section" is the front half moving away. No
 * clipping planes are used, which keeps the model exportable as GLB for AR.
 *
 * Proportions (adult):
 *  - external ear canal ≈ 25 mm, Ø 7–8 mm, S-shaped, narrowest at the cartilage/bone junction;
 *    lateral third in cartilage and soft tissue, medial two thirds in the temporal bone
 *  - eardrum ≈ 9 × 10 mm, oblique (canal floor longer than roof), cone with the umbo pointing inwards
 *  - middle ear: narrow (≈ 2 mm at the umbo, 4–6 mm above and below), attic above the drum holding
 *    the malleus head and incus body; stapes footplate in the oval window above the promontory
 *  - inner ear medial to the oval window: vestibule, three semicircular canals (Ø ≈ 6.5 mm),
 *    cochlea with 2½ turns (base Ø ≈ 9 mm); vestibulocochlear nerve leaving medially
 *  - Eustachian tube leaving the middle ear forwards and downwards, carotid and jugular below
 *
 * Model units: 1 mm = S. Outer skin face at z = 0, depth d (mm) runs along −z.
 */

export type EarPart = 'gehoergang' | 'trommelfell' | 'knoechelchen';
export const EAR_PARTS: Record<EarPart, { label: string; text: string }> = {
  gehoergang: {
    label: 'Gehörgang',
    text: 'Leitet den Schall von der Ohrmuschel nach innen, beim Erwachsenen rund 2,5 cm lang und leicht S-förmig. Das äußere Drittel liegt in Knorpel, der Rest im Schläfenbein. Hier bildet sich Ohrenschmalz, hier schaut die Ärztin mit dem Otoskop hinein.',
  },
  trommelfell: {
    label: 'Trommelfell',
    text: 'Die rund 1 cm große, schräg stehende Membran am Ende des Gehörgangs schwingt mit dem Schall und gibt die Bewegung an den Hammer weiter. Bei einer Mittelohrentzündung kann sie gerötet sein und sich nach außen wölben.',
  },
  knoechelchen: {
    label: 'Gehörknöchelchen',
    text: 'Hammer, Amboss und Steigbügel sind die kleinsten Knochen des Körpers. Der Hammer sitzt am Trommelfell, der Steigbügel im ovalen Fenster zum Innenohr. Gemeinsam verstärken sie die Schwingung und übertragen sie auf die Flüssigkeit der Hörschnecke.',
  },
};

export const S = 0.016;                       // model units per millimetre
const BX = 30, BY = 36, BD = 55;              // block half width (x), half height (y), depth (mm)

// ---------------------------------------------------------------- ear canal (mm)
const CANAL = { d: [0, 4, 8, 12, 16, 20, 24, 28], y: [0, 0.8, 1.4, 1.2, 0.6, -0.2, -0.5, -0.7], r: [4.3, 3.8, 3.3, 3.4, 3.6, 3.8, 3.9, 3.9] };
function cr(xs: number[], ys: number[], x: number) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let i = 0; while (x > xs[i + 1]) i++;
  const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
  const p0 = ys[Math.max(i - 1, 0)], p1 = ys[i], p2 = ys[i + 1], p3 = ys[Math.min(i + 2, n - 1)];
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}
const cy = (d: number) => cr(CANAL.d, CANAL.y, d);
const crad = (d: number) => cr(CANAL.d, CANAL.r, d);

// eardrum: oblique, top (lateral) at d 21.3, bottom (medial) at d 28
const DT = { y: 3.5, d: 21.3 }, DB = { y: -4.6, d: 28.0 };
const dEnd = (y: number) => DT.d + ((DT.y - y) / (DT.y - DB.y)) * (DB.d - DT.d);
const DC = { y: (DT.y + DB.y) / 2, d: (DT.d + DB.d) / 2 };
const DLEN = Math.hypot(DT.y - DB.y, DB.d - DT.d);
const DU = { y: (DT.y - DB.y) / DLEN, d: (DT.d - DB.d) / DLEN };   // along the drum, towards its top
const DN = { y: -DU.d, d: DU.y };                                    // normal, pointing medially

// middle ear cavity + Eustachian tube, from the drum top round to the drum bottom (y, d)
const CAVITY: [number, number][] = [
  [5.0, 21.1], [7.6, 21.4], [9.8, 22.2], [10.8, 23.9], [10.9, 26.4], [10.3, 28.2], [8.6, 28.9], [6.4, 28.6], [4.8, 28.8],
  [3.3, 29.4], [0.8, 29.4], [-0.4, 28.7], [-1.8, 28.2], [-3.0, 28.5], [-3.7, 29.5], [-4.8, 29.6], [-6.3, 29.0],
  [-7.3, 30.0], [-11, 33.0], [-16, 36.8], [-21, 40.4], [-25.4, 43.3], [-26.6, 42.9],
  [-25.0, 41.5], [-20.4, 38.3], [-15.3, 34.7], [-10.7, 31.4], [-7.6, 28.9], [-6.6, 28.2], [-5.4, 28.0],
];

const v3 = (x: number, y: number, d: number) => new THREE.Vector3(x * S, y * S, -d * S);

// ---------------------------------------------------------------- section painting
const TEX = { w: 1100, h: 1440 };
const tx = (d: number) => (d / BD) * TEX.w;
const ty = (y: number) => ((BY - y) / (2 * BY)) * TEX.h;
const softEdge = (y: number) => 8.5 + 0.3 * Math.max(0, Math.abs(y - 0.5) - 5);   // soft tissue / bone boundary (d)

function rng(seed: number) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

function paintBone(g: CanvasRenderingContext2D, rnd: () => number, w: number, h: number, x0 = 0) {
  g.fillStyle = '#e7d7bd'; g.fillRect(x0, 0, w - x0, h);
  for (let i = 0; i < 2600; i++) {
    const x = x0 + rnd() * (w - x0), y = rnd() * h, r = 2 + rnd() * 9;
    g.fillStyle = rnd() < 0.7 ? `rgba(190,104,104,${0.12 + rnd() * 0.28})` : `rgba(246,238,224,${0.5 + rnd() * 0.4})`;
    g.beginPath(); g.ellipse(x, y, r * (1 + rnd()), r, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
}
function paintFat(g: CanvasRenderingContext2D, rnd: () => number, clip: Path2D) {
  g.save(); g.clip(clip);
  g.fillStyle = '#e2b54a'; g.fillRect(0, 0, TEX.w, TEX.h);
  for (let i = 0; i < 1800; i++) {
    const x = rnd() * tx(24), y = rnd() * TEX.h, r = 5 + rnd() * 8;
    g.fillStyle = `rgba(250,226,150,${0.55 + rnd() * 0.35})`;
    g.strokeStyle = 'rgba(196,146,48,.55)'; g.lineWidth = 1.2;
    g.beginPath(); g.ellipse(x, y, r, r * (0.75 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  g.restore();
}
function roundRect(g: CanvasRenderingContext2D, d0: number, y0: number, d1: number, y1: number, fill: string, stroke: string) {
  const x = tx(Math.min(d0, d1)), y = ty(Math.max(y0, y1)), w = Math.abs(tx(d1) - tx(d0)), h = Math.abs(ty(y1) - ty(y0));
  g.beginPath(); g.roundRect(x, y, w, h, Math.min(w, h) / 2);
  g.fillStyle = fill; g.fill(); g.strokeStyle = stroke; g.lineWidth = 2; g.stroke();
}

/** The coronal section through the ear, painted in mm coordinates (u = depth, v = height). */
function sectionTexture() {
  const c = document.createElement('canvas');
  c.width = TEX.w; c.height = TEX.h;
  const g = c.getContext('2d')!;
  const rnd = rng(11);
  paintBone(g, rnd, TEX.w, TEX.h);

  // otic capsule: dense, smooth bone around the inner ear
  const cap = g.createRadialGradient(tx(33.5), ty(1.5), 4, tx(33.5), ty(1.5), tx(11.5));
  cap.addColorStop(0, 'rgba(244,236,220,1)'); cap.addColorStop(0.72, 'rgba(242,233,216,.96)'); cap.addColorStop(1, 'rgba(242,233,216,0)');
  g.fillStyle = cap; g.beginPath(); g.ellipse(tx(33.5), ty(1.5), tx(11.5), tx(13), 0, 0, Math.PI * 2); g.fill();

  // soft tissue lateral to the bone
  const soft = new Path2D();
  soft.moveTo(0, 0);
  for (let y = BY; y >= -BY; y -= 1) soft.lineTo(tx(softEdge(y)), ty(y));
  soft.lineTo(0, TEX.h); soft.closePath();
  paintFat(g, rnd, soft);
  g.strokeStyle = 'rgba(150,112,70,.55)'; g.lineWidth = 3;
  g.beginPath(); for (let y = BY; y >= -BY; y -= 1) g.lineTo(tx(softEdge(y)), ty(y)); g.stroke();

  // temporalis muscle above, striated
  const m = new Path2D();
  m.moveTo(tx(4.5), ty(BY)); m.lineTo(tx(10.5), ty(BY)); m.lineTo(tx(14.8), ty(15.5)); m.lineTo(tx(12.6), ty(12.6)); m.lineTo(tx(9.2), ty(17)); m.closePath();
  g.fillStyle = '#b4463f'; g.fill(m);
  g.save(); g.clip(m); g.strokeStyle = 'rgba(120,30,30,.45)'; g.lineWidth = 1.6;
  for (let i = -40; i < 40; i++) { g.beginPath(); g.moveTo(tx(4 + i * 0.35), ty(BY)); g.lineTo(tx(10 + i * 0.35), ty(10)); g.stroke(); }
  g.restore(); g.strokeStyle = 'rgba(110,30,26,.7)'; g.lineWidth = 2; g.stroke(m);

  // cartilage plates around the lateral third of the canal and below the auricle
  const cart = ['#c8d3d8', '#94a6ae'];
  roundRect(g, 2.2, 5.6, 7.2, 7.4, cart[0], cart[1]);
  roundRect(g, 3.6, 10.5, 7.8, 13.0, cart[0], cart[1]);
  roundRect(g, 2.4, -6.4, 7.0, -8.0, cart[0], cart[1]);
  roundRect(g, 4.2, -12.0, 8.0, -14.6, cart[0], cart[1]);
  roundRect(g, 1.9, 17, 3.3, 30, cart[0], cart[1]);
  roundRect(g, 1.9, -17, 3.3, -29, cart[0], cart[1]);

  // skin: outer layer and the lining of the ear canal
  g.fillStyle = '#e1a185'; g.fillRect(0, 0, tx(1.7), TEX.h);
  g.fillStyle = 'rgba(196,120,92,.7)'; g.fillRect(0, 0, tx(0.35), TEX.h);
  const canalLine = (sign: 1 | -1, to: number) => { g.beginPath(); for (let d = 0; d <= to; d += 0.25) { const y = cy(d) + sign * crad(d); d === 0 ? g.moveTo(tx(d), ty(y)) : g.lineTo(tx(d), ty(y)); } g.stroke(); };
  g.lineCap = 'round';
  g.strokeStyle = '#e1a185'; g.lineWidth = tx(2.2); canalLine(1, DT.d); canalLine(-1, DB.d);
  g.strokeStyle = '#d48d78'; g.lineWidth = tx(0.6); canalLine(1, DT.d); canalLine(-1, DB.d);
  // internal jugular vein (bulb below the middle ear) and internal carotid artery, drawn flat in the section
  const vessel = (pts: [number, number][], w: number, fill: string, edge: string, shine: string) => {
    const path = () => { g.beginPath(); pts.forEach(([y, d], i) => (i ? g.lineTo(tx(d), ty(y)) : g.moveTo(tx(d), ty(y)))); };
    g.lineJoin = 'round'; g.lineCap = 'round';
    path(); g.strokeStyle = edge; g.lineWidth = tx(w + 0.5); g.stroke();
    path(); g.strokeStyle = fill; g.lineWidth = tx(w); g.stroke();
    g.save(); g.translate(-tx(w * 0.18), 0); path(); g.strokeStyle = shine; g.lineWidth = tx(w * 0.22); g.stroke(); g.restore();
  };
  vessel([[-13.5, 31.4], [-16, 31.0], [-24, 30.2], [-BY - 3, 29.6]], 6.4, '#45597e', '#2c3a57', 'rgba(170,190,220,.35)');
  vessel([[-BY - 3, 46.5], [-27, 46.8], [-22.5, 47.4], [-19.8, 49.6], [-18.9, BD + 3]], 4.6, '#9a3b40', '#6a2328', 'rgba(240,170,165,.35)');
  g.lineCap = 'round';

  // mucosa of the middle ear and the tube
  g.strokeStyle = '#d68f87'; g.lineWidth = tx(1.1);
  g.beginPath(); g.moveTo(tx(DT.d), ty(DT.y)); CAVITY.forEach(([y, d]) => g.lineTo(tx(d), ty(y))); g.lineTo(tx(DB.d), ty(DB.y)); g.stroke();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Generic layered cut (skin → fat → bone along the depth) for the block's outer cut faces. */
function layerTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  const rnd = rng(5);
  const x = (d: number) => (d / BD) * 1024;
  paintBone(g, rnd, 1024, 512, x(12));
  g.fillStyle = '#e2b54a'; g.fillRect(x(1.7), 0, x(12) - x(1.7), 512);
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(250,226,150,${0.55 + rnd() * 0.35})`; g.strokeStyle = 'rgba(196,146,48,.5)';
    g.beginPath(); g.ellipse(x(1.7) + rnd() * (x(12) - x(1.7)), rnd() * 512, 6 + rnd() * 6, 5 + rnd() * 5, rnd() * 3, 0, Math.PI * 2); g.fill(); g.stroke();
  }
  g.fillStyle = 'rgba(150,112,70,.55)'; g.fillRect(x(12) - 1.5, 0, 3, 512);
  g.fillStyle = '#e1a185'; g.fillRect(0, 0, x(1.7), 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- geometry helpers
/** Section face (both halves): the block's cut with canal, middle ear and tube cut out. Shape in (d, y) mm. */
function capGeometry() {
  const sh = new THREE.Shape();
  sh.moveTo(0, -BY); sh.lineTo(BD, -BY); sh.lineTo(BD, BY); sh.lineTo(0, BY);
  for (let d = 0; d <= DT.d; d += 0.5) sh.lineTo(d, cy(d) + crad(d));
  sh.lineTo(DT.d, DT.y);
  CAVITY.forEach(([y, d]) => sh.lineTo(d, y));
  sh.lineTo(DB.d, DB.y);
  for (let d = DB.d; d >= 0; d -= 0.5) sh.lineTo(d, cy(d) - crad(d));
  sh.closePath();
  const geo = new THREE.ShapeGeometry(sh, 32);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / BD, (uv.getY(i) + BY) / (2 * BY));
  geo.scale(S, S, S);
  geo.rotateY(Math.PI / 2);      // shape x (depth) → −z, normal → +x
  return geo;
}

/** Middle ear + tube as a hollow, `w` mm deep into one half, open towards the section plane. */
function cavityGeometry(side: -1 | 1, w: number) {
  const sh = new THREE.Shape();
  sh.moveTo(DT.d, DT.y);
  CAVITY.forEach(([y, d]) => sh.lineTo(d, y));
  sh.lineTo(DB.d, DB.y);
  sh.closePath();
  const ex = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false, curveSegments: 4 });
  // drop the end face lying on the section plane (local z = 0)
  const p = ex.attributes.position;
  const keep: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    if (Math.abs(p.getZ(i)) < 1e-6 && Math.abs(p.getZ(i + 1)) < 1e-6 && Math.abs(p.getZ(i + 2)) < 1e-6) continue;
    keep.push(i, i + 1, i + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(keep.flatMap((i) => [p.getX(i), p.getY(i), p.getZ(i) * side]), 3));
  geo.computeVertexNormals();
  geo.scale(S, S, S);
  // local (d, y, x) → world (x, y, −d)
  const m = new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1);
  geo.applyMatrix4(m);
  return geo;
}

/** Ear canal wall, from the opening to the oblique eardrum. φ range picks the half (or the full tube). */
function canalGeometry(phi0: number, phi1: number, scale = 1, segA = 28, segL = 60) {
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= segL; j++) {
    const t = j / segL;
    for (let i = 0; i <= segA; i++) {
      const phi = phi0 + ((phi1 - phi0) * i) / segA;
      let d = t * 25;
      for (let k = 0; k < 3; k++) { const y = cy(d) + crad(d) * scale * Math.cos(phi); d = t * dEnd(y); }
      const r = crad(d) * scale;
      pos.push(r * Math.sin(phi) * S, (cy(d) + r * Math.cos(phi)) * S, -d * S);
    }
  }
  for (let j = 0; j < segL; j++) for (let i = 0; i < segA; i++) {
    const a = j * (segA + 1) + i, b = a + segA + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Tube with a radius (mm) that changes along the path. */
function vtube(pts: THREE.Vector3[], radius: (t: number) => number, seg = 80, radial = 14) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const fr = curve.computeFrenetFrames(seg, false);
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= seg; j++) {
    const t = j / seg, p = curve.getPointAt(t), r = radius(t) * S;
    for (let i = 0; i <= radial; i++) {
      const a = (i / radial) * Math.PI * 2;
      const n = fr.normals[j].clone().multiplyScalar(Math.cos(a)).add(fr.binormals[j].clone().multiplyScalar(Math.sin(a)));
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
    }
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < radial; i++) {
    const a = j * (radial + 1) + i, b = a + radial + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Block half without the face on the section plane; outer face skin (material 0), other cuts layered (1). */
function halfBlock(side: -1 | 1) {
  const geo = new THREE.BoxGeometry(BX * S, 2 * BY * S, BD * S);
  geo.translate((side * BX * S) / 2, 0, (-BD * S) / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const d = -p.getZ(i) / S;
    uv.setXY(i, Math.min(d / BD, 1), (p.getY(i) / S + BY) / (2 * BY) + p.getX(i) / S / 200);
  }
  // outer skin face (+z, vertices 16–19): plain planar mapping so the skin photo is not smeared
  for (let i = 16; i < 20; i++) uv.setXY(i, p.getX(i) / S / 40, p.getY(i) / S / 40);
  const skip = side < 0 ? 0 : 1;   // groups: +x, −x, +y, −y, +z, −z
  const idx = geo.index!.array;
  const keep: number[] = [];
  const groups: { start: number; count: number; mat: number }[] = [];
  geo.groups.forEach((gr, gi) => {
    if (gi === skip) return;
    groups.push({ start: keep.length, count: gr.count, mat: gi === 4 ? 0 : 1 });
    for (let i = gr.start; i < gr.start + gr.count; i++) keep.push(idx[i]);
  });
  geo.setIndex(keep);
  geo.clearGroups();
  groups.forEach((gr) => geo.addGroup(gr.start, gr.count, gr.mat));
  return geo;
}

function capsule(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(len - 2 * r, 0.0001), 6, 14), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}
function ellipsoid(c: THREE.Vector3, rx: number, ry: number, rz: number, mat: THREE.Material, seg = 24) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), mat);
  m.scale.set(rx * S, ry * S, rz * S); m.position.copy(c);
  return m;
}

// ---------------------------------------------------------------- auricle
function auricle(skin: THREE.Material) {
  const g = new THREE.Group(); g.name = 'Ohrmuschel';
  // pivot on the attachment line (x ≈ 3 mm), angled ~25° away from the head
  const pivot = 3;
  const ear = new THREE.Group();
  ear.position.set(pivot * S, 0, 0.6 * S);
  ear.rotation.y = 0.44;
  g.add(ear);
  ear.updateMatrix();
  const P = (x: number, y: number) => new THREE.Vector2((x - pivot) * S, y * S);

  // plate: helix/scapha/antihelix region around the concha (C-shape), lobule at the bottom
  const outer = [
    [4, 13], [2.5, 20], [-2, 27], [-8.5, 31.5], [-15.5, 32], [-22, 28.5], [-26.8, 21], [-28.8, 11], [-28.6, 1], [-26.4, -8.5],
    [-23, -16], [-19, -22.5], [-15, -27.6], [-9.5, -30.2], [-4.5, -29.2], [-1.6, -25], [-0.6, -19], [0.6, -13.6],
  ];
  const concha = [[-5, -11.8], [-12.5, -10.6], [-16.8, -5], [-17.4, 2.5], [-13.5, 8.6], [-5.5, 10.4], [1.5, 11.6]];
  const pts = [...outer, ...concha].map(([x, y]) => P(x, y));
  const shape = new THREE.Shape(new THREE.SplineCurve([...pts, pts[0]]).getPoints(160));
  ear.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 1.6 * S, bevelEnabled: true, bevelThickness: 1.3 * S, bevelSize: 1.1 * S, bevelSegments: 4, curveSegments: 80 }), skin));

  const at = (x: number, y: number, z: number) => new THREE.Vector3((x - pivot) * S, y * S, z * S);
  // helix rim: rolled edge from the root above the canal round to the lobule
  const helix = [[3.6, 12.4], [2.2, 20], [-2.4, 27], [-8.6, 31.2], [-15.6, 31.6], [-22, 28.1], [-26.4, 20.8], [-28.3, 11], [-28, 1], [-25.8, -8.3], [-22.4, -15.6], [-18.6, -21.6]];
  ear.add(new THREE.Mesh(vtube(helix.map(([x, y]) => at(x, y, 3.0)), (t) => 2.6 - 0.9 * t * t, 120, 16), skin));
  // crus of helix dipping into the concha
  ear.add(new THREE.Mesh(vtube([at(3.6, 12.4, 3.0), at(-1, 10.2, 2.2), at(-6, 8.4, 1.0)], (t) => 1.7 - 0.9 * t, 30, 12), skin));
  // antihelix with its lower crus
  const anti = [[-10, -14], [-17, -9.5], [-21.5, -1], [-22.6, 8], [-20.6, 16], [-15.6, 22.6], [-9, 25.4]];
  ear.add(new THREE.Mesh(vtube(anti.map(([x, y]) => at(x, y, 2.9)), (t) => 1.9 + 0.5 * Math.sin(t * Math.PI), 90, 14), skin));
  ear.add(new THREE.Mesh(vtube([at(-21.2, 12, 2.9), at(-15, 15.4, 2.8), at(-6.5, 17.2, 2.6)], (t) => 1.6 - 0.6 * t, 40, 12), skin));
  // antitragus and lobule
  ear.add(ellipsoid(at(-7.4, -12.2, 2.0), 3.6, 2.6, 2.2, skin));
  ear.add(ellipsoid(at(-10.8, -24.6, 1.1), 7.2, 5.8, 2.9, skin));

  // concha: bowl from the plate's inner edge down to the canal opening on the head surface
  const ring = 72;
  const cpts = new THREE.SplineCurve([...concha, [3.6, 6.5], [5.0, 0], [3.8, -7.2], [-5, -11.8]].map(([x, y]) => new THREE.Vector2(x, y))).getSpacedPoints(ring);
  const cen = new THREE.Vector2(-5.5, -0.5);
  const top = new THREE.Vector3(), tmp = new THREE.Vector3();
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= ring; i++) {
    const q = cpts[i % ring];
    const a = Math.atan2(q.y - cen.y, q.x - cen.x);
    top.set((q.x - pivot) * S, q.y * S, 1.6 * S).applyMatrix4(ear.matrix);
    const r = crad(0) + 0.3;
    const bottom = new THREE.Vector3(Math.cos(a) * r * S * (Math.abs(a) < Math.PI / 2 ? 1 : 1.25), (cy(0) + Math.sin(a) * r) * S, 0.05 * S);
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      tmp.lerpVectors(top, bottom, t);
      tmp.z -= Math.sin(t * Math.PI) * 2.2 * S;
      pos.push(tmp.x, tmp.y, tmp.z);
    }
  }
  for (let i = 0; i < ring; i++) for (let k = 0; k < 6; k++) {
    const a = i * 7 + k, b = a + 7;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  // photographed / scanned auricle (real skin texture and folds) replaces the modelled plate and rims
  const modelled = [...ear.children];
  new GLTFLoader().load('/models/ohr-scan.glb', (gltf) => {
    const scan = gltf.scene;
    const k = (62 * S) / 1.9;
    scan.scale.setScalar(k);
    scan.position.set((-15.4) * S, 1 * S, 0.25 * k);
    scan.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.material as THREE.MeshStandardMaterial;
      m.material = new THREE.MeshPhysicalMaterial({ map: src.map, roughness: 0.48, roughnessMap: speckleMap('skin', 2.2), bumpMap: speckleMap('skin', 2.2), bumpScale: 0.25, sheen: 0.6, sheenColor: new THREE.Color('#ffd5c0'), sheenRoughness: 0.5, clearcoat: 0.1, clearcoatRoughness: 0.5 });
      m.castShadow = true; m.receiveShadow = true;
    });
    modelled.forEach((o) => (o.visible = false));
    ear.add(scan);
  }, undefined, () => { /* keep the modelled auricle */ });

  const bowl = new THREE.BufferGeometry();
  bowl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  bowl.setIndex(idx); bowl.computeVertexNormals();
  g.add(new THREE.Mesh(bowl, skin));
  return g;
}

// ---------------------------------------------------------------- model
export interface EarModel {
  root: THREE.Group;
  parts: Record<EarPart, THREE.Mesh[]>;
  anchor(p: EarPart): THREE.Vector3;
  setCut(v: number, mode?: 'fade' | 'scale'): void;
  setExplode(v: number): void;
  clip(): THREE.AnimationClip;
}

export const EAR_CLIP = { open: [1, 3.6] as const, close: [6.5, 9.1] as const, length: 10 };
/** explosion lift out of the section plane (mm) */
export const EAR_LIFT = 8;

export function buildEar(): EarModel {
  const root = new THREE.Group();
  const model = new THREE.Group();
  root.add(model);

  // tissue with micro structure: pores in the skin, a wet sheen on mucosa, fine bone porosity
  const pores = speckleMap('skin', 2.2), wet = speckleMap('tissue', 1.2), porous = speckleMap('bone', 1.8);
  const skin = new THREE.MeshPhysicalMaterial({ color: '#d9a084', roughness: 0.5, roughnessMap: pores, bumpMap: pores, bumpScale: 0.35, sheen: 0.6, sheenColor: new THREE.Color('#ffd5c0'), sheenRoughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.5, side: THREE.DoubleSide });
  const skinTex = new THREE.TextureLoader().load('/media/tex-haut.webp'); skinTex.colorSpace = THREE.SRGBColorSpace; skinTex.wrapS = skinTex.wrapT = THREE.MirroredRepeatWrapping; skinTex.repeat.set(3, 3);
  const skinFace = new THREE.MeshPhysicalMaterial({ map: skinTex, color: '#f3d2c2', roughness: 0.55, roughnessMap: pores, bumpMap: pores, bumpScale: 0.3, sheen: 0.5, sheenColor: new THREE.Color('#ffd9c6') });
  const layers = new THREE.MeshPhysicalMaterial({ map: layerTexture(), roughness: 0.6, bumpMap: wet, bumpScale: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.5 });
  const section = new THREE.MeshPhysicalMaterial({ map: sectionTexture(), roughness: 0.6, bumpMap: porous, bumpScale: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.5, side: THREE.DoubleSide });
  const canalWall = new THREE.MeshPhysicalMaterial({ color: '#cf8f7b', roughness: 0.45, bumpMap: wet, bumpScale: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.4, side: THREE.DoubleSide });
  const mucosa = new THREE.MeshPhysicalMaterial({ color: '#c4837b', roughness: 0.35, bumpMap: wet, bumpScale: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.3, side: THREE.DoubleSide });
  const opening = new THREE.MeshStandardMaterial({ color: '#4a221c', roughness: 0.9, side: THREE.DoubleSide });
  const lining = new THREE.MeshPhysicalMaterial({ color: '#dc957f', roughness: 0.4, bumpMap: wet, bumpScale: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  const drum = new THREE.MeshPhysicalMaterial({ color: '#e2d2c8', roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.2, transmission: 0.25, thickness: 0.002, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const bone = new THREE.MeshPhysicalMaterial({ color: '#eadfc8', roughness: 0.5, roughnessMap: porous, bumpMap: porous, bumpScale: 0.45, sheen: 0.3, sheenColor: new THREE.Color('#fff3df'), side: THREE.DoubleSide });
  const labyrinth = new THREE.MeshPhysicalMaterial({ color: '#d9d3c4', roughness: 0.42, bumpMap: porous, bumpScale: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  const nerve = new THREE.MeshPhysicalMaterial({ color: '#dcc68e', roughness: 0.42, bumpMap: wet, bumpScale: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.4, side: THREE.DoubleSide });

  const cap = capGeometry();
  const opener = (side: -1 | 1) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(crad(0) * S, 36, side < 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI), opening);
    m.position.set(0, cy(0) * S, 0.08 * S);
    return m;
  };

  // ---- back half (stays) ----
  const back = new THREE.Group(); back.name = 'Hinterhaelfte'; model.add(back);
  back.add(new THREE.Mesh(halfBlock(-1), [skinFace, layers]));
  back.add(new THREE.Mesh(cap, section));
  back.add(new THREE.Mesh(canalGeometry(Math.PI, 2 * Math.PI), canalWall));
  back.add(new THREE.Mesh(cavityGeometry(-1, 5), mucosa));
  back.add(opener(-1));
  back.add(auricle(skin));

  // ---- front half (moves away for the section) ----
  const front = new THREE.Group(); front.name = 'Vorderhaelfte'; model.add(front);
  front.add(new THREE.Mesh(halfBlock(1), [skinFace, layers]));
  front.add(new THREE.Mesh(cap, section));
  front.add(new THREE.Mesh(canalGeometry(0, Math.PI), canalWall));
  front.add(new THREE.Mesh(cavityGeometry(1, 5), mucosa));
  front.add(opener(1));
  const tragus = ellipsoid(v3(7.2, 0.4, -2.4), 3.6, 5.2, 3.2, skin);   // in front of the canal opening
  tragus.rotation.y = -0.35; front.add(tragus);
  const frontMats: THREE.Material[] = [];
  front.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : (m.material as THREE.Material).clone();
    frontMats.push(...(Array.isArray(m.material) ? m.material : [m.material as THREE.Material]));
  });

  // ---- ear canal lining (part "Gehörgang") ----
  const canal = new THREE.Group(); canal.name = 'Gehoergang'; model.add(canal);
  canal.add(new THREE.Mesh(canalGeometry(0, 2 * Math.PI, 0.94, 40, 70), lining));

  // ---- eardrum: oblique cone, umbo pulled inwards ----
  const drumG = new THREE.Group(); drumG.name = 'Trommelfell'; model.add(drumG);
  const A = 3.9, B = DLEN / 2;
  const at = (rho: number, al: number) => {
    const depth = 1.8 * Math.pow(1 - rho, 1.25);
    const y = DC.y + rho * B * Math.sin(al) * DU.y + depth * DN.y - (1 - rho) * 0.6 * DU.y;
    const d = DC.d + rho * B * Math.sin(al) * DU.d + depth * DN.d - (1 - rho) * 0.6 * DU.d;
    return v3(rho * A * Math.cos(al), y, d);
  };
  {
    const pos: number[] = [], idx: number[] = [], R = 14, Q = 56;
    for (let j = 0; j <= R; j++) for (let i = 0; i <= Q; i++) { const p = at(j / R, (i / Q) * Math.PI * 2); pos.push(p.x, p.y, p.z); }
    for (let j = 0; j < R; j++) for (let i = 0; i < Q; i++) { const a = j * (Q + 1) + i, b = a + Q + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    drumG.add(new THREE.Mesh(geo, drum));
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i < 64; i++) ringPts.push(at(1, (i / 64) * Math.PI * 2));
    drumG.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPts, true), 96, 0.35 * S, 8, true), new THREE.MeshPhysicalMaterial({ color: '#d7beb2', roughness: 0.45 })));
  }

  // ---- ossicles (mm, x anterior +) ----
  const umbo = at(0, 0), lat = at(0.82, Math.PI / 2);
  const hammer = new THREE.Group(); hammer.name = 'Hammer'; model.add(hammer);
  hammer.add(capsule(umbo, lat, 0.42 * S, bone));                                  // handle along the drum
  hammer.add(ellipsoid(umbo, 0.55, 0.55, 0.55, bone, 12));                         // spatulate tip at the umbo
  hammer.add(ellipsoid(lat.clone().add(v3(0, 0.2, 0.1)), 0.7, 0.6, 0.6, bone, 12)); // lateral process
  hammer.add(capsule(v3(0.1, 4.2, 22.6), v3(0.1, 6.0, 23.6), 0.55 * S, bone));     // neck
  hammer.add(ellipsoid(v3(0.1, 7.5, 24.2), 1.35, 2.0, 1.45, bone));                // head in the attic
  hammer.add(capsule(v3(0.1, 4.6, 22.8), v3(2.6, 5.0, 22.4), 0.25 * S, bone));     // anterior process
  const anvil = new THREE.Group(); anvil.name = 'Amboss'; model.add(anvil);
  anvil.add(ellipsoid(v3(-0.4, 7.3, 26.4), 1.6, 2.1, 1.45, bone));                 // body, joint with the malleus head
  anvil.add(capsule(v3(-1.2, 8.0, 26.6), v3(-4.6, 8.2, 27.0), 0.5 * S, bone));     // short process (posterior)
  anvil.add(capsule(v3(-0.6, 5.8, 26.7), v3(-0.3, 2.7, 27.1), 0.48 * S, bone));    // long process, parallel to the handle
  anvil.add(capsule(v3(-0.3, 2.7, 27.1), v3(-0.2, 2.2, 27.6), 0.38 * S, bone));    // lenticular process
  const stirrup = new THREE.Group(); stirrup.name = 'Steigbuegel'; model.add(stirrup);
  stirrup.add(ellipsoid(v3(-0.2, 2.1, 27.85), 0.45, 0.45, 0.45, bone, 12));        // head
  [-1, 1].forEach((s) => stirrup.add(new THREE.Mesh(vtube([v3(-0.2, 2.1, 27.95), v3(s * 0.9, 2.05, 28.5), v3(s * 1.35, 1.95, 29.15)], () => 0.22, 24, 8), bone)));
  const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.6 * S, 1.8 * S, 4, 10), bone);
  foot.rotation.z = Math.PI / 2; foot.scale.set(1, 1, 0.35); foot.position.copy(v3(0, 1.95, 29.3));
  stirrup.add(foot);                                                                // footplate in the oval window

  // ---- inner ear (bony labyrinth), nerve and vessels: fixed ----
  const inner = new THREE.Group(); inner.name = 'Innenohr'; model.add(inner);
  inner.add(ellipsoid(v3(0.4, 2.0, 31.9), 2.6, 2.3, 2.0, labyrinth));               // vestibule
  const cc = { y: -2.3, d: 33.9 };
  const spiral: THREE.Vector3[] = [];
  for (let i = 0; i <= 90; i++) {
    const t = i / 90, a = 3.55 - t * Math.PI * 2 * 2.5, r = 4.1 * (1 - 0.78 * t);
    spiral.push(v3(-0.6 + t * 4.4, cc.y + r * Math.sin(a), cc.d + r * Math.cos(a)));
  }
  inner.add(new THREE.Mesh(vtube([v3(0.2, 0.6, 31.4), ...spiral], (t) => 1.25 - 0.65 * t, 200, 14), labyrinth)); // cochlea
  const canalArc = (c: THREE.Vector3, u: THREE.Vector3, w: THREE.Vector3, r: number, gap: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = gap / 2 + ((Math.PI * 2 - gap) * i) / 40;
      pts.push(c.clone().add(u.clone().multiplyScalar(Math.cos(a) * r * S)).add(w.clone().multiplyScalar(Math.sin(a) * r * S)));
    }
    return new THREE.Mesh(vtube(pts, (t) => (t < 0.08 ? 0.95 : 0.55), 80, 10), labyrinth);
  };
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, -1);
  // superior canal: vertical, face-on in the section; lateral canal: horizontal; posterior canal: vertical, behind
  inner.add(canalArc(v3(0.2, 6.6, 32.6), Y.clone().negate(), Z.clone().negate(), 3.1, 0.9));
  inner.add(canalArc(v3(-2.6, 3.4, 32.2), X, Z, 2.6, 1.0));
  inner.add(canalArc(v3(-3.0, 4.2, 34.6), X, Y.clone().negate(), 2.9, 1.0));
  // vestibulocochlear nerve towards the internal auditory canal
  inner.add(new THREE.Mesh(vtube([v3(0.3, -0.6, 36.0), v3(0.5, 0.4, 41), v3(0.8, 1.2, 48), v3(1.0, 1.6, BD + 0.5)], (t) => 1.0 + 0.5 * t, 60, 14), nerve));
  inner.add(new THREE.Mesh(vtube([v3(0.3, -0.6, 36.0), v3(0.2, -1.6, 34.8), v3(0.0, -2.3, 33.9)], () => 0.55, 20, 10), nerve));
  inner.add(new THREE.Mesh(vtube([v3(0.4, 0.2, 38), v3(0.4, 1.4, 35.0), v3(0.4, 2.0, 33.4)], () => 0.5, 20, 10), nerve));
  // jugular vein and carotid artery are painted flat into the section (see sectionTexture)

  model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  drumG.traverse((o) => ((o as THREE.Mesh).castShadow = false));

  const parts: Record<EarPart, THREE.Mesh[]> = { gehoergang: [], trommelfell: [], knoechelchen: [] };
  const tag = (g: THREE.Object3D, p: EarPart) => g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.userData.part = p; parts[p].push(m); } });
  tag(canal, 'gehoergang'); tag(drumG, 'trommelfell'); [hammer, anvil, stirrup].forEach((g) => tag(g, 'knoechelchen'));
  Object.values(parts).flat().forEach((m) => (m.material = (m.material as THREE.Material).clone()));

  // explosion along the canal axis (towards lateral), lifted out of the section plane
  const moves = [
    { o: canal, off: v3(EAR_LIFT, 0, -15) },
    { o: drumG, off: v3(EAR_LIFT, 0, -8.5) },
    { o: hammer, off: v3(EAR_LIFT, 0, -5) },
    { o: anvil, off: v3(EAR_LIFT, 0, -2.6) },
    { o: stirrup, off: v3(EAR_LIFT, 0, -0.4) },
  ].map((m) => ({ ...m, base: m.o.position.clone() }));

  let ex = 0;
  const setExplode = (e: number) => { ex = e; moves.forEach((m) => m.o.position.copy(m.base).addScaledVector(m.off, e)); };
  const setCut = (c: number, mode: 'fade' | 'scale' = 'fade') => {
    front.visible = c < 0.999;
    if (mode === 'fade') {
      front.position.x = 0.18 * c;
      front.scale.setScalar(1);
      frontMats.forEach((m) => { m.transparent = c > 0.001; m.opacity = 1 - c; m.depthWrite = c < 0.5; });
    } else {
      front.position.x = 0.35 * c;
      front.scale.setScalar(Math.max(c < 0.6 ? 1 : 1 - (c - 0.6) / 0.4, 0.001));
    }
  };

  const anchors: Record<EarPart, { p: THREE.Vector3; m: number }> = {
    gehoergang: { p: v3(2.5, 5.5, 10), m: 0 },
    trommelfell: { p: v3(2.5, 5.2, 21.8), m: 1 },
    knoechelchen: { p: v3(1.0, 10.6, 25.4), m: 3 },
  };
  const anchor = (p: EarPart) => anchors[p].p.clone().addScaledVector(moves[anchors[p].m].off, ex);

  const clip = () => {
    const ease = (x: number) => { x = Math.min(Math.max(x, 0), 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
    const cutAt = (t: number) => (t < 7.7 ? ease((t - 1) / 1.4) : 1 - ease((t - 7.7) / 1.4));
    const exAt = (t: number) => (t < 6.5 ? ease((t - 2.6) / 1.0) : 1 - ease((t - 6.5) / 1.0));
    const times: number[] = [];
    for (let t = 0; t <= EAR_CLIP.length + 1e-6; t += 1 / 24) times.push(+t.toFixed(4));
    const fp: number[] = [], fs: number[] = [];
    const mp: number[][] = moves.map(() => []);
    times.forEach((t) => {
      const c = cutAt(t), e = exAt(t);
      const s = Math.max(c < 0.6 ? 1 : 1 - (c - 0.6) / 0.4, 0.001);
      fp.push(0.35 * c, 0, 0); fs.push(s, s, s);
      moves.forEach((m, i) => { const p = m.base.clone().addScaledVector(m.off, e); mp[i].push(p.x, p.y, p.z); });
    });
    return new THREE.AnimationClip('Schnitt', EAR_CLIP.length, [
      new THREE.VectorKeyframeTrack(`${front.name}.position`, times, fp),
      new THREE.VectorKeyframeTrack(`${front.name}.scale`, times, fs),
      ...moves.map((m, i) => new THREE.VectorKeyframeTrack(`${m.o.name}.position`, times, mp[i])),
    ]);
  };

  return { root, parts, anchor, setCut, setExplode, clip };
}
