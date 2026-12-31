import { makeLevel } from '@lie/sim';
import { DataUtils } from 'three';
import { bake } from './bake.ts';

/** Bakes away from the page, so the lobby keeps moving meanwhile. */
self.onmessage = ({ data }: MessageEvent<{ seed: number; flicker: boolean }>) => {
  const { color, dir } = bake(makeLevel(data.seed), data.flicker);
  const half = (a: Float32Array) => Uint16Array.from(a, (x) => DataUtils.toHalfFloat(x));
  const out = [half(color), half(dir)] as const;
  self.postMessage(out, { transfer: out.map((a) => a.buffer) });
};
