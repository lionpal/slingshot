import type { Assets } from '@arcady/sdk';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { float, instancedBufferAttribute, mix, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { simplifyMesh } from './simplify-mesh';

type V3 = THREE.Node<'vec3'>;
export type Shine = (rough: number, much: number) => THREE.Node<'vec3'>;
export interface PiecePart {
  geometry: THREE.BufferGeometry;
  source: THREE.MeshStandardMaterial;
  role: string;
}

export interface PieceModel {
  parts: PiecePart[];
  marks: Record<string, THREE.Matrix4>;
  objects: Record<string, PiecePart[]>;
  size: THREE.Vector3;
}

const ROLES = [
  'hull',
  'dark',
  'glass',
  'cargo',
  'light',
  'drive',
  'nav',
  'lava',
  'ice',
  'rock',
  'fracture',
  'soot',
  'team',
];
const roleOf = (name: string) => ROLES.find((r) => name.toLowerCase().startsWith(r)) ?? 'hull';
let loader: GLTFLoader | null = null;
const rawCache = new Map<string, Promise<PieceModel>>();
function cloneModel(m: PieceModel): PieceModel {
  const partMap = new Map<PiecePart, PiecePart>();
  const parts = m.parts.map((p) => {
    const copy: PiecePart = { geometry: p.geometry.clone(), source: p.source, role: p.role };
    partMap.set(p, copy);
    return copy;
  });
  const marks: Record<string, THREE.Matrix4> = {};
  for (const [k, v] of Object.entries(m.marks)) marks[k] = v.clone();
  const objects: Record<string, PiecePart[]> = {};
  for (const [k, list] of Object.entries(m.objects)) objects[k] = list.map((p) => partMap.get(p) ?? p);
  return { parts, marks, objects, size: m.size.clone() };
}

async function loadWhole(assets: Assets, url: string): Promise<PieceModel> {
  const cached = rawCache.get(url);
  if (cached) return cloneModel(await cached);
  const p = (async (): Promise<PieceModel> => {
    loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    await MeshoptDecoder.ready;
    const gltf = await loader.parseAsync(await assets.bytes(url), '');
    gltf.scene.updateMatrixWorld(true);
    const parts: PiecePart[] = [];
    const marks: Record<string, THREE.Matrix4> = {};
    const objects: Record<string, PiecePart[]> = {};
    const box = new THREE.Box3();
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) {
        if (o !== gltf.scene && !o.children.some((c) => (c as THREE.Mesh).isMesh)) {
          marks[o.name] = o.matrixWorld.clone();
        }
        return;
      }
      const g = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const a = mesh.geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
        if (!a) continue;
        const out = new Float32Array(a.count * a.itemSize);
        for (let i = 0; i < a.count; i++) {
          for (let c = 0; c < a.itemSize; c++) {
            out[i * a.itemSize + c] = c === 0 ? a.getX(i) : c === 1 ? a.getY(i) : a.getZ(i);
          }
        }
        g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
      }
      if (mesh.geometry.index) g.setIndex(mesh.geometry.index.clone());
      g.applyMatrix4(mesh.matrixWorld);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.computeBoundingBox();
      g.computeBoundingSphere();
      box.union(g.boundingBox!);
      const src = (
        Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
      ) as THREE.MeshStandardMaterial;
      const part: PiecePart = { geometry: g, source: src, role: roleOf(src?.name ?? '') };
      parts.push(part);
      const owner =
        mesh.parent && mesh.parent !== gltf.scene && !mesh.name.startsWith(mesh.parent.name + '_')
          ? mesh.parent.name
          : mesh.name.replace(/_\d+$/, '');
      for (const key of new Set([owner, mesh.name])) (objects[key] ??= []).push(part);
    });
    return { parts, marks, objects, size: box.getSize(new THREE.Vector3()) };
  })();
  rawCache.set(url, p);
  void p.catch(() => rawCache.delete(url));
  return cloneModel(await p);
}

