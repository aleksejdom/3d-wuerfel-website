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
  const knots = [[0.28, 0.32, 0.05], [0.72, 0.7, 0.035]];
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
    ctx.globalAlpha = relief ? 0.5 : 0.18;
    ctx.fillStyle = relief ? '#222' : '#5a3215';
    for (let i = 0; i < 5000; i++) ctx.fillRect(r() * S, r() * S, 2 + r() * 5, 1);
    ctx.globalAlpha = 1;
  };
  return new THREE.MeshStandardMaterial({ map: tex(canvas((c) => grain(c, false))), bumpMap: tex(canvas((c) => grain(c, true)), false), bumpScale: 1.6, roughness: 0.62 });
}

/** Brushed stainless steel with a chamfered border and four countersunk screws. */
function steel() {
  const draw = (relief: boolean) => canvas((ctx) => {
    const r = rng(23);
    ctx.fillStyle = relief ? '#808080' : '#b9bec4';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) {
      const v = Math.floor(150 + r() * 105);
      ctx.fillStyle = relief ? `rgba(${v},${v},${v},.35)` : `rgba(${v},${v + 3},${v + 8},.22)`;
      ctx.fillRect(r() * S - 100, r() * S, 80 + r() * 360, 1);
    }
    // chamfer frame
    const b = S * 0.06;
    ctx.strokeStyle = relief ? '#3a3a3a' : 'rgba(60,66,74,.55)';
    ctx.lineWidth = 6;
    ctx.strokeRect(b, b, S - 2 * b, S - 2 * b);
    // screws
    for (const [x, y] of [[0.13, 0.13], [0.87, 0.13], [0.13, 0.87], [0.87, 0.87]]) {
      const cx = x * S, cy = y * S, R = S * 0.035;
      const g = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
      g.addColorStop(0, relief ? '#bbb' : '#f2f4f6'); g.addColorStop(1, relief ? '#222' : '#6e747c');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = relief ? '#111' : '#3c4148'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(cx - R * 0.6, cy); ctx.lineTo(cx + R * 0.6, cy); ctx.moveTo(cx, cy - R * 0.6); ctx.lineTo(cx, cy + R * 0.6); ctx.stroke();
    }
  });
  const rough = draw(true);
  return new THREE.MeshStandardMaterial({ map: tex(draw(false)), bumpMap: tex(rough, false), bumpScale: 1.2, roughnessMap: tex(rough, false), metalness: 1, roughness: 0.42 });
}

/** Clinical glossy white ceramic with a soft mint band (medicine & dental). */
function ceramic() {
  const draw = (relief: boolean) => canvas((ctx) => {
    const r = rng(31);
    ctx.fillStyle = relief ? '#888' : '#f7f8f6';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 2500; i++) { ctx.fillStyle = relief ? 'rgba(0,0,0,.15)' : 'rgba(120,130,125,.05)'; ctx.fillRect(r() * S, r() * S, 1.5, 1.5); }
    // mint band with a recessed groove on both sides
    const y = S * 0.62, h = S * 0.12;
    ctx.fillStyle = relief ? '#777' : '#8fd0bf';
    ctx.fillRect(0, y, S, h);
    ctx.fillStyle = relief ? '#222' : 'rgba(40,110,95,.35)';
    ctx.fillRect(0, y - 4, S, 4); ctx.fillRect(0, y + h, S, 4);
  });
  return new THREE.MeshPhysicalMaterial({ map: tex(draw(false)), bumpMap: tex(draw(true), false), bumpScale: 1.2, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
}

/** Architectural fair-faced concrete: formwork joints, pores and tie holes. */
function concrete() {
  const draw = (relief: boolean) => canvas((ctx) => {
    const r = rng(41);
    ctx.fillStyle = relief ? '#888' : '#a9a7a2';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 26000; i++) {
      const v = Math.floor(r() * 255);
      ctx.fillStyle = relief ? `rgba(${v},${v},${v},.08)` : `rgba(${v},${v},${v - 4},.06)`;
      ctx.fillRect(r() * S, r() * S, 2 + r() * 4, 2 + r() * 4);
    }
    // soft clouds
    for (let i = 0; i < 18; i++) {
      const g = ctx.createRadialGradient(r() * S, r() * S, 0, r() * S, r() * S, S * (0.15 + r() * 0.25));
      g.addColorStop(0, relief ? 'rgba(90,90,90,.15)' : 'rgba(80,78,74,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    }
    // formwork joint
    ctx.fillStyle = relief ? '#3a3a3a' : 'rgba(70,68,64,.5)';
    ctx.fillRect(0, S / 2 - 2, S, 3);
    // pores
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = relief ? '#222' : 'rgba(50,48,45,.55)';
      ctx.beginPath(); ctx.arc(r() * S, r() * S, 1 + r() * 3.5, 0, Math.PI * 2); ctx.fill();
    }
    // tie holes
    for (const [x, y] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const g = ctx.createRadialGradient(x * S, y * S, 2, x * S, y * S, S * 0.03);
      g.addColorStop(0, relief ? '#111' : '#4a4845'); g.addColorStop(0.7, relief ? '#333' : '#77746f'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x * S, y * S, S * 0.03, 0, Math.PI * 2); ctx.fill();
    }
  });
  return new THREE.MeshStandardMaterial({ map: tex(draw(false)), bumpMap: tex(draw(true), false), bumpScale: 2.2, roughness: 0.92 });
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

/** Glossy red lacquer with an iridescent sheen (creative agencies). */
function lacquer() {
  return new THREE.MeshPhysicalMaterial({
    color: '#e0352a', roughness: 0.18, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.04,
    iridescence: 0.9, iridescenceIOR: 1.35, iridescenceThicknessRange: [180, 520],
  });
}

const builders: Record<string, () => THREE.MeshStandardMaterial> = {
  eiche: oak, stahl: steel, keramik: ceramic, beton: concrete, chrom: tiles, lack: lacquer,
};

export function makeCubeMaterial(key: string): THREE.MeshStandardMaterial {
  if (!cache.has(key)) cache.set(key, (builders[key] ?? (() => makeMaterial(key)))());
  return cache.get(key)!;
}
