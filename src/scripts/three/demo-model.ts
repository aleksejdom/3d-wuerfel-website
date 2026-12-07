import * as THREE from 'three';
import { makeMaterial } from './materials';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lookMaterial, TILE_LOOKS, type TileLook } from './tiles';
import { houseModel } from './house-model';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export interface Part { mesh: THREE.Mesh; base: THREE.Vector3; offset: THREE.Vector3; skin: boolean; label?: number }
export interface DemoModel { group: THREE.Group; parts: Part[]; size: THREE.Vector3; setMaterial(key: string): void; setLength?(cm: number): void; setTiles?(look: string): void; setCutaway?(on: boolean): void }

const metal = () => new THREE.MeshStandardMaterial({ color: '#2b2b2b', metalness: 0.9, roughness: 0.35 });

/** Procedural sideboard (Schreiner) – every board is its own part so it can explode. */
function sideboard(material: THREE.Material): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const W = 2.4, H = 0.86, D = 0.5, T = 0.04, legH = 0.22;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], off: [number, number, number], skin = true, label?: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(...pos);
    g.add(m);
    parts.push({ mesh: m, base: m.position.clone(), offset: new THREE.Vector3(...off), skin, label });
  };
  const y0 = legH;
  add(new THREE.BoxGeometry(W, T, D), material, [0, y0 + H - T / 2, 0], [0, 0.9, 0], true, 2);         // top
  add(new THREE.BoxGeometry(W, T, D), material, [0, y0 + T / 2, 0], [0, -0.35, 0]);                  // bottom
  add(new THREE.BoxGeometry(T, H, D), material, [-W / 2 + T / 2, y0 + H / 2, 0], [-0.9, 0, 0], true, 0); // left side
  add(new THREE.BoxGeometry(T, H, D), material, [W / 2 - T / 2, y0 + H / 2, 0], [0.9, 0, 0]);         // right side
  add(new THREE.BoxGeometry(W - 2 * T, H - 2 * T, 0.012), material, [0, y0 + H / 2, -D / 2 + 0.006], [0, 0, -0.8]); // back
  add(new THREE.BoxGeometry(T, H - 2 * T, D - 0.02), material, [0, y0 + H / 2, 0], [0, 0, -0.35]);   // divider
  const fw = W / 2 - T * 1.5;
  add(new THREE.BoxGeometry(fw, H - 2 * T - 0.01, 0.02), material, [-W / 4, y0 + H / 2, D / 2 - 0.01], [-0.25, 0, 0.9], true, 1); // door
  const dh = (H - 2 * T - 0.02) / 2;
  add(new THREE.BoxGeometry(fw, dh, 0.02), material, [W / 4, y0 + T + dh / 2 + 0.005, D / 2 - 0.01], [0.25, -0.1, 0.9]);
  add(new THREE.BoxGeometry(fw, dh, 0.02), material, [W / 4, y0 + T + dh * 1.5 + 0.01, D / 2 - 0.01], [0.25, 0.1, 1.2]);
  const m = metal();
  const legGeo = new THREE.CylinderGeometry(0.018, 0.012, legH, 10);
  for (const [x, z] of [[-W / 2 + 0.12, D / 2 - 0.08], [W / 2 - 0.12, D / 2 - 0.08], [-W / 2 + 0.12, -D / 2 + 0.08], [W / 2 - 0.12, -D / 2 + 0.08]])
    add(legGeo, m, [x, legH / 2, z], [x * 0.25, -0.6, z * 0.6], false);
  const handle = new THREE.BoxGeometry(0.24, 0.012, 0.02);
  add(handle, m, [-W / 4, y0 + H - 0.1, D / 2 + 0.012], [-0.25, 0, 1.25], false);
  add(handle, m, [W / 4, y0 + T + dh - 0.06, D / 2 + 0.012], [0.25, -0.1, 1.25], false);
  add(handle, m, [W / 4, y0 + T + dh * 2 - 0.06, D / 2 + 0.012], [0.25, 0.1, 1.55], false);
  return finish(g, parts);
}

