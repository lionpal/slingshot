import { MathUtils } from 'three';
import type { Track } from '../course/track';
import type { RaceWorld } from './session';

// The race clock always advances at real speed. Slow motion only changes the view.
export function createMotion() {
  let coast = 0;
  let coastSpeed = 90;
  let drive = 0;
  let slip = 0;
  let rate = 1;

  return function advance(
    world: Pick<RaceWorld, 'body' | 'race'>,
    track: Pick<Track, 'start' | 'race'>,
    dt: number,
    finished: boolean,
    slow: number,
  ) {
    const { body, race } = world;
    if (finished) {
      coastSpeed += ((body.moving ? 70 : 0) - coastSpeed) * (1 - Math.exp(-dt / 3));
      coast = Math.min(1500, coast + coastSpeed * dt);
    }
    const s = track.start + race.fraction * track.race + coast;
    const speed = finished ? coastSpeed : race.speedMps * (track.race / race.meters);
    const want = finished ? 1 : slow;
    rate += ((want < 1 ? want : slip > 0 ? 1.12 : 1) - rate) * (1 - Math.exp(-dt / 0.12));
    slip = finished ? 0 : Math.max(0, slip + speed * (1 - rate) * dt);
    const visualPosition = s - slip;
    const visualSpeed = speed * rate;
    const visualDelta = dt * rate;
    const fast = Math.min(1, visualSpeed / 115);
    drive +=
      ((body.moving ? MathUtils.smoothstep(body.effort, 0.3, 1.25) : 0) - drive) * (1 - Math.exp(-dt / 0.5));

    return { s, speed, visualPosition, visualSpeed, visualDelta, fast, drive, coast, slip };
  };
}

export type Motion = ReturnType<ReturnType<typeof createMotion>>;
