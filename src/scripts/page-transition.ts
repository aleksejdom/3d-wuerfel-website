import { gsap } from 'gsap';

/**
 * Cube page transition: on leaving, a grid of small cubes unfolds from the click point and
 * covers the page; the next page starts covered and folds the cubes away from the centre.
 */
const KEY = 'ad3d-pt';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function buildGrid(color: string, covered: boolean) {
  const size = Math.max(64, Math.min(innerWidth, innerHeight) / 7);
  const cols = Math.ceil(innerWidth / size), rows = Math.ceil(innerHeight / size);
  const el = document.createElement('div');
  el.className = 'pt';
  el.setAttribute('aria-hidden', 'true');
  el.style.setProperty('--cols', String(cols));
  el.style.setProperty('--rows', String(rows));
  el.style.setProperty('--pt-color', color);
  for (let i = 0; i < cols * rows; i++) {
    const c = document.createElement('i');
    if (!covered) c.style.transform = 'scale(0) rotate(45deg)';
    el.appendChild(c);
  }
  const label = document.createElement('span');
  label.className = 'pt__label';
  label.innerHTML = '<b></b>DMW Agency';
  el.appendChild(label);
  document.body.appendChild(el);
  return { el, cells: [...el.querySelectorAll('i')], label, cols, rows };
}

function leave(url: string, x: number, y: number) {
  const color = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#1F3A2E';
  const ink = getComputedStyle(document.body).getPropertyValue('--accent-ink').trim() || '#F3EFE7';
  try { sessionStorage.setItem(KEY, JSON.stringify({ color, ink, t: Date.now() })); } catch { /* ignore */ }
  const g = buildGrid(color, false);
  g.el.style.setProperty('--pt-ink', ink);
  const from = [Math.floor((x / innerWidth) * g.cols), Math.floor((y / innerHeight) * g.rows)];
  gsap.timeline({ onComplete: () => location.assign(url) })
    .to(g.cells, { scale: 1.04, rotate: 0, duration: 0.45, ease: 'power3.out', stagger: { grid: [g.rows, g.cols], from: from as [number, number], amount: 0.45 } })
    .fromTo(g.label, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }, '-=0.2');
}

function enter() {
  let data: { color: string; ink: string; t: number } | null = null;
  try { data = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  document.documentElement.classList.remove('pt-cover');
  if (!data || Date.now() - data.t > 8000 || reduce) return;
  const g = buildGrid(data.color, true);
  g.el.style.setProperty('--pt-ink', data.ink);
  gsap.set(g.label, { opacity: 1 });
  gsap.timeline({ delay: 0.1, onComplete: () => g.el.remove() })
    .to(g.label, { opacity: 0, y: -14, duration: 0.3, ease: 'power2.in' })
    .to(g.cells, { scale: 0, rotate: -45, duration: 0.5, ease: 'power3.in', stagger: { grid: [g.rows, g.cols], from: 'center', amount: 0.5 } }, '-=0.1');
}

export function initPageTransition() {
  enter();
  // back/forward cache: never show a stale cover
  addEventListener('pageshow', (e) => { if (e.persisted) document.querySelectorAll('.pt').forEach((n) => n.remove()); });
  if (reduce) return;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.noTransition !== undefined) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname && url.hash) return; // in-page anchor
    e.preventDefault();
    leave(url.href, e.clientX || innerWidth / 2, e.clientY || innerHeight / 2);
  });
}

/** For programmatic navigation (e.g. after a cube hit) */
export function navigateWithTransition(url: string, x = innerWidth / 2, y = innerHeight / 2) {
  if (reduce) location.assign(url); else leave(url, x, y);
}
