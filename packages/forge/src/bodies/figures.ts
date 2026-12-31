import { type Part, STUFF, type V3 } from './field.ts';

/** Every body has the same bones, so one animation works for all of them. */
export const BONES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'jaw',
  'armL',
  'foreL',
  'handL',
  'armR',
  'foreR',
  'handR',
  'legL',
  'shinL',
  'footL',
  'legR',
  'shinR',
  'footR',
] as const;
export const PARENT = [-1, 0, 1, 2, 3, 4, 2, 6, 7, 2, 9, 10, 0, 12, 13, 0, 15, 16];

export interface Figure {
  name: string;
  joints: Record<string, V3>;
  parts: Part[];
  grid: number;
  triangles: number;
}

class Maker {
  parts: Part[] = [];
  joints: Record<string, V3> = {};
  /** Left is +x. The figure looks to -z, like a camera. */
  joint(name: string, p: V3) {
    if (name.endsWith('*')) {
      const n = name.slice(0, -1);
      this.joints[`${n}L`] = p;
      this.joints[`${n}R`] = [-p[0], p[1], p[2]];
    } else this.joints[name] = p;
  }
  cone(
    bone: string,
    stuff: number,
    a: V3,
    b: V3,
    ra: number,
    rb: number,
    soft = 0.03,
    more: Partial<Part> = {},
  ) {
    if (bone.endsWith('*')) {
      const n = bone.slice(0, -1);
      this.parts.push({ a, b, ra, rb, soft, stuff, bone: `${n}L`, ...more });
      this.parts.push({
        a: [-a[0], a[1], a[2]],
        b: [-b[0], b[1], b[2]],
        ra,
        rb,
        soft,
        stuff,
        bone: `${n}R`,
        ...more,
      });
    } else this.parts.push({ a, b, ra, rb, soft, stuff, bone, ...more });
  }
  /** A belt, a band or a bandage: a ring that lies flat, with two radii. */
  ring(bone: string, stuff: number, at: V3, rx: number, rz: number, thick: number, soft = 0.004) {
    const n = 14;
    const p = (i: number): V3 => {
      const a = (i / n) * Math.PI * 2;
      return [at[0] + Math.sin(a) * rx, at[1], at[2] + Math.cos(a) * rz];
    };
    for (let i = 0; i < n; i++) this.cone(bone, stuff, p(i), p(i + 1), thick, thick, soft);
  }
  /** The same on both sides of a middle bone. */
  pair(
    bone: string,
    stuff: number,
    a: V3,
    b: V3,
    ra: number,
    rb: number,
    soft = 0.03,
    more: Partial<Part> = {},
  ) {
    this.cone(bone, stuff, a, b, ra, rb, soft, more);
    this.cone(bone, stuff, [-a[0], a[1], a[2]], [-b[0], b[1], b[2]], ra, rb, soft, more);
  }
}

