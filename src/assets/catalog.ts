import { quality } from '../rendering/quality';
import { loadPiece } from './models';

// Pin the media separately so versioned builds only need to upload the game code.
const media = 'https://slingshot.arcady.dev/worlds/slingshot/1.0.0';
export const sounds = media + '/sounds/slingshot';
export function createModelLoader() {
  const tierKeep = quality.level === 'basic' ? 0.35 : quality.level === 'lite' ? 0.65 : 1;
  const tierPieces = quality.level === 'basic' ? 0.55 : quality.level === 'lite' ? 0.8 : 1;
  const glbUrl = (name: string) => `${media}/models/slingshot/${name}.glb`;
  const liteName = (name: string) => (quality.level === 'full' ? name : `${name}-lite`);
  const load = (name: string) => loadPiece(glbUrl(name), tierKeep, 0.03, tierPieces);
  return {
    initial: () => Promise.all([load('hauler'), load('dart'), load('moon-chunk'), load('fighter')]),
    scenery: () =>
      Promise.all([
        load('freighter'),
        load('debris'),
        load('comet'),
        load('gunship'),
        load(liteName('dreadnought')),
        load(liteName('cruiser')),
      ]),
  };
}
