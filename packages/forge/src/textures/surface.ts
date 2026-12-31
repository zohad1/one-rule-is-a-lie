import { clamp, mix, random } from './noise.ts';

export type Rgb = [number, number, number];
export const hex = (s: string): Rgb =>
  [1, 3, 5].map((i) => Number.parseInt(s.slice(i, i + 2), 16) / 255) as Rgb;
export const blend = (a: Rgb, b: Rgb, t: number): Rgb => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
export const shade = (a: Rgb, t: number): Rgb => [a[0] * t, a[1] * t, a[2] * t];

export interface Texel {
  color: Rgb;
  /** Height in millimetres. */
  height: number;
  rough: number;
}

export interface Surface {
  name: string;
  /** Size of one tile in metres. */
  size: number;
  at(u: number, v: number, lines: (u: number, v: number) => number): Texel;
  scratches?: number;
}

/** Thin random scratches that also wrap around the border. */
function scratchMap(n: number, count: number, seed: number) {
  const out = new Float32Array(n * n);
  for (let i = 0; i < count; i++) {
    let x = random(i, 0, seed) * n;
    let y = random(i, 1, seed) * n;
    let dir = random(i, 2, seed) * Math.PI * 2;
    const length = n * (0.02 + random(i, 3, seed) ** 3 * 0.45);
    const depth = 0.25 + 0.75 * random(i, 4, seed) ** 2;
    const bend = (random(i, 5, seed) - 0.5) * 0.008;
    for (let k = 0; k < length; k++) {
      x += Math.cos(dir);
      y += Math.sin(dir);
      dir += bend;
      const c = (((y | 0) % n) + n) % n;
      const r = (((x | 0) % n) + n) % n;
      const fade = Math.min(1, (length - k) / 30, k / 30);
      out[c * n + r] = Math.max(out[c * n + r]!, depth * fade);
    }
  }
  return out;
}

/** Turns one surface into its texture maps: base colour, and normal x, normal y with roughness. */
export function bake(surface: Surface, n: number) {
  const height = new Float32Array(n * n);
  const color = new Uint8Array(n * n * 3);
  const detail = new Uint8Array(n * n * 3);
  const tint = new Float32Array(n * n * 3);
  const rough = new Float32Array(n * n);
  const lines = scratchMap(n, surface.scratches ?? 0, 91);
  const line = (u: number, v: number) => lines[((v * n) | 0) * n + ((u * n) | 0)]!;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const t = surface.at((x + 0.5) / n, (y + 0.5) / n, line);
      height[i] = t.height;
      rough[i] = t.rough;
      tint.set(t.color, i * 3);
    }
  const soft = blur(height, n, Math.round(n / 90));
  const pixel = (surface.size * 1000) / n;
  const h = (x: number, y: number) => height[((y + n) % n) * n + ((x + n) % n)]!;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = (h(x - 1, y) - h(x + 1, y)) / (2 * pixel);
      const dy = (h(x, y + 1) - h(x, y - 1)) / (2 * pixel);
      const len = Math.hypot(dx, dy, 1);
      // Dirt stays in the deep places.
      const cavity = clamp(1 + (height[i]! - soft[i]!) * 0.55, 0.45, 1.12);
      for (let k = 0; k < 3; k++) color[i * 3 + k] = 255 * clamp(tint[i * 3 + k]! * cavity);
      detail[i * 3] = 127.5 + (127.5 * dx) / len;
      detail[i * 3 + 1] = 127.5 + (127.5 * dy) / len;
      detail[i * 3 + 2] = 255 * clamp(rough[i]! + (1 - Math.min(1, cavity)) * 0.4, 0.04, 1);
    }
  return { color, detail };
}

function blur(src: Float32Array, n: number, r: number) {
  let from = src;
  for (const [sx, sy] of [
    [1, 0],
    [0, 1],
  ] as const) {
    const to = new Float32Array(n * n);
    for (let a = 0; a < n; a++) {
      let sum = 0;
      const at = (k: number) => {
        const m = (k + n) % n;
        return from[sx ? a * n + m : m * n + a]!;
      };
      for (let k = -r; k <= r; k++) sum += at(k);
      for (let b = 0; b < n; b++) {
        to[sy ? b * n + a : a * n + b] = sum / (2 * r + 1);
        sum += at(b + r + 1) - at(b - r);
      }
    }
    from = to;
  }
  return from;
}
