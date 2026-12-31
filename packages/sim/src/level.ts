import { furnish, type Prop } from './furnish.ts';
import { type Rng, rng } from './rng.ts';

/** One cell is 25 cm. A floor is 40 by 30 metres. x goes right, z goes towards the lift. */
export const CELL = 0.25;
export const COLS = 160;
export const ROWS = 120;
export const CEILING = 2.9;
export const WALL = -1;

export type RoomKind =
  | 'hall'
  | 'cabin'
  | 'lift'
  | 'security'
  | 'generator'
  | 'ward'
  | 'theatre'
  | 'morgue'
  | 'office'
  | 'store'
  | 'laundry'
  | 'washroom';

/** Cells inside the walls. */
export interface Room {
  id: number;
  kind: RoomKind;
  x: number;
  z: number;
  w: number;
  h: number;
}

/** Centre in metres. `along` says in which direction the wall runs. */
export interface Door {
  id: number;
  kind: 'single' | 'double' | 'lift';
  x: number;
  z: number;
  along: 'x' | 'z';
  width: number;
  rooms: [number, number];
}

export interface Lamp {
  x: number;
  z: number;
  y: number;
  state: 'on' | 'flicker' | 'dead' | 'red';
  power: number;
  tint: [number, number, number];
}

export interface Camera {
  id: number;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fov: number;
}

/** Something a player can use with E. */
export interface Spot {
  id: number;
  kind: 'fuse' | 'locker' | 'panel' | 'generator' | 'screens';
  x: number;
  y: number;
  z: number;
  /** Where a body stands to use it. */
  front: [number, number];
  prop: number;
}

export interface Level {
  seed: number;
  cells: Int8Array;
  rooms: Room[];
  doors: Door[];
  props: Prop[];
  lamps: Lamp[];
  cameras: Camera[];
  spots: Spot[];
  /** 1 where the centre of a body cannot be. Doors are open here. */
  blocked: Uint8Array;
  start: { x: number; z: number; yaw: number };
}

export const cellAt = (x: number, z: number) => Math.floor(z / CELL) * COLS + Math.floor(x / CELL);
export const inside = (x: number, z: number) =>
  x >= 0 && z >= 0 && x < COLS * CELL && z < ROWS * CELL;

const BAND = 30;
const HALL = 11;

/**
 * Cuts a length into pieces between `min` and `max`, with one cell of wall between them.
 * Pieces in a corner need `first` and `last`, or they would not reach the corridor.
 */
function cut(r: Rng, from: number, to: number, min: number, max: number, first = min, last = min) {
  const out: [number, number][] = [];
  let at = from;
  for (;;) {
    const rest = to - at + 1;
    const least = out.length ? min : first;
    const most = rest - 1 - last;
    if (rest <= Math.max(max, last) || most < least) break;
    const size = Math.min(r.int(least, Math.max(least, max)), most);
    out.push([at, size]);
    at += size + 1;
  }
  out.push([at, to - at + 1]);
  return out;
}

export function makeLevel(seed: number): Level {
  for (let attempt = 0; ; attempt++) {
    const level = tryLevel(seed, rng(seed * 7919 + attempt * 104729));
    if (level) return level;
    if (attempt > 40) throw new Error(`No floor for seed ${seed}`);
  }
}

