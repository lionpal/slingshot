import * as THREE from 'three/webgpu';
import type { RaceScene } from '../rendering/scenery';
import { createEpilogue } from './epilogue';

export function createEnding(sceneData: RaceScene, makeEpilogue = createEpilogue) {
  const { world, stage, sound, myPaint, rushU } = sceneData;
  const { scene, camera, renderer } = stage;
  const epilogue = makeEpilogue({
    camera,
    renderer,
    paint: myPaint,
    sound,
    say: (g) => world.announce(g),
  });
  scene.add(epilogue.group);
  let done = false;
  let after = -1;
  const COAST = 5;
  const hiddenWorld: Array<[THREE.Object3D, boolean]> = [];
  let worldFov = camera.fov;
  function enterEpilogue() {
    worldFov = camera.fov;
    for (const c of scene.children) {
      if (c !== epilogue.group && !(c as THREE.Light).isLight) {
        hiddenWorld.push([c, c.visible]);
        c.visible = false;
      }
    }
    epilogue.begin();
  }

  function leaveEpilogue() {
    const shown = epilogue.on;
    for (const [c, was] of hiddenWorld) c.visible = was;
    hiddenWorld.length = 0;
    epilogue.reset();
    done = false;
    after = -1;
    if (shown && camera.fov !== worldFov) {
      camera.fov = worldFov;
      camera.updateProjectionMatrix();
    }
  }

  return {
    begin() {
      after = 0;
    },
    reset: leaveEpilogue,
    draw(elapsed: number, dt: number) {
      if (done) return true;
      const { body } = world;
      if (after >= 0) {
        after += elapsed;
        if (!epilogue.on && after > COAST) enterEpilogue();
        if (epilogue.on) {
          const shown = epilogue.update(Math.min(elapsed, after - COAST), {
            effort: body.effort,
            moving: body.moving,
          });
          rushU.value = shown.rush;
          stage.update(dt, camera.position);
          stage.render();
          world.afterRender();
          done = shown.done;

          return true;
        }
      }

      return false;
    },
  };
}
