import type { APIRoute } from 'astro';

const json = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), { status, headers: { 'content-type': 'application/json' } });

/** Forwards the contact form (incl. file) to the WordPress plugin, which stores it and sends a mail. */
export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData();
  if (form.get('website')) return json(200, 'Danke!'); // honeypot
  if (!form.get('name') || !form.get('email')) return json(400, 'Bitte Name und E-Mail angeben.');
  const file = form.get('datei');
  if (file instanceof File && file.size > 25 * 1024 * 1024) return json(400, 'Die Datei ist größer als 25 MB.');

  const base = (process.env.WP_URL || import.meta.env.WP_URL || '').replace(/\/$/, '');
  if (!base) return json(503, 'Das Formular ist noch nicht verbunden. Bitte schreiben Sie uns eine E-Mail.');
  try {
    const res = await fetch(`${base}/wp-json/ad3d/v1/anfrage`, {
      method: 'POST',
      body: form,
      headers: process.env.WP_FORM_KEY ? { 'x-ad3d-key': process.env.WP_FORM_KEY } : undefined,
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(String(res.status));
    return json(200, 'Danke! Wir melden uns innerhalb von 24 Stunden.');
  } catch (err) {
    console.error('[anfrage]', err);
    return json(502, 'Senden hat nicht geklappt. Bitte schreiben Sie uns eine E-Mail.');
  }
};
