import type { APIRoute } from 'astro';
import sharp from 'sharp';

export const prerender = false;

/** Scales images uploaded in WordPress down and serves them as WebP (or AVIF when the browser takes it). */
const WIDTHS = [320, 640, 1000, 1400, 2000];
const cache = new Map<string, { body: Buffer; type: string }>();
const MAX_ENTRIES = 200;

function wpBase() {
  return (import.meta.env.WP_URL || process.env.WP_URL || '').replace(/\/$/, '');
}

export const GET: APIRoute = async ({ url, request }) => {
  const src = url.searchParams.get('u') ?? '';
  const base = wpBase();
  // only images from the own CMS, never arbitrary URLs
  if (!base || !src.startsWith(`${base}/wp-content/uploads/`)) return new Response('Bild nicht erlaubt', { status: 400 });
  const asked = Number(url.searchParams.get('w')) || 2000;
  const w = WIDTHS.find((x) => x >= asked) ?? WIDTHS[WIDTHS.length - 1];
  const avif = (request.headers.get('accept') ?? '').includes('image/avif');
  const key = `${src}|${w}|${avif ? 'avif' : 'webp'}`;

  let hit = cache.get(key);
  if (!hit) {
    const res = await fetch(src, { signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (!res?.ok) return new Response('Bild nicht gefunden', { status: 404 });
    const input = Buffer.from(await res.arrayBuffer());
    try {
      const img = sharp(input, { failOn: 'none' }).rotate().resize({ width: w, withoutEnlargement: true });
      const body = avif ? await img.avif({ quality: 55, effort: 4 }).toBuffer() : await img.webp({ quality: 80 }).toBuffer();
      hit = { body, type: avif ? 'image/avif' : 'image/webp' };
    } catch {
      return new Response('Bild nicht lesbar', { status: 415 });
    }
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(key, hit);
  }
  return new Response(new Uint8Array(hit.body), {
    headers: { 'Content-Type': hit.type, 'Cache-Control': 'public, max-age=604800', Vary: 'Accept' },
  });
};
