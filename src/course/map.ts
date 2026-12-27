import type { Course } from '@arcady/sdk';
import { createTrack, frame } from './track';

const N = 600;
const PAD = { lat: 28.6082, lon: -80.6041 };
function buildCourseMap(): Course {
  const t = createTrack(),
    f = frame(),
    g = frame();
  const raw: Array<[number, number]> = [];
  for (let i = 0; i < N; i++) {
    t.at(t.start + (t.race * i) / (N - 1), f);
    raw.push([-f.p.x, f.p.z]);
  }
  let seen = 0;
  for (let s = t.start; s < t.start + t.race; s += 4) {
    t.at(s, f);
    t.at(Math.min(s + 4, t.start + t.race), g);
    seen += Math.hypot(g.p.x - f.p.x, g.p.z - f.p.z);
  }
  const k = 10000 / seen,
    [x0, z0] = raw[0]!,
    [x1, z1] = raw[N - 1]!;
  const a = Math.PI / 2 - Math.atan2(z1 - z0, x1 - x0),
    c = Math.cos(a),
    s = Math.sin(a);
  const points = raw.map(([x, z]): [number, number] => {
    const dx = (x - x0) * k,
      dz = (z - z0) * k;
    return [Math.round(dx * c - dz * s), Math.round(dx * s + dz * c)];
  });
  return { points, anchor: PAD, closed: false };
}

export const course = buildCourseMap();
