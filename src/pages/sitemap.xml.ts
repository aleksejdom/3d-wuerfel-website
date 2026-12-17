import type { APIRoute } from 'astro';
import { getContent } from '../lib/content';

export const GET: APIRoute = async ({ site }) => {
  const base = (site?.href ?? 'https://digital-3d.de/').replace(/\/$/, '');
  const content = await getContent();
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${base}/`, prio: '1.0' },
    // service deep links render the branch page and canonicalise to it, so only the branch URLs are listed
    ...content.branches.map((b) => ({ loc: `${base}/${b.slug}`, prio: '0.9' })),
    { loc: `${base}/3d-website`, prio: '0.9' },
    ...['3d-konfigurator', '3d-visualisierung', 'explosionsdarstellung'].map((p) => ({ loc: `${base}/${p}`, prio: '0.9' })),
    { loc: `${base}/ueber-uns`, prio: '0.5' },
    { loc: `${base}/kontakt`, prio: '0.5' },
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${today}</lastmod><priority>${u.prio}</priority></url>`).join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
