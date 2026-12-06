import * as THREE from 'three';
import { FontLoader, type Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { Brush, Evaluator, INTERSECTION } from 'three-bvh-csg';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import fontJson from '../../assets/fonts/helvetiker_bold.typeface.json';

/** A letter extruded through a cube of size L, plus a test whether a point lies inside its outline. */
interface Letter { geo: THREE.BufferGeometry; inside: (u: number, v: number) => boolean }

let font: Font | null = null;
const getFont = () => (font ??= new FontLoader().parse(fontJson as never));

function letter(char: string, L: number): Letter {
  const shapes = getFont().generateShapes(char, 1);
  const geo = new THREE.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false, curveSegments: 14 });
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const w = bb.max.x - bb.min.x, h = bb.max.y - bb.min.y;
  const cx = (bb.min.x + bb.max.x) / 2, cy = (bb.min.y + bb.max.y) / 2;
  const sx = L / w, sy = L / h;
  // centre it and stretch it to fill the square face; extrude a bit longer than the cube
  geo.translate(-cx, -cy, -0.5);
  geo.scale(sx, sy, L * 1.04);
  // outline polygons for the point test (even-odd over outer contours and holes)
  const polys: THREE.Vector2[][] = [];
  shapes.forEach((s) => {
    const { shape, holes } = s.extractPoints(14);
    polys.push(shape, ...holes);
  });
  const inside = (u: number, v: number) => {
    const x = u / sx + cx, y = v / sy + cy;
    let c = false;
    for (const p of polys) {
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        if ((p[i].y > y) !== (p[j].y > y) && x < ((p[j].x - p[i].x) * (y - p[i].y)) / (p[j].y - p[i].y) + p[i].x) c = !c;
      }
    }
    return c;
  };
  return { geo, inside };
}

/**
 * Trip-letter logo: D seen from the front, W from the right, M from the top.
 * The solid is the intersection of the three extrusions, like a carved wooden block.
 */
export function buildLogo(L: number, material: THREE.Material) {
  const D = letter('D', L);
  const W = letter('W', L);
  const M = letter('M', L);
  const gW = W.geo.clone().rotateY(Math.PI / 2);
  const gM = M.geo.clone().rotateX(-Math.PI / 2);
  let mesh: THREE.Mesh;
  try {
    const ev = new Evaluator();
    ev.attributes = ['position', 'uv', 'normal'];
    const a = new Brush(D.geo), b = new Brush(gW), c = new Brush(gM);
    [a, b, c].forEach((x) => x.updateMatrixWorld());
    const ab = ev.evaluate(a, b, INTERSECTION);
    const abc = ev.evaluate(ab, c, INTERSECTION);
    mesh = new THREE.Mesh(abc.geometry, material);
  } catch {
    // fallback: the three letters as overlapping slabs
    mesh = new THREE.Mesh(D.geo, material);
  }
  mesh.castShadow = mesh.receiveShadow = true;
  // a point (logo space) is part of the solid if it lies inside all three letters
  const insideSolid = (p: THREE.Vector3) => D.inside(p.x, p.y) && W.inside(-p.z, p.y) && M.inside(p.x, -p.z);
  return { mesh, insideSolid };
}

/**
 * The DMW block modelled in Blender (public/models/dmw-cube.glb), centred and scaled to size L.
 * Falls back to the generated letter block if the file cannot be loaded.
 */
export async function loadLogo(L: number, material: THREE.Material) {
  try {
    const draco = new DRACOLoader().setDecoderPath('/draco/');
    const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync('/models/dmw-cube.glb');
    draco.dispose();
    let src: THREE.Mesh | undefined;
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name !== 'Cut' && !src) src = o as THREE.Mesh; });
    if (!src) throw new Error('no mesh');
    src.updateWorldMatrix(true, false);
    const geo = src.geometry.clone().applyMatrix4(src.matrixWorld);
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    geo.translate(-c.x, -c.y, -c.z);
    geo.scale(L / Math.max(size.x, size.y, size.z), L / Math.max(size.x, size.y, size.z), L / Math.max(size.x, size.y, size.z));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = mesh.receiveShadow = true;
    // inside test by ray parity: count crossings along a slightly skewed direction
    const probe = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const rc = new THREE.Raycaster();
    const dir = new THREE.Vector3(1, 0.013, 0.007).normalize();
    const insideSolid = (p: THREE.Vector3) => {
      rc.set(p, dir);
      return rc.intersectObject(probe, false).length % 2 === 1;
    };
    return { mesh, insideSolid };
  } catch (e) {
    console.warn('DMW model fallback', e);
    return buildLogo(L, material);
  }
}

/** Voxel centres (logo space) that make up the logo – used when it crumbles. */
export function voxelize(L: number, n: number, insideSolid: (p: THREE.Vector3) => boolean) {
  const out: THREE.Vector3[] = [];
  const step = L / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    const p = new THREE.Vector3(-L / 2 + step * (i + 0.5), -L / 2 + step * (j + 0.5), -L / 2 + step * (k + 0.5));
    if (insideSolid(p)) out.push(p);
  }
  return out;
}

/**
 * Translucent "ghost" claw hammer in screen-aligned space.
 * root sits on the strike point; pivot (the hand) is up-right of it.
 * pivot.rotation.z = 0 → the striking face touches the root origin; negative values lift the head.
 */
export function buildHammer() {
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#dfe6f0', roughness: 0.2, transparent: true, opacity: 0.82, clearcoat: 1,
    emissive: new THREE.Color('#9fb4d6'), emissiveIntensity: 0.12, depthWrite: false,
  });
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.set(0.95, 0.95, 0);
  root.add(pivot);
  const R = Math.hypot(0.95, 0.95);
  const arm = new THREE.Group();
  arm.rotation.z = -Math.PI * 0.75; // points from the hand to the strike point
  pivot.add(arm);
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, R + 0.25, 6, 16), mat);
  handle.rotation.z = Math.PI / 2;
  handle.position.x = R / 2 - 0.15;
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.42, 6, 16), mat);
  grip.rotation.z = Math.PI / 2;
  grip.position.x = -0.1;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.22), mat);
  head.position.set(R, -0.3, 0);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 24), mat);
  face.position.set(R, -0.03, 0);
  const claw = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 10, 24, Math.PI * 0.6), mat);
  claw.position.set(R - 0.2, -0.55, 0);
  claw.rotation.z = -Math.PI * 0.35;
  arm.add(handle, grip, head, face, claw);
  root.visible = false;
  return { root, pivot, material: mat };
}
