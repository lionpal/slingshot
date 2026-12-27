import { clockText, type ArcadyWorld, type RaceState } from '@arcady/sdk';
import * as THREE from 'three/webgpu';
import { applyQualityTier } from '../rendering/quality';
import { buildScene } from '../rendering/scenery';
import { createLoop } from './loop';
import { raceResult } from './scoring';

export type RaceWorld = ArcadyWorld & { readonly race: Readonly<RaceState> };
/** A host restart reuses the scene. Teardown releases the render loop and audio. */
export async function startGame(world: RaceWorld, canvas: HTMLCanvasElement, startedAt: number) {
  const loadLaps: Record<string, number> = {};
  const lap = (what: string) => {
    loadLaps[what] = Math.round(performance.now() - startedAt) / 1000;
  };
  lap('connected');
  applyQualityTier(world.caps.qualityTier);
  let leaving = false;
  let heldStill = false;
  world.onTeardown(() => {
    leaving = true;
  });
  world.on('still', ({ still }) => {
    heldStill = still;
  });
  world.on('caps', ({ caps }) => {
    applyQualityTier(caps.qualityTier);
  });

  const scene = await buildScene(world, canvas, lap);
  const { stage } = scene;
  const { renderer } = stage;
  if (leaving) return;
  const loop = createLoop(scene, lap);
  registerFinish(scene, loop);
  let first = true;
  const timer = new THREE.Timer();
  // Both the race and the epilogue call this after presenting their first frame.
  function acknowledgeFirstFrame() {
    if (!first) return false;
    first = false;
    lap('first frame');
    world.ready(loadLaps);
    return true;
  }

  // Tick the SDK before reading telemetry. Render once before signaling readiness.
  function frame() {
    if (leaving || heldStill) return;
    timer.update();
    // Dampen visual jumps without stretching timed challenges on slower devices.
    const elapsed = world.paused ? 0 : Math.min(1, timer.getDelta());
    const dt = Math.min(0.05, elapsed);
    const t = timer.getElapsed();
    world.frame(elapsed);
    if (world.paused) {
      stage.render();
      world.afterRender();
      return;
    }

    loop.draw(elapsed, dt, t, first);
    if (acknowledgeFirstFrame()) loop.stream();
  }
  world.on('again', () => {
    loop.restart();
    first = true;
    world.hud({ score: 0, note: '' });
  });
  if (!leaving) renderer.setAnimationLoop(frame);
}

export function registerFinish(
  scene: Awaited<ReturnType<typeof buildScene>>,
  loop: Pick<ReturnType<typeof createLoop>, 'finish'>,
) {
  const { world, departure, surge, sound, commentary } = scene;
  world.on('distanceReached', ({ seconds }) => {
    const last = world.race.ghosts.find((g) => g.kind === 'last');
    const improved = last && seconds < last.seconds;
    const result = raceResult(seconds, departure.style, surge.overSeconds, last?.seconds);
    if (!loop.finish()) return;
    world.finish(result);
    world.holds.stop(true);
    world.progress(1);
    world.capture.photo('Ten kilometers in ' + clockText(seconds));
    commentary.finish('done');
    sound.play(improved ? 'record' : 'home', 0.9);
    world.award('first-run');
    if (improved) world.award('beat-yourself');
    world.hud({ score: result.score, note: clockText(seconds) });
  });
}
