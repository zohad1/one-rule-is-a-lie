import { cells, clamp, fbm, mix, perlin, random, step } from './noise.ts';
import { blend, hex, type Rgb, type Surface, shade } from './surface.ts';

const RUST = hex('#5a2d17');
const RUST2 = hex('#8a4a22');
const DIRT = hex('#2c241a');

/** A crack network: bent cell edges, only in some places. */
const crack = (u: number, v: number, f: number, seed: number, width: number) => {
  const du = fbm(u, v, 6, 4, seed) * 0.045;
  const dv = fbm(u, v, 6, 4, seed + 5) * 0.045;
  const [, edge] = cells((u + du + 1) % 1, (v + dv + 1) % 1, f, seed);
  const where = step(0.02, 0.2, fbm(u, v, 3, 3, seed + 9));
  return (1 - step(0, width, edge)) * where;
};
/** The brown ring that dried water leaves. */
const stain = (u: number, v: number, seed: number, amount: number) => {
  const s = fbm(u, v, 2, 5, seed) + 0.12;
  const ring = 1 - Math.min(1, Math.abs(s - 0.2) * 22);
  return clamp(step(0.17, 0.32, s) * 0.45 + Math.max(0, ring) * 0.55) * amount;
};

const plaster: Surface = {
  name: 'plaster',
  size: 2,
  at(u, v) {
    const fine = fbm(u, v, 48, 4, 1);
    const wave = fbm(u, v, 5, 3, 2);
    const peel = fbm(u, v, 4, 6, 3) + 0.12 * fbm(u, v, 40, 2, 4);
    const bare = step(0.285, 0.3, peel);
    const lift = step(0.22, 0.285, peel) * (1 - bare);
    const line = crack(u, v, 5, 7, 0.028);
    const s = stain(u, v, 21, 0.55);
    const paint = blend(hex('#aaa793'), hex('#8f8f7c'), clamp(0.5 + wave));
    const under = blend(hex('#6e665a'), hex('#8c8272'), clamp(0.5 + fine * 1.4));
    let c = blend(blend(paint, hex('#6b5636'), s), under, bare);
    c = blend(c, DIRT, line * 0.85);
    c = shade(c, 0.95 + fine * 0.14);
    return {
      color: c,
      height: wave * 1.2 + fine * 0.22 - bare * (0.9 - fine * 0.9) + lift * 0.8 - line * 1.6,
      rough: mix(0.62 + fine * 0.18 - s * 0.1, 0.94, bare),
    };
  },
};

const tiles: Surface = {
  name: 'tiles',
  size: 1.8,
  scratches: 60,
  at(u, v, lines) {
    const n = 12;
    const x = u * n;
    const y = v * n;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const id = random(cx, cy, 3);
    const gone = id < 0.012;
    const edge = Math.min(x - cx, 1 - x + cx, y - cy, 1 - y + cy) + fbm(u, v, 60, 2, 5) * 0.012;
    const body = step(0.018, 0.034, edge);
    const round = step(0.02, 0.1, edge);
    const chip =
      id > 0.88 ? step(0.12, 0.15, fbm(u, v, 10, 4, 6) + (0.12 - Math.min(0.12, edge)) * 1.2) : 0;
    const broken = id > 0.93 ? crack(u, v, 20, 8, 0.05) : 0;
    const grime = clamp(0.45 + fbm(u, v, 3, 5, 9) * 1.1 + (0.12 - Math.min(edge, 0.12)) * 2.2);
    const tilt =
      (random(cx, cy, 11) - 0.5) * (x - cx - 0.5) + (random(cx, cy, 12) - 0.5) * (y - cy - 0.5);
    const glaze = blend(hex('#b4bcae'), hex('#97a596'), random(cx, cy, 13));
    const grout = shade(hex('#4b4538'), 0.75 + fbm(u, v, 70, 2, 14) * 0.6);
    let c = blend(glaze, hex('#6a6248'), grime * 0.42);
    c = blend(c, hex('#8d7b66'), chip);
    c = blend(c, DIRT, broken * 0.9 + lines(u, v) * 0.18);
    const on = gone ? 0 : body;
    return {
      color: blend(grout, c, on),
      height: gone
        ? -4 + fbm(u, v, 30, 4, 15) * 2.4
        : on * (1.6 + round * 0.5 + tilt * 1.3 - chip * 1.1 - broken) + fbm(u, v, 9, 2, 16) * 0.12,
      rough: mix(0.95, clamp(0.13 + grime * 0.32 + chip * 0.6 + lines(u, v) * 0.2, 0.1, 1), on),
    };
  },
};

