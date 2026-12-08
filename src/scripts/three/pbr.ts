import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Photographic surface textures (scanned-look albedo maps, kept in the CMS media library and served
 * through the site's image proxy) plus helpers that make product viewers look like a render, not a game:
 * real-world box-projected UVs with the grain along each board, mirrored tiling (no visible seams)
 * and ambient occlusion in the contact areas.
 */
const WP = 'https://cms.digital-3d.de/wp-content/uploads/2026/12/';
export const PHOTO_TEX = {
  ulme: `${WP}tex-ulme.webp`,
  eiche: `${WP}tex-eiche.webp`,
  nussbaum: `${WP}tex-nussbaum.webp`,
  esche: `${WP}tex-esche.webp`,
  beton: `${WP}tex-beton.webp`,
} as const;
export type PhotoTexKey = keyof typeof PHOTO_TEX;

const cache = new Map<string, THREE.Texture>();
export function photoTex(key: PhotoTexKey) {
  const hit = cache.get(key);
  if (hit) return hit;
  const t = new THREE.TextureLoader().load(`/api/img?u=${encodeURIComponent(PHOTO_TEX[key])}&w=2000`);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  t.anisotropy = 12;
  cache.set(key, t);
  return t;
}

/** Oiled wood: photo albedo, the same picture as a fine bump for pores, a soft satin sheen. */
export function photoWood(key: PhotoTexKey, tint = '#ffffff') {
  const map = photoTex(key);
  return new THREE.MeshPhysicalMaterial({
    map, bumpMap: map, bumpScale: 0.35, color: tint,
    roughness: 0.52, clearcoat: 0.18, clearcoatRoughness: 0.45, sheen: 0.15, sheenRoughness: 0.6, sheenColor: new THREE.Color('#fff3e0'),
  });
}

export function photoConcrete(tint = '#ffffff') {
  const map = photoTex('beton');
  return new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.6, color: tint, roughness: 0.92 });
}

type Axis = 0 | 1 | 2;
/**
 * Box-projected UVs in metres. `toMetres` maps geometry space to a real-world frame (e.g. a mesh's
 * world matrix); `grain` is the axis the wood grain should follow (defaults to the longest extent),
 * `tile` the size one texture repeat covers. The geometry becomes non-indexed so faces can differ.
 */
export function boxUV(src: THREE.BufferGeometry, toMetres: THREE.Matrix4, opts: { grain?: Axis; tile?: number } = {}) {
  const g = src.index ? src.toNonIndexed() : src;
  const pos = g.attributes.position;
  const tile = opts.tile ?? 0.9;
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const all: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) all.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(toMetres));
  let grain = opts.grain;
  if (grain === undefined) {
    const box = new THREE.Box3().setFromPoints(all), s = box.getSize(new THREE.Vector3());
    grain = (s.x >= s.y && s.x >= s.z ? 0 : s.y >= s.z ? 1 : 2) as Axis;
  }
  const uv = new Float32Array(pos.count * 2);
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
  // small per-board offset so neighbouring boards never show the same figure
  const off = (all[0]?.x ?? 0) * 3.7 + (all[0]?.z ?? 0) * 1.3;
  for (let i = 0; i < pos.count; i += 3) {
    p[0] = all[i]; p[1] = all[i + 1]; p[2] = all[i + 2];
    n.crossVectors(e1.subVectors(p[1], p[0]), e2.subVectors(p[2], p[0]));
    const a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    const normal = (a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2) as Axis;
    // v follows the grain when the grain lies in this face; end-grain faces get the two remaining axes
    const along: Axis = normal === grain ? ((grain + 1) % 3) as Axis : grain;
    const across = (3 - normal - along) as Axis;
    for (let k = 0; k < 3; k++) {
      const v = p[k];
      uv[(i + k) * 2] = v.getComponent(across) / tile + off;
      uv[(i + k) * 2 + 1] = v.getComponent(along) / tile;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Render with ambient occlusion: soft dark contact where parts meet, like a path-traced still. */
export function aoRenderer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, el: HTMLElement) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, 1, 1);
  ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 16 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  ao.blendIntensity = 0.9;
  composer.addPass(ao);
  composer.addPass(new OutputPass());
  const resize = () => {
    const w = el.clientWidth, h = el.clientHeight;
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
  };
  new ResizeObserver(resize).observe(el);
  resize();
  return () => composer.render();
}

