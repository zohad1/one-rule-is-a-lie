import { CEILING, CELL, COLS, type Level, type PropKind, ROWS, WALL } from '@lie/sim';

export const LAYERS = 8;
const BLOCKS: Partial<Record<PropKind, number>> = {
  bed: 0.65,
  locker: 1.94,
  cabinet: 0.92,
  shelf: 1.9,
  desk: 0.78,
  crate: 0.62,
  washer: 1,
  generator: 0.95,
  drawers: 2.05,
  table: 0.9,
  screens: 1.2,
  bin: 0.5,
};
const DOOR = 2.12;
const REACH = 11;

export interface Baked {
  /** Light colour and how it adds up, four numbers for each voxel. */
  color: Float32Array;
  /** Direction the light comes from, as long as the light is bright. */
  dir: Float32Array;
}

/**
 * Bakes the lamps into a volume. Each voxel holds the light that passes it and the main direction
 * of this light. Walls, the pieces above doors and tall furniture throw soft shadows.
 */
export function bake(level: Level, flicker: boolean): Baked {
  const n = COLS * ROWS * LAYERS;
  const color = new Float32Array(n * 4);
  const dir = new Float32Array(n * 4);
  const { cells, lamps, props, doors } = level;
  const block = new Float32Array(COLS * ROWS);
  const lintel = new Uint8Array(COLS * ROWS);
  for (const p of props) {
    const h = BLOCKS[p.kind];
    if (!h) continue;
    for (let z = p.z - p.d / 2 + 0.12; z < p.z + p.d / 2; z += CELL)
      for (let x = p.x - p.w / 2 + 0.12; x < p.x + p.w / 2; x += CELL)
        block[Math.floor(z / CELL) * COLS + Math.floor(x / CELL)] = h;
  }
  for (const d of doors)
    for (let o = -d.width / 2 + 0.1; o < d.width / 2; o += CELL)
      lintel[
        Math.floor((d.z + (d.along === 'z' ? o : 0)) / CELL) * COLS +
          Math.floor((d.x + (d.along === 'x' ? o : 0)) / CELL)
      ] = 1;

  for (const lamp of lamps) {
    if (lamp.state === 'dead' || (lamp.state === 'flicker') !== flicker) continue;
    const small = lamp.state === 'red';
    const samples = small ? 1 : 5;
    for (let s = 0; s < samples; s++) {
      const lx = lamp.x;
      const lz = lamp.z + (samples > 1 ? (s / (samples - 1) - 0.5) * 1.1 : 0);
      const ly = lamp.y - 0.06;
      const power = (lamp.power * 5.2) / samples;
      const x0 = Math.max(0, Math.floor((lx - REACH) / CELL));
      const x1 = Math.min(COLS - 1, Math.floor((lx + REACH) / CELL));
      const z0 = Math.max(0, Math.floor((lz - REACH) / CELL));
      const z1 = Math.min(ROWS - 1, Math.floor((lz + REACH) / CELL));
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const c = z * COLS + x;
          if (cells[c] === WALL) continue;
          const px = (x + 0.5) * CELL;
          const pz = (z + 0.5) * CELL;
          const flat = Math.hypot(lx - px, lz - pz);
          if (flat > REACH) continue;
          // One walk over the plan tells between which heights the lamp can be seen.
          let low = -9;
          let high = 99;
          const steps = Math.ceil(flat / 0.14);
          for (let k = 1; k < steps && low < high; k++) {
            const t = k / steps;
            const q =
              Math.floor((pz + (lz - pz) * t) / CELL) * COLS +
              Math.floor((px + (lx - px) * t) / CELL);
            if (cells[q] === WALL) high = -99;
            else {
              if (block[q]! && q !== c) low = Math.max(low, (block[q]! - ly * t) / (1 - t));
              if (lintel[q]) high = Math.min(high, (DOOR - ly * t) / (1 - t));
            }
          }
          if (low >= high) continue;
          for (let y = 0; y < LAYERS; y++) {
            const py = ((y + 0.5) / LAYERS) * CEILING;
            const seen = soft(py - low) * soft(high - py);
            if (!seen) continue;
            const dy = ly - py;
            const d2 = flat * flat + dy * dy;
            const d = Math.sqrt(d2);
            // The lamp shines down more than to the side.
            const lobe = small ? 1 : 0.22 + 0.78 * Math.max(0, dy / d);
            const edge = 1 - Math.min(1, (flat / REACH) ** 4);
            const e = (power * lobe * edge * seen) / (d2 + 0.35);
            const i = ((z * LAYERS + y) * COLS + x) * 4;
            for (let j = 0; j < 3; j++) color[i + j] = color[i + j]! + e * lamp.tint[j]!;
            dir[i] = dir[i]! + (e * (lx - px)) / d;
            dir[i + 1] = dir[i + 1]! + (e * dy) / d;
            dir[i + 2] = dir[i + 2]! + (e * (lz - pz)) / d;
          }
        }
    }
  }
  bounce(cells, color, dir);
  return { color, dir };
}

const soft = (x: number) => {
  const t = Math.max(0, Math.min(1, x / 0.35 + 0.5));
  return t * t * (3 - 2 * t);
};

/** Light that walls and floors throw back wanders through the rooms and gets weaker. */
function bounce(cells: Int8Array, color: Float32Array, dir: Float32Array) {
  const flat = COLS * ROWS;
  const source = new Float32Array(flat * 3);
  for (let c = 0; c < flat; c++) {
    if (cells[c] === WALL) continue;
    const x = c % COLS;
    const z = (c - x) / COLS;
    for (let y = 0; y < LAYERS; y++)
      for (let j = 0; j < 3; j++)
        source[c * 3 + j]! += color[((z * LAYERS + y) * COLS + x) * 4 + j]! / LAYERS;
  }
  let a = new Float32Array(flat * 3);
  let b = new Float32Array(flat * 3);
  const near = [-1, 1, -COLS, COLS];
  for (let k = 0; k < 90; k++) {
    for (let c = 0; c < flat; c++) {
      if (cells[c] === WALL) continue;
      for (let j = 0; j < 3; j++) {
        let sum = 0;
        for (const o of near)
          sum += cells[c + o] === WALL ? a[c * 3 + j]! * 0.8 : a[(c + o) * 3 + j]!;
        b[c * 3 + j] = source[c * 3 + j]! * 0.022 + sum * 0.2475;
      }
    }
    [a, b] = [b, a];
  }
  for (let c = 0; c < flat; c++) {
    if (cells[c] === WALL) continue;
    const x = c % COLS;
    const z = (c - x) / COLS;
    const value = (q: number) => (cells[q] === WALL ? lum(a, c * 3) : lum(a, q * 3));
    const gx = value(c + 1) - value(c - 1);
    const gz = value(c + COLS) - value(c - COLS);
    const l = lum(a, c * 3);
    for (let y = 0; y < LAYERS; y++) {
      const i = ((z * LAYERS + y) * COLS + x) * 4;
      for (let j = 0; j < 3; j++) color[i + j] = color[i + j]! + a[c * 3 + j]!;
      dir[i] = dir[i]! + gx * 2.5;
      dir[i + 1] = dir[i + 1]! - l * 0.12;
      dir[i + 2] = dir[i + 2]! + gz * 2.5;
    }
  }
}
const lum = (a: Float32Array, i: number) => a[i]! * 0.3 + a[i + 1]! * 0.59 + a[i + 2]! * 0.11;
