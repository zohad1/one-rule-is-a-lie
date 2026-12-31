import { CELL, type Door, type Level, makeLevel, type PropKind } from '@lie/sim';
import { Color, Group, InstancedMesh, type Material, Matrix4, Mesh } from 'three/webgpu';
import { buildLevel, leafGeometry } from '../kit/building.ts';
import { fuseGeometry, propGeometry } from '../kit/props.ts';
import { buildSigns } from '../kit/signs.ts';
import type { LightVolume } from '../light/volume.ts';
import { kitMaterial, type Surfaces } from './materials.ts';

/** Layers of three.js: what only the eyes see, and what only the cameras see. */
export const EYES = 1;
export const LENS = 2;

/**
 * As in a real hospital, a door opens into the room, so the corridor stays free. Between two
 * corridors it opens away from the nearest camera. 1 is towards smaller x or z, -1 the other way.
 */
export function swingWay(level: Level, d: Door): 1 | -1 {
  const at = (x: number, z: number) => (d.along === 'x' ? z - d.z : x - d.x);
  const [a, b] = d.rooms.map((r) => level.rooms[r]!);
  const room = [a!, b!].filter((r) => r.kind !== 'hall');
  if (room.length === 1) {
    const r = room[0]!;
    return at((r.x + r.w / 2) * CELL, (r.z + r.h / 2) * CELL) < 0 ? 1 : -1;
  }
  const cam = [...level.cameras].sort(
    (p, q) => Math.hypot(p.x - d.x, p.z - d.z) - Math.hypot(q.x - d.x, q.z - d.z),
  )[0]!;
  return at(cam.x, cam.z) < 0 ? -1 : 1;
}

/** Fuses on the floor and in the panel, at most. */
const FUSES = 16;

/** One floor of the hospital as things to draw. */
export class Floor {
  readonly level: Level;
  readonly group = new Group();
  readonly material: Material;
  readonly fuses: InstancedMesh;
  readonly leaves: { door: number; meshes: Mesh[]; open: number; way: 1 | -1 }[] = [];

  readonly #own: Material[] = [];

  constructor(seed: number, maps: Surfaces, light: LightVolume, mirror: boolean) {
    this.level = makeLevel(seed);
    const { level, group } = this;
    const material = kitMaterial(maps, light);
    this.material = material;
    const { pieces, floors, signs } = buildLevel(level);
    for (const g of pieces) this.#mesh(g, material);
    const polished = mirror ? kitMaterial(maps, light, { mirror: true }) : material;
    this.#own.push(material, polished);
    if (mirror) group.add(polished.userData.mirror);
    for (const g of floors) {
      const m = this.#mesh(g, polished);
      m.castShadow = false;
      if (!mirror) continue;
      // A camera on the wall gets a floor without a mirror, that is cheaper.
      m.layers.set(EYES);
      this.#mesh(g, material).layers.set(LENS);
    }
    const boards = buildSigns(signs, light);
    if (boards[0]) this.#own.push(boards[0].material as Material);
    group.add(...boards);

    // Procedural instancing: one draw call for all beds, one for all lockers, and so on.
    const kinds = new Set(level.props.map((p) => p.kind));
    const m = new Matrix4();
    for (const kind of kinds) {
      const all = level.props.filter((p) => p.kind === kind);
      const mesh = new InstancedMesh(propGeometry(kind as PropKind), material, all.length);
      all.forEach((p, i) => {
        // Nobody left the chairs and wheelchairs in a straight line.
        const loose = ['chair', 'wheelchair', 'crate', 'trolley', 'drip', 'bin'].includes(kind);
        const twist = loose ? Math.sin(p.id * 12.9) * 0.22 : 0;
        m.makeRotationY((-p.turn * Math.PI) / 2 + twist).setPosition(p.x, 0, p.z);
        mesh.setMatrixAt(i, m);
        const v = 0.82 + 0.3 * Math.abs(Math.sin(p.id * 7.13));
        mesh.setColorAt(i, new Color(v, v * (0.97 + 0.05 * Math.sin(p.id)), v * 0.98));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    this.fuses = new InstancedMesh(fuseGeometry(), material, FUSES);
    this.fuses.frustumCulled = false;
    group.add(this.fuses);

    for (const d of level.doors) {
      const two = d.kind !== 'single';
      const w = (d.width - 0.14) / (two ? 2 : 1);
      const g = leafGeometry(d.kind, w);
      const meshes = (two ? [-1, 1] : [-1]).map((s) => {
        const mesh = this.#mesh(g, material);
        const o = (s * (d.width - 0.14)) / 2;
        mesh.position.set(d.x + (d.along === 'x' ? o : 0), 0.01, d.z + (d.along === 'z' ? -o : 0));
        mesh.userData = {
          side: s,
          yaw: (d.along === 'x' ? 0 : Math.PI / 2) + (s > 0 ? Math.PI : 0),
          home: mesh.position.clone(),
        };
        return mesh;
      });
      this.leaves.push({ door: d.id, meshes, open: -1, way: swingWay(level, d) });
    }
  }

  #mesh(g: Mesh['geometry'], material: Material) {
    const m = new Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
      if (o instanceof InstancedMesh) o.dispose();
    });
    for (const m of this.#own) m.dispose();
  }

  /** Moves the wings of the doors. */
  swing(open: boolean[], dt: number) {
    for (const l of this.leaves) {
      const d = this.level.doors[l.door]!;
      const goal = open[l.door] ? 1 : 0;
      if (l.open === goal) continue;
      l.open =
        l.open < 0
          ? goal
          : goal > l.open
            ? Math.min(goal, l.open + dt * 2.6)
            : Math.max(goal, l.open - dt * 3);
      const e = l.open * l.open * (3 - 2 * l.open);
      for (const m of l.meshes) {
        const { side, yaw, home } = m.userData as {
          side: number;
          yaw: number;
          home: Mesh['position'];
        };
        m.rotation.y = yaw;
        if (d.kind === 'lift') {
          const o = side * e * (d.width / 2 - 0.08);
          m.position.set(
            home.x + (d.along === 'x' ? o : 0),
            home.y,
            home.z + (d.along === 'z' ? o : 0),
          );
        } else m.rotation.y += side * e * -1.52 * l.way;
      }
    }
  }

  /** Puts the fuses where they lie. */
  lay(spots: { x: number; y: number; z: number; yaw: number; stands?: boolean }[]) {
    const m = new Matrix4();
    const up = new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.045, 0, 0);
    this.fuses.count = Math.min(FUSES, spots.length);
    spots.slice(0, FUSES).forEach((s, i) => {
      m.makeRotationY(s.yaw).setPosition(s.x, s.y, s.z);
      if (s.stands) m.multiply(up);
      this.fuses.setMatrixAt(i, m);
    });
    this.fuses.instanceMatrix.needsUpdate = true;
  }
}
