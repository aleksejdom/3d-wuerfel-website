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