/* ---------- procedural surface maps for machined metal and coatings (no download needed) ---------- */
const procCache = new Map<string, THREE.CanvasTexture>();
function rngP(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }
function canvasMap(key: string, draw: (ctx: CanvasRenderingContext2D, s: number, r: () => number) => void, size = 1024) {
  const hit = procCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size, rngP(key.length * 7919 + 13));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 12;
  procCache.set(key, t);
  return t;
}
/** brushed / turned metal: thousands of fine parallel scratches (grey = roughness/bump data) */
export function brushedMap() {
  return canvasMap('brushed', (ctx, s, r) => {
    ctx.fillStyle = '#7a7a7a'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 9000; i++) {
      const y = r() * s, l = 40 + r() * s * 0.9, x = r() * s, g = Math.round(90 + r() * 90);
      ctx.strokeStyle = `rgba(${g},${g},${g},${0.08 + r() * 0.25})`; ctx.lineWidth = 0.5 + r() * 1.2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + l, y + (r() - 0.5) * 1.5); ctx.stroke();
      if (x + l > s) { ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + l - s, y); ctx.stroke(); }
    }
  });
}
/** fine speckle: anodising, powder coating ("orange peel") and blasted surfaces */
export function speckleMap(key = 'speckle', scale = 1) {
  return canvasMap(key, (ctx, s, r) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 60000 * scale; i++) {
      const g = Math.round(60 + r() * 140), rad = (0.6 + r() * 2.2) / scale;
      ctx.fillStyle = `rgba(${g},${g},${g},${0.1 + r() * 0.25})`;
      ctx.beginPath(); ctx.arc(r() * s, r() * s, rad, 0, Math.PI * 2); ctx.fill();
    }
  });
}
/** a laser-etched type plate, like on a real catalogue part */
export function typePlate(lines: string[], w = 512, h = 180) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(30,32,35,0.85)';
  ctx.font = `600 ${h * 0.3}px ui-monospace, Menlo, monospace`; ctx.fillText(lines[0] ?? '', 14, h * 0.38);
  ctx.font = `400 ${h * 0.16}px ui-monospace, Menlo, monospace`;
  lines.slice(1).forEach((l, i) => ctx.fillText(l, 14, h * (0.62 + i * 0.2)));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/**
 * Plank layouts built from the photographed veneers: parquet (`floor`) or vertical facade
 * cladding (`cladding`). Every plank takes another cut of the photo and a slight tone shift,
 * with dark joints between them. Draws once the photo has loaded (same-origin via the proxy).
 */
export function plankTex(key: PhotoTexKey, layout: 'floor' | 'cladding', size = 1024) {
  const id = `plank-${key}-${layout}`;
  const hit = procCache.get(id);
  if (hit) return hit;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9b7a55'; ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 12;
  procCache.set(id, t);
  const img = new Image();
  img.onload = () => {
    const r = rngP(key.length * 31 + (layout === 'floor' ? 7 : 3));
    const cols = layout === 'floor' ? 6 : 8, pw = size / cols;
    for (let i = 0; i < cols; i++) {
      // floor planks are staggered in length; cladding boards run full height
      const lens = layout === 'floor' ? [0.55, 0.45, 0.7, 0.3] : [1];
      let y = layout === 'floor' ? -r() * size * 0.5 : 0, k = 0;
      while (y < size) {
        const ph = lens[(i + k++) % lens.length] * size;
        const sx = r() * (img.width - pw), sy = r() * (img.height * 0.5);
        ctx.save(); ctx.beginPath(); ctx.rect(i * pw, y, pw, ph); ctx.clip();
        ctx.filter = `brightness(${0.86 + r() * 0.24}) saturate(${0.9 + r() * 0.2})`;
        ctx.drawImage(img, sx, sy, pw, img.height * 0.5, i * pw, y, pw, ph);
        ctx.restore();
        if (layout === 'floor') { ctx.fillStyle = 'rgba(40,25,12,.55)'; ctx.fillRect(i * pw, y, pw, 2); }
        y += ph;
      }
      ctx.fillStyle = layout === 'floor' ? 'rgba(40,25,12,.55)' : 'rgba(20,12,6,.85)';
      ctx.fillRect(i * pw, 0, layout === 'floor' ? 2 : 4, size);
    }
    t.needsUpdate = true;
  };
  img.src = `/api/img?u=${encodeURIComponent(PHOTO_TEX[key])}&w=1000`;
  return t;
}

/** clinker brick: per-brick colour variance, recessed mortar (also used as bump) */
export function brickTex() {
  return canvasMap('brick', (ctx, s, r) => {
    ctx.fillStyle = '#b9b2a6'; ctx.fillRect(0, 0, s, s);
    const rows = 16, bw = s / 4, bh = s / rows;
    for (let j = 0; j < rows; j++) for (let i = -1; i < 5; i++) {
      const x = i * bw + (j % 2 ? bw / 2 : 0);
      const l = 26 + r() * 16, h = 10 + r() * 14;
      ctx.fillStyle = `hsl(${h} ${38 + r() * 18}% ${l}%)`;
      ctx.fillRect(x + 3, j * bh + 3, bw - 6, bh - 6);
      for (let k = 0; k < 60; k++) { ctx.fillStyle = `rgba(0,0,0,${r() * 0.12})`; ctx.fillRect(x + 3 + r() * (bw - 8), j * bh + 3 + r() * (bh - 8), 2, 2); }
    }
  });
}
