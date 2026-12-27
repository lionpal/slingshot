import * as THREE from 'three/webgpu';
import type { RaceScene } from './scenery';
import type { Motion } from '../game/motion';
import type { Pilot } from './positioning';

export function createEnvironment(data: RaceScene, pilot: Pilot) {
  const {
    world,
    track,
    road,
    space,
    infall,
    fire,
    rushU,
    partU,
    frameCity,
    surge,
    calm,
    updateDust,
    stage: { camera, renderer },
  } = data;
  const { at, shipFrame } = pilot;
  const tintTo = new THREE.Color();
  return function update(motion: Motion, dt: number, t: number, now: number, flash: number) {
    const { visualPosition, visualSpeed, fast, drive, coast } = motion;
    const { race } = world;
    updateDust(shipFrame, visualSpeed, dt, Math.max(0, fast - 0.25) * (calm ? 0.25 : 0.6) + surge.k * 0.35);
    space.tint.value.lerp(tintTo.set(track.acts[now]!.color), 1 - Math.exp(-dt / 2));
    space.update(renderer, camera, race.fraction + coast / track.race, t);
    infall.update(space.toHole, space.heat);
    fire.position.copy(at).addScaledVector(space.toHole, 400);
    fire.target.position.copy(at);
    fire.intensity = 2 + 4.5 * space.heat;
    rushU.value +=
      ((calm
        ? 0
        : 0.3 * fast * fast + 0.08 * drive * fast + 0.19 * surge.k + 0.5 * surge.punch + 0.6 * flash) -
        rushU.value) *
      (1 - Math.exp(-dt / 0.6));
    partU.value = 0.07 + 0.13 * THREE.MathUtils.smoothstep(surge.k, 0.4, 0.8);
    road.update(visualPosition, drive + surge.k * 0.6 + surge.punch * 1.2, camera);
    frameCity(camera);
  };
}
