import { CELL, COLS, type Door, type Level, ROWS, type Room, type Spot, WALL } from './level.ts';
import type { Rng } from './rng.ts';

export type PropKind =
  | 'bed'
  | 'locker'
  | 'cabinet'
  | 'shelf'
  | 'desk'
  | 'chair'
  | 'sink'
  | 'trolley'
  | 'wheelchair'
  | 'table'
  | 'drawers'
  | 'washer'
  | 'generator'
  | 'crate'
  | 'drip'
  | 'bench'
  | 'radiator'
  | 'screens'
  | 'panel'
  | 'bin';

/** Centre in metres. `turn` counts quarter turns; at 0 the back is towards smaller z. */
export interface Prop {
  id: number;
  kind: PropKind;
  room: number;
  x: number;
  z: number;
  turn: 0 | 1 | 2 | 3;
  w: number;
  d: number;
  solid: boolean;
}

/** Width, depth and the height of the top on which something can lie. */
export const SIZE: Record<PropKind, [w: number, d: number, top?: number]> = {
  bed: [0.95, 2.05],
  locker: [0.6, 0.6],
  cabinet: [0.95, 0.45, 0.92],
  shelf: [1.2, 0.45, 1.05],
  desk: [1.5, 0.75, 0.78],
  chair: [0.5, 0.5],
  sink: [0.65, 0.5],
  trolley: [0.85, 0.5, 0.88],
  wheelchair: [0.65, 0.9],
  table: [0.75, 2.05],
  drawers: [2.4, 0.9],
  washer: [0.8, 0.8, 1.02],
  generator: [1.9, 0.95],
  crate: [0.65, 0.65, 0.62],
  drip: [0.4, 0.4],
  bench: [1.7, 0.5],
  radiator: [1.1, 0.2],
  screens: [3.5, 0.95],
  panel: [0.6, 0.15],
  bin: [0.4, 0.4],
};

type Want = [kind: PropKind, count: number];
const ALONG_WALLS: Partial<Record<Room['kind'], Want[]>> = {
  lift: [
    ['bench', 2],
    ['bin', 1],
    ['radiator', 1],
    ['wheelchair', 1],
  ],
  generator: [
    ['generator', 1],
    ['shelf', 2],
    ['crate', 4],
    ['locker', 1],
  ],
  security: [
    ['locker', 2],
    ['cabinet', 1],
    ['bin', 1],
  ],
  theatre: [
    ['cabinet', 3],
    ['sink', 2],
    ['trolley', 2],
    ['locker', 1],
    ['bin', 1],
  ],
  morgue: [
    ['drawers', 3],
    ['sink', 1],
    ['trolley', 1],
    ['cabinet', 1],
    ['locker', 1],
  ],
  office: [
    ['cabinet', 3],
    ['shelf', 2],
    ['radiator', 1],
    ['locker', 1],
    ['bin', 1],
  ],
  store: [
    ['shelf', 5],
    ['crate', 5],
    ['locker', 2],
    ['wheelchair', 1],
  ],
  laundry: [
    ['washer', 5],
    ['shelf', 2],
    ['bin', 2],
    ['locker', 1],
  ],
  washroom: [
    ['sink', 4],
    ['locker', 2],
    ['bin', 1],
    ['radiator', 1],
  ],
  ward: [
    ['cabinet', 2],
    ['locker', 1],
    ['drip', 2],
    ['wheelchair', 1],
    ['radiator', 1],
  ],
};