/** Abstract technical product (other branches): housing, ring, cap, valve wheel. */
function produkt(material: THREE.Material): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], off: [number, number, number], skin = true, label?: number, rot?: [number, number, number]) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    g.add(m);
    parts.push({ mesh: m, base: m.position.clone(), offset: new THREE.Vector3(...off), skin, label });
  };
  const dark = metal();
  add(new THREE.CylinderGeometry(0.55, 0.6, 0.18, 48), material, [0, 0.09, 0], [0, -0.55, 0]);
  add(new THREE.BoxGeometry(0.9, 0.7, 0.9), material, [0, 0.53, 0], [0, 0, 0], true, 0);
  add(new THREE.TorusGeometry(0.42, 0.04, 16, 48), dark, [0, 0.92, 0], [0, 0.45, 0], false, 1, [Math.PI / 2, 0, 0]);
  add(new THREE.CylinderGeometry(0.36, 0.42, 0.22, 48), material, [0, 1.03, 0], [0, 0.9, 0]);
  add(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 16), dark, [0, 1.34, 0], [0, 1.3, 0], false);
  add(new THREE.TorusGeometry(0.26, 0.035, 12, 40), dark, [0, 1.52, 0], [0, 1.75, 0], false, 2, [Math.PI / 2, 0, 0]);
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 32), material, [0.62, 0.5, 0], [0.8, 0, 0], true, undefined, [0, 0, Math.PI / 2]);
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 32), material, [-0.62, 0.5, 0], [-0.8, 0, 0], true, undefined, [0, 0, Math.PI / 2]);
  return finish(g, parts);
}

/** Flanged gate valve (Metall & Maschinenbau): body, gasket, bonnet, yoke, spindle and handwheel explode upwards. */
function ventil(material: THREE.Material): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], off: [number, number, number], skin = true, label?: number, rot?: [number, number, number]) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    g.add(m);
    parts.push({ mesh: m, base: m.position.clone(), offset: new THREE.Vector3(...off), skin, label });
  };
  const dark = metal();
  const rubber = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.85, metalness: 0 });
  const Y = 0.44, Z90: [number, number, number] = [0, 0, Math.PI / 2];
  // body: pipe run + spherical belly + neck
  const body = new THREE.SphereGeometry(0.36, 48, 32); body.scale(1, 1.08, 0.92);
  add(body, material, [0, Y, 0], [0, 0, 0], true, 0);
  add(new THREE.CylinderGeometry(0.2, 0.2, 1.2, 40), material, [0, Y, 0], [0, 0, 0], true, undefined, Z90);
  add(new THREE.CylinderGeometry(0.21, 0.26, 0.2, 40), material, [0, Y + 0.38, 0], [0, 0, 0]);
  add(new THREE.CylinderGeometry(0.31, 0.31, 0.06, 48), material, [0, Y + 0.5, 0], [0, 0, 0]);
  // flanges with bolt circle
  for (const sx of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 56), material, [sx * 0.62, Y, 0], [sx * 0.38, 0, 0], true, undefined, Z90);
    add(new THREE.CylinderGeometry(0.15, 0.15, 0.09, 40), rubber, [sx * 0.66, Y, 0], [sx * 0.38, 0, 0], false, undefined, Z90);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      add(new THREE.CylinderGeometry(0.026, 0.026, 0.2, 10), dark, [sx * 0.62, Y + Math.sin(a) * 0.33, Math.cos(a) * 0.33], [sx * 0.62, 0, 0], false, undefined, Z90);
    }
  }
  // gasket between body and bonnet
  add(new THREE.TorusGeometry(0.255, 0.022, 14, 56), rubber, [0, Y + 0.54, 0], [0, 0.2, 0], false, 1, [Math.PI / 2, 0, 0]);
  // bonnet with bolts
  add(new THREE.CylinderGeometry(0.31, 0.31, 0.06, 48), material, [0, Y + 0.58, 0], [0, 0.4, 0]);
  add(new THREE.CylinderGeometry(0.13, 0.21, 0.32, 40), material, [0, Y + 0.77, 0], [0, 0.4, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 10), dark, [Math.cos(a) * 0.26, Y + 0.56, Math.sin(a) * 0.26], [Math.cos(a) * 0.16, 0.3, Math.sin(a) * 0.2], false);
  }
  // yoke
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.42, 0.09), material, [sx * 0.12, Y + 1.12, 0], [sx * 0.06, 0.62, 0]);
  add(new THREE.BoxGeometry(0.34, 0.07, 0.11), material, [0, Y + 1.36, 0], [0, 0.62, 0]);
  // spindle
  add(new THREE.CylinderGeometry(0.032, 0.032, 1.05, 16), dark, [0, Y + 1.12, 0], [0, 0.82, 0], false, 2);
  // handwheel: rim, hub, spokes
  add(new THREE.TorusGeometry(0.3, 0.03, 14, 64), dark, [0, Y + 1.55, 0], [0, 1.02, 0], false, undefined, [Math.PI / 2, 0, 0]);
  add(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 20), dark, [0, Y + 1.55, 0], [0, 1.02, 0], false);
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.56, 0.025, 0.04), dark, [0, Y + 1.55, 0], [0, 1.02, 0], false, undefined, [0, (i * Math.PI) / 4, 0]);
  return finish(g, parts);
}

