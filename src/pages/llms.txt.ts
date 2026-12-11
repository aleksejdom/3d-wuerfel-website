import type { APIRoute } from 'astro';
import { getContent, servicesFor } from '../lib/content';

/** Plain-text summary for AI assistants (llms.txt convention): who we are, what we offer, where to read more. */
export const GET: APIRoute = async ({ site }) => {
  const base = (site?.href ?? 'https://digital-3d.de/').replace(/\/$/, '');
  const c = await getContent();
  const clean = (t: string) => t.replace(/­/g, '');
  const lines: string[] = [
    `# ${c.site.name}`,
    '',
    `> ${c.site.name} erstellt 3D-Visualisierungen, 3D-Konfiguratoren, Explosionsdarstellungen, Augmented Reality, 3D-Animationen und 3D-Websites für Handwerk, Industrie, Medizin, Architektur und Agenturen. Aus CAD-Daten oder Skizzen entstehen fotorealistische Bilder und interaktive Anwendungen, die im Browser ohne App laufen. Arbeitsgebiet: Deutschland, Österreich, Schweiz. Kontakt: ${c.site.email}`,
    '',
    '## Das Wichtigste in Kürze',
    ...(c.site.summary ?? []).map((t) => `- ${t}`),
    '',
    '## Leistungen',
    ...c.services.filter((s) => s.key !== 'extra').map((s) => `- ${clean(s.cube)}: ${s.kurz}`),
    '',
    '## Branchen',
  ];
  for (const b of c.branches) {
    lines.push('', `### ${b.name}`, `- Seite: ${base}/${b.slug}`);
    if (b.hero) lines.push(`- ${b.hero.lead.replace(/\n+/g, " ")}`);
    (b.summary ?? []).forEach((t) => lines.push(`- ${t}`));
    servicesFor(c, b).forEach((s) => {
      const sec = b.sections[s.key];
      lines.push(`- [${clean(s.cube)}](${base}/${b.slug}#${s.slug}): ${(sec?.headline ?? '').replace(/\n/g, ' ')} ${sec?.text ?? s.kurz}`.trim());
    });
    (b.faq ?? []).forEach((f) => lines.push(`- Frage: ${f.q} Antwort: ${f.a}`));
  }
  lines.push('', '## 3D-Website', `- [3D-Website](${base}/3d-website): Eine 3D-Website bindet echte 3D-Modelle per WebGL direkt in die Seite ein. Besucher drehen, zoomen, zerlegen und konfigurieren das Produkt im Browser, ohne App. Zusatzmodule: 3D-Konfigurator, virtueller Rundgang, Augmented Reality, Explosionsdarstellung. Dazu SEO, GEO sowie Foto- und Videoservice aus einer Hand.`);
  lines.push('', '## Kontakt', `- E-Mail: ${c.site.email}`, `- Anfrage mit Datei-Upload: ${base}/${c.branches[0].slug}#kontakt`, '');
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
