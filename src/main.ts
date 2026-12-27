import { connect, type ArcadyWorld } from '@arcady/sdk';
import { startGame, type RaceWorld } from './game/session';
import { manifest } from './manifest';

function requireRace(world: ArcadyWorld): asserts world is RaceWorld {
  if (!world.race) throw new Error('Slingshot requires a race session.');
}

try {
  const canvas = document.getElementById('c');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing game canvas.');
  const started = performance.now();
  const world = await connect({ manifest, canvas });
  requireRace(world);
  await startGame(world, canvas, started);
} catch (error) {
  const fail = document.getElementById('fail');
  if (fail) {
    fail.textContent = 'Slingshot could not start. Please reopen the ride.';
    fail.style.display = 'grid';
  }
  throw error;
}
