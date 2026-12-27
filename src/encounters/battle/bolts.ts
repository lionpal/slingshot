import * as THREE from 'three/webgpu';
import type { Ship } from './fleet-models';

export function createBolts(group: THREE.Group, BOLTS: number, BLUE: THREE.Color, RED: THREE.Color) {
  interface Bolt {
    on: boolean;
    p: THREE.Vector3;
    d: THREE.Vector3;
    left: number;
    v: number;
    long: number;
    thick: number;
    team: 0 | 1;
    hit: Ship | null;
    at: THREE.Vector3;
  }
  const bolts: Bolt[] = Array.from({ length: BOLTS }, () => ({
    on: false,
    p: new THREE.Vector3(),
    d: new THREE.Vector3(),
    left: 0,
    v: 0,
    long: 0,
    thick: 0,
    team: 0,
    hit: null,
    at: new THREE.Vector3(),
  }));
  const boltMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const boltMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -0.5),
    boltMat,
    BOLTS,
  );
  boltMesh.frustumCulled = false;
  boltMesh.renderOrder = 66;
  group.add(boltMesh);
  const hot = [
    BLUE.clone()
      .multiplyScalar(2.6)
      .add(new THREE.Color(0.4, 0.4, 0.4)),
    RED.clone()
      .multiplyScalar(2.6)
      .add(new THREE.Color(0.4, 0.4, 0.4)),
  ];
  for (let i = 0; i < BOLTS; i++) {
    boltMesh.setColorAt(i, hot[0]!);
    boltMesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
  }
  let nextBolt = 0;
  const fireBolt = (
    from: THREE.Vector3,
    to: THREE.Vector3,
    team: 0 | 1,
    v: number,
    long: number,
    thick: number,
    hit: Ship | null,
  ) => {
    const i = nextBolt,
      b = bolts[i]!;
    nextBolt = (i + 1) % BOLTS;
    b.on = true;
    b.p.copy(from);
    b.d.subVectors(to, from);
    const dist = b.d.length();
    b.d.divideScalar(Math.max(dist, 1e-3));
    b.left = dist / v;
    b.v = v;
    b.long = long;
    b.thick = thick;
    b.team = team;
    b.hit = hit;
    b.at.copy(to);
    boltMesh.setColorAt(i, hot[team]!);
  };

  return { fireBolt, bolts, boltMesh };
}
