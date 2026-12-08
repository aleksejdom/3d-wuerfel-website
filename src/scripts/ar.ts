/**
 * Simple AR viewer: exports the configured 3D model as GLB and shows it in Google's <model-viewer>.
 * On phones it opens in AR (WebXR on Android, Quick Look on iPhone, no app); on desktop a QR code
 * opens the same configuration on the phone.
 */
import { VILLA_SRC } from './three/villa-viewer';
import { SKULL_SRC } from './three/skull-viewer';
import { CHAIR_SRC } from './three/chair-viewer';

/** static real-size models that are shown in AR straight from their GLB */
const STATIC: Record<string, { src: string; config: string; alt: string }> = {
  stuhl: { src: CHAIR_SRC, config: 'Behandlungseinheit · Originalgröße', alt: 'Zahnärztliche Behandlungseinheit in Originalgröße im Praxisraum' },
};

type ModelViewer = HTMLElement & {
  canActivateAR: boolean; activateAR(): void; play(): void; pause(): void; currentTime: number; paused: boolean;
};

/**
 * Animated AR models: a tap button inside the AR view plays one half of the model's clip and stops.
 * Until the first tap the whole clip loops (that is also all iOS Quick Look shows).
 *  - villa: clip "Vorfuehrung", house opens 2 → 7 s, closes 13 → 18 s
 *  - ohr:   clip "Schnitt", section opens 1 → 3.6 s, closes 6.5 → 9.1 s
 */
const ANIMATED: Record<string, { clip: string; open: readonly number[]; close: readonly number[]; on: string; off: string; src?: string; config: string; alt: string; orbit: string; color: readonly string[] }> = {
  greifer: { clip: 'Greifer', open: [1, 4.6], close: [9, 12.6], on: 'Zusammenbauen', off: 'Innenleben zeigen',
    config: 'Parallelgreifer · 5-fach vergrößert auf dem Messetisch', alt: 'Pneumatischer Parallelgreifer als AR-Exponat auf einem Messetisch', orbit: '35deg 70deg auto', color: ['#2A2B2E', '#FF6A1A'] },
  schaedel: { clip: 'Schaedel', open: [1, 3.6], close: [6.5, 9.1], on: 'Schädeldecke schließen', off: 'Schädeldecke öffnen', src: SKULL_SRC,
    config: 'Schädel mit Gehirn · Originalgröße', alt: 'Schädel mit aufklappbarer Schädeldecke und Gehirn in 3D', orbit: '-40deg 70deg auto', color: ['#0F1B17', '#A8E6D1'] },
  villa: { src: VILLA_SRC, clip: 'Vorfuehrung', open: [2, 7], close: [13, 18], on: 'Haus schließen', off: 'Erdgeschoss ansehen',
    config: 'Stadtvilla · Maßstab ca. 1:30', alt: 'Architektenmodell einer Stadtvilla in 3D', orbit: '30deg 62deg auto', color: ['#1D1C1A', '#F2F0EC'] },
  ohr: { clip: 'Schnitt', open: [1, 3.6], close: [6.5, 9.1], on: 'Schnitt schließen', off: 'Schnitt öffnen',
    config: 'Ohrmodell · etwa 6-fach vergrößert', alt: 'Vergrößertes Ohrmodell mit Schnitt in 3D', orbit: '35deg 70deg auto', color: ['#0F1B17', '#A8E6D1'] },
} as const;
type Animated = string;

function animButton(mv: ModelViewer, kind: Animated) {
  const a = ANIMATED[kind];
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ar-anim-btn'; btn.textContent = a.off;
  btn.style.cssText = `position:absolute;left:50%;bottom:24px;transform:translateX(-50%);padding:14px 22px;border:0;border-radius:999px;background:${a.color[0]};color:${a.color[1]};font:600 15px/1 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);z-index:2`;
  let open = false, stopAt = 0, raf = 0;
  const watch = () => {
    if (mv.currentTime >= stopAt) { mv.pause(); mv.currentTime = stopAt; return; }
    raf = requestAnimationFrame(watch);
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    cancelAnimationFrame(raf);
    open = !open;
    const [from, to] = open ? a.open : a.close;
    mv.currentTime = from; stopAt = to;
    mv.play(); raf = requestAnimationFrame(watch);
    btn.textContent = open ? a.on : a.off;
  });
  mv.appendChild(btn);
}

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

  const anim = (view.dataset.kind ?? '') in ANIMATED ? ANIMATED[view.dataset.kind as Animated] : null;

  const stat = STATIC[view.dataset.kind ?? ''] ?? null;
  async function open() {
    const c = anim ? { mat: '', matLabel: anim.config, len: undefined } : stat ? { mat: '', matLabel: stat.config, len: undefined } : current();
    config.textContent = [c.matLabel, c.len ? `${c.len} cm` : ''].filter(Boolean).join(' · ');
    status.textContent = '3D-Modell wird vorbereitet …';
    startBtn.hidden = true; qrBox.hidden = true;
    modal!.showModal();
    try {
      let src = anim?.src ?? stat?.src ?? '';
      if (anim?.src || stat) await import('@google/model-viewer');
      else {
        const [buf] = await Promise.all([exportGlb(), import('@google/model-viewer')]);
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(new Blob([buf], { type: 'model/gltf-binary' }));
        src = url;
      }
      stage.innerHTML = '';
      const mv = document.createElement('model-viewer') as ModelViewer;
      Object.entries({
        src, alt: anim ? anim.alt : stat ? stat.alt : 'Konfiguriertes Modell in 3D',
        ...(anim ? { autoplay: '', 'animation-name': anim.clip, 'camera-orbit': anim.orbit } : {}), ar: '', 'ar-modes': 'webxr quick-look scene-viewer', 'ar-scale': 'fixed',
        'ar-placement': 'floor', 'camera-controls': '', 'auto-rotate': '', 'shadow-intensity': '1', exposure: '1.05',
        'interaction-prompt': 'none',
      }).forEach(([k, v]) => mv.setAttribute(k, v));
      if (!mv.hasAttribute('camera-orbit')) mv.setAttribute('camera-orbit', '35deg 70deg auto');
      if (anim) animButton(mv, view!.dataset.kind as Animated);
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
