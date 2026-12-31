import { CELL, makeLevel } from '@lie/sim';
import { expect, test } from 'vitest';
import { swingWay } from '../src/engine/floor.ts';
import { handGeometry, hatGeometry, pocketGeometry, torchGeometry } from '../src/kit/gear.ts';
import { fuseGeometry, propGeometry } from '../src/kit/props.ts';
import { LAYER } from '../src/kit/shape.ts';
import { bake } from '../src/light/bake.ts';

test('every model of the kit is sound', () => {
  const kinds = new Set([3, 11, 12].flatMap((s) => makeLevel(s).props.map((p) => p.kind)));
  const all = [
    ...[...kinds].map((k) => [k, propGeometry(k)] as const),
    ['fuse', fuseGeometry()] as const,
    ['torch', torchGeometry()] as const,
    ['hand', handGeometry('#6a2c17')] as const,
    ['pocket', pocketGeometry()] as const,
    ...['service', 'porter', 'surgeon', 'orderly', 'warden', 'patient'].map(
      (o) => [o, hatGeometry(o, '#888888', '#444444')!] as const,
    ),
  ];
  const layers = Object.keys(LAYER).length;
  for (const [name, g] of all) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const surf = g.getAttribute('surf');
    expect(p.count, name).toBeGreaterThan(20);
    expect([...(p.array as Float32Array)].every(Number.isFinite), name).toBe(true);
    for (let i = 0; i < n.count; i += 7) {
      expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)), name).toBeCloseTo(1, 1);
      expect(surf.getX(i)).toBeLessThan(layers);
    }
  }
});

test('no open door stands in front of a camera', () => {
  for (const seed of [1, 2, 3, 11, 12, 40, 77]) {
    const level = makeLevel(seed);
    for (const d of level.doors) {
      const s = -swingWay(level, d) * d.width * (d.kind === 'single' ? 0.5 : 0.25);
      const [x, z] = d.along === 'x' ? [d.x, d.z + s] : [d.x + s, d.z];
      // The corridor is one big room around the others, so the last match counts.
      const at = level.rooms.findLast(
        (r) => x > r.x * CELL && x < (r.x + r.w) * CELL && z > r.z * CELL && z < (r.z + r.h) * CELL,
      );
      if (d.kind !== 'lift' && at?.kind === 'hall')
        expect(d.rooms.every((r) => level.rooms[r]!.kind === 'hall')).toBe(true);
    }
  }
});

test('the baked light is bright under a lamp and never broken', () => {
  const level = makeLevel(11);
  const { color } = bake(level, false);
  let top = 0;
  for (const v of color) {
    if (!Number.isFinite(v) || v < 0) throw new Error(`light value ${v}`);
    top = Math.max(top, v);
  }
  expect(top).toBeGreaterThan(0.05);
});
