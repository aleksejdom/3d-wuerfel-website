import * as THREE from 'three';

/** Tile shapes and colours of the shower configurator (Sanitär & Bad). */
export const TILE_PATTERNS = {
  gross: { label: 'Großformat', size: 1.2 },   // 60 × 120 cm, metres covered by one texture
  metro: { label: 'Metro', size: 0.6 },        // 7,5 × 15 cm, brick bond
  fisch: { label: 'Fischgrät', size: 0.9 },   // herringbone
  hexagon: { label: 'Hexagon', size: 0.5 },
  mosaik: { label: 'Mosaik', size: 0.3 },      // 2,5 cm squares
} as const;
export type TilePattern = keyof typeof TILE_PATTERNS;

export const TILE_COLORS = {
  weiss: { label: 'Weiß', hex: '#f3f3f0', grout: '#cfcdc7' },
  sand: { label: 'Sand', hex: '#d8c9b2', grout: '#b3a389' },
  salbei: { label: 'Salbei', hex: '#a9b8a3', grout: '#d6d9d0' },
  navy: { label: 'Navy', hex: '#1f3157', grout: '#c9ccd2' },
  anthrazit: { label: 'Anthrazit', hex: '#45484d', grout: '#2f3135' },
  terrakotta: { label: 'Terrakotta', hex: '#c0714f', grout: '#e3d6c8' },
} as const;
export type TileColor = keyof typeof TILE_COLORS;

const N = 1024;
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Draws every shape at its own position and wrapped copies, so the texture tiles seamlessly. */
function wrapped(ctx: CanvasRenderingContext2D, draw: (dx: number, dy: number) => void) {
  for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) draw(dx, dy);
}

type Shape = (ctx: CanvasRenderingContext2D) => void;

/** Builds the list of tile shapes (closed paths) for one pattern, in canvas pixels. */
function shapes(pattern: TilePattern): Shape[] {
  const out: Shape[] = [];
  const rect = (x: number, y: number, w: number, h: number, r = 3) => out.push((c) => { c.beginPath(); c.roundRect(x, y, w, h, r); });
  const g = 6; // grout width in px
  if (pattern === 'gross') {
    const w = N / 2, h = N;
    for (let i = 0; i < 2; i++) rect(i * w + g / 2, g / 2, w - g, h - g, 2);
  } else if (pattern === 'metro') {
    const cols = 4, rows = 16, w = N / cols, h = N / rows;
    for (let r = 0; r < rows; r++) for (let i = -1; i < cols; i++) rect(i * w + (r % 2 ? w / 2 : 0) + g / 2, r * h + g / 2, w - g, h - g, 6);
  } else if (pattern === 'mosaik') {
    const n = 12, s = N / n;
    for (let r = 0; r < n; r++) for (let i = 0; i < n; i++) rect(i * s + g / 2, r * s + g / 2, s - g, s - g, 4);
  } else if (pattern === 'fisch') {
    // herringbone from 2:1 planks: a horizontal and a vertical plank per diagonal step, strips every 4 units
    const u = N / 8;
    for (let k = -3; k < 4; k++) for (let i = -4; i < 12; i++) {
      const x = (i + 4 * k) * u, y = i * u;
      rect(x + g / 2, y + g / 2, 2 * u - g, u - g, 3);
      rect(x + g / 2, y + u + g / 2, u - g, 2 * u - g, 3);
    }
  } else if (pattern === 'hexagon') {
    // pointy-top hexagons, slightly scaled on y so the pattern repeats exactly over the texture
    const cols = 6, R = N / cols / Math.sqrt(3), w = Math.sqrt(3) * R;
    const rows = Math.round(N / (1.5 * R) / 2) * 2, sy = N / (rows * 1.5 * R);
    for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
      const cx = i * w + (r % 2 ? w / 2 : 0), cy = r * 1.5 * R * sy;
      out.push((c) => {
        c.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 6 + (k * Math.PI) / 3, rr = R - g * 0.7;
          c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * sy);
        }
        c.closePath();
      });
    }
  }
  return out;
}

function canvas() {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  return c;
}

const cache = new Map<string, THREE.MeshPhysicalMaterial>();

