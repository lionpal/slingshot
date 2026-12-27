import { abs, color, positionLocal, smoothstep, uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Frame } from '../course/track';
import { quality } from './quality';

export function createDust(scene: THREE.Scene, dustRandom: () => number) {
  const DUST = quality.tier === 'low' ? 60 : 130;
  const dustU = uniform(0);
  const dustMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  dustMat.colorNode = color('#dfe8ff');
  dustMat.opacityNode = dustU.mul(smoothstep(0.5, 0.1, abs(positionLocal.z)));
  const dust = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.03, 1, 1, 1, 4), dustMat, DUST);
  dust.frustumCulled = false;
  const motes = Array.from({ length: DUST }, () => ({
    a: dustRandom() * 6.28,
    r: 7 + dustRandom() * 26,
    z: dustRandom() * 160,
  }));
  scene.add(dust);
  const v = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const size = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  const basis = new THREE.Matrix4();
  return (F: Frame, vspeed: number, dt: number, opacity: number) => {
    dustU.value = opacity;
    motes.forEach((d, i) => {
      d.z -= vspeed * dt;
      if (d.z < -15) {
        d.z += 170;
        d.a = dustRandom() * 6.28;
        d.r = 7 + dustRandom() * 26;
      }
      v.copy(F.p)
        .addScaledVector(F.t, d.z)
        .addScaledVector(F.side, Math.cos(d.a) * d.r)
        .addScaledVector(F.u, Math.sin(d.a) * d.r + 5);
      dust.setMatrixAt(i, basis.compose(v, q.setFromUnitVectors(Z, F.t), size.set(1, 1, 1 + vspeed * 0.07)));
    });
    dust.instanceMatrix.needsUpdate = true;
  };
}
