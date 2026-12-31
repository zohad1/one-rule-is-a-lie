import type { PropKind } from '@lie/sim';
import type { BufferGeometry } from 'three/webgpu';
import { look, Shape } from './shape.ts';

const WHITE = look('enamel', '#c9c8bb');
const CREAM = look('enamel', '#b3a88a');
const GREEN = look('enamel', '#6f8474');
const GREY = look('enamel', '#7c8583');
const DARK = look('enamel', '#3b4240');
const STEEL = look('steel');
const IRON = look('steel', '#6d6a64');
const BLACK = look('rubber', '#1c1c1b');
const LEATHER = look('rubber', '#4a2a22');
const SHEET = look('fabric', '#b9b6a8');
const BLANKET = look('fabric', '#5d6f74');
const MATTRESS = look('fabric', '#a08f74');
const WOOD = look('wood');
const PALE = look('wood', '#d8c7a4');
const CARD = look('card');
const GLASS = look('rubber', '#20302c');
const BROWN = look('rubber', '#4b2a12');
const PAPER = look('card', '#fff6dd');

type V3 = [number, number, number];

function wheel(s: Shape, x: number, z: number, r = 0.05) {
  s.at(x, r, z, () => s.cylinder(BLACK, r, 0.025, 0, 0, 0, 14), 0, 0, Math.PI / 2);
  s.box(STEEL, 0.04, 0.05, 0.03, x, r * 2, z, 0.004);
}
function bottle(s: Shape, x: number, y: number, z: number, h = 0.14, l = BROWN) {
  s.lathe(
    l,
    [
      [0, 0],
      [0.028, 0],
      [0.031, 0.006],
      [0.031, h * 0.62],
      [0.012, h * 0.78],
      [0.012, h],
      [0, h],
    ],
    12,
    x,
    y,
    z,
  );
  s.cylinder(WHITE, 0.015, 0.02, x, y + h, z, 10);
}

