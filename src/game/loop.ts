import { createEnvironment } from '../rendering/environment';
import type { RaceScene } from '../rendering/scenery';
import { createSplits } from './splits';
import { createMix } from '../audio/mix';
import { createEncounters } from '../encounters/stream';
import { createEnding } from '../ending/sequence';
import { createCamera } from '../rendering/camera';
import { createPilot } from '../rendering/positioning';
import { createGhost } from '../ships/ghost';
import { createMilestones } from './milestones';
import { createMotion } from './motion';

export function createLoop(data: RaceScene, lap: (label: string) => void) {
  const { world, stage, departure, surge, commentary, track, sound, plan, calm, me } = data;
  const { camera } = stage;
  const { say } = commentary;
  const moment = (kind: string, label: string, score: number, before: number, after: number) =>
    world.moment({ kind, label, score, before, after });
  const splits = createSplits({
    track,
    plan,
    say,
    sound: (n, v) => sound.play(n, v),
    moment,
    onNote: (note) => world.hud({ note }),
    onGauge: (text) => {
      if (text) {
        world.holds.gauge(text);
        world.hud({ note: text });
      }
    },
  });

  const pilot = createPilot(data);
  const { at, shipFrame } = pilot;
  const ghost = createGhost(data, pilot);
  const chase = createCamera(data, pilot);
  const encounters = createEncounters(data, pilot, splits, chase.cutTo, lap);
  const ending = createEnding(data);
  const mix = createMix(data);
  const environment = createEnvironment(data, pilot);

  function newRound(resumed: boolean) {
    const advance = createMotion();
    const milestones = createMilestones(
      data,
      () => departure.busy || !!encounters.events?.previewing || chase.holding,
      () => encounters.events?.starts ?? [],
      resumed,
    );
    let armed = false;
    let finished = false;
    let launched = false;

    function draw(elapsed: number, dt: number, t: number, first: boolean) {
      const { battle } = encounters;
      commentary.update(elapsed);
      const body = world.body;
      const race = world.race;

      if (ending.draw(elapsed, dt)) return;
      const motion = advance(world, track, dt, finished, battle?.slow() ?? 1);
      const { s, speed } = motion;
      if (!launched && race.started && !finished) {
        launched = true;
        if (!resumed) {
          say('go');
          sound.play('blast', 0.9);
        }
      }
      if (!armed && race.started) {
        armed = true;
        encounters.arm(s);
      }
      const metres = race.distanceMeters;
      const now = track.actAt(s);
      if (armed && !finished) {
        departure.step(elapsed, metres, commentary.quiet, now === 1);
      }
      if (armed) splits.update(s, race, dt, finished);

      milestones.pass(motion, dt, now, launched, finished);
      const steering = pilot.steer(motion, dt, t, now, armed && !finished);
      const { lane } = steering;
      const before = surge.overSeconds;
      const reached = surge.update(
        elapsed,
        dt,
        body.effort,
        body.moving && launched && !finished,
        shipFrame,
        camera,
        speed,
        calm,
      );

      milestones.boost(reached, motion, finished);
      const happening = encounters.update(motion, lane, finished);
      if (happening.close) milestones.close(s, speed);
      if (launched && !finished) departure.score(surge.overSeconds - before);

      ghost.draw(motion, t, dt, finished);
      const chaseFov = chase.follow(motion, steering, dt, t, first, finished, happening);
      environment(motion, dt, t, now, happening.flash);
      mix(motion, dt, now, launched, finished, splits.final);
      stage.update(dt, at);
      stage.render();
      world.afterRender();
      if (camera.fov !== chaseFov) {
        camera.fov = chaseFov;
        camera.updateProjectionMatrix();
      }
    }
    return {
      draw,
      finish(onDone: () => void) {
        if (finished) return false;
        finished = true;
        ending.begin(onDone);
        splits.finish(world.race);
        return true;
      },
    };
  }
  let round = newRound(!!world.session.resume);
  return {
    stream: encounters.streamLaterModels,
    draw(elapsed: number, dt: number, t: number, first: boolean) {
      round.draw(elapsed, dt, t, first);
    },
    finish: (onDone: () => void) => round.finish(onDone),
    restart() {
      surge.reset();
      departure.reset();
      commentary.reset();
      ending.reset();
      pilot.reset();
      ghost.reset();
      me.reset();
      chase.reset();
      encounters.reset();
      round = newRound(false);
    },
  };
}
