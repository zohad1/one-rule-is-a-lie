import { CEILING, CELL, COLS, type Door, type Level, ROWS, type Room, route, WALL } from '@lie/sim';
import type { BufferGeometry } from 'three/webgpu';
import { type Look, look, Shape } from './shape.ts';

export const DOOR = 2.12;
const CABIN = 2.45;
export const ceilingOf = (room: Room) => (room.kind === 'cabin' ? CABIN : CEILING);

interface Finish {
  low: Look;
  high: Look;
  /** Up to where the lower part goes. */
  line: number;
  floor: Look;
  ceiling: Look;
  trim: Look;
}
const CREAM = look('plaster', '#e6dcc0');
const CEIL = look('ceiling');
const STEEL = look('steel');
const TRIM = look('enamel', '#4c5a50');
const finish = (more: Partial<Finish>): Finish => ({
  low: look('tiles'),
  high: CREAM,
  line: 1.38,
  floor: look('floor'),
  ceiling: CEIL,
  trim: TRIM,
  ...more,
});
const FINISH: Record<Room['kind'], Finish> = {
  hall: finish({ low: look('tiles', '#a9c6b1') }),
  lift: finish({ low: look('tiles', '#a9c6b1') }),
  cabin: finish({
    low: look('steel', '#8b8478'),
    high: look('steel', '#a39d90'),
    line: 1.0,
    floor: look('steel', '#4a4844', { metal: 0.6 }),
    ceiling: look('enamel', '#6b6a62'),
    trim: look('wood', '#c49a6a'),
  }),
  security: finish({
    low: look('wood', '#9c8a70'),
    high: look('plaster', '#8f9a92'),
    line: 1.05,
    floor: look('lino', '#8a6f58'),
    trim: look('wood', '#6f5a40'),
  }),
  generator: finish({
    low: look('concrete', '#a8a294'),
    high: look('concrete'),
    line: 1.2,
    floor: look('concrete', '#8e8a80'),
    ceiling: look('concrete', '#77736a'),
    trim: look('enamel', '#8d6a22'),
  }),
  ward: finish({ low: look('plaster', '#8fb0a4'), line: 1.5, floor: look('lino', '#7f8f78') }),
  theatre: finish({
    low: look('tiles', '#cfe6da'),
    high: look('tiles', '#cfe6da'),
    line: 2.1,
    floor: look('lino', '#a3b3a8'),
  }),
  morgue: finish({
    low: look('tiles', '#dfe5dd'),
    high: look('tiles', '#dfe5dd'),
    line: 2.1,
    floor: look('concrete', '#9aa09a'),
  }),
  office: finish({
    low: look('wood', '#b59468'),
    high: look('plaster', '#c4a878'),
    line: 1.0,
    floor: look('wood', '#8f7354', { turn: true }),
    trim: look('wood', '#7c5a38'),
  }),
  store: finish({
    low: look('concrete', '#8b8d80'),
    high: look('plaster', '#a9a490'),
    line: 1.1,
    floor: look('concrete', '#a39a86'),
  }),
  laundry: finish({ low: look('tiles', '#c9d3d6'), line: 1.8, floor: look('concrete', '#90948e') }),
  washroom: finish({ low: look('tiles', '#d9cfa6'), line: 2.1, floor: look('tiles', '#6f7266') }),
};

const NAMES: Record<Room['kind'], string> = {
  hall: '',
  cabin: '',
  lift: 'LIFT',
  security: 'SECURITY',
  generator: 'POWER',
  ward: 'WARD',
  theatre: 'THEATRE',
  morgue: 'MORTUARY',
  office: 'OFFICE',
  store: 'STORES',
  laundry: 'LAUNDRY',
  washroom: 'WASHROOM',
};
export interface Sign {
  text: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  red: boolean;
}

/** Pieces of 10 by 10 metres, so what is behind the camera is not drawn. */
const PIECE = 40;

