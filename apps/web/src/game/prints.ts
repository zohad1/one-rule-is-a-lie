import { attribute, smoothstep, texture, time, uv, vec3 } from 'three/tsl';
import {
  CanvasTexture,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  PlaneGeometry,
} from 'three/webgpu';

const MANY = 48;
const LIFE = 11;

/** Wet prints of bare feet. The eyes cannot see the monster, but they see where it walked. */
export class Prints {
  readonly mesh: InstancedMesh;
  readonly #born: InstancedBufferAttribute;
  readonly #shape: CanvasTexture;
  #next = 0;
  #m = new Matrix4();

  constructor() {
    const c = new OffscreenCanvas(64, 128).getContext('2d')!;
    c.fillStyle = '#fff';
    c.filter = 'blur(2px)';
    const dot = (x: number, y: number, rx: number, ry: number, a = 0) => {
      c.beginPath();
      c.ellipse(x, y, rx, ry, a, 0, 7);
      c.fill();
    };
    dot(33, 104, 12, 15);
    dot(38, 76, 8, 20, -0.1);
    dot(32, 48, 17, 15, 0.2);
    [
      [18, 24, 6, 9],
      [29, 17, 5, 7],
      [38, 19, 4.4, 6],
      [46, 25, 4, 5.4],
      [52, 33, 3.6, 5],
    ].forEach(([x, y, a, b]) => {
      dot(x!, y!, a!, b!);
    });
    const shape = new CanvasTexture(c.canvas as never);
    this.#shape = shape;
    const g = new PlaneGeometry(0.13, 0.27).rotateX(-Math.PI / 2);
    this.#born = new InstancedBufferAttribute(new Float32Array(MANY).fill(-99), 1);
    g.setAttribute('born', this.#born);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
    m.colorNode = vec3(0.012, 0.004, 0.003);
    const age = time.sub(attribute('born', 'float') as never);
    m.opacityNode = texture(shape, uv())
      .a.mul(smoothstep(0, LIFE, age).oneMinus())
      .mul(0.78) as never;
    this.mesh = new InstancedMesh(g, m, MANY);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < MANY; i++) this.mesh.setMatrixAt(i, new Matrix4().makeScale(0, 0, 0));
  }
  dispose() {
    this.#shape.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.dispose();
  }
  add(x: number, z: number, yaw: number, left: boolean) {
    const i = this.#next++ % MANY;
    const s = left ? 1 : -1;
    // Left is +x when it looks to -z.
    this.#m
      .makeRotationY(yaw)
      .setPosition(x - Math.cos(yaw) * 0.11 * s, 0.006, z + Math.sin(yaw) * 0.11 * s);
    if (left) this.#m.scale({ x: -1, y: 1, z: 1 } as never);
    this.mesh.setMatrixAt(i, this.#m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.#born.setX(i, (time as unknown as { value: number }).value ?? 0);
    this.#born.needsUpdate = true;
  }
}
