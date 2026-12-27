import {
  abs,
  attribute,
  cameraPosition,
  float,
  floor,
  fract,
  max,
  mix,
  mx_noise_float,
  normalWorld,
  positionWorld,
  smoothstep,
  step,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { frame, type Track } from '../../course/track';
import { quality } from '../quality';
import type { Road } from './road';
import { hex, rng } from './road-color';

export function buildFleet(
  track: Track,
  group: THREE.Group,
  chunks: THREE.Object3D[],
  shine: Road['shine'],
  clear: Road['clear'],
  r: () => number,
) {
  const near = frame(),
    v = new THREE.Vector3();
  const plateMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.5, flatShading: true });
  const local = attribute('local', 'vec3') as unknown as ReturnType<typeof vec3>,
    part = attribute('part', 'float') as unknown as ReturnType<typeof float>;
  const grid = vec2(local.z.div(9).add(floor(local.y.div(5)).mul(0.5)), local.y.add(local.x.mul(0.6)).div(5)),
    panel = floor(grid),
    gap = abs(fract(grid).sub(0.5));
  const tone = fract(panel.x.mul(12.9898).add(panel.y.mul(78.233)).sin().mul(43758.5));
  const far = positionWorld.sub(cameraPosition).length();
  plateMat.colorNode = mix(
    hex('#2b3142'),
    hex('#7d879f'),
    tone.mul(0.55).add(mx_noise_float(local.mul(0.03)).mul(0.3).add(0.2)),
  ).mul(
    smoothstep(0.46, 0.49, max(gap.x, gap.y))
      .mul(smoothstep(1400, 300, far))
      .mul(0.7)
      .oneMinus(),
  );
  const deckRow = abs(fract(local.y.div(7)).sub(0.5)),
    win = vec2(local.z.div(2.4), floor(local.y.div(7)));
  const lamp = fract(floor(win.x).mul(41.3).add(win.y.mul(17.9)).sin().mul(43758.5));
  const windows = smoothstep(0.09, 0.06, deckRow)
    .mul(step(0.3, fract(win.x)))
    .mul(step(0.55, lamp))
    .mul(step(part, 0.5))
    .mul(smoothstep(0.75, 0.55, abs(normalWorld.y)));
  const deckGlow = mix(
    windows,
    smoothstep(0.1, 0.05, deckRow).mul(0.28).mul(step(part, 0.5)),
    smoothstep(350, 1100, far),
  );
  plateMat.emissiveNode = mix(hex('#ffcf8a'), hex('#bfe0ff'), step(0.8, lamp))
    .mul(deckGlow)
    .mul(2.2)
    .add(hex('#6fb4ff').mul(step(1.5, part)).mul(7))
    .add(shine(0.5, 0.7));
  const greatShip = (seed: number) => {
    const q1 = rng(seed),
      pos: number[] = [],
      parts: number[] = [],
      idx: number[] = [];
    const put = (x: number, y: number, z: number, kind: number) => {
      pos.push(x, y, z);
      parts.push(kind);
      return parts.length - 1;
    };
    const N = 34,
      ring: number[][] = [];
    let step0 = 1;
    for (let i = 0; i <= N; i++) {
      const k = i / N,
        z = -280 + k * 560;
      if (i % 4 === 0) step0 = 0.86 + q1() * 0.28;
      const body =
          Math.pow(Math.min(1, (1 - k) * 1.9), 0.75) * (k < 0.08 ? 0.82 : 1) * (i === N ? 0.25 : step0),
        wd = 46 * body + 3,
        ht = 25 * Math.pow(body, 1.25) + 2;
      ring.push(
        (
          [
            [1, 0.18],
            [0.72, 0.62],
            [0.3, 1],
            [-0.3, 1],
            [-0.72, 0.62],
            [-1, 0.18],
            [-0.62, -0.75],
            [0.62, -0.75],
          ] as const
        ).map(([x, y]) => put(x * wd, y * ht, z, 0)),
      );
    }
    for (let i = 0; i < N; i++)
      for (let j = 0; j < 8; j++) {
        const a = ring[i]![j]!,
          b = ring[i]![(j + 1) % 8]!,
          c = ring[i + 1]![j]!,
          d = ring[i + 1]![(j + 1) % 8]!;
        idx.push(a, b, c, b, d, c);
      }
    const block = (x: number, y: number, z: number, w: number, h: number, l: number, kind = 0, taper = 1) => {
      const at: number[] = [];
      for (const [sy, t] of [
        [-0.5, 1],
        [0.5, taper],
      ] as const)
        for (const [sx, sz] of [
          [-0.5, -0.5],
          [0.5, -0.5],
          [0.5, 0.5],
          [-0.5, 0.5],
        ] as const)
          at.push(put(x + sx * w * t, y + sy * h, z + sz * l * t, kind));
      for (const [a, b, c, d] of [
        [0, 1, 2, 3],
        [7, 6, 5, 4],
        [0, 4, 5, 1],
        [1, 5, 6, 2],
        [2, 6, 7, 3],
        [3, 7, 4, 0],
      ] as const)
        idx.push(at[a]!, at[b]!, at[c]!, at[a]!, at[c]!, at[d]!);
    };
    const tower = -150 + q1() * 60;
    for (let i = 0; i < 5; i++) block(0, 24 + i * 9, tower - i * 6, 34 - i * 6, 12, 90 - i * 15, 0, 0.86);
    block(0, 70, tower - 24, 2.5, 34, 4, 1);
    block(0, 78, tower - 24, 22, 1.4, 2, 1);
    for (let i = 0; i < (quality.level === 'basic' ? 18 : 46); i++) {
      const z = -250 + q1() * 380,
        k = (z + 280) / 560,
        wide = 46 * Math.pow(Math.min(1, (1 - k) * 1.9), 0.75),
        w = 4 + q1() * 12,
        h = 2 + q1() * 7,
        l = 8 + q1() * 36,
        y = (q1() - 0.35) * 14,
        top = q1() > 0.5;
      for (const d of [-1, 1])
        top
          ? block(d * wide * (0.15 + q1() * 0.05 + (0.3 * ((i * 7) % 5)) / 5), 21 + h / 2, z, w, h, l, 1, 0.9)
          : block(d * wide * 0.96, y, z, w, h * 1.4, l, i % 3 ? 1 : 0, 0.92);
    }
    for (const d of [-1, 1]) {
      block(d * 62, -4, -150, 5, 16, 200, 0, 0.9);
      for (const z of [-220, -150, -90]) block(d * 50, -2, z, 26, 5, 14, 1);
    }
    block(0, -24, -60, 12, 14, 260, 1, 1.2);
    for (const [x, y, s] of [
      [0, 2, 15],
      [-25, 0, 11],
      [25, 0, 11],
      [-62, -4, 7],
      [62, -4, 7],
    ] as const) {
      const z = Math.abs(x) > 50 ? -251 : -281,
        hub = put(x, y, z - 1, 2),
        rim: number[] = [];
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        rim.push(put(x + Math.cos(a) * s, y + Math.sin(a) * s, z - 1, 2));
      }
      for (let k = 0; k < 18; k++) idx.push(hub, rim[(k + 1) % 18]!, rim[k]!);
      for (let k = 0; k < 18; k++) {
        const a = (k / 18) * Math.PI * 2;
        block(x + Math.cos(a) * (s + 1.2), y + Math.sin(a) * (s + 1.2), z - 3, 3, 3, 16, 1);
      }
    }
    const g0 = new THREE.BufferGeometry();
    g0.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g0.setAttribute('local', new THREE.Float32BufferAttribute(pos, 3));
    g0.setAttribute('part', new THREE.Float32BufferAttribute(parts, 1));
    g0.setIndex(idx);
    const g1 = g0.toNonIndexed();
    g1.computeVertexNormals();
    return g1;
  };
  plateMat.side = THREE.DoubleSide;
  const classes = [greatShip(3), greatShip(17), greatShip(41)];
  let built = 0;
  const hulk = (s: number, side: number, lift: number, scale: number) => {
    track.at(s, near);
    const geo = classes[built++ % classes.length]!,
      turnTo = new THREE.Quaternion(),
      ahead = near.t.clone(),
      above = near.u.clone(),
      left = near.side.clone();
    turnTo.setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, above, ahead));
    for (let off = 1; off < 4; off += 0.15) {
      const center = near.p
        .clone()
        .addScaledVector(left, side * off)
        .addScaledVector(above, lift * off);
      let ok = true;
      for (let z = -290; z <= 290 && ok; z += 29)
        ok = clear(v.copy(center).addScaledVector(ahead, z * scale), 34 + 66 * scale);
      if (!ok) continue;
      const mesh = new THREE.Mesh(geo, plateMat);
      mesh.position.copy(center);
      mesh.quaternion
        .copy(turnTo)
        .multiply(
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5)),
        );
      mesh.scale.setScalar(scale);
      group.add(mesh);
      chunks.push(mesh);
      return;
    }
  };
  const fleet: ReadonlyArray<readonly [act: number, at: number, side: number, lift: number, scale: number]> =
    [
      [0, 560, -120, 12, 0.7],
      [0, 900, 120, 6, 0.75],
      [0, 1500, -125, 20, 0.85],
      [0, 1900, 130, 30, 0.8],
      [0, 2300, 170, 60, 0.9],
      [0, 3300, -160, 20, 0.8],
      [0, 4600, 150, -40, 0.7],
      [0, 6100, -180, 80, 0.9],
      [0, 7500, 150, 20, 0.7],
      [0, 8900, -150, 40, 0.85],
      [0, 11000, 160, 30, 0.8],
      [0, 12600, -150, 50, 0.9],
      [0, 14300, 170, -30, 0.75],
      [0, 16000, -180, 70, 0.9],
      [0, 17800, 140, 20, 0.7],
      [0, 19500, -160, 40, 0.85],
      [3, 660, 170, 40, 0.8],
      [3, 4760, -190, 60, 0.9],
      [3, 8960, 170, -40, 0.8],
      [3, 13000, -170, 50, 0.85],
      [3, 16500, 180, 20, 0.8],
      [3, 20000, -160, 60, 0.9],
      [3, 22800, 170, 30, 0.8],
      [4, 1832, -170, 60, 0.9],
      [4, 5832, 180, 30, 0.9],
      [4, 9132, -160, 40, 0.8],
      [4, 12000, 170, 50, 0.85],
      [4, 15500, -180, 30, 0.9],
      [4, 18500, 160, 60, 0.8],
      [4, 20800, -170, 40, 0.9],
      [4, -2712, 160, 40, 0.85],
      [4, -1512, -150, 20, 0.9],
    ];
  for (const [a, at, side, lift, scale] of fleet) {
    const s = at < 0 ? track.length + at : track.acts[a]!.from + at;
    if (s > 0 && s < track.length) hulk(s, side, lift, scale);
  }
}
