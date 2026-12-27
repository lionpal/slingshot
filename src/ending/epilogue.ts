import {
  attribute,
  cameraPosition,
  dot,
  instancedBufferAttribute,
  length,
  max,
  mod,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { Sound } from '../audio/sound';
import { quality } from '../rendering/quality';
import { createShip, type Paint } from '../ships/ship';
import { createNewSky, createOldSky, createRing, hex, NEW, type V3 } from './epilogue-sky';
import { createNewWorld, createToonShip } from './epilogue-toon';

export interface Epilogue {
  group: THREE.Group;
  readonly on: boolean;
  begin(): void;
  update(
    dt: number,
    o: {
      effort: number;
      moving: boolean;
    },
  ): {
    done: boolean;
    rush: number;
  };
  reset(): void;
}

const TL = { horizon: 11.5, inner: 16.5, flash: 21.6, dark: 22.0, cross: 24.6, ask: 29.0, done: 33.6 };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
const win = (t: number, a: number, b: number) => ease((t - a) / (b - a));
const lerp = THREE.MathUtils.lerp;
const CAPTIONS: Array<{
  from: number;
  to: number;
  title: string;
  style?: string;
}> = [
  { from: 11.9, to: 15.9, title: 'EVENT HORIZON' },
  { from: 16.9, to: 21.2, title: 'INNER HORIZON' },
  { from: 22.4, to: 24.45, title: 'THE RING' },
  { from: TL.ask, to: TL.done - 0.4, title: 'WHERE AM I?', style: 'new' },
];
const CSS = `
.epi-cap{position:fixed;left:0;right:0;top:15%;text-align:center;pointer-events:none;z-index:30;opacity:0;transform:translateY(10px) scale(.96);transition:opacity .5s ease,transform .5s ease;font-family:'Barlow Condensed','Arial Narrow',Impact,system-ui,sans-serif;font-style:italic;font-weight:900;text-transform:uppercase}
.epi-cap.on{opacity:1;transform:none}
.epi-cap b{display:block;font-size:clamp(30px,6.2vw,78px);line-height:1;letter-spacing:.07em;color:#eef5ff;text-shadow:0 0 22px #3d7dff,0 0 3px #fff}
.epi-cap.new b{font-size:clamp(44px,9.5vw,124px);letter-spacing:.03em;color:#ffd03c;-webkit-text-stroke:.07em #071a12;paint-order:stroke fill;text-shadow:.06em .06em 0 #071a12}
`;
function streaks(count: number, ink: boolean) {
  const BOX = new THREE.Vector3(90, 60, 420),
    seeds = new Float32Array(count * 3);
  let s = ink ? 991 : 313;
  for (let i = 0; i < seeds.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    seeds[i] = s / 4294967296;
  }
  const eye = uniform(new THREE.Vector3()),
    len = uniform(2),
    width = uniform(0.05),
    alpha = uniform(0);
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: ink ? THREE.NormalBlending : THREE.AdditiveBlending,
    fog: false,
  });
  const box = vec3(BOX.x, BOX.y, BOX.z);
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 3)) as unknown as V3;
  const centre = mod(seed.mul(box).sub(eye), box).sub(box.mul(0.5)).add(eye);
  mat.positionNode = positionLocal.mul(vec3(width, width, len)).add(centre);
  const far = length(positionWorld.sub(cameraPosition));
  mat.colorNode = ink ? hex(NEW.ink) : hex('#bcd6ff').mul(1.6);
  mat.opacityNode = smoothstep(3, 18, far)
    .mul(smoothstep(205, 120, far))
    .mul(alpha);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, -0.5), mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  return { mesh, eye, len, width, alpha };
}