/** Handheld medical device (Medizin & Dental): shell, battery, board, sensor, front frame and display explode forwards. */
function geraet(material: THREE.Material): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], off: [number, number, number], skin = true, label?: number, rot?: [number, number, number]) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    g.add(m);
    parts.push({ mesh: m, base: m.position.clone(), offset: new THREE.Vector3(...off), skin, label });
  };
  const W = 0.62, H = 1.0;
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0d1114', roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 });
  const board = new THREE.MeshStandardMaterial({ color: '#2f6b4f', roughness: 0.55, metalness: 0.15 });
  const chip = new THREE.MeshStandardMaterial({ color: '#1d1f21', roughness: 0.4, metalness: 0.3 });
  const cell = new THREE.MeshStandardMaterial({ color: '#c9ced2', roughness: 0.3, metalness: 0.85 });
  // back shell
  add(new RoundedBoxGeometry(W, H, 0.1, 4, 0.045), material, [0, H / 2, -0.05], [-0.12, 0, -0.62], true, 0);
  // battery
  add(new RoundedBoxGeometry(0.36, 0.4, 0.045, 2, 0.01), cell, [0, 0.3, 0.01], [0.42, -0.12, -0.32], false, 3);
  // circuit board with chips
  add(new THREE.BoxGeometry(0.5, 0.82, 0.016), board, [0, H / 2 + 0.02, 0.04], [0.08, 0, -0.1], false);
  add(new THREE.BoxGeometry(0.12, 0.12, 0.018), chip, [-0.08, 0.66, 0.056], [0.08, 0, -0.1], false);
  add(new THREE.BoxGeometry(0.08, 0.05, 0.018), chip, [0.12, 0.5, 0.056], [0.08, 0, -0.1], false);
  // sensor module at the top
  add(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 32), material, [0, H - 0.08, 0.05], [0.34, 0.3, 0.12], true, 2, [Math.PI / 2, 0, 0]);
  add(new THREE.CylinderGeometry(0.045, 0.045, 0.075, 32), glass, [0, H - 0.08, 0.055], [0.34, 0.3, 0.12], false, undefined, [Math.PI / 2, 0, 0]);
  // front frame and display
  add(new RoundedBoxGeometry(W, H, 0.05, 4, 0.024), material, [0, H / 2, 0.085], [0, 0, 0.36]);
  add(new RoundedBoxGeometry(0.48, 0.6, 0.014, 2, 0.006), glass, [0, 0.55, 0.115], [0.05, 0.05, 0.7], false, 1);
  return finish(g, parts);
}