function worker(): Figure {
  const m = new Maker();
  const { coat, trim, cap, dark, legs, glass } = STUFF;
  m.joint('hips', [0, 0.95, 0]);
  m.joint('spine', [0, 1.06, 0]);
  m.joint('chest', [0, 1.23, 0]);
  m.joint('neck', [0, 1.46, 0.01]);
  m.joint('head', [0, 1.55, 0]);
  m.joint('jaw', [0, 1.57, -0.02]);
  m.joint('arm*', [0.175, 1.41, 0.01]);
  m.joint('fore*', [0.225, 1.13, 0.015]);
  m.joint('hand*', [0.25, 0.87, -0.015]);
  m.joint('leg*', [0.09, 0.92, 0]);
  m.joint('shin*', [0.105, 0.5, -0.005]);
  m.joint('foot*', [0.11, 0.1, 0.02]);
  // A boiler suit: chest, waist, seat.
  m.cone('hips', legs, [-0.065, 0.95, 0.008], [0.065, 0.95, 0.008], 0.115, 0.115, 0.05);
  m.cone('spine', coat, [-0.03, 1.03, 0], [-0.03, 1.12, 0], 0.112, 0.118, 0.05, { flat: 0.9 });
  m.cone('spine', coat, [0.03, 1.03, 0], [0.03, 1.12, 0], 0.112, 0.118, 0.05, { flat: 0.9 });
  m.cone('chest', coat, [-0.065, 1.3, -0.005], [0.065, 1.3, -0.005], 0.118, 0.118, 0.07);
  m.cone('chest', coat, [-0.12, 1.415, 0.01], [0.12, 1.415, 0.01], 0.064, 0.064, 0.05);
  m.cone('neck', coat, [0, 1.44, 0.012], [0, 1.485, 0.012], 0.077, 0.068, 0.04);
  // Collar, zip and chest pocket.
  m.ring('neck', coat, [0, 1.485, 0.008], 0.066, 0.066, 0.014, 0.01);
  m.cone('chest', trim, [0, 1.44, -0.082], [0, 1.2, -0.121], 0.007, 0.007, 0.003);
  m.cone('chest', coat, [0.05, 1.335, -0.118], [0.1, 1.33, -0.104], 0.022, 0.022, 0.004);
  // Belt with a buckle and two pouches.
  m.ring('spine', dark, [0, 1.035, 0.002], 0.142, 0.112, 0.021, 0.004);
  m.cone('spine', trim, [-0.018, 1.035, -0.122], [0.018, 1.035, -0.122], 0.018, 0.018, 0.002);
  m.cone('spine', dark, [0.135, 1.0, -0.04], [0.135, 0.955, -0.035], 0.036, 0.034, 0.006);
  m.cone('spine', dark, [-0.137, 1.0, 0.02], [-0.137, 0.95, 0.02], 0.034, 0.036, 0.006);
  // Harness over the shoulders and around the chest.
  for (const s of [-1, 1]) {
    let last: V3 | undefined;
    for (const q of [
      [0.075, 1.04, -0.108],
      [0.083, 1.2, -0.123],
      [0.088, 1.33, -0.124],
      [0.09, 1.43, -0.07],
      [0.09, 1.478, 0.01],
      [0.085, 1.43, 0.08],
      [0.07, 1.3, 0.12],
      [0.06, 1.05, 0.11],
    ] as V3[]) {
      const p: V3 = [q[0] * s, q[1], q[2]];
      if (last) m.cone(q[1] < 1.15 ? 'spine' : 'chest', dark, last, p, 0.0125, 0.0125, 0.003);
      last = p;
    }
  }
  // Sleeves with a reflecting band, and gloves.
  m.cone('arm*', coat, [0.17, 1.405, 0.01], [0.225, 1.14, 0.015], 0.06, 0.05, 0.035);
  m.cone('fore*', coat, [0.225, 1.135, 0.015], [0.245, 0.94, -0.005], 0.05, 0.041, 0.03);
  m.ring('arm*', trim, [0.201, 1.255, 0.013], 0.052, 0.052, 0.0085, 0.002);
  m.ring('arm*', trim, [0.206, 1.232, 0.013], 0.0515, 0.0515, 0.0085, 0.002);
  m.cone('fore*', dark, [0.245, 0.935, -0.006], [0.25, 0.885, -0.012], 0.042, 0.034, 0.006);
  m.cone('hand*', dark, [0.25, 0.87, -0.015], [0.252, 0.815, -0.02], 0.034, 0.033, 0.018);
  for (let i = 0; i < 4; i++) {
    const z = -0.05 + i * 0.021;
    m.cone('hand*', dark, [0.252, 0.812, z], [0.247, 0.768, z - 0.006], 0.0125, 0.0115, 0.007);
    m.cone(
      'hand*',
      dark,
      [0.247, 0.768, z - 0.006],
      [0.219, 0.752, z - 0.005],
      0.0115,
      0.01,
      0.005,
    );
  }
  m.cone('hand*', dark, [0.24, 0.855, -0.047], [0.214, 0.815, -0.06], 0.0145, 0.0115, 0.009);
  // Trousers, knee pads, boots.
  m.cone('leg*', legs, [0.085, 0.92, 0.005], [0.105, 0.52, -0.002], 0.088, 0.063, 0.04);
  m.cone('shin*', legs, [0.105, 0.5, -0.002], [0.11, 0.22, 0.012], 0.062, 0.064, 0.03);
  m.cone('shin*', dark, [0.105, 0.535, -0.052], [0.107, 0.46, -0.053], 0.034, 0.03, 0.007);
  m.ring('shin*', trim, [0.109, 0.31, 0.008], 0.064, 0.064, 0.009, 0.002);
  m.cone('shin*', dark, [0.11, 0.21, 0.014], [0.11, 0.09, 0.02], 0.054, 0.05, 0.01);
  m.cone('foot*', dark, [0.11, 0.06, 0.035], [0.115, 0.05, -0.115], 0.049, 0.043, 0.022);
  m.cone('foot*', dark, [0.11, 0.018, 0.045], [0.115, 0.018, -0.13], 0.041, 0.041, 0.004);
  // Hood and a respirator with two round glasses.
  m.cone('head', cap, [0, 1.665, 0.012], [0, 1.6, 0.0], 0.104, 0.082, 0.04);
  m.cone('neck', cap, [0, 1.56, 0.012], [0, 1.5, 0.014], 0.074, 0.076, 0.03);
  m.ring('head', cap, [0, 1.632, -0.062], 0.072, 0.02, 0.011, 0.012);
  m.cone('head', dark, [0, 1.64, -0.048], [0, 1.585, -0.052], 0.07, 0.058, 0.01);
  m.pair('head', dark, [0.036, 1.648, -0.102], [0.038, 1.648, -0.12], 0.032, 0.031, 0.006);
  m.pair('head', glass, [0.0375, 1.648, -0.116], [0.039, 1.648, -0.128], 0.024, 0.022, 0.002);
  m.cone('head', dark, [0, 1.588, -0.095], [0, 1.57, -0.135], 0.037, 0.028, 0.012);
  m.cone('head', dark, [0, 1.57, -0.133], [0, 1.563, -0.155], 0.031, 0.029, 0.003);
  m.pair('head', dark, [0.046, 1.575, -0.085], [0.074, 1.556, -0.108], 0.022, 0.03, 0.008);
  m.pair('head', trim, [0.08, 1.552, -0.112], [0.086, 1.548, -0.116], 0.022, 0.021, 0.002);
  // Tool bag on the back with a coil of rope.
  m.cone('chest', dark, [-0.055, 1.33, 0.155], [0.055, 1.33, 0.155], 0.06, 0.06, 0.01);
  m.cone('chest', dark, [-0.055, 1.21, 0.15], [0.055, 1.21, 0.15], 0.062, 0.062, 0.05);
  m.cone('chest', trim, [-0.05, 1.27, 0.208], [0.05, 1.27, 0.208], 0.024, 0.024, 0.004);
  m.cone('chest', trim, [-0.115, 1.42, 0.135], [0.115, 1.42, 0.135], 0.036, 0.036, 0.004);
  return { name: 'worker', joints: m.joints, parts: m.parts, grid: 0.0076, triangles: 13000 };
}

