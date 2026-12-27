import * as THREE from 'three/webgpu';
import { frame as newFrame } from '../course/track';
import type { Motion } from '../game/motion';
import type { RaceScene } from './scenery';

export function createPilot(sceneData: RaceScene) {
  const { track, rupture, departure, departureView, me, calm } = sceneData;
  let lane = 0;
  let roll = 0;
  const shipFrame = newFrame();
  const at = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const spin = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const bankLift = (angle: number) => Math.max(0, Math.abs(Math.sin(angle)) * 3.08 - 0.92);
  function place(s: number, side: number, lift: number, lean: number, out: THREE.Matrix4, f = shipFrame) {
    track.at(s, f);
    out.makeBasis(f.side, f.u, f.t).setPosition(
      v
        .copy(f.p)
        .addScaledVector(f.side, side)
        .addScaledVector(f.u, lift + rupture.lift(s)),
    );
    return out.multiply(spin.makeRotationZ(lean));
  }

  function steer(motion: Motion, dt: number, t: number, now: number, active: boolean) {
    const { visualPosition, visualDelta, visualSpeed, drive } = motion;
    const state = departure.state;
    const towLift = departureView.lift(state);
    const bend = track.bendAt(visualPosition + 26);
    const deck = now === 1 && departure.deck;
    const wantLane = deck ? 0 : departure.outer ? 6.3 : THREE.MathUtils.clamp(bend.yaw * 900, -4, 4);
    const was = lane;
    lane += (wantLane - lane) * (1 - Math.exp(-visualDelta / 0.9)) * Math.min(1, visualSpeed / 30);
    const turn = THREE.MathUtils.clamp(
      -bend.yaw * 70 - ((lane - was) / Math.max(dt, 1e-3)) * 0.04,
      -0.75,
      0.75,
    );
    const lean = deck ? 0 : departure.outer ? (calm ? 0 : 0.58) : turn;
    roll += (lean - roll) * (1 - Math.exp(-dt / 0.3));
    const hover = 1.25 + Math.sin(t * 2.1) * 0.08 + towLift + bankLift(roll);
    place(visualPosition, lane, hover, roll, basis);
    at.setFromMatrixPosition(basis);
    me.set(basis, drive, visualDelta, 1);
    departureView.group.visible = active;
    if (departureView.group.visible) departureView.draw(visualPosition, at, lane, hover, state);

    return { lane, roll, towLift };
  }
  return {
    reset() {
      lane = roll = 0;
      departureView.reset();
    },
    steer,
    place,
    bankLift,
    at,
    shipFrame,
  };
}

export type Pilot = ReturnType<typeof createPilot>;
