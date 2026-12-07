import * as THREE from 'three';

/**
 * Anatomical ear model (Medizin & Dental): a block cut out of the side of the head with the pinna on
 * its outer face. The block is built as two halves along the section plane x = 0, so the "cut" is
 * simply the front half moving away — no clipping planes, which keeps it exportable as GLB for AR.
 *
 * Local units ≈ 1 = 6 cm of anatomy. Outer skin face at z = 0, ear canal along −z.
 *   ear canal 0 … −0.62, eardrum at −0.625, middle ear cavity −0.62 … −0.80, inner ear behind.
 *
 * Exploding moves the ear canal lining, the eardrum and the three ossicles along the canal axis
 * (and slightly out of the section plane, so nothing disappears in the bone).
 */

export type EarPart = 'gehoergang' | 'trommelfell' | 'knoechelchen';
export const EAR_PARTS: Record<EarPart, { label: string; text: string }> = {
  gehoergang: {
    label: 'Gehörgang',
    text: 'Leitet den Schall von der Ohrmuschel nach innen, beim Erwachsenen rund 2,5 cm lang. Hier bildet sich Ohrenschmalz, und hier schaut die Ärztin mit dem Otoskop hinein.',
  },
  trommelfell: {
    label: 'Trommelfell',
    text: 'Die dünne Membran am Ende des Gehörgangs schwingt mit dem Schall und gibt die Bewegung an die Gehörknöchelchen weiter. Bei einer Mittelohrentzündung kann sie gerötet sein und sich nach außen wölben.',
  },
  knoechelchen: {
    label: 'Gehörknöchelchen',
    text: 'Hammer, Amboss und Steigbügel sind die kleinsten Knochen des Körpers. Sie verstärken die Schwingung des Trommelfells und übertragen sie ins Innenohr.',
  },
};

const W = 0.55, H = 0.5, D = 0.95;          // half width, half height, depth of the head section
const R = 0.07;                              // ear canal radius
const TM = 0.625;                            // eardrum depth
const CAV = { d: 0.71, y: -0.005, ad: 0.09, ay: 0.165, ax: 0.1 };  // middle ear cavity (ellipsoid)

/** Section colours, painted along the depth axis: skin, soft tissue/cartilage, temporal bone. */
function sectionTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d')!;
  const px = (d: number) => (d / D) * 512;
  g.fillStyle = '#ecd9bf'; g.fillRect(0, 0, 512, 512);                               // bone
  // porous bone
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    const x = px(0.36) + rnd() * (512 - px(0.36)), y = rnd() * 512, r = 0.8 + rnd() * 2.6;
    g.fillStyle = `rgba(176,148,112,${0.12 + rnd() * 0.2})`;
    g.beginPath(); g.ellipse(x, y, r * 1.4, r, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
  const soft = g.createLinearGradient(px(0.04), 0, px(0.36), 0);
  soft.addColorStop(0, '#f2c3b0'); soft.addColorStop(1, '#f4d2c2');
  g.fillStyle = soft; g.fillRect(px(0.04), 0, px(0.32), 512);                       // soft tissue
  g.strokeStyle = 'rgba(214,150,132,.35)'; g.lineWidth = 1;
  for (let y = 6; y < 512; y += 11) { g.beginPath(); g.moveTo(px(0.05), y); g.bezierCurveTo(px(0.15), y + 6, px(0.25), y - 6, px(0.35), y + 2); g.stroke(); }
  g.fillStyle = '#e09f88'; g.fillRect(0, 0, px(0.04), 512);                          // skin
  g.fillStyle = 'rgba(150,110,80,.35)'; g.fillRect(px(0.36) - 1.5, 0, 3, 512);       // bone boundary
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Section face at x = 0 with the ear canal and the middle ear cavity cut out. Shape coords: (depth, y). */
function capGeometry() {
  const sh = new THREE.Shape();
  sh.moveTo(0, -H); sh.lineTo(D, -H); sh.lineTo(D, H); sh.lineTo(0, H); sh.lineTo(0, R);
  const t1 = Math.PI - Math.asin((R - CAV.y) / CAV.ay);
  const t2 = -Math.PI + Math.asin((R + CAV.y) / CAV.ay);
  sh.lineTo(CAV.d + CAV.ad * Math.cos(t1), R);
  for (let i = 1; i <= 48; i++) {
    const t = t1 + ((t2 - t1) * i) / 48;
    sh.lineTo(CAV.d + CAV.ad * Math.cos(t), CAV.y + CAV.ay * Math.sin(t));
  }
  sh.lineTo(0, -R);
  sh.closePath();
  const geo = new THREE.ShapeGeometry(sh, 24);
  // depth runs along −z, the face looks along +x
  geo.rotateY(Math.PI / 2);
  return geo;
}

/** Five faces of one half of the head block (the face on the section plane is the cap). */
function halfBlock(side: -1 | 1) {
  const geo = new THREE.BoxGeometry(W, 2 * H, D);
  geo.translate((side * W) / 2, 0, -D / 2);
  const skip = side < 0 ? 0 : 1; // BoxGeometry groups: +x, −x, +y, −y, +z, −z
  const idx = geo.index!.array;
  const keep: number[] = [];
  geo.groups.forEach((g, gi) => { if (gi !== skip) for (let i = g.start; i < g.start + g.count; i++) keep.push(idx[i]); });
  geo.setIndex(keep);
  geo.clearGroups();
  return geo;
}

function tube(points: [number, number, number][], r: number, closed = false) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed), 64, r, 12, closed);
}