function tryLevel(seed: number, r: Rng): Level | undefined {
  const cells = new Int8Array(COLS * ROWS).fill(WALL);
  const rooms: Room[] = [];
  const doors: Door[] = [];
  const add = (kind: RoomKind, x: number, z: number, w: number, h: number) => {
    const room: Room = { id: rooms.length, kind, x, z, w, h };
    rooms.push(room);
    for (let j = z; j < z + h; j++) cells.fill(room.id, j * COLS + x, j * COLS + x + w);
    return room;
  };

  // The ring of corridors and the one that crosses it.
  const x0 = BAND + 2;
  const x1 = COLS - BAND - 3;
  const z0 = BAND + 2;
  const z1 = ROWS - BAND - 3;
  const cross = r.int(66, 82);
  const hall = add('hall', x0, z0, x1 - x0 + 1, z1 - z0 + 1);
  for (let j = z0 + HALL; j <= z1 - HALL; j++)
    cells.fill(WALL, j * COLS + x0 + HALL, j * COLS + x1 - HALL + 1);
  for (let j = z0 + HALL; j <= z1 - HALL; j++)
    cells.fill(hall.id, j * COLS + cross, j * COLS + cross + HALL);

  // Rooms outside and inside of the ring.
  const top = cut(r, 1, COLS - 2, 19, 36, 44, 44).map(([x, w]) => add('store', x, 1, w, BAND));
  const lower = ROWS - BAND - 1;
  const mid = r.int(68, 78);
  const left = cut(r, 1, mid - 2, 19, 34, 44).map(([x, w]) => add('store', x, lower, w, BAND));
  const lift = add('lift', mid, lower, 21, 18);
  const cabin = add('cabin', mid + 5, lower + 19, 11, 10);
  const right = cut(r, mid + 22, COLS - 2, 19, 34, 19, 44).map(([x, w]) =>
    add('store', x, lower, w, BAND),
  );
  const side = [1, COLS - BAND - 1].flatMap((x) =>
    cut(r, z0, z1, 18, 34).map(([z, h]) => add('store', x, z, BAND, h)),
  );
  const inner = [
    [x0 + HALL + 1, cross - 2],
    [cross + HALL + 1, x1 - HALL - 1],
  ].flatMap(([a, b]) => {
    const top = z0 + HALL + 1;
    const h = z1 - z0 - 2 * HALL - 1;
    if (r.chance(0.55)) {
      const first = r.int(13, h - 14);
      return [
        add('store', a!, top, b! - a! + 1, first),
        add('store', a!, top + first + 1, b! - a! + 1, h - first - 1),
      ];
    }
    return [add('store', a!, top, b! - a! + 1, h)];
  });

  // Doors: every room opens to the corridor, many also to a neighbour, so there are ways round.
  const door = (a: Room, b: Room, kind: Door['kind'], width: number, at?: number) => {
    const spots: [number, number][] = [];
    let along: 'x' | 'z' = 'x';
    for (const [dx, dz] of [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ] as const) {
      const run: [number, number][] = [];
      const len = dx ? a.h : a.w;
      for (let i = 2; i < len - 2; i++) {
        const x = dx ? (dx < 0 ? a.x - 1 : a.x + a.w) : a.x + i;
        const z = dz ? (dz < 0 ? a.z - 1 : a.z + a.h) : a.z + i;
        if (cells[(z + dz) * COLS + x + dx] === b.id && cells[z * COLS + x] === WALL)
          run.push([x, z]);
      }
      if (run.length >= width + 2 && run.length > spots.length) {
        spots.splice(0, spots.length, ...run);
        along = dx ? 'z' : 'x';
      }
    }
    if (spots.length < width + 2) return false;
    const i = at ?? r.int(1, spots.length - width - 1);
    const piece = spots.slice(i, i + width);
    for (const [x, z] of piece) cells[z * COLS + x] = a.id;
    const c = piece.reduce((s, p) => [s[0] + p[0] + 0.5, s[1] + p[1] + 0.5], [0, 0] as [
      number,
      number,
    ]);
    doors.push({
      id: doors.length,
      kind,
      x: (c[0] / width) * CELL,
      z: (c[1] / width) * CELL,
      along,
      width: width * CELL,
      rooms: [a.id, b.id],
    });
    return true;
  };
  door(lift, cabin, 'lift', 7, 2);
  if (!door(lift, hall, 'double', 9)) return;
  const others = [...top, ...left, ...right, ...side, ...inner];
  for (const room of others) {
    const large = room.w * room.h > 850;
    if (!door(room, hall, large ? 'double' : 'single', large ? 8 : 5)) return;
  }
  for (const group of [top, left, right, side, inner])
    for (let i = 1; i < group.length; i++)
      if (r.chance(0.5)) door(group[i - 1]!, group[i]!, 'single', 5);

  // Fire doors cut the long views of the corridors.
  const gate = (x: number, z: number, along: 'x' | 'z') => {
    for (let i = 0; i < HALL; i++) {
      const cx = along === 'x' ? x + i : x;
      const cz = along === 'x' ? z : z + i;
      if (i < 1 || i > HALL - 2) cells[cz * COLS + cx] = WALL;
    }
    doors.push({
      id: doors.length,
      kind: 'double',
      x: (along === 'x' ? x + HALL / 2 : x + 0.5) * CELL,
      z: (along === 'x' ? z + 0.5 : z + HALL / 2) * CELL,
      along,
      width: (HALL - 2) * CELL,
      rooms: [hall.id, hall.id],
    });
  };
  const free = (x: number, z: number, along: 'x' | 'z') =>
    doors.every((d) =>
      along === 'z'
        ? Math.abs(d.x / CELL - x) > d.width / CELL / 2 + 3 || Math.abs(d.z / CELL - z - 5) > 9
        : Math.abs(d.z / CELL - z) > d.width / CELL / 2 + 3 || Math.abs(d.x / CELL - x - 5) > 9,
    );
  const gates: [number[], 'x' | 'z'][] = [
    [[r.int(50, 62), z0], 'z'],
    [[r.int(92, 106), z0], 'z'],
    [[r.int(48, 60), z1 - HALL + 1], 'z'],
    [[r.int(98, 110), z1 - HALL + 1], 'z'],
    [[cross, r.int(56, 62)], 'x'],
  ];
  for (const [[x, z], along] of gates)
    for (let k = 0; k < 9; k++) {
      const s = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2;
      const gx = along === 'z' ? x! + s : x!;
      const gz = along === 'x' ? z! + s : z!;
      if (free(gx, gz, along)) {
        gate(gx, gz, along);
        break;
      }
    }

  // What the rooms are. The camera room is as far from the lift as possible.
  const far = (a: Room) => Math.hypot(a.x + a.w / 2 - mid - 10, a.z + a.h / 2 - lower);
  const small = others.filter((o) => o.w >= 18 && o.w * o.h < 1100).sort((a, b) => far(b) - far(a));
  const security = small[0];
  if (!security) return;
  security.kind = 'security';
  const rest = r.shuffle(others.filter((o) => o !== security));
  const bySize = [...rest].sort((a, b) => b.w * b.h - a.w * a.h);
  bySize[0]!.kind = 'ward';
  bySize[1]!.kind = 'theatre';
  bySize[2]!.kind = 'ward';
  const left2 = rest.filter((o) => o.kind === 'store').sort((a, b) => far(a) - far(b));
  const generator = left2[Math.floor(left2.length / 2)]!;
  generator.kind = 'generator';
  const kinds: RoomKind[] = ['morgue', 'office', 'laundry', 'washroom', 'store', 'office', 'ward'];
  rest
    .filter((o) => o.kind === 'store')
    .forEach((o, i) => {
      o.kind = kinds[i % kinds.length]!;
    });

  const base = { seed, cells, rooms, doors };
  const { props, spots: all, blocked } = furnish(base, r);
  const spots = usable(blocked, all, cabin, doors);
  if (!spots) return;
  return {
    ...base,
    props,
    spots,
    blocked,
    lamps: placeLamps(base, r),
    cameras: placeCameras(base, cross),
    start: { x: (cabin.x + cabin.w / 2) * CELL, z: (cabin.z + cabin.h / 2) * CELL, yaw: 0 },
  };
}

