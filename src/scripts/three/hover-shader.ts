import * as THREE from 'three';
import { gsap } from 'gsap';

/**
 * GLSL mouse-over effect for images: a soft lens with a ripple and a slight colour split
 * that follows the cursor. The WebGL canvas is only created while the pointer is over the
 * image and is released afterwards, so the page never holds many WebGL contexts at once.
 */
const vert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const frag = /* glsl */ `
  precision highp float;
  uniform sampler2D map;
  uniform vec2 mouse;      // 0..1, y up
  uniform vec2 res;        // element size
  uniform vec2 imgRes;     // image size
  uniform vec2 focus;      // object-position 0..1
  uniform float strength;  // 0..1, eased in/out
  uniform float time;
  varying vec2 vUv;

  uniform float fit;       // 0 = cover (zoomed like the CSS parallax crop), 1 = contain with padding
  uniform vec2 pad;        // padding as a fraction of the element (contain only)
  uniform vec3 bg;         // colour around a contained image

  vec2 cover(vec2 uv) {
    float rs = res.x / res.y, ri = imgRes.x / imgRes.y;
    if (fit > 0.5) {
      vec2 inner = res * (1.0 - 2.0 * pad);
      float rc = inner.x / inner.y;
      vec2 scale = rc > ri ? vec2(rc / ri, 1.0) : vec2(1.0, ri / rc);
      vec2 u = (uv - pad) / (1.0 - 2.0 * pad);
      return (u - 0.5) * scale + 0.5;
    }
    vec2 scale = rs > ri ? vec2(1.0, ri / rs) : vec2(rs / ri, 1.0);
    // the photos sit 116 % tall in their frames (parallax), so their edges never show: match that crop
    scale *= 0.86;
    return (uv - 0.5) * scale + 0.5 + (focus - 0.5) * (1.0 - scale);
  }
  vec4 tex(vec2 uv) {
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(bg, 1.0);
    return texture2D(map, uv);
  }

  void main() {
    vec2 aspect = vec2(res.x / res.y, 1.0);
    vec2 d = (vUv - mouse) * aspect;
    float dist = length(d);
    float lens = exp(-dist * dist * 9.0) * strength;          // bulge around the cursor
    float ripple = sin(dist * 34.0 - time * 5.0) * exp(-dist * 5.0) * strength * 0.006;
    vec2 dir = dist > 0.0001 ? normalize(d) / aspect : vec2(0.0);
    vec2 uv = vUv - (vUv - mouse) * lens * 0.16 + dir * ripple;
    float split = (lens * 0.006 + abs(ripple) * 0.8);
    vec2 cuv = cover(uv);
    float r = tex(cover(uv + dir * split)).r;
    vec4 g = tex(cuv);
    float b = tex(cover(uv - dir * split)).b;
    vec3 col = vec3(r, g.g, b);
    col += lens * 0.05;                                        // a touch of light in the lens
    gl_FragColor = vec4(col, 1.0);
  }
`;

function attach(box: HTMLElement) {
  let renderer: THREE.WebGLRenderer | null = null;
  let mat: THREE.ShaderMaterial | null = null;
  let raf = 0;
  const state = { s: 0, mx: 0.5, my: 0.5, tx: 0.5, ty: 0.5 };
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();

  const currentImg = () =>
    box.querySelector<HTMLImageElement>('img.is-on') ?? box.querySelector<HTMLImageElement>('img');

  const start = () => {
    const img = currentImg();
    if (!img || !img.complete || !img.naturalWidth) return;
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({ alpha: false, antialias: false, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      const c = renderer.domElement;
      c.className = 'fx-canvas';
      c.setAttribute('aria-hidden', 'true');
      Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '1', pointerEvents: 'none', opacity: '0', transition: 'opacity .25s' });
      box.appendChild(c);
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      // no mipmaps: odd image sizes (e.g. 457 × 461) otherwise fail to upload and render black
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      const cs = getComputedStyle(img);
      const pos = cs.objectPosition.split(' ').map((v) => parseFloat(v) / 100);
      const contain = cs.objectFit === 'contain';
      const bgc = new THREE.Color(cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : '#000');
      mat = new THREE.ShaderMaterial({
        vertexShader: vert, fragmentShader: frag,
        uniforms: {
          map: { value: tex }, mouse: { value: new THREE.Vector2(0.5, 0.5) }, res: { value: new THREE.Vector2(1, 1) },
          imgRes: { value: new THREE.Vector2(img.naturalWidth, img.naturalHeight) },
          focus: { value: new THREE.Vector2(pos[0] || 0.5, 1 - (pos[1] || 0.5)) }, strength: { value: 0 }, time: { value: 0 },
          fit: { value: contain ? 1 : 0 },
          pad: { value: new THREE.Vector2(parseFloat(cs.paddingLeft) / box.clientWidth || 0, parseFloat(cs.paddingTop) / box.clientHeight || 0) },
          bg: { value: new THREE.Vector3(bgc.r, bgc.g, bgc.b) },
        },
      });
      scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
      requestAnimationFrame(() => (c.style.opacity = '1'));
    }
    if (!raf) loop();
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    if (!renderer) return;
    (mat!.uniforms.map.value as THREE.Texture).dispose();
    mat!.dispose();
    scene.clear();
    renderer.domElement.remove();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer = null; mat = null;
  };

  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (!renderer || !mat) return;
    const w = box.clientWidth, h = box.clientHeight;
    const size = renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) { renderer.setSize(w, h, false); mat.uniforms.res.value.set(w, h); }
    state.mx += (state.tx - state.mx) * 0.14;
    state.my += (state.ty - state.my) * 0.14;
    mat.uniforms.mouse.value.set(state.mx, state.my);
    mat.uniforms.strength.value = state.s;
    mat.uniforms.time.value = performance.now() / 1000;
    renderer.render(scene, camera);
  };

  const move = (e: PointerEvent) => {
    const r = box.getBoundingClientRect();
    state.tx = (e.clientX - r.left) / r.width;
    state.ty = 1 - (e.clientY - r.top) / r.height;
  };

  box.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    move(e);
    state.mx = state.tx; state.my = state.ty;
    start();
    gsap.to(state, { s: 1, duration: 0.6, ease: 'power2.out', overwrite: true });
  });
  box.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && move(e));
  box.addEventListener('pointerleave', () => {
    gsap.to(state, { s: 0, duration: 0.5, ease: 'power2.inOut', overwrite: true, onComplete: () => {
      if (renderer) { renderer.domElement.style.opacity = '0'; setTimeout(() => state.s === 0 && stop(), 260); }
    } });
  });
  // the shown image changed (material picker): rebuild with the new texture next time
  new MutationObserver(() => { if (renderer) { stop(); if (state.s > 0) start(); } })
    .observe(box, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

export function initHoverShaders(root: ParentNode = document) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll<HTMLElement>('[data-fx]').forEach(attach);
}
