import assert from 'node:assert/strict';
import test from 'node:test';
import { createRideChoice, ChoiceOption, createRaceClock } from '@arcady/sdk';
import { manifest } from '../src/manifest.ts';
import { raceResult } from '../src/game/scoring.ts';
import { createCommentary } from '../src/audio/commentary.ts';
import { yardCards, moonCards } from '../src/gameplay/cards.ts';
import { canOffer } from '../src/gameplay/rendezvous.ts';
import { flight, departureBonus } from '../src/gameplay/flight-rules.ts';

test('the course is a solo 10 km race with a stable replay edition', () => {
  assert.equal(manifest.together, undefined);
  assert.equal(manifest.race.meters, 10000);
  assert.equal(manifest.edition, 1);
});
test('a hands-free departure earns the default bonus without a sprint', () => {
  assert.equal(departureBonus(0, null), 100);
  assert.equal(departureBonus(2, false), 0);
  assert.equal(departureBonus(2, true), 280);
});
test('the first ride has no opponent or phantom bonus', () => {
  const result = raceResult(900, 100, 20);
  assert.equal(result.score, 600);
  assert.equal(
    result.stats.some((stat) => stat.label === 'Last ride'),
    false,
  );
});
test('only faster rides earn a bounded improvement bonus', () => {
  for (const [time, points] of [
    [901, 500],
    [900, 500],
    [899, 605],
    [800, 800],
  ]) {
    const result = raceResult(time, 0, 0, 900);
    assert.equal(result.score, points);
    assert.ok(result.score <= result.possible);
    assert.doesNotMatch(result.title, /record/i);
  }
});
test('a last-ride ghost advances by recorded samples and resets between attempts', () => {
  const clock = createRaceClock({
    meters: 10000,
    ghosts: [
      {
        id: 'last',
        kind: 'last',
        label: 'Last ride',
        seconds: 1000,
        trace: Array.from({ length: 1000 }, (_, i) => i / 1000),
      },
    ],
  });
  clock.said({ seconds: 100, fraction: 0.11, rate: 0.001, done: false });
  clock.frame(0);
  assert.equal(clock.state.ghosts[0].fraction, 0.1);
  assert.ok(clock.state.ghosts[0].ahead > 0);
  clock.reset({ meters: 10000, ghosts: [] });
  assert.equal(clock.state.ghosts.length, 0);
});
test('commentary drops stale calls and clears pending lines on finish and restart', () => {
  const played = [];
  const queue = createCommentary((group) => {
    played.push(group);
    return 3;
  });
  queue.say('start');
  queue.say('stale');
  queue.update(9);
  assert.deepEqual(played, ['start']);
  queue.say('half');
  queue.say('pending');
  queue.finish('done');
  queue.update(4);
  assert.equal(queue.aside('close', 6), false);
  queue.reset();
  queue.say('start');
  assert.deepEqual(played, ['start', 'half', 'done', 'start']);
});

function prompt(options) {
  const view = {
    open() {},
    clear() {},
    onSelect() {
      return () => {};
    },
    resolved() {},
  };
  const choice = createRideChoice(view, 'test', options, { defaultIndex: 0 });
  choice.open();
  return choice;
}
test('card prompts have valid effort targets and fit the shipyard', () => {
  const options = yardCards(1);
  for (const option of [...options, ...moonCards]) ChoiceOption.parse(option);
  assert.deepEqual(options[1].effort, { min: 0.83, max: 0.97, seconds: 20 });
  assert.deepEqual(options[2].effort, { min: 1.05, seconds: 20 });
  assert.equal(canOffer(9, 90, 10), false);
  assert.equal(canOffer(10, 100, 10), true);
  assert.equal(canOffer(10, 350, 35), false);
});
test('a no-tap ride takes Beacon Rings and the deck, including after a pause', () => {
  for (const [options, key] of [
    [yardCards(1), 'rings'],
    [moonCards, 'deck'],
  ]) {
    const choice = prompt(options);
    assert.equal(choice.step(10, true), null);
    assert.equal(options[choice.step(8)].key, key);
    assert.equal(choice.state.tapped, false);
  }
});
test('a selected moon route survives resume and changes overdrive only in the moon section', () => {
  const choice = prompt(moonCards);
  choice.choose(1);
  choice.step(3);
  const saved = choice.save();
  choice.reset(saved);
  assert.equal(choice.step(5), 1);
  const race = { fraction: 0.2, seconds: 180 };
  assert.equal(flight(race, choice.state, false, true).overdriveRate, 6);
  assert.equal(flight(race, choice.state, false, false).overdriveRate, 4);
});
