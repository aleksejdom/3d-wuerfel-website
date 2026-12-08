import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { brushedMap, speckleMap, typePlate } from './pbr';

/**
 * Pneumatic parallel gripper (Metall & Maschinenbau), built in millimetres (1 mm = S).
 *
 * Mechanics: compressed air pushes the piston down; the wedge hook on the piston rod converts the
 * stroke into the transverse motion of the two jaws, which run on a hardened T-slot guide.
 * Pose:
 *  - lift   gripper height above the pick position (mm)
 *  - stroke 0 = jaws open (piston up) … 1 = jaws closed on the workpiece (piston down)
 *  - explode 0 … 1: cap moves up, the two housing halves move apart (front / back)
 *  - carry  whether the workpiece moves with the gripper
 * With `stand` the gripper hangs from a linear axis on a trade-fair plinth (AR exhibit).
 */

export const S = 0.01;
export type GripPart = 'gehaeuse' | 'kolben' | 'fuehrung' | 'backen';
export const GRIP_PARTS: Record<GripPart, { label: string; text: string }> = {
  gehaeuse: { label: 'Gehäuse', text: 'Zweiteiliges Aluminiumgehäuse, hart eloxiert. Es nimmt Zylinder und Führung auf und leitet die Greifkraft in den Roboterflansch.' },
  kolben: { label: 'Kolben', text: 'Druckluft schiebt den Kolben nach unten. Der Keilhaken an der Kolbenstange setzt den Hub über Schrägflächen in die Querbewegung der Backen um.' },
  fuehrung: { label: 'Führung', text: 'Die gehärtete T-Nut-Führung hält beide Backen spielfrei auf einer Achse, damit sie exakt parallel und mittig schließen.' },
  backen: { label: 'Greifbacken', text: 'Die Backen laufen synchron aufeinander zu. Austauschbare Greiferfinger mit Prismenauflage passen sich dem Werkstück an.' },
};

export interface Pose { lift: number; stroke: number; explode: number; carry: boolean }
export const UP = 30;   // lift (mm) when carrying

const v = (x: number, y: number, z: number) => new THREE.Vector3(x * S, y * S, z * S);

function box(w: number, h: number, d: number, x: number, y0: number, z: number, mat: THREE.Material, r = 0.8) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w * S, h * S, d * S, 3, Math.min(r, w / 2, h / 2, d / 2) * S), mat);
  m.position.set(x * S, (y0 + h / 2) * S, z * S);
  return m;
}
function cyl(r: number, h: number, x: number, y0: number, z: number, mat: THREE.Material, seg = 40) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, h * S, seg), mat);
  m.position.set(x * S, (y0 + h / 2) * S, z * S);
  return m;
}

export interface GripperModel {
  root: THREE.Group;
  parts: Record<GripPart, THREE.Mesh[]>;
  anchor(p: GripPart): THREE.Vector3;
  setPose(p: Pose): void;
  /** AR clip "Greifer" (13 s), see GRIP_CLIP */
  clip(): THREE.AnimationClip;
}

/** AR timeline: place + open the housing 1 → 4.6 s, jaws demo 5 → 8.4 s, assemble + pick 9 → 12.6 s */
export const GRIP_CLIP = { open: [1, 4.6] as const, close: [9, 12.6] as const, length: 13 };

export function gripPoseAt(t: number): Pose {
  const e = (a: number, b: number) => { const x = Math.min(Math.max((t - a) / (b - a), 0), 1); return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };
  let lift = UP, stroke = 1, explode = 0, carry = true;
  if (t < 9) {
    lift = UP - UP * e(1, 1.8) + UP * e(2.2, 3.0);
    stroke = 1 - e(1.8, 2.2);
    carry = t < 1.9;
    explode = e(3.0, 4.2);
    if (t >= 5) stroke = e(5, 5.6) - e(6.4, 7.0) + e(7.0, 7.8) - e(7.8, 8.4);
  } else {
    explode = 1 - e(9, 10.2);
    lift = UP - UP * e(10.2, 11) + UP * e(11.4, 12.2);
    stroke = e(11, 11.4);
    carry = t > 11.35;
  }
  return { lift, stroke, explode, carry };
}

