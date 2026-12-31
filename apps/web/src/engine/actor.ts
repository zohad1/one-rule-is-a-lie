import { OUTFITS, type Outfit } from '@lie/sim';
import { smoothstep, uv, vec3 } from 'three/tsl';
import {
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  type Object3D,
  PlaneGeometry,
} from 'three/webgpu';
import { hatGeometry, torchGeometry } from '../kit/gear.ts';
import type { LightVolume } from '../light/volume.ts';
import { Body, type BodyFile, BodyMaterial, type BodyName } from './body.ts';
import type { Surfaces } from './materials.ts';
import { type Motion, Rig } from './rig.ts';

export interface Wardrobe {
  maps: Surfaces;
  light: LightVolume;
  files: Record<BodyName, BodyFile>;
  /** The kit material for things that move. */
  gear: Material;
  /** The same for things in the own hand. */
  held: Material;
}

/** Baked light knows nothing about people, so a soft dark spot holds them on the floor. */
const spot = new PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2);
let dark: MeshBasicNodeMaterial | undefined;
function contact() {
  if (!dark) {
    dark = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    dark.polygonOffset = true;
    dark.polygonOffsetFactor = dark.polygonOffsetUnits = -3;
    dark.colorNode = vec3(0);
    const r = uv().sub(0.5).length().mul(2);
    dark.opacityNode = smoothstep(0.1, 1, r).oneMinus().pow(1.6).mul(0.72);
  }
  const m = new Mesh(spot, dark);
  m.position.y = 0.014;
  m.renderOrder = 1;
  return m;
}

/** A body with animation, clothes and a torch, that glides to where the round says it is. */
export class Actor {
  readonly body: Body;
  readonly rig: Rig;
  readonly motion: Motion = {
    speed: 0,
    crouch: 0,
    pitch: 0,
    rage: 0,
    mouth: 0,
    torch: false,
    down: 0,
    frozen: false,
  };
  readonly torch?: Mesh;
  x = 0;
  z = 0;
  yaw = 0;
  #hat?: Mesh;
  readonly #shade = contact();
  #new = true;

  constructor({ maps, light, files, gear }: Wardrobe, name: BodyName, outfit?: string) {
    const paint =
      name === 'worker'
        ? wear(outfit)
        : {
            coat: '#777777',
            trim: '#8b8b8b',
            cap: '#555555',
            skin: name === 'follower' ? '#8f8579' : '#a08778',
            bandage: '#7c6f57',
          };
    this.body = new Body(files[name], new BodyMaterial(maps, light, paint));
    this.rig = new Rig(this.body, name);
    this.body.mesh.add(this.#shade);
    if (name !== 'worker') return;
    this.torch = new Mesh(torchGeometry(), gear);
    this.torch.position.set(-0.035, -0.055, -0.03);
    this.torch.rotation.x = -Math.PI / 2 + 0.04;
    this.body.bone.handR.add(this.torch);
    const o = wear(outfit);
    const hat = hatGeometry(o.id, o.trim, o.cap);
    if (!hat) return;
    this.#hat = new Mesh(hat, gear);
    this.#hat.castShadow = true;
    this.body.bone.head.add(this.#hat);
  }

  get object(): Object3D {
    return this.body.mesh;
  }

  /** Only some cameras may see it. */
  layers(mask: number) {
    this.body.mesh.traverse((o) => {
      o.layers.mask = mask;
    });
  }

  /** `sharp` is how quickly it follows. */
  move(x: number, z: number, yaw: number, dt: number, sharp = 13) {
    if (this.#new || Math.hypot(x - this.x, z - this.z) > 2.5) {
      [this.x, this.z, this.yaw] = [x, z, yaw];
      this.#new = false;
    } else {
      const k = 1 - Math.exp(-dt * sharp);
      this.x += (x - this.x) * k;
      this.z += (z - this.z) * k;
      const d = ((yaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.yaw += d * k;
    }
    const m = this.body.mesh;
    m.position.set(this.x, m.position.y, this.z);
    m.rotation.y = this.yaw;
  }
  update(dt: number) {
    if (this.torch) this.torch.visible = this.motion.torch;
    this.rig.update(dt, this.motion);
  }
  dispose() {
    this.body.mesh.removeFromParent();
    this.body.material.dispose();
    this.body.mesh.skeleton.dispose();
    this.torch?.geometry.dispose();
    this.#hat?.geometry.dispose();
  }
}

export const wear = (id?: string): Outfit => OUTFITS.find((o) => o.id === id) ?? OUTFITS[0]!;
