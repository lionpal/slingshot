import assert from 'node:assert/strict';
import test from 'node:test';
import { createRideChoice } from '@arcady/sdk';
import { createDeparture } from '../src/gameplay/departure.ts';
import { createMilestones } from '../src/game/milestones.ts';
import { createMotion } from '../src/game/motion.ts';

import * as THREE from 'three/webgpu';
import { createSurge } from '../src/gameplay/overdrive.ts';
import { createEnding } from '../src/ending/sequence.ts';
import { createTrack } from '../src/course/track.ts';
import { createModelLoader } from '../src/assets/catalog.ts';

function ride(saved, surge = { snapshot: () => undefined }) {
  const listeners = new Map();
  const offers = [];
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
            open(spec) {
              offers.push(spec.options);
            },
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
    offers,
    challenges,
    emit: (event, data) => listeners.get(event)(data),
    departure: createDeparture(host, surge),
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
  departure.score(1);
  assert.equal(departure.style, 6);
  departure.step(1, 4000, true, false);
  departure.score(1);
  assert.equal(departure.style, 10);
  host.body.moving = false;
  departure.score(1);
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

function simulate(fps, resumeAt = -1) {
  const camera = new THREE.Camera();
  const frame = {
    t: new THREE.Vector3(0, 0, 1),
    side: new THREE.Vector3(1, 0, 0),
    u: new THREE.Vector3(0, 1, 0),
  };
  const makeSurge = () =>
    createSurge(new THREE.Scene(), { group: new THREE.Group(), surge() {} }, () => () => 0.5);
  let surge = makeSurge();
  let game = ride(null, surge);
  const awards = [];
  function milestones(resumed) {
    return createMilestones(
      {
        world: { ...game.host, award: (id) => awards.push(id), capture: { photo() {} } },
        plan: { pieces: [], strips: [] },
        track: { acts: [], start: 0, race: 10000 },
        sound: { play() {} },
        commentary: {},
        surge,
      },
      () => true,
      () => [],
      resumed,
    );
  }
  let markers = milestones(false);
  for (let i = 0; i < 30 * fps; i++) {
    if (i === resumeAt * fps) {
      game.emit('paused');
      surge = makeSurge();
      game = ride(game.host.saved, surge);
      markers = milestones(true);
    }
    const elapsed = 1 / fps;
    game.host.race.seconds = i * elapsed;
    game.departure.step(elapsed, i * elapsed * 10, true, false);
    const before = surge.overSeconds;
    const reached = surge.update(elapsed, Math.min(0.05, elapsed), 1.2, true, frame, camera, 10, false);
    markers.boost(reached, { visualPosition: i * 10 * elapsed, speed: 10 }, false);
    game.departure.score(surge.overSeconds - before);
  }
  return { style: game.departure.style, seconds: surge.overSeconds, awards };
}

test('overdrive and style survive low frame rates and a new scene on resume', () => {
  const reference = simulate(60);
  assert.equal(reference.style, 209);
  assert.deepEqual(reference.awards, ['lightspeed']);
  for (const fps of [10, 15, 30, 59, 120]) {
    assert.deepEqual(simulate(fps), reference);
    assert.deepEqual(simulate(fps, 15), reference);
    assert.deepEqual(simulate(fps, 25), reference);
  }
  assert.deepEqual(simulate(30, 2), reference);
});

test('replay uses the new difficulty for both the card and the hold', () => {
  const game = ride();
  game.host.session.curveScale = 0.8;
  game.departure.reset();
  game.departure.step(0, 100, true, false);
  assert.match(game.offers[0][1].detail, /66.*78%/);
  game.cards.at(-1).choose(1);
  game.departure.step(8, 180, true, false);
  assert.equal(game.challenges[0].min, 0.83 * 0.8);
});

test('the host can freeze immediately on finish without cutting the ending', () => {
  const frames = [];
  let seconds = 0;
  const ending = createEnding(
    {
      world: {
        body: {},
        afterRender() {
          frames.push('shown');
        },
      },
      stage: { scene: new THREE.Scene(), camera: new THREE.Camera(), render() {}, update() {} },
      rushU: {},
    },
    () => ({
      group: new THREE.Group(),
      on: false,
      begin() {
        this.on = true;
      },
      reset() {
        this.on = false;
      },
      update(dt) {
        seconds += dt;
        return { done: seconds >= 33.6, rush: 0 };
      },
    }),
  );
  ending.begin(() => frames.push('finish'));
  for (let i = 0; i < 385; i++) ending.draw(0.1, 0.05);
  assert.equal(frames.includes('finish'), false);
  for (let i = 0; i < 4; i++) ending.draw(0.1, 0.05);
  assert.equal(frames.filter((x) => x === 'finish').length, 1);
  assert.equal(frames[frames.indexOf('finish') - 1], 'shown');
});

test('each model can fail independently without losing the other encounters', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const paths = new Set();
  let missing;
  const models = createModelLoader({}, async (_, url) => {
    paths.add(url);
    if (url === missing) throw Error('offline');
    return { url, objects: {}, parts: [url] };
  });
  const load = async () => [...(await models.initial()), ...(await models.scenery())];
  const expected = await load();
  for (const path of [...paths]) {
    missing = path;
    const actual = await load();
    assert.equal(actual.filter((model, i) => model.url !== expected[i].url).length, 1);
    assert.ok(actual.every((model) => model.url !== missing));
  }
});

test('scenery anchors survive a change to every course title', () => {
  const track = createTrack();
  for (const section of track.acts) section.name = 'Renamed';
  const ids = track.acts.map((section) => section.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.slice(-2), ['spindle', 'horizon']);
});
