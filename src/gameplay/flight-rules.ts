import { STYLE } from './rendezvous';
import type { RaceState, RideChoiceSave } from '@arcady/sdk';

export function departureBonus(line: number, won: boolean | null) {
  return line === 0 ? STYLE.rings : won ? (line === 1 ? STYLE.tug : STYLE.wing) : 0;
}

export function flight(race: Readonly<RaceState>, moon: RideChoiceSave, wing: boolean, inMoon: boolean) {
  const outer = inMoon && moon.phase === 'picked' && moon.selected === 1;
  const target = wing && race.ghosts.find((g) => g.kind === 'last');
  const lead = target ? target.ahead : race.fraction * 1000 - race.seconds;
  return {
    outer,
    pacer: wing ? lead : null,
    overdriveRate: outer ? STYLE.outerPerSecond : STYLE.deckPerSecond,
  };
}
