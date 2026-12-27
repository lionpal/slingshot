import { float, mix, mx_noise_float, normalView, pow, time, uniform, uv, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { drawOne } from '../assets/models';
import { type Track, frame } from '../course/track';
import { glow } from '../rendering/fx';
import { quality } from '../rendering/quality';
import type { Road } from '../rendering/scenery/road';
import type { PieceModels } from './director';

const Y_DOWN = new THREE.Vector3(0, -1, 0);

export function createComet(
  o: { models: PieceModels; random: (stream: string) => () => number },
  road: Road,
  group: THREE.Group,
  track: Track,
) {
  const F = frame(),
    v = new THREE.Vector3(),
    w = new THREE.Vector3(),
    jit = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    m = new THREE.Matrix4();
  const FLY = 2.8;
  const head = glow('#e9fbff', 0.3),
    coma = glow('#43e8d0', 0.04);
  const tailMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const tailShown = uniform(0),
    along = uv().y.oneMinus(),
    round = uv().x;
  const streaks = mx_noise_float(vec3(round.mul(18), along.mul(3).sub(time.mul(0.6)), 3))
    .mul(0.5)
    .add(0.5);
  tailMat.colorNode = mix(vec3(0.6, 1, 1), vec3(0.15, 0.75, 0.85), along).mul(1.4);
  const tailLight = pow(float(1).sub(along), 1.6).mul(streaks.mul(0.7).add(0.3));
  tailMat.opacityNode = tailLight.mul(tailShown).mul(0.55);
  const tail = new THREE.Mesh(
    new THREE.CylinderGeometry(26, 150, 1800, 32, 8, true).translate(0, -900, 0),
    tailMat,
  );
  tail.visible = false;
  tail.frustumCulled = false;
  tail.renderOrder = 69;
  const nucleus = drawOne(o.models.comet.parts, road.shine),
    cometSize = Math.max(o.models.comet.size.x, o.models.comet.size.y, o.models.comet.size.z);
  const vents = Object.entries(o.models.comet.marks)
    .filter(([k]) => /^jet_\d+/.test(k))
    .map(([, mat]) => mat);
  nucleus.visible = false;
  nucleus.scale.setScalar(46 / cometSize);
  group.add(head.sprite, coma.sprite, tail, nucleus);
  const field = new THREE.Group();
  const fieldFrom = track.acts[2]!.from,
    fieldTo = track.acts[3]!.from;
  const count = Math.ceil((fieldTo - fieldFrom) / 650);
  const ice = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: '#b3edff', emissive: '#4c8e9d', flatShading: true, fog: false }),
    count,
  );
  const tailIce = tailMat.clone();
  tailIce.opacityNode = tailLight.mul(normalView.z.abs().pow(2.5)).mul(0.46);
  const basic = quality.level === 'basic';
  const plume = new THREE.CylinderGeometry(0.012, 0.08, 1, basic ? 8 : 12, basic ? 4 : 8, true).translate(
    0,
    -0.5,
    0,
  );
  const positions = plume.getAttribute('position');
  for (let i = 0; i < positions.count; i++)
    positions.setX(i, positions.getX(i) + 0.14 * positions.getY(i) ** 2);
  plume.computeVertexNormals();
  const plumes = new THREE.InstancedMesh(plume, tailIce, count);
  const scatter = o.random('comet-field');
  for (let i = 0; i < count; i++) {
    track.at(fieldFrom + ((i + scatter() * 0.65) * (fieldTo - fieldFrom)) / count, F);
    const side = i % 2 ? -1 : 1,
      radius = 3 + scatter() * 8;
    v.copy(F.p)
      .addScaledVector(F.side, side * (130 + scatter() * 340))
      .addScaledVector(F.u, 60 + scatter() * 270);
    ice.setMatrixAt(i, m.compose(v, q.identity(), jit.set(radius, radius * 0.78, radius)));
    w.set(0.78, 0.38 + scatter() * 0.14, -0.38 - scatter() * 0.15).normalize();
    q.setFromUnitVectors(Y_DOWN, w);
    plumes.setMatrixAt(i, m.compose(v, q, jit.setScalar(260 + scatter() * 330)));
  }
  field.add(ice, plumes);
  field.visible = false;
  group.add(field);
  const co = {
    cross: 0,
    from: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    launched: false,
    met: false,
    through: false,
  };
  const COMET = 150,
    LEAD = 4;

  return { FLY, LEAD, co, COMET, head, coma, tail, nucleus, tailShown, vents, field, fieldFrom, fieldTo };
}
