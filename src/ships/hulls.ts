import * as THREE from 'three/webgpu';

export const HULLS = ['Kestrel', 'Tidewing', 'Switchback', 'Eclipse', 'Sunloop'] as const;
export type Detail = 'trace' | 'basic' | 'full';
type XYZ = [number, number, number];
type Section = [z: number, radius: number, height: number, y: number];
type Wing = [x: number, y: number, back: number, front: number, thickness: number];
type Drive = [x: number, y: number, z: number, halfWidth: number, halfHeight: number];
export const DRIVES: Drive[][] = [
  [[0, 0, -2.18, 0.53, 0.34]],
  [[0, -0.05, -1.93, 0.83, 0.19]],
  [
    [-1.84, 0.02, -2.36, 0.39, 0.28],
    [1.84, 0.02, -2.36, 0.39, 0.28],
  ],
  [[0, 0.12, -2.05, 0.51, 0.49]],
  [[0, -0.05, -2.1, 0.62, 0.31]],
];
export const TIPS: XYZ[] = [
  [2.65, 0.42, -1.45],
  [3.18, 0.5, -1.73],
  [2.27, 0.4, -1.8],
  [2.18, 0.74, -1.45],
  [2.8, 0.56, -0.8],
];
export function hullIndex(n: number) {
  return Number.isInteger(n) ? ((n % HULLS.length) + HULLS.length) % HULLS.length : 0;
}

export function wingTravel(kind: number, x: number): XYZ {
  const k = Math.max(0, Math.abs(x) - (kind === 2 ? 1.95 : 0.72));
  const lift = [0.27, 0.36, 0.91, 0.34, 0.12][kind]!;
  return [Math.sign(x) * k * 0.052, k * lift, 0];
}

