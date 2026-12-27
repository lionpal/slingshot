import { type ArcadyWorld } from '@arcady/sdk';
import * as THREE from 'three/webgpu';
import { drawOne, type PieceModel } from '../assets/models';
import type { Plan } from '../course/plan';
import { frame, type Track } from '../course/track';
import { CHASE, LEAD, REQUIRED } from '../gameplay/rendezvous';
import type { Road } from './scenery/road';
import type { createDeparture } from '../gameplay/departure';

type ViewState = ReturnType<typeof createDeparture>['state'];
export function createDepartureView(
  world: ArcadyWorld,
  track: Track,
  plan: Plan,
  road: Road,
  hauler: PieceModel,
  fighter: PieceModel,
  debris: PieceModel,
) {
  const shard = drawOne(debris.parts, road.shine);
  const rocks = [shard, shard.clone(), shard.clone(), shard.clone(), shard.clone()];
  const group = new THREE.Group();
  const blue = new THREE.MeshBasicMaterial({ color: '#52e8ff', fog: false });
  const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(7, 0.19, 6, 36), blue, 12);
  const tug = drawOne(hauler.parts, road.shine);
  const wing = drawOne(fighter.parts, road.shine, new THREE.Color('#74f9d4'));
  const reunionStart = plan.road(9760);
  const reunionEnd = plan.road(9980);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.45, 1, 12),
    new THREE.MeshBasicMaterial({
      color: '#69efd8',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const pulse = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 8, 6),
    new THREE.MeshBasicMaterial({ color: '#c8fff4' }),
  );
  for (const mesh of [rings, tug, wing, beam, pulse]) mesh.visible = false;
  tug.scale.setScalar(13 / Math.max(1, hauler.size.z));
  wing.scale.setScalar(8 / Math.max(1, fighter.size.z));
  group.add(...rocks, rings, tug, wing, beam, pulse);
  const fr = frame();
  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  function mount(at: number, side: number, up: number) {
    track.at(at, fr);
    pos.copy(fr.p).addScaledVector(fr.side, side).addScaledVector(fr.u, up);
    return mat.makeBasis(fr.side, fr.u, fr.t).setPosition(pos);
  }

  function placeShip(ship: THREE.Group, at: number, side: number, up: number) {
    mount(at, side, up);
    ship.position.copy(pos);
    ship.quaternion.setFromRotationMatrix(mat);
  }

  function hide() {
    rings.visible = tug.visible = wing.visible = beam.visible = pulse.visible = false;
  }
  return {
    group,

    reset() {
      hide();
      rocks.forEach((rock) => {
        rock.visible = false;
      });
    },
    lift({ done, choice, elapsed }: ViewState) {
      if (done || choice.phase !== 'picked' || choice.selected !== 1) return 0;
      return (
        3.6 *
        THREE.MathUtils.smoothstep(elapsed, 0, 2) *
        (1 - THREE.MathUtils.smoothstep(elapsed, LEAD + CHASE, LEAD + CHASE + 4))
      );
    },
    draw(s: number, ship: THREE.Vector3, lane: number, lift: number, state: ViewState) {
      const { outer, pacer, done, choice, start, elapsed, sprint, joined } = state;
      if (done) hide();
      rocks.forEach((rock, i) => {
        const spacing = 68;
        const at = (Math.floor((s - 18) / spacing) + i + 1) * spacing;
        rock.visible = outer && track.kindAt(at) !== 'tunnel' && at < track.acts[2]!.from;
        if (!rock.visible) return;
        const seed = at / spacing;
        placeShip(rock, at, 15.5 + Math.cos(seed), 4 + 2 * Math.sin(seed));
        rock.scale.setScalar((9 + 2 * Math.cos(seed)) / Math.max(1, debris.size.length()));
        rock.rotateY(seed);
        rock.rotateX(seed * 0.7);
      });
      if (pacer !== null) {
        wing.visible = true;
        placeShip(wing, s + 14 - 6 * Math.tanh(pacer / 3), lane - 5.4, lift + 3.4);
        if (!world.caps.reducedMotion && s > reunionStart && s < reunionEnd) {
          wing.rotateZ(0.4 * Math.sin((2 * Math.PI * (s - reunionStart)) / (reunionEnd - reunionStart)));
        }
        return;
      }
      if (done || choice.phase !== 'picked') return;
      const branch = choice.selected;
      if (branch === 0) {
        if (!rings.visible) {
          for (let i = 0; i < rings.count; i++)
            rings.setMatrixAt(i, mount(plan.road(start + 8 + i * 14), 0, 3.2));
          rings.instanceMatrix.needsUpdate = true;
          rings.computeBoundingSphere();
          rings.visible = true;
        }
      } else if (branch === 1) {
        tug.visible = beam.visible = pulse.visible = true;
        placeShip(tug, s + 21, -4.5, 8.8);
        anchor.copy(tug.position).addScaledVector(fr.u, -1).addScaledVector(fr.t, -5);
        direction.subVectors(anchor, ship);
        beam.position.lerpVectors(ship, anchor, 0.5);
        beam.scale.y = direction.length();
        beam.quaternion.setFromUnitVectors(worldUp, direction.normalize());
        pulse.position.lerpVectors(ship, anchor, (elapsed * 1.4) % 1);
      } else {
        const dep = elapsed - LEAD - CHASE;
        const approach = THREE.MathUtils.smoothstep(sprint, 0, REQUIRED);
        const flyAway = joined === false ? Math.max(0, dep) : 0;
        wing.visible = flyAway < 4;
        placeShip(
          wing,
          s + 25 - 11 * approach + 38 * flyAway * flyAway,
          lane - 5.4,
          lift + 3.4 + 5 * flyAway,
        );
      }
    },
  };
}