/** House (Architektur & Immobilien): ground floor, upper floor and gable roof lift apart floor by floor. */
function haus(material: THREE.Material): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], off: [number, number, number], skin = true, label?: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(...pos);
    g.add(m);
    parts.push({ mesh: m, base: m.position.clone(), offset: new THREE.Vector3(...off), skin, label });
    return m;
  };
  const W = 1.4, D = 1.0, FH = 0.5, T = 0.045;
  const slab = new THREE.MeshStandardMaterial({ color: '#d9d6d0', roughness: 0.9 });
  const floor = new THREE.MeshStandardMaterial({ color: '#c79d6d', roughness: 0.7 });
  const furn = new THREE.MeshStandardMaterial({ color: '#efebe4', roughness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#2c2c2e', roughness: 0.6, metalness: 0.2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#9fb3bf', roughness: 0.05, transmission: 0.6, transparent: true, opacity: 0.45 });
  const storey = (y: number, lift: number, label: number) => {
    const off: [number, number, number] = [0, lift, 0];
    add(new THREE.BoxGeometry(W, 0.05, D), slab, [0, y + 0.025, 0], off, false, label);
    add(new THREE.BoxGeometry(W - 2 * T, 0.008, D - 2 * T), floor, [0, y + 0.054, 0], off, false);
    // back + side walls, front wall with a wide glazed opening
    add(new THREE.BoxGeometry(W, FH, T), material, [0, y + FH / 2 + 0.05, -D / 2 + T / 2], off);
    add(new THREE.BoxGeometry(T, FH, D), material, [-W / 2 + T / 2, y + FH / 2 + 0.05, 0], off);
    add(new THREE.BoxGeometry(T, FH, D), material, [W / 2 - T / 2, y + FH / 2 + 0.05, 0], off);
    add(new THREE.BoxGeometry(0.34, FH, T), material, [-W / 2 + 0.17, y + FH / 2 + 0.05, D / 2 - T / 2], off);
    add(new THREE.BoxGeometry(W - 0.34, 0.08, T), material, [0.17, y + FH + 0.01, D / 2 - T / 2], off);
    add(new THREE.BoxGeometry(W - 0.34, FH - 0.08, 0.01), glass, [0.17, y + (FH - 0.08) / 2 + 0.05, D / 2 - T / 2], off, false);
    // inner wall + furniture blocks
    add(new THREE.BoxGeometry(T * 0.7, FH * 0.92, D * 0.55), furn, [0.1, y + FH * 0.46 + 0.05, -D * 0.2], off, false);
    add(new THREE.BoxGeometry(0.36, 0.1, 0.16), furn, [-0.35, y + 0.11, -0.25], off, false);
    add(new THREE.BoxGeometry(0.22, 0.09, 0.22), floor, [0.42, y + 0.1, 0.1], off, false);
  };
  storey(0, 0, 2);
  storey(FH + 0.05, 0.45, 1);
  // gable roof
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2 - 0.06, 0); shape.lineTo(W / 2 + 0.06, 0); shape.lineTo(0, 0.42); shape.closePath();
  const roof = new THREE.ExtrudeGeometry(shape, { depth: D + 0.1, bevelEnabled: false });
  roof.translate(0, 0, -(D + 0.1) / 2);
  add(roof, roofMat, [0, 2 * (FH + 0.05), 0], [0, 0.95, 0], false, 0);
  return finish(g, parts);
}