/** Keeps what a player can walk to. Gives nothing back if the floor cannot be played. */
function usable(blocked: Uint8Array, spots: Spot[], cabin: Room, doors: Door[]) {
  const seen = new Uint8Array(blocked.length);
  const queue = [(cabin.z + 4) * COLS + cabin.x + 5];
  seen[queue[0]!] = 1;
  for (let c = queue.pop(); c !== undefined; c = queue.pop())
    for (const n of [c - 1, c + 1, c - COLS, c + COLS])
      if (!blocked[n] && !seen[n]) {
        seen[n] = 1;
        queue.push(n);
      }
  const good = spots.filter((s) => seen[cellAt(...s.front)]).map((s, id): Spot => ({ ...s, id }));
  const count = (kind: Spot['kind']) => good.filter((s) => s.kind === kind).length;
  const playable =
    doors.every((d) => seen[cellAt(d.x, d.z)]) &&
    count('fuse') >= 12 &&
    count('locker') >= 4 &&
    count('generator') &&
    count('screens') &&
    count('panel');
  return playable ? good : undefined;
}

const COLD: Lamp['tint'] = [0.8, 1, 0.9];
const WARM: Lamp['tint'] = [1, 0.72, 0.42];
const RED: Lamp['tint'] = [1, 0.1, 0.05];

