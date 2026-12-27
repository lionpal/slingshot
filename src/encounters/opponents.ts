import * as THREE from 'three/webgpu';
import { type PieceModel, drawOne } from '../assets/models';
import { glow } from '../rendering/fx';
import type { Road } from '../rendering/scenery/road';
import type { PieceModels } from './director';

export type Racer = 'freighter' | 'corsair' | 'interceptor';

export function createOpponents(o: { models: PieceModels }, road: Road, group: THREE.Group) {
  const RACERS: Record<
    Racer,
    {
      model: PieceModel;
      long: number;
      effort: number;
      side: number;
      lift: number;
      name: string;
      title: string;
      team?: string;
      glow: string;
    }
  > = {
    freighter: {
      model: o.models.freighter,
      long: o.models.freighter.size.z,
      effort: 1.0,
      side: 44,
      lift: 18,
      name: 'FREIGHTER',
      title: 'the freighter',
      glow: '#8fd0ff',
    },
    corsair: {
      model: o.models.gunship,
      long: 52,
      effort: 1.08,
      side: 30,
      lift: 12,
      name: 'CORSAIR',
      title: 'the corsair',
      team: '#ffb21f',
      glow: '#ffd27a',
    },
    interceptor: {
      model: o.models.fighter,
      long: 26,
      effort: 1.15,
      side: -19,
      lift: 6,
      name: 'INTERCEPTOR',
      title: 'the interceptor',
      team: '#ff3f8f',
      glow: '#ff8fd0',
    },
  };
  const DRAWN = 0.4;
  const racers = Object.fromEntries(
    (Object.keys(RACERS) as Racer[]).map((k) => {
      const def = RACERS[k],
        body = new THREE.Group(),
        drawn = drawOne(def.model.parts, road.shine, def.team ? new THREE.Color(def.team) : undefined);
      drawn.scale.setScalar(def.long / Math.max(1, def.model.size.z));
      body.add(drawn);
      body.visible = false;
      body.matrixAutoUpdate = false;
      const plume = glow(def.glow, 0.22),
        wake = glow(def.glow, 0.05);
      group.add(body, plume.sprite, wake.sprite);
      return [
        k,
        {
          def,
          body,
          plume,
          wake,
          at: 0,
          last: 0,
          v: 0,
          lift: 0,
          won: false,
          out: 0,
          where: new THREE.Vector3(),
          drawn: 0,
          led: false,
        },
      ];
    }),
  ) as Record<
    Racer,
    {
      def: (typeof RACERS)[Racer];
      body: THREE.Group;
      plume: ReturnType<typeof glow>;
      wake: ReturnType<typeof glow>;
      at: number;
      last: number;
      v: number;
      lift: number;
      won: boolean;
      out: number;
      where: THREE.Vector3;
      drawn: number;
      led: boolean;
    }
  >;
  const isRacer = (k: string): k is Racer => k in RACERS;
  return { racers, DRAWN, isRacer };
}
