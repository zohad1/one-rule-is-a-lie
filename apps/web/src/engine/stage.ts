import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js';
import {
  Fn,
  float,
  getViewPosition,
  interleavedGradientNoise,
  Loop,
  mix,
  mrt,
  output,
  pass,
  renderOutput,
  rtt,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  time,
  uniform,
  uniformArray,
  uv,
  vec2,
  vec3,
  vec4,
  velocity,
} from 'three/tsl';
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  HalfFloatType,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  RenderPipeline,
  Scene,
  SpotLight,
  SRGBColorSpace,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { LightVolume } from '../light/volume.ts';

export type Quality = 'low' | 'medium' | 'high';
interface Tier {
  scale: number;
  ao: number;
  fog: number;
  fogSteps: number;
  blur: number;
  mirror: boolean;
  shadow: number;
}
export const TIERS: Record<Quality, Tier> = {
  low: { scale: 0.66, ao: 0, fog: 0.25, fogSteps: 8, blur: 0, mirror: false, shadow: 512 },
  medium: { scale: 0.85, ao: 0.5, fog: 0.33, fogSteps: 12, blur: 6, mirror: false, shadow: 1024 },
  high: { scale: 1, ao: 0.5, fog: 0.5, fogSteps: 18, blur: 10, mirror: true, shadow: 2048 },
};

export const TORCHES = 4;

/** A guess from the graphics chip. The player can change it in the settings. */
export async function pickQuality(): Promise<Quality> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(o: object): Promise<unknown> } })
      .gpu;
    const adapter = (await gpu?.requestAdapter({ powerPreference: 'high-performance' })) as
      | { info?: { vendor?: string; architecture?: string } }
      | undefined;
    if (!adapter) return 'low';
    const { vendor = '', architecture = '' } = adapter.info ?? {};
    if (vendor === 'nvidia' || vendor === 'apple') return 'high';
    if (vendor === 'amd') return architecture.startsWith('gcn') ? 'low' : 'high';
    return 'low';
  } catch {
    return 'low';
  }
}

/** The picture a real torch throws: a hot spot, rings from the reflector, and dirt on the glass. */
function cookie() {
  const n = 256;
  const c = new OffscreenCanvas(n, n).getContext('2d')!;
  const image = c.createImageData(n, n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - n / 2, y - n / 2) / (n / 2);
      const a = Math.atan2(y - n / 2, x - n / 2);
      const bent = r + Math.sin(a * 3 + 1) * 0.02 + Math.sin(a * 7) * 0.008;
      const spot = Math.exp(-((bent / 0.3) ** 2)) * 0.55;
      const ring =
        Math.exp(-(((bent - 0.52) / 0.05) ** 2)) * 0.12 -
        Math.exp(-(((bent - 0.42) / 0.05) ** 2)) * 0.07;
      const wide = 0.5 * (1 - Math.min(1, bent) ** 3);
      const v = 255 * Math.max(0, Math.min(1, spot + ring + wide));
      image.data.set([v, v * (0.99 - r * 0.05), v * (0.98 - r * 0.12), 255], (y * n + x) * 4);
    }
  c.putImageData(image, 0, 0);
  const t = new CanvasTexture(c.canvas as never);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A loop in the shader. */
const repeat = (n: number, body: (i: ReturnType<typeof float>) => void) =>
  Loop(n as never, (({ i }: { i: ReturnType<typeof float> }) => body(i)) as never);

/** Renderer, camera, torches and the chain of post-processing. */
export class Stage {
  readonly renderer: WebGPURenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(72, 1, 0.05, 60);
  readonly torches: SpotLight[] = [];
  readonly tier: Tier;
  /** Things the game drives: fear, pain, flash and black. */
  readonly look = {
    exposure: uniform(1),
    shift: uniform(0),
    red: uniform(0),
    white: uniform(0),
    black: uniform(1),
    grain: uniform(0.05),
  };
  readonly #volume: LightVolume;
  readonly #at = uniformArray(Array.from({ length: TORCHES }, () => new Vector3()));
  readonly #to = uniformArray(Array.from({ length: TORCHES }, () => new Vector3(0, 0, -1)));
  readonly #on = uniformArray(new Array(TORCHES).fill(0) as number[]);
  #pipeline!: RenderPipeline;
  #dir = new Vector3();

