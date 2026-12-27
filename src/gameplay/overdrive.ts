import {
  cos,
  float,
  Fn,
  fract,
  instancedBufferAttribute,
  mix,
  positionLocal,
  smoothstep,
  time,
  uniform,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Frame } from '../course/geometry';
import { quality } from '../rendering/quality';
import type { Racer } from '../ships/ship';

type F = THREE.Node<'float'>;
const prism = (t: F) => vec3(0.5, 0.5, 0.5).add(cos(t.mul(6.283).add(vec3(0, 2.09, 4.19))).mul(0.5));
const ease = (x: number, to: number, dt: number, s: number) => x + (to - x) * (1 - Math.exp(-dt / s));
const by = <T>(o: { high: T; mid: T; low: T; lite: T; basic: T }): T =>
  quality.level === 'full' ? o[quality.tier] : o[quality.level];
const FROM = 0.4,
  TOP = 1.35;
const UP = [0.2, 0.55, 0.85],
  DOWN = [0.12, 0.45, 0.72];
const HOLD = 1.5;
export type SurgeSave = {
  filtered?: number;
  k: number;
  stage: number;
  overSeconds: number;
  over: number;
  remainder: number;
};
export interface Surge {
  reading(sample: { hostTs: number; body: { effort: number; moving: boolean } }): void;
  snapshot(): SurgeSave;
  restore(saved: SurgeSave): void;
  readonly k: number;
  readonly stage: number;
  readonly punch: number;
  readonly overSeconds: number;
  update(
    elapsed: number,
    dt: number,
    effort: number,
    going: boolean,
    F: Frame,
    camera: THREE.Camera,
    speed: number,
    calm: boolean,
  ): number | null;
  reset(): void;
}

