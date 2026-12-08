import type { APIRoute } from 'astro';
import { removeByEmail } from '../../lib/highscores';

const json = (status: number, message: string) => new Response(JSON.stringify({ message }), { status, headers: { 'content-type': 'application/json' } });

/** Unsubscribe from the game: deletes highscore entries and the contact consent for this address. */
export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData().catch(() => null);
  const email = String(form?.get('email') ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json(400, 'Bitte eine gültige E-Mail-Adresse angeben.');
  await removeByEmail(email);
  // same answer whether or not the address was stored, so nobody can test addresses
  return json(200, 'Erledigt. Falls zu dieser Adresse Einträge gespeichert waren, sind Highscore-Eintrag und Einwilligung gelöscht.');
};
