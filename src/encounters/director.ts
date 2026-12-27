import * as THREE from 'three/webgpu';
import { drawMany, drawOne, type PieceModel } from '../assets/models';
import { rivalApproach, type Plan, type SetPiece } from '../course/plan';
import { frame, type Track } from '../course/track';
import { glow, sparks } from '../rendering/fx';
import { quality } from '../rendering/quality';
import type { Road } from '../rendering/scenery/road';
import type { Rupture } from '../rendering/scenery/rupture';
import { createComet } from './comet';
import { createOpponents, type Racer } from './opponents';
import type { Traffic } from './traffic';

export interface Shot {
  seconds: number;
  fov?: number;
  aim(eye: THREE.Vector3, look: THREE.Vector3): void;
  up?(out: THREE.Vector3): void;
  hold?: boolean;
}

export interface Cues {
  say(group: string): void;
  sound(name: string, volume: number): void;
  moment(kind: string, label: string, score: number, before: number, after: number): void;
  cut(shot: Shot): void;
  gauge(text: string | null): void;
  target(effort: number | null): void;
}

export interface Events {
  group: THREE.Group;
  update(o: {
    dt: number;
    s: number;
    seconds: number;
    speed: number;
    effort: number;
    ship: THREE.Vector3;
    down: THREE.Vector3;
    eye: THREE.Vector3;
    ahead: THREE.Vector3;
    aspect: number;
    calm: boolean;
    finished: boolean;
  }): {
    shake: number;
    flash: number;
  };
  reset(s: number): void;
  readonly starts: readonly number[];
  readonly previewing: boolean;
}

const AHEAD: Partial<Record<SetPiece['kind'], number>> = {
  impact: 1500,
  comet: 2400,
  skyway: 1500,
  freighter: 300,
  corsair: 300,
  interceptor: 300,
};
interface Running {
  p: SetPiece;
  state: 'waiting' | 'running' | 'leaving' | 'done';
  t: number;
}

export interface PieceModels {
  freighter: PieceModel;
  chunk: PieceModel;
  debris: PieceModel;
  comet: PieceModel;
  gunship: PieceModel;
  fighter: PieceModel;
}

