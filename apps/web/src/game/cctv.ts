import type { Camera, Prop } from '@lie/sim';
import {
  Fn,
  float,
  hash,
  mix,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import {
  CanvasTexture,
  Group,
  HalfFloatType,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RenderTarget,
  type Scene,
  SRGBColorSpace,
  type WebGPURenderer,
} from 'three/webgpu';
import { LENS } from '../engine/floor.ts';
import { MONITORS } from '../kit/props.ts';

interface Screen {
  target: RenderTarget;
  cam: number;
  row: { value: number };
  mesh: Mesh;
}

/** The names of the cameras, one line for each, burned into the picture. */
function labels(cameras: Camera[]) {
  const c = new OffscreenCanvas(512, 48 * 8).getContext('2d')!;
  c.fillStyle = '#fff';
  c.font = '600 30px "Spline Sans Mono Variable", "Spline Sans Mono", monospace';
  c.textBaseline = 'middle';
  cameras.forEach((o, i) => {
    c.fillText(`CAM ${i + 1}  ${o.name.toUpperCase()}`, 14, i * 48 + 25);
  });
  const t = new CanvasTexture(c.canvas as never);
  t.colorSpace = SRGBColorSpace;
  t.flipY = false;
  return t;
}

/** Surveillance cameras. They see the monster, the eyes do not. */
export class Cctv {
  readonly group = new Group();
  readonly #screens: Screen[] = [];
  readonly #cameras: PerspectiveCamera[];
  readonly #names: CanvasTexture;
  /** 0 off, 1 on. Between the two the picture breaks up. */
  readonly signal = uniform(1);
  #frame = 0;
  #small = 0;
  main = 0;

  constructor(desk: Prop, cameras: Camera[]) {
    this.#names = labels(cameras);
    this.#cameras = cameras.map((c) => {
      const p = new PerspectiveCamera(c.fov, 4 / 3, 0.42, 40);
      p.position.set(c.x, c.y, c.z);
      p.rotation.set(c.pitch, c.yaw, 0, 'YXZ');
      p.layers.enable(LENS);
      p.updateMatrixWorld();
      return p;
    });
    this.group.position.set(desk.x, 0, desk.z);
    this.group.rotation.y = (-desk.turn * Math.PI) / 2;
    for (const m of MONITORS) {
      const s = this.screen(m.w, m.h, m.main ? 640 : 288);
      s.mesh.position.set(m.x, m.y, m.z);
      s.mesh.rotation.set(m.tilt, m.turn, 0);
      this.group.add(s.mesh);
    }
    this.watch(0);
  }

  /** A tube screen: curved glass, scan lines, noise and a green phosphor. */
  screen(w: number, h: number, width: number, wide = 4 / 3): Screen {
    const target = new RenderTarget(width, Math.round(width / wide), { type: HalfFloatType });
    const row = uniform(0);
    const m = new MeshBasicNodeMaterial();
    const { signal } = this;
    m.colorNode = Fn(() => {
      const p = uv().sub(0.5);
      const bent = p.mul(p.dot(p).mul(0.13).add(0.97)).add(0.5).toVar();
      const beat = time.mul(24).floor();
      const lost = signal.oneMinus();
      const line = bent.y.mul(90).floor();
      const tear = hash(line.add(beat.mul(7.3)))
        .sub(0.5)
        .mul(lost.mul(0.35).add(0.003));
      const at = vec2(bent.x.add(tear), bent.y.oneMinus());
      const c = texture(target.texture, at).rgb;
      // Infrared: the camera lifts everything dark, bright lamps burn out.
      const l = c.dot(vec3(0.35, 0.5, 0.15)).mul(1.9);
      const seen = l.div(l.add(0.55)).pow(1.15);
      const grain = hash(
        bent.x.mul(width).floor().add(bent.y.mul(width).floor().mul(917)).add(beat.mul(31.7)),
      ).sub(0.5);
      const scan = bent.y
        .mul(width * 0.75 * Math.PI)
        .sin()
        .mul(0.1)
        .add(0.92);
      const roll = smoothstep(0, 0.08, bent.y.add(time.mul(0.09)).fract())
        .mul(0.12)
        .add(0.9);
      const label = texture(
        this.#names,
        vec2(bent.x.mul(1.04).sub(0.02), row.add(bent.y.oneMinus().mul(8).sub(0.35)).div(8)),
      )
        .a.mul(smoothstep(0.045, 0.05, bent.y.oneMinus()))
        .mul(smoothstep(0.16, 0.165, bent.y.oneMinus()).oneMinus());
      const v = mix(grain.mul(0.9).add(0.35), seen.add(grain.mul(0.11)), signal)
        .mul(scan)
        .mul(roll);
      const inside = smoothstep(0.5, 0.485, bent.x.sub(0.5).abs()).mul(
        smoothstep(0.5, 0.48, bent.y.sub(0.5).abs()),
      );
      const edge = p.dot(p).mul(-1.1).add(1);
      const tint = mix(vec3(0.42, 0.95, 0.72), vec3(0.9, 1, 0.92), v.clamp(0, 1));
      return tint
        .mul(v.max(0))
        .add(vec3(0.75, 1, 0.85).mul(label.mul(signal)))
        .mul(inside)
        .mul(edge)
        .mul(float(1.15))
        .mul(signal.mul(0.85).add(0.15));
    })() as never;
    const mesh = new Mesh(new PlaneGeometry(w, h), m);
    const s = { target, cam: 0, row, mesh };
    this.#screens.push(s);
    return s;
  }

  /** Puts a camera on the big screen, the others go to the small ones. */
  watch(cam: number) {
    this.main = cam;
    const rest = this.#cameras.map((_, i) => i).filter((i) => i !== cam);
    this.#screens.forEach((s, i) => {
      s.cam = i === 0 || i >= MONITORS.length ? cam : (rest[i - 1] ?? 0);
      s.row.value = s.cam;
    });
  }

  /** Renders the big picture often and one small picture after another. */
  update(renderer: WebGPURenderer, scene: Scene, all: boolean, extra = -1) {
    this.#frame++;
    const draw = (s: Screen) => this.#draw(renderer, scene, s);
    if (all) {
      if (this.#frame % 2 === 0) draw(this.#screens[0]!);
      else if (this.#frame % 4 === 1) {
        this.#small = (this.#small % (MONITORS.length - 1)) + 1;
        draw(this.#screens[this.#small]!);
      }
    }
    if (extra >= 0 && this.#frame % 2 === 0) draw(this.#screens[extra]!);
    renderer.setRenderTarget(null);
  }
  #draw(renderer: WebGPURenderer, scene: Scene, s: Screen) {
    const c = this.#cameras[s.cam];
    if (!c) return;
    // A picture cannot be drawn into itself, so no camera sees the screens.
    for (const o of this.#screens) o.mesh.visible = false;
    renderer.setRenderTarget(s.target);
    renderer.render(scene, c);
    for (const o of this.#screens) o.mesh.visible = true;
  }

  /** One picture of every camera, so the first look is not black. */
  warm(renderer: WebGPURenderer, scene: Scene) {
    for (const s of this.#screens) this.#draw(renderer, scene, s);
    renderer.setRenderTarget(null);
  }
  dispose() {
    for (const s of this.#screens) {
      s.target.dispose();
      s.mesh.geometry.dispose();
      (s.mesh.material as MeshBasicNodeMaterial).dispose();
    }
    this.#names.dispose();
  }
}
