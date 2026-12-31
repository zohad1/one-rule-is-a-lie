import {
  attribute,
  dFdx,
  dFdy,
  faceDirection,
  float,
  int,
  mix,
  normalGeometry,
  normalView,
  positionGeometry,
  positionView,
  texture,
  uniform,
  uniformArray,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  Skeleton,
  SkinnedMesh,
  Vector4,
} from 'three/webgpu';
import { LAYER } from '../kit/shape.ts';
import { type LightVolume, SkinMaterial } from '../light/volume.ts';
import type { Surfaces } from './materials.ts';

export const BODIES = ['worker', 'follower', 'caller'] as const;
export type BodyName = (typeof BODIES)[number];
export type BoneName =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'jaw'
  | 'armL'
  | 'foreL'
  | 'handL'
  | 'armR'
  | 'foreR'
  | 'handR'
  | 'legL'
  | 'shinL'
  | 'footL'
  | 'legR'
  | 'shinR'
  | 'footR';

export interface BodyFile {
  geometry: BufferGeometry;
  bones: BoneName[];
  parent: number[];
  joints: [number, number, number][];
}

/** Reads the packed file that `npm run forge` writes. */
export async function loadBody(name: BodyName): Promise<BodyFile> {
  const res = await fetch(`${import.meta.env.BASE_URL}bodies/${name}.bin`);
  if (!res.ok) throw new Error(`Body ${name} is missing`);
  const file = await res.arrayBuffer();
  const text = new Uint32Array(file, 0, 1)[0]!;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, text)));
  const n: number = head.vertices;
  let at = 4 + text;
  const packed = new Int16Array(file, at, n * 4);
  at += n * 8;
  const normals = new Int8Array(file, at, n * 4);
  at += n * 4;
  const joints = new Uint8Array(file, at, n * 4);
  at += n * 4;
  const weights = new Uint8Array(file, at, n * 4);
  at += n * 4;
  const index = new Uint16Array(file, at, head.indices);
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const stuff = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      position[i * 3 + k] = (packed[i * 4 + k]! / 32767) * 2.5;
      normal[i * 3 + k] = normals[i * 4 + k]! / 127;
    }
    stuff[i] = packed[i * 4 + 3]!;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('stuff', new BufferAttribute(stuff, 1));
  g.setAttribute('skinIndex', new BufferAttribute(joints, 4));
  g.setAttribute('skinWeight', new BufferAttribute(weights, 4, true));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return { geometry: g, bones: head.bones, parent: head.parent, joints: head.joints };
}

export interface Paint {
  coat: string;
  trim: string;
  cap: string;
  skin?: string;
  bandage?: string;
}
/** Colour, roughness, and how much a stuff is cloth and how much light goes through it. */
const palette = (p: Paint): [string, number, number, number][] => [
  [p.coat, 0.85, 1, 0],
  [p.trim, 0.6, 1, 0],
  [p.cap, 0.9, 1, 0],
  [p.skin ?? '#b0a292', 0.62, 0, 1],
  ['#1b1a19', 0.5, 1, 0],
  [p.coat, 0.9, 1, 0],
  ['#0a0f10', 0.06, 1, 0],
  [p.bandage ?? '#8a7c62', 0.95, 1, 0.25],
  ['#4d0f0c', 0.2, 0, 0.6],
  ['#c7b88c', 0.3, 0.6, 0.4],
];
const PLAIN: Paint = { coat: '#777777', trim: '#999999', cap: '#555555' };

type Float = ReturnType<typeof float>;
type Vec3 = ReturnType<typeof vec3>;
type Vec4 = ReturnType<typeof attribute> & { xyz: Vec3; x: Float; y: Float; z: Float; w: Float };

/** Skin and cloth. There are no UVs, the textures are projected from three sides (triplanar). */
export class BodyMaterial extends SkinMaterial {
  readonly #color = uniformArray(Array.from({ length: 10 }, () => new Vector4()));
  readonly #kind = uniformArray(Array.from({ length: 10 }, () => new Vector4()));
  /** 1 makes the body fall apart into nothing, for the dead. */
  readonly fade = uniform(0);

