import { uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Plan } from '../../course/plan';
import { frame, HALF_WIDTH, type Track } from '../../course/track';
import { quality } from '../quality';
import { PLATE, type Rupture } from './rupture';
import type { Space } from './space';
import { buildAsteroids } from './asteroids';
import { buildFleet } from './fleet';
import { buildLights } from './lights';
import { STRIP_GOLD } from './road-color';
import { roadMaterials } from './road-materials';
import { buildTunnels } from './tunnels';

export { STRIP_GOLD } from './road-color';

const CHUNK = 400,
  ROWS = quality.level === 'basic' ? 12 : quality.level === 'lite' ? 6 : 4;
export const ROAD_REACH = 5200 * (quality.level === 'basic' ? 0.23 : Math.max(0.55, quality.reach));
export interface Road {
  group: THREE.Group;
  update(s: number, beat: number, camera: THREE.Camera): void;
  clear(p: THREE.Vector3, room: number): boolean;
  keep(o: THREE.Object3D): void;
  shine(rough: number, much: number): THREE.Node<'vec3'>;
  whole(): boolean;
}

export function createRoad(
  track: Track,
  mirror: Space['mirror'],
  plan: Plan,
  rupture: Rupture,
  startS = track.start,
): Road {
  const group = new THREE.Group();

  const { beatU, deckLoose, deck, veilLoose, veil, steelLoose, steel, shine } = roadMaterials(
    mirror,
    rupture,
  );
  const riderU = uniform(0);
  const f = frame(),
    v = new THREE.Vector3(),
    c = new THREE.Color();
  const W = HALF_WIDTH;
  const section: Array<[x: number, y: number]> = [
    [-W - 1.75, 1.0],
    [-W - 0.75, 1.2],
    [-W, 0.12],
    [-W * 0.5, 0],
    [0, -0.06],
    [W * 0.5, 0],
    [W, 0.12],
    [W + 0.75, 1.2],
    [W + 1.75, 1.0],
    [W + 0.7, -0.75],
    [4.2, -2.0],
    [-4.2, -2.0],
    [-W - 0.7, -0.75],
    [-W - 1.75, 1.0],
  ];
  const chunks: THREE.Object3D[] = [];
  const palette = track.acts.map((a) => new THREE.Color(a.color)),
    gold = new THREE.Color(STRIP_GOLD);
  const inStrip = (s: number) => plan.strips.some((k) => s >= k.from && s <= k.to);
  interface Loose {
    up: number[];
    middle: number[];
    at: number[];
  }
  const looseOf = (): Loose => ({ up: [], middle: [], at: [] });
  const putLoose = (o: Loose, s: number, plate: number, origin: THREE.Vector3) => {
    const l = rupture.loose(track, s, plate, origin);
    o.up.push(l.up.x, l.up.y, l.up.z, l.seed);
    o.middle.push(l.middle.x, l.middle.y, l.middle.z, l.at);
    o.at.push(s);
  };
  const withLoose = (g: THREE.BufferGeometry, o: Loose, at = false) => {
    g.setAttribute('up', new THREE.Float32BufferAttribute(o.up, 4));
    g.setAttribute('middle', new THREE.Float32BufferAttribute(o.middle, 4));
    if (at) g.setAttribute('at', new THREE.Float32BufferAttribute(o.at, 1));
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 520;
  };
  const layChunk = (from: number) => {
    const to = Math.min(track.length - 0.01, from + CHUNK),
      mid = (from + to) / 2;
    track.at(mid, f);
    const origin = f.p.clone();
    const broken = plan.zones.some((z) => z.from < to + PLATE && z.to > from - PLATE);
    const rowList: Array<{
      s: number;
      plate: number;
    }> = [];
    for (let r = 0; r <= Math.ceil((to - from) / ROWS); r++) {
      const s = Math.min(to, from + r * ROWS);
      rowList.push({ s, plate: broken ? Math.floor(s / PLATE) : 0 });
    }
    if (broken) {
      for (let k = Math.ceil(from / PLATE); k * PLATE < to; k++) {
        const b = k * PLATE;
        if (b <= from) continue;
        const i = rowList.findIndex((x) => x.s >= b);
        rowList.splice(i, rowList[i]!.s === b ? 1 : 0, { s: b, plate: k - 1 }, { s: b, plate: k });
      }
    }
    const pos: number[] = [],
      nor: number[] = [],
      uvs: number[] = [],
      tops: number[] = [],
      bends: number[] = [],
      tints: number[] = [],
      idx: number[] = [];
    const loose = looseOf(),
      rowTint: THREE.Color[] = [];
    const m = section.length;
    for (const { s, plate } of rowList) {
      track.at(s, f);
      const act = track.actAt(s),
        next = Math.min(palette.length - 1, act + 1),
        end = track.acts[next]!.from;
      c.copy(palette[act]!);
      if (next !== act && end - s < 160) c.lerp(palette[next]!, 1 - (end - s) / 160);
      const strip = inStrip(s);
      if (strip) c.copy(gold);
      rowTint.push(c.clone());
      const b = track.bendAt(s),
        hard = strip ? 1 : THREE.MathUtils.smoothstep(Math.hypot(b.yaw, b.pitch), 0.0022, 0.0045);
      for (let i = 0; i < m - 1; i++)
        for (const j of [i, i + 1]) {
          const [x, y] = section[j]!,
            [ax, ay] = section[i]!,
            [bx, by] = section[i + 1]!;
          v.copy(f.p).addScaledVector(f.side, x).addScaledVector(f.u, y).sub(origin);
          pos.push(v.x, v.y, v.z);
          const l = Math.hypot(bx - ax, by - ay),
            nx = -(by - ay) / l,
            ny = (bx - ax) / l;
          v.set(0, 0, 0).addScaledVector(f.side, nx).addScaledVector(f.u, ny);
          nor.push(v.x, v.y, v.z);
          uvs.push(x, s);
          bends.push(hard);
          tints.push(c.r, c.g, c.b);
          tops.push(i === 0 || i === 7 ? 2 : i >= 1 && i <= 6 ? 1 : 0);
          if (broken) putLoose(loose, s, plate, origin);
        }
    }
    const per = (m - 1) * 2;
    const joined = (r: number) =>
      rowList[r]!.plate === rowList[r + 1]!.plate &&
      track.kindAt((rowList[r]!.s + rowList[r + 1]!.s) / 2) !== 'gap';
    for (let r = 0; r < rowList.length - 1; r++) {
      if (!joined(r)) continue;
      for (let i = 0; i < m - 1; i++) {
        const a = r * per + i * 2,
          d = a + per;
        idx.push(a, a + 1, d, a + 1, d + 1, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('top', new THREE.Float32BufferAttribute(tops, 1));
    g.setAttribute('bend', new THREE.Float32BufferAttribute(bends, 1));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 3));
    g.setIndex(idx);
    if (broken) withLoose(g, loose);
    const mesh = new THREE.Mesh(g, broken ? deckLoose : deck);
    mesh.position.copy(origin);
    group.add(mesh);
    chunks.push(mesh);
    const cp: number[] = [],
      cu: number[] = [],
      ct: number[] = [],
      ci: number[] = [],
      cl = looseOf();
    for (const d of [-1, 1]) {
      const base = cp.length / 3;
      rowList.forEach(({ s, plate }, r) => {
        track.at(s, f);
        for (const h of [0, 1]) {
          v.copy(f.p)
            .addScaledVector(f.side, d * (W + 1.25 + h * 0.9))
            .addScaledVector(f.u, 1.1 + h * 3.1)
            .sub(origin);
          cp.push(v.x, v.y, v.z);
          cu.push(h, s);
          ct.push(rowTint[r]!.r, rowTint[r]!.g, rowTint[r]!.b);
          if (broken) putLoose(cl, s, plate, origin);
        }
        if (r < rowList.length - 1 && joined(r)) {
          const a = base + r * 2;
          ci.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      });
    }
    if (ci.length) {
      const c2 = new THREE.BufferGeometry();
      c2.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
      c2.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2));
      c2.setAttribute('tint', new THREE.Float32BufferAttribute(ct, 3));
      c2.setIndex(ci);
      if (broken) withLoose(c2, cl);
      const curtain = new THREE.Mesh(c2, broken ? veilLoose : veil);
      curtain.position.copy(origin);
      curtain.renderOrder = 60;
      group.add(curtain);
      chunks.push(curtain);
    }
    const bp: number[] = [],
      bn: number[] = [],
      bc: number[] = [],
      bg: number[] = [],
      bi: number[] = [],
      bl = looseOf();
    const F = frame();
    const beam = (
      s: number,
      ax: number,
      ay: number,
      bx: number,
      by: number,
      thick: number,
      deep: number,
      color: THREE.Color,
      glow: number,
    ) => {
      track.at(s, F);
      const dx = bx - ax,
        dy = by - ay,
        l = Math.hypot(dx, dy),
        ux = dx / l,
        uy = dy / l,
        px = -uy * thick,
        py = ux * thick;
      const corner = (x: number, y: number, z: number) =>
        v
          .copy(F.p)
          .addScaledVector(F.side, x)
          .addScaledVector(F.u, y)
          .addScaledVector(F.t, z)
          .sub(origin)
          .clone();
      const pts = [-deep, deep].flatMap((z) => [
        corner(ax - px, ay - py, z),
        corner(ax + px, ay + py, z),
        corner(bx + px, by + py, z),
        corner(bx - px, by - py, z),
      ]);
      for (const [a, b, d, e] of [
        [0, 1, 2, 3],
        [5, 4, 7, 6],
        [4, 0, 3, 7],
        [1, 5, 6, 2],
        [3, 2, 6, 7],
        [4, 5, 1, 0],
      ] as const) {
        const base = bp.length / 3,
          n = new THREE.Vector3()
            .crossVectors(pts[b]!.clone().sub(pts[a]!), pts[d]!.clone().sub(pts[a]!))
            .normalize();
        for (const k of [a, b, d, e]) {
          bp.push(pts[k]!.x, pts[k]!.y, pts[k]!.z);
          bn.push(n.x, n.y, n.z);
          bc.push(color.r, color.g, color.b);
          bg.push(glow);
          if (broken) putLoose(bl, s, Math.floor(s / PLATE), origin);
        }
        bi.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    };
    const hull = new THREE.Color('#56607c'),
      dark = new THREE.Color('#2a3046'),
      hot = new THREE.Color();
    for (let s = Math.ceil(from / 20) * 20; s < to; s += 20) {
      const kind = track.kindAt(s);
      hot.copy(inStrip(s) ? gold : palette[track.actAt(s)]!);
      if (kind === 'gap') continue;
      if (s % (quality.level === 'basic' ? 80 : 40) === 0)
        for (const d of [-1, 1]) {
          beam(s, d * (W + 1.9), -0.4, d * (W + 4.6), 5.4, 0.13, 0.9, dark, 0);
          beam(s, d * (W + 1.95), 0.6, d * (W + 4.35), 5.0, 0.06, 0.8, hot, 1.9);
        }
      if (kind === 'ribs' && s % 60 === 0) {
        const pts: Array<[number, number]> = [
          [-W - 5, -5],
          [-W - 9, 5],
          [-W - 5, 16],
          [0, 21],
          [W + 5, 16],
          [W + 9, 5],
          [W + 5, -5],
        ];
        for (let i = 0; i < pts.length - 1; i++) beam(s, ...pts[i]!, ...pts[i + 1]!, 1.1, 1.6, hull, 0);
        beam(s, -W - 4.3, 15.2, 0, 19.7, 0.16, 1.2, hot, 1.5);
        beam(s, 0, 19.7, W + 4.3, 15.2, 0.16, 1.2, hot, 1.5);
      }
      if (kind === 'truss') {
        beam(s, W + 3, -1, W + 3, 13, 0.4, 0.4, hull, 0);
        beam(s, W + 3, 13, -W - 3, 13, 0.35, 0.35, hull, 0);
        beam(s, -W - 3, 13, -W - 3, -1, 0.4, 0.4, hull, 0);
        if (s % 40 === 0) beam(s, -W - 3, 13, W + 3, 11.6, 0.18, 0.6, hot, 2.2);
      }
      if (kind === 'spindle' && s % 80 === 0) {
        beam(s, W + 2, -0.5, W + 26, 12, 0.7, 0.9, hull, 0);
        beam(s, -W - 2, -0.5, -W - 26, 12, 0.7, 0.9, hull, 0);
      }
      if (kind === 'open' && s % 260 === 0)
        for (const d of [-1, 1]) {
          beam(s, d * (W + 2), -1, d * (W + 6), 13, 0.75, 1.3, hull, 0);
          beam(s, d * (W + 6), 13, d * (W + 2.5), 17, 0.4, 0.9, hull, 0);
          beam(s, d * (W + 1.7), 2, d * (W + 5.2), 12.6, 0.1, 1.0, hot, 1.7);
        }
    }
    if (bi.length) {
      const b = new THREE.BufferGeometry();
      b.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
      b.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3));
      b.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
      b.setAttribute('glow', new THREE.Float32BufferAttribute(bg, 1));
      b.setIndex(bi);
      if (broken) withLoose(b, bl, true);
      const bm = new THREE.Mesh(b, broken ? steelLoose : steel);
      bm.position.copy(origin);
      group.add(bm);
      chunks.push(bm);
    }
  };
  let turn = 0;
  const pending: number[] = [],
    first = track.at(startS, frame()).p.clone(),
    seen = ROAD_REACH + CHUNK;
  for (let from = 0; from < track.length - 4; from += CHUNK) {
    if (track.at(Math.min(track.length - 0.01, from + CHUNK / 2), f).p.distanceTo(first) < seen)
      layChunk(from);
    else pending.push(from);
  }
  const mids = new Map(
    pending.map((from) => [from, track.at(Math.min(track.length - 0.01, from + CHUNK / 2), f).p.clone()]),
  );

  const tunnels = buildTunnels(track, group, shine);
  const { clear, r } = buildAsteroids(track, group, chunks, mirror);
  buildFleet(track, group, chunks, shine, clear, r);
  buildLights(track, group, plan, r);
  return {
    group,
    clear,
    keep(o) {
      group.add(o);
      chunks.push(o);
    },
    whole: () => pending.length === 0,
    shine: (rough, much) => shine(rough, much),
    update(s, beat, camera) {
      beatU.value = beat;
      riderU.value = s;
      const eye = camera.position,
        reach = ROAD_REACH;
      if (pending.length && ++turn % 3 === 0) {
        let k = 0,
          best = Infinity;
        for (let i = 0; i < pending.length; i++) {
          const d = mids.get(pending[i]!)!.distanceToSquared(eye);
          if (d < best) {
            best = d;
            k = i;
          }
        }
        layChunk(pending.splice(k, 1)[0]!);
      }
      for (const o of chunks) {
        const sphere = (o as THREE.InstancedMesh).isInstancedMesh
          ? (o as THREE.InstancedMesh).boundingSphere
          : null;
        const d = sphere
          ? sphere.center.distanceTo(eye) - sphere.radius
          : o.position.distanceTo(eye) - CHUNK / 2;
        o.visible = d < reach;
      }
      for (const t of tunnels) t.mesh.visible = t.mesh.position.distanceTo(eye) - (t.to - t.from) / 2 < reach;
    },
  };
}
