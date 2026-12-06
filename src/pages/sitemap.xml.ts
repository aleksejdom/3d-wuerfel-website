import type { APIRoute } from 'astro';
import { getContent, servicesFor } from '../lib/content';

export const GET: APIRoute = async ({ site }) => {
  const base = (site?.href ?? 'https://digital-3d.de/').replace(/\/$/, '');
  const content = await getContent();
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: `${base}/`, prio: '1.0' },
    ...content.branches.flatMap((b) => [
      { loc: `${base}/${b.slug}`, prio: '0.9' },
      ...servicesFor(content, b).map((s) => ({ loc: `${base}/${b.slug}/${s.slug}`, prio: '0.6' })),
    ]),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${today}</lastmod><priority>${u.prio}</priority></url>`).join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