const MODELS: Record<PropKind, (s: Shape) => void> = {
  bed(s) {
    for (const [z, h] of [
      [-0.97, 1.02],
      [0.97, 0.78],
    ] as const) {
      s.tube(
        CREAM,
        [
          [-0.43, 0.1, z],
          [-0.43, h, z],
          [0.43, h, z],
          [0.43, 0.1, z],
        ],
        0.017,
        10,
        0.09,
      );
      s.tube(
        CREAM,
        [
          [-0.43, 0.42, z],
          [0.43, 0.42, z],
        ],
        0.012,
        8,
      );
      for (let i = -3; i <= 3; i++)
        s.tube(
          CREAM,
          [
            [i * 0.105, 0.42, z],
            [i * 0.105, h, z],
          ],
          0.007,
          6,
        );
      wheel(s, -0.43, z);
      wheel(s, 0.43, z);
    }
    for (const x of [-0.42, 0.42]) s.box(CREAM, 0.03, 0.06, 1.92, x, 0.42, 0);
    for (let i = 0; i < 6; i++) s.box(IRON, 0.8, 0.012, 0.05, 0, 0.44, -0.8 + i * 0.32, 0.003);
    s.box(MATTRESS, 0.84, 0.15, 1.86, 0, 0.535, 0, 0.05);
    s.sheet(SHEET, 8, 6, (u, v) => {
      const x = (u - 0.5) * 0.5;
      const z = -0.72 + (v - 0.5) * 0.32;
      const puff = Math.max(0, (1 - (2 * u - 1) ** 4) * (1 - (2 * v - 1) ** 4));
      return [x, 0.605 + puff * 0.09, z];
    });
    // The blanket was thrown back.
    s.sheet(BLANKET, 22, 26, (u, v) => {
      const over = Math.abs(u - 0.5) * 2;
      const x = (u - 0.5) * 0.98 + Math.sin(v * 9 + u * 4) * 0.012;
      const drop = Math.max(0, over - 0.86) * 1.9;
      const wave = Math.sin(u * 13 + v * 6) * 0.012 + Math.sin(v * 21 - u * 7) * 0.01;
      const fold = v < 0.12 ? Math.sin((v / 0.12) * Math.PI) * 0.05 : 0;
      return [
        x * (1 - drop * 0.12),
        0.63 + wave + fold - drop,
        -0.12 + v * 1.05 + Math.sin(u * 5) * 0.05,
      ];
    });
  },
  locker(s) {
    s.box(GREEN, 0.58, 1.9, 0.54, 0, 0.99, -0.02, 0.008);
    s.box(GREEN, 0.53, 1.82, 0.022, 0, 0.99, 0.262, 0.005);
    for (let i = 0; i < 6; i++)
      for (const y of [1.72, 0.3]) s.box(DARK, 0.26, 0.012, 0.012, 0, y - i * 0.026, 0.27, 0.002);
    s.box(STEEL, 0.022, 0.15, 0.03, 0.2, 1.02, 0.285, 0.004);
    s.box(PAPER, 0.09, 0.045, 0.004, -0.12, 1.45, 0.275, 0);
    for (const x of [-0.24, 0.24])
      for (const z of [-0.24, 0.2]) s.box(DARK, 0.04, 0.06, 0.04, x, 0.03, z);
  },
  cabinet(s) {
    s.box(WHITE, 0.92, 0.8, 0.42, 0, 0.48, 0, 0.008);
    s.box(STEEL, 0.95, 0.03, 0.45, 0, 0.905, 0, 0.006);
    for (let c = 0; c < 2; c++) {
      const x = c ? 0.225 : -0.225;
      s.box(WHITE, 0.42, 0.16, 0.02, x, 0.77, 0.215, 0.004);
      s.box(WHITE, 0.42, 0.54, 0.02, x, 0.4, 0.215, 0.004);
      s.tube(
        STEEL,
        [
          [x - 0.05, 0.77, 0.225],
          [x - 0.05, 0.77, 0.25],
          [x + 0.05, 0.77, 0.25],
          [x + 0.05, 0.77, 0.225],
        ],
        0.005,
        6,
        0.01,
      );
      s.tube(
        STEEL,
        [
          [x * 0.25, 0.48, 0.225],
          [x * 0.25, 0.48, 0.25],
          [x * 0.25, 0.58, 0.25],
          [x * 0.25, 0.58, 0.225],
        ],
        0.005,
        6,
        0.01,
      );
    }
    for (const x of [-0.42, 0.42])
      for (const z of [-0.18, 0.18]) s.box(DARK, 0.035, 0.09, 0.035, x, 0.045, z);
    bottle(s, -0.38, 0.92, -0.12);
    bottle(s, -0.31, 0.92, -0.14, 0.11, GLASS);
    bottle(s, 0.37, 0.92, -0.1, 0.17);
    s.lathe(
      STEEL,
      [
        [0, 0.004],
        [0.05, 0.004],
        [0.085, 0.04],
        [0.09, 0.04],
        [0.055, 0],
        [0, 0],
      ],
      20,
      0.29,
      0.92,
      0.06,
    );
  },
  shelf(s) {
    for (const x of [-0.58, 0.58])
      for (const z of [-0.2, 0.2]) s.box(GREY, 0.035, 1.95, 0.035, x, 0.975, z, 0.004);
    for (const y of [0.12, 0.56, 1.04, 1.5, 1.92]) s.box(GREY, 1.2, 0.025, 0.44, 0, y, 0, 0.004);
    s.box(CARD, 0.42, 0.3, 0.36, -0.32, 0.29, 0, 0.006);
    s.at(0.25, 0.27, 0, () => s.box(CARD, 0.36, 0.26, 0.34, 0, 0, 0, 0.006), 0, 0.15);
    s.box(CARD, 0.34, 0.24, 0.33, 0.33, 0.695, 0, 0.006);
    for (let i = 0; i < 5; i++)
      bottle(
        s,
        -0.48 + i * 0.085,
        0.573,
        -0.08 + (i % 2) * 0.09,
        0.13 + (i % 3) * 0.03,
        i % 2 ? GLASS : BROWN,
      );
    s.at(-0.28, 1.64, 0, () => s.box(CARD, 0.4, 0.25, 0.34, 0, 0, 0, 0.006), 0, -0.1);
    for (let i = 0; i < 4; i++) s.box(SHEET, 0.38, 0.055, 0.32, 0.3, 1.545 + i * 0.058, 0, 0.022);
    bottle(s, 0.5, 1.053, -0.1);
    s.at(0, 2.05, 0, () => s.box(CARD, 0.46, 0.24, 0.36, 0.1, 0, 0, 0.006), 0, 0.2);
  },
  desk(s) {
    s.box(WOOD, 1.5, 0.035, 0.75, 0, 0.7625, 0, 0.008);
    for (const x of [-0.52, 0.52]) {
      s.box(WOOD, 0.42, 0.68, 0.66, x, 0.4, 0, 0.006);
      for (const y of [0.62, 0.42, 0.2]) {
        s.box(WOOD, 0.37, 0.17, 0.018, x, y, -0.336, 0.005);
        s.tube(
          STEEL,
          [
            [x - 0.04, y, -0.345],
            [x - 0.04, y, -0.365],
            [x + 0.04, y, -0.365],
            [x + 0.04, y, -0.345],
          ],
          0.005,
          6,
          0.01,
        );
      }
    }
    s.box(WOOD, 0.62, 0.5, 0.02, 0, 0.5, 0.3, 0.003);
    // An old terminal, papers and a telephone.
    s.at(
      -0.48,
      0.78,
      0.05,
      () => {
        s.box(PALE, 0.38, 0.06, 0.36, 0, 0.03, 0, 0.012);
        s.box(look('rubber', '#a69b7c'), 0.36, 0.3, 0.32, 0, 0.22, 0.02, 0.025);
        s.box(BLACK, 0.29, 0.22, 0.02, 0, 0.23, -0.142, 0.02);
      },
      0,
      0.25,
    );
    for (let i = 0; i < 4; i++)
      s.at(
        0.3 + i * 0.05,
        0.783 + i * 0.003,
        -0.12 + i * 0.05,
        () => s.box(PAPER, 0.21, 0.003, 0.297, 0, 0, 0, 0),
        0,
        i * 0.7,
      );
    s.box(BLACK, 0.2, 0.06, 0.22, 0.58, 0.81, 0.18, 0.02);
    s.tube(
      BLACK,
      [
        [0.5, 0.86, 0.1],
        [0.5, 0.875, 0.18],
        [0.5, 0.86, 0.26],
      ],
      0.02,
      10,
      0.05,
    );
  },
  chair(s) {
    for (const x of [-0.19, 0.19]) {
      s.tube(
        IRON,
        [
          [x, 0, 0.21],
          [x, 0.44, 0.19],
          [x, 0.44, -0.18],
          [x, 0, -0.21],
        ],
        0.012,
        8,
        0.05,
      );
      s.tube(
        IRON,
        [
          [x, 0.44, -0.18],
          [x, 0.9, -0.24],
        ],
        0.012,
        8,
      );
    }
    s.box(LEATHER, 0.42, 0.05, 0.4, 0, 0.47, 0, 0.02);
    s.at(0, 0.76, -0.22, () => s.box(LEATHER, 0.42, 0.24, 0.035, 0, 0, 0, 0.016), 0.12);
  },
  sink(s) {
    s.lathe(
      WHITE,
      [
        [0, 0.78],
        [0.13, 0.78],
        [0.2, 0.86],
        [0.24, 0.92],
        [0.225, 0.92],
        [0.18, 0.865],
        [0.1, 0.81],
        [0, 0.805],
      ],
      24,
      0,
      0,
      0.02,
    );
    s.box(WHITE, 0.6, 0.09, 0.12, 0, 0.9, -0.18, 0.02);
    s.box(WHITE, 0.09, 0.09, 0.42, -0.255, 0.9, 0.02, 0.03);
    s.box(WHITE, 0.09, 0.09, 0.42, 0.255, 0.9, 0.02, 0.03);
    s.box(WHITE, 0.6, 0.09, 0.05, 0, 0.9, 0.225, 0.02);
    s.tube(
      STEEL,
      [
        [0, 0.93, -0.18],
        [0, 1.1, -0.18],
        [0, 1.1, -0.04],
        [0, 1.04, -0.03],
      ],
      0.011,
      10,
      0.05,
    );
    for (const x of [-0.12, 0.12]) {
      s.cylinder(STEEL, 0.018, 0.05, x, 0.97, -0.18);
      s.box(STEEL, 0.07, 0.012, 0.014, x, 1, -0.18, 0.004);
    }
    s.tube(
      IRON,
      [
        [0, 0.8, 0.02],
        [0, 0.5, 0.02],
        [0, 0.42, -0.08],
        [0, 0.42, -0.24],
      ],
      0.02,
      10,
      0.06,
    );
    s.box(IRON, 0.52, 0.72, 0.02, 0, 1.62, -0.235, 0.004);
    s.box(look('steel', '#b9c6c2', { metal: 1 }), 0.47, 0.67, 0.01, 0, 1.62, -0.222, 0.002);
  },
  trolley(s) {
    for (const x of [-0.38, 0.38])
      for (const z of [-0.2, 0.2]) {
        s.tube(
          STEEL,
          [
            [x, 0.1, z],
            [x, 0.95, z],
          ],
          0.011,
          8,
        );
        wheel(s, x, z, 0.045);
      }
    for (const y of [0.32, 0.865]) {
      s.box(STEEL, 0.78, 0.012, 0.44, 0, y, 0, 0.004);
      for (const z of [-0.215, 0.215]) s.box(STEEL, 0.78, 0.035, 0.008, 0, y + 0.015, z, 0.002);
    }
    s.tube(
      STEEL,
      [
        [0.38, 0.92, -0.2],
        [0.46, 0.95, -0.2],
        [0.46, 0.95, 0.2],
        [0.38, 0.92, 0.2],
      ],
      0.01,
      8,
      0.05,
    );
    for (let i = 0; i < 4; i++)
      s.at(
        -0.3 + i * 0.05,
        0.877,
        -0.02,
        () =>
          s.tube(
            STEEL,
            [
              [0, 0, -0.08],
              [0, 0.004, 0.08],
            ],
            0.0035,
            5,
          ),
        0,
        i * 0.1,
      );
    s.lathe(
      STEEL,
      [
        [0, 0.003],
        [0.06, 0.003],
        [0.1, 0.05],
        [0.106, 0.05],
        [0.066, 0],
        [0, 0],
      ],
      18,
      0.26,
      0.872,
      -0.08,
    );
    s.box(SHEET, 0.3, 0.06, 0.28, -0.18, 0.36, 0, 0.025);
    bottle(s, 0.12, 0.326, 0.05, 0.2, GLASS);
  },
  wheelchair(s) {
    for (const x of [-0.29, 0.29]) {
      const ring = (r: number, y: number, z: number, t: number, l = BLACK) => {
        const pts: V3[] = [];
        for (let i = 0; i <= 28; i++)
          pts.push([x, y + Math.sin((i / 28) * 6.2832) * r, z + Math.cos((i / 28) * 6.2832) * r]);
        s.tube(l, pts, t, 6, 0);
      };
      ring(0.29, 0.31, -0.1, 0.014);
      ring(0.25, 0.31, -0.1, 0.006, STEEL);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI;
        s.tube(
          STEEL,
          [
            [x, 0.31 + Math.sin(a) * 0.28, -0.1 + Math.cos(a) * 0.28],
            [x, 0.31 - Math.sin(a) * 0.28, -0.1 - Math.cos(a) * 0.28],
          ],
          0.002,
          4,
        );
      }
      ring(0.07, 0.085, 0.3, 0.012);
      const i = x * 0.86;
      s.tube(
        STEEL,
        [
          [i, 0.5, 0.26],
          [i, 0.5, -0.24],
          [i, 0.95, -0.27],
          [i, 0.95, -0.38],
        ],
        0.011,
        8,
        0.04,
      );
      s.tube(
        STEEL,
        [
          [i, 0.5, 0.26],
          [i, 0.16, 0.36],
          [i, 0.14, 0.42],
        ],
        0.011,
        8,
        0.05,
      );
      s.tube(
        STEEL,
        [
          [i, 0.7, -0.22],
          [i, 0.7, 0.12],
          [i, 0.5, 0.14],
        ],
        0.011,
        8,
        0.05,
      );
      s.box(BLACK, 0.05, 0.03, 0.26, i, 0.72, -0.04, 0.012);
      s.box(IRON, 0.16, 0.012, 0.12, i * 0.6, 0.12, 0.42, 0.004);
    }
    s.sheet(LEATHER, 10, 6, (u, v) => [
      (u - 0.5) * 0.5,
      0.5 - Math.sin(u * Math.PI) * 0.045,
      -0.22 + v * 0.46,
    ]);
    s.sheet(LEATHER, 10, 6, (u, v) => [
      (u - 0.5) * 0.5,
      0.94 - v * 0.42,
      -0.25 - Math.sin(u * Math.PI) * 0.04,
    ]);
  },
  table(s) {
    s.box(STEEL, 0.5, 0.07, 0.85, 0, 0.045, 0.05, 0.02);
    s.lathe(
      STEEL,
      [
        [0.16, 0.08],
        [0.13, 0.12],
        [0.13, 0.42],
        [0.1, 0.44],
        [0.1, 0.72],
        [0.17, 0.76],
      ],
      20,
    );
    s.box(IRON, 0.6, 0.05, 1.7, 0, 0.8, 0, 0.01);
    for (const [z, d, tilt] of [
      [-0.8, 0.36, 0.18],
      [-0.2, 0.78, 0],
      [0.55, 0.68, 0],
    ] as const)
      s.at(0, 0.865, z, () => s.box(BLACK, 0.58, 0.085, d, 0, 0, 0, 0.03), tilt);
    for (const x of [-0.33, 0.33]) s.box(STEEL, 0.012, 0.03, 1.4, x, 0.8, 0, 0.003);
    for (const [z, x] of [
      [-0.35, 0],
      [0.3, 0],
      [0.7, 0],
    ] as const)
      s.box(LEATHER, 0.64, 0.014, 0.05, x, 0.913, z, 0.005);
    s.sheet(SHEET, 14, 14, (u, v) => {
      const over = Math.max(0, Math.abs(u - 0.45) * 2 - 0.62) * 1.4;
      return [
        (u - 0.45) * 0.86 * (1 - over * 0.25),
        0.925 - over + Math.sin(u * 17 + v * 8) * 0.008,
        0.1 + v * 0.8 + Math.sin(u * 6) * 0.04,
      ];
    });
  },
  drawers(s) {
    s.box(STEEL, 2.4, 2.05, 0.82, 0, 1.025, -0.03, 0.01);
    for (let c = 0; c < 3; c++)
      for (let r = 0; r < 3; r++) {
        const x = (c - 1) * 0.78;
        const y = 0.4 + r * 0.64;
        const out = c === 2 && r === 1 ? 0.035 : 0;
        s.box(STEEL, 0.72, 0.58, 0.05, x, y, 0.4 + out, 0.012);
        s.box(IRON, 0.15, 0.05, 0.03, x + 0.24, y, 0.435 + out, 0.006);
        s.tube(
          STEEL,
          [
            [x + 0.18, y, 0.45 + out],
            [x + 0.3, y, 0.47 + out],
          ],
          0.012,
          8,
        );
        s.box(PAPER, 0.12, 0.06, 0.004, x - 0.2, y + 0.18, 0.427 + out, 0);
        for (const h of [-0.18, 0.18])
          s.box(IRON, 0.035, 0.09, 0.03, x - 0.35, y + h, 0.42 + out, 0.006);
      }
  },
  washer(s) {
    s.box(CREAM, 0.78, 0.98, 0.72, 0, 0.51, -0.03, 0.02);
    s.box(STEEL, 0.8, 0.025, 0.76, 0, 1.01, -0.02, 0.005);
    s.at(
      0,
      0.48,
      0.335,
      () => {
        s.lathe(
          STEEL,
          [
            [0.18, 0.05],
            [0.25, 0.06],
            [0.27, 0.02],
            [0.27, 0],
          ],
          28,
        );
        s.lathe(
          look('rubber', '#0f1614'),
          [
            [0.19, 0.045],
            [0.12, 0.015],
            [0, 0.005],
          ].map(([a, b]) => [a!, b!]) as [number, number][],
          28,
        );
      },
      Math.PI / 2,
    );
    s.box(DARK, 0.7, 0.13, 0.015, 0, 0.9, 0.335, 0.004);
    for (const x of [-0.26, -0.14])
      s.at(x, 0.9, 0.35, () => s.cylinder(STEEL, 0.03, 0.03), Math.PI / 2);
    s.box(look('enamel', '#c23a1c'), 0.03, 0.03, 0.012, 0.27, 0.9, 0.345, 0.004);
  },
  generator(s) {
    s.box(DARK, 1.88, 0.12, 0.9, 0, 0.07, 0, 0.015);
    s.box(look('enamel', '#8d6a22'), 0.95, 0.72, 0.62, 0.3, 0.52, 0, 0.03);
    for (let i = 0; i < 7; i++) s.box(DARK, 0.018, 0.5, 0.64, -0.06 + i * 0.12, 0.52, 0, 0.004);
    s.at(
      -0.45,
      0.5,
      0,
      () => {
        s.lathe(
          look('enamel', '#54605a'),
          [
            [0, -0.32],
            [0.24, -0.32],
            [0.3, -0.27],
            [0.3, 0.27],
            [0.24, 0.32],
            [0, 0.32],
          ],
          24,
        );
        for (let i = 0; i < 9; i++)
          s.lathe(
            IRON,
            [
              [0.3, -0.24 + i * 0.06],
              [0.325, -0.235 + i * 0.06],
              [0.325, -0.215 + i * 0.06],
              [0.3, -0.21 + i * 0.06],
            ],
            24,
          );
      },
      0,
      0,
      Math.PI / 2,
    );
    for (let i = 0; i < 4; i++) {
      s.cylinder(IRON, 0.06, 0.16, 0 + i * 0.2, 0.95, -0.08);
      s.tube(
        IRON,
        [
          [i * 0.2, 1.0, -0.08],
          [i * 0.2, 1.1, -0.08],
          [0.85, 1.1, -0.2],
        ],
        0.024,
        8,
        0.05,
      );
    }
    s.tube(
      IRON,
      [
        [0.6, 1.1, -0.2],
        [0.85, 1.1, -0.2],
        [0.85, 2.88, -0.3],
      ],
      0.055,
      12,
      0.14,
    );
    s.box(GREY, 0.42, 0.42, 0.12, 0.45, 1.05, 0.32, 0.01);
    s.at(0.36, 1.12, 0.385, () => s.cylinder(WHITE, 0.055, 0.02, 0, 0, 0, 20), Math.PI / 2);
    s.box(look('enamel', '#c23a1c', { glow: 3 }), 0.035, 0.035, 0.02, 0.56, 1.14, 0.385, 0.006);
    s.at(
      0.5,
      1,
      0.4,
      () =>
        s.tube(
          look('enamel', '#c23a1c'),
          [
            [0, 0, 0],
            [0, 0.14, 0.1],
          ],
          0.014,
          8,
        ),
      0.3,
    );
    s.tube(
      BLACK,
      [
        [-0.7, 0.75, 0.2],
        [-0.86, 0.9, 0.24],
        [-0.88, 0.3, 0.38],
        [-0.4, 0.14, 0.44],
        [0.3, 0.14, 0.44],
        [0.4, 0.85, 0.36],
      ],
      0.018,
      8,
      0.12,
    );
  },
  crate(s) {
    s.box(WOOD, 0.58, 0.54, 0.58, 0, 0.31, 0, 0.004);
    for (const z of [-0.3, 0.3]) {
      for (const y of [0.08, 0.31, 0.545]) s.box(PALE, 0.62, 0.13, 0.022, 0, y, z, 0.005);
      for (const x of [-0.27, 0.27]) s.box(WOOD, 0.08, 0.58, 0.022, x, 0.31, z * 1.07, 0.005);
    }
    for (const x of [-0.3, 0.3])
      for (const y of [0.08, 0.31, 0.545]) s.box(PALE, 0.022, 0.13, 0.6, x, y, 0, 0.005);
    for (let i = 0; i < 4; i++) s.box(PALE, 0.62, 0.02, 0.145, 0, 0.61, -0.235 + i * 0.157, 0.005);
  },
  drip(s) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      s.tube(
        STEEL,
        [
          [0, 0.1, 0],
          [Math.cos(a) * 0.17, 0.06, Math.sin(a) * 0.17],
        ],
        0.012,
        8,
      );
      s.at(
        Math.cos(a) * 0.17,
        0.025,
        Math.sin(a) * 0.17,
        () => s.cylinder(BLACK, 0.025, 0.02),
        0,
        -a,
        Math.PI / 2,
      );
    }
    s.tube(
      STEEL,
      [
        [0, 0.08, 0],
        [0, 1.9, 0],
      ],
      0.012,
      8,
    );
    s.tube(
      STEEL,
      [
        [-0.14, 1.86, 0],
        [-0.12, 1.9, 0],
        [0.12, 1.9, 0],
        [0.14, 1.86, 0],
      ],
      0.006,
      6,
      0.02,
    );
    s.box(look('rubber', '#8c1a14'), 0.13, 0.2, 0.045, -0.13, 1.72, 0, 0.03);
    s.tube(
      look('rubber', '#5c120e'),
      [
        [-0.13, 1.62, 0],
        [-0.12, 1.2, 0.04],
        [0.06, 0.95, 0.08],
        [0.1, 1.25, 0.05],
      ],
      0.004,
      5,
      0.2,
    );
  },
  bench(s) {
    for (const x of [-0.7, 0.7]) {
      s.tube(
        IRON,
        [
          [x, 0, 0.2],
          [x, 0.42, 0.18],
          [x, 0.42, -0.16],
          [x, 0, -0.18],
        ],
        0.016,
        8,
        0.05,
      );
      s.tube(
        IRON,
        [
          [x, 0.42, -0.16],
          [x, 0.86, -0.23],
        ],
        0.016,
        8,
      );
    }
    for (let i = 0; i < 4; i++) s.box(WOOD, 1.7, 0.025, 0.085, 0, 0.45, -0.13 + i * 0.1, 0.008);
    for (let i = 0; i < 3; i++)
      s.at(
        0,
        0.58 + i * 0.12,
        -0.185 - i * 0.018,
        () => s.box(WOOD, 1.7, 0.09, 0.022, 0, 0, 0, 0.008),
        0.15,
      );
  },
  radiator(s) {
    for (let i = 0; i < 10; i++) s.box(WHITE, 0.075, 0.6, 0.12, -0.45 + i * 0.1, 0.42, 0, 0.03);
    for (const y of [0.18, 0.66])
      s.at(0, y, 0, () => s.cylinder(WHITE, 0.028, 1.04), 0, 0, Math.PI / 2);
    s.tube(
      WHITE,
      [
        [0.5, 0.18, 0],
        [0.56, 0.18, 0],
        [0.56, 0, 0],
      ],
      0.014,
      8,
      0.04,
    );
    s.cylinder(IRON, 0.03, 0.05, 0.56, 0.68, 0);
  },
  screens(s) {
    s.box(WOOD, 3.5, 0.04, 0.8, 0, 0.76, 0.05, 0.008);
    for (const x of [-1.6, -0.55, 0.55, 1.6]) s.box(GREY, 0.05, 0.74, 0.7, x, 0.37, 0.03, 0.006);
    s.box(GREY, 3.4, 0.5, 0.03, 0, 0.5, -0.3, 0.004);
    for (const m of MONITORS) {
      s.at(
        m.x,
        m.y,
        m.z,
        () => {
          const b = m.main ? 0.075 : 0.04;
          s.box(
            look('rubber', m.main ? '#6f6a5a' : '#3d3f3c'),
            m.w + b * 2,
            m.h + b * 2,
            0.1,
            0,
            0,
            -0.055,
            0.02,
          );
          s.box(BLACK, m.w + 0.03, m.h + 0.03, 0.02, 0, 0, -0.012, 0.012);
          s.box(look('rubber', '#33342f'), m.w * 0.85, m.h * 0.85, 0.24, 0, 0, -0.2, 0.05);
          s.box(
            look('enamel', '#c23a1c', { glow: 1 }),
            0.012,
            0.012,
            0.01,
            m.w / 2 + b / 2,
            -m.h / 2 - b / 2,
            0,
            0.003,
          );
        },
        m.tilt,
        m.turn,
      );
    }
    // The keyboard of the recorder, cables, a mug and tapes.
    s.box(DARK, 0.62, 0.05, 0.22, 0, 0.805, 0.3, 0.012);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 11; c++)
        s.box(
          look('rubber', r === 0 && c < 7 ? '#a48a4a' : '#77756b'),
          0.036,
          0.018,
          0.036,
          -0.24 + c * 0.048,
          0.838,
          0.24 + r * 0.055,
          0.006,
        );
    s.lathe(
      WHITE,
      [
        [0, 0],
        [0.036, 0],
        [0.04, 0.09],
        [0.035, 0.09],
        [0.032, 0.01],
        [0, 0.01],
      ],
      18,
      0.62,
      0.78,
      0.3,
    );
    for (let i = 0; i < 5; i++)
      s.at(
        1.35,
        0.795 + i * 0.027,
        0.22,
        () => s.box(BLACK, 0.19, 0.025, 0.105, 0, 0, 0, 0.004),
        0,
        i * 0.13,
      );
    for (const x of [-1.3, -0.9, 0.9, 1.3])
      s.tube(
        BLACK,
        [
          [x, 1.1, -0.3],
          [x * 0.95, 0.9, -0.34],
          [x * 0.8, 0.3, -0.36],
          [x * 0.3, 0.05, -0.36],
        ],
        0.008,
        6,
        0.15,
      );
  },
  panel(s) {
    s.box(GREY, 0.56, 0.86, 0.1, 0, 1.38, -0.02, 0.012);
    s.box(DARK, 0.48, 0.3, 0.02, 0, 1.58, 0.03, 0.004);
    for (let i = 0; i < 6; i++) {
      s.box(BLACK, 0.055, 0.2, 0.03, -0.19 + i * 0.076, 1.58, 0.045, 0.008);
    }
    s.at(
      0,
      1.18,
      0.035,
      () =>
        s.lathe(
          look('enamel', '#c9b04a'),
          [
            [0.09, 0],
            [0.09, 0.012],
            [0.07, 0.016],
            [0, 0.016],
          ],
          24,
        ),
      Math.PI / 2,
    );
    s.at(
      0,
      1.18,
      0.05,
      () =>
        s.lathe(
          look('enamel', '#b3261a'),
          [
            [0.055, 0],
            [0.055, 0.028],
            [0.045, 0.036],
            [0, 0.036],
          ],
          24,
        ),
      Math.PI / 2,
    );
    s.tube(
      IRON,
      [
        [0.2, 1.8, 0],
        [0.2, 2.4, 0],
      ],
      0.02,
      8,
    );
  },
  bin(s) {
    s.lathe(
      GREY,
      [
        [0, 0.01],
        [0.15, 0.01],
        [0.17, 0.5],
        [0.175, 0.5],
        [0.155, 0],
        [0, 0],
      ],
      22,
    );
    s.at(
      0.04,
      0.52,
      0,
      () =>
        s.lathe(
          GREY,
          [
            [0.185, 0],
            [0.17, 0.035],
            [0.05, 0.05],
            [0, 0.05],
          ],
          22,
        ),
      0.12,
    );
  },
};

