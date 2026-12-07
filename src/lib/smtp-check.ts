import nodemailer from 'nodemailer';

let done = false;
/** Once per server start: log whether the SMTP login works (no mail is sent). */
export function smtpSelfCheck() {
  if (done) return;
  done = true;
  const user = process.env.SMTP_USER, pass = process.env.SMTP_PASS;
  if (!user || !pass) { console.log('[smtp] nicht konfiguriert'); return; }
  const port = Number(process.env.SMTP_PORT || 465);
  nodemailer.createTransport({ host: process.env.SMTP_HOST || 'smtp.strato.de', port, secure: port === 465, requireTLS: true, auth: { user, pass } })
    .verify()
    .then(() => console.log(`[smtp] Login ok (${user}, Port ${port}, TLS)`))
    .catch((e: Error & { code?: string }) => console.error('[smtp] Login fehlgeschlagen:', e.code ?? '', e.message));
}
