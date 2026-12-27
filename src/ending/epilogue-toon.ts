import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  abs,
  attribute,
  cameraPosition,
  dot,
  float,
  floor,
  fract,
  length,
  max,
  mix,
  modelWorldMatrix,
  mx_noise_float,
  normalGeometry,
  normalize,
  normalWorld,
  positionGeometry,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  step,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { quality } from '../rendering/quality';
import { DRIVES } from '../ships/hulls';
import { createShip, type Paint, type Racer } from '../ships/ship';
import { hex, NEW, WHITE_HOLE, type V3 } from './epilogue-sky';

const vec = (p: THREE.Vector3) => vec3(p.x, p.y, p.z);
const KEY = vec(WHITE_HOLE),
  FILL = vec(new THREE.Vector3(-0.3, 1, 0.2).normalize());
export function toon(
  base: V3,
  o: {
    gain?: number;
    shine?: number;
  } = {},
): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
  const n = normalize(normalWorld),
    v = normalize(cameraPosition.sub(positionWorld));
  const key = dot(n, KEY);
  const lit = max(smoothstep(-0.04, 0.02, key), smoothstep(0.35, 0.4, dot(n, FILL)).mul(0.45));
  const top = smoothstep(0.8, 0.84, key).mul(o.shine ?? 1);
  const rim = smoothstep(0.58, 0.62, float(1).sub(abs(dot(n, v)))).mul(
    smoothstep(-0.1, 0.25, dot(v.negate(), KEY)),
  );
  const shade = base.mul(vec3(0.3, 0.52, 0.44));
  const c = mix(
    mix(mix(shade, base, lit), mix(base, hex(NEW.cream), 0.6), top),
    hex(NEW.lime).mul(1.1),
    rim.mul(0.9),
  );
  mat.colorNode = c.mul(o.gain ?? 1.2);
  return mat;
}

export function outline(g: THREE.BufferGeometry, width = 0.0032, least = 0.02, most = 40): THREE.Mesh {
  const s = new THREE.BufferGeometry();
  s.setAttribute('position', g.getAttribute('position').clone());
  if (g.index) s.setIndex(g.index.clone());
  const w = mergeVertices(s, 1e-3);
  w.computeVertexNormals();
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false });
  mat.colorNode = hex(NEW.ink);
  const wp = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz;
  mat.positionNode = positionGeometry.add(
    normalGeometry.mul(length(cameraPosition.sub(wp)).mul(width).clamp(least, most)),
  );
  const m = new THREE.Mesh(w, mat);
  m.frustumCulled = false;
  return m;
}

export interface ToonShip {
  ship: Racer;
  flame: THREE.Group;
  repaint(p: Paint): void;
}

export function createToonShip(palette: Paint): ToonShip {
  const ship = createShip(palette);
  const hull = ship.skin as THREE.Mesh;
  ship.skin.material.dispose();
  hull.material = toon(attribute('color', 'vec3'));
  const flame = new THREE.Group();
  const flameGeo = new THREE.ConeGeometry(0.42, 2.4, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.2);
  const fm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  const along = uv().y;
  const flick = mx_noise_float(vec3(uv().x.mul(6), along.mul(3).sub(float(0)), 0)).mul(0.12);
  fm.colorNode = mix(
    mix(hex(NEW.lime), hex(NEW.gold), step(0.45, along.add(flick))),
    hex(NEW.cream),
    step(0.78, along.add(flick)),
  ).mul(1.5);
  const jets = ship.jets.map(() => {
    const jet = new THREE.Mesh(flameGeo, fm);
    jet.add(outline(flameGeo, 0.003, 0.02, 0.15));
    flame.add(jet);
    return jet;
  });
  let stroke: THREE.Mesh | undefined;
  function inkHull() {
    if (stroke) {
      ship.group.remove(stroke);
      stroke.geometry.dispose();
      (stroke.material as THREE.Material).dispose();
    }
    stroke = outline(hull.geometry, 0.0034, 0.025, 0.2);
    ship.group.add(stroke);
    const engines = DRIVES[ship.kind]!;
    flame.position.z = engines[0]![2];
    jets.forEach((jet, i) => {
      ship.jets[i]!.visible = false;
      const drive = engines[i];
      jet.visible = !!drive;
      if (drive) jet.position.set(drive[0], drive[1], 0);
    });
  }
  inkHull();
  ship.group.add(flame);
  ship.group.traverse((x) => {
    x.frustumCulled = false;
  });
  return {
    ship,
    flame,
    repaint(p) {
      ship.paint(p.main, p.accent, p.hull);
      inkHull();
    },
  };
}

