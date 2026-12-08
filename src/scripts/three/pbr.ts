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
