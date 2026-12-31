import type { PlayerInfo } from '@lie/sim';
import { Group } from 'three/webgpu';
import type { LoopHandle, Sound } from '../audio/sound.ts';
import { Actor, type Wardrobe } from '../engine/actor.ts';
import type { Floor } from '../engine/floor.ts';
import { type Stage, TORCHES } from '../engine/stage.ts';
import type { LightVolume } from '../light/volume.ts';

const PLACES = [
  [-0.12, 0.2, 0.1],
  [0.62, 0.52, 0.28],
  [-0.78, 0.6, -0.2],
  [0.2, 1.02, 0],
] as const;

/** The lift stands open in the dark hall. The crew waits inside, and the title hangs beside it. */
export class LobbyScene {
  readonly #root = new Group();
  readonly #crew = new Map<string, { actor: Actor; look: string; slot: number }>();
  readonly #stage: Stage;
  readonly #light: LightVolume;
  readonly #floor: Floor;
  readonly #wardrobe: Wardrobe;
  readonly #loops: LoopHandle[];
  readonly #sound: Sound;
  #t = 0;
  #mx = 0;
  #my = 0;
  #x = 0;
  /** 0 shows the lift on the right, 1 in the middle. */
  focus = 0;
  readonly #move = (e: MouseEvent) => {
    this.#mx = e.clientX / innerWidth - 0.5;
    this.#my = e.clientY / innerHeight - 0.5;
  };

  constructor(stage: Stage, light: LightVolume, floor: Floor, wardrobe: Wardrobe, sound: Sound) {
    this.#stage = stage;
    this.#light = light;
    this.#floor = floor;
    this.#wardrobe = wardrobe;
    this.#sound = sound;
    stage.scene.add(this.#root);
    floor.lay([]);
    this.#loops = [sound.loop('room', 0.3)];
    sound.place(floor.level, new Uint8Array(floor.level.cells.length));
    addEventListener('mousemove', this.#move);
    for (let i = 0; i < TORCHES; i++) stage.setTorch(i, 0, -5, 0, 0, 0, 0);
    Object.assign(stage.look.red, { value: 0 });
    Object.assign(stage.look.white, { value: 0 });
    Object.assign(stage.look.shift, { value: 0 });
    stage.look.grain.value = 0.05;
  }

  crew(list: PlayerInfo[]) {
    for (const [id, c] of this.#crew)
      if (!list.some((p) => p.id === id && p.outfit === c.look)) {
        c.actor.dispose();
        this.#crew.delete(id);
      }
    list.slice(0, 4).forEach((p, slot) => {
      const old = this.#crew.get(p.id);
      if (old) {
        old.slot = slot;
        return;
      }
      const actor = new Actor(this.#wardrobe, 'worker', p.outfit);
      this.#root.add(actor.object);
      this.#crew.set(p.id, { actor, look: p.outfit, slot });
    });
  }

  frame(dt: number) {
    this.#t += dt;
    const t = this.#t;
    const { level } = this.#floor;
    const d = level.doors.find((o) => o.kind === 'lift')!;
    this.#floor.swing(
      level.doors.map((o) => o.kind === 'lift'),
      dt,
    );
    for (const { actor, slot } of this.#crew.values()) {
      const [x, z, yaw] = PLACES[slot]!;
      actor.move(d.x + x, d.z + 0.75 + z, yaw + Math.sin(t * 0.3 + slot * 2) * 0.05, dt);
      actor.motion.pitch = Math.sin(t * 0.41 + slot) * 0.06;
      actor.motion.torch = true;
      actor.update(dt);
    }
    this.#x += (this.focus - this.#x) * Math.min(1, dt * 3);
    const { camera, look } = this.#stage;
    const wide = Math.min(1, camera.aspect / 1.6);
    const off = (1 - this.#x) * 1.02 * wide;
    camera.position.set(
      d.x + off * 0.9 + this.#mx * 0.16,
      1.32 - this.#my * 0.08 + Math.sin(t * 0.5) * 0.008,
      d.z - 2.75 + this.#x * 0.35,
    );
    this.#sound.listen(camera.position.x, 1.4, camera.position.z, Math.PI);
    camera.rotation.set(-0.015 - this.#my * 0.02, Math.PI - this.#mx * 0.03, 0, 'YXZ');
    if (Math.abs(camera.fov - 52) > 0.1) {
      camera.fov = 52;
      camera.updateProjectionMatrix();
    }
    const n = Math.sin(t * 13.1) + Math.sin(t * 7.3) + Math.sin(t * 31.7) * 0.5;
    this.#light.pulse.value = n > 1.3 ? 0.2 : 0.9;
    // The lamp of the lift dips now and then.
    this.#light.power.value = Math.sin(t * 0.8) > 0.97 && Math.sin(t * 61) > 0 ? 0.35 : 1;
    look.exposure.value = 0.86;
    look.black.value += (1 - look.black.value) * Math.min(1, dt * 2.5);
  }

  dispose() {
    removeEventListener('mousemove', this.#move);
    for (const l of this.#loops) l.stop();
    for (const { actor } of this.#crew.values()) actor.dispose();
    this.#root.removeFromParent();
  }
}