export interface Monitor {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  tilt: number;
  turn: number;
  main: boolean;
}
/** Where the pictures of the cameras are, on the desk in the camera room. */
export const MONITORS: Monitor[] = [
  { x: 0, y: 1.36, z: -0.05, w: 0.88, h: 0.66, tilt: -0.05, turn: 0, main: true },
  ...[-1, 1].flatMap((s) =>
    [0, 1, 2].map((i) => {
      const col = i === 2 ? 1 : 0;
      const row = i === 1 ? 1 : 0;
      return {
        x: s * (0.86 + col * 0.5),
        y: 1.1 + row * 0.44 + col * 0.22,
        z: -0.02 + col * 0.12,
        w: 0.42,
        h: 0.315,
        tilt: row ? 0.05 : -0.05,
        turn: -s * (0.2 + col * 0.2),
        main: false,
      };
    }),
  ),
];

export function propGeometry(kind: PropKind): BufferGeometry {
  const s = new Shape();
  MODELS[kind](s);
  return s.geometry();
}

/** A fuse as big as a hand, with a copper cap on both ends. */
export function fuseGeometry() {
  const s = new Shape();
  const copper = look('steel', '#ff9a4a');
  s.at(
    0,
    0.045,
    0,
    () => {
      s.cylinder(look('rubber', '#e8d9a0', { glow: 1 }), 0.03, 0.15, 0, 0, 0, 18);
      for (const y of [-0.095, 0.095]) s.cylinder(copper, 0.037, 0.045, 0, y, 0, 18);
    },
    0,
    0,
    Math.PI / 2,
  );
  return s.geometry();
}
