import { createDepartureView } from './departure-view';
import * as THREE from 'three/webgpu';
import { createModelLoader } from '../assets/catalog';
import { createCommentary } from '../audio/commentary';
import { createEngine } from '../audio/engine';
import { createMusic, createSound } from '../audio/sound';
import { planOf } from '../course/plan';
import { createTrack } from '../course/track';
import { createTraffic } from '../encounters/traffic';
import type { RaceWorld } from '../game/session';
import { createDeparture } from '../gameplay/departure';
import { createSurge } from '../gameplay/overdrive';
import { manifest } from '../manifest';
import { createShip } from '../ships/ship';
import { createDust } from './dust';
import { createRaceStage } from './race-stage';
import { createCity } from './scenery/city';
import { createInfall } from './scenery/infall';
import { createRoad } from './scenery/road';
import { createRupture } from './scenery/rupture';
import { createSpace } from './scenery/space';

export type RaceScene = Awaited<ReturnType<typeof buildScene>>;
export async function buildScene(world: RaceWorld, canvas: HTMLCanvasElement, lap: (label: string) => void) {
  const calm = world.caps.reducedMotion;
  const { stage, rushU, partU, midU } = await createRaceStage(canvas, world);
  lap('stage');
  const { scene, renderer } = stage;
  const track = createTrack();
  lap('track');
  const startFraction = Math.max(world.race.fraction, world.session.resume?.progress ?? 0);
  const plan = planOf(track);
  const rupture = createRupture();
  const space = createSpace(world.random('debris'));
  const road = createRoad(track, space.mirror, plan, rupture, track.start + startFraction * track.race);
  space.bake(renderer);
  const frameCity = createCity(track, road);
  const infall = createInfall(track, road, space);
  lap('world-geometry');
  const myPaint = () => ({ ...world.rider.palette, hull: 0 });
  const me = createShip({ ...myPaint(), mirror: space.mirror, calm });
  const fire = new THREE.DirectionalLight('#ffb066', 3);
  scene.add(fire, fire.target);
  scene.add(space.group, road.group, me.group, me.ribbon);
  const surge = createSurge(scene, me, world.random);
  world.on('reading', surge.reading);
  const updateDust = createDust(scene, world.random('dust'));
  const sound = createSound(world.assets);
  const music = createMusic(world.assets);
  world.onTeardown(() => {
    sound.dispose();
    music.dispose();
  });
  const updateEngine = createEngine(world);
  const commentary = createCommentary((group) => {
    world.announce(group);
    const line = manifest.announcer?.find((l) => l.group === group);
    if (line) sound.voice(line.id, 0.85);
    return line && line.size !== 'call' ? 3.4 : 2.8;
  });
  const models = createModelLoader(world.assets);
  const [haulerM, dartM, chunkM, interceptorM] = await models.initial();
  lap('boot-models');
  const traffic = createTraffic({
    track,
    rupture,
    random: world.random,
    shine: road.shine,
    hauler: haulerM,
    dart: dartM,
  });
  const departure = createDeparture(world, surge);
  const departureView = createDepartureView(world, track, plan, road, haulerM, interceptorM, chunkM);
  scene.add(departureView.group, traffic.group);

  return {
    world,
    calm,
    stage,
    rushU,
    partU,
    midU,
    track,
    plan,
    rupture,
    space,
    road,
    frameCity,
    infall,
    myPaint,
    me,
    fire,
    surge,
    updateDust,
    sound,
    music,
    updateEngine,
    commentary,
    models,
    chunkM,
    interceptorM,
    traffic,
    departure,
    departureView,
    startFraction,
  };
}
