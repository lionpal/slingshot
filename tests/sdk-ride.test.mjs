import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { connect, createMemoryTransportPair, createWebWorldHost } from '@arcady/sdk';
import { manifest } from '../src/manifest.ts';
import { createDeparture } from '../src/gameplay/departure.ts';
import { createSurge } from '../src/gameplay/overdrive.ts';
import { registerFinish } from '../src/game/session.ts';
import { createMilestones } from '../src/game/milestones.ts';

const rider = {
  id: 'pilot',
  name: 'Pilot',
  username: 'pilot',
  character: 'cyclist',
  palette: { main: '#ff0000', accent: '#00ff00' },
  cosmetics: [],
  level: 1,
};
const caps = {
  machine: 'bike',
  power: true,
  resistance: false,
  heartRate: false,
  buttons: false,
  lean: false,
  reducedMotion: false,
  qualityTier: 'basic',
  layout: 'phone',
  safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
};
const frame = {
  t: new THREE.Vector3(0, 0, 1),
  side: new THREE.Vector3(1, 0, 0),
  u: new THREE.Vector3(0, 1, 0),
};
const camera = new THREE.Camera();

async function setup(resume) {
  const pair = createMemoryTransportPair();
  let now = 0;
  const host = createWebWorldHost({ transport: pair.host, now: () => now });
  const session = {
    phase: 'main',
    budgetSeconds: 1200,
    curveScale: 1,
    seed: 42,
    race: { meters: 10000, ghosts: [] },
    resume,
  };
  host.on('hello', () => host.sendInit({ rider, caps, session }));
  const messages = [];
  host.onAny((m) => messages.push(m));
  const world = await connect({ manifest, transport: pair.world });
  const surge = createSurge(new THREE.Scene(), { group: new THREE.Group(), surge() {} }, world.random);
  world.on('reading', surge.reading);
  const departure = createDeparture(world, surge);
  const scene = {
    world,
    surge,
    departure,
    plan: { pieces: [], strips: [] },
    track: { acts: [], race: 10000, start: 0 },
    sound: { play() {} },
    commentary: { finish() {} },
  };
  const markers = createMilestones(
    scene,
    () => true,
    () => [],
    !!resume,
  );
  registerFinish(scene, { finish: () => true });
  return {
    host,
    world,
    messages,
    surge,
    departure,
    markers,
    send(time, effort) {
      now = time;
      host.sendBody({ effort, cadenceRpm: 90, reserve: 1, zone: 4, moving: true, speedMps: 10 });
    },
  };
}

async function ride(fps, reconnect = false, period = 2) {
  let game = await setup();
  let sample = 0;
  for (let i = 0; i < 24 * fps; i++) {
    if (reconnect && i === 15 * fps) {
      game.host.sendPause(true);
      const saved = game.messages.filter((m) => m.type === 'save').at(-1).saved;
      game.host.sendTeardown();
      game = await setup({ seconds: 15, progress: 0.015, score: game.departure.style, saved });
    }
    const { host, world, send, departure, surge, markers } = game;
    const seconds = (i + 1) / fps;
    // The same 20 Hz bike stream at every render rate, including two messages per 10 Hz frame.
    while (sample * 50 < (i * 1000) / fps + 1000 / fps - 1e-7) {
      send(sample * 50, Math.floor(sample / period) % 2 ? 1.48 : 1.04);
      sample++;
    }
    host.sendRace({ seconds, fraction: seconds / 1000, rate: 0.001, done: false });
    const dt = 1 / fps;
    world.frame(dt);
    departure.step(dt, seconds * 10, true, false);
    const before = surge.overSeconds;
    const reached = surge.update(
      dt,
      Math.min(dt, 0.05),
      world.body.rawEffort,
      world.body.moving,
      frame,
      camera,
      10,
      false,
    );
    markers.boost(reached, { visualPosition: seconds * 10, speed: 10 }, false);
    departure.score(surge.overSeconds - before);
  }
  const result = {
    seconds: game.surge.overSeconds,
    style: game.departure.style,
    badges: game.messages.filter((m) => m.type === 'award').map((m) => m.badgeId),
  };
  game.host.sendTeardown();
  return result;
}
test('the same bike samples earn the same rewards across render rates and reconnects', async () => {
  for (const period of [1, 2]) {
    const expected = await ride(60, false, period);
    assert.equal(expected.style, 183);
    assert.ok(expected.seconds >= 20);
    assert.deepEqual(expected.badges, ['lightspeed']);
    for (const fps of [10, 20, 30, 60]) {
      assert.deepEqual(await ride(fps, false, period), expected);
      assert.deepEqual(await ride(fps, true, period), expected);
    }
  }
});
test('leaving ten seconds into the ending preserves the single finish sent at the line', async () => {
  const { host, world, messages } = await setup();
  host.sendRace({ seconds: 900, fraction: 1, rate: 0, done: true });
  world.frame(0.05);
  const finishes = () => messages.filter((m) => m.type === 'finish');
  assert.equal(finishes().length, 1);
  assert.equal(finishes()[0].result.closingSeconds, 40);
  for (let i = 0; i < 100; i++) world.frame(0.1);
  host.sendTeardown();
  assert.equal(finishes().length, 1);
});
