import * as THREE from 'three/webgpu';
import { type Drawn, type Shine, drawMany } from '../../assets/models';
import { quality } from '../../rendering/quality';
import type { BattleModels } from './battle';

export const SIDE = [-1, 1] as const;
export interface Ship {
  team: 0 | 1;
  kind: 'dread' | 'cruiser' | 'fighter' | 'gunship';
  i: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  heading: THREE.Quaternion;
  hp: number;
  down: number;
  warp: number;
  size: number;
  target: Ship | null;
  fire: number;
  home: THREE.Vector3;
  drift: number;
  bank: number;
  goal: THREE.Vector3 | null;
}

export function buildFleetModels(
  o: { models: BattleModels; shine: Shine },
  group: THREE.Group,
  random: () => number,
  BLUE: THREE.Color,
  RED: THREE.Color,
) {
  const low = quality.level !== 'full' || quality.tier === 'low';
  const CRUISERS = low ? 1 : 2,
    GUNSHIPS = low ? 1 : 3,
    FIGHTERS = quality.level === 'basic' ? 4 : low ? 6 : 14;
  const ships: Ship[] = [];
  const kinds = {
    dread: o.models.dreadnought,
    cruiser: o.models.cruiser,
    fighter: o.models.fighter,
    gunship: o.models.gunship,
  };
  const counts = { dread: 1, cruiser: CRUISERS, fighter: FIGHTERS, gunship: GUNSHIPS };
  const drawn = Object.fromEntries(
    (Object.keys(kinds) as Array<keyof typeof kinds>).map((k) => [
      k,
      drawMany(kinds[k], counts[k] * 2, o.shine, group),
    ]),
  ) as Record<keyof typeof kinds, Drawn>;
  const guns = Object.fromEntries(
    (Object.keys(kinds) as Array<keyof typeof kinds>).map((k) => [
      k,
      Object.entries(kinds[k].marks)
        .filter(([n]) => /^gun/.test(n))
        .map(([, m]) => new THREE.Vector3().setFromMatrixPosition(m)),
    ]),
  ) as Record<keyof typeof kinds, THREE.Vector3[]>;
  const lengthOf = (k: keyof typeof kinds) => Math.max(kinds[k].size.z, 1);
  const LONG = { dread: 1100, cruiser: 320, fighter: 14, gunship: 34 };
  const scaleOf = (k: keyof typeof kinds) => LONG[k] / lengthOf(k);
  for (const team of [0, 1] as const) {
    let n = 0;
    const add = (kind: Ship['kind'], home: THREE.Vector3) =>
      ships.push({
        team,
        kind,
        i: team * counts[kind] + (n++ % counts[kind]),
        p: home.clone(),
        v: new THREE.Vector3(),
        heading: new THREE.Quaternion(),
        hp: 1,
        down: 0,
        warp: 0,
        size: LONG[kind],
        target: null,
        fire: random() * 3,
        home: home.clone(),
        drift: 0.16 + random() * 0.1,
        bank: 0,
        goal: null,
      });
    const x = SIDE[team];
    n = 0;
    add('dread', new THREE.Vector3(x * 720, 230 + team * 90, 500 + team * 500));
    n = 0;
    for (let c = 0; c < CRUISERS; c++)
      add(
        'cruiser',
        new THREE.Vector3(x * (290 + random() * 120), 90 + random() * 120, -350 + c * 1100 + random() * 300),
      );
    n = 0;
    for (let c = 0; c < GUNSHIPS; c++)
      add('gunship', new THREE.Vector3(x * (300 + random() * 300), 80 + random() * 140, 0 + c * 600));
    n = 0;
    for (let c = 0; c < FIGHTERS; c++)
      add(
        'fighter',
        new THREE.Vector3(x * (200 + random() * 700), 60 + random() * 400, 200 + random() * 2400),
      );
  }
  const capital = (s: Ship) => s.kind === 'dread' || s.kind === 'cruiser';
  for (const s of ships) drawn[s.kind].hue(s.i, s.team ? RED : BLUE);

  return { ships, capital, LONG, scaleOf, drawn, guns };
}