export async function loadPiece(
  assets: Assets,
  url: string,
  keep = 1,
  error = 0.03,
  pieces = 1,
  minFaces = 300,
): Promise<PieceModel> {
  const model = await loadWhole(assets, url);
  if (keep >= 1 && pieces >= 1) return model;
  if (keep < 1) {
    const { MeshoptSimplifier: lib } = (await import('three/addons/libs/meshopt_simplifier.module.js')) as {
      MeshoptSimplifier: {
        ready: Promise<void>;
        simplify(
          i: Uint32Array,
          p: Float32Array,
          stride: number,
          target: number,
          error: number,
        ): [Uint32Array, number];
      };
    };
    await lib.ready;
    for (const part of model.parts) {
      const g = part.geometry;
      if (!g.index || g.index.count < minFaces * 3) continue;
      const index = Uint32Array.from(g.index.array);
      const target = Math.floor((index.length / 3) * keep) * 3;
      try {
        const [out] = lib.simplify(index, g.attributes.position!.array as Float32Array, 3, target, error);
        if (out.length >= 3) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(out), 1));
      } catch (e) {
        console.warn('[slingshot] simplify failed', url, String(e));
      }
      if (pieces < 1) simplifyMesh(g, pieces);
    }
  } else if (pieces < 1) {
    for (const part of model.parts) simplifyMesh(part.geometry, pieces);
  }
  return model;
}

export function lookOf(
  part: PiecePart,
  shine: Shine,
  o: {
    hue?: THREE.InstancedBufferAttribute;
    glow?: number;
    team?: THREE.Color;
  } = {},
): THREE.Material {
  const s = part.source;
  const k = s.color ?? new THREE.Color(1, 1, 1);
  const e = (s.emissive ?? new THREE.Color(0, 0, 0)).clone().multiplyScalar(s.emissiveIntensity ?? 1);
  const base = vec3(k.r, k.g, k.b);
  if (part.role === 'team') {
    const m = new THREE.MeshBasicNodeMaterial({ fog: false });
    const t = o.team ?? new THREE.Color(1, 1, 1);
    const col = o.hue ? (instancedBufferAttribute(o.hue) as unknown as V3) : vec3(t.r, t.g, t.b);
    m.colorNode = col.mul(float(o.glow ?? 1).mul(2.4));
    return m;
  }
  if (['light', 'drive', 'nav', 'lava'].includes(part.role)) {
    const m = new THREE.MeshBasicNodeMaterial({ fog: false });
    const lit = e.r + e.g + e.b > 0.01 ? e : k;
    m.colorNode = vec3(lit.r, lit.g, lit.b).mul(
      float(o.glow ?? 1).mul(part.role === 'nav' ? 3 : part.role === 'drive' ? 2.6 : 1.8),
    );
    return m;
  }
  const rough = THREE.MathUtils.clamp(s.roughness ?? 0.6, 0.05, 1);
  const metal = s.metalness ?? 0;
  const m = new THREE.MeshStandardNodeMaterial({
    roughness: rough,
    metalness: Math.min(0.6, metal),
    side: THREE.DoubleSide,
  });
  const col =
    part.role === 'cargo' && o.hue
      ? (mix(base, instancedBufferAttribute(o.hue) as unknown as V3, 0.85) as V3)
      : base;
  m.colorNode = col;
  const mirror =
    part.role === 'glass'
      ? shine(0.04, 1.5)
      : part.role === 'ice'
        ? shine(0.15, 0.9)
        : shine(rough * 0.8, 0.25 + metal * 0.7);
  const own = col.mul(part.role === 'cargo' ? 0.22 : part.role === 'hull' ? 0.1 : 0.04);
  m.emissiveNode = (part.role === 'glass' ? mirror.add(base.mul(0.15)) : mirror)
    .add(vec3(e.r, e.g, e.b))
    .add(own) as V3;
  return m;
}

export interface Drawn {
  meshes: THREE.Mesh[];
  set(i: number, m: THREE.Matrix4): void;
  hue(i: number, c: THREE.Color): void;
  update(): void;
}

export function drawMany(model: PieceModel, count: number, shine: Shine, group: THREE.Group): Drawn {
  const hues = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
  const meshes = model.parts.map((p) => {
    const mesh = new THREE.InstancedMesh(p.geometry, lookOf(p, shine, { hue: hues }), count);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (const mesh of meshes) {
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, zero);
  }
  const shown = new Uint8Array(count);
  return {
    meshes,
    set(i, m) {
      shown[i] = m.elements[0] !== 0 || m.elements[5] !== 0 || m.elements[10] !== 0 ? 1 : 0;
      for (const mesh of meshes) mesh.setMatrixAt(i, m);
    },
    hue(i, c) {
      hues.setXYZ(i, c.r, c.g, c.b);
    },
    update() {
      let top = count;
      while (top > 0 && !shown[top - 1]) top--;
      for (const mesh of meshes) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.count = top;
      }
      hues.needsUpdate = true;
    },
  };
}

export function drawOne(parts: PiecePart[], shine: Shine, team?: THREE.Color): THREE.Group {
  const g = new THREE.Group();
  for (const p of parts) g.add(new THREE.Mesh(p.geometry, lookOf(p, shine, { team })));
  return g;
}
