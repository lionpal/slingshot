import {
  abs,
  cameraPosition,
  float,
  floor,
  fract,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  positionWorld,
  pow,
  smoothstep,
  step,
  uv,
  vec2,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { frame, type Track } from '../../course/track';
import { quality } from '../quality';
import type { Road } from './road';
import { hex } from './road-color';

export function buildTunnels(track: Track, group: THREE.Group, shine: Road['shine']) {
  const f = frame(),
    v = new THREE.Vector3();
  const rockMat = new THREE.MeshStandardNodeMaterial({ roughness: 1, side: THREE.DoubleSide });
  const grainy = mx_noise_float(positionWorld.mul(0.16)).mul(0.5).add(0.5),
    vein = pow(float(1).sub(abs(mx_fractal_noise_float(positionWorld.mul(0.03), 3, 2.1, 0.5))), 22);
  rockMat.colorNode = mix(hex('#0d0a0c'), hex('#2c2425'), grainy);
  rockMat.emissiveNode = mix(
    hex('#ff5fa8'),
    hex('#8f6bff'),
    mx_noise_float(positionWorld.mul(0.02)).mul(0.5).add(0.5),
  )
    .mul(vein)
    .mul(1.7)
    .add(shine(0.6, 0.35));
  const tunnels: Array<{
    from: number;
    to: number;
    mesh: THREE.Mesh;
  }> = [];
  for (let s = 0; s < track.length; s += 4) {
    if (track.kindAt(s) !== 'tunnel') continue;
    const from = s;
    while (s < track.length && track.kindAt(s) === 'tunnel') s += 4;
    const STEP = quality.level === 'basic' ? 16 : quality.level === 'lite' ? 12 : 8,
      to = s,
      rows = Math.ceil((to - from) / STEP),
      ring = quality.level === 'basic' ? 14 : quality.level === 'lite' ? 18 : 22;
    track.at((from + to) / 2, f);
    const origin = f.p.clone(),
      pos: number[] = [],
      idx: number[] = [];
    for (const shell of [0, 1])
      for (let r = 0; r <= rows; r++) {
        const at = Math.min(to, from + r * STEP);
        track.at(at, f);
        const mouth = Math.max(0, 1 - Math.min(at - from, to - at) / 46);
        for (let i = 0; i < ring; i++) {
          const a = (i / ring) * Math.PI * 2,
            lump =
              Math.sin(a * 3 + at * 0.05) * 1.6 +
              Math.sin(a * 5 - at * 0.11) * 1.1 +
              Math.sin(a * 9 + at * 0.23) * 0.7;
          const rad = shell ? 44 + lump * 5 - mouth * 12 : 23 + lump + mouth * mouth * 9;
          v.copy(f.p)
            .addScaledVector(f.side, Math.cos(a) * rad)
            .addScaledVector(f.u, Math.sin(a) * rad + 4)
            .sub(origin);
          pos.push(v.x, v.y, v.z);
        }
      }
    const layer = (rows + 1) * ring;
    for (const shell of [0, 1])
      for (let r = 0; r < rows; r++)
        for (let i = 0; i < ring; i++) {
          const a = shell * layer + r * ring + i,
            b = shell * layer + r * ring + ((i + 1) % ring);
          idx.push(a, b, a + ring, b, b + ring, a + ring);
        }
    for (const r of [0, rows])
      for (let i = 0; i < ring; i++) {
        const a = r * ring + i,
          b = r * ring + ((i + 1) % ring);
        idx.push(a, b, a + layer, b, b + layer, a + layer);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, rockMat);
    mesh.position.copy(origin);
    group.add(mesh);
    tunnels.push({ from, to, mesh });
  }
  for (let s = 0; s < track.length; s += 4) {
    if (track.kindAt(s) !== 'spindle') continue;
    const from = s;
    while (s < track.length && track.kindAt(s) === 'spindle') s += 4;
    const a = new THREE.Vector3(),
      n = 48,
      pts = Array.from({ length: n }, (_, i) =>
        track.at(from + ((s - from) * i) / (n - 1), frame()).p.clone(),
      );
    pts.forEach((p) => a.addScaledVector(p, 1 / n));
    const axis = new THREE.Vector3();
    for (let i = 0; i + 8 < n; i++)
      axis.add(new THREE.Vector3().crossVectors(pts[i]!.clone().sub(a), pts[i + 8]!.clone().sub(a)));
    const climb = pts[n - 6]!.clone().sub(pts[5]!);
    axis.normalize();
    if (axis.dot(climb) < 0) axis.negate();
    const tower = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0.4 });
    const cell = vec2(uv().x.mul(64), uv().y.mul(150)),
      lit = step(0.62, fract(floor(cell.x).mul(12.9898).add(floor(cell.y).mul(78.233)).sin().mul(43758.5)));
    const pane = step(0.22, fract(cell.x))
      .mul(step(0.3, fract(cell.y)))
      .mul(lit);
    tower.colorNode = mix(hex('#343b55'), hex('#4b5474'), step(0.5, fract(uv().y.mul(18))));
    const off = positionWorld.sub(cameraPosition).length(),
      floors = smoothstep(0.1, 0.04, abs(fract(uv().y.mul(30)).sub(0.5)));
    tower.emissiveNode = mix(hex('#ffd9a0'), hex('#b58cff'), step(0.7, fract(floor(cell.y).mul(0.37))))
      .mul(mix(pane.mul(1.5), floors.mul(0.6), smoothstep(280, 800, off)))
      .add(shine(0.5, 0.6));
    const body = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          [0, -900],
          [8, -840],
          [34, -420],
          [60, -260],
          [64, -60],
          [86, -50],
          [86, -26],
          [64, -16],
          [62, 170],
          [104, 190],
          [104, 216],
          [60, 232],
          [40, 430],
          [10, 800],
          [0, 980],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
        40,
      ),
      tower,
    );
    body.position.copy(a);
    body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    group.add(body);
  }

  return tunnels;
}