export function racingHull(kind: number, main: string, accent: string, detail: Detail) {
  const xyz: number[] = [],
    rgb: number[] = [],
    trim: number[] = [],
    travel: number[] = [],
    indices: number[] = [];
  const trace = detail === 'trace',
    near = !trace,
    hi = detail === 'full';
  const body = new THREE.Color(main),
    edge = new THREE.Color(accent);
  const pearl = new THREE.Color('#f1f8ff'),
    metal = new THREE.Color('#70869c'),
    slate = new THREE.Color('#25334a');
  const carbon = new THREE.Color('#0a1226'),
    glass = new THREE.Color('#0c3564'),
    signal = new THREE.Color('#79f8ff');
  const trimColor = edge.clone().lerp(pearl, 0.12);
  const lamp = body.clone().lerp(new THREE.Color('#feffff'), 0.3);
  const tint = body.clone().lerp(slate, 0.58);
  const ice = new THREE.Color('#95def3');
  function emit(p: XYZ, ink: THREE.Color, light: number, motion: XYZ) {
    xyz.push(...p);
    rgb.push(ink.r, ink.g, ink.b);
    trim.push(light);
    travel.push(...motion);
    return xyz.length / 3 - 1;
  }

  function loft(
    rows: XYZ[][],
    ink: THREE.Color,
    options: {
      glow?: number;
      flip?: boolean;
      open?: boolean;
      shift?: (p: XYZ) => XYZ;
    } = {},
  ) {
    const n = rows[0]!.length,
      base = xyz.length / 3;
    const face = (a: number, b: number, c: number) =>
      options.flip ? indices.push(a, c, b) : indices.push(a, b, c);
    for (const row of rows)
      for (const point of row) emit(point, ink, options.glow ?? 0, options.shift?.(point) ?? [0, 0, 0]);
    for (let i = 1; i < rows.length; i++) {
      for (let j = 0; j < n; j++) {
        const a = base + (i - 1) * n + j,
          b = base + (i - 1) * n + ((j + 1) % n);
        face(a, b, a + n);
        face(a + n, b, b + n);
      }
    }
    if (!options.open) {
      const end = base + n * (rows.length - 1);
      for (let j = 2; j < n; j++) {
        face(base, base + j, base + j - 1);
        face(end, end + j - 1, end + j);
      }
    }
  }

  function shell(points: Section[], ink: THREE.Color, sides: number, x = 0, glow = 0) {
    const rows = points.map(([z, w, h, y]) =>
      Array.from({ length: sides }, (_, i): XYZ => {
        const t = (i * Math.PI * 2) / sides;
        return [x + Math.cos(t) * w, y + Math.sin(t) * h, z];
      }),
    );
    loft(rows, ink, { glow });
  }
  const flex = ([x]: XYZ) => wingTravel(kind, x);
  function foil(rows: Wing[], ink: THREE.Color, glow = 0, move = true) {
    for (const d of [-1, 1]) {
      loft(
        rows.map(([x, y, back, front, h]): XYZ[] => {
          const l = front - back;
          return [
            [d * x, y, back],
            [d * x, y + h, back + l * 0.25],
            [d * x, y + h * 0.6, front - l * 0.14],
            [d * x, y, front],
            [d * x, y - h, back + l * 0.48],
          ];
        }),
        ink,
        { flip: d < 0, glow, shift: move ? flex : undefined },
      );
    }
  }

  function lightbar(rows: Wing[], ink = signal, gain = 1.6) {
    foil(rows, ink, gain);
  }

  function sail(x: number, y: number, z: number, height: number, lean: number, length: number) {
    const lift = (f: number, w: number): Wing => [
      x + lean * f,
      y + height * f,
      z - length * f * 0.42,
      z + length * (1 - f * 1.04),
      w,
    ];
    foil([lift(0, 0.105), lift(0.82, 0.068), lift(1, 0.022)], body);
    if (near) {
      const stripe = (f: number): Wing => [
        x + lean * f,
        y + height * f,
        z - length * f * 0.42 - 0.045,
        z - length * f * 0.42 + 0.16,
        0.062,
      ];
      lightbar([stripe(0.13), stripe(0.85)], lamp, 0.88);
      foil([lift(0.86, 0.08), lift(1.03, 0.036)], trimColor);
    }
  }
  const detailSides = hi ? 24 : near ? 12 : 6;
  const width = [0.77, 0.93, 0.59, 0.58, 0.84][kind]!;
  const nose = [3.82, 3.4, 2.8, 4.25, 3.05][kind]!;
  const aft = kind === 2 ? -1.5 : DRIVES[kind]![0]![2] + 0.06;
  shell(
    [
      [aft, width * 0.78, 0.38, 0],
      [-1.05, width, 0.5, 0.04],
      [0.6, width * 0.86, 0.46, 0.12],
      [nose * 0.69, width * 0.5, 0.23, 0.1],
      [nose, 0.035, 0.045, -0.035],
    ],
    body,
    detailSides,
  );
  if (near) {
    shell(
      [
        [-1.45, 0.32, 0.1, 0.33],
        [-0.41, 0.47, 0.27, 0.39],
        [0.62, 0.47, 0.26, 0.46],
        [1.6, 0.28, 0.16, 0.38],
        [2.2, 0.095, 0.065, 0.25],
      ],
      pearl,
      detailSides,
    );
    shell(
      [
        [-1.4, 0.3, 0.085, 0.375],
        [-0.47, 0.44, 0.235, 0.47],
        [0.64, 0.435, 0.26, 0.52],
        [1.72, 0.18, 0.1, 0.42],
      ],
      carbon,
      detailSides,
    );
  }
  shell(
    [
      [-1.08, 0.14, 0.11, 0.53],
      [-0.51, 0.345, 0.27, 0.585],
      [0.4, 0.386, 0.32, 0.62],
      [1.15, 0.32, 0.22, 0.535],
      [1.93, 0.08, 0.06, 0.38],
    ],
    glass,
    detailSides,
    0,
    -1,
  );
  if (near) {
    for (const side of [-1, 1]) {
      shell(
        [
          [-1.34, 0.045, 0.04, 0.44],
          [-0.58, 0.068, 0.05, 0.62],
          [0.53, 0.085, 0.052, 0.66],
          [1.2, 0.034, 0.037, 0.55],
        ],
        trimColor,
        6,
        side * 0.355,
      );
      shell(
        [
          [-1.6, 0.049, 0.029, 0.409],
          [-1.18, 0.065, 0.03, 0.5],
          [-0.77, 0.048, 0.031, 0.56],
        ],
        signal,
        5,
        side * 0.223,
        1,
      );
    }
    shell(
      [
        [1.7, 0.2, 0.086, 0.32],
        [nose * 0.74, 0.146, 0.046, 0.28],
        [nose * 0.967, 0.042, 0.029, 0.012],
      ],
      carbon,
      6,
    );
  }
  if (kind === 0) {
    foil(
      [
        [0.36, -0.03, -1.41, 1.18, 0.24],
        [1.22, 0.04, -2.03, 0.09, 0.22],
        [2.09, 0.19, -1.89, 0.36, 0.19],
        [2.67, 0.38, -1.35, 1.83, 0.13],
        [2.96, 0.53, -0.29, 2.91, 0.071],
        [2.79, 0.66, 2.14, 3.38, 0.035],
      ],
      body,
    );
    foil(
      [
        [0.63, 0.12, -1.5, -0.34, 0.18],
        [1.2, 0.22, -2.1, -0.55, 0.15],
        [2.0, 0.31, -1.85, -0.76, 0.09],
        [2.63, 0.49, -1.04, 0.84, 0.055],
      ],
      carbon,
    );
    foil(
      [
        [2.61, 0.41, -1.44, 0.75, 0.145],
        [2.93, 0.57, -0.51, 2.79, 0.097],
        [2.8, 0.71, 2.09, 3.4, 0.041],
      ],
      trimColor,
    );
    sail(1.14, 0.22, -1.84, 0.92, 0.4, 1.16);
    lightbar([
      [0.76, 0.095, -1.78, -1.43, 0.062],
      [1.22, 0.146, -2.13, -1.91, 0.07],
      [2.15, 0.25, -1.92, -1.73, 0.05],
    ]);
    if (near) {
      foil(
        [
          [1.82, 0.35, -1.94, -0.8, 0.1],
          [2.07, 0.38, -1.91, -0.57, 0.084],
          [2.52, 0.5, -1.27, 0.7, 0.065],
        ],
        body,
      );
      lightbar(
        [
          [2.65, 0.49, -1.44, -1.18, 0.05],
          [2.91, 0.63, -0.37, -0.13, 0.045],
        ],
        pearl,
      );
      foil(
        [
          [1.48, 0.331, -1.7, -0.88, 0.042],
          [1.59, 0.38, -1.68, -0.82, 0.033],
        ],
        pearl,
      );
    }
  } else if (kind === 1) {
    const delta: Wing[] = [
      [0.29, 0, -1.42, 2.44, 0.38],
      [1.22, 0.07, -1.21, 1.75, 0.24],
      [2.08, 0.015, -1.58, 0.84, 0.17],
      [2.79, 0.14, -2.3, -0.05, 0.11],
      [3.16, 0.49, -2.39, -1.14, 0.062],
      [3.28, 0.87, -2.03, -1.47, 0.027],
    ];
    foil(delta, body);
    foil(
      delta.map(([x, y, z, , h]) => [x, y - 0.045, z - 0.19, z + 0.31, h * 0.54]),
      carbon,
    );
    lightbar(
      delta.map(([x, y, z, , h]) => [x, y - 0.012, z - 0.23, z + 0.04, h * 0.3]),
      ice,
      2.1,
    );
    foil(
      [
        [0.58, 0.27, 0.92, 2.42, 0.11],
        [1.5, 0.255, 0.46, 1.52, 0.08],
        [2.4, 0.224, -0.21, 0.54, 0.06],
        [3.04, 0.45, -1.68, -0.83, 0.045],
      ],
      pearl,
    );
    if (near) {
      for (const z of [-0.82, -0.43])
        foil(
          [
            [0.67, 0.328, z, z + 0.25, 0.046],
            [1.55, 0.302, z - 0.048, z + 0.094, 0.039],
            [2.46, 0.247, z - 0.79, z - 0.7, 0.037],
          ],
          tint,
        );
      lightbar(
        [
          [2.93, 0.29, -2.46, -1.32, 0.067],
          [3.24, 0.662, -2.34, -1.58, 0.054],
          [3.31, 0.9, -2.06, -1.46, 0.045],
        ],
        trimColor,
        0.87,
      );
    }
  } else if (kind === 2) {
    foil(
      [
        [0.36, 0.1, -1.11, 1.24, 0.16],
        [1.19, -0.019, -0.86, 0.66, 0.14],
        [1.81, 0.12, -1.17, 0.55, 0.14],
      ],
      slate,
      0,
      false,
    );
    foil(
      [
        [0.35, 0.17, -0.71, 0.93, 0.18],
        [1.47, 0.14, -0.38, 0.55, 0.12],
        [1.94, 0.21, -0.42, 0.65, 0.11],
      ],
      body,
      0,
      false,
    );
    lightbar([
      [0.38, 0.065, -1.18, -0.95, 0.057],
      [1.58, 0.03, -0.97, -0.82, 0.04],
    ]);
    for (const d of [-1, 1]) {
      const x = 1.84 * d;
      shell(
        [
          [-2.3, 0.436, 0.31, 0.02],
          [-1.43, 0.51, 0.43, 0.015],
          [0.41, 0.396, 0.42, 0.18],
          [2.34, 0.33, 0.177, 0.21],
          [4.12, 0.031, 0.037, 0.135],
        ],
        body,
        near ? detailSides : 5,
        x,
      );
      if (near) {
        shell(
          [
            [-1.98, 0.28, 0.15, 0.24],
            [-1.1, 0.375, 0.23, 0.324],
            [0.72, 0.19, 0.135, 0.502],
            [3.4, 0.075, 0.04, 0.265],
          ],
          carbon,
          8,
          x,
        );
        shell(
          [
            [-1.95, 0.09, 0.042, 0.388],
            [-1.22, 0.135, 0.037, 0.557],
            [0.73, 0.074, 0.039, 0.636],
            [2.67, 0.066, 0.048, 0.386],
          ],
          pearl,
          6,
          x,
        );
      }
    }
    sail(2.14, 0.19, -1.37, 0.81, 0.64, 1.33);
    foil(
      [
        [2.06, 0.029, -1.53, 1.26, 0.17],
        [2.56, 0.21, -1.95, 0.1, 0.092],
        [2.78, 0.33, -2.28, -1.2, 0.029],
      ],
      trimColor,
    );
    if (near) {
      for (const k of [-0.54, -0.21, 0.12])
        foil(
          [
            [1.21, 0.27, k, k + 0.14, 0.045],
            [1.57, 0.43, k - 0.22, k - 0.11, 0.039],
          ],
          tint,
          0,
          false,
        );
      lightbar(
        [
          [2.24, 0.136, -1.86, -1.71, 0.055],
          [2.82, 0.395, -2.36, -2.16, 0.032],
        ],
        lamp,
      );
    }
  } else if (kind === 3) {
    foil(
      [
        [0.19, -0.11, -1.41, 2.17, 0.18],
        [1.17, -0.29, -2.08, 0.22, 0.14],
        [2.31, -0.04, -2.28, -0.82, 0.098],
        [2.61, 0.1, -2.5, -2.1, 0.026],
      ],
      body,
    );
    foil(
      [
        [0.37, 0.14, -1.15, 1.06, 0.16],
        [1.26, 0.41, -1.39, 0.37, 0.12],
        [2.23, 0.89, -1.82, -0.64, 0.073],
        [2.39, 1.02, -1.53, -1.29, 0.032],
      ],
      trimColor,
    );
    lightbar(
      [
        [1.15, 0.45, -1.48, -1.28, 0.06],
        [2.24, 0.94, -1.89, -1.61, 0.053],
      ],
      lamp,
    );
    const hoop = (r: number, w: number, z: number, hue: THREE.Color, glow: number) => {
      const m = hi ? 56 : near ? 28 : 12;
      const rows = Array.from({ length: m + 1 }, (_, i) => {
        const t = (-0.2 + (1.4 * i) / m) * Math.PI;
        const point = (dr: number, dz: number): XYZ => [
          (r + dr) * Math.cos(t),
          0.17 + (r + dr) * Math.sin(t),
          z + dz,
        ];
        return [point(-w, -0.06), point(w, -0.06), point(w, 0.055), point(-w, 0.055)];
      });
      loft(rows, hue, { glow, flip: true });
    };
    hoop(1.06, 0.109, -1.74, body, 0);
    if (near) {
      hoop(1.07, 0.036, -1.821, pearl, 1.65);
      foil(
        [
          [0.25, 0.16, 0.85, 2.84, 0.1],
          [1.04, 0.17, 0.31, 1.53, 0.08],
          [1.49, 0.35, 0.29, 0.61, 0.04],
        ],
        body,
      );
      lightbar(
        [
          [1.31, -0.24, -2.18, -2.03, 0.089],
          [2.49, 0.083, -2.55, -2.32, 0.041],
        ],
        signal,
      );
    }
  } else {
    foil(
      [
        [0.39, -0.072, -1.24, 1.8, 0.21],
        [1.6, -0.14, -1.88, 1.05, 0.19],
        [2.58, 0.04, -1.43, 0.96, 0.14],
        [2.91, 0.54, -0.96, 1.32, 0.096],
      ],
      body,
    );
    foil(
      [
        [0.51, 0.19, -0.61, 0.06, 0.143],
        [1.18, 0.94, -1.96, -0.57, 0.12],
        [1.94, 1.14, -2.08, -0.87, 0.11],
        [2.63, 0.95, -1.48, 0.25, 0.096],
        [2.92, 0.55, -0.98, 1.29, 0.082],
      ],
      body,
    );
    lightbar(
      [
        [0.52, 0.22, -0.72, -0.48, 0.052],
        [1.16, 0.98, -2.03, -1.79, 0.073],
        [1.93, 1.177, -2.13, -1.92, 0.056],
        [2.62, 0.965, -1.53, -1.31, 0.058],
        [2.93, 0.53, -1.04, -0.81, 0.05],
      ],
      lamp,
    );
    foil(
      [
        [0.53, -0.016, -1.48, -0.99, 0.14],
        [1.66, -0.091, -1.99, -1.68, 0.09],
        [2.84, 0.419, -1.12, -0.48, 0.068],
      ],
      carbon,
    );
    if (near) {
      foil(
        [
          [1.1, 0.979, -1.56, -0.59, 0.079],
          [1.45, 1.139, -1.7, -0.64, 0.073],
          [1.79, 1.2, -1.89, -0.79, 0.078],
        ],
        trimColor,
      );
      lightbar(
        [
          [0.73, -0.14, -1.62, -1.32, 0.055],
          [1.53, -0.13, -2.07, -1.84, 0.053],
        ],
        signal,
      );
      foil(
        [
          [0.23, 0.145, 1.23, 2.37, 0.13],
          [1.36, 0.19, 1.31, 2.13, 0.093],
          [2.63, 0.51, 0.91, 1.56, 0.067],
        ],
        pearl,
      );
    }
  }
  if (kind === 2) {
    shell(
      [
        [-1.82, 0.29, 0.16, -0.04],
        [-1.73, 0.48, 0.32, 0],
        [-1.45, 0.52, 0.38, 0],
        [-1.24, 0.516, 0.39, 0],
      ],
      slate,
      detailSides,
    );
    shell(
      [
        [-1.865, 0.33, 0.19, 0],
        [-1.77, 0.423, 0.21, 0.018],
      ],
      carbon,
      near ? 8 : 5,
    );
    if (near) {
      const inset = new THREE.Color('#ff5035');
      for (const k of [-1, 0, 1]) {
        shell(
          [
            [-1.88, 0.066, 0.075, 0.022],
            [-1.86, 0.093, 0.11, 0.023],
          ],
          inset,
          4,
          k * 0.188,
          1.9,
        );
        shell(
          [
            [-1.89, 0.053, 0.138, -0.208],
            [-1.71, 0.055, 0.17, -0.225],
          ],
          metal,
          4,
          k * 0.15,
        );
      }
      foil(
        [
          [0.055, 0.23, -1.841, -1.4, 0.055],
          [0.386, 0.256, -1.78, -1.37, 0.093],
          [0.52, 0.13, -1.56, -1.14, 0.041],
        ],
        pearl,
        0,
        false,
      );
      lightbar(
        [
          [0.061, 0.165, -1.855, -1.77, 0.018],
          [0.343, 0.1, -1.819, -1.76, 0.02],
        ],
        lamp,
      );
      foil(
        [
          [1.48, 0.215, -2.23, -1.21, 0.092],
          [1.8, 0.42, -2.02, -1.01, 0.057],
          [2.27, 0.22, -2.13, -1.4, 0.096],
        ],
        tint,
        0,
        false,
      );
      for (const z of [-1.93, -1.73, -1.53]) {
        const y = 0.36 + (z + 1.93) * 0.315;
        foil(
          [
            [1.59, y - 0.032, z, z + 0.082, 0.024],
            [1.84, y + 0.043, z + 0.044, z + 0.12, 0.022],
            [2.09, y - 0.032, z, z + 0.082, 0.023],
          ],
          ice,
          0.78,
          false,
        );
      }
    }
  }
  if (near) {
    for (let i = 0; i < (hi ? 6 : 3); i++) {
      const f = i / (hi ? 6 : 3),
        z = -1.47 + f * 0.75;
      foil(
        [
          [width * 0.72, 0.32 + f * 0.11, z, z + 0.115, 0.068],
          [width * 0.96, 0.177 + f * 0.115, z - 0.19, z - 0.054, 0.04],
        ],
        i === 0 ? signal : slate,
        i === 0 ? 1 : 0,
        false,
      );
    }
    if (hi)
      for (let j = 0; j <= kind; j++) {
        const z = -0.63 + j * 0.15;
        foil(
          [
            [0.48, 0.397, z, z + 0.079, 0.021],
            [0.64, 0.324, z + 0.125, z + 0.196, 0.023],
          ],
          pearl,
          0.25,
          false,
        );
      }
  }
  for (const [x, y, z, w, h] of DRIVES[kind]!) {
    const n = hi ? 32 : near ? 12 : 6;
    const rim = (scale: number, depth: number): XYZ[] =>
      Array.from({ length: n }, (_, i) => {
        const a = ((i + 0.5) * Math.PI * 2) / n;
        return [x + Math.cos(a) * w * scale, y + Math.sin(a) * h * scale, z + depth];
      });
    const side = (a: number, b: number, c: number, d: number, ink: THREE.Color, glow = 0) =>
      loft([rim(a, b), rim(c, d)], ink, { open: true, glow });
    side(1.09, -0.069, 1.22, 0.244, carbon);
    side(0.84, -0.073, 1.09, -0.069, near ? metal : trimColor);
    if (near) {
      side(1.14, 0.045, 1.17, 0.096, trimColor, 0.36);
      side(0.731, -0.071, 0.84, -0.073, ice, 1.9);
      side(0.58, 0.068, 0.731, -0.071, slate);
      if (hi)
        for (let k = 0; k < 16; k++) {
          const p = (angle: number, r: number, dz: number): XYZ => [
            x + Math.cos(angle) * w * r,
            y + Math.sin(angle) * h * r,
            z + dz,
          ];
          const strip = (t: number) => [
            p(t, 0.92, -0.082),
            p(t, 1.09, -0.088),
            p(t, 1.09, 0.034),
            p(t, 0.92, 0.049),
          ];
          loft([strip((k * Math.PI) / 8), strip(((k + 0.6) * Math.PI) / 8)], k % 2 ? metal : slate, {
            flip: true,
          });
        }
    }
    side(0.002, -0.14, near ? 0.589 : 0.869, -0.042, signal, 2.8);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setAttribute('trim', new THREE.Float32BufferAttribute(trim, 1));
  g.setAttribute('travel', new THREE.Float32BufferAttribute(travel, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
