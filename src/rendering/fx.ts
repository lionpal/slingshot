import { float, instancedBufferAttribute, pow, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';

type F = THREE.Node<'float'>;
type V3 = THREE.Node<'vec3'>;
export interface Glow {
  sprite: THREE.Sprite;
  set(at: THREE.Vector3, size: number, much: number): void;
}

export function glow(color: string, core = 0.18): Glow {
  const k = new THREE.Color(color),
    much = uniform(0);
  const mat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const r = uv().sub(0.5).length().mul(2);
  mat.colorNode = vec3(k.r, k.g, k.b).add(vec3(1, 1, 1).mul(smoothstep(core, 0, r)));
  mat.opacityNode = pow(smoothstep(1, 0, r), 2.2).mul(much) as F;
  const sprite = new THREE.Sprite(mat as never);
  sprite.frustumCulled = false;
  sprite.renderOrder = 70;
  sprite.visible = false;
  return {
    sprite,
    set(at, size, m) {
      much.value = m;
      sprite.visible = m > 0.002;
      sprite.position.copy(at);
      sprite.scale.setScalar(size);
    },
  };
}

export interface Sparks {
  sprite: THREE.Sprite;
  emit(
    p: THREE.Vector3,
    v: THREE.Vector3,
    life: number,
    size: number,
    color: THREE.Color,
    pull?: THREE.Vector3,
  ): void;
  update(dt: number): void;
  reset(): void;
}

export function sparks(count: number, smoke = false): Sparks {
  const pos = new Float32Array(count * 3),
    size = new Float32Array(count),
    tint = new Float32Array(count * 3),
    alpha = new Float32Array(count);
  const vel = new Float32Array(count * 3),
    pull = new Float32Array(count * 3),
    age = new Float32Array(count),
    life = new Float32Array(count),
    big = new Float32Array(count);
  const attr = (a: Float32Array, n: number) => {
    const b = new THREE.InstancedBufferAttribute(a, n);
    b.setUsage(THREE.DynamicDrawUsage);
    return b;
  };
  const P = attr(pos, 3),
    S = attr(size, 1),
    T = attr(tint, 3),
    A = attr(alpha, 1);
  const mat = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
    fog: false,
  });
  const r = uv().sub(0.5).length().mul(2);
  mat.positionNode = instancedBufferAttribute(P) as unknown as V3;
  mat.scaleNode = instancedBufferAttribute(S) as unknown as THREE.Node<'vec2'>;
  mat.colorNode = smoke
    ? (instancedBufferAttribute(T) as unknown as V3)
    : (instancedBufferAttribute(T) as unknown as V3).add(
        vec3(1, 1, 1)
          .mul(smoothstep(0.25, 0, r))
          .mul(0.6),
      );
  mat.opacityNode = pow(smoothstep(1, 0, r), smoke ? 1.1 : 1.8)
    .mul(instancedBufferAttribute(A) as unknown as F)
    .mul(float(smoke ? 0.85 : 1)) as F;
  const sprite = new THREE.Sprite(mat as never);
  sprite.count = count;
  sprite.frustumCulled = false;
  sprite.renderOrder = smoke ? 70 : 71;
  let next = 0;
  return {
    sprite,
    emit(p, v, l, s, c, g) {
      const i = next;
      next = (next + 1) % count;
      pos.set([p.x, p.y, p.z], i * 3);
      vel.set([v.x, v.y, v.z], i * 3);
      pull.set(g ? [g.x, g.y, g.z] : [0, 0, 0], i * 3);
      tint.set([c.r, c.g, c.b], i * 3);
      age[i] = 0;
      life[i] = l;
      big[i] = s;
    },
    update(dt) {
      for (let i = 0; i < count; i++) {
        if (age[i]! >= life[i]!) {
          alpha[i] = 0;
          size[i] = 0;
          continue;
        }
        age[i]! += dt;
        const k = age[i]! / life[i]!;
        for (let j = 0; j < 3; j++) {
          vel[i * 3 + j]! += pull[i * 3 + j]! * dt;
          pos[i * 3 + j]! += vel[i * 3 + j]! * dt;
        }
        alpha[i] = Math.min(1, (1 - k) * 2.2) * Math.min(1, age[i]! * 12);
        size[i] = big[i]! * (smoke ? 0.55 + 0.7 * k : 0.6 + 0.4 * (1 - k));
      }
      P.needsUpdate = S.needsUpdate = T.needsUpdate = A.needsUpdate = true;
    },
    reset() {
      age.fill(0);
      life.fill(0);
      alpha.fill(0);
      size.fill(0);
      P.needsUpdate = S.needsUpdate = A.needsUpdate = true;
    },
  };
}