/** Concealed basin mixer (Sanitär & Bad): cover plate, lever and spout in the chosen finish, cartridge and in-wall body behind it. */
function armatur(material: THREE.Material): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], off: [number, number, number], skin = true, label?: number, rot?: [number, number, number]) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    g.add(m);
    parts.push({ mesh: m, base: m.position.clone(), offset: new THREE.Vector3(...off), skin, label });
  };
  const ceramic = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const brass = new THREE.MeshStandardMaterial({ color: '#b08a4a', metalness: 0.9, roughness: 0.4 });
  const plastic = new THREE.MeshStandardMaterial({ color: '#3a3f45', roughness: 0.5 });
  const Y = 0.52, X90: [number, number, number] = [Math.PI / 2, 0, 0];
  // basin
  add(new RoundedBoxGeometry(0.78, 0.14, 0.46, 4, 0.05), ceramic, [0, 0.07, 0.05], [0, -0.35, 0.1], false);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 24), plastic, [0, 0.145, 0.08], [0, -0.35, 0.1], false);
  // in-wall body with pipe stubs
  add(new THREE.BoxGeometry(0.3, 0.3, 0.16), brass, [0, Y, -0.12], [0, 0, -0.42], false, 2);
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 16), brass, [-0.08, Y - 0.24, -0.12], [0, 0, -0.42], false);
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 16), brass, [0.08, Y - 0.24, -0.12], [0, 0, -0.42], false);
  // cartridge
  add(new THREE.CylinderGeometry(0.055, 0.055, 0.16, 32), plastic, [0, Y, -0.01], [0, 0, 0.14], false, 1, X90);
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 16), brass, [0, Y, 0.08], [0, 0, 0.12], false, undefined, X90);
  // cover plate, lever, spout
  add(new RoundedBoxGeometry(0.34, 0.34, 0.02, 3, 0.008), material, [0, Y, 0.02], [0, 0, 0.42], true, 0);
  add(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 32), material, [0, Y, 0.06], [0, 0, 0.62], true, undefined, X90);
  add(new RoundedBoxGeometry(0.04, 0.17, 0.035, 2, 0.012), material, [0, Y + 0.08, 0.1], [0, 0, 0.62]);
  add(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 24), material, [0, Y - 0.22, 0.14], [0, 0.05, 0.5], true, undefined, X90);
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 24), material, [0, Y - 0.22, 0.02], [0, 0.05, 0.5], true, undefined, X90);
  return finish(g, parts);
}

/** Walk-in shower corner (Sanitär & Bad): tiled walls and floor whose tile shape and colour can be changed live. */
function dusche(): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const W = 1.3, D = 1.0, H = 2.2;
  let tiles = lookMaterial('travertin');
  const tiled: THREE.Mesh[] = [];
  const chrome = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.06 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#e8f1f2', roughness: 0.03, transmission: 0.92, thickness: 0.01, ior: 1.5, transparent: true, opacity: 0.35 });
  const shell = new THREE.MeshStandardMaterial({ color: '#e9e7e2', roughness: 0.9 });
  const add = (m: THREE.Mesh, skin = false) => { m.castShadow = m.receiveShadow = true; g.add(m); parts.push({ mesh: m, base: m.position.clone(), offset: new THREE.Vector3(), skin }); return m; };
  /** a tiled plane whose UVs are in metres (u along width, v along height) */
  const tilePlane = (w: number, h: number) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    const m = new THREE.Mesh(geo, tiles);
    tiled.push(m);
    return add(m);
  };
  // carcass
  add(new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, 0.08, D + 0.06), shell)).position.set(0.06, -0.04, 0);
  add(new THREE.Mesh(new THREE.BoxGeometry(W + 0.12, H, 0.1), shell)).position.set(0.06, H / 2, -D / 2 - 0.05);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.1, H, D + 0.06), shell)).position.set(-W / 2 - 0.05, H / 2, 0);
  // tiled surfaces
  const back = tilePlane(W, H); back.position.set(0, H / 2, -D / 2 + 0.001);
  const left = tilePlane(D, H); left.rotation.y = Math.PI / 2; left.position.set(-W / 2 + 0.001, H / 2, 0);
  const floor = tilePlane(W, D); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.002, 0);
  // linear drain along the back wall
  add(new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.006, 0.05), new THREE.MeshStandardMaterial({ color: '#9aa0a6', metalness: 1, roughness: 0.25 }))).position.set(0, 0.005, -D / 2 + 0.08);
  // glass panel with chrome profile and ceiling stay
  add(new THREE.Mesh(new THREE.BoxGeometry(0.01, H - 0.2, D * 0.72), glass)).position.set(W / 2 - 0.02, (H - 0.2) / 2 + 0.01, -D / 2 + D * 0.36);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.025, H - 0.2, 0.025), chrome)).position.set(W / 2 - 0.02, (H - 0.2) / 2 + 0.01, -D / 2 + 0.012);
  const stay = add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, D * 0.7, 12), chrome));
  stay.rotation.x = Math.PI / 2; stay.position.set(W / 2 - 0.02, H - 0.2, -D / 2 + D * 0.35);
  // shower system: thermostat bar, riser, rain head, hand shower
  const sx = 0.05;
  add(new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.07, 0.07, 3, 0.02), chrome)).position.set(sx, 1.05, -D / 2 + 0.06);
  { const k = add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 24), chrome)); k.rotation.z = Math.PI / 2; k.position.set(sx - 0.2, 1.05, -D / 2 + 0.06); }
  { const k = add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 24), chrome)); k.rotation.z = Math.PI / 2; k.position.set(sx + 0.2, 1.05, -D / 2 + 0.06); }
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.95, 16), chrome)).position.set(sx, 1.55, -D / 2 + 0.06);
  const arm = add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 16), chrome));
  arm.rotation.x = Math.PI / 2; arm.position.set(sx, 2.02, -D / 2 + 0.22);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.015, 48), chrome)).position.set(sx, 2.0, -D / 2 + 0.36);
  const hand = add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, 0.22, 16), chrome));
  hand.rotation.z = 0.25; hand.position.set(sx + 0.16, 1.32, -D / 2 + 0.08);
  // niche shelf with two bottles
  add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.015, 0.11), chrome)).position.set(-W / 2 + 0.3, 1.25, -D / 2 + 0.06);
  const bottle = new THREE.MeshStandardMaterial({ color: '#5a3a24', roughness: 0.25 });
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 20), bottle)).position.set(-W / 2 + 0.2, 1.34, -D / 2 + 0.06);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.13, 20), new THREE.MeshStandardMaterial({ color: '#efeae2', roughness: 0.4 }))).position.set(-W / 2 + 0.29, 1.325, -D / 2 + 0.06);
  const model = finish(g, parts);
  model.setMaterial = () => {};
  model.setTiles = (look) => {
    tiles = lookMaterial(look as TileLook);
    tiled.forEach((m) => (m.material = tiles));
  };
  return model;
}

