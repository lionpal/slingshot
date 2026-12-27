import type { RaceScene } from '../rendering/scenery';
import type { Motion } from './motion';

export function createMilestones(
  data: RaceScene,
  blocked: () => boolean,
  starts: () => readonly number[],
  resumed: boolean,
) {
  const { track, plan, world, commentary, sound, surge } = data;
  let saidSurge = -60;
  let saidDrive = -40;
  let saidJump = -45;
  let shotSurge = -60;
  let lightspeed = resumed && surge.overSeconds >= 20;
  let wasAhead: boolean | undefined;
  const { say } = commentary;
  let marks: number[] = [];
  const speaksSoon = (s: number, ahead: number) =>
    marks.some((m) => m > s - 1 && m - s < ahead) || starts().some((m) => m > s - 1 && m - s < ahead);
  const aside = (group: string, s: number, speed: number, quiet = 6) => {
    if (blocked() || speaksSoon(s, Math.max(speed, 30) * 4.5)) {
      return false;
    }
    return commentary.aside(group, quiet);
  };
  const moment = (kind: string, label: string, score: number, before: number, after: number) =>
    world.moment({ kind, label, score, before, after });
  let gunGap = -1e9;
  {
    let gap = 0;
    const gun = plan.pieces.find((p) => p.kind === 'main-gun');
    if (gun) {
      for (let x = gun.at; x < gun.at + 4000; x += 8) {
        if (track.kindAt(x) === 'gap') {
          gap = gunGap = x;
          break;
        }
      }
    }
    marks = [
      ...track.acts.slice(1).map((a) => a.from),
      ...plan.strips.flatMap((k) => [k.from, k.to]),
      ...plan.pieces.filter((p) => p.to > p.at).map((p) => p.to),
      ...(gap ? [gap - 900] : []),
      ...[0.5, 0.7, 0.9, 0.95].map((f) => track.start + f * track.race),
    ];
  }
  let saidClose = -30;
  let act = -1;
  let jumpIn = false;
  let lastCall = false;
  let half = false;
  let clip = false;
  let saidPass = -30;
  let tick = 0;

  return {
    pass(motion: Motion, dt: number, now: number, launched: boolean, finished: boolean) {
      const { s, visualPosition, speed } = motion;
      const clock = commentary.time,
        race = world.race;
      if (now !== act) {
        if (act >= 0 && now > act && !finished) {
          say(`act-${now}`);
          sound.play('gate', 0.8);
          world.capture.photo(track.acts[now]!.name);
        }
        act = now;
        world.hud({ place: track.acts[now]!.name });
      }
      const over = track.kindAt(visualPosition) === 'gap';
      if (over && !jumpIn && !finished) {
        if (
          clock - saidJump > 45 &&
          Math.abs(visualPosition - gunGap) > 400 &&
          aside('jump', visualPosition, speed)
        )
          saidJump = clock;
        sound.play('surface', 0.7, 0.3);
      }
      if (!over && jumpIn) sound.play('splash', 0.8, 0.3);
      jumpIn = over;
      const ghost = race.ghosts.find((g) => g.kind === 'last');
      if (!finished) {
        if (ghost) {
          const ahead = ghost.ahead >= 0.3 ? true : ghost.ahead <= -0.3 ? false : wasAhead;
          if (
            wasAhead !== undefined &&
            ahead !== wasAhead &&
            race.seconds > 8 &&
            race.seconds - saidPass > 8
          ) {
            saidPass = race.seconds;
            aside(ahead ? 'pass' : 'passed', s, speed);
            sound.play(ahead ? 'catch' : 'miss', 0.8, 0.3);
            if (ahead) world.capture.photo('Past your last ride');
          }
          wasAhead = ahead;
        }
        const left = race.meters * (1 - race.fraction);
        if (!lastCall && left < 500 && launched) {
          lastCall = true;
          say('last');
          sound.play('call', 0.6);
        }
        if (!half && race.fraction >= 0.5) {
          half = true;
          if (!(resumed && (world.session.resume?.progress ?? 0) >= 0.5)) say('half');
        }
        if (!clip && launched && left < Math.max(40, race.speedMps * 6)) {
          clip = true;
          world.capture.clip({ seconds: 9, label: 'The finish' });
        }
        tick -= dt;
        if (tick <= 0) {
          tick = 0.25;
          world.progress(race.fraction);
        }
      }
    },
    boost(reached: number | null, motion: Motion, finished: boolean) {
      const { visualPosition, speed } = motion;
      const { race } = world;
      if (reached !== null && !finished) {
        if (reached === 3) {
          sound.play('blast', 0.75, 0.2);
          if (race.seconds - saidDrive > 40 && aside('overdrive', visualPosition, speed, 4))
            saidDrive = race.seconds;
          if (race.seconds - shotSurge > 45) {
            shotSurge = race.seconds;
            world.capture.photo('Overdrive');
          }
        } else if (reached === 2 && race.seconds - saidSurge > 60 && aside('prism', visualPosition, speed)) {
          saidSurge = race.seconds;
        }
      }
      if (!lightspeed && surge.overSeconds >= 20 && !finished) {
        lightspeed = true;
        world.award('lightspeed');
      }
    },
    close(s: number, speed: number) {
      const { race } = world;
      if (race.seconds - saidClose > 25 && aside('close', s, speed)) {
        saidClose = race.seconds;
        moment('close', 'Close pass', 1, 3, 1);
      }
    },
  };
}
