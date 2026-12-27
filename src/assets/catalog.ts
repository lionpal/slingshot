import type { Assets } from '@arcady/sdk';
import { quality } from '../rendering/quality';
import { loadPiece } from './models';

export function createModelLoader(assets: Assets) {
  const tierKeep = quality.level === 'basic' ? 0.35 : quality.level === 'lite' ? 0.65 : 1;
  const tierPieces = quality.level === 'basic' ? 0.55 : quality.level === 'lite' ? 0.8 : 1;
  const modelPath = (name: string) => `models/slingshot/${name}.glb`;
  const liteName = (name: string) => (quality.level === 'full' ? name : `${name}-lite`);
  const load = (name: string) => loadPiece(assets, modelPath(name), tierKeep, 0.03, tierPieces);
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
