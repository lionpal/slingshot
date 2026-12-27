import type * as THREE from 'three/webgpu';

export type Mirror = (dir: THREE.Node<'vec3'>, rough: THREE.Node<'float'>) => THREE.Node<'vec3'>;
export interface Ship {
  group: THREE.Group;
  ribbon: THREE.Mesh;
  set(m: THREE.Matrix4, drive: number, dt: number, seen: number): void;
  reset(): void;
  surge(k: number): void;
  paint(main: string, accent: string, hull?: number): void;
}
