import * as THREE from 'three/webgpu';
import { frame as newFrame } from '../course/track';
import { type Shot } from '../encounters/director';
import type { Motion } from '../game/motion';
import type { Pilot } from './positioning';
import type { RaceScene } from './scenery';

export function createCamera(sceneData: RaceScene, pilot: Pilot) {
  const {
    world,
    stage: { camera },
    calm,
    midU,
    track,
    rupture,
    surge,
  } = sceneData;
  const { shipFrame, at } = pilot;
  let cut: {
    shot: Shot;
    left: number;
  } | null = null;
  let pull = 0;
  const UPRIGHT_AWAY = 1.1;
  const UPRIGHT_SHIFT = 0.3;
  const G = newFrame();
  const A = newFrame();
  const up = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const camUp = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();

  return {
    get holding() {
      return !!cut?.shot.hold;
    },
    cutTo(shot: Shot) {
      if (!cut?.shot.hold) cut = { shot, left: shot.seconds };
    },
    reset() {
      pull = 0;
      cut = null;
    },
    follow(
      motion: Motion,
      steering: ReturnType<Pilot['steer']>,
      dt: number,
      t: number,
      first: boolean,
      finished: boolean,
      happening: { shake: number },
    ) {
      const { visualPosition, visualDelta, drive, fast } = motion;
      const { lane, roll, towLift } = steering;
      const currentLayout = world.caps.layout,
        safeTopInset = world.caps.safeAreaInsets.top;
      const here = track.bendAt(visualPosition);
      const steep = Math.abs(track.bendAt(visualPosition + 60).pitch) + Math.abs(here.pitch);
      const throwBack = calm ? 0 : THREE.MathUtils.smoothstep(steep, 0.007, 0.018);
      pull += (throwBack - pull) * (1 - Math.exp(-dt / 0.9));
      const upright = camera.aspect < 1 || currentLayout === 'phone';
      const away = upright ? UPRIGHT_AWAY : 1;
      const back = (11 - drive * 1.6 - surge.k * 1.2 + surge.punch * 3) * away + pull * 15;
      const rise = (4.7 - drive * 0.6) * away + pull * 5.5;
      track.at(visualPosition, shipFrame);
      track.at(Math.max(0, visualPosition - back * 0.6), G);
      up.copy(shipFrame.u).lerp(G.u, 0.5).normalize();
      eye
        .copy(shipFrame.p)
        .addScaledVector(shipFrame.side, lane * 0.82)
        .addScaledVector(shipFrame.t, -back)
        .addScaledVector(up, rise + towLift + rupture.lift(visualPosition - back));
      if (!calm) {
        const k =
          0.02 * fast * fast * (0.5 + drive) +
          0.03 * surge.k * surge.k +
          0.12 * surge.punch +
          0.5 * happening.shake;
        eye
          .addScaledVector(shipFrame.side, Math.sin(t * 51) * k)
          .addScaledVector(shipFrame.u, Math.sin(t * 67 + 1) * k);
      }
      camera.position.copy(eye);
      track.at(visualPosition + 24 + pull * 14, A);
      look
        .copy(A.p)
        .addScaledVector(A.side, lane * 0.6)
        .addScaledVector(A.u, 1.2 + towLift + rupture.lift(visualPosition + 24 + pull * 14))
        .lerp(v.copy(at).addScaledVector(shipFrame.u, 0.8), pull * 0.55);
      camUp.lerp(up, 1 - Math.exp(-dt / (calm ? 0.2 : 0.11))).normalize();
      if (first) camUp.copy(up);
      camera.up.copy(camUp);
      camera.lookAt(look);
      if (!calm) camera.rotateZ(-roll * 0.1);
      const lens =
        60 +
        (upright ? 14 : 0) +
        (calm ? 4 : 15) * fast * fast +
        (calm ? 0 : drive * 7 + surge.k * 6 + surge.punch * 10);
      if (Math.abs(camera.fov - lens) > 0.03 || upright) {
        camera.fov += (lens - camera.fov) * (1 - Math.exp(-dt / 0.5));
        camera.updateProjectionMatrix();
        const safeFactor = Math.min(0.08, safeTopInset / 900);
        const shift = upright ? (UPRIGHT_SHIFT + safeFactor) * (1 - pull) : 0;
        midU.value.y = 0.46 + shift * 0.5;
        if (upright) {
          camera.projectionMatrix.elements[9] = shift;
          camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        }
      }
      const chaseFov = camera.fov;
      if (cut) {
        cut.left -= visualDelta;
        cut.shot.aim(eye, look);
        camera.position.copy(eye);
        camera.up.copy(shipFrame.u);
        cut.shot.up?.(camera.up);
        camera.lookAt(look);
        camera.fov = cut.shot.fov ?? 55;
        camera.updateProjectionMatrix();
        if (cut.left <= 0 || finished) cut = null;
      }

      return chaseFov;
    },
  };
}
