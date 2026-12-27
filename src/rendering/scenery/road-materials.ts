import {
  abs,
  attribute,
  cameraPosition,
  dot,
  float,
  floor,
  Fn,
  fract,
  max,
  mix,
  mod,
  mx_noise_float,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  reflect,
  sin,
  smoothstep,
  step,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { HALF_WIDTH } from '../../course/track';
import { quality } from '../quality';
import { hex } from './road-color';
import { type Rupture } from './rupture';
import type { Space } from './space';

export function roadMaterials(mirror: Space['mirror'], rupture: Rupture) {
  const W = HALF_WIDTH,
    beatU = uniform(0),
    light = quality.level !== 'full';
  const deck = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  const tint = attribute('tint', 'vec3') as unknown as ReturnType<typeof vec3>;
  deck.colorNode = Fn(() => {
    const x = uv().x,
      s = uv().y,
      top = attribute('top', 'float') as unknown as ReturnType<typeof float>;
    const away = positionWorld.sub(cameraPosition).length();
    const n = normalize(normalWorld),
      look = normalize(positionWorld.sub(cameraPosition));
    const lit = max(dot(n, vec3(0.3, 0.8, -0.5)), 0);
    const sm = mod(s, 1980);
    const plate = vec2(x.div(3.67), sm.div(11).add(floor(x.div(3.67)).mul(0.37)));
    const id = floor(plate),
      e = abs(fract(plate).sub(0.5));
    const near = smoothstep(260, 30, away);
    const seam = smoothstep(0.483, 0.497, max(e.x, e.y)).mul(near);
    const shade = fract(id.x.mul(12.9898).add(id.y.mul(7.233)).sin().mul(4375.5));
    const streak = light
      ? sin(x.mul(2.3).add(sm.mul(0.031)))
          .mul(sin(sm.mul(0.013).add(x)))
          .mul(0.6)
      : mx_noise_float(vec3(x.mul(0.9), s.mul(0.02), 2));
    const wave = light
      ? sin(x.mul(0.9).sub(sm.mul(0.07))).mul(0.5)
      : mx_noise_float(vec3(x.mul(0.35), s.mul(0.06), 6));
    const bent = normalize(n.add(vec3(streak, wave, streak.negate()).mul(0.011)));
    const back = reflect(look, bent),
      facing = max(dot(n, look.negate()), 0);
    const fresnel = pow(float(1).sub(facing), 4).mul(0.85).add(0.06);
    const sky = mirror(back, shade.mul(0.16).add(0.12).add(streak.mul(0.06)).max(0.05));
    const metal = mix(hex('#04050a'), hex('#0c1020'), shade).toVar();
    metal.addAssign(sky.mul(fresnel).mul(shade.mul(0.35).add(0.8)));
    metal.mulAssign(seam.mul(0.8).oneMinus());
    const edge = abs(x).div(W);
    metal.addAssign(tint.mul(pow(smoothstep(0.4, 1.0, edge), 4)).mul(shade.mul(0.25).add(0.2)));
    const cell = fract(plate.mul(vec2(3, 9))).sub(0.5),
      kind = fract(
        floor(plate.mul(vec2(3, 9)))
          .x.mul(7.7)
          .add(floor(plate.mul(vec2(3, 9))).y.mul(1.91))
          .sin()
          .mul(437.5),
      );
    const wire = smoothstep(0.06, 0.02, mix(abs(cell.x), abs(cell.y), step(0.5, kind)))
      .mul(step(0.62, shade))
      .mul(step(0.35, kind))
      .mul(smoothstep(110, 20, away));
    metal.addAssign(
      tint.mul(wire).mul(
        pow(fract(s.div(60).sub(time.mul(0.9)).add(shade)), 6)
          .mul(1.6)
          .add(0.1),
      ),
    );
    const bars = smoothstep(0.012, 0.004, abs(fract(s.div(22)).sub(0.5))).mul(smoothstep(420, 60, away));
    metal.addAssign(
      tint
        .mul(bars)
        .mul(0.5)
        .mul(smoothstep(0.2, 1, edge).mul(0.8).add(0.2)),
    );
    const lip = smoothstep(W - 0.02, W + 0.02, abs(x)),
      up = abs(x).sub(W).div(0.75);
    const rows = smoothstep(0.14, 0.05, abs(fract(up.mul(3)).sub(0.5)));
    metal.assign(
      mix(
        metal,
        hex('#05060c').add(
          tint.mul(rows).mul(
            pow(fract(s.div(48).sub(time.mul(1.6))), 3)
              .mul(1.6)
              .add(0.35),
          ),
        ),
        lip,
      ),
    );
    const third = smoothstep(0.11, 0.05, abs(abs(x).sub(W / 3)));
    const dash = step(fract(s.div(22)), 0.5);
    const pulse = pow(fract(s.div(140).sub(time.mul(1.1))), 10);
    const lights = tint.mul(third.mul(dash).mul(float(0.5).add(pulse.mul(2.6)).add(beatU.mul(0.7))));
    const ch = fract(s.div(26).add(abs(x).div(26)));
    const arrow = smoothstep(0.0, 0.015, ch)
      .mul(smoothstep(0.075, 0.06, ch))
      .mul(smoothstep(3.1, 2.9, abs(x)))
      .mul(attribute('bend', 'float'));
    const road = metal.add(lights).add(tint.mul(arrow).mul(1.5));
    const bar = mix(tint, vec3(1, 1, 1), 0.08).mul(float(2.3).add(pulse.mul(2.2)).add(beatU.mul(0.9)));
    const girder = hex('#11162a')
      .mul(
        step(0.5, fract(s.div(5)))
          .mul(0.5)
          .add(0.6),
      )
      .mul(lit.mul(1.6).add(0.4))
      .add(mirror(reflect(look, n), float(0.5)).mul(0.22))
      .add(tint.mul(step(fract(s.div(40)), 0.04)).mul(1.4));
    return vec4(mix(mix(girder, road, smoothstep(0.5, 1.0, top)), bar, smoothstep(1.4, 1.9, top)), 1);
  })();
  const deckLoose = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
  const crest = rupture
    .crest(uv().y as unknown as ReturnType<typeof float>)
    .mul(smoothstep(80, 260, positionWorld.sub(cameraPosition).length()));
  deckLoose.colorNode = vec4(
    (deck.colorNode as unknown as ReturnType<typeof vec4>).xyz.add(
      tint.mul(pow(crest, 4).mul(1.1)).add(vec3(1, 1, 1).mul(pow(crest, 16).mul(0.35))),
    ),
    1,
  );
  deckLoose.positionNode = rupture.moved(uv().y as unknown as ReturnType<typeof float>);
  const steel = new THREE.MeshStandardNodeMaterial({
    roughness: 0.55,
    metalness: 0.5,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const glowOf = attribute('glow', 'float') as unknown as ReturnType<typeof float>;
  const gaze = normalize(positionWorld.sub(cameraPosition)),
    shine = (rough: number, much: number) =>
      mirror(reflect(gaze, normalize(normalWorld)), float(rough))
        .mul(
          pow(float(1).sub(max(dot(normalize(normalWorld), gaze.negate()), 0)), 3)
            .mul(0.7)
            .add(0.12),
        )
        .mul(much);
  steel.emissiveNode = (attribute('color', 'vec3') as unknown as ReturnType<typeof vec3>)
    .mul(glowOf)
    .mul(beatU.mul(0.5).add(1))
    .add(shine(0.45, 0.8));
  const steelLoose = new THREE.MeshStandardNodeMaterial({
    roughness: 0.55,
    metalness: 0.5,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  steelLoose.emissiveNode = steel.emissiveNode;
  steelLoose.positionNode = rupture.moved(attribute('at', 'float') as unknown as ReturnType<typeof float>);
  const veil = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const vh = uv().x,
    vs = uv().y;
  const vsm = mod(vs, 1980);
  const rip = mx_noise_float(vec3(vs.mul(0.11).sub(time.mul(3.2)), vh.mul(1.3), 1))
      .mul(0.5)
      .add(0.5),
    fine = light
      ? sin(vsm.mul(0.9).sub(time.mul(9)).add(vh.mul(3)))
          .mul(0.25)
          .add(0.5)
      : mx_noise_float(vec3(vs.mul(0.9).sub(time.mul(9)), vh.mul(0.7), 4))
          .mul(0.5)
          .add(0.5);
  veil.colorNode = mix(vec3(1, 1, 1), tint, smoothstep(0.0, 0.14, vh)).mul(
    pow(float(1).sub(vh), 2.4)
      .mul(rip.mul(0.8).add(fine.mul(0.6)).add(0.12))
      .mul(beatU.mul(0.8).add(0.65))
      .add(smoothstep(0.1, 0.0, vh).mul(0.5)),
  );
  veil.opacityNode = smoothstep(900, 200, positionWorld.sub(cameraPosition).length())
    .mul(smoothstep(4, 14, positionWorld.sub(cameraPosition).length()))
    .mul(0.85);
  const veilLoose = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  veilLoose.colorNode = veil.colorNode;
  veilLoose.opacityNode = veil.opacityNode;
  veilLoose.positionNode = rupture.moved(uv().y as unknown as ReturnType<typeof float>);

  return { beatU, deckLoose, deck, veilLoose, veil, steelLoose, steel, shine };
}
