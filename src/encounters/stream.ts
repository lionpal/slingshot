import * as THREE from 'three/webgpu';
import type { Motion } from '../game/motion';
import type { createSplits } from '../game/splits';
import type { Pilot } from '../rendering/positioning';
import type { RaceScene } from '../rendering/scenery';
import { createBattle } from './battle/battle';
import { createEvents, type Shot } from './director';

export function createEncounters(
  data: RaceScene,
  pilot: Pilot,
  splits: ReturnType<typeof createSplits>,
  cutTo: (shot: Shot) => void,
  lap: (label: string) => void,
) {
  const {
    world,
    track,
    plan,
    road,
    rupture,
    traffic,
    sound,
    commentary: { say },
    models,
    chunkM,
    interceptorM,
    stage: { scene },
  } = data;
  const { at } = pilot;
  const {
    space,
    calm,
    stage: { camera },
  } = data;
  const seen = new THREE.Vector3();
  let armed = false,
    leaving = false;
  world.onTeardown(() => {
    leaving = true;
  });
  const moment = (kind: string, label: string, score: number, before: number, after: number) =>
    world.moment({ kind, label, score, before, after });
  let events: ReturnType<typeof createEvents> | null = null;
  let battle: ReturnType<typeof createBattle> | null = null;
  let streamStarted = false;
  // Keep nonessential ships and scenery off the first-frame loading path.
  function streamLaterModels() {
    if (streamStarted || leaving) return;
    streamStarted = true;
    void models
      .scenery()
      .then(([freighterM, debrisM, cometM, gunshipM, dreadM, cruiserM]) => {
        if (leaving) return;
        events = createEvents({
          track,
          plan,
          road,
          rupture,
          traffic,
          random: world.random,
          models: {
            freighter: freighterM,
            chunk: chunkM,
            debris: debrisM,
            comet: cometM,
            gunship: gunshipM,
            fighter: interceptorM,
          },
          ship: () => at,
          cues: {
            say,
            sound: (n, v) => sound.play(n, v),
            moment,
            gauge: (text) => splits.gauge(text),
            target: (effort) => world.target(effort),
            cut: cutTo,
          },
        });
        battle = createBattle({
          track,
          plan,
          random: world.random,
          shine: road.shine,
          models: { dreadnought: dreadM, cruiser: cruiserM, fighter: interceptorM, gunship: gunshipM },
          sound: (n, v) => sound.play(n, v),
          say,
          moment,
          cut: cutTo,
          ship: () => at,
        });
        scene.add(events.group, battle.group, battle.lights);
        if (armed) {
          const curS = track.start + world.race.fraction * track.race;
          events.reset(curS);
          battle.reset(curS);
        }

        lap('lazy-models');
      })
      .catch((err) => console.warn('[slingshot] lazy model stream failed:', err));
  }

  return {
    streamLaterModels,
    update(motion: Motion, lane: number, finished: boolean) {
      const { visualPosition, visualDelta, speed } = motion;
      const { body, race } = world;
      battle?.update({ dt: visualDelta, s: visualPosition, speed, eye: camera.position, finished });
      const happening =
        armed && events
          ? events.update({
              dt: visualDelta,
              s: visualPosition,
              seconds: race.seconds,
              speed,
              effort: body.moving ? body.effort : 0,
              ship: at,
              down: space.toHole,
              eye: camera.position,
              ahead: camera.getWorldDirection(seen),
              aspect: camera.aspect,
              calm,
              finished,
            })
          : { shake: 0, flash: 0 };
      const close =
        armed &&
        traffic.update({
          dt: visualDelta,
          s: visualPosition,
          speed,
          lane,
          eye: camera.position,
          busy: false,
          finished,
        });
      return { ...happening, close };
    },
    get events() {
      return events;
    },
    get battle() {
      return battle;
    },
    reset() {
      armed = false;
    },
    arm(s: number) {
      armed = true;
      events?.reset(s);
      traffic.reset();
      splits.reset(s, world.race);
      battle?.reset(s);
    },
  };
}
