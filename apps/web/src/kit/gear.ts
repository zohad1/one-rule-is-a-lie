import { look, Shape } from './shape.ts';

const BLACK = look('rubber', '#2a2a28');
const STEEL = look('steel', '#b9b6ac');
const RUBBER = look('rubber', '#1c1c1b');
const GLOVE = look('fabric', '#26221d');

function torch(s: Shape) {
  // It points to -z.
  s.at(
    0,
    0,
    0,
    () => {
      s.lathe(
        look('enamel', '#8f2a1a'),
        [
          [0, -0.1],
          [0.017, -0.1],
          [0.019, -0.096],
          [0.019, 0.05],
          [0.021, 0.056],
          [0.031, 0.085],
          [0.033, 0.09],
        ],
        20,
      );
      s.lathe(
        STEEL,
        [
          [0.033, 0.088],
          [0.036, 0.09],
          [0.036, 0.112],
          [0.033, 0.115],
          [0.029, 0.112],
          [0.012, 0.094],
          [0, 0.094],
        ],
        20,
      );
      s.cylinder(look('card', '#ffe9c4', { glow: 1 }), 0.012, 0.004, 0, 0.098, 0, 12);
      for (const y of [-0.08, -0.06, -0.04]) s.cylinder(BLACK, 0.0205, 0.009, 0, y, 0, 20, 0.002);
    },
    -Math.PI / 2,
  );
  s.box(BLACK, 0.012, 0.008, 0.026, 0, 0.021, 0.0, 0.003);
}

/** The torch in the hand of a friend. */
export function torchGeometry() {
  const s = new Shape();
  torch(s);
  return s.geometry();
}

/** The own hand with the torch, right in front of the eye. */
export function handGeometry(coat: string) {
  const s = new Shape();
  torch(s);
  const cloth = look('fabric', coat);
  // Four fingers go around the handle, the thumb lies on top.
  for (let i = 0; i < 4; i++) {
    const z = 0.004 + i * 0.0235;
    const r = 0.0305 - (i === 3 ? 0.002 : 0);
    s.tube(
      GLOVE,
      Array.from({ length: 8 }, (_, k) => {
        const a = -2.5 + k * 0.56;
        return [Math.sin(a) * r, -Math.cos(a) * r * 0.98 - 0.001, z - Math.sin(k) * 0.001] as [
          number,
          number,
          number,
        ];
      }),
      0.0126 - (i === 3 ? 0.001 : 0),
      10,
      0,
    );
  }
  s.tube(
    GLOVE,
    [
      [0.036, -0.012, 0.085],
      [0.03, 0.016, 0.055],
      [0.012, 0.031, 0.02],
      [0.004, 0.031, 0.0],
    ],
    0.0122,
    10,
    0.03,
  );
  // Palm, cuff and sleeve run back to the elbow.
  s.tube(
    GLOVE,
    [
      [0.03, -0.004, 0.03],
      [0.034, -0.012, 0.09],
      [0.03, -0.022, 0.14],
    ],
    0.03,
    14,
    0.04,
  );
  s.tube(
    GLOVE,
    [
      [0.03, -0.022, 0.135],
      [0.034, -0.03, 0.175],
    ],
    0.037,
    16,
    0,
  );
  s.tube(
    cloth,
    [
      [0.033, -0.028, 0.17],
      [0.05, -0.06, 0.3],
      [0.085, -0.13, 0.5],
    ],
    0.045,
    18,
    0.08,
  );
  return s.geometry();
}

/** A small screen for the pocket. The picture itself is a mesh of its own. */
export const POCKET = { w: 0.128, h: 0.096 };
export function pocketGeometry() {
  const s = new Shape();
  s.box(look('rubber', '#5f5c4e'), 0.16, 0.15, 0.03, 0, -0.012, -0.018, 0.008);
  s.box(BLACK, 0.136, 0.104, 0.006, 0, 0, -0.003, 0.004);
  s.cylinder(STEEL, 0.003, 0.14, 0.066, 0.12, -0.02, 8);
  for (const x of [-0.05, -0.03, -0.01])
    s.box(look('enamel', '#a5381f'), 0.012, 0.008, 0.008, x, -0.069, 0, 0.002);
  for (let i = 0; i < 4; i++)
    s.tube(
      GLOVE,
      [
        [-0.085, -0.075 + i * 0.024, -0.045],
        [-0.088, -0.07 + i * 0.024, -0.01],
        [-0.062, -0.07 + i * 0.024, 0.004],
      ],
      0.0115,
      8,
      0.02,
    );
  return s.geometry();
}

