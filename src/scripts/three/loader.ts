import * as THREE from 'three';

/**
 * Loading state for every 3D stage: three small cubes assembling in the middle of the scene,
 * with the loading progress below. It fades out once the stage has a canvas and nothing is
 * left in three's loading queue (GLB models, textures).
 */
let pending = 0, progress = 0;
const mgr = THREE.DefaultLoadingManager;
const prevStart = mgr.onStart, prevLoad = mgr.onLoad, prevProgress = mgr.onProgress;
mgr.onStart = (u, l, t) => { pending = t - l; prevStart?.(u, l, t); };
mgr.onProgress = (u, l, t) => { pending = t - l; progress = t ? l / t : 1; prevProgress?.(u, l, t); };
mgr.onLoad = () => { pending = 0; progress = 1; prevLoad?.(); };
mgr.onError = () => { pending = Math.max(0, pending - 1); };

export function attachLoader(stage: HTMLElement, label = '3D-Modell lädt') {
  if (stage.querySelector('.ld3d')) return;
  if (getComputedStyle(stage).position === 'static') stage.style.position = 'relative';
  const el = document.createElement('div');
  el.className = 'ld3d';
  el.setAttribute('role', 'status');
  el.innerHTML = `<div class="ld3d__cubes" aria-hidden="true"><i></i><i></i><i></i></div><p class="ld3d__txt">${label}<span class="ld3d__pct"></span></p>`;
  stage.append(el);
  const pct = el.querySelector<HTMLElement>('.ld3d__pct')!;
  let quiet = 0;
  const t = setInterval(() => {
    pct.textContent = pending ? ` ${Math.round(progress * 100)} %` : '';
    const drawn = !!stage.querySelector('canvas');
    quiet = drawn && pending === 0 ? quiet + 1 : 0;
    if (quiet >= 3) {
      clearInterval(t);
      el.classList.add('is-done');
      setTimeout(() => el.remove(), 600);
    }
  }, 150);
}