/** Walk-in shower in real size for AR (Sanitär & Bad): virtual back wall, glass panel 80 / 100 / 120 cm with a floor marking where the glass ends. */
function walkin(): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const W = 1.6, H = 2.1, WALL = 0.06, GX = 0.35; // wall width, height, thickness; glass position (x)
  let look: TileLook = 'travertin';
  const tiled: THREE.Mesh[] = [];
  const chrome = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.08 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: '#eef6f7', roughness: 0.02, transmission: 0.9, thickness: 0.008, ior: 1.5, transparent: true, opacity: 0.32 });
  const mark = new THREE.MeshBasicMaterial({ color: '#1c2e4a', transparent: true, opacity: 0.55 });
  const add = <T extends THREE.Mesh>(m: T) => { m.castShadow = m.receiveShadow = true; g.add(m); parts.push({ mesh: m, base: new THREE.Vector3(), offset: new THREE.Vector3(), skin: false }); return m; };
  const tilePlane = (w: number, h: number) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    const m = add(new THREE.Mesh(geo, lookMaterial(look)));
    tiled.push(m);
    return m;
  };
  // virtual back wall: slim panel with tiled front
  add(new THREE.Mesh(new THREE.BoxGeometry(W, H, WALL), new THREE.MeshStandardMaterial({ color: '#f2f0eb', roughness: 0.9 }))).position.set(0, H / 2, -WALL / 2);
  const front = tilePlane(W, H); front.position.set(0, H / 2, 0.001);
  // walk-in floor tray (flush, tiled) in front of the wall
  const floor = tilePlane(W, 1.25); floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.004, 0.625);
  add(new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.004, 0.05), new THREE.MeshStandardMaterial({ color: '#a9aeb3', metalness: 1, roughness: 0.25 }))).position.set(-0.05, 0.007, 0.09);
  // glass panel: geometry spans z 0..1 and is scaled to the chosen width
  const glassGeo = new THREE.BoxGeometry(0.008, H - 0.1, 1); glassGeo.translate(0, (H - 0.1) / 2 + 0.01, 0.5);
  const glass = add(new THREE.Mesh(glassGeo, glassMat)); glass.position.x = GX;
  const profGeo = new THREE.BoxGeometry(0.03, H - 0.1, 0.025); profGeo.translate(0, (H - 0.1) / 2 + 0.01, 0.0125);
  add(new THREE.Mesh(profGeo, chrome)).position.x = GX;
  const stayGeo = new THREE.CylinderGeometry(0.009, 0.009, 1, 12); stayGeo.rotateX(Math.PI / 2); stayGeo.translate(0, 0, 0.5);
  const stay = add(new THREE.Mesh(stayGeo, chrome)); stay.position.set(GX, H - 0.16, 0);
  // floor marking: line under the glass and a short bar where the glass ends
  const lineGeo = new THREE.PlaneGeometry(0.012, 1); lineGeo.rotateX(-Math.PI / 2); lineGeo.translate(0, 0.006, 0.5);
  const line = add(new THREE.Mesh(lineGeo, mark)); line.position.x = GX;
  const endMark = add(new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.014), mark)); endMark.rotation.x = -Math.PI / 2; endMark.position.set(GX, 0.006, 0);
  // shower system
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.95, 16), chrome)).position.set(-0.25, 1.55, 0.05);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.014, 48), chrome)).position.set(-0.25, 2.0, 0.34);
  const arm = add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 12), chrome)); arm.rotation.x = Math.PI / 2; arm.position.set(-0.25, 2.02, 0.19);
  add(new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.07, 0.07, 3, 0.02), chrome)).position.set(-0.25, 1.05, 0.05);
  const setGlass = (cm: number) => {
    const d = cm / 100;
    glass.scale.z = d; line.scale.z = d; stay.scale.z = Math.min(d * 0.85, 0.9);
    endMark.position.z = d;
  };
  setGlass(100);
  const model = finish(g, parts);
  model.size.set(W, H, 1.25);
  model.setLength = setGlass;
  model.setTiles = (k) => { look = k as TileLook; tiled.forEach((m) => (m.material = lookMaterial(look))); };
  model.setMaterial = (k) => { if (k in TILE_LOOKS) model.setTiles!(k); };
  return model;
}