/** Long, starved and blind. The arms reach down to the shins. */
function follower(): Figure {
  const m = new Maker();
  const { skin, gum, tooth, dark } = STUFF;
  m.joint('hips', [0, 1.12, 0.02]);
  m.joint('spine', [0, 1.26, 0.04]);
  m.joint('chest', [0, 1.52, 0.06]);
  m.joint('neck', [0, 1.84, -0.03]);
  m.joint('head', [0, 1.97, -0.13]);
  m.joint('jaw', [0, 1.97, -0.15]);
  m.joint('arm*', [0.21, 1.79, 0.02]);
  m.joint('fore*', [0.3, 1.27, 0.03]);
  m.joint('hand*', [0.33, 0.75, -0.04]);
  m.joint('leg*', [0.085, 1.09, 0.02]);
  m.joint('shin*', [0.1, 0.59, -0.02]);
  m.joint('foot*', [0.1, 0.09, 0.05]);
  // Pelvis with bones that show.
  m.cone('hips', skin, [-0.06, 1.12, 0.02], [0.06, 1.12, 0.02], 0.082, 0.082, 0.05);
  m.pair('hips', skin, [0.05, 1.18, -0.055], [0.125, 1.21, 0.0], 0.02, 0.026, 0.035);
  m.cone('spine', skin, [0, 1.2, 0.05], [0, 1.42, 0.055], 0.062, 0.075, 0.07, { flat: 0.85 });
  m.cone('chest', skin, [-0.05, 1.6, 0.05], [0.05, 1.6, 0.05], 0.112, 0.112, 0.08);
  m.cone('chest', skin, [-0.04, 1.73, 0.03], [0.04, 1.73, 0.03], 0.1, 0.1, 0.06);
  m.pair('chest', skin, [0.03, 1.8, -0.04], [0.2, 1.82, 0.02], 0.02, 0.026, 0.03);
  // Ribs run from the back to the front.
  for (let i = 0; i < 7; i++) {
    const y = 1.76 - i * 0.052;
    const w = 0.158 - Math.abs(i - 2.4) * 0.007;
    let last: V3 | undefined;
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * 2.45 + 0.25;
      const q: V3 = [Math.sin(a) * w, y - k * 0.013, 0.05 + Math.cos(a) * 0.128];
      if (last) m.pair('chest', skin, last, q, 0.0115, 0.0115, 0.014);
      last = q;
    }
  }
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    const p: V3 = [0, 1.16 + t * 0.72, 0.135 + Math.sin(t * 3) * 0.05 - t * t * 0.09];
    m.cone(
      t < 0.35 ? 'spine' : 'chest',
      skin,
      p,
      [0, p[1] - 0.008, p[2] + 0.024],
      0.021,
      0.013,
      0.022,
    );
  }
  m.cone('neck', skin, [0, 1.8, 0.0], [0, 1.95, -0.1], 0.05, 0.04, 0.05);
  m.pair('neck', skin, [0.05, 1.82, -0.05], [0.028, 1.95, -0.1], 0.014, 0.011, 0.02);
  // A head without eyes. The mouth goes up over the whole face like a wound.
  m.cone('head', skin, [0, 2.075, -0.1], [0, 2.02, -0.14], 0.092, 0.086, 0.05);
  m.cone('head', skin, [0, 2.0, -0.17], [0, 1.945, -0.18], 0.062, 0.05, 0.05);
  m.pair('head', skin, [0.052, 2.035, -0.195], [0.077, 2.005, -0.15], 0.017, 0.018, 0.025);
  m.pair('head', skin, [0.02, 2.092, -0.19], [0.068, 2.085, -0.165], 0.017, 0.017, 0.03);
  m.pair('head', dark, [0.047, 2.062, -0.235], [0.045, 2.06, -0.185], 0.019, 0.013, 0.018, {
    hole: true,
  });
  m.cone('head', gum, [0, 2.06, -0.252], [0, 1.99, -0.215], 0.013, 0.026, 0.014, { hole: true });
  m.cone('head', gum, [0, 1.99, -0.215], [0, 1.9, -0.2], 0.026, 0.027, 0.014, { hole: true });
  m.pair('head', gum, [0.017, 2.055, -0.224], [0.036, 1.95, -0.21], 0.007, 0.009, 0.01);
  m.pair('jaw', skin, [0.05, 1.96, -0.15], [0.03, 1.875, -0.205], 0.018, 0.02, 0.025);
  m.cone('jaw', skin, [-0.02, 1.868, -0.212], [0.02, 1.868, -0.212], 0.021, 0.021, 0.02);
  for (let i = 0; i < 8; i++) {
    const y = 2.045 - i * 0.0165;
    const x = 0.016 + i * 0.0025;
    m.pair(
      'head',
      tooth,
      [x, y, -0.226 + i * 0.0015],
      [x * 0.25, y - 0.006, -0.236],
      0.0052,
      0.0016,
      0.002,
    );
  }
  for (let i = -2; i <= 2; i++)
    m.cone(
      'jaw',
      tooth,
      [i * 0.009, 1.885, -0.222],
      [i * 0.008, 1.912, -0.226],
      0.0052,
      0.0017,
      0.002,
    );
  m.cone('arm*', skin, [0.2, 1.8, 0.02], [0.235, 1.72, 0.022], 0.05, 0.042, 0.04);
  m.cone('arm*', skin, [0.235, 1.72, 0.022], [0.3, 1.27, 0.03], 0.038, 0.028, 0.04);
  m.cone('fore*', skin, [0.3, 1.285, 0.045], [0.3, 1.265, 0.03], 0.034, 0.032, 0.02);
  m.cone('fore*', skin, [0.3, 1.25, 0.03], [0.32, 1.05, 0], 0.034, 0.036, 0.03);
  m.cone('fore*', skin, [0.32, 1.05, 0], [0.33, 0.77, -0.04], 0.033, 0.019, 0.03);
  m.cone('hand*', skin, [0.33, 0.76, -0.04], [0.333, 0.67, -0.055], 0.025, 0.031, 0.02);
  for (let i = 0; i < 4; i++) {
    const z = -0.1 + i * 0.028;
    const l = [0.9, 1.08, 1, 0.8][i]!;
    m.cone(
      'hand*',
      skin,
      [0.334, 0.66, z],
      [0.345, 0.66 - 0.11 * l, z - 0.012],
      0.0125,
      0.01,
      0.012,
    );
    m.cone(
      'hand*',
      skin,
      [0.345, 0.66 - 0.11 * l, z - 0.012],
      [0.325, 0.66 - 0.21 * l, z - 0.016],
      0.012,
      0.008,
      0.008,
    );
    m.cone(
      'hand*',
      dark,
      [0.325, 0.66 - 0.21 * l, z - 0.016],
      [0.295, 0.66 - 0.27 * l, z - 0.016],
      0.008,
      0.002,
      0.006,
    );
  }
  m.cone('hand*', skin, [0.32, 0.72, -0.07], [0.29, 0.62, -0.11], 0.013, 0.009, 0.014);
  m.cone('leg*', skin, [0.085, 1.09, 0.02], [0.1, 0.62, -0.015], 0.068, 0.036, 0.05);
  m.cone('shin*', skin, [0.1, 0.62, -0.03], [0.1, 0.575, -0.03], 0.041, 0.036, 0.025);
  m.cone('shin*', skin, [0.1, 0.56, 0.0], [0.1, 0.4, 0.025], 0.037, 0.038, 0.03);
  m.cone('shin*', skin, [0.1, 0.4, 0.02], [0.1, 0.1, 0.05], 0.035, 0.021, 0.03);
  m.cone('foot*', skin, [0.1, 0.05, 0.08], [0.105, 0.035, -0.1], 0.034, 0.028, 0.03);
  for (let i = 0; i < 4; i++)
    m.cone(
      'foot*',
      skin,
      [0.08 + i * 0.018, 0.03, -0.09],
      [0.075 + i * 0.022, 0.014, -0.17 + i * 0.01],
      0.014,
      0.008,
      0.012,
    );
  return { name: 'follower', joints: m.joints, parts: m.parts, grid: 0.0068, triangles: 18000 };
}

