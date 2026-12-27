import type { Surge, SurgeSave } from './overdrive';
import type { HoldCheckpoint, RideChoiceSave } from '@arcady/sdk';
import type { RaceWorld } from '../game/session';
import { MOON, moonCards, YARD, yardCards } from './cards';
import { departureBonus, flight } from './flight-rules';
import { canOffer, STYLE, CHASE, CLEAR, fighterAsk, LEAD, REQUIRED, tugAsk } from './rendezvous';

interface DepartureSave {
  choice: RideChoiceSave;
  moon?: RideChoiceSave;
  checkpoint?: HoldCheckpoint;
  bonus?: number;
  points?: number;
  start: number;
  elapsed: number;
  sprint: number;
  joined: boolean | null;
  done: boolean;
}

export function createDeparture(world: RaceWorld, surge: Surge) {
  const createChoice = () =>
    world.choices.createRideChoice(YARD, yardCards(world.session.curveScale), {
      defaultIndex: 0,
    });
  let choice = createChoice();
  const moon = world.choices.createRideChoice(MOON, moonCards, { defaultIndex: 0 });

  function initialState(saved?: DepartureSave) {
    choice.reset(saved?.choice);
    moon.reset(saved?.moon);
    return {
      start: saved?.start ?? 0,
      elapsed: saved?.elapsed ?? 0,
      sprint: saved?.sprint ?? 0,
      joined: saved?.joined ?? null,
      done: saved?.done ?? false,
      bonus: saved?.bonus ?? 0,
      points: saved?.points ?? 0,
      checkpoint: saved?.checkpoint,
      yardTap: !!saved?.choice.tapped,
      moonTap: !!saved?.moon?.tapped,
      live: false,
      paused: false,
      outer: false,
      pacer: null as number | null,
      overdriveRate: STYLE.deckPerSecond,
      lastSave: -1,
      posted: -1,
      nextHud: 0,
    };
  }

  const saved = world.saved as { departure?: DepartureSave; surge?: SurgeSave } | null;
  if (saved?.surge) surge.restore(saved.surge);
  let round = initialState(saved?.departure);

  function snapshot(): DepartureSave {
    return {
      choice: { ...choice.save(), tapped: round.yardTap || choice.state.tapped },
      moon: { ...moon.save(), tapped: round.moonTap || moon.state.tapped },
      start: round.start,
      elapsed: round.elapsed,
      sprint: round.sprint,
      joined: round.joined,
      done: round.done,
      bonus: round.bonus,
      points: round.points,
      checkpoint: world.holds.checkpoint ?? round.checkpoint,
    };
  }

  function save() {
    const departure = snapshot();
    world.save({ departure, surge: surge.snapshot() });
  }
  world.on('paused', () => {
    round.paused = true;
    save();
  });
  world.on('resumed', () => {
    round.paused = false;
  });
  function rendezvous() {
    const cargo = choice.state.selected === 1;
    const ask = cargo ? tugAsk(world.session.curveScale) : fighterAsk(world.session.curveScale);
    if (!round.checkpoint && round.elapsed > 0 && round.elapsed < LEAD + CHASE) {
      const ridden = Math.max(0, round.elapsed - LEAD);
      round.checkpoint = {
        id: cargo ? 'yard-tug' : 'yard-wing',
        seconds: CHASE,
        intro: Math.max(0, LEAD - round.elapsed),
        ridden,
        inRange: Math.min(ridden, round.sprint),
        effort: world.body.effort,
        out: 0,
        behind: 0,
      };
    }
    round.live = true;
    world.holds.start(
      {
        id: cargo ? 'yard-tug' : 'yard-wing',
        kicker: cargo ? 'Cargo Tug Draft' : 'Fighter Wingmate',
        label: cargo
          ? `Keep the beam bright for +${STYLE.tug} style`
          : `Catch the fighter for +${STYLE.wing} style`,
        ...ask,
        intro: LEAD,
        need: REQUIRED / CHASE,
      },
      cargo
        ? { won: { title: `Smooth flying! +${STYLE.tug} style` }, lost: { title: 'The tug slipped away.' } }
        : {
            won: { title: `Wingmate unlocked! +${STYLE.wing} style` },
            lost: { title: 'The fighter pulled away.' },
          },
      { graceSeconds: 0, resume: round.checkpoint },
    );
    round.checkpoint = undefined;
  }
  world.on('hold', ({ id, won, share }) => {
    if (!round.live || (id !== 'yard-wing' && id !== 'yard-tug')) return;
    round.sprint = CHASE * Math.min(1, share);
    round.joined = won;
    round.elapsed = LEAD + CHASE;
    round.live = false;
    round.bonus = departureBonus(choice.state.selected, won);
    save();
  });
  function end() {
    round.done = true;
    if (round.live) {
      world.holds.stop(true);
      round.live = false;
    }
    save();
  }

  function yard(dt: number, metres: number, quiet: boolean) {
    if (round.done) return;
    if (metres >= CLEAR && !round.live && !round.checkpoint) {
      if (choice.state.phase === 'open') choice.reset();
      end();
      return;
    }
    if (choice.state.phase === 'waiting') {
      if (metres >= 400) {
        end();
        return;
      }
      if (!world.body.moving || !quiet || !canOffer(world.race.seconds, metres, world.race.speedMps)) return;
      choice.open();
      save();
      return;
    }
    if (choice.state.phase === 'open') {
      const pick = choice.step(dt);
      if (pick !== null) {
        round.start = metres;
        round.elapsed = 0;
        round.bonus = departureBonus(pick, null);
        if (pick !== 0) rendezvous();
        else world.hud({ note: `Beacon Rings earned you ${STYLE.rings} style points.` });
        save();
      }
      return;
    }
    if (choice.state.selected === 0) {
      if (metres - round.start >= 260) end();
    } else if (round.joined === null) {
      if (!round.live) rendezvous();
      const h = world.holds.state;
      round.elapsed = h.phase === 'intro' ? Math.min(LEAD, round.elapsed + dt) : LEAD + CHASE - h.left;
      round.sprint = CHASE * h.held;
    } else {
      round.elapsed += dt;
      if (round.elapsed >= LEAD + CHASE + 4) end();
    }
  }
  return {
    get busy() {
      return (!round.done && choice.state.phase !== 'waiting') || moon.state.phase === 'open';
    },

    get deck() {
      return moon.state.phase === 'picked' && moon.state.selected === 0;
    },
    get outer() {
      return round.outer;
    },
    get style() {
      return round.bonus + Math.floor(round.points + 1e-8);
    },
    reset() {
      choice.reset();
      choice = createChoice();
      round = initialState();
      save();
    },
    step(dt: number, metres: number, quiet: boolean, inMoon: boolean) {
      if (round.paused) return;
      yard(dt, metres, quiet);
      if (
        moon.state.phase === 'waiting' &&
        world.body.moving &&
        quiet &&
        world.race.fraction >= 0.19 &&
        world.race.fraction < 0.35
      ) {
        moon.open();
        save();
      } else if (moon.state.phase === 'open' && moon.step(dt) !== null) save();
      const line = flight(
        world.race,
        moon.state,
        choice.state.selected === 2 && round.joined === true,
        inMoon,
      );
      round.outer = line.outer;
      round.pacer = line.pacer;
      round.overdriveRate = line.overdriveRate;
    },
    score(overdriveSeconds: number) {
      if (round.paused) return;
      const race = world.race;
      if (world.body.moving) round.points += overdriveSeconds * round.overdriveRate;
      if (race.seconds >= round.nextHud) {
        const pace =
          round.pacer === null
            ? ''
            : 'Wing ' + Math.abs(round.pacer).toFixed(1) + 's ' + (round.pacer >= 0 ? 'back' : 'ahead');
        const status = [pace, round.outer ? `Overdrive ×${STYLE.outerPerSecond / STYLE.deckPerSecond}` : '']
          .filter(Boolean)
          .join(' · ');
        if (round.posted !== this.style) {
          round.posted = this.style;
          world.hud({ score: round.posted, ...(status ? { note: status } : {}) });
        }
        round.nextHud = race.seconds + 0.25;
      }
      if (Math.floor(race.seconds) !== round.lastSave) {
        round.lastSave = Math.floor(race.seconds);
        save();
      }
    },
    get state() {
      return {
        outer: round.outer,
        pacer: round.pacer,
        done: round.done,
        choice: choice.state,
        start: round.start,
        elapsed: round.elapsed,
        sprint: round.sprint,
        joined: round.joined,
      };
    },
  };
}