/** Solid wood dining table whose length can be changed live (cm). */
function table(material: THREE.Material): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const D = 0.95, H = 0.75, T = 0.045, LEG = 0.085, APRON = 0.1;
  const mk = (geo: THREE.BufferGeometry) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    parts.push({ mesh: m, base: new THREE.Vector3(), offset: new THREE.Vector3(), skin: true });
    return m;
  };
  const top = mk(new THREE.BoxGeometry(1, T, D));
  const legs = [0, 1, 2, 3].map(() => mk(new THREE.BoxGeometry(LEG, H - T, LEG)));
  const longA = [0, 1].map(() => mk(new THREE.BoxGeometry(1, APRON, 0.025)));
  const shortA = [0, 1].map(() => mk(new THREE.BoxGeometry(0.025, APRON, D - 2 * 0.09)));
  const setLength = (cm: number) => {
    const L = cm / 100;
    top.scale.x = L; top.position.set(0, H - T / 2, 0);
    const lx = L / 2 - 0.09, lz = D / 2 - 0.09;
    legs.forEach((m, i) => m.position.set(i % 2 ? lx : -lx, (H - T) / 2, i < 2 ? lz : -lz));
    longA.forEach((m, i) => { m.scale.x = L - 2 * 0.09; m.position.set(0, H - T - APRON / 2, i ? lz : -lz); });
    shortA.forEach((m, i) => m.position.set(i ? lx : -lx, H - T - APRON / 2, 0));
  };
  setLength(200);
  const model = finish(g, parts);
  model.size.set(2.6, H, D); // frame for the longest variant
  model.setLength = setLength;
  return model;
}

/**
 * Reception counter (Schreiner AR), after the uploaded office scene: a front of vertical round
 * lamellas between two side cheeks, a raised counter top for visitors and a lower desk behind.
 * Length 180–360 cm; the lamella count follows the length so the spacing stays the same.
 * Material keys: woods tint front + tops, lacquer colours tint the front and keep an oak top.
 */
