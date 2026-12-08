import fallback from '../data/content.json';
import previous from '../data/content.prev.json';

export type ServiceKey =
  | 'konfigurator' | 'visualisierung' | 'fotomontage' | 'explosion'
  | 'ar' | 'websites' | 'extra' | 'konzept';

export interface Service { key: ServiceKey; slug: string; cube: string; kurz: string }

export interface Section {
  headline: string;
  text: string;
  options?: string[];
  formats?: string[];
  labels?: string[];
  points?: string[];
  /** picture for the stacked overview card, if different from the section image */
  cardImage?: string;
  /** photo montage: switchable elements and one picture per combination (index = bit mask) */
  /** configurator: focus point (x% y%) of the zoomed detail tile */
  detail?: string;
  detailZoom?: number;
  layers?: string[];
  combos?: string[];
  imageBefore?: string;
  imageAfter?: string;
  video?: string;
  /** small label above the headline, e.g. "Material" */
  kicker?: string;
  /** one image per option (konfigurator) */
  images?: string[];
  /** konfigurator: special 3D configurator, e.g. 'dusche' (tile shapes + colours); explosion: 'rinne' (drain in a floor section) */
  kind?: string;
  model?: string;
  /** a single image (konzept, ar phone photo) */
  image?: string;
  /** fotomontage: several scenes for the same product (tabs switch the "after" photo) */
  scenes?: { label: string; image: string }[];
  /** carousel cards (extra) */
  cards?: { title: string; image: string; path?: boolean }[];
  /** websites bento */
  web?: { site: string; social: string; search: string; domain: string; model3d?: string };
}

export interface Branch {
  slug: string;
  name: string;
  short: string;
  material: string;
  materialLabel: string;
  demo: string;
  theme: { bg: string; ink: string; accent: string; accentInk: string };
  /** optional page colours (branch page) – the home cube scene keeps `theme` */
  pageTheme?: { bg: string; ink: string; accent: string; accentInk: string };
  /** 'serif' sets editorial serif headlines for the branch page */
  font?: string;
  /** branch-specific wording of the page modules (falls back to furniture wording) */
  ui?: Partial<Record<'subject' | 'pickerLabel' | 'roomInsert' | 'roomEmpty' | 'roomBefore' | 'roomAfter' | 'roomPill' | 'arAlt' | 'arOpen' | 'arModalTitle' | 'arModalText' | 'browserHero' | 'serpTitle' | 'placeholder' | 'variantsChip' | 'compareBefore' | 'compareAfter', string>> & { konzeptChips?: string[] };
  extra: { slug: string; cube: string; kurz: string };
  sections: Record<ServiceKey, Section>;
  cta: { headline: string; chips: string[] };
  /** questions & answers (FAQ section + FAQPage schema) */
  faq?: { q: string; a: string }[];
  /** opening of the branch page */
  hero?: { kicker: string; headline: string; lead: string; highlight?: string; statement?: string; proof?: string[]; image?: string; imageLabel?: string; metaDescription?: string; metaTitle?: string };
  /** key points at the end of the page, each one quotable on its own */
  summary?: string[];
}

export interface Content {
  site: {
    name: string; claim: string; sub: string; email: string; summary?: string[]; metaTitle?: string; metaDescription?: string;
    trust?: {
      person: { name: string; initials: string; role: string; quote: string; photo?: string };
      facts?: { value: string; label: string }[];
      steps: { title: string; text: string }[];
      pilot?: { title: string; text: string; free: number; total: number };
    };
  };
  services: Service[];
  branches: Branch[];
}

const TTL = 60_000;
let cache: { at: number; data: Content } | null = null;

/** Loads content from WordPress (ad3d-content plugin) and falls back to the bundled JSON. */
export async function getContent(): Promise<Content> {
  const base = (import.meta.env.WP_URL || process.env.WP_URL || '').replace(/\/$/, '');
  if (!base) return fallback as Content;
  if (cache && Date.now() - cache.at < TTL) return cache.data;
  try {
    const res = await fetch(`${base}/?rest_route=/ad3d/v1/content`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`WP ${res.status}`);
    const wp = (await res.json()) as Partial<Content> & { version?: number };
    // plugin data older than version 3 is the outdated first seed – never let it override the site
    if ((wp.version ?? 0) < 3) throw new Error(`Plugin-Daten veraltet (Version ${wp.version ?? 'alt'}) – bitte ad3d-content 0.3 hochladen`);
    const data = optimizeImages(merge(fallback as Content, wp), base);
    cache = { at: Date.now(), data };
    return data;
  } catch (err) {
    const e = err as Error & { cause?: { code?: string; message?: string } };
    console.warn('[content] WordPress nicht erreichbar, nutze Fallback:', e.message, e.cause?.code ?? e.cause?.message ?? '');
    // remember the failure for a while so not every request waits for WordPress
    cache = { at: Date.now() - TTL + 15_000, data: cache?.data ?? (fallback as Content) };
    return cache.data;
  }
}