export function furnish(
  { cells, rooms, doors }: Pick<Level, 'cells' | 'rooms' | 'doors'>,
  r: Rng,
): { props: Prop[]; spots: Spot[]; blocked: Uint8Array } {
  const props: Prop[] = [];
  const spots: Spot[] = [];
  const taken = new Uint8Array(COLS * ROWS);
  for (let i = 0; i < taken.length; i++) if (cells[i] === WALL) taken[i] = 1;
  for (const d of doors) keepFree(taken, d);

  const cover = (x: number, z: number, w: number, d: number, visit: (cell: number) => void) => {
    const e = 1e-4;
    for (let j = Math.floor((z - d / 2 + e) / CELL); j < (z + d / 2 - e) / CELL; j++)
      for (let i = Math.floor((x - w / 2 + e) / CELL); i < (x + w / 2 - e) / CELL; i++)
        visit(j * COLS + i);
  };
  const place = (kind: PropKind, room: Room, x: number, z: number, turn: Prop['turn']) => {
    const [sw, sd] = SIZE[kind];
    const [w, d] = turn % 2 ? [sd, sw] : [sw, sd];
    let ok = true;
    cover(x, z, w, d, (c) => {
      if (taken[c] || cells[c] !== room.id) ok = false;
    });
    if (!ok) return;
    const thin = kind === 'radiator' || kind === 'panel';
    // The place in front stays free, so a body can stand there.
    const [fx, fz] = [
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 0],
    ][turn]!;
    const front: [number, number] = [x + fx! * (sd / 2 + 0.45), z + fz! * (sd / 2 + 0.45)];
    if (SIZE[kind][2] || kind === 'locker' || kind === 'generator' || kind === 'screens') {
      let clear = true;
      cover(front[0], front[1], 0.75, 0.75, (c) => {
        if (taken[c] === 1 || cells[c] !== room.id) clear = false;
      });
      if (!clear) return;
      cover(front[0], front[1], 0.75, 0.75, (c) => {
        taken[c] = 2;
      });
    }
    const prop: Prop = { id: props.length, kind, room: room.id, x, z, turn, w, d, solid: !thin };
    props.push(prop);
    cover(x, z, w, d, (c) => {
      taken[c] = 1;
    });
    return { prop, front };
  };
  const againstWall = (kind: PropKind, room: Room) => {
    const [w, d] = SIZE[kind];
    for (let k = 0; k < 40; k++) {
      const turn = r.int(0, 3) as Prop['turn'];
      const long = (turn % 2 ? room.h : room.w) * CELL;
      if (long < w + 0.2) continue;
      const a = w / 2 + 0.05 + r() * (long - w - 0.1);
      const x = [
        room.x * CELL + a,
        (room.x + room.w) * CELL - d / 2 - 0.02,
        room.x * CELL + a,
        room.x * CELL + d / 2 + 0.02,
      ][turn]!;
      const z = [
        room.z * CELL + d / 2 + 0.02,
        room.z * CELL + a,
        (room.z + room.h) * CELL - d / 2 - 0.02,
        room.z * CELL + a,
      ][turn]!;
      const done = place(kind, room, x, z, turn);
      if (done) return done;
    }
    return undefined;
  };
  const spot = (kind: Spot['kind'], done: ReturnType<typeof place>, y: number) => {
    if (!done) return;
    const { prop, front } = done;
    spots.push({ id: spots.length, kind, x: prop.x, y, z: prop.z, front, prop: prop.id });
  };

  for (const room of rooms) {
    const cx = (room.x + room.w / 2) * CELL;
    const cz = (room.z + room.h / 2) * CELL;
    if (room.kind === 'cabin') {
      const x = (room.x + room.w) * CELL - 0.09;
      props.push({
        id: props.length,
        kind: 'panel',
        room: room.id,
        x,
        z: cz,
        turn: 1,
        w: 0.15,
        d: 0.6,
        solid: false,
      });
      spots.push({
        id: spots.length,
        kind: 'panel',
        x,
        y: 1.35,
        z: cz,
        front: [x - 0.7, cz],
        prop: props.length - 1,
      });
      continue;
    }
    if (room.kind === 'security') {
      let done: ReturnType<typeof place>;
      for (const turn of r.shuffle([0, 1, 2, 3] as const)) {
        const x =
          turn === 1 ? (room.x + room.w) * CELL - 0.52 : turn === 3 ? room.x * CELL + 0.52 : cx;
        const z =
          turn === 0 ? room.z * CELL + 0.52 : turn === 2 ? (room.z + room.h) * CELL - 0.52 : cz;
        done = place('screens', room, x, z, turn);
        if (done) break;
      }
      spot('screens', done, 1.4);
    }
    if (room.kind === 'theatre') {
      place('table', room, cx, cz, 0);
      place('trolley', room, cx + 1.3, cz + 0.5, 1);
      place('drip', room, cx - 0.8, cz - 1, 0);
    }
    if (room.kind === 'office')
      for (let i = 0; i < (room.w > 24 ? 2 : 1); i++) {
        const done = place('desk', room, cx + (i - 0.5) * (room.w > 24 ? 3 : 0), cz, 0);
        if (done) {
          place('chair', room, done.prop.x, done.prop.z - 0.72, 0);
          spot('fuse', done, SIZE.desk[2]!);
        }
      }
    if (room.kind === 'ward') {
      const wide = room.w >= room.h;
      const long = (wide ? room.w : room.h) * CELL;
      for (let a = 1.1; a < long - 0.8; a += 2.15)
        for (const s of [0, 1]) {
          if (r.chance(0.18)) continue;
          const x = wide
            ? room.x * CELL + a
            : s
              ? (room.x + room.w) * CELL - 1.08
              : room.x * CELL + 1.08;
          const z = wide
            ? s
              ? (room.z + room.h) * CELL - 1.08
              : room.z * CELL + 1.08
            : room.z * CELL + a;
          place('bed', room, x, z, (wide ? (s ? 2 : 0) : s ? 1 : 3) as Prop['turn']);
        }
    }
    for (const [kind, count] of ALONG_WALLS[room.kind] ?? [])
      for (let i = 0; i < count; i++) {
        const done = againstWall(kind, room);
        const top = SIZE[kind][2];
        if (kind === 'locker') spot('locker', done, 1);
        else if (kind === 'generator') spot('generator', done, 0.9);
        else if (top) spot('fuse', done, top);
      }
  }
  // Some things were left in the corridors.
  const hall = rooms[0]!;
  for (const kind of [
    'wheelchair',
    'bed',
    'trolley',
    'bench',
    'radiator',
    'bin',
    'drip',
    'radiator',
    'crate',
    'locker',
    'locker',
  ] as const)
    for (let k = 0; k < 30; k++) {
      const [w, d] = SIZE[kind];
      const low = r.chance(0.5);
      const flat = kind === 'bed' ? 1 : 0;
      const x = (hall.x + 6 + r() * (hall.w - 12)) * CELL;
      const depth = (flat ? w : d) / 2 + 0.02;
      const upper = r.chance(0.5);
      const edge = upper
        ? low
          ? hall.z * CELL + depth
          : (hall.z + 11) * CELL - depth
        : low
          ? (hall.z + hall.h - 11) * CELL + depth
          : (hall.z + hall.h) * CELL - depth;
      const done = place(kind, hall, x, edge, (flat ? (low ? 1 : 3) : low ? 0 : 2) as Prop['turn']);
      if (!done) continue;
      if (kind === 'locker') spot('locker', done, 1);
      break;
    }

  // A body is wide: its centre keeps one cell away from walls and things.
  const solid = new Uint8Array(COLS * ROWS);
  for (let i = 0; i < solid.length; i++) if (cells[i] === WALL) solid[i] = 1;
  for (const p of props)
    if (p.solid)
      cover(p.x, p.z, p.w, p.d, (c) => {
        solid[c] = 1;
      });
  const blocked = new Uint8Array(solid);
  for (let z = 1; z < ROWS - 1; z++)
    for (let x = 1; x < COLS - 1; x++) {
      const c = z * COLS + x;
      if (solid[c - 1] || solid[c + 1] || solid[c - COLS] || solid[c + COLS]) blocked[c] = 1;
    }
  return { props, spots, blocked };
}

/** Nothing stands in the way of a door. */
function keepFree(taken: Uint8Array, d: Door) {
  const half = d.width / 2 + 0.15;
  const deep = d.kind === 'single' ? 1.35 : 1.6;
  const [w, h] = d.along === 'x' ? [half, deep] : [deep, half];
  for (let z = Math.floor((d.z - h) / CELL); z < (d.z + h) / CELL; z++)
    for (let x = Math.floor((d.x - w) / CELL); x < (d.x + w) / CELL; x++) {
      const c = z * COLS + x;
      if (x >= 0 && z >= 0 && x < COLS && z < ROWS && !taken[c]) taken[c] = 2;
    }
}