function capsule(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(len - 2 * r, 0.001), 6, 14), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

export interface EarModel {
  root: THREE.Group;
  /** meshes per labelled part, for highlighting and picking */
  parts: Record<EarPart, THREE.Mesh[]>;
  /** label anchor in model space for each part (follows the explosion) */
  anchor(p: EarPart): THREE.Vector3;
  /** 0 = closed head, 1 = section open. mode 'fade' for the page, 'scale' (GLB-friendly) for AR */
  setCut(v: number, mode?: 'fade' | 'scale'): void;
  /** 0 = assembled, 1 = exploded along the canal axis */
  setExplode(v: number): void;
  /** 10-second clip for AR: open 1 → 3.6 s, hold, close 6.5 → 9.1 s */
  clip(): THREE.AnimationClip;
}

export const EAR_CLIP = { open: [1, 3.6] as const, close: [6.5, 9.1] as const, length: 10 };

export function buildEar(): EarModel {
  const root = new THREE.Group();
  const model = new THREE.Group();
  root.add(model);

  const skin = new THREE.MeshPhysicalMaterial({ color: '#dda186', roughness: 0.55, sheen: 0.5, sheenColor: new THREE.Color('#ffd9c6'), sheenRoughness: 0.6 });
  const block = new THREE.MeshPhysicalMaterial({ color: '#e3ae94', roughness: 0.6, sheen: 0.35, sheenColor: new THREE.Color('#ffe2d4') });
  const section = new THREE.MeshStandardMaterial({ map: sectionTexture(), roughness: 0.85, side: THREE.DoubleSide });
  section.map!.repeat.set(1 / D, 1 / (2 * H)); section.map!.offset.set(0, 0.5);
  const channel = new THREE.MeshStandardMaterial({ color: '#d99484', roughness: 0.7, side: THREE.DoubleSide });
  const cavity = new THREE.MeshStandardMaterial({ color: '#c98579', roughness: 0.8, side: THREE.DoubleSide });
  const opening = new THREE.MeshStandardMaterial({ color: '#5b2c24', roughness: 0.9, side: THREE.DoubleSide });
  const lining = new THREE.MeshPhysicalMaterial({ color: '#d9806f', roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.4, side: THREE.DoubleSide });
  const drum = new THREE.MeshPhysicalMaterial({ color: '#efe3d6', roughness: 0.3, clearcoat: 0.6, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const bone = new THREE.MeshPhysicalMaterial({ color: '#f5ecda', roughness: 0.42, clearcoat: 0.35 });
  const inner = new THREE.MeshPhysicalMaterial({ color: '#dc93ad', roughness: 0.45, clearcoat: 0.3 });

  const cap = capGeometry();
  // ---- back half (stays) ----
  const back = new THREE.Group(); back.name = 'Hinterhaelfte'; model.add(back);
  back.add(new THREE.Mesh(halfBlock(-1), block));
  back.add(new THREE.Mesh(cap, section));
  const chB = new THREE.Mesh(new THREE.CylinderGeometry(R, R, TM, 32, 1, true, Math.PI, Math.PI).rotateX(Math.PI / 2).translate(0, 0, -TM / 2), channel); back.add(chB);
  const cavB = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20, -Math.PI / 2, Math.PI), cavity);
  cavB.scale.set(CAV.ax, CAV.ay, CAV.ad); cavB.position.set(0, CAV.y, -CAV.d); back.add(cavB);
  const holeB = new THREE.Mesh(new THREE.CircleGeometry(R, 32, Math.PI / 2, Math.PI), opening); holeB.position.z = 0.002; back.add(holeB);

  // ---- front half (moves away for the section) ----
  const front = new THREE.Group(); front.name = 'Vorderhaelfte'; model.add(front);
  const frontMats = [block.clone(), section.clone(), channel.clone(), cavity.clone(), opening.clone()];
  front.add(new THREE.Mesh(halfBlock(1), frontMats[0]));
  front.add(new THREE.Mesh(cap, frontMats[1]));
  front.add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, TM, 32, 1, true, 0, Math.PI).rotateX(Math.PI / 2).translate(0, 0, -TM / 2), frontMats[2]));
  const cavF = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20, Math.PI / 2, Math.PI), frontMats[3]);
  cavF.scale.copy(cavB.scale); cavF.position.copy(cavB.position); front.add(cavF);
  const holeF = new THREE.Mesh(new THREE.CircleGeometry(R, 32, -Math.PI / 2, Math.PI), frontMats[4]); holeF.position.z = 0.002; front.add(holeF);
  const tragus = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 16), skin);
  tragus.scale.set(0.8, 1, 0.55); tragus.position.set(0.105, 0.0, 0.012); front.add(tragus);

  // ---- pinna (on the back half, it sits behind the canal) ----
  const pinna = new THREE.Group(); pinna.name = 'Ohrmuschel';
  pinna.position.set(-0.07, 0, 0); pinna.rotation.y = 0.32; back.add(pinna);
  const off = new THREE.Vector2(0.07, 0); // outline is drawn in head coordinates, pinna pivots at x = −0.07
  const outline = [
    [0.05, 0.1], [0.04, 0.22], [-0.02, 0.33], [-0.12, 0.37], [-0.22, 0.31], [-0.27, 0.18], [-0.26, 0.03], [-0.21, -0.11],
    [-0.15, -0.24], [-0.1, -0.33], [-0.03, -0.34], [0.01, -0.27], [0.02, -0.15], [-0.07, -0.085], [-0.095, 0], [-0.075, 0.09],
  ].map(([x, y]) => new THREE.Vector2(x, y).add(off));
  const plateShape = new THREE.Shape(new THREE.SplineCurve([...outline, outline[0]]).getPoints(90));
  const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(plateShape, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 4, curveSegments: 60 }), skin);
  pinna.add(plate);
  const rim = [[0.05, 0.1], [0.04, 0.22], [-0.02, 0.33], [-0.12, 0.37], [-0.22, 0.31], [-0.27, 0.18], [-0.26, 0.03], [-0.21, -0.11], [-0.15, -0.22]] as const;
  pinna.add(new THREE.Mesh(tube(rim.map(([x, y]) => [x + off.x, y, 0.045] as [number, number, number]), 0.026), skin));
  const anti = [[-0.03, 0.26], [-0.12, 0.27], [-0.19, 0.16], [-0.18, 0.03], [-0.13, -0.1]] as const;
  pinna.add(new THREE.Mesh(tube(anti.map(([x, y]) => [x + off.x, y, 0.042] as [number, number, number]), 0.017), skin));
  const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.075, 28, 18), skin);
  lobe.scale.set(0.95, 1, 0.42); lobe.position.set(-0.06 + off.x, -0.27, 0.03); pinna.add(lobe);

  // ---- ear canal lining (part "Gehörgang") ----
  const canal = new THREE.Group(); canal.name = 'Gehoergang'; model.add(canal);
  const canalMesh = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.93, R * 0.86, TM - 0.01, 40, 1, true).rotateX(Math.PI / 2).translate(0, 0, -TM / 2), lining);
  canal.add(canalMesh);
  const canalRim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.93, 0.007, 10, 40), lining); canalRim.position.z = -0.006; canal.add(canalRim);

  // ---- eardrum ----
  const drumG = new THREE.Group(); drumG.name = 'Trommelfell'; drumG.position.set(0, 0, -TM); drumG.rotation.x = 0.28; model.add(drumG);
  const drumMesh = new THREE.Mesh(new THREE.ConeGeometry(0.084, 0.024, 48, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.012), drum);
  const drumRing = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.006, 10, 48), new THREE.MeshPhysicalMaterial({ color: '#e5d2c3', roughness: 0.4 }));
  drumG.add(drumMesh, drumRing);

  // ---- ossicles ----
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const hammer = new THREE.Group(); hammer.name = 'Hammer'; model.add(hammer);
  hammer.add(capsule(v(0, -0.01, -0.645), v(0, 0.11, -0.662), 0.009, bone));
  const hHead = new THREE.Mesh(new THREE.SphereGeometry(0.03, 24, 16), bone); hHead.position.set(0, 0.135, -0.668); hammer.add(hHead);
  hammer.add(capsule(v(0, 0.12, -0.66), v(0.018, 0.105, -0.652), 0.006, bone));
  const anvil = new THREE.Group(); anvil.name = 'Amboss'; model.add(anvil);
  const aBody = new THREE.Mesh(new THREE.SphereGeometry(0.029, 24, 16), bone); aBody.scale.set(1, 1.1, 1.25); aBody.position.set(0, 0.132, -0.712); anvil.add(aBody);
  anvil.add(capsule(v(0, 0.12, -0.726), v(0, 0.038, -0.748), 0.0085, bone));
  anvil.add(capsule(v(0, 0.145, -0.72), v(0, 0.165, -0.765), 0.008, bone));
  const stirrup = new THREE.Group(); stirrup.name = 'Steigbuegel'; model.add(stirrup);
  const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), bone); sHead.position.set(0, 0.032, -0.756); stirrup.add(sHead);
  [-1, 1].forEach((s) => stirrup.add(new THREE.Mesh(tube([[0, 0.032, -0.758], [0, 0.032 + s * 0.016, -0.772], [0, 0.032 + s * 0.022, -0.792]], 0.0045), bone)));
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.056, 0.007), bone); foot.position.set(0, 0.032, -0.795); stirrup.add(foot);

  // ---- inner ear (context, fixed) ----
  const innerG = new THREE.Group(); innerG.name = 'Innenohr'; model.add(innerG);
  const spiral: [number, number, number][] = [];
  for (let i = 0; i <= 80; i++) {
    const t = i / 80, a = t * Math.PI * 2 * 2.5, r = 0.062 * (1 - t * 0.72);
    spiral.push([0.012 + t * 0.035, -0.085 + r * Math.sin(a), -0.875 + r * Math.cos(a)]);
  }
  innerG.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiral.map((p) => new THREE.Vector3(...p))), 160, 0.016, 12), inner));
  const vest = new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 14), inner); vest.position.set(0, 0.0, -0.83); innerG.add(vest);
  [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]].forEach(([rx, ry, rz], i) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 10, 40, Math.PI * 1.6), inner);
    t.rotation.set(rx, ry, rz); t.position.set(0, 0.07 - i * 0.004, -0.86 - i * 0.01); innerG.add(t);
  });

  model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  drumMesh.castShadow = false;

  const parts: Record<EarPart, THREE.Mesh[]> = { gehoergang: [], trommelfell: [], knoechelchen: [] };
  const tag = (g: THREE.Object3D, p: EarPart) => g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.userData.part = p; parts[p].push(m); } });
  tag(canal, 'gehoergang'); tag(drumG, 'trommelfell'); [hammer, anvil, stirrup].forEach((g) => tag(g, 'knoechelchen'));
  // own material copies so highlighting stays local
  (Object.values(parts).flat()).forEach((m) => (m.material = (m.material as THREE.Material).clone()));

  // explosion: along the canal axis, lifted a little out of the section plane
  const LIFT = 0.11;
  const moves = [
    { o: canal, off: v(LIFT, 0, 0.17) },
    { o: drumG, off: v(LIFT, 0, 0.1) },
    { o: hammer, off: v(LIFT, 0, 0.025) },
    { o: anvil, off: v(LIFT, 0, -0.03) },
    { o: stirrup, off: v(LIFT, 0, -0.085) },
  ].map((m) => ({ ...m, base: m.o.position.clone() }));

  let ex = 0;
  const setExplode = (e: number) => { ex = e; moves.forEach((m) => m.o.position.copy(m.base).addScaledVector(m.off, e)); };
  const setCut = (c: number, mode: 'fade' | 'scale' = 'fade') => {
    front.visible = c < 0.999;
    if (mode === 'fade') {
      front.position.x = 0.18 * c;
      front.scale.setScalar(1);
      frontMats.forEach((m) => { m.transparent = c > 0.001; m.opacity = 1 - c; m.depthWrite = c < 0.5; });
      (tragus.material as THREE.Material).transparent = false;
      tragus.visible = c < 0.6;
    } else {
      front.position.x = 0.35 * c;
      front.scale.setScalar(Math.max(c < 0.6 ? 1 : 1 - (c - 0.6) / 0.4, 0.001));
    }
  };

  const anchors: Record<EarPart, THREE.Vector3> = {
    gehoergang: v(0.02, R + 0.03, -0.36),
    trommelfell: v(0.03, 0.095, -TM + 0.02),
    knoechelchen: v(0.02, 0.19, -0.72),
  };
  const anchorOf: Record<EarPart, number> = { gehoergang: 0, trommelfell: 1, knoechelchen: 3 };
  const anchor = (p: EarPart) => anchors[p].clone().addScaledVector(moves[anchorOf[p]].off, ex);

  const clip = () => {
    const ease = (x: number) => { x = Math.min(Math.max(x, 0), 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
    const cutAt = (t: number) => (t < 7.7 ? ease((t - 1) / 1.4) : 1 - ease((t - 7.7) / 1.4));
    const exAt = (t: number) => (t < 6.5 ? ease((t - 2.6) / 1.0) : 1 - ease((t - 6.5) / 1.0));
    const times: number[] = [];
    for (let t = 0; t <= EAR_CLIP.length + 1e-6; t += 1 / 24) times.push(+t.toFixed(4));
    const fp: number[] = [], fs: number[] = [];
    const mp: number[][] = moves.map(() => []);
    times.forEach((t) => {
      const c = cutAt(t), e = exAt(t);
      const s = Math.max(c < 0.6 ? 1 : 1 - (c - 0.6) / 0.4, 0.001);
      fp.push(0.35 * c, 0, 0); fs.push(s, s, s);
      moves.forEach((m, i) => { const p = m.base.clone().addScaledVector(m.off, e); mp[i].push(p.x, p.y, p.z); });
    });
    return new THREE.AnimationClip('Schnitt', EAR_CLIP.length, [
      new THREE.VectorKeyframeTrack(`${front.name}.position`, times, fp),
      new THREE.VectorKeyframeTrack(`${front.name}.scale`, times, fs),
      ...moves.map((m, i) => new THREE.VectorKeyframeTrack(`${m.o.name}.position`, times, mp[i])),
    ]);
  };

  return { root, parts, anchor, setCut, setExplode, clip };
}
