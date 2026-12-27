import {
  cameraPosition,
  float,
  floor,
  fract,
  instancedBufferAttribute,
  mix,
  mx_fractal_noise_float,
  smoothstep,
  step,
  time,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Plan } from '../../course/plan';
import { frame, HALF_WIDTH, type Track } from '../../course/track';
import { quality } from '../quality';
import { hex, STRIP_GOLD } from './road-color';

export function buildLights(track: Track, group: THREE.Group, plan: Plan, r: () => number) {
  const near = frame(),
    v = new THREE.Vector3();
  const [, moon, rings, spindle, sling] = track.acts;
  const c = new THREE.Color(),
    f = frame(),
    W = HALF_WIDTH;
  const puffs: number[] = [],
    sizes: number[] = [],
    tints2: number[] = [],
    seeds: number[] = [];
  const bank = (from: number, to: number, every: number, colors: string[], wide: number) => {
    for (let s = from; s < Math.min(to, track.length); s += every / quality.density) {
      track.at(s + r() * every, near);
      const a = r() * Math.PI * 2,
        out = 26 + Math.pow(r(), 1.3) * wide,
        big = 26 + r() * 60 + out * 0.35;
      v.copy(near.p)
        .addScaledVector(near.side, Math.cos(a) * out)
        .addScaledVector(near.u, Math.sin(a) * out - 14);
      c.set(colors[Math.floor(r() * colors.length)]!);
      puffs.push(v.x, v.y, v.z);
      sizes.push(big);
      tints2.push(c.r, c.g, c.b);
      seeds.push(r() * 60);
    }
  };
  bank(moon!.from - 400, rings!.from, 46, ['#8a2f4e', '#c2542a', '#4a2a5e'], 150);
  bank(rings!.from, spindle!.from, 70, ['#1c6f74', '#2a4f8a'], 170);
  bank(spindle!.from, sling!.from, 56, ['#4a2f9a', '#7a2f8a'], 170);
  bank(sling!.from, track.length - 300, 34, ['#e0661c', '#ff9a3a', '#a8281c'], 150);
  if (quality.tier !== 'low') {
    const gas = new THREE.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const ib = (a: number[], n: number) =>
      instancedBufferAttribute(
        new THREE.InstancedBufferAttribute(new Float32Array(a), n),
      ) as unknown as ReturnType<typeof vec3>;
    const seedN = ib(seeds, 1) as unknown as ReturnType<typeof float>,
      where = ib(puffs, 3),
      p2 = uv().sub(0.5);
    gas.positionNode = where;
    gas.scaleNode = ib(sizes, 1) as unknown as ReturnType<typeof vec2>;
    const wisp = mx_fractal_noise_float(
      vec3(p2.x.mul(3.2).add(seedN), p2.y.mul(3.2), seedN.add(time.mul(0.03))),
      4,
      2.1,
      0.55,
    )
      .mul(0.5)
      .add(0.5);
    const round = smoothstep(0.5, 0.05, p2.length());
    const d = where.sub(cameraPosition).length();
    gas.colorNode = ib(tints2, 3);
    gas.opacityNode = round
      .mul(smoothstep(0.32, 0.85, wisp))
      .mul(smoothstep(1300, 500, d))
      .mul(smoothstep(18, 95, d))
      .mul(0.34);
    const cloud = new THREE.Sprite(gas as never);
    cloud.count = sizes.length;
    cloud.frustumCulled = false;
    cloud.renderOrder = 55;
    group.add(cloud);
  }
  const box = new THREE.BoxGeometry(1, 1, 1);
  const arch = (s: number, frameColor: string, glow: number, a: string, b: string, cells: number) => {
    track.at(s, f);
    const gate = new THREE.Group();
    const lit = new THREE.MeshBasicNodeMaterial({ fog: false });
    lit.colorNode = hex(frameColor).mul(glow);
    for (const x of [-1, 1, 0]) {
      const bar = new THREE.Mesh(box, lit);
      bar.scale.set(x ? 1 : 2 * W + 12, x ? 24 : 1, 1);
      bar.position.set(x * (W + 6), x ? 11 : 23, 0);
      gate.add(bar);
    }
    const check = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    check.colorNode = mix(
      hex(a),
      hex(b).mul(1.6),
      step(
        0.5,
        fract(
          floor(uv().x.mul(cells))
            .add(floor(uv().y.mul(4)))
            .mul(0.5),
        ),
      ),
    );
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2 * W + 11, 4.4), check);
    cloth.position.y = 20;
    gate.add(cloth);
    gate.applyMatrix4(new THREE.Matrix4().makeBasis(f.side, f.u, f.t).setPosition(f.p));
    group.add(gate);
  };
  arch(track.start + track.race, '#fff3cf', 5, '#0a0c18', '#fff6e0', 24);
  for (const k of plan.strips) {
    arch(k.from, STRIP_GOLD, 4, '#1a0d00', '#ffd36a', 12);
    arch(k.to, STRIP_GOLD, 4, '#1a0d00', '#ffd36a', 12);
  }
}
