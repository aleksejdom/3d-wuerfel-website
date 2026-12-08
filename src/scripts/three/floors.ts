import * as THREE from 'three';

/**
 * Floor surfaces for the start page game, one per branch. Drawn as greyscale detail
 * (light = 1) so the material colour can tint them to the page background; the
 * pattern repeats every TILE world units.
 */
export const FLOOR_TILE = 6;
const cache = new Map<string, THREE.CanvasTexture>();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function canvas(draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  draw(g, 1024);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.repeat.set(80 / FLOOR_TILE, 80 / FLOOR_TILE);
  return t;
}
const grain = (g: CanvasRenderingContext2D, s: number, n: number, a: number, size = 2) => {
  for (let i = 0; i < n; i++) { const v = Math.random() > 0.5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${Math.random() * a})`; g.fillRect(Math.random() * s, Math.random() * s, size, size); }
};

const DRAW: Record<string, (g: CanvasRenderingContext2D, s: number) => void> = {
  // Schreiner: oiled oak planks, staggered joints, grain lines
  schreiner: (g, s) => {
    const rows = 8, h = s / rows;
    for (let r = 0; r < rows; r++) {
      let x = -((r * 397) % 600);
      while (x < s) {
        const w = rnd(380, 620), tone = rnd(200, 236);
        g.fillStyle = `rgb(${tone},${tone - 4},${tone - 10})`; g.fillRect(x, r * h, w, h);
        for (let k = 0; k < 14; k++) {
          g.strokeStyle = `rgba(90,60,30,${rnd(0.04, 0.12)})`; g.lineWidth = rnd(1, 2.4); g.beginPath();
          const y = r * h + rnd(4, h - 4); g.moveTo(x, y);
          for (let xx = x; xx <= x + w; xx += 40) g.lineTo(xx, y + Math.sin(xx * 0.01 + k) * 3);
          g.stroke();
        }
        g.fillStyle = 'rgba(40,25,10,.35)'; g.fillRect(x, r * h, 2, h);
        x += w;
      }
      g.fillStyle = 'rgba(40,25,10,.4)'; g.fillRect(0, r * h, s, 2);
    }
  },
  // Metall: steel diamond tread plate
  metall: (g, s) => {
    g.fillStyle = 'rgb(150,154,160)'; g.fillRect(0, 0, s, s);
    grain(g, s, 30000, 0.12, 2);
    const step = 64;
    for (let y = 0; y < s; y += step) for (let x = 0; x < s; x += step) {
      const o = ((y / step) % 2) * step / 2;
      for (const [dx, dy, rot] of [[16, 16, 0.785], [48, 48, -0.785]] as const) {
        g.save(); g.translate(x + dx + o, y + dy); g.rotate(rot);
        g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(-14, -3, 28, 3);
        g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(-14, 0, 28, 3);
        g.restore();
      }
    }
  },
  // Medizin: light terrazzo with fine chips
  medizin: (g, s) => {
    g.fillStyle = 'rgb(236,240,238)'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const v = rnd(130, 210), mint = Math.random() < 0.3; g.fillStyle = mint ? `rgba(120,200,170,${rnd(0.4, 0.8)})` : `rgba(${v},${v + 4},${v + 2},${rnd(0.35, 0.8)})`;
      g.beginPath(); const x = Math.random() * s, y = Math.random() * s, r = rnd(1.5, 6);
      g.moveTo(x + r, y); for (let a = 1; a <= 5; a++) g.lineTo(x + Math.cos(a * 1.26) * r * rnd(0.6, 1.2), y + Math.sin(a * 1.26) * r * rnd(0.6, 1.2)); g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, s, 2); g.fillRect(0, 0, 2, s);
  },
  // Architektur: large polished concrete slabs with joints
  architektur: (g, s) => {
    g.fillStyle = 'rgb(176,172,166)'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) { const r = rnd(40, 180); const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); const v = Math.random() > 0.5 ? 255 : 0; gr.addColorStop(0, `rgba(${v},${v},${v},${rnd(0.03, 0.08)})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.translate(Math.random() * s, Math.random() * s); g.fillStyle = gr; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); }
    grain(g, s, 40000, 0.1, 2);
    g.fillStyle = 'rgba(0,0,0,.35)';
    for (const p of [0, s / 2]) { g.fillRect(0, p, s, 3); g.fillRect(p, 0, 3, s); }
  },
  // Sanitär: large-format tiles with grout lines
  sanitaer: (g, s) => {
    const n = 4, t = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = rnd(206, 222); g.fillStyle = `rgb(${v},${v + 4},${v + 8})`; g.fillRect(x * t, y * t, t, t); }
    grain(g, s, 20000, 0.06, 2);
    g.fillStyle = 'rgba(80,90,100,.45)';
    for (let i = 0; i <= n; i++) { g.fillRect(i * t - 3, 0, 6, s); g.fillRect(0, i * t - 3, s, 6); }
  },
  // Agenturen: asphalt with aggregate and a painted marking
  agenturen: (g, s) => {
    g.fillStyle = 'rgb(92,92,96)'; g.fillRect(0, 0, s, s);
    grain(g, s, 120000, 0.35, 3);
    grain(g, s, 6000, 0.5, 5);
    g.fillStyle = 'rgba(255,255,255,.55)';
    for (let x = 40; x < s; x += 256) g.fillRect(x, s / 2 - 8, 150, 16);
  },
};

export function floorTexture(slug: string) {
  const key = DRAW[slug] ? slug : 'architektur';
  let t = cache.get(key);
  if (!t) { t = canvas(DRAW[key]); cache.set(key, t); }
  return t;
}