  constructor(maps: Surfaces, light: LightVolume, paint: Paint = PLAIN) {
    super(light);
    this.paint(paint);
    const id = int((attribute('stuff', 'float') as unknown as Float).add(0.5));
    const color = varying(this.#color.element(id as never) as never) as unknown as Vec4;
    const kind = varying(this.#kind.element(id as never) as never) as unknown as Vec4;
    const cloth = kind.x;
    const place = varying(positionGeometry) as unknown as Vec3;
    const side = varying(normalGeometry) as unknown as Vec3;
    const w = side.abs().pow(vec3(4)).toVar();
    const sum = w.x.add(w.y).add(w.z);
    const project = (map: Surfaces['color'], layer: number, scale: number) => {
      const p = place.mul(scale);
      const on = (uv: unknown) => texture(map, uv as never).depth(int(layer));
      return on(p.zy).mul(w.x).add(on(p.xz).mul(w.y)).add(on(p.xy).mul(w.z)).div(sum);
    };
    const flesh = project(maps.color, LAYER.flesh, 1.9).toVar();
    const weave = project(maps.color, LAYER.fabric, 1.6).toVar();
    const tone = mix(flesh.rgb, vec3(weave.g.mul(1.5)), cloth);
    this.colorNode = tone.mul(color.xyz) as never;
    this.metalnessNode = float(0);

    // The normal maps give a slope in the space of the resting body. Its change over the screen
    // bends the normal after skinning, so nothing needs tangents.
    const slopes = (layer: number, scale: number) => {
      const p = place.mul(scale);
      const on = (uv: unknown) => {
        const d = texture(maps.detail, uv as never).depth(int(layer));
        const xy = d.xy.mul(2).sub(1);
        const z = xy.dot(xy).oneMinus().max(0.1).sqrt();
        return vec3(xy.x.negate().div(z), xy.y.div(z), d.z).toVar();
      };
      const [x, y, z] = [on(p.zy), on(p.xz), on(p.xy)];
      const g = vec3(0, x.y, x.x)
        .mul(w.x)
        .add(vec3(y.x, 0, y.y).mul(w.y))
        .add(vec3(z.xy, 0).mul(w.z));
      return vec4(g, x.z.mul(w.x).add(y.z.mul(w.y)).add(z.z.mul(w.z))).div(sum);
    };
    const slope = mix(slopes(LAYER.flesh, 1.9), slopes(LAYER.fabric, 1.6), cloth).toVar();
    this.roughnessNode = color.w.mul(slope.w.mul(0.7).add(0.45)).clamp(0.05, 1) as never;
    const px = dFdx(positionView);
    const py = dFdy(positionView);
    const r1 = py.cross(normalView);
    const r2 = normalView.cross(px);
    const det = px.dot(r1).mul(faceDirection);
    const hx = slope.xyz.dot(dFdx(place));
    const hy = slope.xyz.dot(dFdy(place));
    const grad = det.sign().mul(hx.mul(r1).add(hy.mul(r2)));
    this.normalNode = det.abs().mul(normalView).sub(grad).normalize() as never;

    // Subsurface scattering: light from behind shines red through thin parts.
    this.thicknessColorNode = vec3(0.75, 0.12, 0.06).mul(kind.y) as never;
    this.thicknessDistortionNode = float(0.35);
    this.thicknessAmbientNode = float(0.03);
    this.thicknessAttenuationNode = float(0.55);
    this.thicknessPowerNode = float(3);
    this.thicknessScaleNode = float(3.5);
  }

  paint(p: Paint) {
    const c = new Color();
    palette(p).forEach(([hex, rough, cloth, through], i) => {
      c.set(hex);
      (this.#color.array![i] as Vector4).set(c.r, c.g, c.b, rough);
      (this.#kind.array![i] as Vector4).set(cloth, through, 0, 0);
    });
  }
}

/** One body in the scene with its own bones. */
export class Body {
  readonly mesh: SkinnedMesh;
  readonly bone = {} as Record<BoneName, Bone>;
  readonly rest = {} as Record<BoneName, [number, number, number]>;
  readonly material: BodyMaterial;
  constructor(file: BodyFile, material: BodyMaterial) {
    this.material = material;
    const bones = file.bones.map((name, i) => {
      const b = new Bone();
      const up = file.joints[file.parent[i]!] ?? [0, 0, 0];
      const p = file.joints[i]!;
      b.position.set(p[0] - up[0]!, p[1] - up[1]!, p[2] - up[2]!);
      this.bone[name] = b;
      this.rest[name] = p;
      return b;
    });
    bones.forEach((b, i) => {
      if (file.parent[i]! >= 0) bones[file.parent[i]!]!.add(b);
    });
    const inverse = file.joints.map((p) => new Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    this.mesh = new SkinnedMesh(file.geometry, material);
    this.mesh.add(bones[0]!);
    this.mesh.bind(new Skeleton(bones, inverse), new Matrix4());
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }
}