/** Glazed tile material for a pattern + colour: colour map with per-tile variation, grout in the roughness and bump maps. */
export function tileMaterial(pattern: TilePattern, color: TileColor) {
  const key = `${pattern}:${color}`;
  if (cache.has(key)) return cache.get(key)!;
  const col = TILE_COLORS[color];
  const list = shapes(pattern);
  const r = rng(7);
  const base = new THREE.Color(col.hex);

  const map = canvas(), mc = map.getContext('2d')!;
  mc.fillStyle = col.grout; mc.fillRect(0, 0, N, N);
  const rough = canvas(), rc = rough.getContext('2d')!;
  rc.fillStyle = '#e6e6e6'; rc.fillRect(0, 0, N, N);       // grout: rough
  const bump = canvas(), bc = bump.getContext('2d')!;
  bc.fillStyle = '#000'; bc.fillRect(0, 0, N, N);           // grout: recessed

  list.forEach((shape) => {
    const v = (r() - 0.5) * 0.09, c = base.clone().offsetHSL(0, 0, v);
    const fill = `#${c.getHexString()}`;
    wrapped(mc, (dx, dy) => { mc.save(); mc.translate(dx, dy); shape(mc); mc.fillStyle = fill; mc.fill(); mc.restore(); });
    wrapped(rc, (dx, dy) => { rc.save(); rc.translate(dx, dy); shape(rc); rc.fillStyle = '#2a2a2a'; rc.fill(); rc.restore(); });
    wrapped(bc, (dx, dy) => { bc.save(); bc.translate(dx, dy); shape(bc); bc.fillStyle = '#fff'; bc.fill(); bc.restore(); });
  });
  // a soft glaze cloud over everything
  mc.globalAlpha = 0.018;
  for (let i = 0; i < 260; i++) {
    mc.fillStyle = r() > 0.5 ? '#ffffff' : '#000000';
    mc.beginPath(); mc.arc(r() * N, r() * N, 6 + r() * 26, 0, Math.PI * 2); mc.fill();
  }
  mc.globalAlpha = 1;

  // geometry UVs are in metres, so one texture covers `size` metres
  const rep = 1 / TILE_PATTERNS[pattern].size;
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep, rep);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const m = new THREE.MeshPhysicalMaterial({
    map: tex(map, true), roughnessMap: tex(rough, false), bumpMap: tex(bump, false), bumpScale: 1.2,
    roughness: 1, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.12,
  });
  m.userData.size = TILE_PATTERNS[pattern].size;
  cache.set(key, m);
  return m;
}

/* ------------------------------------------------------------------ */
/* Tile looks (one choice = format + material + surface)               */
/* ------------------------------------------------------------------ */

type Rect = { x: number; y: number; w: number; h: number };
type Painter = (m: CanvasRenderingContext2D, b: CanvasRenderingContext2D, t: Rect, r: () => number) => void;

const grid = (cols: number, rows: number): Rect[] => {
  const out: Rect[] = [], w = N / cols, h = N / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push({ x: i * w, y: j * h, w, h });
  return out;
};

const hsl = (h: number, s: number, l: number) => `hsl(${h} ${s}% ${l}%)`;

