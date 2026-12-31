import { MeshoptSimplifier } from 'meshoptimizer';
import { distance, field, mesh, STUFF } from './field.ts';
import { BONES, type Figure, PARENT } from './figures.ts';

/** Meshes a figure, throws away triangles nobody sees and ties every vertex to the bones. */
export async function skin(figure: Figure) {
  await MeshoptSimplifier.ready;
  const { parts } = figure;
  const full = mesh(parts, figure.grid);
  const stuffOf = (x: number, y: number, z: number) => {
    let best = 9;
    let stuff = 0;
    let hole = 9;
    let inside = 0;
    for (const p of parts) {
      const d = distance(p, x, y, z);
      if (p.hole) {
        if (Math.abs(d) < hole) {
          hole = Math.abs(d);
          inside = p.stuff;
        }
      } else if (d < best) {
        best = d;
        stuff = p.stuff;
      }
    }
    // A point deep inside of the solid parts can only be the wall of a hole.
    return best < -0.004 && hole < 0.012 && stuff !== STUFF.tooth ? inside : stuff;
  };
  const count = full.pos.length / 3;
  const normal = new Float32Array(full.pos.length);
  const stuff = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [full.pos[i * 3]!, full.pos[i * 3 + 1]!, full.pos[i * 3 + 2]!];
    const e = 0.0015;
    const nx = field(parts, x + e, y, z) - field(parts, x - e, y, z);
    const ny = field(parts, x, y + e, z) - field(parts, x, y - e, z);
    const nz = field(parts, x, y, z + e) - field(parts, x, y, z - e);
    const l = Math.hypot(nx, ny, nz) || 1;
    normal.set([nx / l, ny / l, nz / l], i * 3);
    stuff[i] = stuffOf(x, y, z);
  }
  const attributes = new Float32Array(count * 4);
  for (let i = 0; i < count; i++)
    attributes.set([normal[i * 3]!, normal[i * 3 + 1]!, normal[i * 3 + 2]!, stuff[i]!], i * 4);
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    full.index,
    full.pos,
    3,
    attributes,
    4,
    [0.12, 0.12, 0.12, 0.4],
    null,
    figure.triangles * 3,
    0.02,
  );
  const [remap, unique] = MeshoptSimplifier.compactMesh(index);

  const position = new Int16Array(unique * 4);
  const normals = new Int8Array(unique * 4);
  const joints = new Uint8Array(unique * 4);
  const weights = new Uint8Array(unique * 4);
  for (let i = 0; i < count; i++) {
    const o = remap[i]!;
    if (o === 0xffffffff) continue;
    const p = [0, 1, 2].map((k) => full.pos[i * 3 + k]!) as [number, number, number];
    position.set([...p.map((v) => Math.round((v / 2.5) * 32767)), stuff[i]!], o * 4);
    normals.set(
      [0, 1, 2].map((k) => Math.round(normal[i * 3 + k]! * 127)),
      o * 4,
    );
    const pull = new Float32Array(BONES.length);
    for (const q of parts) {
      if (q.hole) continue;
      const b = BONES.indexOf(q.bone as never);
      pull[b] = Math.max(pull[b]!, Math.exp(-Math.max(0, distance(q, ...p)) * 62));
    }
    const top = [...pull.keys()].sort((a, b) => pull[b]! - pull[a]!).slice(0, 4);
    const sharp = top.map((b) => pull[b]! ** 3);
    const sum = sharp.reduce((a, b) => a + b, 0) || 1;
    const w = sharp.map((v) => Math.round((v / sum) * 255));
    w[0] = 255 - w[1]! - w[2]! - w[3]!;
    joints.set(top, o * 4);
    weights.set(w, o * 4);
  }
  const head = {
    vertices: unique,
    indices: index.length,
    bones: BONES,
    parent: PARENT,
    joints: BONES.map((b) => figure.joints[b]!),
  };
  let text = JSON.stringify(head);
  text += ' '.repeat((4 - ((text.length + 4) % 4)) % 4);
  return Buffer.concat([
    Buffer.from(new Uint32Array([text.length]).buffer),
    Buffer.from(text),
    Buffer.from(position.buffer),
    Buffer.from(normals.buffer),
    Buffer.from(joints.buffer),
    Buffer.from(weights.buffer),
    Buffer.from(Uint16Array.from(index).buffer),
  ]);
}
