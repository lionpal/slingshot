import { worldAudio } from '@arcady/sdk';
import * as THREE from 'three/webgpu';
import { type PieceModel, type Shine } from '../../assets/models';
import type { Plan } from '../../course/plan';
import { type Track, frame } from '../../course/track';
import { type Sparks, sparks } from '../../rendering/fx';
import { quality } from '../../rendering/quality';
import type { Shot } from '../director';
import { createBeam } from './beam';
import { createBolts } from './bolts';
import { type Ship, buildFleetModels, SIDE } from './fleet-models';
import { createWreck } from './wreck';

export interface BattleModels {
  dreadnought: PieceModel;
  cruiser: PieceModel;
  fighter: PieceModel;
  gunship: PieceModel;
}

export interface Battle {
  group: THREE.Group;
  lights: THREE.Group;
  update(o: { dt: number; s: number; speed: number; eye: THREE.Vector3; finished: boolean }): void;
  reset(s: number): void;
  slow(): number;
}

const BLUE = new THREE.Color('#3fb2ff'),
  RED = new THREE.Color('#ff3c4c');
export function createBattle(o: {
  track: Track;
  plan: Plan;
  random: (stream: string) => () => number;
  shine: Shine;
  models: BattleModels;
  sound(name: string, volume: number): void;
  say(group: string): void;
  cut(shot: Shot): void;
  moment(kind: string, label: string, score: number, before: number, after: number): void;
  ship(): THREE.Vector3;
}): Battle {
  const { track } = o;
  const random = o.random('battle');
  const group = new THREE.Group();
  const low = quality.level !== 'full' || quality.tier === 'low';
  const BOLTS = low ? 140 : 360;
  const F = frame(),
    at = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    qWant = new THREE.Quaternion(),
    basis = new THREE.Matrix4();
  let started = false;
  const toWorld = (local: THREE.Vector3, out: THREE.Vector3) => out.copy(local).applyQuaternion(q).add(at);
  const dirToWorld = (local: THREE.Vector3, out: THREE.Vector3) => out.copy(local).applyQuaternion(q);

  const { ships, capital, LONG, scaleOf, drawn, guns } = buildFleetModels(o, group, random, BLUE, RED);
  const { fireBolt, bolts, boltMesh } = createBolts(group, BOLTS, BLUE, RED);
  const fire: Sparks = sparks(low ? 300 : 700),
    blaze: Sparks = sparks(low ? 70 : 160),
    smoke: Sparks = sparks(low ? 60 : 140, true);
  group.add(fire.sprite, blaze.sprite, smoke.sprite);
  const soot = [new THREE.Color('#1c120e'), new THREE.Color('#3a2418'), new THREE.Color('#0f0b0c')];
  const flame = [new THREE.Color('#ffb24a'), new THREE.Color('#ff6a2a'), new THREE.Color('#fff2c0')];
  const w = new THREE.Vector3(),
    w2 = new THREE.Vector3(),
    w3 = new THREE.Vector3(),
    carry = new THREE.Vector3();
  const burst = (local: THREE.Vector3, big: number, eye: THREE.Vector3) =>
    burstAt(toWorld(local, w), big, eye);
  const burstAt = (where: THREE.Vector3, big: number, eye: THREE.Vector3) => {
    w.copy(where);
    const n = Math.round(6 + big * 26);
    for (let k = 0; k < n; k++) {
      w2.set(random() - 0.5, random() - 0.5, random() - 0.5)
        .normalize()
        .multiplyScalar((20 + random() * 60) * big)
        .add(carry);
      fire.emit(
        w,
        w2,
        0.5 + random() * 0.9 * big,
        (4 + random() * 9) * big,
        flame[Math.floor(random() * 3)]!,
      );
    }
    fire.emit(w, carry, 0.35, 30 * big, flame[2]!);
    const near = w.distanceTo(eye);
    if (near < 900 * big)
      o.sound('blast', Math.min(0.7, 0.25 + 0.45 * (1 - near / (900 * big))) * Math.min(1, big));
  };
  const audio = worldAudio();
  let lastZip = 0;
  const zip = (pan: number, volume: number) => {
    const a = audio.ctx,
      now = a.currentTime;
    if (now - lastZip < 0.07) return;
    lastZip = now;
    const osc = a.createOscillator(),
      gain = a.createGain(),
      panner = a.createStereoPanner();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1800 + random() * 600, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    panner.pan.value = THREE.MathUtils.clamp(pan, -1, 1);
    osc.connect(gain).connect(panner).connect(audio.bed);
    osc.start(now);
    osc.stop(now + 0.22);
  };
  const enemies = (s: Ship) => ships.filter((x) => x.team !== s.team && x.down <= 0 && x.warp <= 0.3);
  const pick = (s: Ship, want: (x: Ship) => boolean) => {
    const list = enemies(s).filter(want);
    return list.length ? list[Math.floor(random() * list.length)]! : null;
  };
  const near = (s: Ship) => {
    let best: Ship | null = null,
      d = Infinity;
    for (const x of ships)
      if (x.team !== s.team && x.down <= 0 && !capital(x)) {
        const k = x.p.distanceToSquared(s.p);
        if (k < d) {
          d = k;
          best = x;
        }
      }
    return best;
  };
  const shooter = ships.find((x) => x.kind === 'dread' && x.team === 0)!,
    target = ships.find((x) => x.kind === 'dread' && x.team === 1)!;
  const gun = o.plan.pieces.find((p) => p.kind === 'main-gun');

  const { slices, wreck, WRECK } = createWreck(o, group, RED);
  const { lights, muzzle, strike, gunLight, core, sheath, halo, hitLight } = createBeam(group, BLUE);
  group.add(muzzle.sprite, strike.sprite);
  const mainGun = {
    state: 'waiting' as 'waiting' | 'charging' | 'firing' | 'wreck' | 'done',
    t: 0,
    base: new THREE.Matrix4(),
    said: false,
    side: 1,
    missed: false,
    burned: false,
    cut: false,
    hit: -1,
  };
  let gapFrom = gun ? gun.at : 0;
  if (gun) {
    for (let x = gun.at; x < gun.at + 4000; x += 8)
      if (track.kindAt(x) === 'gap') {
        gapFrom = x;
        break;
      }
  }
  let gapTo = gapFrom;
  while (gun && track.kindAt(gapTo) === 'gap' && gapTo < gapFrom + 2000) gapTo += 8;
  if (gapTo - gapFrom < 100) gapTo = gapFrom + 300;
  const RAMP = 900,
    BEAM_MAX = 4.5;
  const pinned = [
    { x: shooter, p: new THREE.Vector3(), q: new THREE.Quaternion() },
    { x: target, p: new THREE.Vector3(), q: new THREE.Quaternion() },
  ];
  const G = frame(),
    G2 = frame(),
    qInv = new THREE.Quaternion(),
    wreckAt = new THREE.Matrix4();
  let lastRoad = 0;
  const MISS_AT = 0.5,
    MISS = 7;
  const BEAM_SPEED = 1200,
    BREAK_AFTER = 0.6;
  const REACH = 500,
    PAST = 250;
  const missAt = new THREE.Vector3(),
    muzzleW = new THREE.Vector3(),
    hitW = new THREE.Vector3();
  const c1 = new THREE.Vector3(),
    c2 = new THREE.Vector3(),
    c3 = new THREE.Vector3(),
    head = new THREE.Vector3();
  const ranNow = () => {
    const long = muzzleW.distanceTo(hitW);
    return mainGun.state === 'charging'
      ? 0
      : mainGun.state === 'firing' && mainGun.hit < 0
        ? Math.min(long, mainGun.t * BEAM_SPEED)
        : long;
  };
  const pin = () => {
    mainGun.side = 1;
    const [sh, tg] = pinned as [(typeof pinned)[0], (typeof pinned)[0]];
    track.at(gapFrom + MISS_AT * (gapTo - gapFrom), G);
    missAt.copy(G.p).addScaledVector(G.u, MISS);
    track.at(gapTo, G);
    tg.p
      .copy(G.p)
      .addScaledVector(G.side, -mainGun.side * 260)
      .addScaledVector(G.u, 70)
      .addScaledVector(G.t, PAST);
    tg.q.setFromRotationMatrix(basis.makeBasis(G.side, G.u, G.t));
    const hit = w.copy(tg.p).addScaledVector(G.t, -LONG.dread * 0.05);
    hitW.copy(hit);
    const d = w2.subVectors(missAt, hit).normalize();
    sh.p.copy(missAt).addScaledVector(d, REACH);
    muzzleW.copy(sh.p);
    d.negate();
    sh.p.addScaledVector(d, -LONG.dread * 0.5);
    const x = w3.crossVectors(G.u, d).normalize(),
      y = new THREE.Vector3().crossVectors(d, x);
    sh.q.setFromRotationMatrix(basis.makeBasis(x, y, d));
  };
  const holdPinned = () => {
    qInv.copy(q).invert();
    for (const pn of pinned) {
      if (pn.x.down > 0) continue;
      toLocal(pn.p, pn.x.p);
      pn.x.home.copy(pn.x.p);
      pn.x.heading.copy(qInv).multiply(pn.q);
      place(pn.x);
    }
  };
  const qInv2 = new THREE.Quaternion();
  const toLocal = (world: THREE.Vector3, out: THREE.Vector3) =>
    out.copy(world).sub(at).applyQuaternion(qInv2.copy(q).invert());
  const prow = new THREE.Vector3(),
    hitAt = new THREE.Vector3();
  let booms = 0;
  const fireball = (where: THREE.Vector3, size: number) => {
    const pool = size >= 120 ? blaze : fire;
    pool.emit(where, carry, 0.4 + random() * 0.3, size * 0.55, flame[2]!);
    pool.emit(where, carry, 0.7 + random() * 0.5, size * 1.2, flame[1]!);
    for (let k = 0; k < 4; k++)
      pool.emit(
        where,
        w2
          .set(random() - 0.5, random() - 0.5, random() - 0.5)
          .multiplyScalar(size * 0.6)
          .add(carry),
        1 + random() * 1.2,
        size * (0.5 + random() * 0.5),
        flame[Math.floor(random() * 2)]!,
      );
    if (size > 120)
      for (let k = 0; k < 3; k++)
        smoke.emit(
          w3
            .copy(where)
            .add(w2.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(size * 0.4)),
          w2.multiplyScalar(0.5).add(carry),
          2.5 + random() * 2.5,
          size * (0.9 + random() * 0.5),
          soot[Math.floor(random() * 3)]!,
        );
  };
  const prowOf = (out: THREE.Vector3) =>
    out
      .set(0, 0, LONG.dread * 0.5)
      .applyQuaternion(shooter.heading)
      .add(shooter.p);
  const m = new THREE.Matrix4(),
    sc = new THREE.Vector3(),
    qq = new THREE.Quaternion(),
    look = new THREE.Matrix4(),
    up = new THREE.Vector3(),
    fwd = new THREE.Vector3(),
    Y = new THREE.Vector3(0, 1, 0),
    ZERO = new THREE.Vector3();
  let lastRun = 0,
    clock = 0;
  const place = (s: Ship) => {
    const k = scaleOf(s.kind),
      stretch = 1 + 40 * s.warp * s.warp;
    toWorld(s.p, w);
    qq.copy(q).multiply(s.heading);
    drawn[s.kind].set(s.i, m.compose(w, qq, sc.set(k, k, k * stretch)));
  };
  const hide = (s: Ship) => drawn[s.kind].set(s.i, m.makeScale(0, 0, 0));
  const gunAt = (s: Ship, out: THREE.Vector3) => {
    const list = guns[s.kind];
    const g = list.length ? list[Math.floor(random() * list.length)]! : ZERO;
    return out.copy(g).multiplyScalar(scaleOf(s.kind)).applyQuaternion(s.heading).add(s.p);
  };

  function updateShips(dt: number, sp: number, eye: THREE.Vector3, finished: boolean) {
    for (const s of ships) {
      s.warp = Math.max(0, s.warp - dt * 2.2);
      if (s.down > 0) {
        s.down -= dt;
        if (s.down <= 0) {
          if (capital(s)) {
            s.p.copy(s.home).setZ(4200 + random() * 1500);
            s.warp = 1;
            s.hp = 1;
            burst(s.p, 1.4, eye);
          } else {
            const home = ships.find((x) => x.team === s.team && x.kind === 'dread')!;
            s.p.copy(home.p).add(w3.set(-SIDE[s.team] * 60, -40, 0));
            s.v.set(-SIDE[s.team] * 120, 0, 60);
            s.hp = 1;
          }
        } else {
          hide(s);
          continue;
        }
      }
      if (capital(s)) {
        s.p.z -= sp * s.drift * dt;
        s.p.x = s.home.x + Math.sin(clock * 0.05 + s.i) * 60;
        s.p.y = s.home.y + Math.sin(clock * 0.07 + s.i * 2) * 30;
        if (s.p.z < -2600) {
          s.p.z = 4600 + random() * 1800;
          s.warp = 1;
        }
        s.heading.setFromAxisAngle(
          Y,
          -SIDE[s.team] * (Math.PI / 2) + SIDE[s.team] * (0.2 + 0.1 * Math.sin(s.i * 3.1)),
        );
        s.fire -= dt;
        if (s.fire <= 0 && !finished && s.warp < 0.2) {
          s.fire = (s.kind === 'dread' ? 0.25 : 0.6) + random() * 0.9;
          const t = pick(s, (x) => capital(x) || random() < 0.3);
          if (t) {
            const to = w3
              .copy(t.p)
              .add(
                w2.set(
                  (random() - 0.5) * t.size * 0.1,
                  (random() - 0.5) * t.size * 0.04,
                  (random() - 0.5) * t.size * 0.6,
                ),
              );
            const missed = random() < 0.35;
            if (missed)
              to.add(w2.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(t.size * 0.8));
            fireBolt(
              gunAt(s, w).clone(),
              to.clone(),
              s.team,
              2200,
              s.kind === 'dread' ? 280 : 180,
              s.kind === 'dread' ? 15 : 10,
              missed ? null : t,
            );
          }
        }
      } else {
        if (!s.target || s.target.down > 0 || random() < dt * 0.08)
          s.target = s.kind === 'gunship' ? pick(s, capital) : near(s);
        const t = s.target;
        const fast = s.kind === 'fighter' ? 230 : 150,
          turn = s.kind === 'fighter' ? 1.6 : 0.8;
        const want = w.set(0, 0, 0);
        if (s.goal) {
          want.subVectors(s.goal, s.p);
          if (want.length() < 80) s.goal = null;
        } else if (t) want.copy(t.p).addScaledVector(t.v, 0.6).sub(s.p);
        if (Math.abs(s.p.x) > 2600) want.x -= Math.sign(s.p.x) * 3000;
        if (s.p.z < -400 || s.p.z > 3600) want.z += (1500 - s.p.z) * 2;
        if (s.p.y < 40) want.y += 800;
        if (s.p.y > 1100) want.y -= 800;
        want.normalize().multiplyScalar(fast);
        fwd.copy(s.v);
        s.v.lerp(want, 1 - Math.exp(-dt * turn));
        if (s.v.lengthSq() < 1) s.v.set(0, 0, fast);
        s.bank +=
          (THREE.MathUtils.clamp(fwd.cross(s.v).y * -0.0006, -1.2, 1.2) - s.bank) * (1 - Math.exp(-dt * 4));
        s.p.addScaledVector(s.v, dt);
        up.copy(Y).applyAxisAngle(w2.copy(s.v).normalize(), s.bank);
        look.lookAt(ZERO, w2.copy(s.v).negate(), up);
        s.heading.setFromRotationMatrix(look);
        s.fire -= dt;
        if (t && s.fire <= 0 && !finished) {
          const to = w3.subVectors(t.p, s.p),
            d = to.length();
          if (
            d < (s.kind === 'gunship' ? 1600 : 700) &&
            to.normalize().dot(w2.copy(s.v).normalize()) > 0.93
          ) {
            s.fire = s.kind === 'fighter' ? 0.18 + random() * 0.25 : 0.5 + random() * 0.5;
            const hits = random() < (capital(t) ? 0.7 : 0.22);
            const aim = w3.copy(t.p).addScaledVector(t.v, d / 1400);
            if (!hits)
              aim.add(
                w2
                  .set(random() - 0.5, random() - 0.5, random() - 0.5)
                  .multiplyScalar(capital(t) ? t.size * 0.6 : 30),
              );
            fireBolt(
              gunAt(s, w).clone(),
              aim.clone(),
              s.team,
              1400,
              s.kind === 'fighter' ? 40 : 70,
              s.kind === 'fighter' ? 2.4 : 4,
              hits ? t : null,
            );
            toWorld(s.p, w);
            const close = w.distanceTo(eye);
            if (close < 260)
              zip(
                dirToWorld(w2.set(SIDE[s.team], 0, 0), w3).dot(F.side) * 0.8,
                0.05 + 0.12 * (1 - close / 260),
              );
          }
        }
      }
      place(s);
    }
  }

  function updateMainGun(dt: number, road: number, sp: number, eye: THREE.Vector3, finished: boolean) {
    if (gun && mainGun.state !== 'done') {
      if (mainGun.state === 'waiting' && !finished && road >= gapFrom - RAMP) {
        mainGun.state = 'charging';
        mainGun.t = 0;
        pin();
        for (const x of [shooter, target]) {
          x.down = 0;
          x.hp = 1;
          x.warp = 1;
        }
        o.say('main-gun');
      }
      if (mainGun.state !== 'waiting') mainGun.t += dt;
      if (mainGun.state === 'charging' || mainGun.state === 'firing' || mainGun.state === 'wreck')
        holdPinned();
      if (mainGun.state === 'charging') {
        const k = THREE.MathUtils.clamp((road - (gapFrom - RAMP)) / RAMP, 0, 1);
        toWorld(prowOf(prow), w3);
        muzzle.set(w3, 30 + 110 * k * k, 0.4 + 0.6 * k);
        gunLight.position
          .copy(w3)
          .addScaledVector(dirToWorld(w2.set(0, 0, 1).applyQuaternion(shooter.heading), w2), 60);
        gunLight.intensity = 700 * k * k;
        for (let i = 0; i < 1 + k * 5; i++) {
          w2.set(random() - 0.5, random() - 0.5, random() - 0.5)
            .normalize()
            .multiplyScalar(180 + random() * 220);
          fire.emit(w.copy(w3).add(w2), w2.multiplyScalar(-1.6).add(carry), 0.6, 6 + random() * 10, BLUE);
        }
        if (!mainGun.cut && road >= gapFrom) {
          mainGun.cut = true;
          o.cut({
            seconds: Math.min(6, Math.max(1.8, (gapTo - road) / Math.max(sp, 20))) + 0.4,
            fov: 70,
            hold: true,
            aim: (eye, look) => {
              track.at(lastRoad, G2);
              const ship = c1.copy(o.ship()),
                k = THREE.MathUtils.clamp((lastRoad - gapFrom) / (gapTo - gapFrom), 0, 1);
              const back = k < MISS_AT ? -35 * (1 - k / MISS_AT) : (35 * (k - MISS_AT)) / (1 - MISS_AT);
              eye
                .copy(ship)
                .addScaledVector(G2.side, -mainGun.side * 12)
                .addScaledVector(G2.u, -12 + 16 * THREE.MathUtils.smoothstep(k, 0.72, 0.9))
                .addScaledVector(G2.t, -back);
              const toShip = c2.subVectors(ship, eye).normalize();
              const from = c3.subVectors(muzzleW, eye).normalize().add(toShip).normalize();
              const to = c1.subVectors(hitW, eye).normalize().add(toShip).normalize();
              look
                .copy(eye)
                .addScaledVector(
                  from.lerp(to, THREE.MathUtils.smoothstep(ranNow(), REACH - 20, REACH + 300)).normalize(),
                  100,
                );
            },
            up: (out) => {
              out.copy(G2.u);
            },
          });
        }
        const missRoad = gapFrom + MISS_AT * (gapTo - gapFrom);
        if (
          road >=
          Math.max(gapFrom + 0.3 * (gapTo - gapFrom), missRoad - (Math.max(sp, 20) * REACH) / BEAM_SPEED)
        ) {
          mainGun.state = 'firing';
          mainGun.t = 0;
          mainGun.hit = -1;
          o.sound('blast', 1);
        }
      }
      if (mainGun.state === 'firing' || (mainGun.state === 'wreck' && mainGun.t < 0.4)) {
        const k = mainGun.state === 'firing' ? Math.min(1, mainGun.t * 8) : Math.max(0, 1 - mainGun.t / 0.4);
        toWorld(prowOf(prow), w3);
        hitAt.copy(target.p).add(w2.set(0, 0, -LONG.dread * 0.05).applyQuaternion(target.heading));
        toWorld(hitAt, w);
        const long = w3.distanceTo(w),
          d = w2.subVectors(w, w3).normalize();
        const reach = mainGun.state === 'firing' ? Math.min(long, Math.max(1, mainGun.t * BEAM_SPEED)) : long;
        if (mainGun.state === 'firing' && mainGun.hit < 0 && reach >= long) {
          mainGun.hit = mainGun.t;
          o.sound('blast', 0.8);
          fireball(w.clone(), 420);
        }
        const struck = mainGun.state === 'wreck' || mainGun.hit >= 0 ? 1 : 0;
        qq.setFromUnitVectors(Z, d);
        const pulse = 1 + 0.15 * Math.sin(clock * 60);
        core.matrix.compose(w3, qq, sc.set(2.5 * k * pulse, 2.5 * k * pulse, reach));
        sheath.matrix.compose(w3, qq, sc.set(6 * k, 6 * k, reach));
        halo.matrix.compose(w3, qq, sc.set(13 * k * pulse, 13 * k * pulse, reach));
        for (const b of [core, sheath, halo]) {
          b.matrixAutoUpdate = false;
          b.matrixWorldNeedsUpdate = true;
          b.visible = k > 0.01;
        }
        muzzle.set(w3, 150 * k, k);
        if (struck) strike.set(w, 300 * k, k);
        else {
          head.copy(w3).addScaledVector(d, reach);
          const near = THREE.MathUtils.smoothstep(head.distanceTo(eye), 25, 160);
          strike.set(head, 90 * near, near);
        }
        gunLight.position.copy(w3).addScaledVector(d, 60);
        gunLight.intensity = 1200 * k;
        hitLight.position.copy(w).addScaledVector(d, -80);
        hitLight.intensity = 1500 * k * struck;
        if (mainGun.state === 'firing' && !mainGun.missed && road >= gapFrom + MISS_AT * (gapTo - gapFrom)) {
          mainGun.missed = true;
          o.sound('blast', 0.6);
          o.moment('near-miss', 'Under the main gun', 6, 4, 3);
        }
        if (mainGun.state === 'firing' && mainGun.hit >= 0 && random() < dt * 16)
          fireball(
            w.clone().add(w2.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(140)),
            50 + random() * 90,
          );
        if (
          mainGun.state === 'firing' &&
          ((mainGun.hit >= 0 && mainGun.t - mainGun.hit > BREAK_AFTER) ||
            road >= gapTo ||
            mainGun.t > BEAM_MAX)
        ) {
          mainGun.state = 'wreck';
          mainGun.t = 0;
          qq.copy(q).multiply(target.heading);
          toWorld(target.p, w);
          const k2 = scaleOf('dread');
          mainGun.base.copy(m.compose(target.p, target.heading, sc.set(k2, k2, k2)));
          wreckAt.compose(at, q, sc.set(1, 1, 1)).multiply(mainGun.base);
          target.down = 40;
          for (const sl of slices) {
            sl.g.position.copy(sl.mid);
            sl.g.quaternion.identity();
            sl.v
              .copy(sl.mid)
              .setY(sl.mid.y + (random() - 0.3) * 40)
              .normalize()
              .multiplyScalar(90 + random() * 60)
              .add(w2.set((random() - 0.5) * 40, -20 - random() * 20, 0));
            sl.spin.set((random() - 0.5) * 0.35, (random() - 0.5) * 0.2, (random() - 0.5) * 0.45);
          }
          wreck.visible = true;
          for (let i = 0; i < 6; i++)
            burst(
              w2
                .copy(target.p)
                .add(w3.set(0, 0, (i / 5 - 0.5) * LONG.dread * 0.9).applyQuaternion(target.heading)),
              5,
              eye,
            );
          toWorld(hitAt, w);
          fireball(w.clone(), 800);
          for (let i = 0; i < 5; i++) {
            toWorld(
              w2
                .copy(target.p)
                .add(w3.set(0, 0, (i / 4 - 0.5) * LONG.dread * 0.85).applyQuaternion(target.heading)),
              w,
            );
            fireball(w.clone(), 380 + random() * 260);
          }
          booms = 3.5;
          o.moment('main-gun', 'The flagship broke in two', 6, 3, 3);
        }
      }
      if (mainGun.state === 'wreck') {
        if (!mainGun.said && mainGun.t > 1.6) {
          mainGun.said = true;
          o.say('ship-down');
        }
        if (!mainGun.burned && mainGun.t > 3.2) {
          mainGun.burned = true;
          o.moment('ship-down', 'Flagship down', 6, 1, 3);
        }
        for (const sl of slices) {
          sl.g.position.addScaledVector(sl.v, dt);
          sl.v.multiplyScalar(Math.exp(-dt / 6));
          sl.g.rotateX(sl.spin.x * dt);
          sl.g.rotateY(sl.spin.y * dt);
          sl.g.rotateZ(sl.spin.z * dt);
        }
        wreck.matrix.copy(wreckAt);
        wreck.matrixWorldNeedsUpdate = true;
        if (mainGun.t >= 0.4) {
          gunLight.intensity = 0;
          hitLight.intensity = 1500 * THREE.MathUtils.clamp(booms / 3.5, 0, 1);
        }
        booms -= dt;
        if (booms > 0 && random() < dt * 12) {
          const sl = slices[Math.floor(random() * slices.length)]!;
          sl.g.getWorldPosition(w);
          fireball(
            w.add(w2.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(220)),
            300 + random() * 320,
          );
        }
        if (random() < dt * 14) {
          const sl = slices[Math.floor(random() * slices.length)]!;
          sl.g.getWorldPosition(w);
          burstAt(
            w.add(w2.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(160)),
            1.6 + random() * 2,
            eye,
          );
        }
        if (mainGun.t > WRECK) {
          mainGun.state = 'done';
          wreck.visible = false;
          hitLight.intensity = 0;
        }
      }
    }
  }

  function startFlyby(finished: boolean) {
    if (!finished && clock - lastRun > 9 + random() * 6) {
      lastRun = clock;
      const prey = ships.find((x) => x.kind === 'fighter' && x.down <= 0 && !x.goal && random() < 0.3);
      if (prey) {
        const from = SIDE[prey.team],
          height = 18 + random() * 30,
          ahead = -850 + random() * 400;
        prey.p.set(from * 900, height + 60, ahead + 200);
        prey.v.set(-from * 230, 0, 0);
        prey.goal = new THREE.Vector3(-from * 1400, height, ahead);
        const hunter = ships.find(
          (x) => x.kind === 'fighter' && x.team !== prey.team && x.down <= 0 && !x.goal,
        );
        if (hunter) {
          hunter.p.copy(prey.p).add(w.set(from * 160, 20, 30));
          hunter.v.copy(prey.v);
          hunter.target = prey;
          hunter.goal = null;
          hunter.fire = 0.3;
        }
      }
    }
  }

  function updateBolts(dt: number, eye: THREE.Vector3) {
    for (let i = 0; i < BOLTS; i++) {
      const b = bolts[i]!;
      if (!b.on) {
        boltMesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        continue;
      }
      b.left -= dt;
      if (b.left <= 0) {
        b.on = false;
        boltMesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        const t = b.hit;
        if (t && t.down <= 0) {
          const big = capital(t) ? 1 + random() * 0.9 : 0.45;
          burst(b.at, big, eye);
          if (capital(t)) fireball(toWorld(b.at, w3).clone(), 35 + random() * 60);
          t.hp -= capital(t) ? 0.02 : 0.45;
          if (t.hp <= 0 && mainGun.state === 'waiting' && (t === shooter || t === target)) t.hp = 0.2;
          if (t.hp <= 0) {
            burst(t.p, capital(t) ? 4 : 1.1, eye);
            const where = toWorld(t.p, w3).clone();
            if (capital(t))
              for (let i = 0; i < 5; i++)
                fireball(
                  w
                    .copy(where)
                    .add(w2.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(t.size * 0.5))
                    .clone(),
                  120 + random() * 200,
                );
            else fireball(where, 30 + random() * 25);
            t.down = capital(t) ? 5 : 3 + random() * 4;
          }
        }
        continue;
      }
      b.p.addScaledVector(b.d, b.v * dt);
      toWorld(b.p, w);
      dirToWorld(b.d, w2);
      qq.setFromUnitVectors(Z, w2);
      boltMesh.setMatrixAt(
        i,
        m.compose(w, qq, sc.set(b.thick, b.thick, Math.min(b.long, b.v * (b.left + 0.05)))),
      );
    }
    boltMesh.instanceMatrix.needsUpdate = true;
    if (boltMesh.instanceColor) boltMesh.instanceColor.needsUpdate = true;
  }

  return {
    group,
    lights,
    slow() {
      if (!mainGun.cut || mainGun.state === 'done' || lastRoad >= gapTo) return 1;
      const k = (lastRoad - gapFrom) / (gapTo - gapFrom);
      return (
        1 - 0.7 * THREE.MathUtils.smoothstep(k, 0.14, 0.27) * (1 - THREE.MathUtils.smoothstep(k, 0.8, 0.94))
      );
    },
    update({ dt, s: road, speed: sp, eye, finished }) {
      clock += dt;
      lastRoad = road;
      track.at(road + 1000, F);
      basis.makeBasis(F.side, F.u, F.t);
      qWant.setFromRotationMatrix(basis);
      if (!started) {
        started = true;
        q.copy(qWant);
        at.copy(F.p);
      }
      q.slerp(qWant, 1 - Math.exp(-dt / 7));
      at.lerp(F.p, 1 - Math.exp(-dt / 2.5));
      dirToWorld(fwd.set(0, 0, 1), carry).multiplyScalar(sp);
      updateShips(dt, sp, eye, finished);

      updateMainGun(dt, road, sp, eye, finished);

      startFlyby(finished);

      updateBolts(dt, eye);

      fire.update(dt);
      blaze.update(dt);
      smoke.update(dt);
      for (const d of Object.values(drawn)) d.update();
    },
    reset(road) {
      started = false;
      clock = 0;
      lastRun = 0;
      mainGun.state = gun && road > gapTo + 500 ? 'done' : 'waiting';
      mainGun.t = 0;
      mainGun.said = mainGun.missed = mainGun.burned = mainGun.cut = false;
      mainGun.hit = -1;
      wreck.visible = core.visible = sheath.visible = halo.visible = false;
      booms = 0;
      muzzle.set(w, 0, 0);
      strike.set(w, 0, 0);
      gunLight.intensity = hitLight.intensity = 0;
      for (const s of ships) {
        s.p.copy(s.home);
        s.v.set(0, 0, 0);
        s.down = 0;
        s.hp = 1;
        s.warp = 0;
        s.target = null;
        s.goal = null;
      }
      for (const b of bolts) b.on = false;
      fire.reset();
      blaze.reset();
      smoke.reset();
    },
  };
}

const Z = new THREE.Vector3(0, 0, 1);
