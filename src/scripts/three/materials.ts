import * as THREE from 'three';
import { brickTex, photoConcrete, photoWood, plankTex, speckleMap } from './pbr';

const texCache = new Map<string, THREE.Texture>();

function canvasTex(key: string, draw: (ctx: CanvasRenderingContext2D, s: number) => void, size = 512) {
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

/** Seeded pseudo random so textures look the same on every visit. */
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function wood(key: string, base: string, line: string, seed: number) {
  return canvasTex(key, (ctx, s) => {
    const r = rng(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 140; i++) {
      const y = r() * s;
      const amp = 2 + r() * 10;
      const freq = 0.004 + r() * 0.01;
      ctx.strokeStyle = line;
      ctx.globalAlpha = 0.05 + r() * 0.18;
      ctx.lineWidth = 0.6 + r() * 2.4;
      ctx.beginPath();
      for (let x = 0; x <= s; x += 8) ctx.lineTo(x, y + Math.sin(x * freq + i) * amp);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

function noise(key: string, base: string, dot: string, seed: number, count = 9000, brushed = false) {
  return canvasTex(key, (ctx, s) => {
    const r = rng(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = dot;
    for (let i = 0; i < count; i++) {
      ctx.globalAlpha = r() * 0.25;
      if (brushed) ctx.fillRect(r() * s, r() * s, 20 + r() * 120, 1);
      else ctx.fillRect(r() * s, r() * s, 1 + r() * 2.5, 1 + r() * 2.5);
    }
    ctx.globalAlpha = 1;
  });
}

export type MaterialKey =
  | 'eiche' | 'nussbaum' | 'esche' | 'lackweiss'
  | 'stahl' | 'pulver' | 'eloxal' | 'zink'
  | 'keramik' | 'mint' | 'anthrazit' | 'sand'
  | 'beton' | 'putz' | 'holz' | 'klinker'
  | 'chrom' | 'schwarzmatt' | 'messing' | 'edelstahl'
  | 'lack' | 'navy' | 'creme' | 'schwarz'
  | 'salbei' | 'terracotta'
  | 'neutral';

export function makeMaterial(key: string): THREE.MeshStandardMaterial {
  switch (key as MaterialKey) {
    // photographed veneers (oiled), facade wood as vertical board cladding
    case 'eiche': return photoWood('eiche', '#e6cfac');
    case 'nussbaum': return photoWood('nussbaum');
    case 'esche': return photoWood('esche', '#f3ebdf');
    case 'holz': { const m = plankTex('eiche', 'cladding'); return new THREE.MeshPhysicalMaterial({ map: m, bumpMap: m, bumpScale: 0.6, color: '#c9ab86', roughness: 0.7, sheen: 0.2 }); }
    case 'lackweiss': return new THREE.MeshPhysicalMaterial({ color: '#f4f2ee', roughness: 0.35, clearcoat: 0.6 });
    case 'stahl': case 'edelstahl':
      return new THREE.MeshStandardMaterial({ color: '#c9cdd1', metalness: 1, roughness: 0.32, roughnessMap: noise('brushed', '#808080', '#ffffff', 5, 4000, true) });
    case 'pulver': return new THREE.MeshStandardMaterial({ color: '#2f4b5e', roughness: 0.7 });
    case 'eloxal': return new THREE.MeshStandardMaterial({ color: '#7d8fa3', metalness: 0.9, roughness: 0.45 });
    case 'zink': return new THREE.MeshStandardMaterial({ color: '#a9b0b3', metalness: 0.8, roughness: 0.55, map: noise('zink', '#a9b0b3', '#e8ecee', 9, 6000) });
    case 'keramik': return new THREE.MeshPhysicalMaterial({ color: '#fbfbf8', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1 });
    case 'mint': return new THREE.MeshStandardMaterial({ color: '#8fc9b8', roughness: 0.75 });
    case 'salbei': return new THREE.MeshPhysicalMaterial({ color: '#9aab94', roughness: 0.55, clearcoat: 0.3 });
    case 'terracotta': return new THREE.MeshPhysicalMaterial({ color: '#b8664a', roughness: 0.6, clearcoat: 0.2 });
    case 'anthrazit': return new THREE.MeshStandardMaterial({ color: '#3a3d40', roughness: 0.75 });
    case 'sand': return new THREE.MeshStandardMaterial({ color: '#d9c7a7', roughness: 0.8 });
    case 'beton': return photoConcrete('#c4bfb8');
    case 'putz': { const b = speckleMap('putz', 1.4); return new THREE.MeshStandardMaterial({ color: '#efebe4', roughness: 0.95, bumpMap: b, bumpScale: 0.8 }); }
    case 'klinker': { const b = brickTex(); b.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: b, bumpMap: b, bumpScale: 1.2, roughness: 0.92 }); }
    case 'chrom': return new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.04 });
    case 'schwarzmatt': return new THREE.MeshStandardMaterial({ color: '#1c1c1e', metalness: 0.4, roughness: 0.6 });
    case 'messing': return new THREE.MeshStandardMaterial({ color: '#c9a45c', metalness: 1, roughness: 0.3 });
    case 'lack': return new THREE.MeshPhysicalMaterial({ color: '#d8352a', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
    case 'navy': return new THREE.MeshPhysicalMaterial({ color: '#1c2e4a', roughness: 0.25, clearcoat: 1 });
    case 'creme': return new THREE.MeshPhysicalMaterial({ color: '#efe6d2', roughness: 0.3, clearcoat: 0.8 });
    case 'schwarz': return new THREE.MeshPhysicalMaterial({ color: '#111111', roughness: 0.2, clearcoat: 1 });
    default: return new THREE.MeshStandardMaterial({ color: '#f2f0ec', roughness: 0.85 });
  }
}

/** Material keys behind the four konfigurator options of each branch. */
export const OPTION_MATERIALS: Record<string, string[]> = {
  schreiner: ['eiche', 'nussbaum', 'esche', 'lackweiss'],
  metall: ['stahl', 'pulver', 'eloxal', 'zink'],
  medizin: ['mint', 'anthrazit', 'sand', 'keramik'],
  architektur: ['putz', 'holz', 'klinker', 'beton'],
  sanitaer: ['chrom', 'schwarzmatt', 'messing', 'edelstahl'],
  agenturen: ['lack', 'navy', 'creme', 'schwarz'],
};

/** CSS swatch for UI chips (approximates the 3D material). */
export const SWATCH: Record<string, string> = {
  eiche: 'linear-gradient(135deg,#dcb88e,#b07f48)',
  stahl: 'linear-gradient(135deg,#eef0f1,#9aa1a6 55%,#d4d8db)',
  keramik: 'linear-gradient(135deg,#ffffff,#e4e3de)',
  beton: 'linear-gradient(135deg,#bdbab4,#8c8983)',
  chrom: 'linear-gradient(135deg,#f5f7f8,#7b838a 50%,#eef0f2)',
  lack: 'linear-gradient(135deg,#e8574a,#a8261f)',
};