const rng = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
export interface NewWorld {
  group: THREE.Group;
  time: THREE.UniformNode<'float', number>;
  update(dt: number, near: THREE.Vector3): void;
}

export function createNewWorld(): NewWorld {
  const group = new THREE.Group(),
    time = uniform(0);
  const low = quality.tier === 'low';
  const PLANET = new THREE.Vector3(-1700, 650, 2300),
    PR = 720;
  const pg = new THREE.SphereGeometry(PR, low ? 48 : 96, low ? 32 : 64);
  const lat = normalize(positionLocal)
    .y.add(mx_noise_float(positionLocal.mul(2.2 / PR)).mul(0.07))
    .add(sin(normalize(positionLocal).x.mul(9)).mul(0.015));
  const band = floor(lat.mul(7)),
    pick = fract(band.mul(0.618));
  const pcol = mix(mix(hex(NEW.gold), hex(NEW.lime), step(0.33, pick)), hex('#2c9a5c'), step(0.7, pick));
  const planetMat = toon(pcol, { shine: 0.6 });
  const bandInk = smoothstep(0.465, 0.49, abs(fract(lat.mul(7)).sub(0.5)));
  planetMat.colorNode = mix(planetMat.colorNode as V3, hex(NEW.ink), bandInk.mul(0.7));
  const planet = new THREE.Mesh(pg, planetMat);
  planet.position.copy(PLANET);
  const planetInk = outline(pg, 0.0028, 0.02, 30);
  planetInk.position.copy(PLANET);
  const rg = new THREE.RingGeometry(PR * 1.3, PR * 2.05, low ? 96 : 192, 1);
  const ringMat = new THREE.MeshBasicNodeMaterial({
    side: THREE.DoubleSide,
    fog: false,
    transparent: false,
    alphaTest: 0.5,
  });
  const rr = length(positionLocal.xy).div(PR),
    rb = fract(rr.mul(5.5));
  ringMat.colorNode = mix(hex(NEW.cream), hex(NEW.gold), step(0.5, fract(rr.mul(2.75))))
    .mul(mix(float(0.55), float(1.25), step(0, positionLocal.y.negate())))
    .mul(
      mix(
        float(1),
        float(0.15),
        smoothstep(0.08, 0.0, rb)
          .add(smoothstep(0.92, 1, rb))
          .clamp(0, 1),
      ),
    );
  ringMat.opacityNode = step(0.16, abs(fract(rr.mul(1.7).add(0.3)).sub(0.5)).mul(2));
  const ring = new THREE.Mesh(rg, ringMat);
  ring.position.copy(PLANET);
  ring.rotation.set(-Math.PI / 2 + 0.42, 0.25, 0.3);
  group.add(planet, planetInk, ring);
  const moonGeo = new THREE.SphereGeometry(1, 32, 20);
  for (let i = 0; i < 7; i++) {
    const k = i / 6,
      s = 70 + 60 * Math.sin(k * Math.PI);
    const g = moonGeo.clone().scale(s, s, s);
    const m = new THREE.Mesh(g, toon(hex(i % 2 ? NEW.cream : NEW.gold)));
    m.position.set(900 + i * 330, 1500 - i * 120 + 240 * Math.sin(k * Math.PI), 2600 - i * 260);
    const ink = outline(g, 0.003, 0.02, 20);
    ink.position.copy(m.position);
    group.add(m, ink);
  }
  const r = rng(77),
    crystals: Array<{
      mesh: THREE.Group;
      spin: THREE.Vector3;
      drift: number;
    }> = [];
  const CRYSTALS = low ? 10 : 18;
  for (let i = 0; i < CRYSTALS; i++) {
    const s = 1.2 + Math.pow(r(), 2.2) * 9;
    const g = new THREE.OctahedronGeometry(s, 0).scale(1, 1.7, 1);
    const holder = new THREE.Group();
    holder.add(
      new THREE.Mesh(g, toon(hex([NEW.lime, NEW.gold, NEW.cream, '#3fd08a'][i % 4]!), { shine: 1.4 })),
      outline(g, 0.0036, 0.03, 1.2),
    );
    const a = r() * Math.PI * 2,
      rad = 26 + r() * 150;
    holder.position.set(Math.cos(a) * rad, Math.sin(a) * rad * 0.6 + 6, -40 + r() * 420);
    holder.rotation.set(r() * 6, r() * 6, r() * 6);
    crystals.push({
      mesh: holder,
      spin: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.8),
      drift: 2 + r() * 5,
    });
    group.add(holder);
  }
  const curve = new THREE.CatmullRomCurve3(
    [
      [-160, -260, 700],
      [-520, -120, 1100],
      [-760, 160, 950],
      [-640, 380, 700],
      [-420, 300, 980],
      [-700, 250, 1500],
      [-1050, 420, 1900],
      [-1300, 560, 2050],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    false,
    'catmullrom',
    0.4,
  );
  const SEG = low ? 260 : 520,
    W = 18,
    pos: number[] = [],
    uvs: number[] = [],
    idx: number[] = [];
  const len = curve.getLength(),
    p = new THREE.Vector3(),
    tan = new THREE.Vector3(),
    side = new THREE.Vector3(),
    up = new THREE.Vector3();
  for (let i = 0; i <= SEG; i++) {
    const k = i / SEG;
    curve.getPointAt(k, p);
    curve.getTangentAt(k, tan);
    side.crossVectors(tan, up.set(0, 1, 0)).normalize();
    side.applyAxisAngle(tan, 0.6 * Math.sin(k * 9));
    pos.push(
      p.x - side.x * W,
      p.y - side.y * W,
      p.z - side.z * W,
      p.x + side.x * W,
      p.y + side.y * W,
      p.z + side.z * W,
    );
    uvs.push(0, (k * len) / (2 * W), 1, (k * len) / (2 * W));
    if (i < SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(idx);
  const roadMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  const across = abs(uv().x.sub(0.5)).mul(2),
    run = uv().y;
  const dash = step(0.5, fract(run.mul(0.5).sub(time.mul(1.4)))).mul(step(across, 0.07));
  const chevron = step(0.82, fract(run.mul(0.25).add(across.mul(0.35)).sub(time.mul(0.9))))
    .mul(step(across, 0.62))
    .mul(step(0.12, across));
  const rc0 = mix(hex('#e8b52a'), hex(NEW.gold), step(0.5, fract(run.mul(0.125))));
  const rc1 = mix(rc0, hex(NEW.lime).mul(1.25), step(0.7, across).mul(step(across, 0.84)));
  const rc = mix(mix(rc1, hex(NEW.cream).mul(1.3), chevron), hex(NEW.ink), max(step(0.86, across), dash));
  roadMat.colorNode = rc.mul(1.15);
  const road = new THREE.Mesh(roadGeo, roadMat);
  group.add(road);
  group.traverse((x) => {
    x.frustumCulled = false;
  });
  const q = new THREE.Quaternion(),
    e = new THREE.Euler();
  return {
    group,
    time,
    update(dt) {
      time.value += dt;
      for (const c of crystals) {
        e.set(c.spin.x * dt, c.spin.y * dt, c.spin.z * dt);
        c.mesh.quaternion.multiply(q.setFromEuler(e));
        c.mesh.position.z += c.drift * dt;
      }
    },
  };
}
