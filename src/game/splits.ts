import { clockText, type RaceState } from '@arcady/sdk';
import type { Plan } from '../course/plan';
import type { Track } from '../course/track';

export interface Splits {
  update(s: number, race: Readonly<RaceState>, dt: number, finished: boolean): void;
  finish(race: Readonly<RaceState>): void;
  gauge(text: string | null): void;
  readonly final: boolean;
  reset(s: number, race: Readonly<RaceState>): void;
}

interface Mark {
  seconds: number;
  ahead?: number;
}

export function createSplits(o: {
  track: Track;
  plan: Plan;
  say(group: string): void;
  sound(name: string, volume: number): void;
  moment(kind: string, label: string, score: number, before: number, after: number): void;
  onNote(text: string): void;
  onGauge(text: string | null): void;
}): Splits {
  const { track, plan } = o;
  let said: Array<{
    at: number;
    group: string;
  }> = [];
  let clock = 0;
  let act = -1;
  let sector: Mark | null = null;
  let strip:
    | (Mark & {
        n: number;
      })
    | null = null;
  let inStrip = -1;
  let three = false;
  let final = false;
  let stripText: string | null = null;
  let gaugeText: string | null = null;
  let lastLiveText: string | null = null;
  const mark = (race: Readonly<RaceState>): Mark => ({
    seconds: race.seconds,
    ahead: race.ghosts.find((g) => g.kind === 'last')?.ahead,
  });
  const judge = (from: Mark, race: Readonly<RaceState>) => {
    const seconds = race.seconds - from.seconds;
    const last = race.ghosts.find((g) => g.kind === 'last');
    if (!last || from.ahead === undefined) return { seconds, verdict: 'first' as const, gained: 0 };
    const gained = last.ahead - from.ahead;
    return { seconds, verdict: gained > 0 ? ('green' as const) : ('red' as const), gained };
  };
  const emitLive = () => {
    const text = gaugeText ?? stripText;
    if (text === lastLiveText) return;
    lastLiveText = text;
    o.onGauge(text);
  };
  const later = (group: string, wait: number) => said.push({ at: clock + wait, group });
  const closeSector = (race: Readonly<RaceState>, n: number) => {
    if (!sector) return;
    const j = judge(sector, race);
    const delta =
      j.verdict === 'first'
        ? clockText(j.seconds)
        : `${j.gained >= 0 ? '−' : '+'}${Math.abs(j.gained).toFixed(1)}s`;
    o.onNote(`S${n + 1} ${track.acts[n]!.name.replace(/^The /, '')} · ${delta}`.slice(0, 60));
    if (j.verdict !== 'first') {
      later(j.verdict === 'green' ? 'sector-up' : 'sector-down', 2.3);
    }
    if (j.verdict === 'green') {
      o.moment('sector', `Gained time through ${track.acts[n]!.name.toLowerCase()}`, 2, 4, 2);
    }
  };
  return {
    get final() {
      return final;
    },
    gauge(text) {
      gaugeText = text;
      emitLive();
    },
    update(s, race, dt, finished) {
      clock += dt;
      for (const x of said.filter((x) => x.at <= clock)) o.say(x.group);
      said = said.filter((x) => x.at > clock);
      if (finished) {
        if (stripText) {
          stripText = null;
          emitLive();
        }
        return;
      }
      const now = track.actAt(s);
      if (act >= 0 && now > act) {
        closeSector(race, act);
        sector = mark(race);
      }
      act = now;
      const k = plan.strips.findIndex((x) => s >= x.from && s < x.to);
      if (k >= 0 && inStrip < 0) {
        strip = { ...mark(race), n: k };
        o.say('strip');
        o.sound('gate', 0.7);
      }
      if (k < 0 && inStrip >= 0 && strip) {
        const j = judge(strip, race);
        o.onNote(`Sprint ${strip.n + 1} · ${j.seconds.toFixed(1)}s`);
        o.sound('gate', 0.7);
        if (j.verdict === 'green') {
          o.moment('strip', `Faster sprint ${j.seconds.toFixed(1)} s`, 3, 8, 2);
        }
        strip = null;
        stripText = null;
      }
      inStrip = k;
      if (strip) stripText = `SPRINT ${(race.seconds - strip.seconds).toFixed(1)} s`;
      emitLive();
      if (!three && race.fraction >= 0.7) {
        three = true;
        o.say('to-go-3');
      }
      if (!final && race.fraction >= 0.9) {
        final = true;
        o.say('final-km');
        o.sound('call', 0.6);
      }
    },
    finish(race) {
      if (act >= 0) closeSector(race, track.acts.length - 1);
      said = [];
      strip = null;
      stripText = null;
      gaugeText = null;
      emitLive();
    },
    reset(s, race) {
      const fresh = s <= track.start + 2;
      sector = fresh ? mark(race) : null;
      strip = null;
      inStrip = plan.strips.findIndex((x) => s >= x.from && s < x.to);
      act = track.actAt(s);
      three = race.fraction >= 0.7;
      final = race.fraction >= 0.9;
      said = [];
      stripText = null;
      gaugeText = null;
      lastLiveText = null;
      emitLive();
    },
  };
}
