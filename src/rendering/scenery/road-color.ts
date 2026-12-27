import { vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';

export const hex = (c: string) => {
  const k = new THREE.Color(c);
  return vec3(k.r, k.g, k.b);
};
export const rng = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
export const STRIP_GOLD = '#ffb21f';
