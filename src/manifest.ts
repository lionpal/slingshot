import { API_VERSION, type WorldManifestV1 } from '@arcady/sdk';
import { ANNOUNCER } from './audio/announcer';
import { course } from './course/map';

export const manifest: WorldManifestV1 = {
  apiVersion: API_VERSION,
  id: 'slingshot',
  // Increment when course or physics changes would invalidate a previous ride.
  edition: 1,
  version: '1.0.0',
  title: 'Slingshot',
  caption: 'Race through space in a ten-kilometer time trial.',
  cover: './cover.webp',
  ageRating: 'everyone',
  tiers: { basic: true, lite: true, full: true },
  minutes: [5, 45],
  machines: ['bike'],
  needs: [],
  motion: 'lively',
  character: 'own',
  race: { meters: 10000 },
  efforts: [
    { from: 0.067, to: 0.13, effort: 1.0 },
    { from: 0.422, to: 0.485, effort: 1.08 },
    { from: 0.712, to: 0.775, effort: 1.15 },
    { from: 0.145, to: 0.175, effort: 1.3 },
    { from: 0.26, to: 0.29, effort: 1.3 },
    { from: 0.85, to: 0.88, effort: 1.3 },
    { from: 0.892, to: 0.933, effort: 1.3 },
  ],
  badges: [
    { id: 'first-run', title: 'Slingshot' },
    { id: 'beat-yourself', title: 'Beat your last ride' },
    { id: 'lightspeed', title: 'Lightspeed' },
  ],
  restarts: true,
  sounds: [
    { at: 'music-ride', files: ['./sounds/slingshot/music-ride.mp3'] },
    { at: 'music-dive', files: ['./sounds/slingshot/music-dive.mp3'] },
    { at: 'music-horizon', files: ['./sounds/slingshot/music-horizon.mp3'] },
  ],
  announcer: ANNOUNCER,
  course,
};
