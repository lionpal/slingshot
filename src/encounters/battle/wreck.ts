import * as THREE from 'three/webgpu';
import { type PieceModel, type Shine, lookOf } from '../../assets/models';
import type { BattleModels } from './battle';

export function createWreck(o: { models: BattleModels; shine: Shine }, group: THREE.Group, RED: THREE.Color) {
  const w = new THREE.Vector3();
  const WRECK = 26;
  const dread = o.models.dreadnought,
    wreck = new THREE.Group(),
    slices: Array<{
      g: THREE.Group;
      v: THREE.Vector3;
      spin: THREE.Vector3;
      mid: THREE.Vector3;
    }> = [];
  {
    const K = 5,
      zs = dread.size.z,
      z0 = -zs / 2,
      jag = (x: number, y: number) =>
        Math.sin(x * 0.11) * zs * 0.025 + Math.sin(y * 0.23 + x * 0.05) * zs * 0.015;
    const groups = Array.from({ length: K }, () => ({
      g: new THREE.Group(),
      sum: new THREE.Vector3(),
      n: 0,
    }));
    const box = new THREE.Box3();
    for (const part of dread.parts) {
      part.geometry.computeBoundingBox();
      box.union(part.geometry.boundingBox!);
    }
    const look = lookOfTeam(dread, o.shine, RED);
    dread.parts.forEach((part, pi) => {
      const g = part.geometry,
        pos = g.getAttribute('position'),
        index = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
      const lists: number[][] = Array.from({ length: K }, () => []);
      for (let t = 0; t < index.length; t += 3) {
        let x = 0,
          y = 0,
          z = 0;
        for (let k = 0; k < 3; k++) {
          const i = index[t + k]!;
          x += pos.getX(i);
          y += pos.getY(i);
          z += pos.getZ(i);
        }
        x /= 3;
        y /= 3;
        z /= 3;
        const at = THREE.MathUtils.clamp(
          Math.floor(((z - box.min.z) / Math.max(1e-3, box.max.z - box.min.z)) * K + (jag(x, y) / zs) * K),
          0,
          K - 1,
        );
        lists[at]!.push(index[t]!, index[t + 1]!, index[t + 2]!);
        groups[at]!.sum.add(w.set(x, y, z));
        groups[at]!.n++;
      }
      lists.forEach((list, k) => {
        if (!list.length) return;
        const piece = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(g.attributes)) piece.setAttribute(name, a);
        piece.setIndex(list);
        piece.computeBoundingSphere();
        groups[k]!.g.add(new THREE.Mesh(piece, look[pi]!));
      });
    });
    void z0;
    for (const { g, sum, n } of groups) {
      const mid = sum.divideScalar(Math.max(1, n));
      for (const c of g.children) c.position.copy(mid).negate();
      g.position.copy(mid);
      wreck.add(g);
      slices.push({ g, v: new THREE.Vector3(), spin: new THREE.Vector3(), mid: mid.clone() });
    }
    wreck.visible = false;
    wreck.matrixAutoUpdate = false;
    group.add(wreck);
  }

  return { slices, wreck, WRECK };
}

function lookOfTeam(model: PieceModel, shine: Shine, color: THREE.Color): THREE.Material[] {
  return model.parts.map((p) => lookOf(p, shine, { team: color }));
}