const floor: Surface = {
  name: 'floor',
  size: 2.4,
  scratches: 420,
  at(u, v, lines) {
    const n = 8;
    const x = u * n;
    const y = v * n;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const id = random(cx, cy, 31);
    const edge = Math.min(x - cx, 1 - x + cx, y - cy, 1 - y + cy);
    const corner = Math.hypot(0.5 - Math.abs(x - cx - 0.5), 0.5 - Math.abs(y - cy - 0.5));
    const seam = 1 - step(0.004, 0.012, edge + fbm(u, v, 50, 2, 32) * 0.004);
    const torn = id > 0.86 ? 1 - step(0.12, 0.14, corner + fbm(u, v, 14, 4, 33) * 0.22) : 0;
    const marble = fbm(u + fbm(u, v, 6, 3, 34) * 0.05, v, 12, 5, 35);
    const wear = clamp(0.5 + fbm(u, v, 3, 5, 36) * 1.5);
    const dirt = clamp(0.35 + fbm(u, v, 5, 5, 37) * 1.3 + (0.05 - Math.min(0.05, edge)) * 6);
    const tone = (cx + cy) % 2 ? hex('#a79e86') : hex('#4c5a4c');
    let c = shade(tone, 0.92 + marble * 0.5 + (id - 0.5) * 0.12);
    c = blend(c, hex('#3a3022'), dirt * 0.5);
    c = blend(c, blend(hex('#2b2119'), hex('#4a3b2a'), clamp(0.5 + marble * 2)), torn);
    c = blend(c, hex('#15110c'), Math.max(seam * 0.8, lines(u, v) * 0.22));
    return {
      color: c,
      height: (id - 0.5) * 0.35 - seam * 0.8 - torn * 1.7 + marble * 0.05 - lines(u, v) * 0.12,
      rough: clamp(
        mix(0.16, 0.5, wear * 0.6 + dirt * 0.4) + lines(u, v) * 0.14 + torn * 0.45,
        0.1,
        1,
      ),
    };
  },
};

/** Linoleum in long strips. */
const lino: Surface = {
  name: 'lino',
  size: 2,
  scratches: 520,
  at(u, v, lines) {
    const seam = 1 - step(0.0015, 0.004, Math.min(u, 1 - u) + fbm(u, v, 30, 2, 131) * 0.001);
    const marble = fbm(u + fbm(u, v, 9, 3, 132) * 0.06, v, 22, 5, 133, 9);
    const wear = clamp(0.5 + fbm(u, v, 3, 5, 134) * 1.5);
    const bubble = step(0.2, 0.4, fbm(u, v, 5, 3, 135));
    const hole = step(0.4, 0.415, fbm(u, v, 5, 6, 136));
    const l = lines(u, v);
    let c = shade([0.7, 0.7, 0.68], 0.94 + marble * 0.28);
    c = blend(c, [0.3, 0.25, 0.18], wear * 0.32 + l * 0.2);
    c = blend(c, [0.16, 0.12, 0.09], Math.max(hole, seam * 0.8));
    return {
      color: c,
      height: bubble * 1.4 - hole * 1.8 - seam - l * 0.1 + marble * 0.05,
      rough: clamp(0.15 + wear * 0.33 + l * 0.12 + hole * 0.5, 0.1, 1),
    };
  },
};

const ceiling: Surface = {
  name: 'ceiling',
  size: 1.2,
  at(u, v) {
    const x = u * 2;
    const y = v * 2;
    const edge = Math.min(x % 1, 1 - (x % 1), y % 1, 1 - (y % 1)) * 0.6;
    const bar = 1 - step(0.011, 0.0125, edge);
    const [near, , hole] = cells(u, v, 70, 41);
    const pit = hole > 0.35 ? 1 - step(0.12, 0.3 + hole * 0.12, near) : 0;
    const wave = fbm(u, v, 20, 3, 42);
    const s = stain(u, v, 47, 0.8);
    const board = shade(blend(hex('#a09b88'), hex('#5e4626'), s), 0.95 + wave * 0.2 - pit * 0.45);
    const rust = step(0.05, 0.3, fbm(u, v, 9, 4, 44));
    const metal = blend(hex('#8f8f85'), RUST, rust * 0.7);
    return {
      color: blend(board, metal, bar),
      height: bar * 6 - pit * 1.8 + wave * 0.35 + (1 - bar) * s * -0.8,
      rough: mix(0.95, 0.45 + rust * 0.4, bar),
    };
  },
};

