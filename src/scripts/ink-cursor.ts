import { gsap } from 'gsap';

/**
 * Ink cursor: a black liquid drop that stretches with speed, leaves a short trail of droplets
 * (merged by an SVG goo filter) and inverts what is beneath it (mix-blend-mode: difference).
 * Over links and buttons the drop swells. Only for mouse users; 3D scenes keep their own cursor.
 */
export function initInkCursor() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const root = document.createElement('div');
  root.className = 'ink';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <svg width="0" height="0" style="position:absolute"><filter id="ink-goo"><feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b"/>
    <feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10"/></filter></svg>
    <div class="ink__goo"><i class="ink__main"></i>${'<i class="ink__drop"></i>'.repeat(6)}</div>`;
  document.body.appendChild(root);
  document.documentElement.classList.add('has-ink');

  const main = root.querySelector<HTMLElement>('.ink__main')!;
  const drops = [...root.querySelectorAll<HTMLElement>('.ink__drop')];
  const sizes = [15, 12, 10, 8, 6, 5];
  drops.forEach((d, i) => { d.style.width = d.style.height = `${sizes[i]}px`; });

  const mouse = { x: innerWidth / 2, y: innerHeight / 2 };
  const pos = { x: mouse.x, y: mouse.y };
  const trail = drops.map(() => ({ x: mouse.x, y: mouse.y }));
  const state = { size: 22, show: 0 };
  let hover = false, hidden = false;

  const HOVER = 'a, button, summary, label, [role="button"], .btn, .chip, .picker__opt, .sq, select';
  const NATIVE = '[data-viewer], .stage, [data-drag], input:not([type="range"]):not([type="file"]), textarea';

  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mouse.x = e.clientX; mouse.y = e.clientY;
    const t = e.target as Element;
    const nativeZone = !!t.closest?.(NATIVE);
    const onHover = !nativeZone && !!t.closest?.(HOVER);
    if (nativeZone !== hidden) { hidden = nativeZone; gsap.to(state, { show: hidden ? 0 : 1, duration: 0.25 }); }
    if (onHover !== hover) { hover = onHover; gsap.to(state, { size: hover ? 54 : 22, duration: 0.5, ease: 'elastic.out(1, 0.55)' }); }
    if (state.show === 0 && !hidden) gsap.to(state, { show: 1, duration: 0.3 });
  }, { passive: true });
  document.addEventListener('mouseleave', () => gsap.to(state, { show: 0, duration: 0.25 }));
  addEventListener('pointerdown', () => gsap.to(main, { scale: 0.8, duration: 0.15 }));
  addEventListener('pointerup', () => gsap.to(main, { scale: 1, duration: 0.4, ease: 'elastic.out(1, 0.5)' }));

  gsap.ticker.add(() => {
    const px = pos.x, py = pos.y;
    pos.x += (mouse.x - pos.x) * 0.32;
    pos.y += (mouse.y - pos.y) * 0.32;
    const vx = pos.x - px, vy = pos.y - py;
    const speed = Math.min(Math.hypot(vx, vy), 60);
    const stretch = hover ? 0 : speed / 45;
    const angle = Math.atan2(vy, vx) * 180 / Math.PI;
    const s = state.size;
    main.style.width = main.style.height = `${s}px`;
    main.style.transform = `translate(${pos.x - s / 2}px, ${pos.y - s / 2}px) rotate(${angle}deg) scale(${1 + stretch}, ${1 / (1 + stretch * 0.6)})`;
    // droplets follow each other with increasing lag, so fast moves leave a short trail
    let lead = pos;
    trail.forEach((p, i) => {
      const k = 0.42 - i * 0.045;
      p.x += (lead.x - p.x) * k; p.y += (lead.y - p.y) * k;
      const d = sizes[i];
      drops[i].style.transform = `translate(${p.x - d / 2}px, ${p.y - d / 2}px)`;
      drops[i].style.opacity = hover ? '0' : '1';
      lead = p;
    });
    root.style.opacity = String(state.show);
  });
}
