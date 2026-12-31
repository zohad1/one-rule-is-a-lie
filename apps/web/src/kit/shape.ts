import { BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Vector3 } from 'three/webgpu';

/** The layers of the texture array, in the order of `packages/forge`. */
export const LAYER = {
  plaster: 0,
  tiles: 1,
  floor: 2,
  ceiling: 3,
  concrete: 4,
  enamel: 5,
  steel: 6,
  fabric: 7,
  wood: 8,
  rubber: 9,
  flesh: 10,
  card: 11,
  lino: 12,
} as const;
const TILE = [2, 1.8, 2.4, 1.2, 2.4, 1, 1, 1, 1.2, 0.5, 0.7, 1, 2];

/** What a face is made of. */
export interface Look {
  layer: number;
  tint: [number, number, number];
  metal: number;
  /** 1 shines always, 2 shines with the flickering lamps, 3 with the emergency power. */
  glow: number;
  /** Turns the texture by 90 degrees. */
  turn?: boolean;
}
export function look(
  name: keyof typeof LAYER,
  color = '#ffffff',
  more: Partial<Omit<Look, 'layer'>> = {},
): Look {
  const c = new Color(color);
  const metal = name === 'steel' ? 0.9 : 0;
  return { layer: LAYER[name], tint: [c.r, c.g, c.b], metal, glow: 0, ...more };
}

type V3 = [number, number, number];
const P = new Vector3();
const N = new Vector3();

/** Builds one mesh out of simple parts. Everything goes into one buffer and one material. */
export class Shape {
  #pos: number[] = [];
  #nor: number[] = [];
  #uv: number[] = [];
  #tint: number[] = [];
  #surf: number[] = [];
  #index: number[] = [];
  #m = new Matrix4();
  #part = 0;

  get vertices() {
    return this.#pos.length / 3;
  }

