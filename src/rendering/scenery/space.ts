import {
  abs,
  atan,
  attribute,
  Break,
  cos,
  cross,
  cubeTexture,
  dot,
  exp,
  float,
  floor,
  Fn,
  fract,
  If,
  length,
  Loop,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalize,
  positionLocal,
  pow,
  renderGroup,
  screenUV,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { quality } from '../quality';

const hex = (c: string) => {
  const k = new THREE.Color(c);
  return vec3(k.r, k.g, k.b);
};
const vec = (p: THREE.Vector3) => vec3(p.x, p.y, p.z);
type V3 = THREE.Node<'vec3'>;
type F = THREE.Node<'float'>;
const FAR = 30000;
export const STAR = new THREE.Vector3(0.62, 0.5, -0.6).normalize();
const JOURNEY: Array<[along: number, left: number, up: number, radii: number]> = [
  [-0.05, -7, 13, 25],
  [0.0, -5, 13, 24],
  [0.1, 10, 14, 20],
  [0.2, 14, 12, 17],
  [0.36, 26, 13, 13.5],
  [0.46, 8, 15, 11.5],
  [0.6, -20, 16, 9.8],
  [0.72, 12, 15, 8.2],
  [0.8, 34, 15, 7],
  [0.9, 8, 19, 5.4],
  [0.96, -14, 18, 4.9],
  [1, -10, 14, 5.2],
  [1.06, -6, 13, 5.6],
];
const N = new THREE.Vector3(0.27, 0.93, 0.13).normalize();
const X = new THREE.Vector3(1, 0, 0).addScaledVector(N, -N.x).normalize();
const Z = new THREE.Vector3().crossVectors(X, N);
const INNER = 2.7,
  OUTER = 13,
  EDGE = 14.5;
export interface Space {
  group: THREE.Group;
  mirror(dir: V3, rough: F): V3;
  readonly toHole: THREE.Vector3;
  holeAt(along: number, out: THREE.Vector3): THREE.Vector3;
  heat: number;
  tint: THREE.UniformNode<'color', THREE.Color>;
  bake(renderer: THREE.WebGPURenderer): void;
  update(renderer: THREE.WebGPURenderer, camera: THREE.Camera, along: number, t: number): void;
}

export function createSpace(random: () => number): Space {
  const lite = quality.level === 'lite',
    basic = quality.level === 'basic',
    light = lite || basic;
  const group = new THREE.Group();
  const tint = uniform(new THREE.Color('#1f9dff'));
  const eyeU = uniform(new THREE.Vector3(0, 2, -24)).setGroup(renderGroup),
    timeU = uniform(0).setGroup(renderGroup),
    irisU = uniform(1).setGroup(renderGroup);
  const gasTurn = uniform(new THREE.Vector2(1, 0)).setGroup(renderGroup);
  const dustAndIce = uniform(new THREE.Vector2()).setGroup(renderGroup);
  const gasMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  gasMat.colorNode = Fn(() => {
    const d = normalize(positionLocal).toVar();
    const w = vec3(
      mx_fractal_noise_float(d.mul(1.7), 4, 2, 0.5),
      mx_fractal_noise_float(d.mul(1.7).add(11), 4, 2, 0.5),
      mx_fractal_noise_float(d.mul(1.7).add(23), 4, 2, 0.5),
    ).toVar();
    const q = d.add(w.mul(0.42)).toVar();
    const body = mx_fractal_noise_float(q.mul(2.3), 8, 2.1, 0.52).toVar();
    const thread = pow(float(1).sub(abs(mx_fractal_noise_float(q.mul(3.1).add(5), 7, 2.15, 0.5))), 7).toVar();
    const band = exp(pow(dot(d, normalize(vec3(0.42, 0.78, -0.46))).add(w.x.mul(0.2)), 2).mul(-9)).toVar();
    const gas = smoothstep(-0.05, 0.75, body.add(band.mul(0.55)).sub(0.12))
      .mul(band.mul(0.92).add(0.08))
      .toVar();
    const dust = smoothstep(
      0.0,
      0.42,
      mx_fractal_noise_float(q.mul(3.6).add(31), 7, 2.1, 0.55).add(band.mul(0.2)),
    ).mul(band);
    const c = hex('#020309').toVar();
    c.addAssign(hex('#10206e').mul(gas).mul(0.5));
    c.addAssign(
      hex('#0f6f86')
        .mul(gas)
        .mul(smoothstep(-0.1, 0.5, w.y))
        .mul(0.6),
    );
    c.addAssign(
      hex('#8a2a6a')
        .mul(pow(gas, 2))
        .mul(smoothstep(-0.1, 0.45, w.z))
        .mul(0.9),
    );
    c.addAssign(hex('#ff9a5a').mul(pow(gas, 3)).mul(thread).mul(0.55));
    c.addAssign(hex('#9fc8ff').mul(thread).mul(gas).mul(0.32));
    c.mulAssign(dust.mul(0.86).oneMinus());
    return vec4(c.max(0), 1);
  })();
  const gasRT = new THREE.CubeRenderTarget(light ? 256 : quality.tier === 'low' ? 384 : 1024, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const hash = (p: V3) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
  const points = (d: V3, grid: number, rare: number, bright: number) => {
    const g = d.mul(grid),
      id = floor(g),
      h = hash(id),
      o = vec3(hash(id.add(3.1)), hash(id.add(7.7)), hash(id.add(12.3)))
        .sub(0.5)
        .mul(0.6);
    const near = length(fract(g).sub(0.5).sub(o));
    return mix(hex('#ffc9a0'), hex('#bcd4ff'), hash(id.add(1.7))).mul(
      smoothstep(0.17, 0.0, near)
        .mul(step(rare, h))
        .mul(
          pow(hash(id.add(5.5)), 4)
            .mul(bright)
            .add(0.25),
        ),
    );
  };
  const star = vec(STAR);
  const behind = (d: V3, fine: boolean) => {
    const cloudDirection = vec3(
      d.x.mul(gasTurn.x).sub(d.z.mul(gasTurn.y)),
      d.y,
      d.x.mul(gasTurn.y).add(d.z.mul(gasTurn.x)),
    );
    const c = cubeTexture(gasRT.texture, cloudDirection, fine ? float(0) : float(2)).rgb.toVar();
    const glow = c.r.max(c.g).max(c.b).toVar();
    c.assign(mix(c, vec3(2.4, 0.44, 0.13).mul(glow), dustAndIce.x.mul(0.83)));
    c.assign(mix(c, vec3(0.28, 1.65, 2.8).mul(glow), dustAndIce.y.mul(0.91)));
    if (fine) {
      c.addAssign(points(d, 62, 0.84, 14));
      if (quality.tier !== 'low') c.addAssign(points(d, 130, 0.72, 3));
    }
    const s = max(dot(d, star), 0);
    c.addAssign(
      hex('#cfe2ff')
        .mul(smoothstep(0.9991, 0.9994, s).mul(26))
        .add(hex('#6f9dff').mul(pow(s, 1400).mul(2.6).add(pow(s, 120).mul(0.35)).add(pow(s, 14).mul(0.05)))),
    );
    return c;
  };
  const swirl = (r: F, angle: F, fine: boolean) => {
    const a = vec3(cos(angle), sin(angle), 0);
    const coarse = mx_fractal_noise_float(
      vec3(a.x.mul(2.1), a.y.mul(2.1), r.mul(1.5)),
      fine ? (lite ? 3 : 4) : 2,
      2.2,
      0.55,
    );
    if (!fine) return coarse;
    const thin = mx_fractal_noise_float(
      vec3(a.x.mul(4.2).add(9), a.y.mul(4.2), r.mul(6.5)),
      lite ? 2 : 3,
      2.1,
      0.55,
    );
    const hair =
      quality.tier === 'low' ? float(0) : mx_noise_float(vec3(a.x.mul(11), a.y.mul(11).add(4), r.mul(21)));
    return coarse.mul(0.6).add(thin.mul(0.6)).add(hair.mul(0.2));
  };
  const ember = (heat: F) => {
    const c = mix(hex('#2a0410'), hex('#b3210c'), smoothstep(0.04, 0.22, heat)).toVar();
    c.assign(mix(c, hex('#ff7a1c'), smoothstep(0.18, 0.42, heat)));
    c.assign(mix(c, hex('#ffd08a'), smoothstep(0.4, 0.72, heat)));
    c.assign(mix(c, hex('#e9f0ff'), smoothstep(0.75, 1.25, heat)));
    return c;
  };
  const seen = (fine: boolean) =>
    Fn(() => {
      const look = normalize(positionLocal).toVar();
      const rd = vec3(dot(look, vec(X)), dot(look, vec(N)), dot(look, vec(Z))).toVar();
      const pos = vec3(eyeU).toVar(),
        vel = vec3(rd).toVar();
      const sum = vec3(0, 0, 0).toVar(),
        through = float(1).toVar();
      const b = dot(pos, rd).toVar(),
        c = dot(pos, pos)
          .sub(EDGE * EDGE)
          .toVar(),
        disc = b.mul(b).sub(c).toVar();
      If(disc.greaterThan(0).and(c.lessThan(0).or(b.lessThan(0))), () => {
        If(c.greaterThan(0), () => {
          pos.addAssign(rd.mul(b.negate().sub(sqrt(disc))));
        });
        const spin = cross(pos, vel).toVar(),
          h2 = dot(spin, spin).toVar();
        Loop(fine ? (lite ? 30 : quality.tier === 'low' ? 46 : 92) : 30, () => {
          const r = length(pos).toVar();
          If(r.lessThan(1.01), () => {
            through.assign(0);
            Break();
          });
          If(r.greaterThan(EDGE + 0.02).and(dot(pos, vel).greaterThan(0)), () => {
            Break();
          });
          const dt = r
            .mul(fine ? (lite ? 0.21 : quality.tier === 'low' ? 0.15 : 0.085) : 0.24)
            .min(
              abs(pos.y)
                .mul(0.5)
                .add(fine ? 0.16 : 0.5),
            )
            .max(0.03)
            .toVar();
          vel.addAssign(pos.mul(h2.mul(-1.5).div(pow(r, 5))).mul(dt));
          const next = pos.add(vel.mul(dt)).toVar();
          const mid = pos.add(next).mul(0.5).toVar(),
            rm = length(mid.xz).toVar();
          const shell = smoothstep(INNER - 0.4, INNER + 0.8, rm).mul(smoothstep(OUTER, OUTER * 0.35, rm));
          const thick = exp(abs(mid.y).div(rm.mul(0.055).add(0.03)).negate()).mul(shell);
          const warm = float(INNER).div(rm);
          sum.addAssign(ember(warm.mul(0.75)).mul(thick.mul(dt).mul(through).mul(warm.mul(warm)).mul(0.62)));
          If(pos.y.mul(next.y).lessThan(0), () => {
            const hit = mix(pos, next, pos.y.div(pos.y.sub(next.y))).toVar();
            const rr = length(hit.xz).toVar();
            If(rr.greaterThan(INNER - 0.1).and(rr.lessThan(OUTER)), () => {
              const angle = atan(hit.z, hit.x),
                rate = pow(rr, -1.5).mul(2.6);
              const T = 16,
                p1 = fract(timeU.div(T)),
                p2 = fract(timeU.div(T).add(0.5)),
                w = abs(p1.mul(2).sub(1));
              const n = mix(
                swirl(rr, angle.add(rate.mul(p1.sub(0.5).mul(T))), fine),
                swirl(rr.add(40), angle.add(rate.mul(p2.sub(0.5).mul(T))), fine),
                w,
              ).toVar();
              const edge = smoothstep(INNER - 0.1, INNER + 0.5, rr)
                .mul(smoothstep(OUTER, OUTER * 0.55, rr))
                .toVar();
              const gaps = mx_noise_float(vec3(rr.mul(1.9), 3, 7))
                .mul(0.5)
                .add(0.62);
              const much = smoothstep(-0.28, 0.62, n.add(float(INNER).div(rr).mul(0.55)).sub(0.12))
                .mul(gaps)
                .clamp(0, 1)
                .toVar();
              const on = normalize(vec3(hit.z, 0, hit.x.negate())),
                beta = sqrt(float(0.5).div(rr));
              const toward = float(1)
                .div(float(1).sub(beta.mul(dot(on, normalize(vel).negate()))))
                .toVar();
              const heat = pow(float(INNER).div(rr), 0.8).mul(toward).mul(much.mul(0.5).add(0.62)).toVar();
              const a = much.mul(edge).mul(0.93).toVar();
              const lit = ember(heat)
                .mul(pow(heat, 1.7).mul(3.4).add(0.1))
                .mul(pow(toward, 1.6))
                .mul(sqrt(float(1).sub(float(1).div(rr))));
              sum.addAssign(lit.mul(a).mul(through));
              through.mulAssign(a.oneMinus());
            });
          });
          pos.assign(next);
          If(through.lessThan(0.02), () => {
            Break();
          });
        });
        If(length(pos).lessThan(2.2), () => {
          through.assign(0);
        });
      });
      const away = normalize(vel),
        out = vec(X).mul(away.x).add(vec(N).mul(away.y)).add(vec(Z).mul(away.z)).toVar();
      sum.addAssign(behind(out, fine).mul(through));
      return vec4(sum.mul(vec3(irisU, pow(irisU, 1.4), pow(irisU, 2.0))).min(vec3(14, 14, 14)), 1);
    })();
  const ballGeo = basic ? new THREE.IcosahedronGeometry(FAR, 1) : new THREE.SphereGeometry(FAR, 48, 32);
  const sky = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const SKY = 0.4,
    skyRT = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  sky.colorNode = basic ? texture(skyRT.texture, screenUV).rgb : seen(true);
  const ball = new THREE.Mesh(ballGeo, sky);
  ball.renderOrder = 50;
  ball.frustumCulled = false;
  group.add(ball);
  const mirrorRT = new THREE.CubeRenderTarget(light ? 32 : quality.tier === 'low' ? 64 : 160, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const roundScene = new THREE.Scene(),
    gasScene = new THREE.Scene();
  const coarse = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  coarse.colorNode = seen(false);
  const small = basic ? new THREE.IcosahedronGeometry(50, 0) : new THREE.SphereGeometry(50, 32, 24);
  const roundBall = new THREE.Mesh(small, coarse),
    gasBall = new THREE.Mesh(small, gasMat);
  roundBall.frustumCulled = gasBall.frustumCulled = false;
  roundScene.add(roundBall);
  gasScene.add(gasBall);
  const eyeAll = new THREE.CubeCamera(0.1, 100, mirrorRT),
    gasEye = new THREE.CubeCamera(0.1, 100, gasRT);
  const skyScene = new THREE.Scene(),
    skyBall = new THREE.Mesh(
      ballGeo,
      new THREE.MeshBasicNodeMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
      }),
    ),
    drawn = new THREE.Vector2();
  if (basic) {
    (skyBall.material as THREE.MeshBasicNodeMaterial).colorNode = seen(true);
    skyBall.frustumCulled = false;
    skyScene.add(skyBall);
  }
  const skyAgain = (renderer: THREE.WebGPURenderer, camera: THREE.Camera) => {
    renderer.getDrawingBufferSize(drawn);
    const w = Math.max(64, Math.round(drawn.x * SKY)),
      h = Math.max(64, Math.round(drawn.y * SKY));
    if (skyRT.width !== w || skyRT.height !== h) skyRT.setSize(w, h);
    skyBall.position.copy(eye);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(skyRT);
    renderer.render(skyScene, camera);
    renderer.setRenderTarget(was);
  };
  const v = new THREE.Vector3(),
    m = new THREE.Matrix4(),
    q = new THREE.Quaternion();
  const moon = new THREE.Group();
  const half = new THREE.IcosahedronGeometry(1, basic ? 10 : light ? 14 : quality.tier === 'low' ? 24 : 48),
    hp = half.getAttribute('position') as THREE.BufferAttribute,
    open = new Float32Array(hp.count);
  const rough = (x: number, y: number, z: number) =>
    Math.sin(x * 7 + y * 5) * Math.sin(y * 9 - z * 4) * 0.5 +
    Math.sin(z * 17 + y * 13) * Math.sin(x * 15 + y * 21) * 0.25;
  for (let i = 0; i < hp.count; i++) {
    v.fromBufferAttribute(hp, i);
    const cut =
      0.16 + 0.2 * Math.sin(v.y * 4 + 1) * Math.sin(v.z * 5) + 0.07 * rough(v.x, v.y * 1.6, v.z * 1.6);
    if (v.x > cut) {
      const deep = 1 - Math.hypot(v.y, v.z);
      open[i] = Math.min(1, (v.x - cut) * 9);
      v.x = cut - Math.max(0, deep) * 0.55 + 0.05 * rough(0.3, v.y * 3, v.z * 3);
    } else v.multiplyScalar(1 + 0.012 * rough(v.x * 2, v.y * 2, v.z * 2));
    hp.setXYZ(i, v.x, v.y, v.z);
  }
  half.setAttribute('open', new THREE.BufferAttribute(open, 1));
  half.computeVertexNormals();
  const moonMat = new THREE.MeshStandardNodeMaterial({ roughness: 1, fog: false });
  const crater = mx_fractal_noise_float(positionLocal.mul(5), light ? 3 : 5, 2.2, 0.55);
  moonMat.colorNode = mix(hex('#2c2826'), hex('#8f857e'), crater.mul(0.5).add(0.5));
  const vein = pow(
    float(1).sub(abs(mx_fractal_noise_float(positionLocal.mul(3.4).add(3), light ? 3 : 4, 2.1, 0.5))),
    9,
  );
  const gone = attribute('open', 'float'),
    depth = smoothstep(0.85, 0.1, length(positionLocal.yz));
  moonMat.emissiveNode = mix(hex('#c01c06'), hex('#ffc46a'), vein.mul(depth)).mul(
    gone.mul(vein.mul(5).add(depth.mul(1.6))).add(vein.mul(smoothstep(-0.35, 0.3, positionLocal.x)).mul(1.4)),
  );
  moon.add(new THREE.Mesh(half, moonMat));
  const COUNT = Math.round(4200 * (basic ? 0.06 : quality.density));
  const chip = new THREE.IcosahedronGeometry(1, light ? 0 : 1),
    heatOf = new Float32Array(COUNT),
    size = new THREE.Vector3();
  const chipMat = new THREE.MeshStandardNodeMaterial({ roughness: 1, fog: false });
  const hot = attribute('heat', 'float');
  chipMat.colorNode = mix(hex('#6f6762'), hex('#2a1a14'), hot);
  chipMat.emissiveNode = mix(hex('#8a1404'), hex('#ffb050'), hot).mul(pow(hot, 1.5).mul(3.2));
  const stream = new THREE.InstancedMesh(chip, chipMat, COUNT);
  const chips = Array.from({ length: COUNT }, (_, i) => ({
    k: Math.pow(random(), 1.5),
    a: random() * 6.28,
    r: Math.pow(random(), 0.7),
    s: 0.0025 + Math.pow(random(), 7) * 0.13,
    i,
  }));
  chips.forEach((c) => {
    heatOf[c.i] = THREE.MathUtils.smoothstep(c.k, 0.05, 0.75);
  });
  chip.setAttribute('heat', new THREE.InstancedBufferAttribute(heatOf, 1));
  group.add(moon, stream);
  moon.traverse((o) => {
    o.frustumCulled = false;
  });
  stream.frustumCulled = false;
  const eye = new THREE.Vector3(),
    toHole = new THREE.Vector3(0, 0.2, 1),
    state = { left: 0, up: 13, radii: 24 };
  const at = (along: number) => {
    let i = 1;
    while (i < JOURNEY.length - 2 && JOURNEY[i + 1]![0] < along) i++;
    const p = [JOURNEY[i - 1]!, JOURNEY[i]!, JOURNEY[i + 1]!, JOURNEY[Math.min(JOURNEY.length - 1, i + 2)]!];
    const k = THREE.MathUtils.clamp((along - p[1]![0]) / (p[2]![0] - p[1]![0]), 0, 1),
      e = k * k * (3 - 2 * k);
    const of = (n: 1 | 2 | 3) => p[1]![n] + (p[2]![n] - p[1]![n]) * e;
    state.left = of(1);
    state.up = of(2);
    state.radii = of(3);
  };
  const aim = (out: THREE.Vector3) => {
    const l = THREE.MathUtils.degToRad(state.left),
      u = THREE.MathUtils.degToRad(state.up);
    return out.set(Math.sin(l) * Math.cos(u), Math.sin(u), Math.cos(l) * Math.cos(u));
  };
  const arc = new THREE.QuadraticBezierCurve3(),
    target = new THREE.Vector3(),
    moonAt = new THREE.Vector3();
  let placed = -9,
    turn = 0;
  const space: Space = {
    group,
    tint,
    toHole,
    heat: 1,
    holeAt(along, out) {
      const was = { ...state };
      at(along);
      aim(out);
      Object.assign(state, was);
      return out;
    },
    mirror: (dir, rough) => cubeTexture(mirrorRT.texture, dir, rough.mul(6)).rgb,
    bake(renderer) {
      gasEye.update(renderer as never, gasScene);
    },
    update(renderer, camera, along, t) {
      camera.getWorldPosition(eye);
      group.position.copy(eye);
      at(along);
      aim(toHole);
      v.copy(toHole).multiplyScalar(-state.radii);
      eyeU.value.set(v.dot(X), v.dot(N), v.dot(Z));
      timeU.value = t;
      const passing =
        THREE.MathUtils.smoothstep(along, 0.15, 0.215) * (1 - THREE.MathUtils.smoothstep(along, 0.33, 0.405));
      const icy =
        THREE.MathUtils.smoothstep(along, 0.365, 0.405) *
        (1 - THREE.MathUtils.smoothstep(along, 0.575, 0.615));
      const gasAngle = -0.75 * passing + 1.45 * icy;
      gasTurn.value.set(Math.cos(gasAngle), Math.sin(gasAngle));
      dustAndIce.value.set(passing, icy);
      irisU.value = 0.34 + 0.66 * THREE.MathUtils.smoothstep(state.radii, 2, 18);
      space.heat = THREE.MathUtils.clamp(1.25 - state.radii / 34, 0.4, 1.2);
      if (turn++ % (light ? 6 : 3) === 0) eyeAll.update(renderer as never, roundScene);
      if (basic) skyAgain(renderer, camera);
      const near = THREE.MathUtils.smoothstep(along, -0.02, 0.2);
      moonAt.set(
        -8800 - 1500 * along + 4300 * passing,
        3800 + 2200 * near - 2500 * passing,
        14500 - 9000 * Math.max(0, along - 0.2),
      );
      const big = 1500 + 2100 * near + 1800 * passing;
      moon.position.copy(moonAt);
      moon.scale.setScalar(big);
      moon.rotation.set(0.25, 0.35 + t * 0.002, 0.2);
      moon.visible = stream.visible = along < 0.62;
      if (Math.abs(along - placed) > 0.0006) {
        placed = along;
        target
          .copy(X)
          .multiplyScalar(-OUTER * 0.8)
          .addScaledVector(Z, -4)
          .multiplyScalar(24500 / state.radii)
          .addScaledVector(toHole, 24500);
        arc.v0.copy(moonAt);
        arc.v2.copy(target);
        arc.v1
          .copy(moonAt)
          .lerp(target, 0.42)
          .add(v.set(1800, 4600, 800));
        for (const c of chips) {
          arc.getPoint(c.k, v);
          const wide = big * (0.62 * (1 - c.k) ** 2 + 0.05 + 0.1 * c.k) * c.r;
          v.x += Math.cos(c.a) * wide;
          v.y += Math.sin(c.a) * wide * 0.8;
          v.z += Math.sin(c.a * 3.1) * wide;
          const s = big * c.s * (1 - c.k) ** 0.8;
          stream.setMatrixAt(
            c.i,
            m.compose(
              v,
              q.set(Math.sin(c.a * 9), Math.cos(c.a * 7), Math.sin(c.a * 5), 1).normalize(),
              size.set(s, s * 0.75, s * 1.2),
            ),
          );
        }
        stream.instanceMatrix.needsUpdate = true;
      }
    },
  };
  return space;
}
