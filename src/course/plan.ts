import type { Track } from './track';

export type PieceKind =
  | 'freighter'
  | 'corsair'
  | 'interceptor'
  | 'impact'
  | 'comet'
  | 'skyway'
  | 'tide'
  | 'collapse'
  | 'main-gun';
export type ZoneKind = 'shatter' | 'wave' | 'collapse';
export interface Strip {
  n: number;
  from: number;
  to: number;
}

export interface SetPiece {
  kind: PieceKind;
  at: number;
  to: number;
}

export interface Zone {
  kind: ZoneKind;
  from: number;
  to: number;
}

export interface Plan {
  ratio: number;
  strips: Strip[];
  pieces: SetPiece[];
  zones: Zone[];
  road(raceMeters: number): number;
}

export const STRIP_AT = [1450, 2600, 8500],
  STRIP_LONG = 300;
const PIECES: ReadonlyArray<readonly [PieceKind, number, number?]> = [
  ['freighter', 700, 1300],
  ['impact', 2200],
  ['impact', 3250],
  ['comet', 4060],
  ['comet', 5640],
  ['corsair', 4250, 4850],
  ['main-gun', 5100],
  ['skyway', 6760],
  ['interceptor', 7150, 7750],
  ['tide', 8230],
  ['collapse', 8920, 9330],
];
export function rivalApproach(left: number, speed: number): boolean {
  return speed > 0 && left > 0 && left <= Math.min(360, speed * 20);
}

export function planOf(track: Track): Plan {
  const ratio = track.race / 10000,
    road = (m: number) => track.start + m * ratio;
  const strips = STRIP_AT.map((m, n) => ({ n, from: road(m), to: road(m + STRIP_LONG) }));
  const pieces = PIECES.map(([kind, m, end]) => ({ kind, at: road(m), to: road(end ?? m) }));
  const zones: Zone[] = [];
  for (const p of pieces) {
    if (p.kind === 'impact') zones.push({ kind: 'shatter', from: p.at - 1300, to: p.at + 1300 });
    if (p.kind === 'comet') zones.push({ kind: 'wave', from: p.at - 2600, to: p.at + 400 });
    if (p.kind === 'tide') zones.push({ kind: 'wave', from: p.at - 400, to: p.at + 3400 });
    if (p.kind === 'collapse') zones.push({ kind: 'collapse', from: p.at - 200, to: p.to });
  }
  return { ratio, strips, pieces, zones, road };
}
