import { ghostColor } from '@arcady/sdk';
import * as THREE from 'three/webgpu';
import { frame as newFrame } from '../course/track';
import type { Motion } from '../game/motion';
import type { Pilot } from '../rendering/positioning';
import type { RaceScene } from '../rendering/scenery';
import { createShip, type Racer } from './ship';

export function createGhost(sceneData: RaceScene, pilot: Pilot) {
  const { world, space, calm, track } = sceneData;
  const { scene } = sceneData.stage;
  const { place, bankLift } = pilot;
  let ghostShip: Racer | undefined;
  function resetGhost() {
    if (ghostShip) {
      scene.remove(ghostShip.group, ghostShip.ribbon);
      ghostShip.dispose();
      ghostShip = undefined;
    }

    if (!world.race.ghosts.some((g) => g.kind === 'last')) return;
    const ink = ghostColor('last');
    ghostShip = createShip({ hull: 0, main: ink, accent: ink, record: true, calm, mirror: space.mirror });
    scene.add(ghostShip.group, ghostShip.ribbon);
  }
  resetGhost();
  const ghostMatrix = new THREE.Matrix4();
  const G = newFrame();

  return {
    reset: resetGhost,
    draw(motion: Motion, t: number, dt: number, finished: boolean) {
      const { visualPosition, slip } = motion;
      const ghost = world.race.ghosts.find((g) => g.kind === 'last');
      if (ghost && ghostShip) {
        const gp = track.start + ghost.fraction * track.race - slip;
        const gap = gp - visualPosition;
        const visibility =
          ghost.done && finished
            ? 0
            : THREE.MathUtils.clamp(1 - Math.abs(gap) / 2200, 0, 1) *
              THREE.MathUtils.clamp((gap + 9) / 7, 0, 1);
        const yaw = track.bendAt(gp + 26).yaw;
        const gl = THREE.MathUtils.clamp(4.6 + yaw * 700, -8.8, 8.8);
        const bank = THREE.MathUtils.clamp(-yaw * 70, -0.7, 0.7);
        const m = place(gp, gl, 1.25 + bankLift(bank) + Math.sin(t * 2) * 0.08, bank, ghostMatrix, G);
        ghostShip.set(m, ghost.done ? 0.1 : 0.7, dt, visibility * 0.86);
      }
    },
  };
}
