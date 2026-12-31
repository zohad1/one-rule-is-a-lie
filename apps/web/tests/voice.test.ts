import { readFileSync } from 'node:fs';
import { cellAt, doorCells, fillShut, makeLevel, soundField } from '@lie/sim';
import { describe, expect, test } from 'vitest';
import { hear } from '../src/audio/sound.ts';
import { SOUNDS } from '../src/audio/synth.ts';
import { tidy } from '../src/audio/voice.ts';
import { named } from '../src/game/together.ts';

describe('sound finds its way', () => {
  const level = makeLevel(11);
  const none = new Uint8Array(level.cells.length);
  const door = level.doors.find((d) => d.kind !== 'lift')!;
  const ear = level.start;

  test('near is louder than far, and far is dull', () => {
    const field = soundField(level, ear.x, ear.z, none);
    const near = hear(level, field, none, ear, ear.x + 0.6, ear.z, 20);
    const lots = level.spots
      .filter((s) => Math.hypot(s.front[0] - ear.x, s.front[1] - ear.z) > 2)
      .map((s) => hear(level, field, none, ear, s.front[0], s.front[1], 20))
      .filter((h) => h.gain > 0);
    expect(near.gain).toBeGreaterThan(0.7);
    for (const h of lots) {
      expect(h.gain).toBeLessThan(near.gain);
      expect(h.cut).toBeLessThan(near.cut);
      expect(Math.hypot(h.dx, h.dz)).toBeLessThan(1.001);
    }
  });

  test('a closed door makes the other side quieter', () => {
    const cells = level.doors.map((d) => doorCells(level, d));
    const shut = new Uint8Array(level.cells.length);
    fillShut(
      cells,
      level.doors.map((d) => d !== door),
      shut,
    );
    const c = cells[level.doors.indexOf(door)]!;
    expect(c.every((i) => shut[i])).toBe(true);
    expect(shut[cellAt(ear.x, ear.z)]).toBe(0);
    const side = level.spots.find((s) => {
      const open = soundField(level, s.front[0], s.front[1], none);
      const closed = soundField(level, s.front[0], s.front[1], shut);
      return closed[cellAt(ear.x, ear.z)]! > open[cellAt(ear.x, ear.z)]! + 0.5;
    });
    if (!side) return;
    const at = { x: side.front[0], z: side.front[1] };
    const gain = (grid: Uint8Array) =>
      hear(level, soundField(level, ear.x, ear.z, grid, 90), grid, ear, at.x, at.z, 60).gain;
    expect(gain(shut)).toBeLessThan(gain(none));
  });
});

test('silence around a word is cut and quiet voices become loud', () => {
  const rate = 8000;
  const wave = Float32Array.from({ length: rate }, (_, i) =>
    i > 3000 && i < 5000 ? Math.sin(i * 0.3) * 0.1 : 0,
  );
  const out = tidy(wave, rate);
  expect(out.length).toBeGreaterThan(2000);
  expect(out.length).toBeLessThan(3500);
  expect(Math.max(...out)).toBeCloseTo(0.8, 1);
  expect(tidy(new Float32Array(rate), rate)).toHaveLength(0);
});

test('nobody has the same name', () => {
  const crew = ['', 'Ada', ' ', 'Ada'].map((name) => ({ name }));
  expect(named(crew).map((m) => m.name)).toEqual([
    'Night worker',
    'Ada',
    'Night worker 2',
    'Ada 2',
  ]);
});

test('every sound the round can make exists', () => {
  const world = readFileSync(
    new URL('../../../packages/sim/src/world.ts', import.meta.url),
    'utf8',
  );
  const names = [...world.matchAll(/#sound\(\s*'([a-z-]+)'/g)].map((m) => m[1]!);
  expect(names.length).toBeGreaterThan(8);
  for (const n of names) if (n !== 'caught') expect(SOUNDS, n).toHaveProperty(n);
});
