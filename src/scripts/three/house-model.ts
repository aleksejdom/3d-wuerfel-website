import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeMaterial } from './materials';
import { boxUV, photoWood, plankTex, speckleMap } from './pbr';
import type { DemoModel, Part } from './demo-model';

/**
 * Detailed two-storey house for the exploded floor view (Architektur & Immobilien):
 * furnished rooms on parquet and tiles, glazed facades, a standing-seam gable roof.
 * Each storey is one part that lifts as a whole; the facade walls take the chosen facade material.
 */

const tex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat: [number, number] = [1, 1], srgb = true) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const rnd = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

function materials() {
  const r = rnd(5);
  const parquet = tex(512, 512, (g) => {
    const pw = 512 / 6, ph = 512 / 1.5;
    for (let i = 0; i < 6; i++) for (let j = -1; j < 3; j++) {
      const y = j * ph + (i % 2 ? ph / 2 : 0), l = 64 + (r() - 0.5) * 10;
      g.fillStyle = `hsl(32 45% ${l}%)`; g.fillRect(i * pw, y, pw, ph);
      g.strokeStyle = 'rgba(90,60,30,.25)'; g.lineWidth = 2; g.strokeRect(i * pw + 1, y + 1, pw - 2, ph - 2);
      for (let k = 0; k < 7; k++) { g.strokeStyle = `rgba(120,80,40,${0.05 + r() * 0.08})`; g.beginPath(); g.moveTo(i * pw + r() * pw, y); g.lineTo(i * pw + r() * pw, y + ph); g.stroke(); }
    }
  }, [3, 3]);
  const tiles = tex(256, 256, (g) => {
    g.fillStyle = '#c9cbcc'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = `hsl(200 4% ${86 + (r() - 0.5) * 4}%)`; g.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); }
  }, [5, 5]);
  const rug = tex(256, 256, (g) => {
    g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#d8d2c6'; g.lineWidth = 10; g.strokeRect(16, 16, 224, 224);
    for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(255,255,255,${r() * 0.08})`; g.fillRect(r() * 256, r() * 256, 2, 2); }
  });
  const seam = tex(256, 64, (g) => {
    g.fillStyle = '#37393c'; g.fillRect(0, 0, 256, 64);
    for (let x = 0; x < 256; x += 32) { g.fillStyle = '#4a4d51'; g.fillRect(x, 0, 4, 64); g.fillStyle = '#26282a'; g.fillRect(x + 4, 0, 2, 64); }
  }, [6, 1]);
  const books = tex(256, 64, (g) => {
    let x = 0;
    while (x < 256) { const w = 6 + r() * 10; g.fillStyle = `hsl(${r() * 360} 25% ${40 + r() * 30}%)`; g.fillRect(x, 8 + r() * 16, w - 1, 64); x += w; }
  });
  const std = (c: string, rough = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, ...extra });
  return {
    parquet: new THREE.MeshPhysicalMaterial({ map: plankTex('eiche', 'floor'), color: '#e4cba6', roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35 }),
    tiles: std('#ffffff', 0.35, { map: tiles }),
    rug: std('#ffffff', 1, { map: rug }),
    roof: std('#ffffff', 0.45, { map: seam, metalness: 0.5, roughnessMap: speckleMap(), bumpMap: seam, bumpScale: 0.6 }),
    books: std('#ffffff', 0.8, { map: books }),
    slab: std('#dcd8d1', 0.95),
    plaster: std('#f4f2ee', 0.95, { bumpMap: speckleMap('putz', 1.4), bumpScale: 0.3 }),
    fabric: std('#d9d1c3', 1, { bumpMap: speckleMap('fabric', 2), bumpScale: 0.6, sheen: 0.5 } as THREE.MeshStandardMaterialParameters),
    fabricDark: std('#8f8a82', 1, { bumpMap: speckleMap('fabric', 2), bumpScale: 0.6 }),
    linen: std('#f7f5f0', 0.95, { bumpMap: speckleMap('fabric', 2), bumpScale: 0.4 }),
    oak: photoWood('eiche', '#e2c6a0'),
    walnut: photoWood('nussbaum'),
    whiteMatte: std('#f3f1ed', 0.6),
    black: std('#232323', 0.5),
    steel: std('#d6dadd', 0.25, { metalness: 0.9 }),
    ceramic: new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.1, clearcoat: 1 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#dbe8ee', roughness: 0.03, transmission: 0.85, transparent: true, opacity: 0.3, ior: 1.5, thickness: 0.004 }),
    frame: std('#2b2b2b', 0.5),
    leaf: std('#5f7d4e', 0.8),
    pot: std('#e6e1d8', 0.7),
    screen: std('#151515', 0.2),
    lamp: std('#fff4dd', 0.4, { emissive: new THREE.Color('#ffe2a8'), emissiveIntensity: 0.6 }),
  };
}

export function houseModel(facade: THREE.Material): DemoModel {
  const M = materials();
  const root = new THREE.Group();
  const parts: Part[] = [];
  const W = 1.6, D = 1.1, H = 0.55, S = 0.05, T = 0.04; // footprint, wall height, slab, wall thickness
  const box = (parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, round = 0) => {
    const geo = round ? new RoundedBoxGeometry(w, h, d, 2, round) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const cyl = (parent: THREE.Object3D, r: number, h: number, mat: THREE.Material, x: number, y: number, z: number, r2 = r) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, h, 20), mat);
    m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };
  const skin: THREE.Mesh[] = [];
  /** exterior wall along x (z fixed) or z (x fixed) with window openings [from, to, sill, head] in wall-local metres */
  const facadeWall = (parent: THREE.Object3D, axis: 'x' | 'z', fixed: number, from: number, to: number, y0: number, openings: [number, number, number, number][]) => {
    const segs: [number, number, number, number][] = []; // a0, a1, b0, b1 (along, height)
    let a = from;
    [...openings].sort((p, q) => p[0] - q[0]).forEach(([o0, o1, sill, head]) => {
      if (o0 > a) segs.push([a, o0, 0, H]);
      segs.push([o0, o1, 0, sill]);
      segs.push([o0, o1, head, H]);
      // glass + frame
      const len = o1 - o0, mid = (o0 + o1) / 2, hh = head - sill;
      const gl = axis === 'x' ? box(parent, len, hh, 0.006, M.glass, mid, y0 + sill, fixed) : box(parent, 0.006, hh, len, M.glass, fixed, y0 + sill, mid);
      gl.castShadow = false;
      for (const fy of [sill, head - 0.012]) axis === 'x' ? box(parent, len, 0.012, T * 0.6, M.frame, mid, y0 + fy, fixed) : box(parent, T * 0.6, 0.012, len, M.frame, fixed, y0 + fy, mid);
      const mull = Math.max(1, Math.round(len / 0.32));
      for (let k = 0; k <= mull; k++) { const p = o0 + (len * k) / mull; axis === 'x' ? box(parent, 0.012, hh, T * 0.6, M.frame, p, y0 + sill, fixed) : box(parent, T * 0.6, hh, 0.012, M.frame, fixed, y0 + sill, p); }
      a = o1;
    });
    if (to > a) segs.push([a, to, 0, H]);
    segs.forEach(([a0, a1, b0, b1]) => {
      if (b1 - b0 < 0.001 || a1 - a0 < 0.001) return;
      const m = axis === 'x' ? box(parent, a1 - a0, b1 - b0, T, facade, (a0 + a1) / 2, y0 + b0, fixed) : box(parent, T, b1 - b0, a1 - a0, facade, fixed, y0 + b0, (a0 + a1) / 2);
      skin.push(m);
    });
  };
  const inner = (parent: THREE.Object3D, axis: 'x' | 'z', fixed: number, from: number, to: number, y0: number, door?: [number, number]) => {
    const pieces = door ? [[from, door[0]], [door[1], to]] : [[from, to]];
    pieces.forEach(([a0, a1]) => { if (a1 - a0 > 0.001) axis === 'x' ? box(parent, a1 - a0, H * 0.96, 0.025, M.plaster, (a0 + a1) / 2, y0, fixed) : box(parent, 0.025, H * 0.96, a1 - a0, M.plaster, fixed, y0, (a0 + a1) / 2); });
    if (door) axis === 'x' ? box(parent, door[1] - door[0], H * 0.96 - 0.4, 0.025, M.plaster, (door[0] + door[1]) / 2, y0 + 0.4, fixed) : box(parent, 0.025, H * 0.96 - 0.4, door[1] - door[0], M.plaster, fixed, y0 + 0.4, (door[0] + door[1]) / 2);
  };
  const plant = (parent: THREE.Object3D, x: number, y: number, z: number, s = 1) => {
    cyl(parent, 0.03 * s, 0.05 * s, M.pot, x, y, z, 0.024 * s);
    for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035 * s, 0), M.leaf); b.position.set(x + Math.sin(k * 1.3) * 0.02 * s, y + 0.07 * s + (k % 3) * 0.025 * s, z + Math.cos(k * 1.3) * 0.02 * s); b.castShadow = true; parent.add(b); }
  };
  // cutaway: the two walls facing the camera can be swapped for low parapets so the rooms are visible
  const nears: THREE.Group[] = [], cuts: THREE.Group[] = [];
  const parapet = (parent: THREE.Object3D, y0: number) => {
    const g = new THREE.Group(); g.visible = false; parent.add(g);
    const ph = 0.11;
    skin.push(box(g, T, ph, D - 2 * T, facade, W / 2 - T / 2, y0, 0));
    skin.push(box(g, W, ph, T, facade, 0, y0, D / 2 - T / 2));
    box(g, T * 1.02, 0.006, D - 2 * T, M.frame, W / 2 - T / 2, y0 + ph, 0);
    box(g, W, 0.006, T * 1.02, M.frame, 0, y0 + ph, D / 2 - T / 2);
    return g;
  };
  const storey = (y0: number) => {
    const g = new THREE.Group();
    box(g, W, S, D, M.slab, 0, y0, 0);
    return g;
  };

  /* ---------- Erdgeschoss: living, kitchen, dining ---------- */
  const eg = storey(0), y = S;
  box(eg, W - 2 * T, 0.004, D - 2 * T, M.parquet, 0, y, 0);
  facadeWall(eg, 'x', -D / 2 + T / 2, -W / 2, W / 2, y, [[-0.62, -0.22, 0.18, 0.46]]);
  facadeWall(eg, 'z', -W / 2 + T / 2, -D / 2 + T, D / 2 - T, y, [[-0.2, 0.25, 0.02, 0.48]]);
  const egNear = new THREE.Group(); eg.add(egNear); nears.push(egNear);
  facadeWall(egNear, 'z', W / 2 - T / 2, -D / 2 + T, D / 2 - T, y, [[-0.05, 0.3, 0.16, 0.46]]);
  facadeWall(egNear, 'x', D / 2 - T / 2, -W / 2, W / 2, y, [[-0.7, -0.05, 0.02, 0.48], [0.25, 0.68, 0.02, 0.48]]);
  cuts.push(parapet(eg, y));
  inner(eg, 'z', 0.02, -D / 2 + T, -0.02, y);
  // living: rug, sofa, armchair, coffee table, sideboard + TV, floor lamp, plant
  box(eg, 0.5, 0.003, 0.4, M.rug, -0.4, y + 0.004, 0.12);
  box(eg, 0.46, 0.06, 0.16, M.fabric, -0.4, y, 0.36, 0.02);
  box(eg, 0.46, 0.08, 0.04, M.fabric, -0.4, y + 0.06, 0.43, 0.015);
  box(eg, 0.05, 0.05, 0.16, M.fabric, -0.63, y + 0.06, 0.36, 0.015);
  box(eg, 0.05, 0.05, 0.16, M.fabric, -0.17, y + 0.06, 0.36, 0.015);
  for (const px of [-0.5, -0.3]) box(eg, 0.09, 0.05, 0.03, M.linen, px, y + 0.06, 0.4, 0.012);
  box(eg, 0.18, 0.025, 0.12, M.oak, -0.4, y + 0.035, 0.12, 0.01);
  for (const [lx, lz] of [[-0.48, 0.07], [-0.32, 0.07], [-0.48, 0.17], [-0.32, 0.17]]) cyl(eg, 0.006, 0.035, M.black, lx, y, lz);
  box(eg, 0.13, 0.05, 0.13, M.fabricDark, -0.12, y, 0.05, 0.02);
  box(eg, 0.13, 0.06, 0.03, M.fabricDark, -0.12, y + 0.05, -0.01, 0.012);
  box(eg, 0.42, 0.07, 0.07, M.walnut, -0.4, y, -D / 2 + T + 0.045);
  box(eg, 0.26, 0.15, 0.01, M.screen, -0.4, y + 0.12, -D / 2 + T + 0.02);
  cyl(eg, 0.004, 0.3, M.black, -0.7, y, -0.15); cyl(eg, 0.04, 0.05, M.lamp, -0.7, y + 0.3, -0.15, 0.03);
  plant(eg, -0.7, y, 0.46, 1.3);
  // kitchen: back counter with tall units, island, stools
  box(eg, 0.7, 0.18, 0.12, M.whiteMatte, 0.4, y, -D / 2 + T + 0.065);
  box(eg, 0.72, 0.012, 0.13, M.black, 0.4, y + 0.18, -D / 2 + T + 0.065);
  box(eg, 0.2, 0.46, 0.13, M.whiteMatte, 0.65, y, -D / 2 + T + 0.065);
  box(eg, 0.12, 0.004, 0.08, M.steel, 0.32, y + 0.192, -D / 2 + T + 0.065);
  box(eg, 0.07, 0.06, 0.006, M.steel, 0.12, y + 0.19, -D / 2 + T + 0.025);
  box(eg, 0.4, 0.17, 0.14, M.oak, 0.36, y, -0.17);
  box(eg, 0.44, 0.012, 0.18, M.black, 0.36, y + 0.17, -0.17);
  for (const sx of [0.23, 0.36, 0.49]) { cyl(eg, 0.022, 0.012, M.walnut, sx, y + 0.11, -0.04); cyl(eg, 0.004, 0.11, M.black, sx, y, -0.04); }
  // dining: table, chairs, pendant
  box(eg, 0.34, 0.015, 0.18, M.oak, 0.42, y + 0.14, 0.3);
  for (const [lx, lz] of [[0.27, 0.23], [0.57, 0.23], [0.27, 0.37], [0.57, 0.37]]) box(eg, 0.015, 0.14, 0.015, M.oak, lx, y, lz);
  for (const [cx, cz, rz] of [[0.32, 0.17, 0], [0.52, 0.17, 0], [0.32, 0.43, 1], [0.52, 0.43, 1]]) {
    box(eg, 0.08, 0.012, 0.08, M.walnut, cx, y + 0.085, cz);
    box(eg, 0.08, 0.08, 0.012, M.walnut, cx, y + 0.095, cz + (rz ? 0.035 : -0.035));
    for (const [dx, dz] of [[-0.03, -0.03], [0.03, -0.03], [-0.03, 0.03], [0.03, 0.03]]) box(eg, 0.008, 0.085, 0.008, M.black, cx + dx, y, cz + dz);
  }
  cyl(eg, 0.05, 0.03, M.lamp, 0.42, y + 0.42, 0.3, 0.06);
  plant(eg, 0.7, y, 0.45, 1.1);

  /* ---------- Obergeschoss: bedroom, bathroom, study ---------- */
  const og = storey(H + S), y2 = H + 2 * S;
  box(og, W / 2 - T, 0.004, D - 2 * T, M.parquet, -W / 4, y2, 0);
  box(og, W / 2 - T, 0.004, D / 2 - T, M.tiles, W / 4, y2, -D / 4);
  box(og, W / 2 - T, 0.004, D / 2 - T, M.parquet, W / 4, y2, D / 4);
  facadeWall(og, 'x', -D / 2 + T / 2, -W / 2, W / 2, y2, [[0.35, 0.6, 0.3, 0.46]]);
  facadeWall(og, 'z', -W / 2 + T / 2, -D / 2 + T, D / 2 - T, y2, [[-0.15, 0.2, 0.16, 0.46]]);
  const ogNear = new THREE.Group(); og.add(ogNear); nears.push(ogNear);
  facadeWall(ogNear, 'z', W / 2 - T / 2, -D / 2 + T, D / 2 - T, y2, [[0.12, 0.38, 0.16, 0.46]]);
  facadeWall(ogNear, 'x', D / 2 - T / 2, -W / 2, W / 2, y2, [[-0.62, -0.18, 0.02, 0.48], [0.2, 0.62, 0.14, 0.48]]);
  cuts.push(parapet(og, y2));
  inner(og, 'z', 0.0, -D / 2 + T, D / 2 - T, y2, [0.18, 0.32]);
  inner(og, 'x', -0.02, 0.0, W / 2 - T, y2, [0.08, 0.22]);
  // bedroom: bed with pillows and throw, nightstands, wardrobe, rug, plant
  box(og, 0.36, 0.003, 0.42, M.rug, -0.4, y2 + 0.004, 0.05);
  box(og, 0.3, 0.05, 0.4, M.oak, -0.4, y2, 0.05);
  box(og, 0.28, 0.035, 0.36, M.linen, -0.4, y2 + 0.05, 0.07, 0.015);
  box(og, 0.29, 0.012, 0.16, M.fabric, -0.4, y2 + 0.08, 0.15, 0.006);
  for (const px of [-0.47, -0.33]) box(og, 0.1, 0.03, 0.06, M.linen, px, y2 + 0.08, -0.1, 0.014);
  box(og, 0.32, 0.12, 0.02, M.oak, -0.4, y2, -0.16);
  for (const nx of [-0.62, -0.18]) { box(og, 0.07, 0.07, 0.06, M.walnut, nx, y2, -0.11); cyl(og, 0.015, 0.03, M.lamp, nx, y2 + 0.07, -0.11, 0.02); }
  box(og, 0.12, 0.42, 0.34, M.whiteMatte, -W / 2 + T + 0.065, y2, 0.25);
  plant(og, -0.68, y2, -0.4, 1.2);
  // bathroom: tub, vanity with basin, toilet, towel rail
  box(og, 0.32, 0.1, 0.15, M.ceramic, 0.45, y2, -D / 2 + T + 0.08, 0.03);
  box(og, 0.18, 0.06, 0.1, M.oak, 0.18, y2 + 0.16, -D / 2 + T + 0.055);
  box(og, 0.12, 0.02, 0.08, M.ceramic, 0.18, y2 + 0.22, -D / 2 + T + 0.055, 0.008);
  box(og, 0.16, 0.12, 0.006, M.glass, 0.18, y2 + 0.3, -D / 2 + T + 0.004);
  box(og, 0.06, 0.07, 0.08, M.ceramic, 0.7, y2, -0.2, 0.025);
  box(og, 0.06, 0.08, 0.025, M.ceramic, 0.7, y2 + 0.05, -0.25, 0.01);
  // study: desk, chair, shelf with books, plant
  box(og, 0.3, 0.012, 0.12, M.oak, 0.45, y2 + 0.15, D / 2 - T - 0.07);
  for (const lx of [0.31, 0.59]) box(og, 0.012, 0.15, 0.1, M.black, lx, y2, D / 2 - T - 0.07);
  box(og, 0.12, 0.07, 0.006, M.screen, 0.45, y2 + 0.165, D / 2 - T - 0.03);
  box(og, 0.08, 0.012, 0.08, M.fabricDark, 0.45, y2 + 0.09, D / 2 - T - 0.17);
  box(og, 0.08, 0.09, 0.012, M.fabricDark, 0.45, y2 + 0.1, D / 2 - T - 0.21);
  cyl(og, 0.006, 0.09, M.black, 0.45, y2, D / 2 - T - 0.17);
  box(og, 0.04, 0.4, 0.26, M.oak, W / 2 - T - 0.025, y2, 0.16);
  for (let k = 0; k < 4; k++) box(og, 0.03, 0.06, 0.24, M.books, W / 2 - T - 0.03, y2 + 0.04 + k * 0.095, 0.16);
  plant(og, 0.12, y2, 0.45, 1.1);

  /* ---------- Dach: gable walls + standing-seam roof ---------- */
  const roofG = new THREE.Group();
  const ry = 2 * (H + S), RH = 0.42, OV = 0.07;
  box(roofG, W, S, D, M.slab, 0, ry, 0);
  const gable = new THREE.Shape();
  gable.moveTo(-D / 2, 0); gable.lineTo(D / 2, 0); gable.lineTo(0, RH); gable.closePath();
  for (const gx of [-W / 2 + T / 2, W / 2 - T / 2]) {
    const geo = new THREE.ExtrudeGeometry(gable, { depth: T, bevelEnabled: false });
    geo.translate(0, 0, -T / 2); geo.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(geo, facade); m.position.set(gx, ry + S, 0); m.castShadow = m.receiveShadow = true; roofG.add(m); skin.push(m);
  }
  const slope = Math.hypot(D / 2 + OV, RH + 0.03), ang = Math.atan2(RH + 0.03, D / 2 + OV);
  for (const side of [-1, 1]) {
    const geo = new THREE.BoxGeometry(W + 2 * OV, 0.025, slope);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1, uv.getY(i));
    const m = new THREE.Mesh(geo, M.roof);
    m.rotation.x = side * ang;
    m.position.set(0, ry + S + RH / 2, side * (D / 2 + OV) / 2);
    m.castShadow = m.receiveShadow = true;
    roofG.add(m);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(W + 2 * OV, 0.02, 0.04), M.frame);
  ridge.position.set(0, ry + S + RH + 0.012, 0); roofG.add(ridge);

  // parts: storeys lift as a whole (labels: 0 Dach, 1 Obergeschoss, 2 Erdgeschoss)
  const part = (o: THREE.Object3D, lift: number, label: number) =>
    parts.push({ mesh: o as unknown as THREE.Mesh, base: o.position.clone(), offset: new THREE.Vector3(0, lift, 0), skin: false, label });
  root.add(eg, og, roofG);
  part(eg, 0, -1); part(og, 0.9, -1); part(roofG, 1.85, -1);
  // label anchors: invisible points at the front-right corner of each storey (children, so they travel with it)
  const anchor = (parent: THREE.Object3D, x: number, y: number, z: number, label: number) => {
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.001, 0.001), M.slab);
    a.visible = false; a.position.set(x, y, z); parent.add(a);
    parts.push({ mesh: a, base: a.position.clone(), offset: new THREE.Vector3(), skin: false, label });
  };
  anchor(eg, W / 2, H * 0.55, D / 2, 2);
  anchor(og, W / 2, y2 + H * 0.55, D / 2, 1);
  anchor(roofG, W / 2 + OV, ry + S + RH * 0.4, 0.15, 0);
  // facade walls switch with the configurator
  skin.forEach((m) => parts.push({ mesh: m, base: m.position.clone(), offset: new THREE.Vector3(), skin: true }));
  // real-size UVs (1 unit ≈ 10 m): boards, bricks, parquet and veneers at their true scale
  const skinSet = new Set(skin);
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !(m.geometry instanceof THREE.BoxGeometry || m.geometry.type === 'RoundedBoxGeometry' || m.geometry.type === 'ExtrudeGeometry')) return;
    const toModel = inv.clone().multiply(m.matrixWorld);
    if (skinSet.has(m)) m.geometry = boxUV(m.geometry, toModel, { grain: 1, tile: 0.12 });
    else if (m.material === M.parquet) m.geometry = boxUV(m.geometry, toModel, { grain: 0, tile: 0.14 });
    else if (m.material === M.oak || m.material === M.walnut) m.geometry = boxUV(m.geometry, toModel, { tile: 0.08 });
  });
  // scale to a table-top model (about 60 cm wide)
  root.scale.setScalar(0.36);
  root.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  return {
    group: root, parts, size,
    setMaterial(key) { const m = makeMaterial(key); skin.forEach((s) => (s.material = m)); },
    setCutaway(on: boolean) { nears.forEach((g) => (g.visible = !on)); cuts.forEach((g) => (g.visible = on)); },
    /** show / hide a level: 0 roof, 1 upper floor, 2 ground floor */
    setLevel(i: number, on: boolean) { const g = [roofG, og, eg][i]; if (g) g.visible = on; },
  };
}