/**
 * WordPress overrides the bundled content field by field: empty strings, empty lists and missing keys
 * keep the site's default, so a half-filled CMS entry never removes images, models or sections.
 */
function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
/**
 * `prev` is the content the CMS was seeded with. A WordPress value that still equals it was never edited,
 * so the site's newer default wins; anything edited in WordPress keeps priority.
 */
function deepMerge<T>(base: T, over: unknown, prev?: unknown): T {
  if (over === undefined || over === null || over === '') return base;
  if (prev !== undefined && same(over, prev)) return base;
  if (Array.isArray(over)) return (over.length ? over : base) as T;
  if (typeof over === 'object' && base && typeof base === 'object' && !Array.isArray(base)) {
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    const p = prev && typeof prev === 'object' ? (prev as Record<string, unknown>) : undefined;
    for (const [k, v] of Object.entries(over as Record<string, unknown>)) out[k] = deepMerge(out[k], v, p?.[k]);
    return out as T;
  }
  return over as T;
}

function merge(base: Content, wp: Partial<Content>): Content {
  const fromWp = wp.branches?.length ? wp.branches : [];
  const slugs = [...new Set([...fromWp.map((b) => b.slug), ...base.branches.map((b) => b.slug)])];
  const branches = (fromWp.length ? fromWp.map((b) => b.slug) : slugs).map((slug) => {
    const fb = base.branches.find((x) => x.slug === slug);
    const wb = fromWp.find((x) => x.slug === slug);
    const pb = (previous as Content).branches.find((x) => x.slug === slug);
    const b = fb ? deepMerge(fb, wb, pb) : (wb as Branch);
    // WordPress returns titles HTML-encoded ("Schreiner &#038; Holzbau")
    return { ...b, name: decodeEntities(b.name) };
  });
  const site = deepMerge(base.site, wp.site, (previous as Content).site);
  return {
    // the contact address is fixed by the site (WordPress may still hold an older one)
    site: { ...site, email: base.site.email },
    services: base.services.map((s, i) => deepMerge(s, wp.services?.find((w) => w.key === s.key) ?? wp.services?.[i], (previous as Content).services.find((w) => w.key === s.key))),
    branches,
  };
}

/**
 * Images uploaded in WordPress are often several MB. Their URLs are routed through /api/img,
 * which scales them down and serves WebP. The portrait is shown small, so it gets a smaller width.
 */
const IMG_RE = /\/wp-content\/uploads\/.+\.(jpe?g|png|webp|avif|tiff?)$/i;
function optimizeImages<T>(value: T, base: string, key = ''): T {
  if (typeof value === 'string') {
    if (!value.startsWith(base) || !IMG_RE.test(value)) return value;
    const w = key === 'photo' ? 320 : 2000;
    return `/api/img?u=${encodeURIComponent(value)}&w=${w}` as T;
  }
  if (Array.isArray(value)) return value.map((v) => optimizeImages(v, base, key)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = optimizeImages(v, base, k);
    return out as T;
  }
  return value;
}

function decodeEntities(s: string) {
  return String(s ?? '')
    .replace(/&#0*(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(amp|quot|apos|lt|gt|nbsp);/g, (_, e) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: '\u00a0' })[e as 'amp']);
}

/** The 8 services as seen in a branch: the "extra" slot takes the branch's own name. */
export function servicesFor(content: Content, branch: Branch): Service[] {
  return content.services.map((s) =>
    s.key === 'extra' ? { ...s, slug: branch.extra.slug, cube: branch.extra.cube, kurz: branch.extra.kurz } : s,
  );
}

export function findBranch(content: Content, slug?: string) {
  return content.branches.find((b) => b.slug === slug);
}
