/**
 * Simple AR viewer: exports the configured 3D model as GLB and shows it in Google's <model-viewer>.
 * On phones it opens in AR (WebXR on Android, Quick Look on iPhone, no app); on desktop a QR code
 * opens the same configuration on the phone.
 */
export function initAR() {
  const view = document.getElementById('ar-viewer');
  const modal = document.querySelector<HTMLDialogElement>('[data-ar-modal]');
  if (!view || !modal) return;
  const stage = modal.querySelector<HTMLElement>('[data-ar-stage]')!;
  const startBtn = modal.querySelector<HTMLButtonElement>('[data-ar-start]')!;
  const qrBox = modal.querySelector<HTMLElement>('[data-ar-qr]')!;
  const config = modal.querySelector<HTMLElement>('[data-ar-config]')!;
  const status = modal.querySelector<HTMLElement>('[data-ar-status]')!;
  let url = '';

  const current = () => {
    const mat = document.querySelector<HTMLButtonElement>('[data-ar-mat][aria-pressed="true"]');
    const len = document.querySelector<HTMLInputElement>('[data-len]');
    return { mat: mat?.dataset.arMat ?? '', matLabel: mat?.getAttribute('aria-label') ?? '', len: len?.value };
  };

  const exportGlb = () => new Promise<ArrayBuffer>((resolve, reject) => {
    if (!view.querySelector('canvas')) return reject(new Error('viewer not ready'));
    view.dispatchEvent(new CustomEvent('ad3d:export', { detail: resolve }));
    setTimeout(() => reject(new Error('timeout')), 8000);
  });

  async function open() {
    const c = current();
    config.textContent = [c.matLabel, c.len ? `${c.len} cm` : ''].filter(Boolean).join(' · ');
    status.textContent = '3D-Modell wird vorbereitet …';
    startBtn.hidden = true; qrBox.hidden = true;
    modal!.showModal();
    try {
      const [buf] = await Promise.all([exportGlb(), import('@google/model-viewer')]);
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }));
      stage.innerHTML = '';
      const mv = document.createElement('model-viewer') as HTMLElement & { canActivateAR: boolean; activateAR(): void };
      Object.entries({
        src: url, alt: 'Konfigurierter Tisch in 3D', ar: '', 'ar-modes': 'webxr quick-look scene-viewer', 'ar-scale': 'fixed',
        'ar-placement': 'floor', 'camera-controls': '', 'auto-rotate': '', 'shadow-intensity': '1', exposure: '1.05',
        'camera-orbit': '35deg 70deg auto', 'interaction-prompt': 'none',
      }).forEach(([k, v]) => mv.setAttribute(k, v));
      // hide model-viewer's own AR button, we use ours
      const slot = document.createElement('span'); slot.slot = 'ar-button'; slot.hidden = true; mv.appendChild(slot);
      stage.appendChild(mv);
      mv.addEventListener('load', async () => {
        status.textContent = '';
        if (mv.canActivateAR) {
          startBtn.hidden = false;
          startBtn.onclick = () => mv.activateAR();
        } else {
          const QR = await import('qrcode');
          const target = new URL(location.href);
          target.search = new URLSearchParams({ ar: '1', ...(c.mat ? { mat: c.mat } : {}), ...(c.len ? { len: c.len } : {}) }).toString();
          target.hash = view!.closest('section')?.id ?? '';
          qrBox.querySelector('.qr')!.innerHTML = await QR.toString(target.href, { type: 'svg', margin: 0, color: { dark: '#111111', light: '#00000000' } });
          qrBox.hidden = false;
        }
      }, { once: true });
    } catch {
      status.textContent = 'Das 3D-Modell konnte nicht geladen werden. Bitte versuchen Sie es erneut.';
    }
  }

  document.querySelectorAll('[data-ar-open]').forEach((b) => b.addEventListener('click', open));
  modal.querySelector('[data-ar-close]')!.addEventListener('click', () => modal.close());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });

  // opened from the QR code: apply the configuration, then offer AR
  const q = new URLSearchParams(location.search);
  if (q.get('ar') === '1') {
    const mat = q.get('mat'), len = q.get('len');
    view.scrollIntoView({ block: 'center' });
    const wait = setInterval(() => {
      if (!view.querySelector('canvas')) return;
      clearInterval(wait);
      if (mat) document.querySelector<HTMLButtonElement>(`[data-ar-mat="${mat}"]`)?.click();
      const range = document.querySelector<HTMLInputElement>('[data-len]');
      if (len && range) { range.value = len; range.dispatchEvent(new Event('input')); }
      setTimeout(open, 300);
    }, 200);
  }
}