function theke(material: THREE.Material): DemoModel {
  const g = new THREE.Group();
  const parts: Part[] = [];
  const H = 1.1, D = 0.7, CH = 0.04, PITCH = 0.032, R = 0.0145;
  let front = material, top = material;
  const plinthMat = makeMaterial('schwarzmatt');
  const mk = (geo: THREE.BufferGeometry, m: THREE.Material, skin = true) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    parts.push({ mesh, base: new THREE.Vector3(), offset: new THREE.Vector3(), skin });
    return mesh;
  };
  const lamellas = mk(new THREE.BufferGeometry(), front);
  const backing = mk(new THREE.BoxGeometry(1, H - 0.1, 0.02), front);
  const cheeks = [0, 1].map(() => mk(new THREE.BoxGeometry(CH, H, D), front));
  const counter = mk(new THREE.BoxGeometry(1, 0.04, 0.36), top);
  const desk = mk(new THREE.BoxGeometry(1, 0.03, D - 0.12), top);
  const shelf = mk(new THREE.BoxGeometry(1, 0.02, 0.24), top);
  const plinth = mk(new THREE.BoxGeometry(1, 0.08, D - 0.1), plinthMat, false);
  let L = 2.6;
  const setLength = (cm: number) => {
    L = cm / 100;
    const inner = L - 2 * CH;
    const n = Math.floor(inner / PITCH);
    const start = -((n - 1) * PITCH) / 2;
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const c = new THREE.CylinderGeometry(R, R, H - 0.1, 14, 1, false, -Math.PI / 2, Math.PI);
      c.translate(start + i * PITCH, 0, 0);
      geos.push(c);
    }
    lamellas.geometry.dispose();
    lamellas.geometry = mergeGeometries(geos);
    lamellas.position.set(0, 0.06 + (H - 0.1) / 2, D / 2 - 0.02);
    backing.scale.x = inner; backing.position.set(0, 0.06 + (H - 0.1) / 2, D / 2 - 0.03);
    cheeks.forEach((m, i) => m.position.set((i ? 1 : -1) * (L / 2 - CH / 2), H / 2, 0));
    counter.scale.x = L + 0.04; counter.position.set(0, H + 0.02, D / 2 - 0.18 + 0.03);
    desk.scale.x = inner; desk.position.set(0, 0.74, -0.03);
    shelf.scale.x = inner; shelf.position.set(0, 0.92, D / 2 - 0.17);
    plinth.scale.x = inner; plinth.position.set(0, 0.04, -0.02);
  };
  setLength(260);
  const model = finish(g, parts);
  model.size.set(3.6, H + 0.06, D);
  model.setLength = setLength;
  const woods = ['eiche', 'nussbaum', 'esche', 'holz'];
  model.setMaterial = (key: string) => {
    front = makeMaterial(key);
    top = woods.includes(key) ? front : makeMaterial('eiche');
    [lamellas, backing, ...cheeks].forEach((m) => (m.material = front));
    [counter, desk, shelf].forEach((m) => (m.material = top));
  };
  model.setMaterial((material as THREE.Material & { userData: { key?: string } }).userData.key ?? 'eiche');
  return model;
}

function finish(g: THREE.Group, parts: Part[]): DemoModel {
  const box = new THREE.Box3().setFromObject(g);
  const size = box.getSize(new THREE.Vector3());
  return {
    group: g, parts, size,
    setMaterial(key) {
      const mat = makeMaterial(key);
      parts.forEach((p) => p.skin && (p.mesh.material = mat));
    },
  };
}

export function buildDemoModel(kind: string, materialKey: string): DemoModel {
  const mat = makeMaterial(materialKey);
  mat.userData.key = materialKey;
  return kind === 'theke' ? theke(mat) : kind === 'sideboard' ? sideboard(mat) : kind === 'table' ? table(mat) : kind === 'ventil' ? ventil(mat) : kind === 'geraet' ? geraet(mat) : kind === 'haus' ? houseModel(mat) : kind === 'armatur' ? armatur(mat) : kind === 'dusche' ? dusche() : kind === 'walkin' ? walkin() : produkt(mat);
}
