import * as THREE from 'three';

/**
 * Procedural translucent "ghost" hand built from capsules.
 * Fingers point down (-Y), the forearm leaves the frame towards the top right.
 */
export function createHand() {
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#f4f4f6', roughness: 0.38, metalness: 0, transparent: true, opacity: 0.82,
    clearcoat: 0.6, clearcoatRoughness: 0.4, sheen: 1, sheenColor: new THREE.Color('#ffffff'), sheenRoughness: 0.5,
  });
  const root = new THREE.Group();
  const hand = new THREE.Group();
  root.add(hand);

  const capsule = (r: number, len: number) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), mat);
    m.castShadow = true;
    m.position.y = -len / 2;
    return m;
  };

  // palm
  const palm = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.22, 8, 16), mat);
  palm.scale.set(1.25, 1, 0.42);
  palm.castShadow = true;
  hand.add(palm);

  // forearm
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 1.8, 8, 16), mat);
  arm.scale.set(1, 1, 0.75);
  arm.position.y = 1.15;
  arm.castShadow = true;
  hand.add(arm);

  // fingers: 3 joints each, pivots at the knuckles
  const joints: THREE.Group[][] = [];
  const fingerDefs = [
    { x: -0.17, s: 0.92 }, { x: -0.06, s: 1.06 }, { x: 0.06, s: 1.0 }, { x: 0.16, s: 0.8 },
  ];
  for (const f of fingerDefs) {
    const chain: THREE.Group[] = [];
    let parent: THREE.Object3D = hand;
    let y = -0.3;
    [0.17, 0.12, 0.1].forEach((len, i) => {
      const j = new THREE.Group();
      j.position.set(i === 0 ? f.x : 0, i === 0 ? y : -chain[i - 1]!.userData.len, 0);
      const l = len * f.s;
      j.userData.len = l;
      j.add(capsule(0.042 - i * 0.004, l));
      parent.add(j);
      chain.push(j);
      parent = j;
      y = 0;
    });
    joints.push(chain);
  }

  // thumb
  const thumbBase = new THREE.Group();
  thumbBase.position.set(-0.24, -0.08, 0.04);
  thumbBase.rotation.set(0.2, 0, 0.85);
  hand.add(thumbBase);
  thumbBase.add(capsule(0.05, 0.16));
  const thumbTip = new THREE.Group();
  thumbTip.position.y = -0.16;
  thumbBase.add(thumbTip);
  thumbTip.add(capsule(0.044, 0.12));

  // overall pose: tilted towards the camera, arm to the top right
  hand.rotation.set(-0.35, 0.25, -0.5);
  const HS = 1.9;
  hand.scale.setScalar(HS);

  let curl = 0, curlTarget = 0;
  const target = new THREE.Vector3();
  let visible = false;
  root.visible = false;

  return {
    object: root,
    /** world point the fingertips should reach */
    moveTo(p: THREE.Vector3) { target.copy(p); if (!visible) { root.position.copy(p).add(new THREE.Vector3(0, 0.6, 0)); } visible = true; root.visible = true; },
    hide() { visible = false; root.visible = false; },
    grab(on: boolean) { curlTarget = on ? 1 : 0; },
    update(dt: number, time: number) {
      if (!visible) return;
      const goal = target.clone().add(new THREE.Vector3(0.1, (0.6 - curl * 0.1) * HS, 0.08));
      root.position.lerp(goal, 1 - Math.pow(0.0005, dt));
      curl += (curlTarget - curl) * (1 - Math.pow(0.001, dt));
      const breathe = Math.sin(time * 1.8) * 0.04;
      joints.forEach((chain, fi) => chain.forEach((j, ji) => {
        j.rotation.x = -(0.15 + ji * 0.12 + breathe * (fi % 2 ? 1 : -1)) - curl * (0.55 + ji * 0.25);
      }));
      thumbBase.rotation.x = 0.2 - curl * 0.6;
      thumbTip.rotation.x = -curl * 0.5;
    },
  };
}