  /** Everything inside of `draw` is moved and turned. */
  at(x: number, y: number, z: number, draw: () => void, rx = 0, ry = 0, rz = 0) {
    const before = this.#m.clone();
    this.#m.multiply(
      new Matrix4().makeRotationFromEuler(new Euler(rx, ry, rz)).setPosition(x, y, z),
    );
    draw();
    this.#m.copy(before);
    return this;
  }

  vertex(p: V3, n: V3, u: number, v: number, l: Look) {
    P.set(...p).applyMatrix4(this.#m);
    N.set(...n).transformDirection(this.#m);
    this.#pos.push(P.x, P.y, P.z);
    this.#nor.push(N.x, N.y, N.z);
    const s = 1 / TILE[l.layer]!;
    this.#uv.push((l.turn ? v : u) * s, (l.turn ? u : v) * s);
    this.#tint.push(...l.tint);
    this.#surf.push(l.layer, l.metal, l.glow);
    return this.#pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    this.#index.push(a, b, c);
  }

  /** A flat face with four corners, seen against the clock. */
  quad(l: Look, a: V3, b: V3, c: V3, d: V3, u0 = 0, v0 = 0, normals?: [V3, V3, V3, V3]) {
    const e = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const f = new Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const n = e.clone().cross(f).normalize().toArray() as V3;
    const w = e.length();
    const h = f.length();
    const [n0, n1, n2, n3] = normals ?? [n, n, n, n];
    const i = this.vertex(a, n0, u0, v0, l);
    this.vertex(b, n1, u0 + w, v0, l);
    this.vertex(c, n2, u0 + w, v0 - h, l);
    this.vertex(d, n3, u0, v0 - h, l);
    this.#index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** A box around its centre. The edges are bevelled, so they catch light. */
  box(l: Look, w: number, h: number, d: number, x = 0, y = 0, z = 0, bevel = 0.006) {
    const b = Math.min(bevel, w / 2.01, h / 2.01, d / 2.01);
    const half: V3 = [w / 2, h / 2, d / 2];
    const o = (this.#part++ * 0.377) % 1;
    // For every face the axes that go right and up.
    const faces: [axis: number, sign: number, right: number, rs: number, up: number][] = [
      [2, 1, 0, 1, 1],
      [2, -1, 0, -1, 1],
      [0, 1, 2, -1, 1],
      [0, -1, 2, 1, 1],
      [1, 1, 0, 1, 2],
      [1, -1, 0, 1, 2],
    ];
    const corner = new Map<string, [number, V3][]>();
    for (const [axis, sign, right, rs, up] of faces) {
      const us = axis === 1 ? -sign : 1;
      const n: V3 = [0, 0, 0];
      n[axis] = sign;
      const ids: number[] = [];
      for (const [r, u] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        const p: V3 = [0, 0, 0];
        p[axis] = sign * half[axis]!;
        p[right] = r * rs * (half[right]! - b);
        p[up] = u * us * (half[up]! - b);
        const s = [Math.sign(p[0]), Math.sign(p[1]), Math.sign(p[2])].join();
        const i = this.vertex(
          [p[0] + x, p[1] + y, p[2] + z],
          n,
          r * half[right]! + o,
          -u * half[up]! + o * 2,
          l,
        );
        ids.push(i);
        const list = corner.get(s) ?? [];
        list.push([i, n]);
        corner.set(s, list);
      }
      this.#index.push(ids[0]!, ids[1]!, ids[2]!, ids[0]!, ids[2]!, ids[3]!);
    }
    if (b < 0.001) return this;
    // Edges connect two corners, a corner is one small triangle.
    const facing = (a: number, c: number, e: number, out: V3) => {
      const q = (i: number) => new Vector3().fromArray(this.#pos, i * 3);
      const n = q(c)
        .sub(q(a))
        .cross(q(e).sub(q(a)));
      N.set(...out).transformDirection(this.#m);
      if (n.dot(N) >= 0) this.#index.push(a, c, e);
      else this.#index.push(a, e, c);
    };
    const keys = [...corner.keys()];
    for (const k of keys) {
      const s = k.split(',').map(Number) as V3;
      const list = corner.get(k)!;
      facing(list[0]![0], list[1]![0], list[2]![0], s);
      for (let a = 0; a < 3; a++) {
        if (s[a]! > 0) continue;
        const t = [...s] as V3;
        t[a] = 1;
        const other = corner.get(t.join())!;
        const mine = list.filter(([, n]) => !n[a]);
        const theirs = other.filter(([, n]) => !n[a]);
        const out: V3 = [...s];
        out[a] = 0;
        const twin = (n: V3) => theirs.find(([, m]) => m.join() === n.join())![0];
        const [p, q] = mine as [[number, V3], [number, V3]];
        facing(p[0], q[0], twin(q[1]), out);
        facing(p[0], twin(q[1]), twin(p[1]), out);
      }
    }
    return this;
  }

  /** A profile of [radius, height] turned around the y axis. */
  lathe(l: Look, points: [number, number][], seg = 20, x = 0, y = 0, z = 0, smooth = true) {
    let along = 0;
    // A point that comes twice gives a ring without a direction.
    const profile = points.filter(
      (p, i) => !i || Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]) > 1e-6,
    );
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, h0] = profile[k]!;
      const [r1, h1] = profile[k + 1]!;
      const len = Math.hypot(r1 - r0, h1 - h0) || 1;
      const slope = (r: number, h: number, a: number): V3 => {
        const n = Math.hypot(r, h) || 1;
        return [(h / n) * Math.cos(a), -r / n, (h / n) * Math.sin(a)];
      };
      const flat = [r1 - r0, h1 - h0] as const;
      const next = profile[k + 2];
      const joined = (p?: [number, number], q?: [number, number]) => {
        if (!smooth || !p || !q) return flat;
        const d = [q[0] - p[0], q[1] - p[1]] as const;
        const m = Math.hypot(...d) || 1;
        // Sharp corners stay sharp.
        if ((d[0] * flat[0] + d[1] * flat[1]) / (m * len) < 0.75) return flat;
        return [flat[0] / len + d[0] / m, flat[1] / len + d[1] / m] as const;
      };
      const na = joined(profile[k - 1], profile[k]);
      const nb = joined(profile[k + 1], next);
      const ring: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const u = (i / seg) * Math.PI * 2 * Math.max(r0, r1);
        ring.push(this.vertex([x + r0 * c, y + h0, z + r0 * s], slope(...na, a), u, -along, l));
        this.vertex([x + r1 * c, y + h1, z + r1 * s], slope(...nb, a), u, -along - len, l);
      }
      for (let i = 0; i < seg; i++) {
        const a = ring[i]!;
        const b = ring[i + 1]!;
        this.#index.push(a, a + 1, b, b, a + 1, b + 1);
      }
      along += len;
    }
    return this;
  }

  cylinder(l: Look, r: number, h: number, x = 0, y = 0, z = 0, seg = 16, bevel = 0.004) {
    const b = Math.min(bevel, r / 2, h / 2);
    return this.lathe(
      l,
      [
        [0, -h / 2],
        [r - b, -h / 2],
        [r, -h / 2 + b],
        [r, h / 2 - b],
        [r - b, h / 2],
        [0, h / 2],
      ],
      seg,
      x,
      y,
      z,
    );
  }

  /** A round bar through points. Corners are bent, not cut. */
  tube(l: Look, points: V3[], r: number, seg = 10, bend = 0.05) {
    const path: Vector3[] = [];
    const v = points.map((p) => new Vector3(...p));
    v.forEach((p, i) => {
      const a = v[i - 1];
      const c = v[i + 1];
      if (!a || !c || bend <= 0) {
        path.push(p);
        return;
      }
      const e = Math.min(bend, a.distanceTo(p) / 2.01, c.distanceTo(p) / 2.01);
      const from = p.clone().add(a.clone().sub(p).setLength(e));
      const to = p.clone().add(c.clone().sub(p).setLength(e));
      for (let k = 0; k <= 5; k++) {
        const t = k / 5;
        path.push(
          from
            .clone()
            .multiplyScalar((1 - t) ** 2)
            .addScaledVector(p, 2 * t * (1 - t))
            .addScaledVector(to, t * t),
        );
      }
    });
    const side = new Vector3();
    let along = 0;
    let last: number[] | undefined;
    path.forEach((p, i) => {
      const dir = (path[i + 1] ?? p)
        .clone()
        .sub(path[i - 1] ?? p)
        .normalize();
      if (!i) side.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0);
      side.addScaledVector(dir, -side.dot(dir)).normalize();
      const up = dir.clone().cross(side);
      if (i) along += p.distanceTo(path[i - 1]!);
      const ring: number[] = [];
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        const q = p.clone().addScaledVector(n, r);
        ring.push(
          this.vertex(q.toArray() as V3, n.toArray() as V3, (k / seg) * Math.PI * 2 * r, -along, l),
        );
      }
      if (last)
        for (let k = 0; k < seg; k++) {
          const [a, b] = [last[k]!, ring[k]!];
          this.#index.push(a, a + 1, b, b, a + 1, b + 1);
        }
      last = ring;
    });
    return this;
  }

  /** A soft cloth: a grid that `bend` moves. */
  sheet(l: Look, nx: number, nz: number, bend: (u: number, v: number) => V3) {
    const first = this.vertices;
    const e = 1e-3;
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const v = j / nz;
        const p = bend(u, v);
        const a = new Vector3(...bend(u + e, v)).sub(new Vector3(...p));
        const b = new Vector3(...bend(u, v + e)).sub(new Vector3(...p));
        const n = b.cross(a).normalize();
        this.vertex(p, n.toArray() as V3, p[0] + p[1] * 0.6, p[2], l);
      }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = first + j * (nx + 1) + i;
        const b = a + nx + 1;
        this.#index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    return this;
  }

  geometry() {
    const g = new BufferGeometry();
    const f = (list: number[], n: number) => new BufferAttribute(new Float32Array(list), n);
    g.setAttribute('position', f(this.#pos, 3));
    g.setAttribute('normal', f(this.#nor, 3));
    g.setAttribute('uv', f(this.#uv, 2));
    g.setAttribute('tint', f(this.#tint, 3));
    g.setAttribute('surf', f(this.#surf, 3));
    g.setIndex(this.#index);
    g.computeBoundingSphere();
    return g;
  }
}
