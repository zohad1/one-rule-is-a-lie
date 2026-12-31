export type V3 = [number, number, number];
/** A round cone from a to b. All bodies are made of these. */
export interface Part {
  a: V3;
  b: V3;
  ra: number;
  rb: number;
  bone: string;
  /** What it is made of, see `STUFF`. */
  stuff: number;
  /** How softly it melts into its neighbours. */
  soft: number;
  /** Cuts a hole instead. */
  hole?: boolean;
  /** Squeezes the cone along z. */
  flat?: number;
}
export const STUFF = {
  coat: 0,
  trim: 1,
  cap: 2,
  skin: 3,
  dark: 4,
  legs: 5,
  glass: 6,
  bandage: 7,
  gum: 8,
  tooth: 9,
};

export function distance(p: Part, x: number, y: number, z: number) {
  const f = p.flat ?? 1;
  const bx = p.b[0] - p.a[0];
  const by = p.b[1] - p.a[1];
  const bz = (p.b[2] - p.a[2]) / f;
  const px = x - p.a[0];
  const py = y - p.a[1];
  const pz = (z - p.a[2]) / f;
  const len = bx * bx + by * by + bz * bz;
  const t = len ? Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / len)) : 0;
  const d = Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (p.ra + (p.rb - p.ra) * t);
  return d * Math.min(1, f);
}

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
/** Smooth noise in space, from -1 to 1. */
export function noise(x: number, y: number, z: number) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  let sum = 0;
  for (let c = 0; c < 8; c++) {
    const [a, b, d] = [c & 1, (c >> 1) & 1, c >> 2];
    sum += hash(i + a, j + b, k + d) * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
  }
  return sum;
}
const CLOTH = new Set([0, 2, 5]);

/** Folds in cloth, sinews and wrinkles in skin. */
function relief(stuff: number, x: number, y: number, z: number) {
  if (CLOTH.has(stuff)) {
    const bend = noise(x * 7, y * 7, z * 7) * 0.9;
    const a = 1 - Math.abs(noise(x * 9 + bend, y * 27 + bend * 2 + x * 12, z * 9));
    const b = 1 - Math.abs(noise(x * 22, y * 15 - bend, z * 22 + 5));
    const much = 0.55 + 0.45 * noise(x * 5 + 9, y * 5, z * 5);
    return -(a * a * a * 0.011 + b * b * 0.004) * much + 0.004;
  }
  if (stuff === 3) {
    const a = 1 - Math.abs(noise(x * 30, y * 9, z * 30));
    return -(a ** 4) * 0.0035 + noise(x * 40, y * 40, z * 40) * 0.0012;
  }
  return 0;
}

export function field(parts: Part[], x: number, y: number, z: number) {
  let d = 1e3;
  let nearest = 1e3;
  let stuff = 0;
  for (const p of parts) {
    if (p.hole) continue;
    const e = distance(p, x, y, z);
    if (e < nearest) {
      nearest = e;
      stuff = p.stuff;
    }
    const h = Math.max(0, p.soft - Math.abs(d - e)) / p.soft;
    d = Math.min(d, e) - h * h * p.soft * 0.25;
  }
  if (Math.abs(d) < 0.03) d += relief(stuff, x, y, z);
  for (const p of parts) {
    if (!p.hole) continue;
    const e = -distance(p, x, y, z);
    const h = Math.max(0, p.soft - Math.abs(d - e)) / p.soft;
    d = Math.max(d, e) + h * h * p.soft * 0.25;
  }
  return d;
}

/** Surface nets: one vertex in every cell that the surface crosses. */
export function mesh(parts: Part[], size: number) {
  const lo: V3 = [1e3, 1e3, 1e3];
  const hi: V3 = [-1e3, -1e3, -1e3];
  for (const p of parts)
    for (const [q, r] of [
      [p.a, p.ra],
      [p.b, p.rb],
    ] as const)
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i]!, q[i]! - r - 3 * size);
        hi[i] = Math.max(hi[i]!, q[i]! + r + 3 * size);
      }
  const n = lo.map((l, i) => Math.ceil((hi[i]! - l) / size) + 1) as V3;
  const at = (i: number, j: number, k: number) => (k * n[1] + j) * n[0] + i;
  const v = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++)
        v[at(i, j, k)] = field(parts, lo[0] + i * size, lo[1] + j * size, lo[2] + k * size);
  const ids = new Int32Array(v.length).fill(-1);
  const pos: number[] = [];
  const index: number[] = [];
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        let count = 0;
        const sum: V3 = [0, 0, 0];
        for (let e = 0; e < 12; e++) {
          // The twelve edges of a cell: an axis and one of four positions.
          const axis = e >> 2;
          const o: V3 = [0, 0, 0];
          o[(axis + 1) % 3] = e & 1;
          o[(axis + 2) % 3] = (e >> 1) & 1;
          const a = v[at(i + o[0], j + o[1], k + o[2])]!;
          o[axis] = 1;
          const b = v[at(i + o[0], j + o[1], k + o[2])]!;
          if (a < 0 === b < 0) continue;
          o[axis] = a / (a - b);
          for (let m = 0; m < 3; m++) sum[m] = sum[m]! + o[m]!;
          count++;
        }
        if (!count) continue;
        ids[at(i, j, k)] = pos.length / 3;
        pos.push(
          lo[0] + (i + sum[0] / count) * size,
          lo[1] + (j + sum[1] / count) * size,
          lo[2] + (k + sum[2] / count) * size,
        );
      }
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++)
        for (let axis = 0; axis < 3; axis++) {
          const o: V3 = [i, j, k];
          const a = v[at(...o)]! < 0;
          o[axis] = o[axis]! + 1;
          if (a === v[at(...o)]! < 0) continue;
          const u = (axis + 1) % 3;
          const w = (axis + 2) % 3;
          const cell = (du: number, dw: number) => {
            const c: V3 = [i, j, k];
            c[u] = c[u]! - du;
            c[w] = c[w]! - dw;
            return ids[at(...c)]!;
          };
          const q = [cell(0, 0), cell(1, 0), cell(1, 1), cell(0, 1)] as const;
          if (q.some((x) => x < 0)) continue;
          if (a) index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          else index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
        }
  return { pos: new Float32Array(pos), index: new Uint32Array(index) };
}
