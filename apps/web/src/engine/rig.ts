import type { Body, BodyName } from './body.ts';

export interface Motion {
  /** Metres per second over the ground. */
  speed: number;
  /** 0 stands, 1 crouches. */
  crouch: number;
  /** Where the head looks, relative to the body. */
  pitch: number;
  /** 0 calm, 1 with arms stretched out to grab. */
  rage: number;
  /** 0 closed, 1 wide open. */
  mouth: number;
  /** Holds a torch in the right hand. */
  torch: boolean;
  /** 1 lies on the floor. */
  down: number;
  /** Stands like a statue while a camera looks. */
  frozen: boolean;
}

const mixTo = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, t);
const wave = (t: number) =>
  Math.sin(t) * 0.6 + Math.sin(t * 2.3 + 1) * 0.3 + Math.sin(t * 5.1) * 0.1;

/** Procedural animation: a gait cycle with inverse kinematics for the legs, no recorded clips. */
export class Rig {
  phase = Math.random() * 6;
  #t = Math.random() * 90;
  #now: Motion = {
    speed: 0,
    crouch: 0,
    pitch: 0,
    rage: 0,
    mouth: 0,
    torch: false,
    down: 0,
    frozen: false,
  };
  #twitch = 0;
  /** Called when a foot touches the floor. */
  onStep?: (left: boolean) => void;
  #thigh: number;
  #shin: number;
  #hip: number;
  #ankle: number;

  readonly body: Body;
  readonly kind: BodyName;
  constructor(body: Body, kind: BodyName) {
    this.body = body;
    this.kind = kind;
    const { rest } = body;
    this.#thigh = rest.legL[1] - rest.shinL[1];
    this.#shin = rest.shinL[1] - rest.footL[1];
    this.#hip = rest.hips[1];
    this.#ankle = rest.footL[1];
  }

  update(dt: number, want: Motion) {
    const n = this.#now;
    if (want.frozen) return;
    this.#t += dt;
    const k = dt * 9;
    n.speed = mixTo(n.speed, want.speed, k);
    n.crouch = mixTo(n.crouch, want.crouch, k);
    n.pitch = mixTo(n.pitch, want.pitch, dt * 16);
    n.rage = mixTo(n.rage, want.rage, dt * 5);
    n.mouth = mixTo(n.mouth, want.mouth, dt * 14);
    n.down = mixTo(n.down, want.down, dt * 5);
    const { bone } = this.body;
    const t = this.#t;
    const monster = this.kind !== 'worker';
    const leg = this.#thigh + this.#shin;

    // Longer steps when it goes faster. The feet stay where they touch the floor.
    const moving = Math.min(1, n.speed / 0.6);
    const stride = leg * (0.62 + 0.2 * Math.min(3.5, n.speed)) * moving;
    const rate = stride > 0.02 ? n.speed / (stride * 2) : 0;
    const before = this.phase;
    this.phase += rate * dt;
    const stance = mixTo(0.62, 0.42, Math.max((n.speed - 1.5) / 2.5, 0));
    for (const [o, left] of [
      [0, true],
      [0.5, false],
    ] as const)
      if (moving > 0.3 && Math.floor(before + o) !== Math.floor(this.phase + o))
        this.onStep?.(left);

    const bob = Math.cos(this.phase * 4 * Math.PI) * 0.018 * moving * (1 + n.speed * 0.25);
    const stoop = monster ? 0.045 + n.rage * 0.08 : 0.012;
    const drop = n.crouch * leg * 0.36 + stoop * leg + Math.abs(moving) * leg * 0.035;
    const lean = (monster ? 0.12 : 0.03) + n.speed * 0.035 + n.crouch * 0.42 + n.rage * 0.22;
    const breath = Math.sin(t * (monster ? 1.1 : 1.7)) * 0.012;
    const down = n.down;

    bone.hips.position.y = (this.#hip - drop + bob) * (1 - down) + 0.16 * down;
    bone.hips.position.x = Math.sin(this.phase * 2 * Math.PI) * 0.016 * moving;
    const hipPitch = -lean * 0.35 * (1 - down) + down * (Math.PI / 2 - 0.05);
    bone.hips.rotation.set(
      hipPitch,
      Math.sin(this.phase * 2 * Math.PI) * 0.1 * moving,
      Math.sin(this.phase * 2 * Math.PI) * 0.035 * moving,
    );
    const legs = [
      ['legL', 'shinL', 'footL', 0],
      ['legR', 'shinR', 'footR', 0.5],
    ] as const;
    for (const [a, b, c, o] of legs) {
      const p = (((this.phase + o) % 1) + 1) % 1;
      let forward: number;
      let lift = 0;
      let toe = 0;
      if (p < stance) forward = stride * (0.5 - p / stance) * stance * 2;
      else {
        const s = (p - stance) / (1 - stance);
        const e = s * s * (3 - 2 * s);
        forward = stride * (e - 0.5) * stance * 2;
        lift = Math.sin(s * Math.PI) * (0.07 + n.speed * 0.045) * moving;
        toe = Math.sin(s * Math.PI * 1.2) * 0.55 * moving;
      }
      // Two bones and a target: the law of cosines gives the knee.
      const height =
        this.#hip - drop + bob - this.#ankle - lift - (this.#hip - this.body.rest[a][1]);
      const want2 = Math.hypot(forward, height);
      const reach = Math.min(want2, leg * 0.998);
      const swing = Math.atan2(forward, height);
      const cos = (x: number, y: number, z: number) =>
        Math.acos(Math.max(-1, Math.min(1, (x * x + y * y - z * z) / (2 * x * y))));
      const top = cos(this.#thigh, reach, this.#shin);
      const knee = Math.PI - cos(this.#thigh, this.#shin, reach);
      const up = 1 - down;
      const spread = a === 'legL' ? 1 : -1;
      bone[a].rotation.set(
        (swing + top) * up - hipPitch * up + down * 0.15 * spread,
        0,
        spread * (0.03 + down * 0.1),
      );
      bone[b].rotation.x = -knee * up - down * (0.5 + 0.4 * spread);
      bone[c].rotation.x = (knee - swing - top - toe) * up - down * 0.5;
    }

    const twist = Math.sin(this.phase * 2 * Math.PI) * (0.12 + n.speed * 0.02) * moving;
    bone.spine.rotation.set(-lean * 0.45 + breath, -twist, wave(t * 0.4) * 0.015);
    bone.chest.rotation.set(-lean * 0.5 - breath * 2, -twist * 0.7, wave(t * 0.33 + 2) * 0.012);
    const level = lean * 0.95 * (1 - down);

    // Monsters jerk: the head snaps to a new angle now and then.
    if (monster && Math.random() < dt * (0.5 + n.rage * 3))
      this.#twitch = (Math.random() - 0.5) * 1.1;
    this.#twitch = mixTo(this.#twitch, 0, dt * 2.5);
    bone.neck.rotation.set(level * 0.5 + n.pitch * 0.35, 0, this.#twitch * 0.35);
    bone.head.rotation.set(
      level * 0.5 + n.pitch * 0.6,
      wave(t * 0.27) * (monster ? 0.12 : 0.05),
      this.#twitch * 0.7 + (monster ? 0.16 : 0),
    );
    bone.jaw.rotation.x = -(this.kind === 'caller' ? 0.05 + n.mouth * 0.42 : n.mouth * 0.75);

    const arms = [
      ['armL', 'foreL', 'handL', 1],
      ['armR', 'foreR', 'handR', -1],
    ] as const;
    for (const [a, f, h, s] of arms) {
      const swing =
        -Math.sin(this.phase * 2 * Math.PI + (s > 0 ? 0.35 : 0.35 + Math.PI)) *
        (0.16 + n.speed * 0.1) *
        moving;
      let shoulder = swing + lean * 0.7;
      let elbow = 0.18 + n.speed * 0.16 + n.crouch * 0.4;
      let out = monster ? 0.07 : 0.05;
      let wrist = 0.05;
      if (this.kind === 'worker' && n.speed > 3) elbow += 0.75;
      if (want.torch && s < 0) {
        // The torch points where the player looks.
        shoulder = 0.42 + n.pitch * 0.8 + lean * 0.9 + swing * 0.15;
        elbow = 1.08;
        wrist = 0;
        out = 0.03;
      }
      if (n.rage > 0.01) {
        const claw = wave(t * 5 + s * 2) * 0.12;
        shoulder = mixTo(shoulder, 1.42 + lean + claw, n.rage);
        elbow = mixTo(elbow, 0.42 + claw, n.rage);
        wrist = mixTo(wrist, -0.75, n.rage);
        out = mixTo(out, 0.2, n.rage);
      }
      shoulder = shoulder * (1 - down) + down * (0.5 + 0.7 * s);
      bone[a].rotation.set(shoulder, 0, s * (out + down * 0.6));
      bone[f].rotation.x = elbow + down * 0.7;
      bone[h].rotation.set(wrist, 0, 0);
    }
  }
}
