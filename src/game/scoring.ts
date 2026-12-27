import { clockText, type RoundResult } from '@arcady/sdk';

// A previous finish is a personal comparison, never evidence of an all-time record.
export function raceResult(
  seconds: number,
  style: number,
  overdrive: number,
  lastSeconds?: number,
): RoundResult {
  const gain = lastSeconds === undefined ? 0 : lastSeconds - seconds;
  const bonus = gain > 0 ? 100 + Math.min(200, gain * 5) : 0;
  return {
    outcome: 'completed',
    score: Math.round(500 + style + bonus),
    possible: style + (lastSeconds === undefined ? 500 : 800),
    accuracy: 1,
    windows: [],
    title: gain > 0 ? 'Faster than your last ride!' : 'Event Horizon Cleared',
    subtitle: clockText(seconds) + ' across 10 km',
    stats: [
      { label: 'Race Time', value: clockText(seconds) },
      { label: 'Style Points', value: String(style), unit: 'pts' },
      { label: 'Overdrive', value: String(Math.round(overdrive)), unit: 's' },
      ...(lastSeconds === undefined ? [] : [{ label: 'Last ride', value: clockText(lastSeconds) }]),
    ],
    closingSeconds: 2.5,
  };
}
