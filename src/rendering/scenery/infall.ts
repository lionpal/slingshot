import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  abs,
  attribute,
  cameraPosition,
  cos,
  cross,
  float,
  Fn,
  fract,
  instancedBufferAttribute,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  time,
  uniform,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Track } from '../../course/track';
import { quality } from '../quality';
import { ROAD_REACH, type Road } from './road';
import type { Space } from './space';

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
const ember = (heat: F) => {
  const a = mix(hex('#3a0608'), hex('#c2280c'), smoothstep(0.05, 0.3, heat));
  return mix(
    mix(a, hex('#ff8a2a'), smoothstep(0.25, 0.55, heat)),
    hex('#ffe0a0'),
    smoothstep(0.55, 0.9, heat),
  );
};
export function createInfall(track: Track, road: Road, space: Space) {
  const act = track.acts.find((a) => a.name === 'The Event Horizon')!,
    from = act.from,
    to = track.length - 1500;
  const r = rng(181),
    v = new THREE.Vector3(),
    w = new THREE.Vector3(),
    f = { p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), side: new THREE.Vector3() };
  const at = (s: number) => track.at(s, f as never);
  const toHoleU = uniform(new THREE.Vector3(0, 0, 1)),
    heatU = uniform(1);
  const lump = (seed: number) => {
    const ball = new THREE.IcosahedronGeometry(
      1,
      quality.level === 'basic' ? 1 : quality.level === 'lite' ? 2 : quality.tier === 'low' ? 3 : 4,
    );
    ball.deleteAttribute('uv');
    ball.deleteAttribute('normal');
    const g = mergeVertices(ball, 1e-4),
      p = g.getAttribute('position') as THREE.BufferAttribute,
      q = rng(seed),
      k = Array.from({ length: 6 }, () => q() * 7);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const cut = v.x * 0.8 + v.y * 0.5 > 0.55 + 0.1 * Math.sin(v.z * 5 + k[5]!);
      v.multiplyScalar(
        1 +
          0.3 * Math.sin(v.x * 2.3 + k[0]!) * Math.sin(v.y * 2.1 + k[1]!) +
          0.16 * Math.sin(v.z * 4.1 + k[2]!) * Math.sin(v.x * 3.3 + k[3]!) +
          0.06 * Math.sin(v.y * 9 + v.z * 8 + k[4]!),
      );
      if (cut) v.multiplyScalar(0.86);
      p.setXYZ(i, v.x, v.y * 0.8, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const rock = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  const grain = mx_noise_float(positionWorld.mul(0.07)).mul(0.5).add(0.5);
  rock.colorNode = mix(hex('#141012'), hex('#4a3e3c'), grain);
  rock.emissiveNode = Fn(() => {
    const facing = max(normalize(normalWorld).dot(toHoleU), 0).toVar();
    const crack = pow(
      float(1).sub(
        abs(mx_fractal_noise_float(positionWorld.mul(0.045), quality.level === 'full' ? 3 : 2, 2.1, 0.5)),
      ),
      14,
    );
    const heat = pow(facing, 2.2)
      .mul(0.55)
      .add(crack.mul(facing.mul(0.8).add(0.15)))
      .mul(heatU);
    const reach = ROAD_REACH,
      coming = smoothstep(reach, reach * 0.7, positionWorld.sub(cameraPosition).length());
    return ember(heat).mul(heat.mul(2.4)).mul(coming).add(road.shine(0.6, 0.35));
  })();
  const shapes = [lump(5), lump(23), lump(47)],
    m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    size = new THREE.Vector3();
  const CHUNK = 1600,
    every = 8 / Math.sqrt(quality.density);
  for (let a = from; a < to; a += CHUNK) {
    const places: THREE.Matrix4[][] = [[], [], []];
    for (let s = a; s < Math.min(to, a + CHUNK); s += every) {
      at(s + r() * every);
      const ang = r() * Math.PI * 2,
        scale = 1.5 + Math.pow(r(), 4) * 58,
        out = 26 + scale * 1.5 + Math.pow(r(), 1.5) * 420;
      v.copy(f.p)
        .addScaledVector(f.side, Math.cos(ang) * out)
        .addScaledVector(f.u, Math.sin(ang) * out);
      if (!road.clear(v, 22 + scale * 1.45)) continue;
      size.set(scale * (0.7 + r() * 0.6), scale, scale * (0.7 + r() * 0.6));
      places[Math.floor(r() * 3)]!.push(
        m.compose(v, q.set(r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5).normalize(), size).clone(),
      );
    }
    places.forEach((list, k) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(shapes[k]!, rock, list.length);
      list.forEach((p, i) => mesh.setMatrixAt(i, p));
      mesh.computeBoundingSphere();
      road.keep(mesh);
    });
  }
  const chip = new THREE.IcosahedronGeometry(1, 0);
  const sA: number[] = [],
    sD: number[] = [],
    sPhase: number[] = [],
    sRate: number[] = [],
    sRound: number[] = [],
    sSize: number[] = [];
  const hole = new THREE.Vector3();
  for (let a = from; a < to; a += CHUNK) {
    const before = sRate.length,
      spheres: THREE.Sphere[] = [];
    for (let s = a; s < Math.min(to, a + CHUNK); s += 300 / Math.sqrt(quality.density)) {
      at(s + r() * 200);
      space.holeAt((s - track.start) / track.race, hole);
      for (let tries = 0; tries < 8; tries++) {
        const ang = r() * Math.PI * 2,
          out = 55 + Math.pow(r(), 1.6) * 320,
          L = 1800 + r() * 1200;
        const mid = v
          .copy(f.p)
          .addScaledVector(f.side, Math.cos(ang) * out)
          .addScaledVector(f.u, Math.sin(ang) * out)
          .clone();
        const start = mid.clone().addScaledVector(hole, -L * 0.45);
        let ok = true;
        for (let x = 0; x <= L && ok; x += 25)
          ok = road.clear(w.copy(start).addScaledVector(hole, x), 18 + 70 * (1 - x / L));
        if (!ok) continue;
        const many = quality.level === 'basic' ? 60 : quality.level === 'lite' ? 100 : 650,
          rate = (90 + r() * 70) / L;
        for (let i = 0; i < many; i++) {
          sA.push(start.x, start.y, start.z);
          sD.push(hole.x * L, hole.y * L, hole.z * L);
          sPhase.push(r());
          sRate.push(rate * (0.85 + r() * 0.3));
          sRound.push(r() * 6.28, Math.sqrt(r()));
          sSize.push(0.7 + Math.pow(r(), 4) * 7);
        }
        spheres.push(new THREE.Sphere(mid.clone().addScaledVector(hole, L * 0.05), L * 0.55 + 80));
        break;
      }
    }
    if (sRate.length === before) continue;
    const n = sRate.length - before,
      pack = (x: number[], xn: number, y: number[], yn: number) => {
        const o: number[] = [];
        for (let i = 0; i < n; i++)
          o.push(
            ...x.slice((before + i) * xn, (before + i + 1) * xn),
            ...y.slice((before + i) * yn, (before + i + 1) * yn),
          );
        return o;
      };
    const AP = ib<THREE.Node<'vec4'>>(pack(sA, 3, sPhase, 1), 4),
      DR = ib<THREE.Node<'vec4'>>(pack(sD, 3, sRate, 1), 4),
      OZ = ib<THREE.Node<'vec3'>>(pack(sRound, 2, sSize, 1), 3);
    const A = AP.xyz,
      P = AP.w,
      D = DR.xyz,
      R = DR.w,
      O = OZ.xy,
      Z = OZ.z;
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const k = fract(time.mul(R).add(P)),
      dir = normalize(D),
      p1 = normalize(cross(dir, vec3(0.31, 0.9, 0.3))),
      p2 = cross(dir, p1);
    const wide = mix(float(42), float(4), pow(k, 0.6)),
      turn = O.x.add(k.mul(5));
    const round = p1
      .mul(cos(turn))
      .add(p2.mul(sin(turn)))
      .mul(wide.mul(O.y));
    const z = Z.mul(float(1).sub(k.mul(0.5))).mul(smoothstep(0, 0.15, k).mul(smoothstep(1, 0.92, k))),
      stretch = k.mul(5).add(1.5);
    mat.positionNode = A.add(D.mul(k))
      .add(round)
      .add(p1.mul(positionLocal.x.mul(z)))
      .add(p2.mul(positionLocal.y.mul(z)))
      .add(dir.mul(positionLocal.z.mul(z).mul(stretch)));
    const heat = k.mul(0.24).add(0.32);
    const own = attribute('position', 'vec3');
    const head = smoothstep(-1, 1, own.z),
      body = own.x.mul(0.35).add(own.y.mul(0.25)).add(0.75);
    mat.colorNode = ember(heat.mul(head.mul(0.5).add(0.6)))
      .mul(1.3)
      .mul(body);
    const mesh = new THREE.InstancedMesh(chip, mat, sRate.length - before);
    for (let i = 0; i < sRate.length - before; i++) mesh.setMatrixAt(i, m.identity());
    const box = new THREE.Box3();
    for (const sp of spheres) box.union(sp.getBoundingBox(new THREE.Box3()));
    mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    road.keep(mesh);
  }
  return {
    update(toHole: THREE.Vector3, heat: number) {
      toHoleU.value.copy(toHole);
      heatU.value = heat;
    },
  };
}