export function buildLevel(level: Level): {
  pieces: BufferGeometry[];
  floors: BufferGeometry[];
  signs: Sign[];
} {
  const { cells, rooms, doors } = level;
  const shapes = new Map<number, Shape>();
  const grounds = new Map<number, Shape>();
  const pick = (map: Map<number, Shape>, x: number, z: number) => {
    const key = Math.floor(z / PIECE) * 10 + Math.floor(x / PIECE);
    const s = map.get(key) ?? new Shape();
    map.set(key, s);
    return s;
  };
  const at = (x: number, z: number) =>
    x < 0 || z < 0 || x >= COLS || z >= ROWS ? WALL : cells[z * COLS + x]!;
  const door = new Map<number, Door>();
  for (const d of doors)
    for (let i = 0; i < Math.round(d.width / CELL); i++) {
      const o = (i + 0.5) * CELL - d.width / 2;
      const x = Math.floor((d.along === 'x' ? d.x + o : d.x) / CELL);
      const z = Math.floor((d.along === 'z' ? d.z + o : d.z) / CELL);
      door.set(z * COLS + x, d);
    }
  const isDoor = (x: number, z: number) => door.has(z * COLS + x);

  // Walls. Runs of equal cells become one face.
  for (const [dx, dz] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ] as const) {
    const lines = dx ? COLS : ROWS;
    const length = dx ? ROWS : COLS;
    for (let a = 0; a < lines; a++) {
      let from = -1;
      let room = -1;
      for (let b = 0; b <= length; b++) {
        const x = dx ? a : b;
        const z = dx ? b : a;
        const r = b < length ? at(x, z) : WALL;
        const open =
          r !== WALL && !isDoor(x, z) && (at(x + dx, z + dz) === WALL || isDoor(x + dx, z + dz));
        // A door has its own frame, so the wall stops there.
        const gap = open && isDoor(x + dx, z + dz);
        const same = open && !gap && r === room && b % PIECE !== 0;
        if (from >= 0 && !same) {
          wall(dx ? a : from, dx ? from : a, b - from, dx, dz, rooms[room]!);
          from = -1;
        }
        if (open && !gap && from < 0) {
          from = b;
          room = r;
        }
      }
    }
  }
  function wall(x: number, z: number, n: number, dx: number, dz: number, room: Room) {
    const s = pick(shapes, x, z);
    const f = FINISH[room.kind];
    const top = ceilingOf(room);
    const w = n * CELL;
    // Looking at the wall, u goes to the right.
    const cx = (dx ? x + (dx > 0 ? 1 : 0) : x + n / 2) * CELL;
    const cz = (dz ? z + (dz > 0 ? 1 : 0) : z + n / 2) * CELL;
    const yaw = Math.atan2(-dx, -dz);
    const u0 = (dx ? z * -dx : x * dz) * CELL - (dx ? (dx > 0 ? w : 0) : dz > 0 ? 0 : w);
    s.at(
      cx,
      0,
      cz,
      () => {
        const h = w / 2;
        const band = (l: Look, a: number, b: number, out = 0) =>
          s.quad(l, [-h, a, out], [h, a, out], [h, b, out], [-h, b, out], u0, -a);
        const line = Math.min(f.line, top);
        band(f.low, 0, line);
        band(f.high, line, top);
        s.box(f.trim, w, 0.13, 0.022, 0, 0.065, 0.011, 0.006);
        if (line < top - 0.1) s.box(f.trim, w, 0.05, 0.026, 0, line, 0.013, 0.008);
        if (room.kind === 'hall' && n > 3) {
          // A rail for patients.
          s.box(look('wood', '#a8743f'), w, 0.11, 0.035, 0, 0.92, 0.075, 0.014);
          for (let k = 0.5; k < n / 4; k++)
            s.box(STEEL, 0.03, 0.05, 0.06, -h + k, 0.92, 0.03, 0.004);
        }
        if (room.kind === 'cabin')
          s.tube(
            STEEL,
            [
              [-h + 0.08, 0.9, 0.06],
              [h - 0.08, 0.9, 0.06],
            ],
            0.018,
            10,
          );
      },
      0,
      yaw,
    );
  }

  // Floors and ceilings.
  for (let z = 0; z < ROWS; z++)
    for (let x = 0; x < COLS; ) {
      const r = at(x, z);
      if (r === WALL) {
        x++;
        continue;
      }
      let e = x + 1;
      while (e < COLS && at(e, z) === r && e % PIECE) e++;
      const room = rooms[r]!;
      const f = FINISH[room.kind];
      const [a, b, c, d] = [x * CELL, e * CELL, z * CELL, (z + 1) * CELL];
      const y = ceilingOf(room);
      pick(grounds, x, z).quad(f.floor, [a, 0, d], [b, 0, d], [b, 0, c], [a, 0, c], a, d);
      pick(shapes, x, z).quad(f.ceiling, [a, y, c], [b, y, c], [b, y, d], [a, y, d], a, -c);
      x = e;
    }

  const signs: Sign[] = [];
  const count: Partial<Record<Room['kind'], number>> = {};
  for (const d of doors) frame(d);
  function frame(d: Door) {
    const s = pick(shapes, Math.floor(d.x / CELL), Math.floor(d.z / CELL));
    const w = d.width;
    const paint = d.kind === 'lift' ? look('steel', '#b8ab92') : TRIM;
    const t = CELL + 0.05;
    s.at(
      d.x,
      0,
      d.z,
      () => {
        for (const x of [-1, 1])
          s.box(paint, 0.09, DOOR, t, x * (w / 2 - 0.025), DOOR / 2, 0, 0.008);
        s.box(paint, w, 0.1, t, 0, DOOR - 0.03, 0, 0.008);
        // The wall above the door.
        const first = rooms[d.rooms[0]]!;
        const ahead =
          d.along === 'x'
            ? (first.z + first.h / 2) * CELL > d.z
            : (first.x + first.w / 2) * CELL > d.x;
        for (const [k, side] of [
          [0, ahead ? 1 : -1],
          [1, ahead ? -1 : 1],
        ] as const) {
          const l = FINISH[rooms[d.rooms[k]]!.kind].high;
          const h = CEILING;
          const z = (side * CELL) / 2;
          const a = (-side * w) / 2;
          s.quad(l, [a, DOOR, z], [-a, DOOR, z], [-a, h, z], [a, h, z], d.x + d.z, 0);
        }
        s.box(STEEL, w - 0.08, 0.012, CELL, 0, 0.004, 0, 0.003);
      },
      0,
      d.along === 'x' ? 0 : Math.PI / 2,
    );
    if (d.rooms[0] === d.rooms[1]) return;
    const [inner, outer] = d.rooms.map((i) => rooms[i]!) as [Room, Room];
    for (const [room, other] of [
      [inner, outer],
      [outer, inner],
    ] as const) {
      const text = NAMES[room.kind];
      if (!text || other.kind !== 'hall') continue;
      const n = (count[room.kind] ?? 0) + 1;
      count[room.kind] = n;
      const many = rooms.filter((o) => o.kind === room.kind).length > 1;
      // The sign hangs on the side of the corridor.
      const side =
        d.along === 'x'
          ? Math.sign((other.z + other.h / 2) * CELL - d.z)
          : Math.sign((other.x + other.w / 2) * CELL - d.x);
      signs.push({
        text: many ? `${text} ${n}` : text,
        x: d.x + (d.along === 'z' ? side * 0.142 : 0),
        y: 2.42,
        z: d.z + (d.along === 'x' ? side * 0.142 : 0),
        yaw: d.along === 'x' ? (side > 0 ? 0 : Math.PI) : (side * Math.PI) / 2,
        red: room.kind === 'lift' || room.kind === 'security',
      });
    }
  }

  // Pipes and a cable tray under the ceiling of the corridors.
  const hall = rooms[0]!;
  const iron = look('steel', '#7d766a');
  const lag = look('fabric', '#9b907a');
  const run = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => {
    const long = Math.hypot(x1 - x0, z1 - z0);
    const parts = Math.ceil(long / PIECE);
    for (let i = 0; i < parts; i++) {
      const a = i / parts;
      const b = (i + 1) / parts;
      const p = (t: number, o: number, y: number): [number, number, number] => [
        (x0 + (x1 - x0) * t + nx * o) * CELL,
        y,
        (z0 + (z1 - z0) * t + nz * o) * CELL,
      ];
      const [mx, , mz] = p((a + b) / 2, 0, 0);
      const s = pick(shapes, Math.floor(mx / CELL), Math.floor(mz / CELL));
      s.tube(lag, [p(a, 0.8, 2.72), p(b, 0.8, 2.72)], 0.075, 14);
      s.tube(iron, [p(a, 1.6, 2.79), p(b, 1.6, 2.79)], 0.032, 10);
      s.tube(iron, [p(a, 2.0, 2.81), p(b, 2.0, 2.81)], 0.02, 8);
      const n = Math.round(((b - a) * long * CELL) / 1.6);
      for (let k = 0; k < n; k++) {
        const c = p(a + ((b - a) * (k + 0.5)) / n, 1.4, 2.82);
        const wide = nx ? 0.42 : 0.03;
        s.box(iron, wide, 0.02, nx ? 0.03 : 0.42, c[0], 2.86, c[2], 0.004);
        const q = p(a + ((b - a) * (k + 0.5)) / n, 0.8, 2.72);
        s.box(iron, nx ? 0.17 : 0.035, 0.17, nx ? 0.035 : 0.17, q[0], 2.72, q[2], 0.01);
      }
    }
  };
  const [l, t, r, b] = [hall.x, hall.z, hall.x + hall.w, hall.z + hall.h];
  run(l, t, r, t, 0, 1);
  run(r, t, r, b, -1, 0);
  run(r, b, l, b, 0, -1);
  run(l, b, l, t, 1, 0);

  // Lines on the floor, as in real hospitals: red goes to the lift, green to the camera room.
  const lift = doors.find(
    (d) => d.kind === 'double' && d.rooms.some((i) => rooms[i]!.kind === 'lift'),
  )!;
  const eyes = doors.find(
    (d) => d.rooms.some((i) => rooms[i]!.kind === 'security') && d.rooms.includes(0),
  )!;
  const way = route(level, lift.x, lift.z, eyes.x, eyes.z) ?? [];
  [look('enamel', '#8f1d12'), look('enamel', '#2e6b4a')].forEach((paint, i) => {
    let [x, z] = [lift.x, lift.z];
    for (const [nx, nz] of way) {
      const len = Math.hypot(nx - x, nz - z);
      const yaw = Math.atan2(nx - x, nz - z);
      const o = (i - 0.5) * 0.13;
      for (let k = 0; k < len; k += 2) {
        const e = Math.min(len, k + 2);
        const m = (k + e) / 2;
        const px = x + Math.sin(yaw) * m;
        const pz = z + Math.cos(yaw) * m;
        const s = pick(shapes, Math.floor(px / CELL), Math.floor(pz / CELL));
        s.at(
          px,
          0.003,
          pz,
          () => {
            const h = (e - k) / 2 + 0.03;
            s.quad(
              paint,
              [o - 0.045, 0, h],
              [o + 0.045, 0, h],
              [o + 0.045, 0, -h],
              [o - 0.045, 0, -h],
              k,
              m,
            );
          },
          0,
          yaw,
        );
      }
      [x, z] = [nx, nz];
    }
  });

  lamps(level, (x, z) => pick(shapes, Math.floor(x / CELL), Math.floor(z / CELL)));
  return {
    pieces: [...shapes.values()].map((s) => s.geometry()),
    floors: [...grounds.values()].map((s) => s.geometry()),
    signs,
  };
}

