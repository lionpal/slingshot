import type { ArcadyWorld } from '@arcady/sdk';
import { interleavedGradientNoise, screenCoordinate, uniform, vec3, vec4 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { quality } from './quality';
import { createStage } from './renderer';
import { STAR } from './scenery/space';

export async function createRaceStage(canvas: HTMLCanvasElement, world: ArcadyWorld) {
  const rushU = uniform(0);
  const partU = uniform(0.07);
  const midU = uniform(new THREE.Vector2(0.5, 0.46));
  const TAPS = quality.tier === 'low' ? 0 : quality.tier === 'mid' ? 5 : 8;
  const stage = await createStage(canvas, world, {
    sun: STAR,
    exposure: 0.92,
    sunColor: '#9fbfff',
    sunStrength: 2.6,
    fill: { sky: '#3a4a90', ground: '#3a1f2a', strength: 1.5 },
    reach: 40000,
    bloom: { strength: 0.26, radius: 0.6, threshold: 1.3 },
    lens: TAPS
      ? (picture, at) => {
          const out = at.sub(midU);
          const reach = out.length().sub(0.16).max(0).pow(2).mul(rushU);
          const grain = interleavedGradientNoise(screenCoordinate.xy);
          let sum: THREE.Node<'vec3'> = vec3(0, 0, 0);
          for (let i = 0; i < TAPS; i++) {
            const k = grain.add(i).div(TAPS);
            const p = at.sub(out.mul(reach.mul(k)));
            sum = sum.add(
              vec3(
                picture(p.add(out.mul(reach.mul(partU)))).r,
                picture(p).g,
                picture(p.sub(out.mul(reach.mul(partU)))).b,
              ),
            );
          }
          return vec4(sum.div(TAPS), 1);
        }
      : undefined,
  });
  return { stage, rushU, partU, midU };
}
