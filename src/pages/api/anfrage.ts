import type { APIRoute } from 'astro';
import nodemailer from 'nodemailer';
import { verifyChallenge } from '../../lib/captcha';
import { getContent } from '../../lib/content';

const json = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), { status, headers: { 'content-type': 'application/json' } });

const env = (k: string) => process.env[k] || (import.meta.env as Record<string, string | undefined>)[k] || '';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const clean = (v: FormDataEntryValue | null, max = 4000) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);

/** SMTP over TLS (Strato: smtp.strato.de, port 465). Credentials only from the server environment. */
function transport() {
  const user = env('SMTP_USER'), pass = env('SMTP_PASS');
  if (!user || !pass) return null;
  const port = Number(env('SMTP_PORT') || 465);
  return nodemailer.createTransport({
    host: env('SMTP_HOST') || 'smtp.strato.de',
    port,
    secure: port === 465,          // implicit TLS; 587 upgrades via STARTTLS
    requireTLS: true,
    auth: { user, pass },
    tls: { minVersion: 'TLSv1.2' },
  });
}

/**
 * Contact form: sends the request by e-mail (SMTP, TLS) to the site address with Reply-To = sender,
 * sends the sender a short confirmation, and still forwards it to the WordPress plugin (archive) if configured.
 */
export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData();
  if (form.get('website')) return json(200, 'Danke!'); // honeypot
  const name = clean(form.get('name'), 120), email = clean(form.get('email'), 200);
  if (!name || !email) return json(400, 'Bitte Name und E-Mail angeben.');
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return json(400, 'Bitte eine gültige E-Mail-Adresse angeben.');
  if (!verifyChallenge(String(form.get('captcha_token')), String(form.get('captcha')))) {
    return json(400, 'Die Rechenaufgabe stimmt leider nicht. Bitte prüfen Sie Ihr Ergebnis.');
  }
  form.delete('captcha'); form.delete('captcha_token'); form.delete('datei');

  const content = await getContent();
  const to = env('CONTACT_TO') || content.site.email;
  const from = env('SMTP_FROM') || env('SMTP_USER');
  const branche = clean(form.get('branche'), 60);
  const fields: [string, string][] = [
    ['Name', name], ['E-Mail', email], ['Telefon', clean(form.get('telefon'), 60)],
    ['Betrieb', clean(form.get('firma'), 160)], ['Branche', branche], ['Projekt', clean(form.get('nachricht'))],
  ];
  const text = fields.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
  const html = `<table cellpadding="6" style="font:15px/1.5 system-ui,sans-serif;border-collapse:collapse">${fields
    .filter(([, v]) => v).map(([k, v]) => `<tr><td style="color:#666;vertical-align:top">${k}</td><td>${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>`;

  let mailed = false;
  const smtp = transport();
  if (smtp) {
    try {
      await smtp.sendMail({
        from: { name: `${content.site.name} Website`, address: from },
        to,
        replyTo: { name, address: email },
        subject: `Neue 3D-Anfrage: ${name}${branche ? ` (${branche})` : ''}`,
        text, html,
      });
      mailed = true;
      // short confirmation for the sender (failure here does not fail the request)
      smtp.sendMail({
        from: { name: content.site.name, address: from },
        to: { name, address: email },
        replyTo: to,
        subject: 'Ihre Anfrage bei DMW Agency',
        text: `Hallo ${name},\n\nvielen Dank für Ihre Anfrage. Wir melden uns innerhalb von 24 Stunden bei Ihnen.\n\nIhre Angaben:\n${text}\n\nViele Grüße\n${content.site.name}\n${to}`,
      }).catch((err) => console.error('[anfrage] Bestätigung', err));
    } catch (err) {
      console.error('[anfrage] SMTP', err);
    }
  }

  // archive in WordPress (optional)
  let stored = false;
  const base = env('WP_URL').replace(/\/$/, '');
  if (base) {
    try {
      const res = await fetch(`${base}/?rest_route=/ad3d/v1/anfrage`, {
        method: 'POST', body: form,
        headers: env('WP_FORM_KEY') ? { 'x-ad3d-key': env('WP_FORM_KEY') } : undefined,
        signal: AbortSignal.timeout(20000),
      });
      stored = res.ok;
      if (!res.ok) console.error('[anfrage] WP', res.status);
    } catch (err) {
      console.error('[anfrage] WP', err);
    }
  }

  if (mailed || stored) return json(200, 'Danke! Wir melden uns innerhalb von 24 Stunden.');
  if (!smtp && !base) return json(503, `Das Formular ist noch nicht verbunden. Bitte schreiben Sie an ${to}.`);
  return json(502, `Senden hat nicht geklappt. Bitte schreiben Sie an ${to}.`);
};
