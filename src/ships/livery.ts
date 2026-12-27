import * as THREE from 'three/webgpu';

type Point = [number, number];
const decals = new Map<number, THREE.CanvasTexture>();
export function livery(kind: number, high: boolean) {
  const key = high ? kind + 5 : kind;
  const saved = decals.get(key);
  if (saved) return saved;
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = high ? 768 : 512;
  const g = sheet.getContext('2d')!;
  const scale = sheet.width / 7;
  const ink = '#0b192e',
    white = '#f3f6fa',
    bright = '#6aeaff',
    brass = '#f6ab53';
  for (const sign of [-1, 1]) {
    g.setTransform(sign * scale, 0, 0, -scale, 3.5 * scale, 4.5 * scale);
    g.lineJoin = 'bevel';
    function stripe(color: string, width: number, ...pts: Point[]) {
      g.beginPath();
      for (const [x, y] of pts) g.lineTo(x, y);
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    }
    function seam(...pts: Point[]) {
      stripe('#ffffff9a', 0.032, ...pts.map(([x, y]): Point => [x, y - 0.017]));
      stripe('#091020de', 0.021, ...pts);
    }
    function vanes(x: number, z: number, length: number, step: number, n: number) {
      for (let j = 0; j < n; j++) {
        const y = z + j * step;
        stripe(ink, 0.085, [x, y], [x + length, y - 0.12]);
        stripe(j === 0 ? bright : '#677e99', 0.019, [x, y - 0.025], [x + length, y - 0.145]);
      }
    }
    seam(
      [0.117, 3.39],
      [0.198, 2.75],
      [0.221, 2.51],
      [0.338, 2.39],
      [0.513, 0.74],
      [0.601, -0.62],
      [0.44, -1.84],
    );
    stripe(white, 0.053, [0.286, 2.24], [0.372, 1.77]);
    for (let i = 0; i < 3; i++) stripe(ink, 0.033, [0.328, 1.49 - i * 0.068], [0.536, 1.56 - i * 0.068]);
    if (kind === 0) {
      seam([0.49, 0.32], [0.88, -0.14], [1.4, -0.41], [2.05, -0.2], [2.68, 1.16]);
      seam([0.68, -0.74], [1.41, -1.31], [1.71, -1.4], [2.19, -0.96], [2.6, -0.43], [2.91, 1.54]);
      stripe(ink, 0.225, [2.025, -1.24], [2.485, -0.27], [2.88, 2.17]);
      stripe(white, 0.068, [2.13, -1.27], [2.6, -0.25], [2.97, 2.28]);
      vanes(1.73, -1.11, 0.43, 0.146, 4);
      stripe(white, 0.14, [2.58, 1.36], [3.17, 0.92]);
      stripe(ink, 0.084, [2.63, 1.54], [3.16, 1.14]);
    } else if (kind === 1) {
      seam([0.44, 1.34], [1.07, 0.87], [1.96, 0.37], [2.97, -1.26]);
      seam([0.64, -0.94], [1.44, -0.88], [2.11, -1.28], [2.82, -2.08]);
      stripe(ink, 0.182, [0.83, 1.93], [1.49, 1.02], [2.26, 0.49], [3.02, -0.59]);
      stripe(bright, 0.053, [0.74, 1.95], [1.42, 0.96], [2.17, 0.42], [2.92, -0.61]);
      vanes(0.92, -0.334, 0.58, 0.139, 5);
      stripe(ink, 0.22, [2.58, -2.12], [2.94, -0.68]);
      stripe(white, 0.096, [2.45, -2.05], [2.8, -0.69]);
    } else if (kind === 2) {
      seam([1.43, -1.84], [1.77, -1.06], [1.568, 0.17], [1.69, 1.55], [1.84, 3.72]);
      seam([2.2, -1.99], [2.12, -0.61], [2.15, 1.06], [2.03, 2.73]);
      stripe(ink, 0.32, [1.44, 2.45], [2.28, 1.68]);
      stripe(white, 0.097, [1.436, 2.7], [2.29, 1.93]);
      vanes(1.65, 0.39, 0.38, 0.142, 6);
      stripe(ink, 0.1, [1.04, -0.72], [1.19, 1.32]);
      stripe(white, 0.06, [0.97, -0.7], [1.11, 1.32]);
    } else if (kind === 3) {
      seam([0.47, 1.53], [0.85, 0.6], [1.28, 0.05], [1.55, -0.81], [2.28, -1.742]);
      stripe(ink, 0.2, [0.6, 0.88], [1.41, -0.13], [2.41, -1.59]);
      stripe(white, 0.063, [0.47, 0.89], [1.31, -0.14], [2.29, -1.59]);
      vanes(1.28, -1.22, 0.48, 0.135, 4);
      stripe(ink, 0.14, [1.8, -2.37], [1.61, -1.496]);
    } else {
      seam([0.68, 1.52], [1.67, 0.853], [2.27, 0.39], [2.77, -0.62]);
      seam([0.72, -0.88], [1.32, -1.63], [2.11, -1.68], [2.66, -0.88]);
      stripe(ink, 0.31, [2.24, -1.91], [2.63, 1.64]);
      stripe(white, 0.079, [2.05, -1.893], [2.437, 1.64]);
      vanes(1.19, 0.26, 0.57, 0.139, 5);
    }
    const badge = [
      [2.65, 0.5],
      [2.19, -0.79],
      [1.84, -1.18],
      [1.91, -0.97],
      [1.72, -1.14],
    ][kind]!;
    const x = badge[0]!,
      z = badge[1]!;
    g.fillStyle = ink;
    g.beginPath();
    g.arc(x, z, 0.2, 0, 2 * Math.PI);
    g.fill();
    g.strokeStyle = white;
    g.lineWidth = 0.022;
    g.stroke();
    stripe(brass, 0.054, [x - 0.094, z - 0.059], [x, z + 0.095], [x + 0.094, z - 0.059]);
  }
  const map = new THREE.CanvasTexture(sheet);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;
  decals.set(key, map);
  return map;
}
