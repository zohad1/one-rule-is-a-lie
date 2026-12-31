import { CELL, COLS, type Door, inside, type Level, WALL } from './level.ts';

/** A bit smaller than one cell, so every free cell can really be walked. */
export const RADIUS = 0.24;
export const WALK = 1.9;
export const RUN = 3.9;
export const CROUCH = 1.0;

/** The cells a door closes. */
export function doorCells(level: Pick<Level, 'cells'>, d: Door): number[] {
  const out: number[] = [];
  const n = Math.round(d.width / CELL);
  for (let i = 0; i < n; i++) {
    const o = (i + 0.5) * CELL - d.width / 2;
    const x = Math.floor((d.along === 'x' ? d.x + o : d.x) / CELL);
    const z = Math.floor((d.along === 'z' ? d.z + o : d.z) / CELL);
    if (level.cells[z * COLS + x] !== WALL) out.push(z * COLS + x);
  }
  return out;
}

/** Pushes a round body out of walls, things and closed doors. */
export function collide(
  level: Level,
  shut: Uint8Array,
  x: number,
  z: number,
  radius = RADIUS,
): [number, number] {
  for (let pass = 0; pass < 2; pass++) {
    const push = (x0: number, z0: number, x1: number, z1: number) => {
      const nx = Math.max(x0, Math.min(x, x1));
      const nz = Math.max(z0, Math.min(z, z1));
      const dx = x - nx;
      const dz = z - nz;
      const d = Math.hypot(dx, dz);
      if (d >= radius) return;
      if (d > 1e-6) {
        x = nx + (dx / d) * radius;
        z = nz + (dz / d) * radius;
        return;
      }
      const out = [x - x0, x1 - x, z - z0, z1 - z];
      const m = out.indexOf(Math.min(...out));
      if (m === 0) x = x0 - radius;
      else if (m === 1) x = x1 + radius;
      else if (m === 2) z = z0 - radius;
      else z = z1 + radius;
    };
    const reach = Math.ceil(radius / CELL);
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let j = cz - reach; j <= cz + reach; j++)
      for (let i = cx - reach; i <= cx + reach; i++) {
        const c = j * COLS + i;
        if (!inside(i * CELL, j * CELL) || level.cells[c] === WALL || shut[c])
          push(i * CELL, j * CELL, (i + 1) * CELL, (j + 1) * CELL);
      }
    for (const p of level.props)
      if (p.solid && Math.abs(p.x - x) < 2.2 && Math.abs(p.z - z) < 2.2)
        push(p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2);
  }
  return [x, z];
}

/** Marks the cells of closed doors. */
export function fillShut(cells: number[][], open: boolean[], out: Uint8Array) {
  out.fill(0);
  cells.forEach((list, i) => {
    if (!open[i]) for (const c of list) out[c] = 1;
  });
  return out;
}
