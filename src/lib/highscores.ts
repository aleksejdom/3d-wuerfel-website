import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Highscores of the start page game, kept in a JSON file on the persistent volume
 * (Coolify mounts it at /app/data). Names and times are public, e-mail addresses never leave the server.
 */
export interface Entry { id: string; name: string; email: string; time: number; cubes: number; lead: boolean; at: string }

const DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const FILE = path.join(DIR, 'highscores.json');
let queue: Promise<unknown> = Promise.resolve();

async function read(): Promise<Entry[]> {
  try { return JSON.parse(await fs.readFile(FILE, 'utf8')) as Entry[]; } catch { return []; }
}
async function write(list: Entry[]) {
  await fs.mkdir(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(list, null, 1));
  await fs.rename(tmp, FILE);
}
/** serialise writes so two submissions at once cannot overwrite each other */
const locked = <T>(fn: () => Promise<T>) => { const p = queue.then(fn, fn); queue = p.catch(() => undefined); return p; };

const ranked = (list: Entry[]) => [...list].sort((a, b) => a.time - b.time || a.at.localeCompare(b.at));
export const publicTop = (list: Entry[], n = 10) => ranked(list).slice(0, n).map((e, i) => ({ rank: i + 1, name: e.name, time: e.time, id: e.id }));

export const top = async (n = 10) => publicTop(await read(), n);

/** one entry per e-mail address: playing again updates the name and keeps the better time */
export const add = (e: Omit<Entry, 'id' | 'at'>) => locked(async () => {
  const list = await read();
  const old = list.find((x) => x.email.toLowerCase() === e.email.toLowerCase());
  let entry: Entry, improved = true;
  if (old) {
    improved = e.time < old.time;
    old.name = e.name;
    old.lead = old.lead || e.lead;
    if (improved) { old.time = e.time; old.cubes = e.cubes; old.at = new Date().toISOString(); }
    entry = old;
  } else {
    entry = { ...e, id: crypto.randomUUID(), at: new Date().toISOString() };
    list.push(entry);
  }
  await write(list);
  const rank = ranked(list).findIndex((x) => x.id === entry.id) + 1;
  return { entry, rank, improved, existed: !!old, best: entry.time, top: publicTop(list) };
});

/** unsubscribe: every entry with this address is deleted, name and lead consent included */
export const removeByEmail = (email: string) => locked(async () => {
  const list = await read();
  const keep = list.filter((e) => e.email.toLowerCase() !== email.toLowerCase());
  if (keep.length !== list.length) await write(keep);
  return list.length - keep.length;
});
