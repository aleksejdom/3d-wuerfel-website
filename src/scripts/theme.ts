export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'ad3d-theme';
const media = matchMedia('(prefers-color-scheme: dark)');

export const getTheme = (): ThemePref => {
  try { return (localStorage.getItem(KEY) as ThemePref) || 'system'; } catch { return 'system'; }
};
const resolve = (p: ThemePref) => (p === 'system' ? (media.matches ? 'dark' : 'light') : p);

function apply(p: ThemePref) {
  const mode = resolve(p);
  const html = document.documentElement;
  html.classList.add('theme-anim');
  html.dataset.theme = mode;
  setTimeout(() => html.classList.remove('theme-anim'), 600);
  document.dispatchEvent(new CustomEvent('ad3d:theme', { detail: mode }));
}

export function setTheme(p: ThemePref) {
  try { localStorage.setItem(KEY, p); } catch { /* ignore */ }
  apply(p);
}

media.addEventListener('change', () => getTheme() === 'system' && apply('system'));
