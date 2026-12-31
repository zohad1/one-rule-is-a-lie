import { CEILING, CELL, COLS, ROWS } from '@lie/sim';
import {
  cameraPosition,
  dot,
  Fn,
  float,
  mix,
  normalWorld,
  normalWorldGeometry,
  positionWorld,
  reflect,
  roughness,
  texture3D,
  uniform,
  vec3,
} from 'three/tsl';
import {
  ClampToEdgeWrapping,
  Data3DTexture,
  HalfFloatType,
  LightingNode,
  LinearFilter,
  MeshSSSNodeMaterial,
  MeshStandardNodeMaterial,
  RGBAFormat,
} from 'three/webgpu';
import { LAYERS } from './bake.ts';

type Node = ReturnType<typeof vec3>;

/** The baked light of the floor, on the graphics card. */
export class LightVolume {
  readonly steady = [volume(), volume()] as const;
  readonly flicker = [volume(), volume()] as const;
  /** How bright the flickering lamps are now. */
  readonly pulse = uniform(1);
  /** Falls when the power fails. */
  readonly power = uniform(1);

  async load(seed: number) {
    await Promise.all(
      [this.steady, this.flicker].map(async (pair, i) => {
        const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        const data = await new Promise<Uint16Array[]>((done, fail) => {
          worker.onmessage = (e) => done(e.data);
          worker.onerror = fail;
          worker.postMessage({ seed, flicker: i === 1 });
        });
        worker.terminate();
        pair.forEach((t, k) => {
          (t.image as { data: unknown }).data = data[k]!;
          t.needsUpdate = true;
        });
      }),
    );
  }

  /** Colour and direction of the light at a place. */
  sample(place: Node) {
    const at = place.div(vec3(COLS * CELL, CEILING, ROWS * CELL));
    const [a, b] = this.steady.map((t) => texture3D(t, at).level(float(0) as never));
    const [c, d] = this.flicker.map((t) => texture3D(t, at).level(float(0) as never));
    return {
      color: a!.xyz.add(c!.xyz.mul(this.pulse)).mul(this.power).toVar(),
      dir: b!.xyz.add(d!.xyz.mul(this.pulse)).mul(this.power).toVar(),
    };
  }
}

function volume() {
  const t = new Data3DTexture(new Uint16Array(COLS * ROWS * LAYERS * 4), COLS, LAYERS, ROWS);
  t.format = RGBAFormat;
  t.type = HalfFloatType;
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** Light on a face that looks to `n`, from one colour and one main direction. */
const spread = Fn(([color, dir, n, sharp]: [Node, Node, Node, ReturnType<typeof float>]) => {
  const strength = dot(color, vec3(0.3, 0.59, 0.11)).max(1e-4);
  const len = dir.length().max(1e-5);
  const r = len.div(strength).clamp(0, 0.96);
  const q = dot(dir.div(len), n).mul(0.5).add(0.5);
  const p = r.mul(2).add(1).mul(sharp);
  const a = r.oneMinus().div(r.add(1));
  return color.mul(mix(q.pow(p).mul(p.add(1)), float(1), a));
});

/** Feeds the volume into the PBR shading of a material as diffuse and specular indirect light. */
export class VolumeLight extends LightingNode {
  readonly volume: LightVolume;
  constructor(volume: LightVolume) {
    super();
    this.volume = volume;
  }
  override setup(builder: never): undefined {
    const { context } = builder as { context: Record<'irradiance' | 'radiance', Node> };
    const place = positionWorld.add(normalWorldGeometry.mul(CELL / 2));
    const { color, dir } = this.volume.sample(place as never);
    const view = positionWorld.sub(cameraPosition).normalize();
    const bounce = reflect(view, normalWorld);
    const gloss = roughness.oneMinus();
    // A faint cold fill without a source, so a dark room still has a shape.
    const ambient = vec3(0.03, 0.04, 0.046);
    context.irradiance.addAssign(
      spread(color as never, dir as never, normalWorld as never, float(1) as never)
        .add(ambient)
        .mul(2.7),
    );
    context.radiance.addAssign(
      spread(
        color as never,
        dir as never,
        bounce as never,
        gloss.mul(gloss).mul(26).add(1) as never,
      )
        .add(ambient)
        .mul(0.7),
    );
  }
}

/** Standard PBR material that takes its indirect light from the volume. */
export class LitMaterial extends MeshStandardNodeMaterial {
  readonly #light: VolumeLight;
  constructor(volume: LightVolume, options = {}) {
    super(options);
    this.#light = new VolumeLight(volume);
  }
  override setupEnvironment() {
    return this.#light as never;
  }
}

/** The same with subsurface scattering, for skin. */
export class SkinMaterial extends MeshSSSNodeMaterial {
  readonly #light: VolumeLight;
  constructor(volume: LightVolume, options = {}) {
    super(options);
    this.#light = new VolumeLight(volume);
  }
  override setupEnvironment() {
    return this.#light as never;
  }
}
