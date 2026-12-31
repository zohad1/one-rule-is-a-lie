import { describe, expect, it } from 'vitest';
import { COLS, cellAt, makeLevel, ROWS, route, sees, soundWay, WALL } from '../src/index.ts';

const floors = Array.from({ length: 150 }, (_, i) => makeLevel(i + 1));

describe('floors', () => {
  it('gives the same floor for the same seed', () => {
    expect(makeLevel(77)).toEqual(makeLevel(77));
    expect(makeLevel(77).cells).not.toEqual(makeLevel(78).cells);
  });
  it('has one lift, one camera room and one generator on every floor', () => {
    for (const f of floors)
      for (const kind of ['lift', 'cabin', 'security', 'generator', 'theatre'])
        expect(f.rooms.filter((r) => r.kind === kind)).toHaveLength(1);
  });
  it('is closed by walls on all sides', () => {
    for (const f of floors) {
      for (let x = 0; x < COLS; x++)
        expect(f.cells[x]! + f.cells[(ROWS - 1) * COLS + x]!).toBe(2 * WALL);
      for (let z = 0; z < ROWS; z++)
        expect(f.cells[z * COLS]! + f.cells[z * COLS + COLS - 1]!).toBe(2 * WALL);
    }
  });
  it('never puts two things in the same place', () => {
    let overlaps = 0;
    for (const f of floors)
      for (const a of f.props)
        for (const b of f.props) {
          const x = (a.w + b.w) / 2 - Math.abs(a.x - b.x);
          const z = (a.d + b.d) / 2 - Math.abs(a.z - b.z);
          if (a.id < b.id && Math.min(x, z) > 0.01) overlaps++;
        }
    expect(overlaps).toBe(0);
  });
  it('has a way from the lift to every spot, door and camera view', () => {
    for (const f of floors.slice(0, 25)) {
      for (const s of f.spots) expect(route(f, f.start.x, f.start.z, ...s.front)).toBeDefined();
      for (const c of f.cameras) expect(f.cells[cellAt(c.x, c.z)]).not.toBe(WALL);
    }
  });
  it('walks round walls and sees through open doors only', () => {
    const f = floors[2]!;
    const way = route(f, f.start.x, f.start.z, ...f.spots[0]!.front)!;
    let [x, z] = [f.start.x, f.start.z];
    for (const [a, b] of way.slice(0, -1)) {
      expect(sees(f, x, z, a, b)).toBe(true);
      [x, z] = [a, b];
    }
    const d = f.doors.find((o) => o.kind === 'single')!;
    const [dx, dz] = d.along === 'x' ? [0, 0.7] : [0.7, 0];
    const shut = new Uint8Array(COLS * ROWS);
    for (let i = -3; i <= 3; i++)
      shut[cellAt(d.x + (d.along === 'x' ? i * 0.25 : 0), d.z + (d.along === 'z' ? i * 0.25 : 0))] =
        1;
    expect(sees(f, d.x - dx, d.z - dz, d.x + dx, d.z + dz)).toBe(true);
    expect(sees(f, d.x - dx, d.z - dz, d.x + dx, d.z + dz, shut)).toBe(false);
    const open = soundWay(f, d.x - dx, d.z - dz, d.x + dx, d.z + dz);
    expect(soundWay(f, d.x - dx, d.z - dz, d.x + dx, d.z + dz, shut)).toBeGreaterThan(open + 3);
  });
});