function lamps(level: Level, pick: (x: number, z: number) => Shape) {
  const body = look('enamel', '#8d8f86');
  for (const p of level.lamps) {
    const s = pick(p.x, p.z);
    const room = level.rooms[level.cells[Math.floor(p.z / CELL) * COLS + Math.floor(p.x / CELL)]!];
    if (!room) continue;
    const [r, g, b] = p.tint;
    const glow = p.state === 'dead' ? 0 : p.state === 'flicker' ? 2 : p.state === 'red' ? 3 : 1;
    const lit: Look = glow
      ? { ...look('rubber'), tint: [r, g, b], glow }
      : look('rubber', '#6d6f66');
    s.at(p.x, 0, p.z, () => {
      if (p.state === 'red') {
        s.box(body, 0.2, 0.06, 0.2, 0, p.y + 0.05, 0, 0.01);
        s.lathe(
          lit,
          [
            [0, -0.07],
            [0.05, -0.06],
            [0.075, -0.02],
            [0.08, 0.03],
          ],
          18,
          0,
          p.y,
          0,
        );
      } else if (p.y < 2.2) {
        // The big lamp over the operating table.
        s.tube(
          STEEL,
          [
            [0.5, CEILING, 0],
            [0.5, 2.5, 0],
            [0, 2.35, 0],
            [0, p.y + 0.15, 0],
          ],
          0.03,
          12,
          0.12,
        );
        s.lathe(
          look('enamel', '#c8cdc4'),
          [
            [0, 0.17],
            [0.2, 0.15],
            [0.42, 0.06],
            [0.44, 0],
            [0.42, 0],
          ],
          32,
          0,
          p.y,
          0,
        );
        for (let i = 0; i < 7; i++) {
          const a = (i / 6) * Math.PI * 2;
          const o = i === 6 ? 0 : 0.27;
          s.lathe(
            lit,
            [
              [0, 0.0],
              [0.09, 0.004],
              [0.1, 0.03],
            ],
            16,
            Math.cos(a) * o,
            p.y,
            Math.sin(a) * o,
          );
          s.lathe(
            STEEL,
            [
              [0.1, -0.004],
              [0.108, 0],
              [0.108, 0.04],
            ],
            16,
            Math.cos(a) * o,
            p.y,
            Math.sin(a) * o,
          );
        }
      } else {
        const y = ceilingOf(room) - 0.035;
        const dead = p.state === 'dead';
        // A dead lamp may hang from one end.
        s.at(
          0,
          y,
          0,
          () => {
            s.box(body, 0.34, 0.07, 1.24, 0, 0, 0, 0.012);
            for (const x of [-0.08, 0.08])
              s.at(x, -0.045, 0, () => s.cylinder(lit, 0.019, 1.14, 0, 0, 0, 10), Math.PI / 2);
            for (const z of [-0.59, 0.59]) s.box(body, 0.26, 0.05, 0.03, 0, -0.045, z, 0.006);
          },
          dead && Math.floor(p.x * 7) % 3 === 0 ? 0.16 : 0,
        );
      }
    });
  }
}

