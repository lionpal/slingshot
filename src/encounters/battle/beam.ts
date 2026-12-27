import {
  abs,
  cameraPosition,
  dot,
  normalView,
  positionView,
  positionWorld,
  pow,
  smoothstep,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { glow } from '../../rendering/fx';

export function createBeam(group: THREE.Group, BLUE: THREE.Color) {
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const beamMat = (c: THREE.Color, much: number, soft: number, near: number, clear: number) => {
    const mm = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      side: THREE.DoubleSide,
    });
    mm.color.copy(c).multiplyScalar(much);
    mm.opacityNode = pow(abs(dot(normalView, positionView.normalize())), soft).mul(
      smoothstep(near, clear, positionWorld.distance(cameraPosition)),
    );
    return mm;
  };
  const core = new THREE.Mesh(beamGeo, beamMat(new THREE.Color(1, 1, 1), 3.2, 0.8, 1, 4)),
    sheath = new THREE.Mesh(beamGeo, beamMat(BLUE, 1.6, 2.2, 6, 22)),
    halo = new THREE.Mesh(beamGeo, beamMat(BLUE, 0.4, 4, 25, 90));
  for (const b of [core, sheath, halo]) {
    b.visible = false;
    b.frustumCulled = false;
    b.renderOrder = 67;
    group.add(b);
  }
  const muzzle = glow('#bfe6ff', 0.3),
    strike = glow('#ffe2b0', 0.25);
  const gunLight = new THREE.PointLight('#bfe6ff', 0, 2200, 1),
    hitLight = new THREE.PointLight('#ffb070', 0, 2200, 1);
  const lights = new THREE.Group();
  lights.add(gunLight, hitLight);

  return { lights, muzzle, strike, gunLight, core, sheath, halo, hitLight };
}