function placeLamps({ rooms, doors }: Pick<Level, 'rooms' | 'doors'>, r: Rng) {
  const lamps: Lamp[] = [];
  const put = (
    x: number,
    z: number,
    state: Lamp['state'],
    power = 1,
    tint = COLD,
    y = CEILING - 0.12,
  ) => lamps.push({ x: x * CELL, z: z * CELL, y, state, power, tint });
  const state = (on: number, flicker: number): Lamp['state'] => {
    const v = r();
    return v < on ? 'on' : v < on + flicker ? 'flicker' : 'dead';
  };
  const hall = rooms[0]!;
  const mid = (HALL - 1) / 2 + 0.5;
  for (let x = hall.x + 14; x < hall.x + hall.w - 10; x += 17) {
    put(x, hall.z + mid, state(0.32, 0.22));
    put(x, hall.z + hall.h - mid, state(0.32, 0.22));
  }
  for (let z = hall.z + 18; z < hall.z + hall.h - 12; z += 17) {
    put(hall.x + mid, z, state(0.4, 0.2));
    put(hall.x + hall.w - mid, z, state(0.4, 0.2));
  }
  for (const o of rooms) {
    const cx = o.x + o.w / 2;
    const cz = o.z + o.h / 2;
    if (o.kind === 'hall') continue;
    if (o.kind === 'cabin') put(cx, cz, 'on', 0.7, WARM);
    else if (o.kind === 'lift') put(cx, cz, 'on', 0.6);
    else if (o.kind === 'security') put(cx, cz, 'on', 0.28, WARM);
    else if (o.kind === 'theatre') {
      put(cx, cz, 'on', 1.7, [0.9, 1, 1], 2.05);
      put(cx + o.w / 4, cz, 'dead');
    } else if (o.kind === 'generator') put(cx, cz, 'red', 0.8, RED);
    else {
      put(cx - (o.w > 30 ? o.w / 4 : 0), cz, state(0.22, 0.25));
      if (o.w > 30) put(cx + o.w / 4, cz, state(0.15, 0.2));
    }
  }
  // Red emergency lights over the way to the lift.
  for (const d of doors) {
    if (d.kind === 'double' && d.rooms[0] === d.rooms[1])
      put(
        d.x / CELL + (d.along === 'z' ? 2 : 0),
        d.z / CELL + (d.along === 'x' ? 2 : 0),
        'red',
        0.35,
        RED,
        2.5,
      );
    if (d.kind === 'lift') put(d.x / CELL, d.z / CELL - 2, 'red', 0.22, RED, 2.55);
  }
  return lamps;
}

function placeCameras({ rooms }: Pick<Level, 'rooms'>, cross: number) {
  const hall = rooms[0]!;
  const cams: Camera[] = [];
  const put = (name: string, x: number, z: number, tx: number, tz: number, fov = 74) => {
    const dx = tx - x;
    const dz = tz - z;
    cams.push({
      id: cams.length,
      name,
      x: x * CELL,
      y: 2.55,
      z: z * CELL,
      yaw: Math.atan2(-dx, -dz),
      pitch: -0.3,
      fov,
    });
  };
  const right = hall.x + hall.w;
  const bottom = hall.z + hall.h;
  put('NORTH HALL', hall.x + 1.2, hall.z + 1.2, right, hall.z + 8);
  put('EAST HALL', right - 1.2, hall.z + 1.2, right - 8, bottom);
  put('SOUTH HALL', right - 1.2, bottom - 1.2, hall.x, bottom - 8);
  put('WEST HALL', hall.x + 1.2, bottom - 1.2, hall.x + 8, hall.z);
  put('CROSSING', cross + 1.2, bottom - HALL - 1.2, cross + 8, hall.z);
  const lift = rooms.find((o) => o.kind === 'lift')!;
  put('LIFT', lift.x + 1.2, lift.z + lift.h - 1.2, lift.x + lift.w, lift.z, 82);
  const theatre = rooms.find((o) => o.kind === 'theatre')!;
  put(
    'THEATRE',
    theatre.x + 1.2,
    theatre.z + 1.2,
    theatre.x + theatre.w,
    theatre.z + theatre.h,
    82,
  );
  return cams;
}
