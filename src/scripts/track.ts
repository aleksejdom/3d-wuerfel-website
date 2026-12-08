/**
 * Conversion events for Google Tag Manager. They only land in the dataLayer;
 * GTM (and with it GA4) is loaded only after consent, so nothing is sent without it.
 */
type Params = Record<string, string | number | undefined>;

export function track(event: string, params: Params = {}) {
  const w = window as unknown as { dataLayer?: unknown[] };
  w.dataLayer = w.dataLayer || [];
  w.dataLayer.push({ event, ...params });
}

/** Every click on a mailto link: footer, FAQ, legal pages. */
export function initMailTracking() {
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href^="mailto:"]') as HTMLAnchorElement | null;
    if (!a) return;
    track('email_click', {
      link_text: a.textContent?.trim().slice(0, 80),
      link_location: a.closest('footer') ? 'footer' : a.closest('.faq') ? 'faq' : 'content',
      branche: document.body.dataset.branch || 'start',
    });
  });
}
