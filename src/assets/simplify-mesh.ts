import * as THREE from 'three/webgpu';

export function simplifyMesh(g: THREE.BufferGeometry, keep: number): void {
  if (keep >= 1 || !g.index || g.index.count < 1800) return;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const ix = g.index.array;
  const tris = Math.floor(ix.length / 3);
  const at = new Map<string, number>();
  const same = new Uint32Array(n);
  const up = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 500)},${Math.round(pos.getY(i) * 500)},${Math.round(pos.getZ(i) * 500)}`;
    let j = at.get(k);
    if (j === undefined) at.set(k, (j = i));
    same[i] = j;
    up[i] = i;
  }
  const root = (i: number) => {
    while (up[i] !== i) {
      up[i] = up[up[i]!]!;
      i = up[i]!;
    }
    return i;
  };
  for (let t = 0; t < tris; t++) {
    const a = root(same[ix[t * 3]!]!);
    const b = root(same[ix[t * 3 + 1]!]!);
    const c = root(same[ix[t * 3 + 2]!]!);
    up[b] = a;
    up[c] = a;
  }
  const piece = new Map<
    number,
    {
      n: number;
      lo: number[];
      hi: number[];
    }
  >();
  for (let t = 0; t < tris; t++) {
    const r = root(same[ix[t * 3]!]!);
    let p = piece.get(r);
    if (!p) piece.set(r, (p = { n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    p.n++;
    for (let v = 0; v < 3; v++) {
      const i = ix[t * 3 + v]!;
      const q = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      for (let c = 0; c < 3; c++) {
        if (q[c]! < p.lo[c]!) p.lo[c] = q[c]!;
        if (q[c]! > p.hi[c]!) p.hi[c] = q[c]!;
      }
    }
  }
  if (piece.size < 8) return;
  const size = (p: { lo: number[]; hi: number[] }) =>
    Math.hypot(p.hi[0]! - p.lo[0]!, p.hi[1]! - p.lo[1]!, p.hi[2]! - p.lo[2]!);
  const order = [...piece].sort((a, b) => size(b[1]) - size(a[1]));
  const kept = new Set<number>();
  let have = 0;
  for (const [r, p] of order) {
    if (have >= tris * keep) break;
    kept.add(r);
    have += p.n;
  }
  const out = new Uint32Array(have * 3);
  let o = 0;
  for (let t = 0; t < tris; t++) {
    if (kept.has(root(same[ix[t * 3]!]!))) {
      out[o++] = ix[t * 3]!;
      out[o++] = ix[t * 3 + 1]!;
      out[o++] = ix[t * 3 + 2]!;
    }
  }
  g.setIndex(new THREE.BufferAttribute(out, 1));
}
