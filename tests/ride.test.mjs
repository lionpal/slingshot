import assert from 'node:assert/strict';
import test from 'node:test';
import { createRideChoice } from '@arcady/sdk';
import { createDeparture } from '../src/gameplay/departure.ts';
import { createMotion } from '../src/game/motion.ts';

function ride(saved) {
  const listeners = new Map();
  const cards = [];
  const challenges = [];
  const host = {
    saved,
    session: { curveScale: 1 },
    body: { moving: true, effort: 0.9 },
    race: { seconds: 10, speedMps: 10, fraction: 0.01, ghosts: [] },
    choices: {
      createRideChoice(id, options, config) {
        const choice = createRideChoice(
          {
            open() {},
            clear() {},
            onSelect() {
              return () => {};
            },
            resolved() {},
          },
          id,
          options,
          config,
        );
        cards.push(choice);
        return choice;
      },
    },
    holds: {
      start(spec) {
        challenges.push(spec);
      },
      stop() {},
      state: { phase: 'intro' },
    },
    on(event, handler) {
      listeners.set(event, handler);
    },
    save(value) {
      host.saved = structuredClone(value);
    },
    hud() {},
  };
  return {
    host,
    cards,
    challenges,
    emit: (event, data) => listeners.get(event)(data),
    departure: createDeparture(host),
  };
}

test('a paused tug choice resumes on the same card and pays only once', () => {
  const first = ride();
  first.departure.step(0, 100, true, false);
  first.cards[0].choose(1);
  first.departure.step(3, 130, true, false);
  first.emit('paused');
  first.departure.step(10, 130, true, false);
  assert.equal(first.challenges.length, 0);
  const { departure, emit, challenges } = ride(first.host.saved);
  departure.step(5, 180, true, false);
  assert.equal(challenges.length, 1);
  const [tug] = challenges;
  assert.deepEqual([tug.min, tug.max, tug.seconds, tug.need], [0.83, 0.97, 20, 0.5]);
  emit('hold', { id: tug.id, won: true, share: 0.7 });
  emit('hold', { id: tug.id, won: false, share: 0 });
  assert.equal(departure.style, 180);
  departure.reset();
  assert.equal(departure.style, 0);
  assert.equal(departure.state.choice.phase, 'waiting');
  departure.step(0, 100, true, false);
  departure.step(8, 180, true, false);
  assert.equal(departure.style, 100);
  assert.equal(challenges.length, 1);
});

test('outer line scores six per second only in the moon section', () => {
  const { host, cards, departure } = ride();
  host.race.fraction = 0.21;
  departure.step(0, 2100, true, true);
  cards[1].choose(1);
  departure.step(8, 2180, true, true);
  departure.score(1, true);
  assert.equal(departure.style, 6);
  departure.step(1, 4000, true, false);
  departure.score(1, true);
  assert.equal(departure.style, 10);
  host.body.moving = false;
  departure.score(1, true);
  assert.equal(departure.style, 10);
});

test('slow motion leaves course position intact and resets on replay', () => {
  const world = { body: { moving: true, effort: 0.9 }, race: { fraction: 0.5, speedMps: 10, meters: 10000 } };
  const track = { start: 30, race: 50000 };
  const advance = createMotion();
  const motion = advance(world, track, 0.05, false, 0.25);
  assert.equal(motion.s, 25030);
  assert.equal(motion.speed, 50);
  assert.ok(motion.visualPosition < motion.s);
  assert.ok(advance(world, track, 0.05, true, 1).coast > 0);
  const fresh = createMotion()(world, track, 0.05, false, 1);
  assert.equal(fresh.visualPosition, motion.s);
  assert.equal(fresh.coast, 0);
});
