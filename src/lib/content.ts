import fallback from '../data/content.json';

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
  web?: { site: string; social: string; search: string; domain: string };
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
  hero?: { kicker: string; headline: string; lead: string; highlight?: string; statement?: string; proof?: string[]; image?: string; imageLabel?: string };
}

export interface Content {
  site: {
    name: string; claim: string; sub: string; email: string;
    trust?: {
      person: { name: string; initials: string; role: string; quote: string };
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
    const res = await fetch(`${base}/wp-json/ad3d/v1/content`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`WP ${res.status}`);
    const wp = (await res.json()) as Partial<Content>;
    const data = merge(fallback as Content, wp);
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

function merge(base: Content, wp: Partial<Content>): Content {
  const branches = wp.branches?.length ? wp.branches : base.branches;
  return {
    // the contact address is fixed by the site (WordPress may still hold an older one)
    site: { ...base.site, ...(wp.site ?? {}), email: base.site.email },
    services: wp.services?.length ? wp.services : base.services,
    branches: branches.map((b) => {
      const fb = base.branches.find((x) => x.slug === b.slug);
      return fb ? { ...fb, ...b, theme: { ...fb.theme, ...(b.theme ?? {}) }, sections: { ...fb.sections, ...(b.sections ?? {}) } } : b;
    }),
  };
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
