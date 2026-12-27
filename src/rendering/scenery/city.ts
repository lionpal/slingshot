import {
  abs,
  attribute,
  cameraPosition,
  cross,
  floor,
  fract,
  instancedBufferAttribute,
  mix,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  step,
  time,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Track } from '../../course/track';
import { quality } from '../quality';
import { ROAD_REACH, type Road } from './road';

const hex = (c: string) => {
  const k = new THREE.Color(c);
  return vec3(k.r, k.g, k.b);
};
const rng = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
type F = THREE.Node<'float'>;
const ib = <T extends THREE.Node>(a: number[], n: number) =>
  instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(a), n)) as unknown as T;
const UP = new THREE.Vector3(0.12, 1, -0.08).normalize();
const SPIRES: Array<Array<[number, number]>> = [
  [
    [0, -420],
    [10, -400],
    [22, -200],
    [26, -20],
    [42, -10],
    [42, 12],
    [24, 22],
    [18, 250],
    [7, 430],
    [0, 540],
  ],
  [
    [0, -380],
    [14, -360],
    [30, -120],
    [30, -60],
    [50, -50],
    [50, -28],
    [30, -18],
    [30, 120],
    [42, 130],
    [42, 152],
    [24, 162],
    [20, 300],
    [10, 370],
    [0, 460],
  ],
  [
    [0, -320],
    [18, -300],
    [26, -20],
    [58, 30],
    [66, 80],
    [42, 112],
    [22, 140],
    [22, 270],
    [12, 330],
    [0, 400],
  ],
];
export function createCity(track: Track, road: Road) {
  const i = track.acts.findIndex((a) => a.name === 'The Spindle'),
    from = track.acts[i]!.from,
    to = track.acts[i + 1]!.from;
  const r = rng(73),
    v = new THREE.Vector3(),
    w = new THREE.Vector3(),
    f = { p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), side: new THREE.Vector3() };
  const at = (s: number) => track.at(s, f as never);
  const seg =
    quality.level === 'basic'
      ? 6
      : quality.level === 'lite'
        ? 10
        : quality.tier === 'low'
          ? 14
          : quality.tier === 'mid'
            ? 22
            : 30;
  const seed = attribute('seed', 'float');
  const spire = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.45 });
  const cell = vec2(uv().x.mul(56), uv().y.mul(220)),
    id = floor(cell);
  const hash = (a: F, b: F) => fract(sin(a.mul(12.9898).add(b.mul(78.233)).add(seed.mul(31.7))).mul(43758.5));
  const lit = step(0.7, hash(id.x, id.y));
  const pane = step(0.25, fract(cell.x))
    .mul(step(0.35, fract(cell.y)))
    .mul(lit);
  const far = positionWorld.sub(cameraPosition).length(),
    floors = smoothstep(0.1, 0.03, abs(fract(uv().y.mul(70)).sub(0.5)));
  spire.colorNode = mix(
    hex('#181b2b'),
    hex('#3a4160'),
    hash(floor(uv().x.mul(10)), floor(uv().y.mul(36))).mul(0.7),
  );
  const warm = mix(hex('#ffd59a'), hex('#c39bff'), step(0.72, hash(id.y.mul(0.37), seed)));
  const tip = smoothstep(0.965, 0.985, uv().y).mul(
    pow(
      sin(time.mul(1.7).add(seed.mul(40)))
        .mul(0.5)
        .add(0.5),
      6,
    ),
  );
  const reach = ROAD_REACH,
    coming = smoothstep(reach, reach * 0.7, far);
  const windows = warm
    .mul(mix(pane.mul(1.2), floors.mul(0.35), smoothstep(500, 1400, far)))
    .add(hex('#ff3048').mul(tip).mul(9))
    .mul(coming)
    .add(road.shine(0.45, 0.55));
  const neon = mix(hex('#26d3eb'), mix(hex('#fc647b'), hex('#a68aff'), step(0.64, seed)), step(0.34, seed));
  const shaft = smoothstep(0.047, 0.014, abs(fract(uv().x.mul(4).add(seed)).sub(0.5)));
  const car = smoothstep(0.035, 0.004, abs(uv().y.sub(fract(time.mul(0.077).add(seed)))));
  const ends = smoothstep(0.12, 0.25, uv().y).mul(smoothstep(0.89, 0.78, uv().y));
  const deck = smoothstep(0.018, 0.004, abs(uv().y.sub(0.42)));
  const trim = shaft.mul(ends).mul(car.mul(4.0).add(1.35)).add(deck.mul(1.3));
  spire.emissiveNode = windows.add(
    neon
      .mul(trim)
      .mul(coming)
      .mul(smoothstep(1150, 480, far)),
  );
  const band = new THREE.MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.5 });
  const ring = vec2(uv().x.mul(220), uv().y),
    outer = smoothstep(0.18, 0.08, abs(uv().y.sub(0.5)));
  band.colorNode = hex('#2a3048');
  band.emissiveNode = mix(hex('#bfe0ff'), hex('#8a4dff'), step(0.66, fract(floor(ring.x).mul(0.37))))
    .mul(outer.mul(step(0.3, fract(ring.x))).mul(1.8))
    .mul(coming)
    .add(road.shine(0.4, 0.6));
  const batches: Array<{
    mesh: THREE.InstancedMesh;
    parts: Array<{
      m: THREE.Matrix4;
      seed: number;
      bounds: THREE.Sphere;
    }>;
    seeds?: THREE.InstancedBufferAttribute;
    visible: Uint16Array;
  }> = [];
  function add(
    mesh: THREE.InstancedMesh,
    copies: Array<{
      m: THREE.Matrix4;
      seed: number;
    }>,
    seeds?: THREE.InstancedBufferAttribute,
  ) {
    copies.forEach((part, i) => mesh.setMatrixAt(i, part.m));
    mesh.computeBoundingSphere();
    const parts = copies.map((part) => ({
      ...part,
      bounds: mesh.geometry.boundingSphere!.clone().applyMatrix4(part.m),
    }));
    batches.push({ mesh, parts, seeds, visible: Uint16Array.from(parts.keys()) });
    road.keep(mesh);
  }
  const kinds = SPIRES.map(
    (pts) =>
      new THREE.LatheGeometry(
        pts.map(([x, y]) => new THREE.Vector2(x, y)),
        seg,
      ),
  );
  const torus =
    quality.level === 'basic'
      ? new THREE.TorusGeometry(1, 0.05, 3, 16)
      : new THREE.TorusGeometry(
          1,
          0.05,
          quality.tier === 'low' ? (quality.level === 'full' ? 5 : 4) : 6,
          quality.tier === 'low' ? (quality.level === 'full' ? 40 : 24) : 60,
        );
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), UP),
    flat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), UP);
  const m = new THREE.Matrix4(),
    size = new THREE.Vector3();
  const CHUNK = 1600,
    every = (quality.level === 'basic' ? 22 : 17) / Math.sqrt(quality.density);
  for (let a = from; a < to; a += CHUNK) {
    const placed: Array<{
        kind: number;
        m: THREE.Matrix4;
        seed: number;
      }> = [],
      rings: Array<{
        m: THREE.Matrix4;
        seed: number;
      }> = [];
    for (let s = a; s < Math.min(to, a + CHUNK); s += every) {
      at(s + r() * every);
      const ang = r() * Math.PI * 2,
        k = 0.3 + Math.pow(r(), 2.2) * 1.25,
        out = 90 + k * 70 + Math.pow(r(), 1.3) * 900,
        kind = Math.floor(r() * 3);
      v.copy(f.p)
        .addScaledVector(f.side, Math.cos(ang) * out)
        .addScaledVector(f.u, Math.sin(ang) * out);
      let ok = true;
      for (let y = -420; y <= 540 && ok; y += 40)
        ok = road.clear(w.copy(v).addScaledVector(UP, y * k), 26 + 66 * k);
      if (!ok) continue;
      const sd = r();
      placed.push({
        kind,
        m: m
          .compose(
            v,
            turn
              .clone()
              .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28)),
            size.setScalar(k),
          )
          .clone(),
        seed: sd,
      });
      if (r() < 0.3) {
        const R = (90 + r() * 110) * k,
          y = (r() * 200 - 60) * k;
        let clear = true;
        for (let i = 0; i < 16 && clear; i++) {
          const q = (i / 16) * Math.PI * 2;
          w.set(Math.cos(q) * R, 0, Math.sin(q) * R)
            .applyQuaternion(turn)
            .add(v)
            .addScaledVector(UP, y);
          clear = road.clear(w, 24 + 6 * k);
        }
        if (clear)
          rings.push({
            m: m.compose(w.copy(v).addScaledVector(UP, y), flat, size.set(R, R, R * 1.6)).clone(),
            seed: sd,
          });
      }
    }
    kinds.forEach((geo, kind) => {
      const mine = placed.filter((p) => p.kind === kind);
      if (!mine.length) return;
      const g = geo.clone();
      const seeds = new THREE.InstancedBufferAttribute(new Float32Array(mine.map((p) => p.seed)), 1);
      g.setAttribute('seed', seeds);
      add(new THREE.InstancedMesh(g, spire, mine.length), mine, seeds);
    });
    if (rings.length) add(new THREE.InstancedMesh(torus, band, rings.length), rings);
  }
  const laneA: number[] = [],
    laneD: number[] = [],
    phase: number[] = [],
    pace: number[] = [],
    hue: number[] = [];
  const lanes = (from: number, to: number, everyLane: number) => {
    const spheres: THREE.Sphere[] = [];
    for (let s = from; s < to; s += everyLane) {
      at(s + r() * everyLane);
      for (let tries = 0; tries < 6; tries++) {
        const over = (r() < 0.5 ? 1 : -1) * (26 + Math.pow(r(), 2) * 130),
          across = (r() - 0.5) * 120;
        const c = v.copy(f.p).addScaledVector(f.u, over).addScaledVector(f.side, across).clone();
        const d = new THREE.Vector3()
          .copy(f.side)
          .multiplyScalar(r() < 0.5 ? 1 : -1)
          .addScaledVector(f.t, (r() - 0.5) * 1.2)
          .addScaledVector(f.u, (r() - 0.5) * 0.2)
          .normalize();
        const L = 1600 + r() * 1400;
        let ok = true;
        for (let x = -L / 2; x <= L / 2 && ok; x += 25) ok = road.clear(w.copy(c).addScaledVector(d, x), 20);
        if (!ok) continue;
        const start = c.clone().addScaledVector(d, -L / 2),
          many = Math.max(4, Math.round((6 + r() * 14) * Math.sqrt(quality.density))),
          speed = 140 + r() * 160,
          gap = 0.03 + r() * 0.05,
          tone = r();
        for (let i = 0; i < many; i++) {
          laneA.push(start.x, start.y, start.z);
          laneD.push(d.x * L, d.y * L, d.z * L);
          phase.push(i * gap + r() * 0.01);
          pace.push(speed / L);
          hue.push(tone);
        }
        spheres.push(new THREE.Sphere(c, L / 2 + 20));
        break;
      }
    }
    return spheres;
  };
  const CH = 1600;
  for (let a = from; a < to; a += CH) {
    const before = pace.length;
    const spheres = lanes(
      a,
      Math.min(to, a + CH),
      (quality.level === 'basic' ? 220 : 150) / Math.sqrt(quality.density),
    );
    if (pace.length === before) continue;
    const slice = (arr: number[], n: number) => arr.slice(before * n, pace.length * n);
    const hullG = new THREE.BoxGeometry(5.5, 2.6, 20),
      wake = new THREE.BoxGeometry(1.4, 1.4, 130).translate(0, 0, -75),
      nose = new THREE.BoxGeometry(2.4, 2.4, 2.4).translate(0, 0, 11);
    const paint = (g: THREE.BufferGeometry, k: number) => {
      g.setAttribute(
        'kind',
        new THREE.Float32BufferAttribute(new Array(g.getAttribute('position').count).fill(k), 1),
      );
      return g.toNonIndexed();
    };
    const parts = [paint(hullG, 0), paint(wake, 1), paint(nose, 2)];
    const merged = new THREE.BufferGeometry(),
      keys = ['position', 'normal', 'kind'] as const;
    for (const key of keys)
      merged.setAttribute(
        key,
        new THREE.Float32BufferAttribute(
          parts.flatMap((p) => Array.from(p.getAttribute(key).array as Float32Array)),
          key === 'kind' ? 1 : 3,
        ),
      );
    const n = pace.length - before,
      pack = (x: number[], y: number[]) => {
        const o: number[] = [];
        for (let i = 0; i < n; i++)
          o.push(...x.slice((before + i) * 3, (before + i + 1) * 3), y[before + i]!);
        return o;
      };
    const AP = ib<THREE.Node<'vec4'>>(pack(laneA, phase), 4),
      DR = ib<THREE.Node<'vec4'>>(pack(laneD, pace), 4),
      H = ib<F>(slice(hue, 1), 1);
    const A = AP.xyz,
      P = AP.w,
      D = DR.xyz,
      R = DR.w;
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const k = fract(time.mul(R).add(P)),
      dir = normalize(D),
      side = normalize(cross(vec3(UP.x, UP.y, UP.z), dir)),
      up = cross(dir, side);
    const local = positionLocal;
    mat.positionNode = A.add(D.mul(k)).add(side.mul(local.x)).add(up.mul(local.y)).add(dir.mul(local.z));
    const part = attribute('kind', 'float'),
      tail = smoothstep(-140, -10, attribute('position', 'vec3').z);
    const lamp = mix(hex('#ffb36a'), mix(hex('#9fd8ff'), hex('#c38bff'), step(0.5, H)), step(0.3, H));
    const showing = smoothstep(0, 0.05, k).mul(smoothstep(1, 0.95, k));
    mat.colorNode = mix(
      mix(hex('#2a3048'), lamp.mul(tail.mul(3.2)), step(0.5, part)),
      vec3(5, 5, 5),
      step(1.5, part),
    ).mul(showing);
    const mesh = new THREE.InstancedMesh(merged, mat, pace.length - before);
    for (let i = 0; i < pace.length - before; i++) mesh.setMatrixAt(i, m.identity());
    const box = new THREE.Box3();
    for (const sp of spheres) box.union(sp.getBoundingBox(new THREE.Box3()));
    mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    road.keep(mesh);
  }
  const frustum = new THREE.Frustum(),
    projection = new THREE.Matrix4();
  return (camera: THREE.Camera) => {
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projection, camera.coordinateSystem);
    for (const { mesh, parts, seeds, visible } of batches) {
      if (!mesh.visible) continue;
      let n = 0,
        changed = false;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i]!;
        if (!frustum.intersectsSphere(part.bounds)) continue;
        if (visible[n] !== i) {
          visible[n] = i;
          mesh.setMatrixAt(n, part.m);
          seeds?.setX(n, part.seed);
          changed = true;
        }
        n++;
      }
      mesh.count = n;
      if (!n) mesh.visible = false;
      if (changed) {
        mesh.instanceMatrix.needsUpdate = true;
        if (seeds) seeds.needsUpdate = true;
      }
    }
  };
}
