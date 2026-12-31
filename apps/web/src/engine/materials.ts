import {
  attribute,
  cameraPosition,
  Fn,
  float,
  int,
  lights,
  mix,
  normalMap,
  normalWorld,
  positionLocal,
  positionWorld,
  reflector,
  smoothstep,
  texture,
  uv,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import {
  ClampToEdgeWrapping,
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three/webgpu';
import { LAYER } from '../kit/shape.ts';
import { type LightVolume, LitMaterial } from '../light/volume.ts';

const SIZE = 1024;

/** All surfaces in two texture arrays, so the whole building is one material. */
export async function loadSurfaces(onStep?: (share: number) => void) {
  const names = Object.keys(LAYER);
  let done = 0;
  const load = async (kind: string) => {
    const data = new Uint8Array(SIZE * SIZE * 4 * names.length);
    await Promise.all(
      names.map(async (name, i) => {
        const res = await fetch(`${import.meta.env.BASE_URL}textures/${name}-${kind}.avif`);
        if (!res.ok) throw new Error(`Texture ${name} is missing`);
        const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none' });
        const ctx = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(image, 0, 0);
        data.set(ctx.getImageData(0, 0, SIZE, SIZE).data, i * SIZE * SIZE * 4);
        onStep?.(++done / names.length / 2);
      }),
    );
    const t = new DataArrayTexture(data, SIZE, SIZE, names.length);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.wrapR = ClampToEdgeWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (kind === 'color') t.colorSpace = SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const [color, detail] = await Promise.all([load('color'), load('detail')]);
  return { color: color!, detail: detail! };
}
type Float = ReturnType<typeof float>;
export type Surfaces = Awaited<ReturnType<typeof loadSurfaces>>;

/** The PBR material of everything that is built from the kit. */
export function kitMaterial(
  maps: Surfaces,
  light: LightVolume,
  { mirror = false, moves = false, held = false } = {},
) {
  // The dirt sticks to the building. On things that move it sticks to the thing.
  const spot = (moves ? positionLocal : positionWorld) as typeof positionWorld;
  const m = new LitMaterial(light);
  // The torch must not burn the hand that holds it, so only the baked light reaches it.
  if (held) m.lightsNode = lights([]) as never;
  const surf = varying(attribute('surf', 'vec3') as never) as unknown as ReturnType<typeof vec3>;
  const tint = varying(attribute('tint', 'vec3') as never) as unknown as ReturnType<typeof vec3>;
  const layer = int(surf.x.add(0.5));
  // Plaster and concrete are mixed from two places of the texture, so nobody sees it repeat.
  const loose = surf.x.lessThan(0.5).or(surf.x.sub(LAYER.concrete).abs().lessThan(0.5));
  const patch = texture(maps.color, spot.xz.add(spot.yy.mul(vec2(0.9, 0.7))).mul(0.083))
    .depth(int(LAYER.rubber))
    .level(float(4) as never).g;
  const other = smoothstep(0.5, 0.6, patch)
    .mul(loose.select(float(1), 0))
    .toVar();
  const two = (map: Surfaces['color']) =>
    mix(
      texture(map, uv()).depth(layer),
      texture(map, uv().mul(0.71).add(vec2(0.37, 0.11))).depth(layer),
      other,
    );
  const base = two(maps.color);
  const detail = two(maps.detail);

  // Large, slow dirt hides that the texture repeats. It gathers near the floor and runs down walls.
  const dirt = Fn(() => {
    const p = spot;
    const flat = texture(maps.color, vec2(p.x.add(p.y.mul(0.3)), p.z.add(p.y.mul(0.2))).mul(0.047))
      .depth(int(LAYER.rubber))
      .level(float(4) as never).g;
    const streak = texture(maps.color, vec2(p.x.add(p.z).mul(0.55), p.y.mul(0.045))).depth(
      int(LAYER.concrete),
    ).g;
    const side = normalWorld.y.abs().oneMinus();
    const low = smoothstep(0, 0.42, p.y)
      .oneMinus()
      .mul(side)
      .mul(moves ? 0 : 0.5);
    const run = smoothstep(0.08, 0.17, streak)
      .oneMinus()
      .mul(smoothstep(1.1, 2.9, p.y))
      .mul(side)
      .mul(0.6);
    return mix(float(1), smoothstep(0.42, 0.66, flat), 0.5)
      .mul(low.oneMinus())
      .mul(run.oneMinus());
  })().toVar();

  m.colorNode = base.rgb.mul(tint).mul(dirt.mul(0.9).add(0.1));
  const xy = detail.xy.mul(2).sub(1).mul(vec2(1, -1));
  const z = xy.dot(xy).oneMinus().max(0.04).sqrt();
  m.normalNode = normalMap(vec3(xy, z).mul(0.5).add(0.5) as never);
  m.roughnessNode = detail.z.add(dirt.oneMinus().mul(0.22)).clamp(0.07, 1);
  m.metalnessNode = surf.y;
  const glow = surf.z;
  const on = glow.greaterThan(0.5).select(float(1), 0);
  const blink = glow.greaterThan(1.5).select(glow.lessThan(2.5).select(light.pulse, float(1)), 1);
  const lampLight = glow.greaterThan(2.5).select(float(3), 7);
  let emissive = tint.mul(on).mul(blink).mul(light.power).mul(lampLight);

  if (mirror) {
    // Water came through the ceiling. A puddle is flat, dark and as smooth as glass.
    const wave = texture(maps.color, positionWorld.xz.mul(0.061).add(0.31))
      .depth(int(LAYER.rubber))
      .level(float(4) as never).g;
    const puddle = smoothstep(0.545, 0.6, wave.add(detail.z.mul(-0.05))).toVar();
    m.colorNode = m.colorNode!.mul(puddle.mul(0.6).oneMinus()) as never;
    const rough = mix(m.roughnessNode as Float, float(0.06), puddle).toVar();
    m.roughnessNode = rough;
    m.normalNode = normalMap(vec3(xy.mul(puddle.oneMinus()), 1).mul(0.5).add(0.5) as never);
    const mirrored = reflector({ resolutionScale: 0.5, generateMipmaps: true, bounces: false });
    mirrored.target.rotateX(-Math.PI / 2);
    // The normal map bends the picture and rough places blur it.
    mirrored.uvNode = mirrored.uvNode!.add(xy.mul(puddle.mul(0.85).oneMinus()).mul(0.05)) as never;
    const view = cameraPosition.sub(positionWorld).normalize();
    const base0 = mix(float(0.07), float(0.2), puddle);
    const fresnel = view.y.clamp(0, 1).oneMinus().pow(4).mul(base0.oneMinus()).add(base0);
    const gloss = smoothstep(0.1, 0.75, rough).oneMinus();
    const image = mirrored.level(rough.mul(8).sub(0.6).clamp(0, 5));
    emissive = emissive.add(image.rgb.min(vec3(5)).mul(fresnel).mul(gloss));
    m.userData.mirror = mirrored.target;
    m.addEventListener('dispose', () => mirrored.dispose());
  }
  m.emissiveNode = emissive;
  return m;
}
