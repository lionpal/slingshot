import {
  abs,
  attribute,
  cameraPosition,
  cos,
  dot,
  float,
  max,
  mix,
  normalGeometry,
  normalize,
  normalWorld,
  output,
  positionGeometry,
  positionWorld,
  pow,
  reflect,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { quality } from '../rendering/quality';
import { DRIVES, hullIndex, HULLS, racingHull, TIPS, wingTravel, type Detail } from './hulls';
import { livery } from './livery';
import type { Mirror, Ship } from './ship-types';

type V3 = THREE.Node<'vec3'>;
type F = THREE.Node<'float'>;
const prism = (u: F) => vec3(0.5, 0.5, 0.5).add(cos(u.mul(6.283).add(vec3(0, 2.094, 4.189))).mul(0.5)) as V3;
export interface Paint {
  main: string;
  accent: string;
  hull: number;
}

export interface Racer extends Ship {
  readonly name: string;
  readonly kind: number;
  readonly tip: THREE.Vector3;
  readonly skin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardNodeMaterial>;
  readonly jets: THREE.Mesh[];
  dispose(): void;
}

export function createShip(
  o: Paint & {
    record?: boolean;
    mirror?: Mirror;
    calm?: boolean;
  },
): Racer {
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  let kind = hullIndex(o.hull);
  const detail: Detail = o.record ? 'trace' : quality.level === 'full' ? 'full' : 'basic';
  const light = uniform(new THREE.Color()),
    boost = uniform(0),
    throttle = uniform(0),
    seen = uniform(1);
  const travel = attribute('travel', 'vec3');
  const trim = attribute('trim', 'float');
  const ink = attribute('color', 'vec3');
  const shine = smoothstep(0.35, 0.79, boost);
  const gaze = normalize(positionWorld.sub(cameraPosition)),
    normal = normalize(normalWorld);
  const facing = abs(dot(gaze, normal)),
    rim = pow(float(1).sub(facing).max(0), 2.8);
  const labels = o.record
    ? null
    : texture(
        livery(kind, detail === 'full'),
        vec2(positionGeometry.x.add(3.5), positionGeometry.z.add(2.5)).div(7),
      );
  const lacquer = labels
    ? mix(
        ink,
        labels.rgb,
        labels.a.mul(smoothstep(0.1, 0.75, normalGeometry.y)).mul(trim.equal(0).select(float(1), float(0))),
      )
    : ink;
  const shell = new THREE.MeshStandardNodeMaterial({
    fog: false,
    roughness: 0.31,
    metalness: 0.44,
    transparent: !!o.record,
    depthWrite: !o.record,
    blending: o.record ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  if (!o.calm) shell.positionNode = positionGeometry.add(travel.mul(smoothstep(0.16, 0.98, boost)));
  if (o.record) {
    shell.colorNode = vec3(0);
    shell.emissiveNode = light.mul(rim.mul(1.5).add(0.16)).mul(
      sin(positionGeometry.z.mul(12).sub(time.mul(6)))
        .mul(0.19)
        .add(0.8),
    );
    shell.opacityNode = seen.mul(0.64);
  } else {
    const reflected = o.mirror ? o.mirror(reflect(gaze, normal), float(0.12)) : vec3(0.19, 0.32, 0.57);
    const sky = reflected.div(reflected.mul(0.64).add(1));
    const canopy = trim.lessThan(0);
    const glow = max(trim, 0).mul(throttle.mul(1.27).add(0.7));
    const band = prism(positionGeometry.z.mul(0.14).add(positionGeometry.x.mul(0.09)).sub(time.mul(0.48)));
    const top = normal.y.mul(0.15).add(0.34);
    const paint = detail === 'full' ? lacquer.mul(0.69) : lacquer;
    shell.colorNode = paint;
    const pearl = sky.mul(rim.mul(0.28).add(0.038)).add(paint.mul(top));
    const mirror = sky.mul(rim.mul(0.76).add(0.096)).add(vec3(0.04, 0.34, 0.6).mul(rim.mul(0.96).add(0.04)));
    const glint = smoothstep(0.82, 0.94, normalGeometry.y).mul(smoothstep(-0.25, 0.56, normalGeometry.x));
    const lamps = mix(ink, band, shine.mul(0.72)).mul(glow);
    shell.emissiveNode = canopy
      .select(mirror.add(vec3(0.1, 0.56, 0.8).mul(glint)), pearl.add(lamps))
      .add(band.mul(rim).mul(shine).mul(0.49));
    if (quality.bloom) {
      const peak = max(max(output.r, output.g), output.b);
      const whitePoint = trim.greaterThan(0).select(float(1.18), float(0.74));
      shell.outputNode = vec4(output.rgb.div(peak.div(whitePoint).add(0.72)), output.a);
    }
  }
  const skin = new THREE.Mesh(racingHull(kind, o.main, o.accent, detail), shell);
  group.add(skin);
  const fire = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    side: THREE.DoubleSide,
  });
  fire.forceSinglePass = true;
  const root = uv().y,
    center = pow(facing, 1.15);
  const bead = pow(abs(sin(root.mul(17).add(0.32))), 5).mul(smoothstep(0.2, 0.82, root));
  const spectrum = mix(light, prism(root.mul(1.3).sub(time.mul(1.2))), shine.mul(0.89));
  fire.colorNode = mix(spectrum, vec3(1, 1.2, 1.6), root.pow(3).add(bead.mul(0.4)).clamp(0, 1))
    .mul(throttle.mul(2.2).add(1.6))
    .mul(
      sin(time.mul(37).add(root.mul(17)))
        .mul(0.075)
        .add(0.925),
    );
  fire.opacityNode = root
    .pow(1.4)
    .mul(center)
    .mul(throttle.mul(0.67).add(boost.mul(0.33)).add(0.18))
    .mul(seen);
  const nozzle = new THREE.CylinderGeometry(1, 0.052, 1, detail === 'full' ? 24 : 8, 1, true)
    .rotateX(Math.PI / 2)
    .translate(0, 0, -0.5);
  const jets = [new THREE.Mesh(nozzle, fire), new THREE.Mesh(nozzle, fire)];
  group.add(...jets);
  group.traverse((x) => {
    x.frustumCulled = false;
  });
  const count = o.record ? 12 : 44;
  const pos = new Float32Array((count + 1) * 6 * 2),
    coords: number[] = [],
    indices: number[] = [];
  for (let j = 0; j < 2; j++)
    for (let i = 0; i <= count; i++) {
      coords.push(0, i / count, 1, i / count);
      const k = ((count + 1) * j + i) * 2;
      if (i < count) indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  const path = new THREE.BufferGeometry(),
    positions = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  path.setAttribute('position', positions);
  path.setAttribute('uv', new THREE.Float32BufferAttribute(coords, 2));
  path.setIndex(indices);
  const flow = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    side: THREE.DoubleSide,
  });
  flow.forceSinglePass = true;
  flow.colorNode = mix(light.mul(1.9), prism(uv().y.mul(2).sub(time.mul(1.2))).mul(1.7), shine);
  flow.opacityNode = pow(float(1).sub(uv().y), 2)
    .mul(smoothstep(0.5, 0.11, abs(uv().x.sub(0.5))))
    .mul(throttle.mul(0.49).add(boost.mul(0.32)).add(0.16))
    .mul(seen);
  const ribbon = new THREE.Mesh(path, flow);
  ribbon.frustumCulled = false;
  const tip = new THREE.Vector3(),
    axis = new THREE.Vector3(),
    pt = new THREE.Vector3(),
    other = new THREE.Vector3();
  const tipTravel = new THREE.Vector3();
  const history = Array.from({ length: count }, () => new THREE.Matrix4());
  let length = 0,
    cursor = 0;
  function engines(main: string, accent: string) {
    const drive = DRIVES[kind]!;
    tip.fromArray(TIPS[kind]!);
    tipTravel.fromArray(wingTravel(kind, tip.x));
    light.value
      .set(o.record ? main : accent)
      .lerp(new THREE.Color(main), 0.22)
      .lerp(new THREE.Color('#69e5ff'), o.record ? 0 : 0.46);
    group.name = HULLS[kind]!;
    jets.forEach((jet, i) => {
      jet.visible = !!drive[i];
      if (drive[i]) {
        const [x, y, z] = drive[i];
        jet.position.set(x, y, z - 0.09);
      }
    });
    path.setDrawRange(0, drive.length * count * 6);
    length = 0;
  }
  engines(o.main, o.accent);
  return {
    group,
    skin,
    jets,
    ribbon,
    tip,
    get name() {
      return group.name;
    },
    get kind() {
      return kind;
    },
    reset() {
      length = cursor = 0;
      boost.value = throttle.value = 0;
    },
    paint(main, accent, hull = kind) {
      kind = hullIndex(hull);
      if (labels) labels.value = livery(kind, detail === 'full');
      skin.geometry.dispose();
      skin.geometry = racingHull(kind, main, accent, detail);
      engines(main, accent);
    },
    surge(k) {
      boost.value = k;
      tip
        .fromArray(TIPS[kind]!)
        .addScaledVector(tipTravel, o.calm ? 0 : THREE.MathUtils.smoothstep(k, 0.16, 0.98));
    },
    set(m, want, dt, visible) {
      const delta = 1 - Math.exp(-dt / 0.28);
      throttle.value += (want - throttle.value) * delta;
      group.matrix.copy(m);
      group.matrixWorldNeedsUpdate = true;
      seen.value = visible;
      group.visible = ribbon.visible = visible > 0.01;
      if (!group.visible) {
        length = 0;
        return;
      }
      const drive = DRIVES[kind]!;
      const separation = pt
        .setFromMatrixPosition(m)
        .distanceToSquared(other.setFromMatrixPosition(history[cursor]!));
      if (separation > 14400) length = 0;
      if (!length || separation > 11.56) {
        cursor = (cursor + 1) % count;
        history[cursor]!.copy(m);
        length = Math.min(count, length + 1);
      }
      for (let j = 0; j < drive.length; j++) {
        const [x, y, z, w, h] = drive[j]!;
        const stretch = 1 + boost.value * 0.21;
        jets[j]!.scale.set(
          w * 0.55 * stretch,
          h * 0.53 * stretch,
          0.47 + throttle.value * 3.62 + boost.value * 5.3,
        );
        for (let i = 0; i <= count; i++) {
          const frame = i ? history[(cursor + count - Math.min(i - 1, length - 1)) % count]! : m;
          axis.setFromMatrixColumn(frame, 0);
          pt.set(x, y, z - 0.1).applyMatrix4(frame);
          const width = (0.13 + boost.value * 0.26) * (1 - (i / count) * 0.75),
            at = (j * (count + 1) + i) * 6;
          other.copy(pt).addScaledVector(axis, -width).toArray(pos, at);
          pt.addScaledVector(axis, width).toArray(pos, at + 3);
        }
      }
      positions.needsUpdate = true;
    },
    dispose() {
      skin.geometry.dispose();
      nozzle.dispose();
      path.dispose();
      shell.dispose();
      fire.dispose();
      flow.dispose();
    },
  };
}
