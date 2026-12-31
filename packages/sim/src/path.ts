import { CELL, COLS, cellAt, inside, type Level, ROWS, WALL } from './level.ts';

/** Is there a straight view between two points? `shut` holds cells of closed doors. */
export function sees(
  level: Level,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  shut?: Uint8Array,
) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.45));
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    if (!inside(x, z)) return false;
    const c = cellAt(x, z);
    if (level.cells[c] === WALL || shut?.[c]) return false;
  }
  return true;
}

const COST = new Float32Array(COLS * ROWS);
const FROM = new Int32Array(COLS * ROWS);

/** Shared by walking and by sound: the cheapest way over the cells, with eight directions. */
function search(start: number, closed: (cell: number) => number, limit: number, goal = -1): void {
  COST.fill(Number.POSITIVE_INFINITY);
  const heapKey: number[] = [];
  const heapCell: number[] = [];
  const push = (key: number, cell: number) => {
    let i = heapKey.length;
    heapKey.push(key);
    heapCell.push(cell);
    while (i) {
      const p = (i - 1) >> 1;
      if (heapKey[p]! <= key) break;
      heapKey[i] = heapKey[p]!;
      heapCell[i] = heapCell[p]!;
      i = p;
    }
    heapKey[i] = key;
    heapCell[i] = cell;
  };
  const pop = () => {
    const cell = heapCell[0]!;
    const key = heapKey.pop()!;
    const last = heapCell.pop()!;
    const size = heapKey.length;
    if (size) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= size) break;
        if (k + 1 < size && heapKey[k + 1]! < heapKey[k]!) k++;
        if (heapKey[k]! >= key) break;
        heapKey[i] = heapKey[k]!;
        heapCell[i] = heapCell[k]!;
        i = k;
      }
      heapKey[i] = key;
      heapCell[i] = last;
    }
    return cell;
  };
  const gx = goal % COLS;
  const gz = Math.floor(goal / COLS);
  const guess = (c: number) =>
    goal < 0 ? 0 : Math.hypot((c % COLS) - gx, Math.floor(c / COLS) - gz) * CELL;
  COST[start] = 0;
  FROM[start] = -1;
  push(guess(start), start);
  const done = new Uint8Array(COLS * ROWS);
  while (heapKey.length) {
    const c = pop();
    if (done[c]) continue;
    done[c] = 1;
    if (c === goal) return;
    const here = COST[c]!;
    if (here > limit) continue;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const n = c + dz * COLS + dx;
        const extra = closed(n);
        if (extra === Number.POSITIVE_INFINITY || done[n]) continue;
        if (dx && dz && (closed(c + dx) || closed(c + dz * COLS))) continue;
        const cost = here + (dx && dz ? Math.SQRT2 : 1) * CELL + extra;
        if (cost < COST[n]!) {
          COST[n] = cost;
          FROM[n] = c;
          push(cost + guess(n), n);
        }
      }
  }
}

/** The nearest free cell, for something that stands a bit too close to a wall. */
export function freeCell(level: Level, x: number, z: number) {
  const c = cellAt(x, z);
  if (!level.blocked[c]) return c;
  let best = c;
  let near = Number.POSITIVE_INFINITY;
  for (let dz = -5; dz <= 5; dz++)
    for (let dx = -5; dx <= 5; dx++) {
      const n = c + dz * COLS + dx;
      const d = dx * dx + dz * dz;
      if (
        n >= 0 &&
        n < COLS * ROWS &&
        !level.blocked[n] &&
        d < near &&
        level.cells[n] === level.cells[c]
      ) {
        near = d;
        best = n;
      }
    }
  return best;
}

/**
 * Points to walk along. `wall` marks doors that cannot be passed, `slow` doors that cost time.
 * Corners are cut where there is a free line, so nobody walks in steps.
 */
export function route(
  level: Level,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  wall?: Uint8Array,
  slow?: Uint8Array,
): [number, number][] | undefined {
  const start = freeCell(level, ax, az);
  const goal = freeCell(level, bx, bz);
  search(
    start,
    (c) => (level.blocked[c] || wall?.[c] ? Number.POSITIVE_INFINITY : slow?.[c] ? 0.6 : 0),
    200,
    goal,
  );
  if (COST[goal] === Number.POSITIVE_INFINITY) return;
  const cells: number[] = [];
  for (let c = goal; c !== -1; c = FROM[c]!) cells.push(c);
  cells.reverse();
  const at = (c: number): [number, number] => [
    ((c % COLS) + 0.5) * CELL,
    (Math.floor(c / COLS) + 0.5) * CELL,
  ];
  const free = (p: [number, number], q: [number, number]) => {
    const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.12);
    for (let i = 1; i < n; i++) {
      const c = cellAt(p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n);
      if (level.blocked[c] || wall?.[c]) return false;
    }
    return true;
  };
  const out: [number, number][] = [];
  let from = at(cells[0]!);
  for (let i = 1; i < cells.length; ) {
    let far = i;
    for (let k = i + 1; k < cells.length && k < i + 80 && free(from, at(cells[k]!)); k++) far = k;
    from = at(cells[far]!);
    out.push(from);
    i = far + 1;
  }
  return out;
}

/** How far a sound walks to every cell, in metres. Closed doors swallow a part of it. */
export function soundField(level: Level, x: number, z: number, shut?: Uint8Array, limit = 30) {
  search(
    cellAt(x, z),
    (c) => (level.cells[c] === WALL ? Number.POSITIVE_INFINITY : shut?.[c] ? 4 : 0),
    limit,
  );
  return COST.slice();
}

/** The length of the way a sound takes between two points. */
export function soundWay(
  level: Level,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  shut?: Uint8Array,
) {
  const goal = cellAt(bx, bz);
  search(
    cellAt(ax, az),
    (c) => (level.cells[c] === WALL ? Number.POSITIVE_INFINITY : shut?.[c] ? 4 : 0),
    60,
    goal,
  );
  return COST[goal]!;
}
