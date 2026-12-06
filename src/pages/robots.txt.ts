import type { APIRoute } from 'astro';

// Search engines and AI assistants are welcome: the content is meant to be found and quoted.
export const GET: APIRoute = ({ site }) => {
  const base = (site?.href ?? 'https://digital-3d.de/').replace(/\/$/, '');
  const bots = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'Bingbot', 'Googlebot'];
  const body = [
    'User-agent: *', 'Allow: /', 'Disallow: /api/', '',
    ...bots.flatMap((b) => [`User-agent: ${b}`, 'Allow: /', '']),
    `Sitemap: ${base}/sitemap.xml`, '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
