// Advance on simulation time so a pause never eats into a call.
export function createCommentary(play: (group: string) => number) {
  let clock = 0;
  let aired = -99;
  let airFor = 0;
  let asideAt = -99;
  const waiting: Array<{
    group: string;
    at: number;
  }> = [];
  const air = (group: string) => {
    airFor = play(group);
    aired = clock;
  };
  const say = (group: string) => {
    if (clock - aired >= airFor && !waiting.length) air(group);
    else waiting.push({ group, at: clock });
  };
  return {
    say,
    get quiet() {
      return clock - aired >= airFor && !waiting.length;
    },
    get time() {
      return clock;
    },
    update(dt: number) {
      clock += dt;
      while (waiting.length && clock - aired >= airFor) {
        const w = waiting.shift()!;
        if (clock - w.at < 8) air(w.group);
      }
    },
    aside(group: string, quiet: number) {
      if (clock - aired < Math.max(airFor, quiet) || clock - asideAt < quiet || waiting.length) return false;
      air(group);
      asideAt = clock;
      return true;
    },
    finish(group: string) {
      waiting.length = 0;
      air(group);
    },
    reset() {
      waiting.length = 0;
      clock = airFor = 0;
      aired = asideAt = -99;
    },
  };
}