const concrete: Surface = {
  name: 'concrete',
  size: 2.4,
  scratches: 90,
  at(u, v, lines) {
    const big = fbm(u, v, 3, 6, 51);
    const fine = fbm(u, v, 60, 4, 52);
    const [near, , id] = cells(u, v, 46, 53);
    const pit = id > 0.72 ? 1 - step(0.08, 0.28, near) : 0;
    const line = crack(u, v, 4, 54, 0.02);
    const oil = step(0.14, 0.34, fbm(u, v, 2, 5, 55));
    let c = shade(
      blend(hex('#6f6b62'), hex('#89847a'), clamp(0.5 + big * 1.3)),
      0.95 + fine * 0.35,
    );
    c = blend(c, hex('#1d1a16'), clamp(oil * 0.62 + line * 0.9 + pit * 0.45));
    return {
      color: c,
      height: big * 1.6 + fine * 0.35 - pit * 1.5 - line * 2.2 - lines(u, v) * 0.2,
      rough: clamp(0.86 - oil * 0.5 + fine * 0.15, 0.2, 1),
    };
  },
};

/** White paint on sheet metal. The tint of the vertex gives it its colour. */
const enamel: Surface = {
  name: 'enamel',
  size: 1,
  scratches: 260,
  at(u, v, lines) {
    const wave = fbm(u, v, 4, 3, 61);
    // Small chips that sit together in a few places.
    const where = fbm(u, v, 3, 2, 66) * 0.55;
    const chipNoise = fbm(u, v, 17, 5, 62) + where - 0.09;
    const chip = step(0.27, 0.285, chipNoise);
    const near = step(0.19, 0.27, chipNoise) * (1 - chip);
    const drip = step(0.1, 0.5, fbm(u, v, 24, 3, 63, 2));
    const l = lines(u, v);
    let c = shade([0.8, 0.8, 0.78], 0.94 + wave * 0.16);
    c = blend(c, [0.42, 0.33, 0.22], drip * 0.35 + near * 0.35);
    c = blend(
      c,
      blend(RUST, RUST2, clamp(0.5 + fbm(u, v, 40, 3, 64) * 1.6)),
      Math.max(chip, l * 0.5),
    );
    const peel = fbm(u, v, 90, 2, 65);
    return {
      color: c,
      height: -chip * 0.4 + near * 0.12 + peel * 0.05 - l * 0.14 + wave * 0.5,
      rough: clamp(0.34 + drip * 0.2 + chip * 0.5 + l * 0.2 + peel * 0.12, 0.1, 1),
    };
  },
};

const steel: Surface = {
  name: 'steel',
  size: 1,
  scratches: 700,
  at(u, v, lines) {
    const brush = perlin(u, v, 4, 480, 71) * 0.5 + perlin(u, v, 9, 240, 72) * 0.5;
    const smear = clamp(0.4 + fbm(u, v, 5, 5, 73) * 1.4);
    const spot = step(0.2, 0.5, fbm(u, v, 13, 6, 74) + fbm(u, v, 3, 2, 75) * 0.5) * 0.8;
    const l = lines(u, v);
    const c = blend(
      shade([0.6, 0.61, 0.6], 0.95 + brush * 0.14 + l * 0.15),
      [0.26, 0.2, 0.15],
      spot * 0.7,
    );
    return {
      color: c as Rgb,
      height: brush * 0.03 - l * 0.08 - spot * 0.12,
      rough: clamp(0.2 + smear * 0.28 + brush * 0.08 + spot * 0.4, 0.1, 1),
    };
  },
};

const fabric: Surface = {
  name: 'fabric',
  size: 1,
  scratches: 0,
  at(u, v) {
    const t = 200 * Math.PI * 2;
    const a = Math.sin(u * t);
    const b = Math.sin(v * t);
    const weave = a * b > 0 ? Math.abs(a) : Math.abs(b);
    const fold = 1 - Math.abs(fbm(u + fbm(u, v, 3, 2, 82) * 0.1, v, 4, 4, 81)) * 3;
    const s = stain(u, v, 83, 0.9);
    const fluff = fbm(u, v, 80, 2, 84);
    const c = blend(
      shade([0.78, 0.77, 0.72], 0.82 + weave * 0.14 + fluff * 0.12),
      [0.42, 0.33, 0.2],
      s * 0.75,
    );
    return { color: c, height: weave * 0.22 + fold * 1.3 + fluff * 0.2, rough: 0.94 };
  },
};