export function createSurge(
  scene: THREE.Scene,
  ship: Racer,
  random: (stream: string) => () => number,
): Surge {
  const lay = random('surge'),
    air = random('air');
  const kU = uniform(0),
    prismU = uniform(0),
    punchU = uniform(0);
  const LINES = by({ high: 260, mid: 200, low: 140, lite: 80, basic: 48 });
  const lineMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const hue = instancedBufferAttribute(
    new THREE.InstancedBufferAttribute(
      Float32Array.from({ length: LINES }, () => lay()),
      1,
    ),
  ) as unknown as F;
  const along = smoothstep(0.5, 0.15, positionLocal.z.abs());
  lineMat.colorNode = mix(vec3(0.75, 0.85, 1), prism(hue.add(time.mul(0.6))).mul(1.6), prismU).mul(
    punchU.mul(2).add(1),
  );
  lineMat.opacityNode = smoothstep(0.02, 0.4, kU).mul(0.85).add(punchU.mul(0.5)).mul(along);
  const lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.034, 0.034, 1, 1, 1, 2), lineMat, LINES);
  lines.frustumCulled = false;
  lines.visible = false;
  const wind = Array.from({ length: LINES }, () => ({
    a: lay() * 6.28,
    r: 2.6 + lay() * 6.5,
    z: lay() * 70,
    w: 0.6 + lay() * 0.8,
  }));
  scene.add(lines);
  const SPARKS = by({ high: 208, mid: 184, low: 144, lite: 96, basic: 60 });
  const tips = uniform(ship.tip);
  const EMIT: Array<[number, number, number]> = [
    [1, 0, 0],
    [-1, 0, 0],
    [0.88, 0, 0.32],
    [-0.88, 0, 0.32],
  ];
  const a: number[] = [],
    b: number[] = [];
  for (let i = 0; i < SPARKS; i++) {
    const e = EMIT[i % EMIT.length]!;
    a.push(e[0], e[1], e[2], lay());
    b.push((e[0] > 0 ? 1 : -1) * lay() * 1.8, (lay() - 0.3) * 1.6, 0.9 + lay() * 1.6, lay());
  }
  const A = instancedBufferAttribute(
    new THREE.InstancedBufferAttribute(new Float32Array(a), 4),
  ) as unknown as THREE.Node<'vec4'>;
  const B = instancedBufferAttribute(
    new THREE.InstancedBufferAttribute(new Float32Array(b), 4),
  ) as unknown as THREE.Node<'vec4'>;
  const sparkMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const sparkU = uniform(0),
    reachU = uniform(20);
  const age = fract(time.mul(B.z).add(A.w));
  sparkMat.positionNode = Fn(() => {
    const size = float(1)
      .sub(age)
      .mul(0.071)
      .mul(sparkU.mul(0.8).add(0.4))
      .mul(sparkU.greaterThan(0.01).select(float(1), float(0)));
    const out = vec3(B.x.mul(age).mul(3.2), B.y.mul(age).mul(2.4), age.mul(reachU).negate());
    return vec3(A.x.mul(tips.x), tips.y, tips.z.add(A.z))
      .add(out)
      .add(positionLocal.mul(vec3(size, size, size.mul(float(3).add(kU.mul(5))))));
  })();
  sparkMat.colorNode = mix(vec3(1, 0.7, 0.35), prism(B.w.add(time.mul(0.4))), prismU)
    .mul(mix(float(2.2), float(1), age))
    .mul(punchU.mul(0.6).add(1));
  sparkMat.opacityNode = sparkU.mul(smoothstep(1, 0.55, age)).mul(quality.bloom ? 0.58 : 0.88);
  const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), sparkMat, SPARKS);
  for (let i = 0; i < SPARKS; i++) sparks.setMatrixAt(i, new THREE.Matrix4());
  sparks.frustumCulled = false;
  sparks.visible = false;
  ship.group.add(sparks);
  const ringMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    side: THREE.DoubleSide,
  });
  const ang = positionLocal.y.atan(positionLocal.x).div(6.283);
  const waveU = uniform(0);
  ringMat.colorNode = prism(ang.add(time.mul(0.5)))
    .mul(2.2)
    .add(0.4);
  ringMat.opacityNode = float(1).sub(waveU).pow(1.6).mul(0.9);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 96, 1), ringMat);
  ring.frustumCulled = false;
  ring.visible = false;
  ship.group.add(ring);
  const v = new THREE.Vector3(),
    basis = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    size = new THREE.Vector3(),
    Z = new THREE.Vector3(0, 0, 1),
    cam = new THREE.Vector3();
  let wave = -1,
    over = 0,
    warm = 3;
  const state = { k: 0, stage: 0, punch: 0, overSeconds: 0 };
  // The effect can skip animation time. The scoring clock always runs at 60 Hz.
  let remainder = 0;
  let filtered = 0;
  const readings: { hostTs: number; effort: number; moving: boolean }[] = [];
  let cursorMs: number | undefined;
  let previous: (typeof readings)[number] | undefined;
  function advance(elapsed: number, effort: number, going: boolean, calm: boolean) {
    const dt = 1 / 60;
    remainder += elapsed;
    let entered: number | null = null;
    while (remainder + 1e-10 >= dt) {
      remainder = Math.max(0, remainder - dt);
      // Apply the SDK's 350 ms response on the simulation clock, including after resume.
      filtered = ease(filtered, effort, dt, 0.35);
      const want = going ? THREE.MathUtils.smoothstep(filtered, FROM, TOP) : 0;
      state.k = ease(state.k, want, dt, want > state.k ? 0.5 : 1.2);
      const k = state.k;

      if (state.stage < 1 && k > UP[0]!) {
        state.stage = 1;
        entered = 1;
      }
      if (state.stage < 2 && k > UP[1]!) {
        state.stage = 2;
        entered = 2;
      }
      over = k > UP[2]! ? over + dt : 0;
      if (state.stage < 3 && over > HOLD) {
        state.stage = 3;
        entered = 3;
        wave = 0;
        state.punch = 1;
      }
      if (state.stage === 3 && k < DOWN[2]!) state.stage = 2;
      if (state.stage === 2 && k < DOWN[1]!) state.stage = 1;
      if (state.stage === 1 && k < DOWN[0]!) state.stage = 0;
      if (state.stage === 3) state.overSeconds += dt;
      state.punch = Math.max(0, state.punch - dt / (calm ? 0.5 : 1));
    }
    return entered;
  }
  return {
    reading({ hostTs, body }) {
      if (readings.length === 120) readings.shift();
      readings.push({ hostTs, effort: body.effort, moving: body.moving });
    },
    snapshot: () => ({
      filtered,
      k: state.k,
      stage: state.stage,
      overSeconds: state.overSeconds,
      over,
      remainder,
    }),
    restore(saved) {
      filtered = saved.filtered ?? 0;
      state.k = saved.k;
      state.stage = saved.stage;
      state.overSeconds = saved.overSeconds;
      over = saved.over;
      remainder = saved.remainder >= 0 && saved.remainder < 1 / 60 ? saved.remainder : 0;
    },
    get k() {
      return state.k;
    },
    get stage() {
      return state.stage;
    },
    get punch() {
      return state.punch;
    },
    get overSeconds() {
      return state.overSeconds;
    },
    reset() {
      state.k = state.stage = state.punch = state.overSeconds = 0;
      readings.length = 0;
      previous = cursorMs = undefined;
      filtered = remainder = over = 0;
      wave = -1;
      ship.surge(0);
    },
    update(elapsed, dt, effort, going, F, camera, speed, calm) {
      // A slow frame may span several bike samples. Preserve the time between
      // samples instead of applying only the last reading to the whole frame.
      let entered: number | null = null;
      const first = readings[0];
      // Re-anchor after a pause or a host clock discontinuity.
      if (first && (cursorMs === undefined || Math.abs(first.hostTs - cursorMs) > 250)) {
        cursorMs = first.hostTs;
      }
      let cursor = cursorMs ?? 0;
      const end = cursor + elapsed * 1000;
      for (const sample of readings) {
        const at = Math.min(end, Math.max(cursor, sample.hostTs));
        if (previous && at > cursor) {
          entered = advance((at - cursor) / 1000, previous.effort, going && previous.moving, calm) ?? entered;
        }
        cursor = at;
        previous = sample;
      }
      entered =
        advance(
          (end - cursor) / 1000,
          previous?.effort ?? effort,
          going && (previous?.moving ?? true),
          calm,
        ) ?? entered;
      if (cursorMs !== undefined) cursorMs = end;
      readings.length = 0;
      const k = state.k;
      const prismNow = THREE.MathUtils.smoothstep(k, 0.4, 0.7);
      kU.value = k;
      prismU.value = prismNow;
      punchU.value = calm ? state.punch * 0.3 : state.punch;
      ship.surge(Math.min(1, k + (state.stage === 3 ? 0.15 : 0)));
      sparkU.value = THREE.MathUtils.smoothstep(k, 0.3, 0.9) * (state.stage === 3 ? 1.25 : 1);
      sparks.visible = sparkU.value > 0.01;
      sparks.count = Math.max(1, Math.round(SPARKS * Math.min(1, 0.25 + sparkU.value * 0.75)));
      reachU.value = 7 + speed * 0.05 + k * 7;
      if (wave >= 0) {
        wave += dt / 0.7;
        ring.visible = wave < 1;
        waveU.value = Math.min(1, wave);
        const r = 3 + 70 * (1 - Math.pow(1 - Math.min(1, wave), 3));
        ring.scale.set(r, r, 1);
        ring.position.set(0, 0.4, -1);
        if (wave >= 1) wave = -1;
      }
      if (warm > 0) {
        warm--;
        lines.visible = sparks.visible = ring.visible = true;
        if (warm === 0) ring.visible = false;
        ship.surge(warm > 0 ? 0.02 : Math.min(1, k));
        if (warm > 0) return entered;
      }
      lines.visible = k > 0.05;
      if (lines.visible) {
        camera.getWorldPosition(cam);
        const stretch = 2 + speed * 0.09 * (1 + k * 1.5) + state.punch * 8;
        wind.forEach((d, i) => {
          d.z -= speed * dt * 1.35;
          if (d.z < -4) {
            d.z += 74;
            d.a = air() * 6.28;
            d.r = 2.6 + air() * 6.5;
          }
          v.copy(cam)
            .addScaledVector(F.t, d.z)
            .addScaledVector(F.side, Math.cos(d.a) * d.r * 1.4)
            .addScaledVector(F.u, Math.sin(d.a) * d.r);
          lines.setMatrixAt(
            i,
            basis.compose(v, q.setFromUnitVectors(Z, F.t), size.set(d.w, d.w, stretch * d.w)),
          );
        });
        lines.count = Math.max(1, Math.round(LINES * Math.min(1, 0.35 + k * 0.65)));
        lines.instanceMatrix.needsUpdate = true;
      }
      return entered;
    },
  };
}
