import * as THREE from 'three';
import { makeMaterial } from './materials';

/**
 * Surfaces for the cubes of the start scene – one recognisable material per branch.
 * Every texture is drawn once on a canvas (colour + a grey relief map used as bump map).
 */
const cache = new Map<string, THREE.MeshStandardMaterial>();
const S = 1024;

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}
/** Smooth value noise with several octaves (0..1), seamless enough for a cube face. */
function fbm(n: number, seed: number, octaves = 5, base = 4) {
  const r = rng(seed);
  const out = new Float32Array(n * n);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const g = base * 2 ** o;
    const grid = Array.from({ length: (g + 1) * (g + 1) }, () => r());
    const at = (x: number, y: number) => grid[y * (g + 1) + x];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * g, fy = (y / n) * g;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      out[y * n + x] += (a + (b - a) * sy) * amp;
    }
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** Paint a noise field into a canvas, mapping 0..1 to two colours. */
function noiseCanvas(field: Float32Array, n: number, c0: [number, number, number], c1: [number, number, number], contrast = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  for (let i = 0; i < field.length; i++) {
    const t = Math.min(1, Math.max(0, (field[i] - 0.5) * contrast + 0.5));
    img.data[i * 4] = c0[0] + (c1[0] - c0[0]) * t;
    img.data[i * 4 + 1] = c0[1] + (c1[1] - c0[1]) * t;
    img.data[i * 4 + 2] = c0[2] + (c1[2] - c0[2]) * t;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function canvas(draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  draw(c.getContext('2d')!);
  return c;
}
function tex(c: HTMLCanvasElement, color = true) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Solid oak: flowing grain, a couple of knots, darker pores. */
function oak() {
  const r = rng(7);
  const knots: number[][] = [];
  const grain = (ctx: CanvasRenderingContext2D, relief: boolean) => {
    ctx.fillStyle = relief ? '#888' : '#cf9f66';
    ctx.fillRect(0, 0, S, S);
    if (!relief) {
      const g = ctx.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, 'rgba(255,230,190,.25)'); g.addColorStop(1, 'rgba(120,70,30,.18)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    }
    const rr = rng(11);
    for (let i = 0; i < 170; i++) {
      const y0 = rr() * S, amp = 4 + rr() * 16, f = 0.003 + rr() * 0.006, ph = rr() * 6;
      ctx.beginPath();
      for (let x = 0; x <= S; x += 6) {
        let y = y0 + Math.sin(x * f + ph) * amp;
        for (const [kx, ky, kr] of knots) {
          const dx = x - kx * S, dy = y - ky * S, d = Math.hypot(dx, dy), R = kr * S * 3;
          if (d < R) y += (dy >= 0 ? 1 : -1) * (R - d) * 0.35;
        }
        x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = relief ? '#444' : '#7a4a22';
      ctx.globalAlpha = 0.06 + rr() * 0.2;
      ctx.lineWidth = 0.8 + rr() * 2.6;
      ctx.stroke();
    }
    for (const [kx, ky, kr] of knots) {
      for (let k = 6; k > 0; k--) {
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = relief ? '#333' : '#6b3e1c';
        ctx.beginPath(); ctx.ellipse(kx * S, ky * S, kr * S * k / 5, kr * S * k / 9, 0.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    // pores
    ctx.globalAlpha = relief ? 0.35 : 0.08;
    ctx.fillStyle = relief ? '#222' : '#5a3215';
    for (let i = 0; i < 4000; i++) ctx.fillRect(r() * S, r() * S, 6 + r() * 14, 1);
    ctx.globalAlpha = 1;
  };
  return new THREE.MeshStandardMaterial({ map: tex(canvas((c) => grain(c, false))), bumpMap: tex(canvas((c) => grain(c, true)), false), bumpScale: 1.6, roughness: 0.62 });
}

/** Brushed stainless steel: fine directional streaks, anisotropic reflections, no decoration. */
function steel() {
  const n = 1024;
  const streaks = (relief: boolean) => canvas((ctx) => {
    const r = rng(23);
    ctx.fillStyle = relief ? '#7a7a7a' : '#c8ccd1';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 26000; i++) {
      const v = Math.floor(120 + r() * 135);
      ctx.fillStyle = relief ? `rgba(${v},${v},${v},.18)` : `rgba(${v},${v + 2},${v + 6},.10)`;
      ctx.fillRect(r() * S - 200, r() * S, 120 + r() * 700, r() < 0.15 ? 2 : 1);
    }
  });
  const soft = noiseCanvas(fbm(256, 29, 4, 3), 256, [255, 255, 255], [205, 208, 212], 1.6);
  const map = canvas((ctx) => { ctx.drawImage(streaks(false), 0, 0); ctx.globalAlpha = 0.35; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(soft, 0, 0, S, S); });
  void n;
  const rough = tex(streaks(true), false);
  return new THREE.MeshPhysicalMaterial({
    map: tex(map), roughnessMap: rough, bumpMap: rough, bumpScale: 0.25,
    metalness: 1, roughness: 0.38, anisotropy: 0.85, anisotropyRotation: 0, clearcoat: 0.15, clearcoatRoughness: 0.4,
  });
}

/** Clinical white ceramic: deep glossy glaze with a barely visible cloudiness. */
function ceramic() {
  const f = fbm(512, 31, 5, 3);
  const map = noiseCanvas(f, 512, [236, 240, 238], [250, 251, 250], 1.4);
  return new THREE.MeshPhysicalMaterial({
    map: tex(map), roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, sheen: 0.4, sheenColor: new THREE.Color('#e8fff7'),
    sheenRoughness: 0.6, ior: 1.5, specularIntensity: 0.9,
  });
}

/** Light architectural concrete: soft clouds, fine sand grain and a few pores. */
function concrete() {
  const n = 1024;
  const clouds = fbm(256, 41, 5, 3);
  const grain = fbm(512, 43, 3, 48);
  const pores = (relief: boolean) => canvas((ctx) => {
    const r = rng(47);
    ctx.drawImage(noiseCanvas(clouds, 256, relief ? [100, 100, 100] : [146, 142, 136], relief ? [160, 160, 160] : [192, 188, 182], 2.2), 0, 0, S, S);
    ctx.globalAlpha = relief ? 0.55 : 0.35;
    ctx.globalCompositeOperation = relief ? 'source-over' : 'multiply';
    ctx.drawImage(noiseCanvas(grain, 512, [150, 150, 150], [255, 255, 255], 2.2), 0, 0, S, S);
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 180; i++) {
      const x = r() * S, y = r() * S, rad = 1.2 + r() * r() * 5;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, relief ? 'rgba(10,10,10,1)' : 'rgba(55,52,48,.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
  });
  void n;
  return new THREE.MeshStandardMaterial({ map: tex(pores(false)), bumpMap: tex(pores(true), false), bumpScale: 1.4, roughness: 0.88 });
}

/** Glazed white bathroom tiles with grey grout. */
function tiles() {
  const n = 4, grout = 10;
  const draw = (relief: boolean) => canvas((ctx) => {
    const r = rng(53);
    ctx.fillStyle = relief ? '#222' : '#7d878e';
    ctx.fillRect(0, 0, S, S);
    const t = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = i * t + grout / 2, y = j * t + grout / 2, w = t - grout;
      if (relief) { ctx.fillStyle = '#9a9a9a'; ctx.fillRect(x, y, w, w); continue; }
      const k = Math.floor(r() * 10);
      const g = ctx.createLinearGradient(x, y, x + w, y + w);
      g.addColorStop(0, `rgb(${214 + k},${226 + k},${232 + k})`); g.addColorStop(1, `rgb(${190 + k},${204 + k},${213 + k})`);
      ctx.fillStyle = g; ctx.fillRect(x, y, w, w);
    }
  });
  return new THREE.MeshPhysicalMaterial({ map: tex(draw(false)), bumpMap: tex(draw(true), false), bumpScale: 2.5, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 });
}

/** Glossy lacquer for agencies: signal red plus a deep navy as second colour. */
function lacquer(color: string, seed: number) {
  const f = fbm(256, seed, 4, 3);
  const c = new THREE.Color(color);
  const lo = c.clone().multiplyScalar(0.92), hi = c.clone().lerp(new THREE.Color('#ffffff'), 0.04);
  const to = (x: THREE.Color) => [x.r * 255, x.g * 255, x.b * 255].map((v) => Math.round(Math.pow(v / 255, 1 / 2.2) * 255)) as [number, number, number];
  return new THREE.MeshPhysicalMaterial({ map: tex(noiseCanvas(f, 256, to(lo), to(hi), 0.25)), roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.5 });
}

const builders: Record<string, () => THREE.MeshStandardMaterial> = {
  eiche: oak, stahl: steel, keramik: ceramic, beton: concrete, chrom: tiles,
  lack: () => lacquer('#d83a26', 61), 'lack-2': () => lacquer('#1d2a5e', 67),
};

/** Some branches mix two finishes (e.g. agencies: red and navy) – every n-th plain cube gets the second one. */
export const SECOND_FINISH: Record<string, { key: string; every: number }> = { lack: { key: 'lack-2', every: 3 } };

/** Colour of the hole light and of the glowing edges, per branch material: [glow, rim]. */
export const GLOW_COLORS: Record<string, [string, string]> = {
  eiche: ['#ffb15a', '#f29a45'], stahl: ['#7fbcff', '#5aa6f5'], keramik: ['#4fe0b6', '#2fcf9f'],
  beton: ['#ffc47a', '#f2a650'], chrom: ['#62b8ff', '#3f9ff0'], lack: ['#ff9a6a', '#ff7f4f'],
};

export function makeCubeMaterial(key: string): THREE.MeshStandardMaterial {
  if (!cache.has(key)) cache.set(key, (builders[key] ?? (() => makeMaterial(key)))());
  return cache.get(key)!;
}
