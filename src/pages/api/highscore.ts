import type { APIRoute } from 'astro';
import nodemailer from 'nodemailer';
import { add, top } from '../../lib/highscores';
import { getContent } from '../../lib/content';

const env = (k: string) => process.env[k] || (import.meta.env as Record<string, string | undefined>)[k] || '';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const recent = new Map<string, number>();   // tiny per-IP throttle

export const GET: APIRoute = async () => json(200, { top: await top(10) });

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ip = clientAddress || request.headers.get('x-forwarded-for') || '?';
  const now = Date.now();
  if ((recent.get(ip) ?? 0) > now - 8000) return json(429, { message: 'Bitte einen Moment warten.' });
  recent.set(ip, now);

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json(400, { message: 'Ungültige Anfrage.' }); }
  if (body.website) return json(200, { ok: true, top: await top(10) });         // honeypot
  const name = String(body.name ?? '').replace(/[<>\n\r\t]/g, '').trim().slice(0, 24);
  const email = String(body.email ?? '').trim().slice(0, 160);
  const time = Math.round(Number(body.time) * 10) / 10;
  const cubes = Math.round(Number(body.cubes) || 0);
  const lead = body.lead === true;
  if (name.length < 2) return json(400, { message: 'Bitte einen Namen mit mindestens 2 Zeichen angeben.' });
  if (!EMAIL.test(email)) return json(400, { message: 'Bitte eine gültige E-Mail-Adresse angeben.' });
  if (!Number.isFinite(time) || time < 3 || time > 3600) return json(400, { message: 'Ungültige Zeit.' });

  const res = await add({ name, email, time, cubes, lead });

  // new lead: short note to the agency (only with consent)
  if (lead && !res.existed && env('SMTP_USER') && env('SMTP_PASS')) {
    const content = await getContent();
    const port = Number(env('SMTP_PORT') || 465);
    nodemailer.createTransport({ host: env('SMTP_HOST') || 'smtp.strato.de', port, secure: port === 465, requireTLS: true, auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') } })
      .sendMail({
        from: { name: `${content.site.name} Website`, address: env('SMTP_FROM') || env('SMTP_USER') },
        to: env('MAIL_TO') || content.site.email,
        replyTo: { name, address: email },
        subject: `Neuer Lead aus dem Würfelspiel: ${name}`,
        text: `${name} <${email}> hat das Würfelspiel in ${time.toFixed(1)} s geschafft (Platz ${res.rank}) und der Kontaktaufnahme zugestimmt.`,
      }).catch((err) => console.error('[highscore] SMTP', err));
  }
  return json(200, { ok: true, rank: res.rank, id: res.entry.id, improved: res.improved, existed: res.existed, best: res.best, top: res.top });
};
