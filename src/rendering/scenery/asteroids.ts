import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  cameraPosition,
  dot,
  float,
  max,
  mix,
  mx_noise_float,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  reflect,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { frame, type Track } from '../../course/track';
import { quality } from '../quality';
import { hex, rng } from './road-color';
import type { Space } from './space';

export function buildAsteroids(
  track: Track,
  group: THREE.Group,
  chunks: THREE.Object3D[],
  mirror: Space['mirror'],
) {
  const v = new THREE.Vector3();
  const rock = (seed: number) => {
    const ball = new THREE.IcosahedronGeometry(
      1,
      quality.level === 'basic' ? 2 : quality.level === 'lite' ? 3 : 5,
    );
    ball.deleteAttribute('uv');
    ball.deleteAttribute('normal');
    const g = mergeVertices(ball, 1e-4),
      p = g.getAttribute('position') as THREE.BufferAttribute,
      r = rng(seed),
      k = Array.from({ length: 6 }, () => r() * 7);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(
        1 +
          0.26 * Math.sin(v.x * 2.3 + k[0]!) * Math.sin(v.y * 2.1 + k[1]!) +
          0.17 * Math.sin(v.z * 4.1 + k[2]!) * Math.sin(v.x * 3.3 + k[3]!) +
          0.07 * Math.sin(v.y * 9 + v.z * 8 + k[4]!),
      );
      p.setXYZ(i, v.x, v.y * 0.85, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const stone = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  stone.colorNode = mix(
    hex('#4d4548'),
    hex('#a89c98'),
    mx_noise_float(positionWorld.mul(0.09)).mul(0.5).add(0.5),
  );
  const ice = new THREE.MeshStandardNodeMaterial({ roughness: 0.18, metalness: 0.05 });
  const fres = pow(
    float(1).sub(max(dot(normalize(normalWorld), normalize(cameraPosition.sub(positionWorld))), 0)),
    3,
  );
  ice.colorNode = mix(
    hex('#8fc6dd'),
    hex('#f2fbff'),
    mx_noise_float(positionWorld.mul(0.2)).mul(0.5).add(0.5),
  );
  ice.emissiveNode = hex('#3fd6c0')
    .mul(fres)
    .mul(0.35)
    .add(
      mirror(reflect(normalize(positionWorld.sub(cameraPosition)), normalize(normalWorld)), float(0.18)).mul(
        fres.mul(0.8).add(0.1),
      ),
    );
  const r = rng(91),
    m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    size = new THREE.Vector3(),
    near = frame();
  const marks: THREE.Vector3[] = [];
  for (let s = 0; s < track.length; s += 16) marks.push(track.at(s, near).p.clone());
  const cellOf = (p: THREE.Vector3) =>
    `${Math.floor(p.x / 130)},${Math.floor(p.y / 130)},${Math.floor(p.z / 130)}`;
  const cells = new Map<string, THREE.Vector3[]>();
  for (const p of marks) {
    const k = cellOf(p);
    const list = cells.get(k);
    if (list) list.push(p);
    else cells.set(k, [p]);
  }
  const clear = (p: THREE.Vector3, room: number) => {
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++)
          for (const o of cells.get(
            `${Math.floor(p.x / 130) + x},${Math.floor(p.y / 130) + y},${Math.floor(p.z / 130) + z}`,
          ) ?? [])
            if (o.distanceTo(p) < room) return false;
    return true;
  };
  const strew = (
    from: number,
    to: number,
    every: number,
    mat: THREE.Material,
    seed: number,
    smallest: number,
    biggest: number,
    wide: number,
  ) => {
    for (let k = 0; k < 3; k++) {
      const geo = rock(seed + k);
      for (let a = from; a < to; a += 1600) {
        const places: THREE.Matrix4[] = [];
        for (let s = a; s < Math.min(to, a + 1600); s += (every * 3) / quality.density) {
          track.at(s + r() * every, near);
          const ang = r() * Math.PI * 2,
            scale = smallest + Math.pow(r(), 4) * (biggest - smallest),
            out = 24 + scale * 1.5 + Math.pow(r(), 1.5) * wide;
          v.copy(near.p)
            .addScaledVector(near.side, Math.cos(ang) * out)
            .addScaledVector(near.u, Math.sin(ang) * out);
          if (!clear(v, 22 + scale * 1.45)) continue;
          size.set(scale * (0.7 + r() * 0.6), scale, scale * (0.7 + r() * 0.6));
          places.push(
            m4.compose(v, q.set(r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5).normalize(), size).clone(),
          );
        }
        const mesh = new THREE.InstancedMesh(geo, mat, places.length);
        places.forEach((p, i) => mesh.setMatrixAt(i, p));
        mesh.computeBoundingSphere();
        group.add(mesh);
        chunks.push(mesh);
      }
    }
  };
  const [, moon, rings, spindle, sling] = track.acts;
  strew(moon!.from - 900, rings!.from + 200, 22, stone, 11, 1.2, 62, 260);
  strew(rings!.from - 500, spindle!.from + 300, 9, ice, 31, 0.5, 15, 170);
  strew(sling!.from, track.length - 1500, 60, stone, 51, 1.5, 34, 320);

  return { clear, r };
}