export function createEvents(o: {
  track: Track;
  plan: Plan;
  road: Road;
  rupture: Rupture;
  traffic: Traffic;
  random: (stream: string) => () => number;
  cues: Cues;
  models: PieceModels;
  ship: () => THREE.Vector3;
}): Events {
  const { track, plan, road, rupture, traffic, cues } = o;
  const group = new THREE.Group();
  const F = frame(),
    G = frame(),
    v = new THREE.Vector3(),
    w = new THREE.Vector3(),
    jit = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    m = new THREE.Matrix4(),
    c = new THREE.Color();
  const many =
    quality.level !== 'full' ? 0.5 : quality.tier === 'low' ? 0.5 : quality.tier === 'mid' ? 0.75 : 1;
  const dust = sparks(Math.round(900 * many));
  group.add(dust.sprite);
  const pieces: Running[] = plan.pieces.map((p) => ({ p, state: 'waiting', t: 0 }));
  const random = o.random('pieces');
  let calmNow = false,
    armedAt = 0,
    s = 0,
    now = 0,
    speed = 0,
    ref = 0,
    shake = 0,
    flash = 0,
    lastCut = -99,
    clock = 0,
    gapEnd = -1;
  const ratio = plan.ratio;
  const zoneOf = (p: SetPiece) => plan.zones.find((z) => z.from <= p.at && z.to >= p.at)!;
  const cut = (shot: Shot, calm: boolean, force = false) => {
    if (calm && !force) return;
    if (!force && clock - lastCut < 16) return;
    lastCut = clock;
    cues.cut(shot);
  };

  const { racers, DRAWN, isRacer } = createOpponents(o, road, group);
  let heldSpeed = 0,
    heldEffort = 0;
  let preview: Running | null = null;
  const paceAt = (effort: number) => Math.max(20, heldSpeed * Math.cbrt(effort / Math.max(0.6, heldEffort)));
  const placeRacer = (x: (typeof racers)[Racer]) => {
    x.drawn = s + (x.at - s) * DRAWN;
    track.at(x.drawn, G);
    v.copy(G.p).addScaledVector(G.side, x.def.side).addScaledVector(G.u, x.lift);
    x.where.copy(v);
    m.makeBasis(G.side, G.u, G.t).setPosition(v);
    x.body.matrix.copy(m);
    x.body.matrixWorldNeedsUpdate = true;
    const k = x.def.long / 94;
    w.copy(v).addScaledVector(G.t, -x.def.long / 2 - 4 * k);
    x.plume.set(w, (34 + x.out * 60) * Math.max(0.45, k), 0.9);
    x.wake.set(w.addScaledVector(G.t, -30 * k), (90 + x.out * 200) * Math.max(0.45, k), 0.35);
  };
  const rock = drawOne(o.models.chunk.parts, road.shine),
    hit = glow('#ff9a5a', 0.3),
    ring = glow('#ff4fa0', 0.02),
    burn = glow('#ff7a2a', 0.08);
  const rockSize = Math.max(o.models.chunk.size.x, o.models.chunk.size.y, o.models.chunk.size.z);
  const kinds = Object.keys(o.models.debris.objects)
      .filter((k) => /^debris_\d+$/.test(k))
      .sort(),
    PER = 10;
  const shards = kinds.map((k) =>
    drawMany({ ...o.models.debris, parts: o.models.debris.objects[k]! }, PER, road.shine, group),
  );
  const flying = Array.from({ length: kinds.length * PER }, (_, n) => ({
    kind: Math.floor(n / PER),
    i: n % PER,
    p: new THREE.Vector3(),
    v: new THREE.Vector3(),
    spin: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    size: 1,
    age: 99,
  }));
  rock.visible = false;
  group.add(rock, hit.sprite, ring.sprite, burn.sprite);
  const im = {
    at: 0,
    from: new THREE.Vector3(),
    to: new THREE.Vector3(),
    up: new THREE.Vector3(),
    spin: new THREE.Vector3(),
    hit: false,
  };
  const view = { eye: new THREE.Vector3(), ahead: new THREE.Vector3(0, 0, 1) };

  const { FLY, LEAD, co, COMET, head, coma, tail, nucleus, tailShown, vents, field, fieldFrom, fieldTo } =
    createComet(o, road, group, track);
  const ti = { n: 0 };
  const cl = { gap: 70, warned: 0 };
  const say = (g: string) => cues.say(g);
  const start = (r: Running) => {
    r.state = 'running';
    r.t = 0;
    const p = r.p;
    if (p.kind === 'main-gun') {
      r.state = 'done';
      return;
    }
    if (isRacer(p.kind)) {
      const x = racers[p.kind];
      Object.assign(x, {
        at: s + 50,
        last: now,
        v: paceAt(x.def.effort),
        lift: p.kind === 'freighter' ? -50 : p.kind === 'interceptor' ? 2 : -20,
        won: false,
        out: 0,
        led: false,
      });
      placeRacer(x);
      if (preview !== r) cues.target(x.def.effort);
      preview = null;
      x.body.visible = true;
      say(p.kind);
      cut(
        {
          seconds: 3.4,
          fov: 52,
          aim: (eye, look) => {
            if (p.kind === 'interceptor') {
              track.at(x.drawn + 48, G);
              eye.copy(G.p).addScaledVector(G.u, 10);
              look.copy(x.where);
              return;
            }
            track.at(x.drawn, G);
            const k = Math.max(0.5, x.def.long / 94);
            eye
              .copy(x.where)
              .addScaledVector(G.side, Math.sign(x.def.side) * 46 * k)
              .addScaledVector(G.u, 16 * k)
              .addScaledVector(G.t, 130 * k);
            look.lerpVectors(x.where, o.ship(), 0.4);
          },
        },
        false,
        true,
      );
    }
    if (p.kind === 'impact') {
      const z = zoneOf(p),
        lo = Math.max(z.from + 340, s + speed * FLY + 400),
        hi = Math.min(z.to - 340, s + speed * FLY + 900);
      let best = (lo + hi) / 2,
        score = -2;
      for (let x = lo; x <= hi; x += 25) {
        track.at(x, F);
        const k = v.subVectors(F.p, view.eye).normalize().dot(view.ahead);
        if (k > score) {
          score = k;
          best = x;
        }
      }
      im.at = best;
      track.at(best, F);
      const d = random() < 0.5 ? -1 : 1;
      im.to.copy(F.p);
      im.up.copy(F.u);
      im.from
        .copy(F.p)
        .addScaledVector(F.u, 380)
        .addScaledVector(F.side, d * 260)
        .addScaledVector(F.t, 1100);
      im.spin.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      im.hit = false;
      rock.visible = true;
      rock.scale.setScalar((34 + random() * 10) / rockSize);
      say('impact');
    }
    if (p.kind === 'comet') {
      const z = zoneOf(p);
      const lo = Math.max(z.from + 1200, s + Math.max(speed, 30) * LEAD + 300),
        hi = Math.min(z.to - 500, lo + 600);
      let score = -2;
      co.cross = lo;
      for (let x = lo; x <= hi; x += 25) {
        track.at(x, F);
        const k = v.subVectors(F.p, view.eye).normalize().dot(view.ahead);
        if (k > score) {
          score = k;
          co.cross = x;
        }
      }
      track.at(co.cross, F);
      co.dir
        .copy(F.side)
        .multiplyScalar(random() < 0.5 ? -1 : 1)
        .addScaledVector(F.u, -0.12)
        .addScaledVector(F.t, -0.25)
        .normalize();
      co.from
        .copy(F.p)
        .addScaledVector(F.u, 34)
        .addScaledVector(co.dir, -COMET * LEAD);
      co.launched = co.met = co.through = false;
      say('comet');
    }
    if (p.kind === 'tide') {
      ti.n = 0;
      say('tide');
    }
    if (p.kind === 'skyway') {
      traffic.river(p.at, Math.round(44 * many + 8));
      say('skyway');
    }
    if (p.kind === 'collapse') {
      const z = zoneOf(p);
      rupture.collapse.from.value = z.from;
      rupture.collapse.to.value = z.to;
      rupture.collapse.on.value = 1;
      cl.gap = 80;
      cl.warned = clock;
      rupture.collapse.front.value = s - cl.gap;
      say('collapse');
      cues.moment('collapse', 'The road falls in', 3, 1, 6);
      cut(
        {
          seconds: 3.6,
          fov: 58,
          aim: (eye, look) => {
            track.at(s + 34, G);
            eye.copy(G.p).addScaledVector(G.u, 9).addScaledVector(G.side, -4);
            track.at(s - 90, G);
            look.copy(G.p).addScaledVector(G.u, -6);
          },
        },
        false,
        true,
      );
    }
  };

  function updateImpact(r: Running, dt: number, ship: THREE.Vector3) {
    if (r.t < FLY) {
      const k = r.t / FLY;
      rock.position.lerpVectors(im.from, im.to, k * k);
      rock.rotateOnAxis(im.spin, dt * 0.8);
      burn.set(rock.position, rockSize * rock.scale.x * 4, 0.9);
      for (let i = 0; i < 3 * many; i++)
        dust.emit(
          v.copy(rock.position).add(w.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(26)),
          w.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(14),
          1.6,
          9 + random() * 10,
          c.set(random() < 0.5 ? '#ff7a3a' : '#ff3f8f'),
        );
    } else {
      if (!im.hit) {
        im.hit = true;
        rupture.shatter.from.value = im.at - 300;
        rupture.shatter.to.value = im.at + 300;
        rupture.shatter.age.value = 0;
        for (let i = 0; i < 160 * many; i++) {
          w.set(random() - 0.5, random() - 0.5, random() - 0.5)
            .normalize()
            .multiplyScalar(40 + random() * 140)
            .addScaledVector(im.up, 50 + random() * 60);
          dust.emit(
            im.to,
            w,
            2.5 + random() * 3.5,
            5 + random() * 12,
            c.set(['#ffb36a', '#ff4f9a', '#ffe7c4'][Math.floor(random() * 3)]!),
            v.copy(im.up).multiplyScalar(-40),
          );
        }
        for (const f of flying) {
          f.age = 0;
          f.size = 2 + random() * 5;
          f.p.copy(im.to);
          f.v
            .set(random() - 0.5, random() - 0.5, random() - 0.5)
            .normalize()
            .multiplyScalar(30 + random() * 90)
            .addScaledVector(im.up, 40 + random() * 70);
          f.spin.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(5);
          f.q.identity();
        }
        cues.sound('blast', Math.max(0.35, 1 - ship.distanceTo(im.to) / 3000));
        cues.moment('impact', 'The moon comes down', 3, 3, 5);
      }
      const since = r.t - FLY,
        near = Math.max(0, 1 - ship.distanceTo(im.to) / 2600);
      rupture.shatter.k.value = Math.min(1, since / 0.3);
      rupture.shatter.age.value = since;
      rock.position
        .copy(im.to)
        .addScaledVector(v.subVectors(im.to, im.from).normalize(), since * 120)
        .addScaledVector(im.up, -since * since * 20);
      rock.rotateOnAxis(im.spin, dt * 1.6);
      hit.set(im.to, 300 + since * 240, Math.exp(-since * 1.5) * 1.6);
      ring.set(im.to, 140 + since * 900, Math.exp(-since * 2) * 0.8);
      shake = Math.max(shake, near * Math.exp(-since * 2.5) * 0.9);
      flash = Math.max(flash, near * Math.exp(-since * 5) * 0.6);
      burn.set(rock.position, rockSize * rock.scale.x * 4, 0.9 * Math.max(0, 1 - since / 4));
      if (since > 5) rock.visible = false;
      if (s > im.at + 400) {
        r.state = 'done';
        rupture.shatter.k.value = 0;
        rock.visible = false;
        hit.set(v, 0, 0);
        ring.set(v, 0, 0);
        burn.set(v, 0, 0);
      }
    }
  }

  function updateComet(r: Running, dt: number, down: THREE.Vector3) {
    const p = r.p;
    const z = zoneOf(p);
    const at = v.copy(co.from).addScaledVector(co.dir, COMET * r.t);
    const shown = r.t < 12 ? Math.min(1, r.t / 0.6) * Math.min(1, (12 - r.t) / 2) : 0;
    head.set(at, 150, 1.8 * shown);
    coma.set(at, 700, 0.6 * shown);
    tail.visible = nucleus.visible = shown > 0;
    tailShown.value = shown;
    nucleus.position.copy(at);
    nucleus.rotateOnAxis(im.spin.lengthSq() ? im.spin : Y_DOWN, dt * 0.15);
    nucleus.updateMatrixWorld();
    for (const vent of vents) {
      if (random() > 0.6 * many) continue;
      const from = jit.setFromMatrixPosition(vent).applyMatrix4(nucleus.matrixWorld).clone();
      const out = new THREE.Vector3(0, 0, 1).transformDirection(
        m.multiplyMatrices(nucleus.matrixWorld, vent),
      );
      dust.emit(from, out.multiplyScalar(30 + random() * 30), 2.5, 6 + random() * 8, c.set('#dffcff'));
    }
    w.copy(down).negate().addScaledVector(co.dir, -0.6).normalize();
    tail.position.copy(at);
    tail.quaternion.setFromUnitVectors(Y_DOWN, w);
    if (shown > 0)
      for (let i = 0; i < 8 * many; i++) {
        w.copy(down)
          .multiplyScalar(-(8 + random() * 26))
          .add(jit.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(18));
        dust.emit(
          jit
            .set(random() - 0.5, random() - 0.5, random() - 0.5)
            .multiplyScalar(30)
            .add(at),
          w,
          6 + random() * 6,
          16 + random() * 26,
          c.set(['#9ff7ff', '#3fe8c8', '#ffffff', '#6fb4ff'][Math.floor(random() * 4)]!),
        );
      }
    if (!co.launched && r.t >= LEAD) {
      co.launched = true;
      rupture.wave.at.value = co.cross;
      rupture.wave.high.value = 0;
      rupture.wave.long.value = 150;
      rupture.wave.from.value = z.from;
      rupture.wave.to.value = z.to;
      cues.sound('surface', 0.8);
      say('wave');
    }
    if (co.launched) {
      rupture.wave.at.value -= 140 * dt;
      const over = rupture.wave.at.value < s - 700;
      rupture.wave.high.value +=
        ((over ? 0 : 26) - rupture.wave.high.value) * (1 - Math.exp(-dt / (over ? 1 : 0.8)));
      if (!co.met && rupture.wave.at.value <= s + 40) {
        co.met = true;
        cues.sound('splash', 0.8);
        cues.moment('wave', 'Rode the comet wave', 3, 4, 3);
      }
      if (!co.through && s >= co.cross) {
        co.through = true;
        flash = Math.max(flash, 0.7);
        cues.sound('blast', 0.5);
      }
      if (over && rupture.wave.high.value < 0.05 && co.through && r.t > 12) {
        r.state = 'done';
        rupture.wave.high.value = 0;
        head.set(v, 0, 0);
        coma.set(v, 0, 0);
        tail.visible = nucleus.visible = false;
      }
    }
  }

  function updateTide(r: Running, dt: number) {
    const p = r.p;
    const z = zoneOf(p),
      wave = rupture.wave;
    const gone = wave.at.value < s - 500 || ti.n === 0;
    if (gone && wave.high.value < 0.4) {
      const from = s + 1300;
      if (ti.n < 3 && from < z.to - 300) {
        ti.n++;
        wave.from.value = z.from;
        wave.to.value = z.to;
        wave.at.value = from;
        wave.long.value = 150;
        wave.high.value = 0;
        if (ti.n === 1) cues.moment('tide', 'The tide', 2, 4, 3);
      } else if (ti.n > 0 || from >= z.to - 300) {
        r.state = 'done';
        wave.high.value = 0;
        return;
      }
    }
    wave.at.value -= 100 * dt;
    const past = wave.at.value < s - 500;
    wave.high.value += ((past ? 0 : 18) - wave.high.value) * (1 - Math.exp(-dt / 0.9));
    shake = Math.max(shake, 0.18 * Math.exp(-Math.abs(wave.at.value - s) / 80) * (wave.high.value / 18));
  }

  function updateCollapse(r: Running, dt: number, down: THREE.Vector3, effort: number) {
    const p = r.p;
    const c0 = rupture.collapse;
    const want = 22 + 280 * THREE.MathUtils.smoothstep(effort, 0.55, 1.25);
    cl.gap += (want - cl.gap) * (1 - Math.exp(-dt / 2.2));
    c0.front.value = Math.min(p.to, Math.max(c0.front.value, s - cl.gap));
    const behind = s - c0.front.value;
    track.at(c0.front.value, G);
    for (let i = 0; i < 4 * many; i++)
      dust.emit(
        v.copy(G.p).addScaledVector(G.side, (random() - 0.5) * 24),
        w
          .copy(down)
          .multiplyScalar(30 + random() * 50)
          .addScaledVector(G.u, 10),
        2.4,
        4 + random() * 6,
        c.set(random() < 0.6 ? '#ff9a3a' : '#ffe2b0'),
      );
    shake = Math.max(shake, 0.3 * (1 - THREE.MathUtils.smoothstep(behind, 20, 110)));
    if (s < p.to) cues.gauge(`ROAD FALLING ${(behind / Math.max(speed, 1)).toFixed(1)} s BEHIND`);
    if (behind < 45 && clock - cl.warned > 14) {
      cl.warned = clock;
      say('collapse-close');
      cut(
        {
          seconds: 2.2,
          fov: 62,
          aim: (eye, look) => {
            track.at(s + 26, G);
            eye.copy(G.p).addScaledVector(G.u, 7);
            track.at(s - 60, G);
            look.copy(G.p).addScaledVector(G.u, -4);
          },
        },
        false,
        true,
      );
    }
    if (s >= p.to) {
      r.state = 'done';
      cues.gauge(null);
      say('escaped');
      cues.moment('escaped', 'Outran the fall', 2, 4, 2);
    }
  }

  const run = (r: Running, dt: number, ship: THREE.Vector3, effort: number, down: THREE.Vector3) => {
    const p = r.p;
    r.t += dt;
    if (isRacer(p.kind)) {
      const x = racers[p.kind],
        name = x.def.name;
      if (r.state === 'running') {
        x.v += (paceAt(x.def.effort) - x.v) * (1 - Math.exp(-dt / 4));
        x.at += x.v * Math.max(0, now - x.last);
        x.last = now;
        x.lift += (x.def.lift - x.lift) * (1 - Math.exp(-dt / 0.8));
        const gap = Math.round((s - x.at) / ratio);
        cues.gauge(
          gap > 0
            ? `YOU LEAD THE ${name} BY ${gap} m`
            : gap < 0
              ? `${name} AHEAD BY ${-gap} m`
              : `LEVEL WITH THE ${name}`,
        );
        if (gap > 0 && !x.led && r.t > 4 && s < p.to - 600) {
          x.led = true;
          cues.sound('catch', 0.6);
          if (!calmNow) {
            lastCut = clock;
            cues.cut({
              seconds: 2.8,
              fov: 62,
              aim: (eye, look) => {
                track.at(s + 34, G);
                eye
                  .copy(G.p)
                  .addScaledVector(G.side, Math.sign(x.def.side) * 7)
                  .addScaledVector(G.u, 4.5);
                look.lerpVectors(o.ship(), x.where, 0.45);
              },
            });
          }
        }
        if (s >= p.to) {
          x.won = s > x.at;
          r.state = 'leaving';
          r.t = 0;
          cues.gauge(null);
          cues.target(null);
          say(x.won ? `${p.kind}-won` : 'freighter-lost');
          cues.moment(
            p.kind,
            x.won ? `Beat ${x.def.title}` : `${x.def.title.replace(/^t/, 'T')} got away`,
            x.won ? 3 : 2,
            5,
            2,
          );
          if (x.won) cues.sound('catch', 0.8);
        }
      } else {
        if (x.won) {
          x.v *= Math.exp(-dt / 2);
          x.lift -= 30 * dt * r.t;
        } else {
          x.v += 500 * dt;
          x.out = Math.min(1, x.out + dt);
        }
        x.at += x.v * dt;
        if (r.t > 6) {
          r.state = 'done';
          x.body.visible = false;
          x.plume.set(v, 0, 0);
          x.wake.set(v, 0, 0);
          return;
        }
      }
      placeRacer(x);
    }
    if (p.kind === 'impact') return updateImpact(r, dt, ship);

    if (p.kind === 'comet') return updateComet(r, dt, down);

    if (p.kind === 'tide') return updateTide(r, dt);

    if (p.kind === 'skyway' && r.t > 14) r.state = 'done';
    if (p.kind === 'collapse') return updateCollapse(r, dt, down, effort);
  };
  return {
    group,
    get previewing() {
      return preview !== null;
    },
    starts: plan.pieces.map((p) => p.at - (AHEAD[p.kind] ?? 0)),
    update({ dt, s: at, seconds, speed: sp, effort, ship, down, eye, ahead, aspect, calm, finished }) {
      now = seconds;
      calmNow = calm;
      view.eye.copy(eye);
      view.ahead.copy(ahead);
      s = at;
      speed = sp;
      clock += dt;
      rupture.rider.value = s;
      rupture.down.value.copy(down);
      field.visible = s >= fieldFrom - 700 && s <= fieldTo + 700;
      if (sp > 5) ref = ref ? ref + (sp - ref) * (1 - Math.exp(-dt / 45)) : sp;
      const hold = 1 - Math.exp(-dt / (clock - armedAt < 8 ? 0.6 : 5));
      heldSpeed = heldSpeed ? heldSpeed + (sp - heldSpeed) * hold : sp;
      heldEffort = heldEffort ? heldEffort + (effort - heldEffort) * hold : effort;
      shake *= Math.exp(-dt * 3);
      flash *= Math.exp(-dt * 4);
      for (const r of pieces) {
        if (r.state === 'done') continue;
        if (r.state === 'waiting') {
          const kind = r.p.kind;
          if (!finished && (kind === 'corsair' || kind === 'interceptor')) {
            const left = (r.p.at - AHEAD[kind]! - s) / ratio;
            const def = racers[kind].def;
            if (!preview && rivalApproach(left, speed / ratio)) {
              preview = r;
              cues.target(def.effort);
            }
            if (preview === r) {
              const name = kind === 'corsair' ? 'Corsair' : 'Interceptor';
              const distance = left > 0 ? ` in ${Math.ceil(left / 5) * 5} m` : '';
              cues.gauge(`${name}${distance} · ${Math.round(def.effort * 100)}% pace`);
            }
          }
          if (
            !finished &&
            s >= r.p.at - (AHEAD[r.p.kind] ?? 0) &&
            (!isRacer(r.p.kind) || clock - armedAt >= 10)
          )
            start(r);
          else continue;
        }
        run(r, dt, ship, effort, down);
      }
      const k = track.kindAt(s);
      if (k === 'gap' && gapEnd < s && !finished && sp > 25) {
        let e = s;
        while (track.kindAt(e) === 'gap') e += 8;
        gapEnd = e;
        const side = random() < 0.5 ? -1 : 1;
        const across = side * THREE.MathUtils.clamp(aspect * 10, 4, 15);
        const back = Math.max(20, 12 / aspect);
        cut(
          {
            seconds: Math.min(4.5, Math.max(1.6, (e - s) / sp + 0.6)),
            fov: 55,
            aim: (eye, look) => {
              track.at(s, G);
              eye
                .copy(ship)
                .addScaledVector(G.t, -back)
                .addScaledVector(G.side, across)
                .addScaledVector(G.u, 7);
              look.copy(ship).addScaledVector(G.t, 10);
            },
          },
          calm,
        );
      }
      for (const f of flying) {
        const d = shards[f.kind]!;
        if (f.age > 6) {
          if (f.age < 98) {
            f.age = 99;
            d.set(f.i, m.makeScale(0, 0, 0));
          }
          continue;
        }
        f.age += dt;
        f.v.addScaledVector(im.up, -38 * dt);
        f.p.addScaledVector(f.v, dt);
        f.q.multiply(q.setFromAxisAngle(w.copy(f.spin).normalize(), f.spin.length() * dt));
        d.set(f.i, m.compose(f.p, f.q, jit.setScalar(f.age > 5 ? f.size * (6 - f.age) : f.size)));
      }
      for (const d of shards) d.update();
      dust.update(dt);
      return { shake, flash };
    },
    reset(at) {
      s = at;
      armedAt = clock;
      shake = flash = 0;
      lastCut = -99;
      gapEnd = -1;
      ref = heldSpeed = heldEffort = 0;
      preview = null;
      rupture.reset();
      dust.reset();
      cues.gauge(null);
      cues.target(null);
      rock.visible = tail.visible = nucleus.visible = false;
      for (const x of Object.values(racers)) {
        x.body.visible = false;
        x.plume.set(v, 0, 0);
        x.wake.set(v, 0, 0);
      }
      for (const f of flying) f.age = 99;
      for (const g of [hit, ring, burn, head, coma]) g.set(v, 0, 0);
      for (const r of pieces)
        r.state = (r.p.kind === 'collapse' ? r.p.to : r.p.at) < at - 50 ? 'done' : 'waiting';
    },
  };
}

const Y_DOWN = new THREE.Vector3(0, -1, 0);