export function buildGripper(opts: { stand?: boolean } = {}): GripperModel {
  const root = new THREE.Group();
  const model = new THREE.Group(); model.name = 'Greifer_Modell';
  root.add(model);

  // machined, anodised and coated surfaces with real micro structure (scratches, speckle, brushing)
  const brushed = brushedMap(), speck = speckleMap(), peel = speckleMap('peel', 0.5);
  const turned = brushed.clone(); turned.repeat.set(1, 6); turned.needsUpdate = true;
  const alu = new THREE.MeshPhysicalMaterial({ color: '#c7cacf', metalness: 1, roughness: 0.42, roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.25, anisotropy: 0.65, envMapIntensity: 1.2 });
  const aluInner = new THREE.MeshPhysicalMaterial({ color: '#9ea4aa', metalness: 1, roughness: 0.5, roughnessMap: speck, side: THREE.DoubleSide });
  const dark = new THREE.MeshPhysicalMaterial({ color: '#232528', metalness: 0.55, roughness: 0.48, roughnessMap: speck, bumpMap: speck, bumpScale: 0.15 });
  const steel = new THREE.MeshPhysicalMaterial({ color: '#e3e5e8', metalness: 1, roughness: 0.26, roughnessMap: turned, bumpMap: turned, bumpScale: 0.2, anisotropy: 0.85, envMapIntensity: 1.3 });
  const hard = new THREE.MeshPhysicalMaterial({ color: '#7c8289', metalness: 1, roughness: 0.38, roughnessMap: speck, bumpMap: speck, bumpScale: 0.12 });
  const orange = new THREE.MeshPhysicalMaterial({ color: '#f2621a', metalness: 0, roughness: 0.55, bumpMap: peel, bumpScale: 0.35, clearcoat: 0.35, clearcoatRoughness: 0.45 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.75, bumpMap: speck, bumpScale: 0.1 });
  const hose = new THREE.MeshPhysicalMaterial({ color: '#2f6fd6', roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2, transmission: 0.12, thickness: 0.02 });
  const robot = new THREE.MeshPhysicalMaterial({ color: '#e9e8e4', roughness: 0.55, bumpMap: peel, bumpScale: 0.25, clearcoat: 0.25, clearcoatRoughness: 0.5 });

  // ---- moving gripper unit (lift) ----
  const unit = new THREE.Group(); unit.name = 'Greifer'; model.add(unit);

  // housing halves (front z > 0, back z < 0): outer wall, side walls, top web; open towards the middle
  const half = (side: 1 | -1, name: string) => {
    const g = new THREE.Group(); g.name = name;
    g.add(box(64, 36, 5, 0, 8, side * 17.5, alu));
    g.add(box(6, 36, 15, -29, 8, side * 7.5, alu, 0.5));
    g.add(box(6, 36, 15, 29, 8, side * 7.5, alu, 0.5));
    g.add(box(52, 5, 15, 0, 39, side * 7.5, alu, 0.5));
    // half of the cylinder bore
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(15.5 * S, 15.5 * S, 22 * S, 40, 1, true, side > 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI), aluInner);
    bore.position.set(0, 29 * S, 0); g.add(bore);
    // engraved line + screws on the outside
    [-22, 22].forEach((x) => [14, 38].forEach((y) => {
      const s = cyl(2.6, 1.4, x, 0, 0, steel, 24); s.rotation.x = Math.PI / 2; s.position.set(x * S, y * S, side * 20.5 * S); g.add(s);
      const hex = new THREE.Mesh(new THREE.CylinderGeometry(1.15 * S, 1.15 * S, 0.4 * S, 6), rubber); hex.rotation.x = Math.PI / 2; hex.position.set(x * S, y * S, side * 21.1 * S); g.add(hex);
    }));
    // chamfered relief groove along the housing
    g.add(box(56, 0.8, 0.6, 0, 26, side * 20.15, aluInner, 0.2));
    if (side > 0) {
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(32 * S, 11 * S), new THREE.MeshStandardMaterial({ map: typePlate(['PGN 64-1', 'p max 8 bar  ·  F 1.350 N', 'Hub 2 x 4,5 mm  ·  IP 40']), transparent: true, roughness: 0.6, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }));
      plate.position.set(0, 18.5 * S, 20.06 * S); g.add(plate);
    }
    return g;
  };
  const front = half(1, 'Gehaeuse_vorn'); unit.add(front);
  const back = half(-1, 'Gehaeuse_hinten'); unit.add(back);

  // cap with air ports, robot flange and wrist
  const cap = new THREE.Group(); cap.name = 'Deckel'; unit.add(cap);
  cap.add(box(64, 8, 40, 0, 44, 0, dark, 1.6));
  [-12, 12].forEach((x, i) => {
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(3.4 * S, 3.4 * S, 3 * S, 6), steel);
    nut.rotation.x = Math.PI / 2; nut.position.set(x * S, 48 * S, 21.5 * S); cap.add(nut);
    const pts = [v(x, 48, 23), v(x, 48, 28), v(x, 56, 31), v(x * 0.6, 74, 24 + i * 3), v(x * 0.4, 92, 19)];
    cap.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 2.2 * S, 12), hose));
  });
  cap.add(cyl(21, 6, 0, 52, 0, dark));
  cap.add(cyl(18, 42, 0, 58, 0, robot));
  cap.add(cyl(18.3, 4, 0, 66, 0, orange));

  // piston + rod + wedge hook (moves with stroke)
  const piston = new THREE.Group(); piston.name = 'Kolben'; unit.add(piston);
  piston.add(cyl(14.6, 7, 0, 0, 0, steel));
  const seal = new THREE.Mesh(new THREE.TorusGeometry(14.6 * S, 1.1 * S, 10, 48), rubber); seal.rotation.x = Math.PI / 2; seal.position.y = 3.5 * S; piston.add(seal);
  piston.add(cyl(5, 6, 0, -6, 0, steel, 24));
  const wedge = new THREE.Shape([new THREE.Vector2(-13, -19), new THREE.Vector2(13, -19), new THREE.Vector2(7, -3), new THREE.Vector2(-7, -3)].map((p) => p.multiplyScalar(S)));
  const wedgeGeo = new THREE.ExtrudeGeometry(wedge, { depth: 12 * S, bevelEnabled: true, bevelThickness: 0.6 * S, bevelSize: 0.6 * S, bevelSegments: 2 });
  wedgeGeo.translate(0, 0, -6 * S);
  piston.add(new THREE.Mesh(wedgeGeo, hard));

  // guide rail (fixed in the housing)
  const guide = new THREE.Group(); guide.name = 'Fuehrung'; unit.add(guide);
  guide.add(box(58, 6, 18, 0, 14, 0, hard, 0.6));
  guide.add(box(58, 2, 8, 0, 12, 0, steel, 0.4));

  // jaws + fingers
  const jaws: THREE.Group[] = [];
  [-1, 1].forEach((side) => {
    const j = new THREE.Group(); j.name = side < 0 ? 'Backe_links' : 'Backe_rechts'; unit.add(j);
    j.add(box(20, 12, 16, side * 10, 2, 0, hard, 0.6));               // carriage in the guide
    j.add(box(10, 34, 14, side * 5, -32, 0, orange, 1.2));             // finger
    j.userData.side = side;
    jaws.push(j);
  });

  // ---- workpiece + fixture (fixed, workpiece carried while gripped) ----
  const fixture = new THREE.Group(); fixture.name = 'Aufnahme'; model.add(fixture);
  fixture.add(box(80, 6, 50, 0, -46, 0, dark, 1.4));
  fixture.add(cyl(13, 2, 0, -42, 0, steel));
  const part = new THREE.Group(); part.name = 'Werkstueck'; model.add(part);
  const prof = [[0, -40], [8.6, -40], [10, -38.6], [10, -24], [8.2, -23], [8.2, -21], [10, -20], [10, -15.4], [8.6, -14], [0, -14]].map(([x, y]) => new THREE.Vector2(x * S, y * S));
  part.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), steel));

  // ---- trade-fair exhibit: plinth + linear axis ----
  if (opts.stand) {
    const white = new THREE.MeshPhysicalMaterial({ color: '#efeee9', roughness: 0.6, bumpMap: peel, bumpScale: 0.2, clearcoat: 0.2, clearcoatRoughness: 0.5 });
    const stand = new THREE.Group(); stand.name = 'Messetisch'; model.add(stand);
    stand.add(box(150, 180, 120, 0, -226, 0, white, 3));
    stand.add(box(151, 6, 121, 0, -64, 0, orange, 1));
    stand.add(box(18, 186, 18, -62, -46, -42, dark, 2));               // column
    stand.add(box(10, 150, 6, -62, -30, -32, steel, 1));               // linear rail
    const carriage = new THREE.Group(); carriage.name = 'Schlitten'; unit.add(carriage);
    carriage.add(box(26, 24, 12, -62, 92, -28, dark, 2));
    carriage.add(box(70, 10, 12, -30, 104, -28, dark, 2));             // arm to the wrist
    carriage.add(box(20, 10, 34, 0, 104, -11, dark, 2));
  }

  model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });

  const parts: Record<GripPart, THREE.Mesh[]> = { gehaeuse: [], kolben: [], fuehrung: [], backen: [] };
  const tag = (g: THREE.Object3D, p: GripPart) => g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.userData.part = p; parts[p].push(m); m.material = (m.material as THREE.Material).clone(); } });
  tag(front, 'gehaeuse'); tag(back, 'gehaeuse'); tag(piston, 'kolben'); tag(guide, 'fuehrung'); jaws.forEach((j) => tag(j, 'backen'));

  let pose: Pose = { lift: UP, stroke: 1, explode: 0, carry: true };
  const setPose = (p: Pose) => {
    pose = p;
    unit.position.y = p.lift * S;
    part.position.y = p.carry ? p.lift * S : 0;
    const ex = p.explode;
    front.position.z = 34 * ex * S;
    back.position.z = -34 * ex * S;
    cap.position.y = 26 * ex * S;
    piston.position.y = (31 - 12 * p.stroke) * S;
    jaws.forEach((j) => (j.position.x = j.userData.side * (10 + 4.5 * (1 - p.stroke)) * S));
  };
  setPose(pose);

  const anchor = (k: GripPart) => {
    const y = pose.lift, ex = pose.explode;
    if (k === 'gehaeuse') return v(26, y + 40, 20 + 34 * ex);
    if (k === 'kolben') return v(15, y + 38 - 12 * pose.stroke, 6);
    if (k === 'fuehrung') return v(30, y + 18, 9);
    return v(10 + 4.5 * (1 - pose.stroke) + 20, y + 10, 8);
  };

  const clip = () => {
    const times: number[] = [];
    for (let t = 0; t <= GRIP_CLIP.length + 1e-6; t += 1 / 24) times.push(+t.toFixed(4));
    const tracks: Record<string, number[]> = {};
    const nodes = [unit, part, front, back, cap, piston, ...jaws];
    nodes.forEach((n) => (tracks[n.name] = []));
    times.forEach((t) => { setPose(gripPoseAt(t)); nodes.forEach((n) => tracks[n.name].push(n.position.x, n.position.y, n.position.z)); });
    setPose(gripPoseAt(0));
    return new THREE.AnimationClip('Greifer', GRIP_CLIP.length, nodes.map((n) => new THREE.VectorKeyframeTrack(`${n.name}.position`, times, tracks[n.name])));
  };

  return { root, parts, anchor, setPose, clip };
}