const wood: Surface = {
  name: 'wood',
  size: 1.2,
  scratches: 220,
  at(u, v, lines) {
    const bend = fbm(u, v, 3, 3, 91, 1) * 0.05;
    const rings = fbm(u + bend, v, 14, 4, 92, 1);
    const fibre = perlin(u + bend, v, 190, 5, 93);
    const g = clamp(0.5 + rings * 1.3 + fibre * 0.3);
    const l = lines(u, v);
    const c = blend(blend(hex('#6d4f33'), hex('#3b2718'), g), hex('#241a12'), l * 0.5);
    return {
      color: c,
      height: -g * 0.25 + fibre * 0.08 - l * 0.25,
      rough: clamp(0.42 + g * 0.2 + l * 0.2 + fbm(u, v, 5, 4, 94) * 0.3, 0.15, 1),
    };
  },
};

/** Rubber, leather and hard plastic. White again, for a tint. */
const rubber: Surface = {
  name: 'rubber',
  size: 0.5,
  scratches: 120,
  at(u, v, lines) {
    const [near, edge] = cells(u, v, 64, 101);
    const crease = fbm(u, v, 6, 5, 102);
    const dust = clamp(0.4 + fbm(u, v, 4, 5, 103) * 1.2);
    const l = lines(u, v);
    const g = 0.72 + dust * 0.14 - (1 - step(0, 0.12, edge)) * 0.08;
    return {
      color: [g, g * 0.99, g * 0.96],
      height: (1 - near) * 0.12 + crease * 0.7 - l * 0.12,
      rough: clamp(0.46 + dust * 0.26 + l * 0.1, 0.1, 1),
    };
  },
};

const flesh: Surface = {
  name: 'flesh',
  size: 0.7,
  scratches: 40,
  at(u, v, lines) {
    const du = fbm(u, v, 5, 3, 111) * 0.08;
    const wrinkle = 1 - Math.abs(fbm(u + du, v, 7, 5, 112, 9)) * 4;
    const [, vein] = cells((u + du + 1) % 1, (v + fbm(u, v, 5, 3, 113) * 0.12 + 1) % 1, 5, 114);
    const v2 = 1 - step(0, 0.075, vein);
    const pores = fbm(u, v, 110, 2, 115);
    const blotch = clamp(0.5 + fbm(u, v, 4, 5, 116) * 1.5);
    const sore = step(0.12, 0.42, fbm(u, v, 5, 6, 117));
    const cut = lines(u, v);
    let c = blend(hex('#a89c8c'), hex('#7d6a64'), blotch);
    c = blend(c, hex('#4d4657'), v2 * 0.7);
    c = blend(c, hex('#5a201a'), clamp(sore * 0.8 + cut * 0.7));
    c = shade(c, 0.92 + pores * 0.2 + wrinkle * 0.05);
    return {
      color: c,
      height: wrinkle * 0.9 + v2 * 0.7 + pores * 0.14 - sore * 0.9 - cut * 0.4,
      rough: clamp(0.5 + pores * 0.2 - sore * 0.32 - v2 * 0.06, 0.12, 1),
    };
  },
};

const card: Surface = {
  name: 'card',
  size: 1,
  scratches: 60,
  at(u, v, lines) {
    const ribs = Math.sin(u * Math.PI * 2 * 150);
    const fibre = fbm(u, v, 60, 3, 121, 20);
    const soft = fbm(u, v, 4, 5, 122);
    const s = stain(u, v, 123, 0.8);
    const c = blend(
      shade(hex('#97795a'), 0.95 + fibre * 0.25 + soft * 0.2),
      hex('#3f2d1c'),
      s * 0.7,
    );
    return {
      color: c,
      height: ribs * 0.05 + fibre * 0.12 + soft * 1.8 - lines(u, v) * 0.3,
      rough: 0.9,
    };
  },
};

/** The order is the layer in the texture array. */
export const LIBRARY = [
  plaster,
  tiles,
  floor,
  ceiling,
  concrete,
  enamel,
  steel,
  fabric,
  wood,
  rubber,
  flesh,
  card,
  lino,
];