/** What a player wears on the head. The place is relative to the head bone. */
export function hatGeometry(outfit: string, trim: string, cap: string) {
  const s = new Shape();
  const y = 0.115;
  const z = 0.012;
  if (outfit === 'service' || outfit === 'warden') {
    // A hard hat with a rim and three ribs. The warden has a peaked cap.
    const shell = look('enamel', outfit === 'service' ? '#c8922a' : '#23261b');
    if (outfit === 'service') {
      s.lathe(
        shell,
        [
          [0.142, -0.006],
          [0.14, 0.004],
          [0.122, 0.012],
          [0.119, 0.05],
          [0.1, 0.095],
          [0.06, 0.12],
          [0, 0.128],
        ],
        28,
        0,
        y,
        z,
      );
      for (const x of [-0.045, 0, 0.045])
        s.tube(
          shell,
          [
            [x, y + 0.04, z - 0.118],
            [x, y + 0.115, z - 0.06],
            [x, y + 0.129 - Math.abs(x) * 0.25, z],
            [x, y + 0.115, z + 0.06],
            [x, y + 0.04, z + 0.118],
          ],
          0.008,
          8,
          0.06,
        );
      s.box(BLACK, 0.05, 0.036, 0.024, 0, y + 0.045, z - 0.128, 0.006);
      s.cylinder(STEEL, 0.004, 0.02, 0, y + 0.045, z - 0.142, 10);
    } else {
      s.lathe(
        shell,
        [
          [0.114, -0.012],
          [0.116, 0.03],
          [0.142, 0.056],
          [0.138, 0.068],
          [0, 0.082],
        ],
        28,
        0,
        y,
        z,
      );
      s.lathe(
        look('enamel', '#b38b3c'),
        [
          [0.1165, 0.0],
          [0.1185, 0.002],
          [0.1185, 0.016],
          [0.1165, 0.018],
        ],
        28,
        0,
        y,
        z,
      );
      s.box(RUBBER, 0.17, 0.01, 0.07, 0, y - 0.012, z - 0.13, 0.004);
      s.box(STEEL, 0.034, 0.04, 0.008, 0, y + 0.036, z - 0.128, 0.003);
    }
  } else if (outfit === 'porter') {
    s.lathe(
      look('fabric', cap),
      [
        [0.111, -0.02],
        [0.114, 0.066],
        [0.11, 0.076],
        [0, 0.082],
      ],
      26,
      0,
      y,
      z,
    );
    s.lathe(
      look('fabric', trim),
      [
        [0.113, -0.02],
        [0.1165, -0.018],
        [0.1165, 0.004],
        [0.113, 0.006],
      ],
      26,
      0,
      y,
      z,
    );
    s.cylinder(STEEL, 0.01, 0.008, 0, y + 0.084, z, 12);
  } else if (outfit === 'surgeon') {
    // The mirror of a head lamp.
    s.lathe(
      look('fabric', '#6f4a2c'),
      [
        [0.111, 0],
        [0.1145, 0.002],
        [0.1145, 0.02],
        [0.111, 0.022],
      ],
      26,
      0,
      y - 0.02,
      z,
    );
    s.at(
      0,
      y + 0.012,
      z - 0.125,
      () => {
        s.lathe(
          STEEL,
          [
            [0.008, 0],
            [0.03, 0.004],
            [0.044, 0.014],
            [0.046, 0.013],
            [0.032, 0.0],
            [0.008, -0.004],
          ],
          24,
        );
      },
      -Math.PI / 2 + 0.35,
    );
  } else if (outfit === 'orderly') {
    s.lathe(
      look('fabric', '#cfcabb'),
      [
        [0.112, -0.03],
        [0.114, 0.0],
        [0.124, 0.03],
        [0.116, 0.07],
        [0.07, 0.09],
        [0, 0.094],
      ],
      26,
      0,
      y,
      z,
    );
  } else if (outfit === 'patient') {
    // Bandages and a wire crown from the old treatment room.
    for (let i = 0; i < 4; i++)
      s.lathe(
        look('fabric', '#a89a80'),
        [
          [0.108, 0],
          [0.114, 0.004],
          [0.115, 0.016],
          [0.108, 0.022],
        ],
        24,
        0,
        y - 0.03 + i * 0.018,
        z + (i % 2) * 0.004,
      );
    s.lathe(
      STEEL,
      [
        [0.119, 0],
        [0.123, 0.001],
        [0.123, 0.009],
        [0.119, 0.01],
      ],
      28,
      0,
      y - 0.004,
      z,
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      s.cylinder(BLACK, 0.012, 0.03, Math.sin(a) * 0.124, y + 0.002, z + Math.cos(a) * 0.124, 10);
      s.tube(
        look('rubber', i % 2 ? '#6e1d14' : '#26343c'),
        [
          [Math.sin(a) * 0.126, y + 0.018, z + Math.cos(a) * 0.126],
          [Math.sin(a) * 0.09, y + 0.09, z + Math.cos(a) * 0.09],
          [0, y + 0.105, z + 0.02],
          [0, y + 0.02, z + 0.15],
        ],
        0.0035,
        6,
        0.05,
      );
    }
  }
  return s.vertices ? s.geometry() : undefined;
}
