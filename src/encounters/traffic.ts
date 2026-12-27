import { worldAudio } from '@arcady/sdk';
import { float, uniform, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { type Drawn, type PieceModel, type Shine, drawMany } from '../assets/models';
import { type Track, frame } from '../course/track';
import { quality } from '../rendering/quality';
import type { Rupture } from '../rendering/scenery/rupture';

export interface Traffic {
  group: THREE.Group;
  update(o: {
    dt: number;
    s: number;
    speed: number;
    lane: number;
    eye: THREE.Vector3;
    busy: boolean;
    finished: boolean;
  }): boolean;
  river(s: number, count: number): void;
  reset(): void;
}

export function createTraffic(o: {
  track: Track;
  rupture: Rupture;
  random: (stream: string) => () => number;
  shine: Shine;
  hauler: PieceModel;
  dart: PieceModel;
}): Traffic {
  const { track, rupture } = o;
  const random = o.random('traffic');
  const group = new THREE.Group();
  const few = quality.level !== 'full' || quality.tier === 'low';
  const HAUL = few ? 5 : 9,
    DARTS = few ? 40 : 72;
  const H = drawMany(o.hauler, HAUL, o.shine, group),
    D = drawMany(o.dart, DARTS, o.shine, group);
  const haulBack = o.hauler.size.z / 2,
    haulWide = o.hauler.size.x * 0.28,
    dartBack = o.dart.size.z / 2;
  const CARGO = ['#d8572a', '#1f8f9e', '#e8e2d0', '#b8233a', '#2a62c9', '#e0a82e'],
    DARTHUE = ['#ff3f8f', '#19f0b0', '#ffb21f', '#7f5cff', '#1f9dff'];
  const c = new THREE.Color();
  const STREAKS = HAUL * 2 + DARTS,
    streakMat = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
  const streakU = uniform(1);
  streakMat.colorNode = vec3(1.0, 0.72, 0.45).mul(2.2);
  streakMat.opacityNode = float(0.55).mul(streakU);
  const streak = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.55, 0.55, 1).translate(0, 0, -0.5),
    streakMat,
    STREAKS,
  );
  streak.frustumCulled = false;
  group.add(streak);
  for (let i = 0; i < STREAKS; i++) streak.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
  const audio = worldAudio(),
    noise = audio.ctx.createBuffer(1, audio.ctx.sampleRate * 2, audio.ctx.sampleRate);
  {
    const d = noise.getChannelData(0),
      r = o.random('hiss');
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  }
  const whoosh = (volume: number, pan: number, seconds: number) => {
    const a = audio.ctx,
      now = a.currentTime,
      src = a.createBufferSource(),
      band = a.createBiquadFilter(),
      gain = a.createGain(),
      panner = a.createStereoPanner();
    src.buffer = noise;
    band.type = 'bandpass';
    band.Q.value = 1.3;
    band.frequency.setValueAtTime(260, now);
    band.frequency.exponentialRampToValueAtTime(2400, now + seconds * 0.45);
    band.frequency.exponentialRampToValueAtTime(320, now + seconds);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), now + seconds * 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    panner.pan.setValueAtTime(-pan, now);
    panner.pan.linearRampToValueAtTime(pan, now + seconds);
    src.connect(band).connect(gain).connect(panner).connect(audio.bed);
    src.start(now, random() * 1.2, seconds + 0.05);
  };
  interface Haul {
    on: boolean;
    s: number;
    v: number;
    lane: number;
    passed: boolean;
  }
  const hauls: Haul[] = Array.from({ length: HAUL }, () => ({
    on: false,
    s: 0,
    v: 0,
    lane: 0,
    passed: false,
  }));
  interface Dart {
    at: number;
    h: number;
    across: number;
    turn: number;
  }
  interface Convoy {
    on: boolean;
    s: number;
    x: number;
    k: number;
    dir: number;
    darts: Array<
      Dart & {
        i: number;
      }
    >;
    heard: boolean;
    tilt: number;
  }
  const convoys: Convoy[] = [];
  const free: number[] = Array.from({ length: DARTS }, (_, i) => DARTS - 1 - i);
  const release = (i: number) => {
    free.push(i);
    free.sort((x, y) => y - x);
  };
  let nextHaul = 2,
    nextConvoy = 14,
    s = 0,
    ref = 0;
  const F = frame(),
    v = new THREE.Vector3(),
    m = new THREE.Matrix4(),
    dir = new THREE.Vector3(),
    up = new THREE.Vector3(),
    side = new THREE.Vector3(),
    q = new THREE.Quaternion();
  const hide = (
    mesh:
      | {
          setMatrixAt(i: number, m: THREE.Matrix4): void;
        }
      | Drawn,
    i: number,
  ) => ('set' in mesh ? mesh.set(i, m.makeScale(0, 0, 0)) : mesh.setMatrixAt(i, m.makeScale(0, 0, 0)));
  const putStreak = (i: number, at: THREE.Vector3, back: THREE.Vector3, long: number, thick: number) => {
    q.setFromUnitVectors(Z, back.clone().negate());
    streak.setMatrixAt(i, m.compose(at, q, v.set(thick, thick, long)));
  };
  const convoy = (
    at: number,
    n: number,
    k: number,
    lead: number,
    h: [number, number],
    both: boolean,
    spacing: number,
  ) => {
    const darts: Convoy['darts'] = [];
    const d = random() < 0.5 ? -1 : 1,
      tilt = (random() - 0.5) * 0.5;
    for (let j = 0; j < n && free.length; j++) {
      const i = free.pop()!;
      const back = both && j % 2 ? -1 : 1;
      darts.push({
        i,
        at: -j * spacing * (0.7 + random() * 0.6) - (both && j % 2 ? 60 : 0),
        h: h[0] + random() * (h[1] - h[0]),
        across: (random() - 0.5) * (n > 8 ? 160 : 24),
        turn: back,
      });
      D.hue(i, c.set(DARTHUE[Math.floor(random() * DARTHUE.length)]!));
    }
    convoys.push({ on: true, s: at, x: -k * (at - lead - s), k, dir: d, darts, heard: false, tilt });
  };
  const roomy = (at: number) => {
    for (let x = at - 200; x < at + 200; x += 20) {
      const k = track.kindAt(x);
      if (k === 'tunnel' || k === 'spindle' || k === 'gap') return false;
    }
    return true;
  };
  return {
    group,
    river(at, n) {
      convoy(at, Math.ceil(n / 2), 1.1, 260, [16, 70], false, 22);
      convoy(at + 120, Math.floor(n / 2), 1.1, 300, [12, 64], false, 22);
      convoys[convoys.length - 1]!.dir = -convoys[convoys.length - 2]!.dir;
    },
    update({ dt, s: at, speed: sp, lane, eye, busy, finished }) {
      s = at;
      if (sp > 5) ref = ref ? ref + (sp - ref) * (1 - Math.exp(-dt / 20)) : sp;
      let close = false;
      nextHaul -= dt;
      if (nextHaul <= 0 && !finished && sp > 20) {
        nextHaul = 4 + random() * 7;
        const h = hauls.find((x) => !x.on);
        const ahead = s + 450 + random() * 300;
        if (h && track.kindAt(ahead) !== 'gap')
          Object.assign(h, {
            on: true,
            s: ahead,
            v: Math.max(14, ref * (0.3 + random() * 0.15)),
            lane: (random() < 0.5 ? -1 : 1) * (11.4 + random() * 1.2),
            passed: false,
          });
      }
      hauls.forEach((h, i) => {
        if (!h.on) {
          hide(H, i);
          hide(streak, i * 2);
          hide(streak, i * 2 + 1);
          return;
        }
        h.s += h.v * dt;
        if (h.s < s - 160 || h.s > s + 3000) {
          h.on = false;
          return;
        }
        if (!h.passed && h.s < s) {
          h.passed = true;
          const gap = Math.abs(h.lane - lane);
          if (gap < 11) {
            close = gap < 8.6;
            whoosh(0.5 + (11 - gap) * 0.1, Math.sign(h.lane) * 0.8, 0.9);
          }
        }
        track.at(h.s, F);
        const lift = 2.4 + rupture.lift(h.s);
        v.copy(F.p).addScaledVector(F.side, h.lane).addScaledVector(F.u, lift);
        H.set(i, m.makeBasis(F.side, F.u, F.t).setPosition(v));
        for (const [k, x] of [
          [0, -haulWide],
          [1, haulWide],
        ] as const)
          putStreak(
            i * 2 + k,
            v.clone().addScaledVector(F.side, x).addScaledVector(F.t, -haulBack),
            F.t.clone().negate(),
            4 + h.v * 0.12,
            1.4,
          );
        H.hue(i, c.set(CARGO[i % CARGO.length]!));
      });
      nextConvoy -= dt;
      if (nextConvoy <= 0 && !finished && !busy && sp > 25) {
        const at2 = s + 1300;
        if (roomy(at2)) {
          nextConvoy = 16 + random() * 18;
          convoy(
            at2,
            3 + Math.floor(random() * 4),
            1.25,
            random() < 0.5 ? 40 : 220,
            random() < 0.5 ? [8, 14] : [18, 34],
            false,
            13,
          );
        } else nextConvoy = 2;
      }
      let used = HAUL * 2;
      for (const cv of convoys) {
        if (!cv.on) continue;
        cv.x += Math.max(cv.k * sp, 40) * dt;
        track.at(cv.s, F);
        dir
          .copy(F.side)
          .multiplyScalar(cv.dir)
          .addScaledVector(F.t, cv.tilt * 0.3)
          .normalize();
        up.copy(F.u);
        side.crossVectors(up, dir).normalize();
        let alive = false;
        for (const d of cv.darts) {
          const x = (cv.x + d.at) * d.turn;
          if (Math.abs(x) > 900 && cv.x + d.at > 0) {
            hide(D, d.i);
            continue;
          }
          alive = true;
          const fwd = v.copy(dir).multiplyScalar(d.turn);
          const p = F.p
            .clone()
            .addScaledVector(dir, x)
            .addScaledVector(up, d.h + rupture.lift(cv.s))
            .addScaledVector(F.t, d.across);
          const ahead = fwd.clone(),
            left = new THREE.Vector3().crossVectors(up, ahead).normalize();
          D.set(d.i, m.makeBasis(left, up, ahead).setPosition(p));
          if (used < STREAKS)
            putStreak(
              used++,
              p.clone().addScaledVector(ahead, -dartBack),
              ahead.clone().negate(),
              8 + cv.k * sp * 0.1,
              1,
            );
          if (!cv.heard && p.distanceTo(eye) < 60) {
            cv.heard = true;
            whoosh(0.9, cv.dir * 0.9, 1.1);
          }
        }
        if (!alive && cv.x > 0) {
          cv.on = false;
          for (const d of cv.darts) {
            hide(D, d.i);
            release(d.i);
          }
        }
      }
      for (let i = convoys.length - 1; i >= 0; i--) if (!convoys[i]!.on) convoys.splice(i, 1);
      for (let i = used; i < STREAKS; i++) hide(streak, i);
      H.update();
      D.update();
      streak.instanceMatrix.needsUpdate = true;
      return close;
    },
    reset() {
      for (const h of hauls) h.on = false;
      for (const cv of convoys)
        for (const d of cv.darts) {
          hide(D, d.i);
          release(d.i);
        }
      convoys.length = 0;
      nextHaul = 4;
      nextConvoy = 14;
      ref = 0;
      for (let i = 0; i < HAUL; i++) hide(H, i);
      for (let i = 0; i < STREAKS; i++) hide(streak, i);
      H.update();
      D.update();
      streak.instanceMatrix.needsUpdate = true;
    },
  };
}

const Z = new THREE.Vector3(0, 0, 1);