  constructor(canvas: HTMLCanvasElement, quality: Quality, volume: LightVolume, webgl = false) {
    this.tier = TIERS[quality];
    this.#volume = volume;
    this.renderer = new WebGPURenderer({
      canvas,
      antialias: false,
      forceWebGL: webgl,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = NoToneMapping;
    for (let i = 0; i < TORCHES; i++) {
      const t = new SpotLight('#ffe2b8', 0, 24, 0.62, 0.9, 1.1);
      // Only the own torch throws shadows, the others are weaker.
      t.castShadow = i === 0;
      t.shadow.mapSize.setScalar(this.tier.shadow);
      t.shadow.camera.near = 0.15;
      t.shadow.bias = -0.0006;
      t.shadow.normalBias = 0.012;
      t.shadow.radius = 3.2;
      t.map = cookie();
      this.torches.push(t);
      this.scene.add(t, t.target);
    }
  }

  async start() {
    await this.renderer.init();
    this.#pipeline = this.#build();
  }

  #build() {
    const { tier, look, camera } = this;
    const scenePass = pass(this.scene, camera, { type: HalfFloatType });
    scenePass.setResolutionScale(1);
    scenePass.setMRT(mrt({ output, velocity }));
    const color = scenePass.getTextureNode('output');
    const depth = scenePass.getTextureNode('depth');

    // GTAO fills the corners. It is weaker where direct light falls.
    let lit = color.rgb;
    if (tier.ao) {
      const gtao = ao(depth as never, null as never, camera);
      gtao.resolutionScale = tier.ao;
      gtao.radius.value = 0.45;
      gtao.thickness.value = 0.6;
      gtao.samples.value = 12;
      const shade = gtao.getTextureNode().r;
      const direct = smoothstep(0.1, 0.9, color.rgb.dot(vec3(0.3, 0.59, 0.11)));
      lit = lit.mul(mix(shade.pow(1.35), float(1), direct.mul(0.6)));
    }

    const mist = this.#mist(depth as never);
    const thick = rtt(mist, null, null, {
      type: HalfFloatType,
      resolutionScale: tier.fog,
    } as never);
    // Every pixel walks with another offset. A small blur turns this into an even haze.
    const soft = rtt(
      Fn(() => {
        const sum = vec4(0).toVar();
        for (let y = -2; y <= 2; y++)
          for (let x = -2; x <= 2; x++) {
            const w = Math.exp(-(x * x + y * y) / 4) / 11.45;
            sum.addAssign(thick.sample(uv().add(vec2(x, y).div(screenSize.mul(tier.fog)))).mul(w));
          }
        return sum;
      })(),
      null,
      null,
      { type: HalfFloatType, resolutionScale: tier.fog } as never,
    );
    let image: ReturnType<typeof vec4> = vec4(lit.mul(soft.a).add(soft.rgb), 1);
    if (tier.blur) {
      const v = scenePass.getTextureNode('velocity').xy.mul(0.7).clamp(-0.03, 0.03);
      image = motionBlur(rtt(image), v as never, float(tier.blur).toInt() as never) as never;
    }

    // Lens: colours part at the edge of the picture when something is wrong.
    const plain = rtt(image);
    const lens = Fn(() => {
      const c = uv().sub(0.5);
      const d = c.mul(c.dot(c)).mul(look.shift.add(0.004));
      return vec3(plain.sample(uv().add(d)).r, plain.sample(uv()).g, plain.sample(uv().sub(d)).b);
    })();
    const glow = bloom(vec4(lens, 1) as never, 0.34, 0.62, 0.9);
    glow.setResolutionScale(0.5);
    const hdr = lens.add(glow.rgb).mul(look.exposure);

    const graded = Fn(() => {
      const edge = uv().sub(0.5).mul(vec2(1.05, 1.0)).length();
      let c = hdr.mul(smoothstep(0.28, 0.95, edge).mul(-0.72).add(1));
      c = renderOutput(vec4(c, 1), ACESFilmicToneMapping, SRGBColorSpace).rgb as never;
      // Grading: cold green shadows, warm lights, a little less colour.
      const l = c.dot(vec3(0.3, 0.59, 0.11));
      c = mix(vec3(l), c, 0.86) as never;
      c = c.mul(
        mix(vec3(0.9, 1.03, 1.0), vec3(1.05, 1.0, 0.92), smoothstep(0.05, 0.6, l)),
      ) as never;
      c = mix(c, vec3(l.mul(0.75), l.mul(0.05), l.mul(0.03)), look.red) as never;
      return vec4(c, 1);
    })();
    const clean = fxaa(graded as never) as unknown as ReturnType<typeof vec4>;
    const pipeline = new RenderPipeline(this.renderer);
    pipeline.outputColorTransform = false;
    const n = interleavedGradientNoise(
      screenCoordinate.xy.add(time.mul(61).floor().mul(vec2(5.6, 9.2))),
    ).sub(0.5);
    const shot = clean.rgb.add(n.mul(look.grain).mul(clean.rgb.oneMinus().mul(0.7).add(0.3)));
    pipeline.outputNode = vec4(mix(shot, vec3(1), look.white).mul(look.black), 1);
    return pipeline;
  }

  /** Volumetric light: walks along the view ray and collects light from lamps and torches. */
  #mist(depth: { sample(uv: unknown): { r: ReturnType<typeof float> } }) {
    const { camera, tier } = this;
    const inverse = uniform(camera.projectionMatrixInverse);
    const world = uniform(camera.matrixWorld);
    const eye = uniform(new Vector3()).onRenderUpdate((_: unknown, self: { value: Vector3 }) => {
      self.value.setFromMatrixPosition(camera.matrixWorld);
    });
    return Fn(() => {
      const view = getViewPosition(screenUV, depth.sample(screenUV).r, inverse as never);
      const end = world.mul(vec4(view, 1)).xyz;
      const ray = end.sub(eye).toVar();
      const far = ray.length().toVar();
      const dir = ray.div(far).toVar();
      const long = far.min(17).toVar();
      const steps = tier.fogSteps;
      const jitter = interleavedGradientNoise(
        screenCoordinate.xy.add(time.mul(60).floor().mod(8).mul(5.588)),
      );
      const sum = vec3(0).toVar();
      const clear = float(1).toVar();
      const before = float(0).toVar();
      repeat(steps, (i) => {
        // Short steps close to the eye, long ones far away.
        const t = float(i).add(jitter).div(steps);
        const s = t.mul(t).mul(long).toVar();
        const size = s.sub(before).max(0);
        before.assign(s);
        const p = eye.add(dir.mul(s)).toVar();
        const drift = p.mul(1.7).add(vec3(time.mul(0.12), time.mul(-0.05), time.mul(0.08)));
        const puff = drift.x.sin().mul(drift.z.add(drift.y).sin()).mul(0.35).add(1);
        const dense = p.y.mul(-0.9).exp().mul(0.05).add(0.02).mul(puff).toVar();
        const light = this.#volume
          .sample(p as never)
          .color.mul(0.5)
          .toVar();
        repeat(TORCHES, (k) => {
          const to = vec3(p.sub(this.#at.element(k as never) as never) as never).toVar();
          const d2 = to.dot(to).add(0.12);
          const aim = to.normalize().dot(this.#to.element(k as never) as never);
          const cone = smoothstep(0.885, 0.985, aim as never);
          light.addAssign(
            vec3(1, 0.86, 0.68).mul(cone.mul(this.#on.element(k as never) as never).div(d2)),
          );
        });
        const lost = dense.mul(size).negate().exp();
        sum.addAssign(light.mul(clear).mul(lost.oneMinus()));
        clear.mulAssign(lost);
      });
      return vec4(sum, clear);
    })();
  }

  setTorch(i: number, x: number, y: number, z: number, yaw: number, pitch: number, power: number) {
    const t = this.torches[i]!;
    const c = Math.cos(pitch);
    this.#dir.set(-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c);
    t.position.set(x, y, z);
    t.target.position.copy(t.position).add(this.#dir);
    t.target.updateMatrixWorld();
    t.intensity = power * 16;
    (this.#at.array![i] as Vector3).copy(t.position);
    (this.#to.array![i] as Vector3).copy(this.#dir);
    this.#on.array![i] = power * 1.1;
  }

  resize(width: number, height: number, ratio = Math.min(devicePixelRatio, 1.5)) {
    this.renderer.setPixelRatio(ratio * this.tier.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.#pipeline.render();
  }
}
