import type { Motion } from '../game/motion';
import type { RaceScene } from '../rendering/scenery';

const TRACKS = ['music-ride', 'music-ride', 'music-dive', 'music-dive', 'music-horizon'];

export function createMix(sceneData: RaceScene) {
  const { track, startFraction, sound, music, updateEngine, world, space } = sceneData;
  const openingTrack = TRACKS[track.actAt(track.start + startFraction * track.race)]!;

  return function mix(
    motion: Motion,
    dt: number,
    now: number,
    launched: boolean,
    finished: boolean,
    final: boolean,
  ) {
    const { visualPosition, drive, fast } = motion;
    const { body } = world;
    const over = track.kindAt(visualPosition) === 'gap';
    const under = track.kindAt(visualPosition) === 'tunnel' && !finished;
    sound.beds(
      {
        grid: launched ? 0 : 0.35,
        wind: over ? 0.08 : 0.06 + 0.34 * fast * fast,
        rumble: 0.08 + 0.3 * space.heat,
        engine: body.moving ? 0.06 + 0.22 * drive : 0.03,
        tunnel: under ? 0.15 + 0.35 * fast : 0,
      },
      dt,
    );
    music.play(
      launched ? TRACKS[now]! : null,
      launched ? TRACKS.slice(now).find((n) => n !== TRACKS[now]) : openingTrack,
    );
    music.set(
      finished ? 0.26 : final ? 0.52 : 0.42,
      finished ? 0.75 : over ? 0.3 : body.moving ? 0.7 + 0.3 * drive : 0.3,
      dt,
    );
    updateEngine(dt, fast, drive, body.moving);
  };
}