const paint: Record<string, Painter> = {
  // honed travertine: warm sand base, horizontal bands, open pores
  travertin(m, b, t, r) {
    const l0 = 76 + (r() - 0.5) * 6;
    m.fillStyle = hsl(36, 34, l0); m.fillRect(t.x, t.y, t.w, t.h);
    for (let k = 0; k < 26; k++) {
      const y = t.y + r() * t.h, th = 2 + r() * 10;
      m.fillStyle = hsl(34 + r() * 6, 30 + r() * 12, l0 + (r() - 0.5) * 12);
      m.globalAlpha = 0.35 + r() * 0.35;
      m.beginPath(); m.moveTo(t.x, y);
      for (let x = 0; x <= t.w; x += t.w / 12) m.lineTo(t.x + x, y + Math.sin(x * 0.02 + k) * 6 + (r() - 0.5) * 3);
      m.lineTo(t.x + t.w, y + th); m.lineTo(t.x, y + th); m.closePath(); m.fill();
    }
    m.globalAlpha = 1;
    for (let k = 0; k < 140; k++) {
      const x = t.x + r() * t.w, y = t.y + r() * t.h, rx = 1 + r() * 5, ry = 0.6 + r() * 1.6;
      m.fillStyle = hsl(32, 28, 52 + r() * 10); m.beginPath(); m.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); m.fill();
      b.fillStyle = '#9a9a9a'; b.beginPath(); b.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); b.fill();
    }
  },
  // glazed handmade look: strong tone variation, darker pooled edges, wobbly surface
  glasiert(m, b, t, r) {
    const l = 25 + (r() - 0.5) * 10, s = 24 + r() * 12, h = 88 + (r() - 0.5) * 14;
    const g = m.createRadialGradient(t.x + t.w * (0.3 + r() * 0.4), t.y + t.h * (0.3 + r() * 0.4), 4, t.x + t.w / 2, t.y + t.h / 2, Math.max(t.w, t.h) * 0.75);
    g.addColorStop(0, hsl(h, s, l + 8)); g.addColorStop(0.7, hsl(h, s, l)); g.addColorStop(1, hsl(h, s + 6, l - 9));
    m.fillStyle = g; m.fillRect(t.x, t.y, t.w, t.h);
    for (let k = 0; k < 8; k++) {
      b.globalAlpha = 0.12; b.fillStyle = r() > 0.5 ? '#ffffff' : '#bdbdbd';
      b.beginPath(); b.ellipse(t.x + r() * t.w, t.y + r() * t.h, 6 + r() * t.w * 0.4, 6 + r() * t.h * 0.2, r() * 3, 0, Math.PI * 2); b.fill();
    }
    b.globalAlpha = 1;
  },
  // fluted relief ceramic in cream: vertical grooves
  relief(m, b, t, r) {
    const l = 88 + (r() - 0.5) * 3;
    m.fillStyle = hsl(40, 38, l); m.fillRect(t.x, t.y, t.w, t.h);
    const n = 6, step = t.w / n;
    for (let k = 0; k < n; k++) {
      const gx = b.createLinearGradient(t.x + k * step, 0, t.x + (k + 1) * step, 0);
      gx.addColorStop(0, '#5a5a5a'); gx.addColorStop(0.5, '#ffffff'); gx.addColorStop(1, '#5a5a5a');
      b.fillStyle = gx; b.fillRect(t.x + k * step, t.y, step, t.h);
      const gm = m.createLinearGradient(t.x + k * step, 0, t.x + (k + 1) * step, 0);
      gm.addColorStop(0, hsl(40, 30, l - 9)); gm.addColorStop(0.5, hsl(40, 40, l + 3)); gm.addColorStop(1, hsl(40, 30, l - 9));
      m.fillStyle = gm; m.fillRect(t.x + k * step, t.y, step, t.h);
    }
  },
  // matte terracotta: warm, mottled, slightly uneven
  terrakotta(m, b, t, r) {
    const h = 16 + (r() - 0.5) * 8, s = 52 + (r() - 0.5) * 12, l = 47 + (r() - 0.5) * 10;
    m.fillStyle = hsl(h, s, l); m.fillRect(t.x, t.y, t.w, t.h);
    for (let k = 0; k < 40; k++) {
      m.globalAlpha = 0.12 + r() * 0.15; m.fillStyle = hsl(h + (r() - 0.5) * 10, s, l + (r() - 0.5) * 18);
      m.beginPath(); m.arc(t.x + r() * t.w, t.y + r() * t.h, 4 + r() * 26, 0, Math.PI * 2); m.fill();
    }
    m.globalAlpha = 1;
    for (let k = 0; k < 60; k++) { b.fillStyle = '#c8c8c8'; b.fillRect(t.x + r() * t.w, t.y + r() * t.h, 1 + r() * 2, 1 + r() * 2); }
  },
  // fine terrazzo in cream: small chips of marble and stone
  terrazzo(m, b, t, r) {
    m.fillStyle = hsl(42, 40, 88); m.fillRect(t.x, t.y, t.w, t.h);
    const chips = ['#b9b2a6', '#8d8780', '#d8c2a6', '#c8836a', '#f6f2ea', '#5e5b57', '#e1d6c5'];
    for (let k = 0; k < 1300; k++) {
      const x = t.x + r() * t.w, y = t.y + r() * t.h, s = 1.2 + r() * r() * 9;
      m.fillStyle = chips[Math.floor(r() * chips.length)];
      m.beginPath();
      const sides = 4 + Math.floor(r() * 3), a0 = r() * 6;
      for (let q = 0; q < sides; q++) { const a = a0 + (q / sides) * Math.PI * 2, rr = s * (0.6 + r() * 0.5); m.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      m.closePath(); m.fill();
    }
  },
};

