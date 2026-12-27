import {
  abs,
  acos,
  atan,
  Break,
  cameraPosition,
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
  log,
  Loop,
  max,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  renderGroup,
  sin,
  smoothstep,
  sqrt,
  step,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { quality } from '../rendering/quality';

export type F = THREE.Node<'float'>;
export type V3 = THREE.Node<'vec3'>;
export const hex = (c: string) => {
  const k = new THREE.Color(c);
  return vec3(k.r, k.g, k.b);
};
const vec = (p: THREE.Vector3) => vec3(p.x, p.y, p.z);
export const SKY_R = 20000;
const LAMBDA = [0.61, 0.55, 0.465],
  HCK = 14388;
const A = LAMBDA.map((l) => Math.exp(HCK / (l * 6500)) - 1);
export function planck(T: F): V3 {
  const t = max(T, 350);
  const ch = (i: number) =>
    float(A[i]!).div(
      exp(
        float(HCK / LAMBDA[i]!)
          .div(t)
          .min(60),
      ).sub(1),
    );
  return vec3(ch(0), ch(1), ch(2));
}

export const shown = (c: V3, k: number) => c.mul(pow(max(max(c.x, c.y), c.z).max(1e-6), -k));
const TILT = THREE.MathUtils.degToRad(17),
  LEAN = THREE.MathUtils.degToRad(-14);
export const DISK_N = new THREE.Vector3(0, Math.cos(TILT), -Math.sin(TILT)).applyAxisAngle(
  new THREE.Vector3(0, 0, 1),
  LEAN,
);
const X = new THREE.Vector3(1, 0, 0).addScaledVector(DISK_N, -DISK_N.x).normalize();
const Z = new THREE.Vector3().crossVectors(X, DISK_N);
const INNER = 3,
  OUTER = 14,
  EDGE = 15.5;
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
export interface OldSky {
  mesh: THREE.Mesh;
  u: {
    eye: THREE.UniformNode<'vec3', THREE.Vector3>;
    beta: THREE.UniformNode<'float', number>;
    inside: THREE.UniformNode<'float', number>;
    ringAng: THREE.UniformNode<'float', number>;
    ringW: THREE.UniformNode<'float', number>;
    swirl: THREE.UniformNode<'float', number>;
    spin: THREE.UniformNode<'float', number>;
    outside: THREE.UniformNode<'float', number>;
    drag: THREE.UniformNode<'float', number>;
    time: THREE.UniformNode<'float', number>;
    iris: THREE.UniformNode<'float', number>;
    mirror: THREE.UniformNode<'float', number>;
  };
  mirror(dir: V3, rough: F): V3;
  bake(renderer: THREE.WebGPURenderer): void;
  place(r: number): void;
}

export function createOldSky(): OldSky {
  const light = quality.level !== 'full',
    low = quality.tier === 'low';
  const STEPS = light ? 30 : low ? 46 : quality.tier === 'mid' ? 72 : 96;
  const STRIDE = light ? 0.21 : low ? 0.15 : quality.tier === 'mid' ? 0.1 : 0.08;
  const g = <T>(v: T) => uniform(v as never).setGroup(renderGroup) as never;
  const u: OldSky['u'] = {
    eye: g(new THREE.Vector3(0, 0, -9)),
    beta: g(0.33),
    inside: g(0),
    ringAng: g(Math.PI / 2),
    ringW: g(Math.PI / 2),
    swirl: g(0),
    spin: g(0),
    outside: g(1),
    drag: g(0),
    time: g(0),
    iris: g(1),
    mirror: g(1),
  };
  const gasMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  gasMat.colorNode = Fn(() => {
    const d = normalize(positionLocal).toVar();
    const w = vec3(
      mx_fractal_noise_float(d.mul(1.6), 4, 2, 0.5),
      mx_fractal_noise_float(d.mul(1.6).add(11), 4, 2, 0.5),
      mx_fractal_noise_float(d.mul(1.6).add(23), 4, 2, 0.5),
    ).toVar();
    const q = d.add(w.mul(0.42)).toVar();
    const body = mx_fractal_noise_float(q.mul(2.3), 7, 2.1, 0.52).toVar();
    const thread = pow(float(1).sub(abs(mx_fractal_noise_float(q.mul(3.1).add(5), 6, 2.15, 0.5))), 7).toVar();
    const band = exp(pow(dot(d, normalize(vec3(0.5, 0.7, -0.5))).add(w.x.mul(0.2)), 2).mul(-6)).toVar();
    const gas = smoothstep(-0.05, 0.75, body.add(band.mul(0.55)).sub(0.12))
      .mul(band.mul(0.9).add(0.1))
      .toVar();
    const c = hex('#020309').toVar();
    c.addAssign(hex('#10206e').mul(gas).mul(0.55));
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
    c.addAssign(hex('#ff9a5a').mul(pow(gas, 3)).mul(thread).mul(0.5));
    c.addAssign(hex('#9fc8ff').mul(thread).mul(gas).mul(0.3));
    return vec4(c.max(0), 1);
  })();
  const gasRT = new THREE.CubeRenderTarget(light ? 256 : low ? 384 : 768, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const gasScene = new THREE.Scene(),
    gasBall = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), gasMat);
  gasBall.frustumCulled = false;
  gasScene.add(gasBall);
  const gasEye = new THREE.CubeCamera(0.1, 100, gasRT);
  const far = (d: V3) => {
    const c = cubeTexture(gasRT.texture, d, float(0)).rgb.toVar();
    c.addAssign(points(d, 60, 0.82, 12));
    if (!low) c.addAssign(points(d, 128, 0.7, 3));
    return c;
  };
  const swirl = (r: F, angle: F) => {
    const a = vec3(cos(angle), sin(angle), 0);
    const coarse = mx_fractal_noise_float(
      vec3(a.x.mul(2.1), a.y.mul(2.1), r.mul(1.5)),
      light ? 3 : 4,
      2.2,
      0.55,
    );
    const thin = mx_fractal_noise_float(
      vec3(a.x.mul(4.2).add(9), a.y.mul(4.2), r.mul(6.5)),
      light ? 2 : 3,
      2.1,
      0.55,
    );
    return coarse.mul(0.6).add(thin.mul(0.6));
  };
  const sky = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  sky.colorNode = Fn(() => {
    const look = normalize(positionLocal).toVar();
    const m = vec3(0, 0, 1);
    const cp = look.z.clamp(-1, 1).toVar();
    const side = vec3(look.x, look.y, 0).toVar(),
      sl = length(side).toVar();
    const perp = vec3(1, 0, 0).toVar();
    If(sl.greaterThan(1e-5), () => {
      perp.assign(side.div(sl));
    });
    const psi = acos(cp.negate()).toVar();
    const k = psi.sub(u.ringAng).div(u.ringW).toVar();
    const psiSrc = mix(psi, k.mul(0.5).add(0.5).clamp(0, 1).mul(Math.PI), u.inside).toVar();
    const vis = mix(float(1), smoothstep(1, 0.75, abs(k)), u.inside)
      .mul(u.outside)
      .toVar();
    const phi = u.swirl.mul(k).add(u.spin).mul(u.inside).toVar();
    const p2 = perp
      .mul(cos(phi))
      .add(vec3(perp.y.negate(), perp.x, 0).mul(sin(phi)))
      .toVar();
    const c1 = cos(psiSrc).negate().toVar();
    const boost = mix(float(1), sqrt(float(Math.PI / 2).div(u.ringW)), u.inside).toVar();
    const col = vec3(0, 0, 0).toVar();
    If(vis.greaterThan(0.002), () => {
      const c0 = c1
        .sub(u.beta)
        .div(float(1).sub(u.beta.mul(c1)))
        .clamp(-1, 1)
        .toVar();
      const d = m
        .mul(c0)
        .add(p2.mul(sqrt(float(1).sub(c0.mul(c0)).max(0))))
        .toVar();
      const D = boost.div(float(1).sub(u.beta.mul(c1)).max(0.004)).toVar();
      const rd = vec3(dot(d, vec(X)), dot(d, vec(DISK_N)), dot(d, vec(Z))).toVar();
      const pos = vec3(u.eye).toVar(),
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
        const eyeR = length(u.eye);
        Loop(STEPS, () => {
          const r = length(pos).toVar();
          If(r.lessThan(1.003), () => {
            through.assign(0);
            Break();
          });
          If(r.greaterThan(EDGE + 0.02).and(dot(pos, vel).greaterThan(0)), () => {
            Break();
          });
          const dt = r.mul(STRIDE).min(abs(pos.y).mul(0.5).add(0.14)).max(0.02).toVar();
          vel.addAssign(pos.mul(h2.mul(-1.5).div(pow(r, 5))).mul(dt));
          const next = pos.add(vel.mul(dt)).toVar();
          const rm = length(pos.add(next).mul(0.5));
          const shell = exp(pow(rm.sub(1.5).div(0.09), 2).negate())
            .mul(dt)
            .mul(smoothstep(1.6, 2.6, eyeR));
          sum.addAssign(
            shown(planck(D.mul(9000)), 0.6)
              .mul(shell)
              .mul(through)
              .mul(0.55),
          );
          If(pos.y.mul(next.y).lessThan(0), () => {
            const hit = mix(pos, next, pos.y.div(pos.y.sub(next.y))).toVar();
            const rr = length(hit.xz).toVar();
            If(rr.greaterThan(INNER - 0.15).and(rr.lessThan(OUTER)), () => {
              const angle = atan(hit.z, hit.x),
                rate = pow(rr, -1.5).mul(2.6);
              const T = 16,
                f1 = fract(u.time.div(T)),
                f2 = fract(u.time.div(T).add(0.5)),
                w = abs(f1.mul(2).sub(1));
              const n = mix(
                swirl(rr, angle.add(rate.mul(f1.sub(0.5).mul(T)))),
                swirl(rr.add(40), angle.add(rate.mul(f2.sub(0.5).mul(T)))),
                w,
              ).toVar();
              const edge = smoothstep(INNER - 0.15, INNER + 0.4, rr)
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
                bo = sqrt(float(0.5).div(rr.sub(1))).min(0.75);
              const Dd = sqrt(float(1).sub(bo.mul(bo)))
                .div(float(1).sub(bo.mul(dot(on, normalize(vel).negate()))))
                .mul(sqrt(float(1).sub(float(1).div(rr))));
              const T0 = pow(rr.div(INNER), -0.75).mul(7200).mul(much.mul(0.35).add(0.75));
              const lit = shown(planck(T0.mul(Dd).mul(D)), 0.62).mul(1.5);
              const a = much.mul(edge).mul(0.94).toVar();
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
        out = vec(X).mul(away.x).add(vec(DISK_N).mul(away.y)).add(vec(Z).mul(away.z));
      sum.addAssign(
        far(out)
          .mul(shown(planck(D.mul(6500)), 0.42))
          .mul(through),
      );
      col.assign(sum.mul(vis));
    });
    const az = atan(look.y, look.x),
      pol = acos(cp).add(0.02);
    const arms = pow(
      sin(az.mul(3).add(log(pol).mul(5)).sub(u.time.mul(1.6)))
        .mul(0.5)
        .add(0.5),
      9,
    )
      .mul(smoothstep(0.03, 0.5, pol))
      .mul(smoothstep(2.6, 1.0, pol));
    const thin = pow(
      sin(az.mul(7).add(log(pol).mul(11)).sub(u.time.mul(2.7)))
        .mul(0.5)
        .add(0.5),
      22,
    );
    col.addAssign(
      hex('#5a2cff')
        .mul(arms.mul(0.55))
        .add(hex('#46e0ff').mul(thin.mul(arms).mul(1.4)))
        .add(hex('#0d0722'))
        .mul(u.drag),
    );
    return vec4(col.mul(u.iris).min(vec3(40, 40, 40)), 1);
  })();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 48, 32), sky);
  mesh.renderOrder = 50;
  mesh.frustumCulled = false;
  return {
    mesh,
    u,
    mirror: (dir, rough) => cubeTexture(gasRT.texture, dir, rough.mul(6)).rgb.mul(u.mirror).mul(2.2),
    bake(renderer) {
      gasEye.update(renderer as never, gasScene);
    },
    place(r) {
      const e = new THREE.Vector3(0, 0, -r);
      u.eye.value.set(e.dot(X), e.dot(DISK_N), e.dot(Z));
      u.beta.value = Math.min(0.995, Math.sqrt(1 / Math.max(r, 1.0001)));
    },
  };
}

export const NEW = {
  ink: '#071a12',
  deep: '#0b3a28',
  mid: '#17784c',
  lime: '#a8e330',
  gold: '#ffd03c',
  cream: '#fff5d6',
};
export const WHITE_HOLE = new THREE.Vector3(0.08, 0.1, -1).normalize();
const HALO = new THREE.Vector3(0.38, 1, 0.3).normalize();
export function newSkyColor(d: V3, time: F): V3 {
  return Fn(() => {
    const W = vec(WHITE_HOLE);
    const a = dot(d, W).clamp(-1, 1).toVar();
    const ang = acos(a).toVar();
    const warp = mx_noise_float(d.mul(2.1).add(vec3(0, time.mul(0.03), 0)))
      .mul(0.15)
      .add(mx_noise_float(d.mul(5.3).add(3)).mul(0.05))
      .toVar();
    const e1 = normalize(cross(W, vec3(0, 1, 0))),
      e2 = cross(e1, W);
    const az = atan(dot(d, e2), dot(d, e1)).toVar();
    const ray = step(0.5, fract(az.mul(18 / 6.2832).add(time.mul(0.012)))).toVar();
    const t = ang
      .div(Math.PI)
      .add(warp.mul(smoothstep(0.03, 0.2, ang)))
      .sub(ray.mul(0.045).mul(smoothstep(1.9, 0.1, ang)))
      .toVar();
    const c = hex(NEW.ink).toVar();
    const bands: Array<[number, string, number]> = [
      [0.44, NEW.deep, 1],
      [0.26, NEW.mid, 1],
      [0.15, NEW.lime, 1],
      [0.075, NEW.gold, 1.15],
      [0.03, NEW.cream, 1.3],
    ];
    for (const [th, col, gain] of bands) c.assign(mix(c, hex(col).mul(gain), step(t, th)));
    const n = mx_fractal_noise_float(d.mul(1.5).add(11), 3, 2, 0.5).add(warp.mul(0.6)).toVar();
    const dark = smoothstep(0.43, 0.47, t).toVar();
    c.assign(mix(c, hex('#0f4a31'), step(0.12, n).mul(dark)));
    c.assign(mix(c, hex('#1d6b45'), step(0.34, n).mul(dark)));
    const cell = fract(d.mul(150)).sub(0.5),
      tone = smoothstep(-0.06, 0.12, n).mul(smoothstep(0.34, 0.12, n));
    const dot3 = step(length(cell), tone.mul(0.42)).mul(dark).mul(step(n, 0.12));
    c.assign(mix(c, hex('#0f4a31'), dot3));
    const cloudLine = smoothstep(0.012, 0.0, abs(n.sub(0.12)))
      .add(smoothstep(0.012, 0.0, abs(n.sub(0.34))))
      .mul(dark)
      .clamp(0, 1);
    c.assign(mix(c, hex(NEW.ink), cloudLine.mul(0.8)));
    const g = d.mul(34),
      id = floor(g),
      h = hash(id);
    const o = vec3(hash(id.add(3.1)), hash(id.add(7.7)), hash(id.add(12.3)))
      .sub(0.5)
      .mul(0.5);
    const p = fract(g).sub(0.5).sub(o),
      t1 = normalize(cross(d, vec3(0.3, 1, 0.1))),
      t2 = cross(d, t1);
    const px = abs(dot(p, t1)),
      py = abs(dot(p, t2)),
      big = pow(hash(id.add(5.5)), 3)
        .mul(0.6)
        .add(0.4);
    const sparkle = max(
      smoothstep(0.018, 0.0, px.mul(py).mul(9).div(big)).mul(
        smoothstep(0.28, 0.0, length(vec3(px, py, 0)).div(big)),
      ),
      smoothstep(0.05, 0.02, length(vec3(px, py, 0)).div(big)),
    );
    const twinkle = sin(time.mul(2.3).add(h.mul(40)))
      .mul(0.25)
      .add(0.75);
    c.assign(
      mix(
        c,
        mix(hex(NEW.cream), hex(NEW.gold), hash(id.add(1.7))).mul(1.4),
        sparkle.mul(step(0.86, h)).mul(dark).mul(twinkle),
      ),
    );
    let ink: F = float(0);
    for (const [th] of bands) ink = ink.add(smoothstep(0.0042, 0.0018, abs(t.sub(th)))) as F;
    c.assign(mix(c, hex(NEW.ink), ink.clamp(0, 1).mul(0.85)));
    const rip = smoothstep(0.455, 0.49, abs(fract(ang.mul(5.5).sub(time.mul(0.42))).sub(0.5)))
      .mul(smoothstep(1.5, 0.25, ang))
      .mul(smoothstep(0.05, 0.14, ang));
    c.assign(mix(c, hex(NEW.cream).mul(1.25), rip.mul(0.75)));
    const across = dot(d, vec(HALO)).toVar();
    const along = atan(dot(d, normalize(cross(vec(HALO), vec3(1, 0, 0)))), dot(d, vec3(1, 0, 0)));
    const halo = smoothstep(0.0155, 0.0145, abs(across)).toVar();
    const haloInk = smoothstep(0.0185, 0.0165, abs(across))
      .sub(halo)
      .add(halo.mul(step(0.86, fract(along.mul(48 / 6.2832)))).mul(0.9));
    c.assign(mix(c, mix(hex(NEW.gold), hex(NEW.lime), smoothstep(-0.004, 0.006, across)).mul(1.15), halo));
    c.assign(mix(c, hex(NEW.ink), haloInk.clamp(0, 1)));
    const core = smoothstep(0.022 * Math.PI, 0.018 * Math.PI, ang);
    c.assign(mix(c, hex(NEW.cream).mul(4.2), core));
    return c;
  })();
}

export interface NewSky {
  mesh: THREE.Mesh;
  time: THREE.UniformNode<'float', number>;
}

export function createNewSky(): NewSky {
  const time = uniform(0).setGroup(renderGroup);
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  mat.colorNode = newSkyColor(normalize(positionLocal), time);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 64, 40), mat);
  mesh.renderOrder = 50;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, time };
}

export interface Ring {
  group: THREE.Group;
  radius: number;
  glow: THREE.UniformNode<'float', number>;
}

export function createRing(time: F): Ring {
  const R = 30,
    group = new THREE.Group(),
    glow = uniform(0);
  const low = quality.tier === 'low';
  const coreMat = new THREE.MeshBasicNodeMaterial({ fog: false });
  const ringAng = atan(positionLocal.y, positionLocal.x);
  const prism = vec3(0.5, 0.5, 0.5).add(
    cos(
      ringAng
        .mul(3)
        .sub(time.mul(4))
        .add(vec3(0, 2.09, 4.19)),
    ).mul(0.5),
  );
  coreMat.colorNode = mix(vec3(1, 1, 1), prism, 0.35).mul(glow.mul(7).add(1.5));
  const core = new THREE.Mesh(new THREE.TorusGeometry(R, 0.32, 10, low ? 160 : 260), coreMat);
  const haloMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const facing = abs(dot(normalize(normalWorld), normalize(cameraPosition.sub(positionWorld))));
  haloMat.colorNode = mix(hex('#7a4bff'), hex('#62f0ff'), prism.x).mul(1.3);
  haloMat.opacityNode = pow(facing, 2.5).mul(glow.mul(0.8).add(0.25));
  const halo = new THREE.Mesh(new THREE.TorusGeometry(R, 3.2, 16, low ? 120 : 200), haloMat);
  const portalMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const view = normalize(positionWorld.sub(cameraPosition));
  const rr = uv().sub(0.5).length().mul(2);
  const wobble = sin(rr.mul(40).sub(time.mul(9)))
    .mul(0.012)
    .mul(smoothstep(0.6, 1, rr));
  portalMat.colorNode = newSkyColor(normalize(view.add(vec3(wobble, wobble.negate(), 0))), time)
    .mul(0.9)
    .add(hex('#fff5d6').mul(pow(rr, 8).mul(1.6)));
  portalMat.opacityNode = smoothstep(1, 0.96, rr).mul(smoothstep(0, 0.4, glow));
  const portal = new THREE.Mesh(new THREE.CircleGeometry(R - 0.2, 96), portalMat);
  portal.renderOrder = 5;
  halo.renderOrder = 6;
  group.add(portal, core, halo);
  group.traverse((x) => {
    x.frustumCulled = false;
  });
  group.visible = false;
  return { group, radius: R, glow };
}
