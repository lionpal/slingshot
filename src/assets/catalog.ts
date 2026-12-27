import type { Assets } from '@arcady/sdk';
import { quality } from '../rendering/quality';
import { loadPiece } from './models';

export function createModelLoader(assets: Assets, loadModel = loadPiece) {
  const tierKeep = quality.level === 'basic' ? 0.35 : quality.level === 'lite' ? 0.65 : 1;
  const tierPieces = quality.level === 'basic' ? 0.55 : quality.level === 'lite' ? 0.8 : 1;
  const modelPath = (name: string) => `models/slingshot/${name}.glb`;
  const liteName = (name: string) => (quality.level === 'full' ? name : `${name}-lite`);
  const read = (name: string) => loadModel(assets, modelPath(name), tierKeep, 0.03, tierPieces);
  // A missing GLB should affect only its role. Use another packaged model of
  // the same class, with a fresh geometry clone for independent simplification.
  async function load(name: string, alternate: string) {
    try {
      return await read(name);
    } catch (error) {
      console.warn('[slingshot] substituting', alternate, 'for', name, error);
      const model = await read(alternate);
      if (name === 'debris') model.objects.debris_0 = model.parts;
      return model;
    }
  }
  return {
    initial: () =>
      Promise.all([
        load('hauler', 'freighter'),
        load('dart', 'fighter'),
        load('moon-chunk', 'comet'),
        load('fighter', 'dart'),
      ]),
    scenery: () =>
      Promise.all([
        load('freighter', 'hauler'),
        load('debris', 'moon-chunk'),
        load('comet', 'moon-chunk'),
        load('gunship', 'fighter'),
        load(liteName('dreadnought'), liteName('cruiser')),
        load(liteName('cruiser'), liteName('dreadnought')),
      ]),
  };
}