export function createEpilogue(o: {
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGPURenderer;
  paint(): Paint;
  sound: Sound;
  say(group: string): void;
}): Epilogue {
  const cam = o.camera,
    low = quality.tier === 'low';
  const group = new THREE.Group();
  group.visible = false;
  let on = false,
    t = 0;
  void o.say;
  const sky = createOldSky(),
    fresh = createNewSky();
  sky.bake(o.renderer);
  group.add(sky.mesh, fresh.mesh);
  let colors = o.paint();
  const ship = createShip({ ...colors, mirror: sky.mirror });
  const hm = ship.skin.material;
  const lightDir = uniform(new THREE.Vector3(0.15, -0.55, 0.82).normalize()),
    lightCol = uniform(new THREE.Color('#ffb070')),
    lightOn = uniform(1);
  hm.emissiveNode = (hm.emissiveNode as V3).add(
    attribute('color', 'vec3')
      .mul(
        max(dot(normalize(normalWorld), lightDir), 0)
          .mul(0.8)
          .add(0.06),
      )
      .mul(lightCol)
      .mul(lightOn),
  );
  hm.needsUpdate = true;
  group.add(ship.group, ship.ribbon);
  const ring = createRing(fresh.time);
  const toon = createToonShip(colors);
  const there = createNewWorld();
  group.add(ring.group, toon.ship.group, there.group);
  const hot = streaks(low ? 110 : 240, false),
    inkLines = streaks(low ? 70 : 150, true);
  group.add(hot.mesh, inkLines.mesh);
  const veilCol = uniform(new THREE.Color()),
    veilA = uniform(0),
    veilGain = uniform(1);
  const veilMat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  veilMat.colorNode = (veilCol as unknown as V3).mul(veilGain);
  veilMat.opacityNode = veilA;
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), veilMat);
  veil.renderOrder = 999;
  veil.frustumCulled = false;
  group.add(veil);
  let caps: HTMLElement[] = [],
    style: HTMLStyleElement | null = null;
  const showCaptions = () => {
    style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    caps = CAPTIONS.map((c) => {
      const el = document.createElement('div');
      el.className = `epi-cap ${c.style ?? ''}`;
      el.innerHTML = `<b>${c.title}</b>`;
      document.body.appendChild(el);
      return el;
    });
  };
  const clearCaptions = () => {
    for (const el of caps) el.remove();
    caps = [];
    style?.remove();
    style = null;
  };
  const pos = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    m = new THREE.Matrix4(),
    e = new THREE.Euler(),
    one = new THREE.Vector3(1, 1, 1);
  const eye = new THREE.Vector3(),
    aim = new THREE.Vector3(),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    fwd = new THREE.Vector3();
  let drive = 0,
    born = -1,
    ringZ = 0,
    rang = new Set<string>(),
    spin = 0;
  const once = (key: string, f: () => void) => {
    if (!rang.has(key)) {
      rang.add(key);
      f();
    }
  };
  const swing = (fromAt: THREE.Vector3, toAt: THREE.Vector3, k: number, out: THREE.Vector3) => {
    const ra = fromAt.length(),
      rb = toAt.length();
    a.copy(fromAt).normalize();
    b.copy(toAt).normalize();
    const ang = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
    if (ang < 1e-3) return out.copy(fromAt).lerp(toAt, k);
    const s = Math.sin(ang),
      wa = Math.sin((1 - k) * ang) / s,
      wb = Math.sin(k * ang) / s;
    return out
      .copy(a)
      .multiplyScalar(wa)
      .addScaledVector(b, wb)
      .normalize()
      .multiplyScalar(lerp(ra, rb, k));
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const shot = { at: new THREE.Vector3(), to: new THREE.Vector3(), fov: 60, roll: 0 };
  function framing(time: number) {
    const s = shot;
    if (time < TL.horizon) {
      const A = V(2.2, 3.4, -13 - 2 * win(time, 0, 4)),
        B = V(-7, -1.8, 12.5 + time * 0.12),
        C = V(0.9, 1.6, -8.5);
      if (time < 3.9) {
        s.at.copy(A);
        s.to.set(0, 3.6, 40);
        s.fov = 60;
        s.roll = 0;
      } else if (time < 7.6) {
        swing(A, B, win(time, 3.9, 4.8), s.at);
        s.to.set(0, 3.6, 40).lerp(V(1.5, 1.4, -6), win(time, 3.9, 4.8));
        s.fov = lerp(60, 74, win(time, 3.9, 4.8));
        s.roll = 0;
      } else {
        swing(B, C, win(time, 7.6, 8.5), s.at);
        s.to.set(1.5, 1.4, -6).lerp(V(0, 0.4, 40), win(time, 7.6, 8.5));
        s.fov = lerp(74, 104, win(time, 8.2, 11.4));
        s.roll = 0.3 * win(time, 8.5, 11.4);
      }
    } else if (time < TL.inner) {
      const H0 = V(3.6, 1.5, 13),
        H1 = V(-3, 2.6, 11);
      const c = V(0.9, 1.6, -8.5);
      swing(c, H0, win(time, TL.horizon - 0.1, TL.horizon + 1.1), s.at);
      s.at.lerp(H1, win(time, TL.horizon + 1.1, TL.inner + 0.5) * 0.9);
      s.to.set(0, 0.4, 40).lerp(V(0, 0.3, 0), win(time, TL.horizon - 0.1, TL.horizon + 1.1));
      s.fov = lerp(104, 66, win(time, TL.horizon - 0.1, TL.horizon + 1.1));
      s.roll = lerp(0.3, 0, win(time, TL.horizon, TL.horizon + 1.1));
    } else if (time < TL.dark) {
      const k = win(time, TL.inner, TL.flash);
      s.at.copy(V(-3, 2.6, 11)).lerp(V(0.8, 1.1, 7), k);
      s.to.set(0, 0.3, 0);
      s.fov = lerp(66, 96, k);
      s.roll = 0.9 * k * k;
    } else if (born < 0) {
      s.at.set(1.6, 2.4, -12);
      s.to.set(0, 0.6, 60);
      s.fov = 70;
      s.roll = 0.05 * Math.sin(time * 1.3);
    } else {
      const n = time - born;
      const N1 = V(-5.5, 1.5, 15).lerp(V(-8.5, 2.8, 18.5), win(n, 0, 4)),
        N2 = V(6.5, 1.4, -12.5).add(V(Math.sin(n * 0.21) * 1.4, Math.sin(n * 0.13) * 0.5, 0));
      swing(N1, N2, win(n, 3.6, 5.2), s.at);
      s.to.set(0, 0.8, -2).lerp(V(-11, 6.5, 40), win(n, 3.6, 5.2));
      s.fov = lerp(56, 60, win(n, 3.6, 5.2));
      s.roll = -0.04 * Math.sin(n * 0.4);
    }
    return s;
  }

  function place(shipAt: THREE.Vector3) {
    const s = framing(t);
    if (cam.aspect < 1) {
      const tall = THREE.MathUtils.clamp((1 - cam.aspect) / 0.55, 0, 1);
      s.fov = Math.min(100, s.fov * (1 + 0.4 * tall));
      if (born >= 0) s.to.lerp(V(0, 0.8, 0), 0.7 * tall);
    }
    eye.copy(shipAt).add(s.at);
    aim.copy(shipAt).add(s.to);
    const shake =
      (t < TL.horizon ? 0.12 * win(t, 6, 11.4) : 0) +
      (t > TL.inner && t < TL.dark ? 0.08 * win(t, TL.inner, TL.flash) : 0);
    if (shake) eye.add(a.set(Math.sin(t * 61) * shake, Math.sin(t * 47 + 1) * shake, 0));
    cam.up.set(0, 1, 0);
    cam.position.copy(eye);
    cam.lookAt(aim);
    cam.rotateZ(s.roll);
    if (Math.abs(cam.fov - s.fov) > 0.01) {
      cam.fov = s.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    sky.mesh.position.copy(cam.position);
    fresh.mesh.position.copy(cam.position);
    veil.position.copy(cam.position).add(fwd.set(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(1));
    veil.quaternion.copy(cam.quaternion);
  }
  const beds = { wind: 0, rumble: 0, engine: 0, tunnel: 0, grid: 0 };
  function sounds(dt: number) {
    const k = clamp01(t / TL.horizon);
    if (t < TL.horizon)
      Object.assign(beds, {
        wind: 0.1 + 0.45 * k,
        rumble: 0.15 + 0.6 * k * k,
        engine: 0.22,
        tunnel: 0.35 * k * k * k,
      });
    else if (t < TL.inner) Object.assign(beds, { wind: 0, rumble: 0.02, engine: 0.02, tunnel: 0.07 });
    else if (t < TL.dark) {
      const ki = win(t, TL.inner, TL.flash);
      Object.assign(beds, { wind: 0.4 * ki, rumble: 0.75 * ki, engine: 0.05, tunnel: 0.5 * ki });
    } else if (born < 0) Object.assign(beds, { wind: 0.2, rumble: 0.35, engine: 0.35, tunnel: 0.45 });
    else Object.assign(beds, { wind: 0.05, rumble: 0, engine: 0.07, tunnel: 0 });
    o.sound.beds(beds, dt);
    if (t > 0.15) once('dive', () => o.sound.play('surface', 0.7));
    if (t > TL.flash - 0.1) once('flash', () => o.sound.play('gate', 0.9));
    if (t > TL.ask) once('ask', () => o.sound.play('call', 0.5));
  }

  function reset() {
    t = 0;
    born = -1;
    drive = 0;
    spin = 0;
    rang = new Set();
    pos.set(0, 0, 0);
    ship.reset();
    toon.ship.reset();
    sky.mesh.visible = true;
    fresh.mesh.visible = false;
    ring.group.visible = false;
    there.group.visible = false;
    ship.group.visible = ship.ribbon.visible = true;
    toon.ship.group.visible = false;
    hot.mesh.visible = true;
    inkLines.mesh.visible = false;
    sky.u.inside.value = 0;
    sky.u.outside.value = 1;
    sky.u.drag.value = 0;
    sky.u.ringAng.value = sky.u.ringW.value = Math.PI / 2;
    sky.u.swirl.value = 0;
    sky.u.spin.value = 0;
    veilA.value = 0;
  }
  reset();
  return {
    group,
    get on() {
      return on;
    },
    begin() {
      const next = o.paint();
      if (next.hull !== colors.hull || next.main !== colors.main || next.accent !== colors.accent) {
        colors = next;
        ship.paint(colors.main, colors.accent, colors.hull);
        toon.repaint(colors);
      }
      reset();
      on = true;
      group.visible = true;
      showCaptions();
    },
    update(dt, body) {
      t += dt;
      sky.u.time.value += dt;
      fresh.time.value += dt;
      drive +=
        ((body.moving ? THREE.MathUtils.smoothstep(body.effort, 0.3, 1.25) : 0) - drive) *
        (1 - Math.exp(-dt / 0.5));
      let rush = 0;
      if (born < 0) {
        let speed = 120,
          pitch = 0,
          roll = 0.05 * Math.sin(t * 1.3),
          driveShown = 0.5 + drive * 0.5;
        if (t < TL.horizon) {
          const k = t / TL.horizon;
          sky.place(1.02 + 7.98 * Math.pow(1 - k, 1.7));
          speed = lerp(70, 240, k * k);
          pitch = -0.3 * (1 - win(t, 0.3, 2.6));
          roll += -Math.PI * 2 * win(t, 0.5, 2.3);
          rush = 0.12 + 0.85 * k * k;
          lightDir.value.set(0.15, -0.55, 0.82).normalize();
          lightCol.value.set('#ffb070').lerp(new THREE.Color('#9fc4ff'), k);
          lightOn.value = 0.7 + 0.8 * k;
          sky.u.mirror.value = 1;
          sky.u.iris.value = 1;
          hot.alpha.value = 0.25 + 0.75 * k;
          hot.len.value = 2 + speed * 0.05;
        } else if (t < TL.dark) {
          sky.place(1.02);
          sky.u.inside.value = 1;
          if (t < TL.inner) {
            const cap = lerp(Math.PI, 0.55, win(t, TL.horizon, TL.inner - 0.3));
            sky.u.ringAng.value = sky.u.ringW.value = cap / 2;
            sky.u.swirl.value = 0;
            rush = 0.4 * (1 - win(t, TL.horizon, TL.horizon + 0.6));
            speed = 110;
            driveShown = 0.12;
            lightDir.value.set(0, 0.25, -1).normalize();
            lightCol.value.set('#a9c6ff');
            lightOn.value = 0.5;
            sky.u.mirror.value = 0.25;
            hot.alpha.value = 0.25 * (1 - win(t, TL.horizon, TL.horizon + 1.5));
          } else {
            const ki = win(t, TL.inner, TL.flash);
            sky.u.ringAng.value = lerp(0.275, 1.05, ki);
            sky.u.ringW.value = Math.max(0.004, 0.275 * Math.pow(1 - ki, 2.2));
            sky.u.swirl.value = 40 * ki * ki;
            spin += dt * (0.2 + 2.5 * ki * ki);
            sky.u.spin.value = spin;
            rush = 0.2 + 0.8 * ki;
            speed = 140;
            driveShown = 0.3 + 0.6 * ki;
            lightCol.value.set('#cfe0ff');
            lightOn.value = 0.5 + 2.5 * ki;
            sky.u.mirror.value = 0.3 + ki;
            hot.alpha.value = 0.6 * ki;
            hot.len.value = 2 + speed * 0.05;
          }
        } else {
          if (!ring.group.visible) {
            ring.group.visible = true;
            ringZ = pos.z + 150 * (TL.cross - t);
            ring.group.position.set(0, 0.6, ringZ);
            ring.group.rotation.set(0.12, -0.08, 0);
          }
          sky.u.outside.value = 0;
          sky.u.drag.value = win(t, TL.dark, TL.dark + 0.8);
          speed = 150;
          driveShown = 1;
          const near = clamp01(1 - (ringZ - pos.z) / 400);
          ring.glow.value = near * near;
          lightDir.value.set(0, 0.1, 1).normalize();
          lightCol.value.set('#c9b8ff');
          lightOn.value = 0.3 + 2.5 * near * near;
          sky.u.mirror.value = 0.12;
          rush = 0.5 + 0.4 * near;
          hot.alpha.value = 0.7;
          hot.len.value = 2 + speed * 0.05;
          once('ring', () => {});
        }
        fwd.set(0, Math.sin(-pitch), Math.cos(pitch));
        pos.addScaledVector(fwd, speed * dt);
        q.setFromEuler(e.set(pitch, 0, roll));
        ship.set(m.compose(pos, q, one), driveShown, dt, 1);
        place(pos);
        hot.eye.value.copy(cam.position);
        if (ring.group.visible && cam.position.z > ringZ) {
          born = t;
          o.sound.play('blast', 1);
          ring.group.visible = false;
          sky.mesh.visible = false;
          ship.group.visible = ship.ribbon.visible = false;
          hot.mesh.visible = false;
          fresh.mesh.visible = true;
          there.group.visible = true;
          toon.ship.group.visible = true;
          inkLines.mesh.visible = true;
          pos.set(0, 0, 0);
        }
      }
      if (born >= 0) {
        const n = t - born;
        const speed = 20 + 110 * Math.exp(-n / 0.7);
        const look = win(n, 2.5, 5);
        const yaw = 0.38 * Math.sin(n * 0.85) * look,
          pitch = -0.06 + 0.05 * Math.sin(n * 0.6);
        fwd.set(Math.sin(yaw) * 0.3, 0, 1).normalize();
        pos.addScaledVector(fwd, speed * dt);
        pos.y = 0.35 * Math.sin(n * 1.1);
        q.setFromEuler(e.set(pitch, yaw, -yaw * 0.7 + 0.03 * Math.sin(n * 1.7)));
        toon.ship.set(m.compose(pos, q, one), 0.4, dt, 1);
        toon.flame.scale.set(
          1,
          1,
          0.75 + 0.12 * Math.sin(t * 31) + 0.08 * Math.sin(t * 53) + 0.4 * Math.exp(-n / 1.2) + drive * 0.3,
        );
        there.update(dt, pos);
        place(pos);
        inkLines.eye.value.copy(cam.position);
        inkLines.alpha.value = 0.55 * Math.exp(-n / 2.2) + 0.12;
        inkLines.len.value = 1.5 + speed * 0.09;
        inkLines.width.value = 0.07;
        rush = 0.55 * Math.exp(-n / 0.9);
      }
      const fadeIn = 1 - win(t, 0.05, 0.8);
      const white = win(t, 21.0, TL.flash) * (1 - win(t, TL.dark - 0.05, TL.dark + 0.7));
      const pass = born >= 0 ? 0.9 * Math.exp(-Math.pow((t - born) / 0.22, 2)) : 0;
      if (fadeIn > 0.001) {
        veilCol.value.set('#000000');
        veilA.value = fadeIn;
        veilGain.value = 1;
      } else if (white > 0.001) {
        veilCol.value.set('#e3edff');
        veilA.value = white;
        veilGain.value = 8;
      } else if (pass > 0.001) {
        veilCol.value.set(NEW.cream);
        veilA.value = pass;
        veilGain.value = 5;
      } else veilA.value = 0;
      veil.visible = veilA.value > 0.001;
      CAPTIONS.forEach((c, i) => caps[i]?.classList.toggle('on', t >= c.from && t < c.to));
      sounds(dt);
      return { done: t > TL.done, rush: Math.min(1, rush + drive * 0.06) };
    },
    reset() {
      on = false;
      group.visible = false;
      clearCaptions();
      reset();
    },
  };
}
