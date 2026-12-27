import * as THREE from 'three/webgpu';

export interface Piece<K extends string = string> {
  length: number;
  yaw: number;
  pitch: number;
  roll: number;
  kind: K;
}

export interface Act {
  id: string;
  name: string;
  color: string;
  from: number;
}

const D = Math.PI / 180;
export function pieces<K extends string>(open: K) {
  const S = (length: number, kind: K = open): Piece<K> => ({ length, yaw: 0, pitch: 0, roll: 0, kind });
  const T = (deg: number, radius: number, kind: K = open): Piece<K> => ({
    length: Math.abs(deg) * D * radius,
    yaw: deg * D,
    pitch: 0,
    roll: 0,
    kind,
  });
  const P = (deg: number, radius: number, kind: K = open): Piece<K> => ({
    length: Math.abs(deg) * D * radius,
    yaw: 0,
    pitch: deg * D,
    roll: 0,
    kind,
  });
  const R = (deg: number, length: number, kind: K = open): Piece<K> => ({
    length,
    yaw: 0,
    pitch: 0,
    roll: deg * D,
    kind,
  });
  const whole = (
    turns: number,
    length: number,
    axis: [yaw: number, pitch: number, roll: number],
    kind: K,
  ): Piece<K> => {
    const n = Math.hypot(...axis);
    const k = (turns * Math.PI * 2) / n;
    return { length, yaw: axis[0] * k, pitch: axis[1] * k, roll: axis[2] * k, kind };
  };
  const LOOP = (radius: number, side: 1 | -1, kind: K = open) =>
    whole(1, Math.PI * 2 * radius, [0, 1, 0.2 * side], kind);
  const SPIRAL = (turns: number, radius: number, side: 1 | -1, climb: number, kind: K = open) =>
    whole(turns, Math.PI * 2 * radius * turns, [side, 0, climb * side], kind);
  const BARREL = (length: number, side: 1 | -1, wide: number, kind: K = open) =>
    whole(1, length, [0, wide, side], kind);
  const JUMP = (deg: number, gap: K) => [
    P(deg, 420),
    S(60),
    { ...P(-deg * 2, 700), kind: gap },
    S(60),
    P(deg, 520),
  ];
  return { S, T, P, R, LOOP, SPIRAL, BARREL, JUMP };
}

export interface Frame {
  p: THREE.Vector3;
  t: THREE.Vector3;
  u: THREE.Vector3;
  side: THREE.Vector3;
}

export const frame = (): Frame => ({
  p: new THREE.Vector3(),
  t: new THREE.Vector3(),
  u: new THREE.Vector3(),
  side: new THREE.Vector3(),
});
export interface Track<K extends string = string> {
  readonly length: number;
  readonly start: number;
  readonly race: number;
  readonly count: number;
  readonly acts: Act[];
  at(s: number, out: Frame): Frame;
  kindAt(s: number): K;
  actAt(s: number): number;
  bendAt(s: number): {
    yaw: number;
    pitch: number;
  };
}

export function walkTrack<K extends string>(o: {
  acts: ReadonlyArray<{
    id: string;
    name: string;
    color: string;
    pieces: Piece<K>[];
  }>;
  step: number;
  start: number;
  runout: number;
  bank?: number;
}): Track<K> {
  const { step: STEP, start, runout, bank = 210 } = o;
  const pos: number[] = [];
  const fwd: number[] = [];
  const up: number[] = [];
  const yaws: number[] = [];
  const pitches: number[] = [];
  const kinds: K[] = [];
  const actOf: number[] = [];
  const acts: Act[] = [];
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const w = new THREE.Vector3();
  const t = new THREE.Vector3();
  const u = new THREE.Vector3();
  const ease = (k: number, whole: boolean) => {
    const r = whole ? 0.1 : 0.32;
    return k < r ? k / r : k > 1 - r ? (1 - k) / r : 1;
  };
  o.acts.forEach((act, a) => {
    acts.push({ id: act.id, name: act.name, color: act.color, from: (pos.length / 3) * STEP });
    for (const piece of act.pieces) {
      const n = Math.max(1, Math.round(piece.length / STEP));
      const rounds = Math.hypot(piece.yaw, piece.pitch, piece.roll) > 6;
      let sum = 0;
      for (let i = 0; i < n; i++) sum += ease((i + 0.5) / n, rounds);
      for (let i = 0; i < n; i++) {
        const k = ease((i + 0.5) / n, rounds) / sum;
        t.set(0, 0, 1).applyQuaternion(q);
        u.set(0, 1, 0).applyQuaternion(q);
        pos.push(p.x, p.y, p.z);
        fwd.push(t.x, t.y, t.z);
        up.push(u.x, u.y, u.z);
        yaws.push((piece.yaw * k) / STEP);
        pitches.push((piece.pitch * k) / STEP);
        kinds.push(piece.kind);
        actOf.push(a);
        w.set(-piece.pitch * k, piece.yaw * k, piece.roll * k);
        const angle = w.length();
        if (angle > 1e-9) {
          turn.setFromAxisAngle(w.divideScalar(angle), angle / 2);
          q.multiply(turn);
        }
        p.addScaledVector(t.set(0, 0, 1).applyQuaternion(q), STEP);
        if (angle > 1e-9) q.multiply(turn).normalize();
      }
    }
  });
  const count = kinds.length;
  const want = yaws.map((y) => -Math.atan(y * bank));
  let lean = want.slice();
  for (let pass = 0; pass < 10; pass++) {
    const was = lean;
    lean = was.map((_, i) => {
      let s = 0;
      let n = 0;
      for (let d = -5; d <= 5; d++) {
        const v = was[i + d];
        if (v !== undefined) {
          s += v;
          n++;
        }
      }
      return s / n;
    });
  }
  for (let i = 0; i < count; i++) {
    t.set(fwd[i * 3]!, fwd[i * 3 + 1]!, fwd[i * 3 + 2]!);
    u.set(up[i * 3]!, up[i * 3 + 1]!, up[i * 3 + 2]!);
    u.applyAxisAngle(t, lean[i]!);
    up[i * 3] = u.x;
    up[i * 3 + 1] = u.y;
    up[i * 3 + 2] = u.z;
  }
  const P3 = new Float32Array(pos);
  const F3 = new Float32Array(fwd);
  const U3 = new Float32Array(up);
  const length = (count - 1) * STEP;
  const index = (s: number) => Math.min(count - 1, Math.max(0, Math.round(s / STEP)));
  return {
    length,
    start,
    race: length - start - runout,
    count,
    acts,
    at(s, out) {
      const f = Math.min(count - 1.001, Math.max(0, s / STEP));
      const i = Math.floor(f);
      const k = f - i;
      const a = i * 3;
      const b = a + 3;
      const mix = (arr: Float32Array, v: THREE.Vector3) =>
        v.set(
          arr[a]! + (arr[b]! - arr[a]!) * k,
          arr[a + 1]! + (arr[b + 1]! - arr[a + 1]!) * k,
          arr[a + 2]! + (arr[b + 2]! - arr[a + 2]!) * k,
        );
      mix(P3, out.p);
      mix(F3, out.t).normalize();
      mix(U3, out.u);
      out.u.addScaledVector(out.t, -out.u.dot(out.t)).normalize();
      out.side.crossVectors(out.u, out.t);
      return out;
    },
    kindAt: (s) => kinds[index(s)]!,
    actAt: (s) => actOf[index(s)]!,
    bendAt: (s) => ({ yaw: yaws[index(s)]!, pitch: pitches[index(s)]! }),
  };
}
