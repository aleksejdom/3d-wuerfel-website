// Downloads the images listed in src/data/media.json into public/media/<name>.webp.
// Runs before `astro build` (also inside the Docker build on the server).
// If a download fails (e.g. no network), the page shows a neutral placeholder instead.
import { readFile, mkdir, access } from 'node:fs/promises';
import sharp from 'sharp';

const media = JSON.parse(await readFile(new URL('../src/data/media.json', import.meta.url), 'utf8'));
const out = new URL('../public/media/', import.meta.url);
await mkdir(out, { recursive: true });

let ok = 0, skipped = 0, failed = 0;
await Promise.all(Object.entries(media).map(async ([name, { url, width = 1800, tint, brightness = 1 }]) => {
  const file = new URL(`${name}.webp`, out);
  try { await access(file); skipped++; return; } catch { /* not there yet */ }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    // `tint` recolours one base render into a finish (same part, same framing for every variant)
    let img = sharp(buf).resize({ width, withoutEnlargement: true });
    if (tint) img = img.grayscale().modulate({ brightness }).tint(tint);
    await img.webp({ quality: 80 }).toFile(file.pathname);
    ok++;
  } catch (e) {
    failed++;
    console.warn(`[media] ${name}: ${e.cause?.code ?? e.message}`);
  }
}));
console.log(`[media] ${ok} geladen, ${skipped} vorhanden, ${failed} fehlgeschlagen`);

// 3D models generated elsewhere (src/data/models.json: name → GLB url) into public/models/<name>.glb
// heavy high-detail scans are slimmed for web and AR after download
const OPTIMIZE = { laufschuh: { triangles: 140000, texSize: 1024, baseSize: 2048, normalSize: 2048, normalFormat: 'jpeg' } };
try {
  const models = JSON.parse(await readFile(new URL('../src/data/models.json', import.meta.url), 'utf8'));
  const { writeFile } = await import('node:fs/promises');
  await Promise.all(Object.entries(models).map(async ([name, url]) => {
    const file = new URL(`../public/models/${name}.glb`, import.meta.url);
    try { await access(file); return; } catch { /* not there yet */ }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await writeFile(file, Buffer.from(await res.arrayBuffer()));
      const opt = OPTIMIZE[name];
      if (opt) {
        const { optimizeGlb } = await import('./optimize-glb.mjs');
        const r = await optimizeGlb(file.pathname, opt);
        console.log(`[models] ${name} optimiert (${r.before} Dreiecke, Faktor ${r.ratio.toFixed(2)})`);
      }
      console.log(`[models] ${name} geladen`);
    } catch (e) { console.warn(`[models] ${name}: ${e.cause?.code ?? e.message}`); }
  }));
} catch { /* no models.json */ }
