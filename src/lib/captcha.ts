import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * Simple maths captcha: the page gets a small sum plus a signed token; the server checks the answer
 * against the signature (no state, no third-party service, no cookies).
 */
const SECRET = process.env.CAPTCHA_SECRET || process.env.WP_FORM_KEY || 'dmw-agency-captcha';
const sign = (answer: number, ts: number) => createHmac('sha256', SECRET).update(`${answer}.${ts}`).digest('hex');

export function createChallenge() {
  const a = randomInt(2, 10), b = randomInt(1, 10);
  const ts = Date.now();
  return { question: `${a} + ${b}`, token: `${ts}.${sign(a + b, ts)}` };
}

export function verifyChallenge(token: string, answer: string) {
  const [tsRaw, sig] = String(token || '').split('.');
  const ts = Number(tsRaw);
  const n = Number(String(answer || '').trim());
  if (!ts || !sig || !Number.isInteger(n)) return false;
  const age = Date.now() - ts;
  if (age < 2500 || age > 2 * 60 * 60 * 1000) return false; // too fast (bot) or too old
  const expected = Buffer.from(sign(n, ts), 'hex');
  const given = Buffer.from(sig, 'hex');
  return expected.length === given.length && timingSafeEqual(expected, given);
}
