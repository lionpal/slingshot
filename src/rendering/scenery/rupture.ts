import {
  attribute,
  clamp,
  cos,
  exp,
  float,
  fract,
  normalize,
  positionLocal,
  sin,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Track } from '../../course/track';

export const PLATE = 22;
type F = THREE.Node<'float'>;
type V3 = THREE.Node<'vec3'>;
export interface Rupture {
  wave: {
    at: THREE.UniformNode<'float', number>;
    high: THREE.UniformNode<'float', number>;
    long: THREE.UniformNode<'float', number>;
    from: THREE.UniformNode<'float', number>;
    to: THREE.UniformNode<'float', number>;
  };
  shatter: {
    k: THREE.UniformNode<'float', number>;
    age: THREE.UniformNode<'float', number>;
    from: THREE.UniformNode<'float', number>;
    to: THREE.UniformNode<'float', number>;
  };
  collapse: {
    front: THREE.UniformNode<'float', number>;
    on: THREE.UniformNode<'float', number>;
    from: THREE.UniformNode<'float', number>;
    to: THREE.UniformNode<'float', number>;
  };
  rider: THREE.UniformNode<'float', number>;
  down: THREE.UniformNode<'vec3', THREE.Vector3>;
  lift(s: number): number;
  crest(s: F): F;
  moved(s: F): V3;
  loose(
    track: Track,
    s: number,
    plate: number,
    origin: THREE.Vector3,
  ): {
    up: THREE.Vector3;
    middle: THREE.Vector3;
    seed: number;
    at: number;
  };
  reset(): void;
}

const rand = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export function createRupture(): Rupture {
  const u = (v: number) => uniform(v);
  const wave = { at: u(-1e9), high: u(0), long: u(110), from: u(0), to: u(0) };
  const shatter = { k: u(0), age: u(0), from: u(0), to: u(0) };
  const collapse = { front: u(-1e9), on: u(0), from: u(0), to: u(0) };
  const rider = u(0),
    down = uniform(new THREE.Vector3(0, -1, 0));
  const f = {
    p: new THREE.Vector3(),
    t: new THREE.Vector3(),
    u: new THREE.Vector3(),
    side: new THREE.Vector3(),
  };
  const turn = (v: V3, axis: V3, angle: F) =>
    v
      .mul(cos(angle))
      .add(axis.cross(v).mul(sin(angle)))
      .add(axis.mul(axis.dot(v).mul(float(1).sub(cos(angle))))) as V3;
  const swell = (s: F) => {
    const d = s.sub(wave.at).div(wave.long);
    return exp(d.mul(d).negate())
      .mul(wave.high)
      .mul(smoothstep(wave.from, wave.from.add(300), s))
      .mul(smoothstep(wave.to, wave.to.sub(300), s)) as F;
  };
  return {
    wave,
    shatter,
    collapse,
    rider,
    down,
    lift(s) {
      const h = wave.high.value;
      if (!h) return 0;
      const d = (s - wave.at.value) / wave.long.value,
        edge = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
      return (
        Math.exp(-d * d) *
        h *
        edge(wave.from.value, wave.from.value + 300, s) *
        (1 - edge(wave.to.value - 300, wave.to.value, s))
      );
    },
    crest: (s) => swell(s).div(wave.high.max(1)) as F,
    moved(s) {
      const upSeed = attribute('up', 'vec4'),
        mid = attribute('middle', 'vec4');
      const up = upSeed.xyz,
        middle = mid.xyz,
        at = mid.w,
        seed = upSeed.w;
      const r1 = fract(seed.mul(7.31)),
        r2 = fract(seed.mul(13.17)),
        r3 = fract(seed.mul(3.73));
      const axis = normalize(vec3(r1.sub(0.5), r2.sub(0.5), r3.sub(0.5)).add(vec3(0.001, 0, 0)));
      const inShatter = smoothstep(shatter.from, shatter.from.add(60), at).mul(
        smoothstep(shatter.to, shatter.to.sub(60), at),
      );
      const blown = shatter.k
        .mul(inShatter)
        .mul(smoothstep(rider.add(70), rider.add(520), at))
        .mul(seed.mul(0.5).add(0.5)) as F;
      const inCollapse = smoothstep(collapse.from, collapse.from.add(40), at).mul(step01(collapse.to, at));
      const fall = clamp(collapse.front.sub(at).div(380), 0, 1).mul(collapse.on).mul(inCollapse) as F;
      const angle = blown
        .mul(
          r2
            .mul(2.2)
            .add(0.6)
            .add(shatter.age.mul(0.25).mul(r3.sub(0.5))),
        )
        .add(fall.mul(fall).mul(r1.mul(5).add(2))) as F;
      const lifted = positionLocal.add(up.mul(swell(s))) as V3;
      const local = lifted.sub(middle) as V3;
      const away = up
        .mul(r1.mul(46).add(10))
        .add(axis.mul(r2.mul(30).add(6)))
        .mul(blown)
        .add(down.mul(fall.mul(fall).mul(r3.mul(260).add(160))))
        .add(up.mul(fall.mul(-18))) as V3;
      return middle.add(turn(local, axis, angle)).add(away) as V3;
    },
    loose(track, s, plate, origin) {
      track.at(s, f);
      const up = f.u.clone(),
        at = (plate + 0.5) * PLATE;
      track.at(at, f);
      return { up, middle: f.p.clone().sub(origin), seed: rand(plate), at };
    },
    reset() {
      wave.at.value = -1e9;
      wave.high.value = 0;
      shatter.k.value = 0;
      shatter.age.value = 0;
      collapse.on.value = 0;
      collapse.front.value = -1e9;
    },
  };
}

const step01 = (to: F, at: F) => smoothstep(to, to.sub(20), at);