/** One wing of a door, hinged at x = 0. */
export function leafGeometry(kind: Door['kind'], w: number) {
  const s = new Shape();
  const h = DOOR - 0.09;
  if (kind === 'lift') {
    s.box(look('steel', '#a89f8e'), w, h, 0.045, w / 2, h / 2, 0, 0.006);
    for (let i = 1; i < 4; i++) s.box(STEEL, 0.012, h - 0.1, 0.052, (w * i) / 4, h / 2, 0, 0.003);
    return s.geometry();
  }
  const paint = kind === 'double' ? look('enamel', '#7f9184') : look('enamel', '#9aa08c');
  s.box(paint, w - 0.01, h, 0.045, w / 2, h / 2, 0, 0.006);
  for (const z of [-0.024, 0.024]) {
    s.box(STEEL, w - 0.09, 0.28, 0.004, w / 2, 0.17, z, 0.001);
    if (kind === 'double') {
      s.box(STEEL, 0.13, 0.32, 0.004, w - 0.13, 1.08, z, 0.001);
      s.box(TRIM, 0.3, 0.52, 0.012, w * 0.55, 1.5, z, 0.004);
      s.box(look('rubber', '#141d1a'), 0.25, 0.47, 0.014, w * 0.55, 1.5, z, 0.002);
    } else {
      s.box(STEEL, 0.05, 0.2, 0.006, w - 0.1, 1.02, z, 0.002);
      const o = Math.sign(z);
      s.tube(
        STEEL,
        [
          [w - 0.1, 1.05, z],
          [w - 0.1, 1.05, z + o * 0.05],
          [w - 0.22, 1.05, z + o * 0.05],
        ],
        0.01,
        8,
        0.02,
      );
    }
  }
  return s.geometry();
}