export const TILE_LOOKS = {
  travertin: { label: 'Travertinoptik in Sand', size: 1.2, layout: () => grid(2, 1), surface: 'travertin', grout: '#d8cdbd', rough: 0.5, coat: 0.1, swatch: 'linear-gradient(160deg,#e3d3b8 0 30%,#cdb894 30% 36%,#e6d8bf 36% 70%,#d4c09f 70% 74%,#e2d2b6 74%)' },
  glasiert: { label: 'Glasierte Fliese in Moosgrün', size: 0.6, layout: () => grid(8, 2), surface: 'glasiert', grout: '#d9d6cc', rough: 0.12, coat: 1, swatch: 'radial-gradient(circle at 35% 30%,#7c9353,#4b6232 70%,#3c4f27)' },
  relief: { label: 'Gerillte Reliefkeramik in Creme', size: 0.6, layout: () => grid(6, 2), surface: 'relief', grout: '#e2dccf', rough: 0.45, coat: 0.3, swatch: 'repeating-linear-gradient(90deg,#efe5d2 0 4px,#d9cdb6 4px 6px,#f3ead9 6px 9px)' },
  terrakotta: { label: 'Matte Terrakotta', size: 0.6, layout: () => grid(3, 3), surface: 'terrakotta', grout: '#d9cbb9', rough: 0.88, coat: 0, swatch: 'radial-gradient(circle at 40% 35%,#c97a55,#a95735 75%)' },
  terrazzo: { label: 'Feiner Terrazzo in Creme', size: 1.2, layout: () => grid(2, 2), surface: 'terrazzo', grout: '#e7dfd0', rough: 0.4, coat: 0.2, swatch: 'radial-gradient(circle at 20% 30%,#8d8780 0 2px,transparent 3px),radial-gradient(circle at 70% 60%,#c8836a 0 2px,transparent 3px),radial-gradient(circle at 45% 75%,#5e5b57 0 1.5px,transparent 2.5px),radial-gradient(circle at 80% 20%,#b9b2a6 0 2px,transparent 3px),#f0e6d4' },
} as const;
export type TileLook = keyof typeof TILE_LOOKS;

const lookCache = new Map<string, THREE.MeshPhysicalMaterial>();

/** Material for one tile look: painted colour, grout + surface relief in the bump map, look-specific gloss. */
export function lookMaterial(look: TileLook) {
  if (lookCache.has(look)) return lookCache.get(look)!;
  const L = TILE_LOOKS[look];
  const r = rng(11);
  const map = canvas(), mc = map.getContext('2d')!;
  const bump = canvas(), bc = bump.getContext('2d')!;
  const rough = canvas(), rc = rough.getContext('2d')!;
  mc.fillStyle = L.grout; mc.fillRect(0, 0, N, N);
  bc.fillStyle = '#000'; bc.fillRect(0, 0, N, N);
  rc.fillStyle = '#ededed'; rc.fillRect(0, 0, N, N);
  const g = 6;
  const v = Math.round(L.rough * 255);
  L.layout().forEach((cell) => {
    const t = { x: cell.x + g / 2, y: cell.y + g / 2, w: cell.w - g, h: cell.h - g };
    for (const c of [mc, bc, rc]) { c.save(); c.beginPath(); c.roundRect(t.x, t.y, t.w, t.h, 4); c.clip(); }
    bc.fillStyle = '#d8d8d8'; bc.fillRect(t.x, t.y, t.w, t.h);
    rc.fillStyle = `rgb(${v},${v},${v})`; rc.fillRect(t.x, t.y, t.w, t.h);
    paint[L.surface](mc, bc, t, r);
    for (const c of [mc, bc, rc]) c.restore();
  });
  const rep = 1 / L.size;
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep, rep);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const m = new THREE.MeshPhysicalMaterial({
    map: tex(map, true), roughnessMap: tex(rough, false), bumpMap: tex(bump, false), bumpScale: L.surface === 'relief' ? 3 : 1.4,
    roughness: 1, metalness: 0, clearcoat: L.coat, clearcoatRoughness: 0.08,
  });
  lookCache.set(look, m);
  return m;
}
