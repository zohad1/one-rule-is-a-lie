/** Noise that repeats without a seam. FastNoise Lite cannot do that, so it is written here. */
const hash = (x: number, y: number, seed: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};
export const random = (x: number, y: number, seed: number) => hash(x, y, seed) / 4294967296;

const GX = new Float32Array(256);
const GY = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  GX[i] = Math.cos((i / 256) * 2 * Math.PI);
  GY[i] = Math.sin((i / 256) * 2 * Math.PI);
}
const mod = (a: number, n: number) => ((a % n) + n) % n;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise from -1 to 1. u and v go from 0 to 1, fx and fy are whole numbers. */
export function perlin(u: number, v: number, fx: number, fy: number, seed: number) {
  const x = u * fx;
  const y = v * fy;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const dx = x - x0;
  const dy = y - y0;
  const corner = (i: number, j: number) => {
    const g = hash(mod(x0 + i, fx), mod(y0 + j, fy), seed) & 255;
    return GX[g]! * (dx - i) + GY[g]! * (dy - j);
  };
  const a = fade(dx);
  const top = corner(0, 0) * (1 - a) + corner(1, 0) * a;
  const low = corner(0, 1) * (1 - a) + corner(1, 1) * a;
  const b = fade(dy);
  return (top * (1 - b) + low * b) * 1.5;
}

export function fbm(u: number, v: number, f: number, octaves: number, seed: number, fy = f) {
  let sum = 0;
  let amp = 0.5;
  for (let o = 0; o < octaves; o++) {
    sum += amp * perlin(u, v, f << o, fy << o, seed + o * 17);
    amp *= 0.5;
  }
  return sum;
}

/** Cells: distance to the nearest point, to the edge between two cells, and the number of the cell. */
export function cells(
  u: number,
  v: number,
  f: number,
  seed: number,
): [near: number, edge: number, id: number] {
  const x = u * f;
  const y = v * f;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  let a = 9;
  let b = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = mod(x0 + i, f);
      const cy = mod(y0 + j, f);
      const d = Math.hypot(
        x0 + i + random(cx, cy, seed) - x,
        y0 + j + random(cx, cy, seed + 1) - y,
      );
      if (d < a) {
        b = a;
        a = d;
        id = hash(cx, cy, seed + 2);
      } else if (d < b) b = d;
    }
  return [a, b - a, id / 4294967296];
}

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : Math.min(x, b));
export const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