/** It was a patient. The jaw hangs down to the chest, and it speaks with other people's voices. */
function caller(): Figure {
  const m = new Maker();
  const { skin, gum, tooth, bandage, dark } = STUFF;
  m.joint('hips', [0, 0.98, 0.04]);
  m.joint('spine', [0, 1.1, 0.05]);
  m.joint('chest', [0, 1.3, 0.05]);
  m.joint('neck', [0, 1.52, -0.03]);
  m.joint('head', [0, 1.72, -0.16]);
  m.joint('jaw', [0, 1.7, -0.15]);
  m.joint('arm*', [0.2, 1.46, 0.02]);
  m.joint('fore*', [0.25, 1.12, 0.04]);
  m.joint('hand*', [0.26, 0.8, -0.03]);
  m.joint('leg*', [0.1, 0.94, 0.03]);
  m.joint('shin*', [0.12, 0.5, -0.03]);
  m.joint('foot*', [0.12, 0.09, 0.03]);
  m.cone('hips', bandage, [-0.075, 0.97, 0.03], [0.075, 0.97, 0.03], 0.12, 0.12, 0.06);
  m.cone('spine', bandage, [0, 1.03, 0.04], [0, 1.18, 0.045], 0.125, 0.14, 0.08);
  m.cone('chest', skin, [-0.07, 1.35, 0.05], [0.07, 1.35, 0.05], 0.135, 0.135, 0.09);
  m.cone('chest', skin, [-0.13, 1.47, 0.05], [0.13, 1.47, 0.05], 0.075, 0.075, 0.06);
  // Turns of bandage.
  for (let i = 0; i < 9; i++) {
    const y = 0.96 + i * 0.043;
    const w = 0.165 - Math.abs(i - 2) * 0.003;
    let last: V3 | undefined;
    for (let k = 0; k <= 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      const q: V3 = [
        Math.sin(a) * w * (1 + i * 0.012),
        y + Math.sin(a + i * 1.9) * 0.018,
        0.045 + Math.cos(a) * w * 0.83,
      ];
      if (last)
        m.cone(i < 3 ? 'hips' : i < 6 ? 'spine' : 'chest', bandage, last, q, 0.0135, 0.0135, 0.007);
      last = q;
    }
  }
  // A long neck with a swollen throat.
  m.cone('neck', skin, [0, 1.48, 0.02], [0, 1.66, -0.1], 0.068, 0.052, 0.06);
  m.cone('neck', skin, [0, 1.52, -0.05], [0, 1.6, -0.1], 0.052, 0.045, 0.04);
  m.pair('neck', skin, [0.07, 1.5, -0.03], [0.045, 1.66, -0.1], 0.016, 0.013, 0.02);
  m.cone('head', skin, [0, 1.83, -0.15], [0, 1.79, -0.17], 0.105, 0.1, 0.05);
  m.cone('head', skin, [0, 1.77, -0.22], [0, 1.745, -0.24], 0.072, 0.062, 0.05);
  for (let i = 0; i < 4; i++) {
    let last: V3 | undefined;
    for (let k = 0; k <= 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const q: V3 = [
        Math.sin(a) * 0.108,
        1.795 + i * 0.026 + Math.sin(a * 1 + i * 2.2) * 0.013,
        -0.163 + Math.cos(a) * -0.118,
      ];
      if (last) m.cone('head', bandage, last, q, 0.0155, 0.0155, 0.006);
      last = q;
    }
  }
  // The jaw is much too long.
  m.pair('jaw', skin, [0.074, 1.735, -0.15], [0.06, 1.56, -0.225], 0.024, 0.021, 0.03);
  m.cone('jaw', skin, [-0.055, 1.52, -0.25], [0.055, 1.52, -0.25], 0.027, 0.027, 0.035);
  m.pair('jaw', skin, [0.06, 1.7, -0.18], [0.06, 1.56, -0.215], 0.008, 0.008, 0.03);
  m.cone('head', gum, [0, 1.7, -0.275], [0, 1.64, -0.2], 0.052, 0.045, 0.025, { hole: true });
  m.cone('neck', gum, [0, 1.63, -0.1], [0, 1.56, -0.075], 0.035, 0.03, 0.04);
  m.cone('jaw', gum, [0, 1.6, -0.17], [0, 1.545, -0.235], 0.03, 0.017, 0.02);
  for (let i = 0; i < 6; i++) {
    const a = (i / 5 - 0.5) * 2.3;
    const x = Math.sin(a) * 0.052;
    const z = -0.235 - Math.cos(a) * 0.045;
    m.cone('head', tooth, [x, 1.725, z], [x, 1.695, z - 0.002], 0.0085, 0.0055, 0.003);
    m.cone(
      'jaw',
      tooth,
      [x * 0.95, 1.535, z + 0.008],
      [x * 0.95, 1.563, z + 0.004],
      0.0075,
      0.0045,
      0.003,
    );
  }
  m.cone('arm*', skin, [0.2, 1.46, 0.02], [0.25, 1.13, 0.04], 0.058, 0.038, 0.05);
  m.cone('fore*', bandage, [0.25, 1.12, 0.04], [0.26, 0.83, -0.02], 0.043, 0.032, 0.03);
  for (let i = 0; i < 5; i++) {
    const y = 1.07 - i * 0.05;
    m.cone(
      'fore*',
      bandage,
      [0.215, y + 0.01, 0.03 - i * 0.012],
      [0.295, y - 0.01, 0.024 - i * 0.012],
      0.014,
      0.014,
      0.01,
      { flat: 2.6 },
    );
  }
  m.cone('hand*', skin, [0.26, 0.8, -0.03], [0.262, 0.72, -0.045], 0.031, 0.036, 0.02);
  for (let i = 0; i < 4; i++) {
    const z = -0.09 + i * 0.028;
    m.cone('hand*', skin, [0.264, 0.71, z], [0.27, 0.64, z - 0.01], 0.014, 0.012, 0.012);
    m.cone('hand*', skin, [0.27, 0.64, z - 0.01], [0.245, 0.575, z - 0.02], 0.012, 0.008, 0.008);
  }
  m.cone('hand*', skin, [0.25, 0.77, -0.065], [0.22, 0.69, -0.1], 0.014, 0.01, 0.014);
  m.cone('leg*', skin, [0.1, 0.94, 0.03], [0.12, 0.52, -0.025], 0.095, 0.053, 0.06);
  m.cone('shin*', skin, [0.12, 0.5, -0.025], [0.12, 0.33, 0.01], 0.052, 0.048, 0.03);
  m.cone('shin*', bandage, [0.12, 0.33, 0.01], [0.12, 0.1, 0.03], 0.05, 0.036, 0.02);
  m.cone('foot*', bandage, [0.12, 0.05, 0.05], [0.125, 0.04, -0.09], 0.042, 0.036, 0.03);
  m.cone('foot*', skin, [0.125, 0.035, -0.09], [0.128, 0.022, -0.15], 0.036, 0.024, 0.02, {
    flat: 1,
  });
  m.cone('hips', dark, [0, 0.86, 0.0], [0, 0.86, 0.06], 0.02, 0.02, 0.05);
  return { name: 'caller', joints: m.joints, parts: m.parts, grid: 0.0072, triangles: 18000 };
}

export const FIGURES: Figure[] = [worker(), follower(), caller()];
