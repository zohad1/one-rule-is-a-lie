import {
  ABILITIES,
  CEILING,
  CROUCH,
  collide,
  doorCells,
  facing,
  fillShut,
  type GameEvent,
  type Monster,
  near,
  type Player,
  type PlayerInfo,
  RUN,
  type Snapshot,
  type Spot,
  sees,
  WALK,
} from '@lie/sim';
import { Group, Mesh } from 'three/webgpu';
import type { LoopHandle, Sound } from '../audio/sound.ts';
import { Actor, type Wardrobe, wear } from '../engine/actor.ts';
import { EYES, type Floor, LENS } from '../engine/floor.ts';
import { type Stage, TORCHES } from '../engine/stage.ts';
import { handGeometry, POCKET, pocketGeometry } from '../kit/gear.ts';
import { MONITORS } from '../kit/props.ts';
import type { LightVolume } from '../light/volume.ts';
import { Cctv } from './cctv.ts';
import type { Input } from './input.ts';
import { Prints } from './prints.ts';
import type { Session } from './session.ts';
import { settings } from './settings.ts';
import { hud, note, type Prompt } from './store.ts';

export const LINES = ['Hello?', 'Here!', 'Come in here.', 'Over here!', 'Hey!', 'Help me!'];
const EYE = 1.62;
const HELP = 3.2;
const ALL = (1 << 0) | (1 << EYES) | (1 << LENS);
const ONLY_LENS = 1 << LENS;

export interface PlayOptions {
  stage: Stage;
  light: LightVolume;
  wardrobe: Wardrobe;
  sound: Sound;
  input: Input;
  session: Session;
  floor: Floor;
  crew: PlayerInfo[];
  /** Real voices of the players for the monster, if they allowed it. */
  voices?: Map<string, AudioBuffer[]>;
  onMic?: () => void;
  onEnd?: (snap: Snapshot) => void;
}

/** One round, seen and heard by one player. */
export class Play {
  readonly o: PlayOptions;
  readonly root = new Group();
  readonly cctv: Cctv;
  readonly #cells: number[][];
  readonly #shut: Uint8Array;
  readonly #crew = new Map<string, Actor>();
  readonly #monster: Actor;
  readonly #ghost: Actor;
  readonly #prints = new Prints();
  readonly #hand: Mesh;
  readonly #pocket = new Group();
  readonly #pocketScreen: number;
  readonly #loops: LoopHandle[] = [];
  readonly #breath: LoopHandle;
  readonly #static: LoopHandle;
  readonly #desk: { x: number; z: number; yaw: number };
  #x = 0;
  #z = 0;
  #vx = 0;
  #vz = 0;
  yaw = 0;
  pitch = 0;
  #moved = -1;
  #torch = true;
  #crouch = 0;
  #stamina = 1;
  #tired = false;
  #gait: 0 | 1 | 2 | 3 = 0;
  #eye = EYE;
  #roll = 0;
  #lagYaw = 0;
  #lagPitch = 0;
  #seat = 0;
  #seated = false;
  #cam = 0;
  #hold = 0;
  #t = 0;
  #sent = 0;
  #told = 0;
  #beat = 0;
  #fear = 0;
  #flash = 0;
  #scare?: { t: number; kind: Monster['kind'] };
  #open = '';
  #stage = '';
  #ended = false;
  #lookAt = 0;
  #sting = 30;
  #drip = 3;
  #power = 1;

  constructor(o: PlayOptions) {
    this.o = o;
    const { stage, wardrobe, sound, session, floor, crew } = o;
    const { level } = floor;
    this.#cells = level.doors.map((d) => doorCells(level, d));
    this.#shut = new Uint8Array(level.cells.length);
    const desk = level.props.find((p) => p.kind === 'screens')!;
    this.cctv = new Cctv(desk, level.cameras);
    const a = (-desk.turn * Math.PI) / 2;
    // The chair stands a metre in front of the big screen.
    this.#desk = { x: desk.x + Math.sin(a) * 1.28, z: desk.z + Math.cos(a) * 1.28, yaw: a };
    this.root.add(this.cctv.group, this.#prints.mesh);

    for (const c of crew) {
      const actor = new Actor(wardrobe, 'worker', c.outfit);
      // The own body is only on the cameras.
      if (c.id === session.me) actor.layers(ONLY_LENS);
      actor.rig.onStep = () => this.#footstep(c.id, actor);
      this.#crew.set(c.id, actor);
      this.root.add(actor.object);
    }
    const kind = session.snapshot?.kind ?? 'follower';
    this.#monster = new Actor(wardrobe, kind);
    this.#monster.layers(ONLY_LENS);
    this.#monster.rig.onStep = (left) => {
      const m = this.#monster;
      this.#prints.add(m.x, m.z, m.yaw, left);
      sound.at('bare', m.x, m.z, { gain: 0.75, reach: 13, rate: kind === 'caller' ? 0.85 : 1 });
    };
    this.root.add(this.#monster.object);
    // A second one only for the face right in front of yours.
    this.#ghost = new Actor(wardrobe, kind);
    this.#ghost.layers(1 << EYES);
    this.#ghost.object.visible = false;
    this.root.add(this.#ghost.object);

    const me = crew.find((c) => c.id === session.me)!;
    const gear = wardrobe.held;
    this.#hand = new Mesh(handGeometry(wear(me.outfit).coat), gear);
    this.#hand.layers.set(EYES);
    this.#hand.receiveShadow = false;
    const case_ = new Mesh(pocketGeometry(), gear);
    const s = this.cctv.screen(POCKET.w, POCKET.h, 320);
    this.#pocketScreen = MONITORS.length;
    this.#pocket.add(case_, s.mesh);
    this.#pocket.traverse((m) => m.layers.set(EYES));
    this.#pocket.visible = false;
    stage.camera.add(this.#hand, this.#pocket);
    this.root.add(stage.camera);
    stage.scene.add(this.root);

    sound.place(level, this.#shut);
    this.#loops.push(sound.loop('room', 0.32));
    for (const l of level.lamps)
      if (l.state === 'flicker')
        this.#loops.push(sound.loop('lamp', 0.5, { x: l.x, z: l.z, reach: 8 }));
    this.#breath = sound.loop('breath', 0, { x: 0, z: 0, reach: 9 });
    this.#static = sound.loop('static', 0.25, { x: desk.x, z: desk.z, reach: 6 });
    this.#loops.push(this.#breath, this.#static);
    hud.set({
      me: session.me,
      rules: session.snapshot?.rules ?? [],
      seated: false,
      sheet: false,
      cam: 0,
    });
  }

  warm() {
    this.cctv.warm(this.o.stage.renderer, this.o.stage.scene);
  }

  get #self(): Player | undefined {
    return this.o.session.snapshot?.players.find((p) => p.id === this.o.session.me);
  }

  frame(dt: number) {
    const { session, floor, stage, light, input } = this.o;
    this.#t += dt;
    session.tick(dt);
    const snap = session.snapshot;
    if (!snap) return;
    const key = snap.open.map(Number).join('');
    if (key !== this.#open) {
      this.#open = key;
      fillShut(this.#cells, snap.open, this.#shut);
      this.o.sound.place(floor.level, this.#shut);
    }
    floor.swing(snap.open, dt);
    this.#fuses(snap);
    const me = this.#self;
    if (me) {
      if (me.moved !== this.#moved) {
        this.#moved = me.moved;
        [this.#x, this.#z] = [me.x, me.z];
        this.#vx = this.#vz = 0;
        if (this.#t < 0.2) this.yaw = this.#lagYaw = floor.level.start.yaw;
        this.#seated = false;
      }
      this.#control(me, snap, dt);
    }
    this.#bodies(snap, dt);
    for (const e of session.drain()) this.#event(e, snap);
    this.#atmosphere(snap, dt);
    this.#camera(me, dt);
    this.#scareStep(dt);

    const inRoom =
      floor.level.rooms[floor.level.cells[Math.floor(this.#z * 4) * 160 + Math.floor(this.#x * 4)]!]
        ?.kind === 'security';
    const desk = this.#desk;
    const looks =
      inRoom ||
      (near(desk, { x: this.#x, z: this.#z }) < 14 &&
        sees(floor.level, this.#x, this.#z, desk.x, desk.z, this.#shut));
    const live = snap.screens && snap.power > 0;
    this.cctv.signal.value += ((live ? 1 : 0) - this.cctv.signal.value) * Math.min(1, dt * 9);
    this.#static.set({ gain: live ? 0.12 : 0.3 });
    this.cctv.update(
      stage.renderer,
      stage.scene,
      looks && live,
      this.#pocket.visible ? this.#pocketScreen : -1,
    );
    light.pulse.value = this.#flicker();
    this.#tell(snap, me);
    this.#stages(snap);
    input.end();
  }

  // ---- Control ----------------------------------------------------------------------------

  #control(me: Player, snap: Snapshot, dt: number) {
    const { input, session, floor } = this.o;
    const set = settings.get();
    const [mx, my] = input.turn();
    const free = !this.#scare && me.state === 'up';
    const speed = 0.0021 * set.look * (this.#seated ? 0.35 : 1);
    if (free || me.state === 'dead') {
      this.yaw -= mx * speed;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - my * speed * (set.invert ? -1 : 1)));
    }
    if (me.state === 'dead') {
      if (input.hit('KeyD') || input.hit('Mouse0')) this.#lookAt++;
      if (input.hit('KeyA')) this.#lookAt += 63;
      return;
    }
    if (this.#seated) {
      // At the desk the head turns only a little.
      const off = angle(this.yaw - this.#desk.yaw);
      this.yaw = this.#desk.yaw + Math.max(-0.5, Math.min(0.5, off));
      this.pitch = Math.max(-0.3, Math.min(0.25, this.pitch));
    }
    const key = (...c: string[]) => c.some((k) => input.down.has(k));
    let fx = 0;
    let fz = 0;
    if (free && me.hidden < 0 && !this.#seated && input.locked) {
      fx = Number(key('KeyD', 'ArrowRight')) - Number(key('KeyA', 'ArrowLeft'));
      fz = Number(key('KeyW', 'ArrowUp')) - Number(key('KeyS', 'ArrowDown'));
    }
    const crouch = free && key('KeyC') && me.hidden < 0;
    const wants = key('ShiftLeft', 'ShiftRight') && fz > 0 && !crouch;
    const run = wants && !this.#tired && this.#stamina > 0;
    const going = fx || fz;
    this.#stamina = Math.max(
      0,
      Math.min(1, this.#stamina + (run && going ? -dt / 6.5 : dt / (going ? 9 : 5))),
    );
    if (this.#stamina <= 0) this.#tired = true;
    if (this.#stamina > 0.3) this.#tired = false;
    this.#gait = !going ? 0 : crouch ? 1 : run ? 3 : 2;
    const pace = [0, CROUCH, WALK, RUN][this.#gait]! * (fz < 0 ? 0.75 : 1);
    const l = Math.hypot(fx, fz) || 1;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const wx = ((fx * c - fz * s) / l) * pace;
    const wz = ((-fx * s - fz * c) / l) * pace;
    const k = 1 - Math.exp(-dt * (going ? 11 : 15));
    this.#vx += (wx - this.#vx) * k;
    this.#vz += (wz - this.#vz) * k;
    if (me.hidden < 0 && me.state === 'up') {
      // Long frames are cut into steps, so nobody runs through a wall.
      const n = Math.max(1, Math.ceil((Math.hypot(this.#vx, this.#vz) * dt) / 0.1));
      for (let i = 0; i < n; i++) {
        const [x, z] = collide(
          floor.level,
          this.#shut,
          this.#x + (this.#vx * dt) / n,
          this.#z + (this.#vz * dt) / n,
        );
        this.#x = x;
        this.#z = z;
      }
    }
    this.#crouch += ((crouch ? 1 : 0) - this.#crouch) * Math.min(1, dt * 9);

    if (free && input.locked) {
      if (input.hit('KeyF')) {
        if (this.#seated) session.send({ type: 'use', what: 'switch', id: 0 });
        else {
          this.#torch = !this.#torch;
          this.o.sound.here('switch', 0.5);
        }
      }
      if (input.hit('KeyV')) this.o.onMic?.();
      if (input.hit('KeyQ')) {
        const door = this.#door(snap, 2.5);
        session.send({ type: 'ability', door: door?.id });
        if (me.ability === 'wedge' && me.charges && !door) note('Stand in front of a closed door');
      }
      this.#cams(me, snap);
      if (snap.stage === 'vote' && !this.#seated)
        for (let i = 0; i < snap.rules.length; i++)
          if (input.hit(`Digit${i + 1}`)) {
            session.send({ type: 'vote', rule: i });
            this.o.sound.here('tick', 0.7);
          }
    }
    this.#use(me, snap, dt);

    if (this.#t - this.#sent > 0.045) {
      this.#sent = this.#t;
      session.send({
        type: 'pose',
        moved: this.#moved,
        x: this.#x,
        z: this.#z,
        yaw: this.yaw,
        pitch: this.pitch,
        gait: this.#gait,
        torch: this.#torch && !this.#seated,
      });
    }
  }

  #cams(me: Player, snap: Snapshot) {
    const { input, session, floor, sound } = this.o;
    const n = floor.level.cameras.length;
    const pocket = me.ability === 'pocket' && me.effect > snap.t;
    if (pocket !== this.#pocket.visible) {
      this.#pocket.visible = pocket;
      if (!this.#seated) session.send({ type: 'watch', cam: pocket ? this.#cam : -1 });
    }
    if (!this.#seated && !pocket) return;
    let next = this.#cam;
    if (this.#seated) {
      if (input.hit('KeyD') || input.hit('ArrowRight') || input.hit('Mouse0')) next++;
      if (input.hit('KeyA') || input.hit('ArrowLeft') || input.hit('Mouse2')) next += n - 1;
      for (let i = 0; i < n; i++) if (input.hit(`Digit${i + 1}`)) next = i;
    }
    if (input.wheel) next += input.wheel > 0 ? 1 : n - 1;
    next %= n;
    if (next === this.#cam) return;
    this.#cam = next;
    this.cctv.watch(next);
    sound.here('switch', 0.45, 1.3);
    session.send({ type: 'watch', cam: next });
  }

  #door(snap: Snapshot, reach: number) {
    let best: { id: number; score: number } | undefined;
    const me = { x: this.#x, z: this.#z, yaw: this.yaw };
    for (const d of this.o.floor.level.doors) {
      const far = near(d, me);
      if (d.kind === 'lift' || far > reach) continue;
      const f = far < 0.5 ? 1 : facing(me, d.x, d.z);
      const score = f - far * 0.2;
      if (f > 0.55 && (!best || score > best.score)) best = { id: d.id, score };
    }
    void snap;
    return best;
  }

  /** Finds what the player looks at and does it with E. */
  #use(me: Player, snap: Snapshot, dt: number) {
    const { input, session, floor } = this.o;
    const eye = { x: this.#x, z: this.#z, yaw: this.yaw };
    const e = input.locked && input.hit('KeyE');
    let prompt: Prompt | undefined;
    const say = (text: string, key = 'E') => {
      prompt = { key, text };
    };
    if (me.state !== 'up' || this.#scare) {
      hud.set({ prompt: undefined });
      return;
    }
    if (this.#seated) {
      say('Stand up');
      if (e || input.hit('KeyW')) this.#sit(false);
      hud.set({ prompt });
      return;
    }
    if (me.hidden >= 0) {
      say('Step out');
      if (e) session.send({ type: 'use', what: 'spot', id: me.hidden });
      hud.set({ prompt });
      return;
    }
    const friend = snap.players.find(
      (p) =>
        p.state === 'down' &&
        p.id !== me.id &&
        near(p, eye) < 2 &&
        (near(p, eye) < 0.7 || facing(eye, p.x, p.z) > 0.5),
    );
    if (friend) {
      const need = me.ability === 'medic' ? HELP / 3 : HELP;
      this.#hold = input.down.has('KeyE') ? this.#hold + dt : 0;
      prompt = {
        key: 'E',
        text: `Hold to help ${friend.name}`,
        hold: Math.min(1, this.#hold / need),
      };
      if (this.#hold >= need) {
        this.#hold = 0;
        session.send({ type: 'use', what: 'friend', id: friend.id });
      }
      hud.set({ prompt });
      return;
    }
    this.#hold = 0;
    let best: { spot: Spot; text: string; score: number } | undefined;
    for (const s of floor.level.spots) {
      const at = { x: s.front[0], z: s.front[1] };
      if (near(at, eye) > 1.6) continue;
      const f = facing(eye, s.x, s.z);
      if (f < 0.5) continue;
      const text = this.#word(s, me, snap);
      if (!text) continue;
      const score = f - near(s, eye) * 0.25 + (s.kind === 'fuse' ? 0.35 : 0);
      if (!best || score > best.score) best = { spot: s, text, score };
    }
    const door = this.#door(snap, 2.1);
    if (best && (!door || best.score >= door.score - 0.1)) {
      say(best.text);
      if (e) {
        if (best.spot.kind === 'screens') this.#sit(true);
        else session.send({ type: 'use', what: 'spot', id: best.spot.id });
      }
    } else if (door) {
      const jam = snap.jam[door.id]! > snap.t;
      say(jam ? 'Wedged shut' : snap.open[door.id] ? 'Close door' : 'Open door');
      if (e && !jam) session.send({ type: 'use', what: 'door', id: door.id });
    }
    hud.set({ prompt: same(hud.get().prompt, prompt) ? hud.get().prompt : prompt });
  }
  #word(s: Spot, me: Player, snap: Snapshot): string | undefined {
    if (s.kind === 'fuse') {
      if (!snap.fuses.some((f) => f.spot === s.id && !f.taken)) return;
      return me.carries >= 2 ? 'Your hands are full' : 'Take fuse';
    }
    if (s.kind === 'locker')
      return snap.players.some((p) => p.hidden === s.id) ? 'Somebody is inside' : 'Hide in locker';
    if (s.kind === 'generator') return `Start generator · power ${Math.round(snap.power)} %`;
    if (s.kind === 'screens') return 'Watch the cameras';
    if (snap.stage === 'broken')
      return me.carries
        ? `Insert ${me.carries} ${me.carries > 1 ? 'fuses' : 'fuse'}`
        : `Lift needs ${snap.need - snap.inserted} more ${snap.need - snap.inserted > 1 ? 'fuses' : 'fuse'}`;
    return snap.stage === 'ready' ? 'Call everybody and vote' : undefined;
  }
  #sit(down: boolean) {
    this.#seated = down;
    this.o.session.send({ type: 'watch', cam: down ? this.#cam : -1 });
    if (down) {
      this.yaw = this.#desk.yaw + angle(this.yaw - this.#desk.yaw) * 0.2;
      this.pitch = -0.02;
    }
    this.o.sound.here('switch', 0.4, 0.8);
  }

  // ---- What happens around ----------------------------------------------------------------

  #fuses(snap: Snapshot) {
    const { floor } = this.o;
    const spots = floor.level.spots;
    const panel = spots.find((s) => s.kind === 'panel')!;
    // What is already in the lift stands in the slots of the panel.
    const inside = Array.from({ length: snap.inserted }, (_, i) => ({
      x: panel.x - 0.075,
      y: 1.58,
      z: panel.z - 0.19 + i * 0.076,
      yaw: Math.PI / 2,
      stands: true,
    }));
    floor.lay([
      ...inside,
      ...snap.fuses
        .filter((f) => !f.taken)
        .map((f) => ({
          x: spots[f.spot]!.x,
          y: spots[f.spot]!.y,
          z: spots[f.spot]!.z,
          yaw: f.spot * 1.7,
        })),
    ]);
  }

  #bodies(snap: Snapshot, dt: number) {
    const { session, stage } = this.o;
    let lamp = 1;
    for (const p of snap.players) {
      const a = this.#crew.get(p.id);
      if (!a) continue;
      const mine = p.id === session.me;
      if (mine) a.move(this.#x, this.#z, this.yaw, dt, 60);
      else a.move(p.x, p.z, p.yaw, dt);
      const m = a.motion;
      const seated = p.watch >= 0 && near(p, this.#desk) < 0.9;
      m.speed = mine ? Math.hypot(this.#vx, this.#vz) : [0, CROUCH, WALK, RUN][p.gait]!;
      m.crouch = p.gait === 1 ? 1 : seated ? 0.8 : 0;
      m.pitch = p.pitch;
      m.torch = p.torch && p.state === 'up' && !seated;
      m.down = p.state === 'up' ? 0 : 1;
      a.object.visible = p.hidden < 0;
      a.update(dt);
      if (mine) continue;
      const i = lamp++;
      if (i >= TORCHES) continue;
      const on = m.torch && p.hidden < 0 ? 0.6 : 0;
      const [s, c] = [Math.sin(a.yaw), Math.cos(a.yaw)];
      stage.setTorch(
        i,
        a.x - s * 0.42 + c * 0.22,
        1.18,
        a.z - c * 0.42 - s * 0.22,
        a.yaw,
        p.pitch,
        on,
      );
    }
    for (; lamp < TORCHES; lamp++) stage.setTorch(lamp, 0, -5, 0, 0, 0, 0);
    for (const [id, a] of this.#crew)
      if (!snap.players.some((p) => p.id === id)) {
        a.dispose();
        this.#crew.delete(id);
      }

    const b = snap.monsters[0];
    if (!b) return;
    const m = this.#monster;
    m.move(b.x, b.z, b.yaw, dt, 10);
    m.motion.speed = b.speed;
    m.motion.frozen = b.frozen;
    m.motion.rage +=
      ((b.mode === 'hunt' ? 1 : b.mode === 'stalk' ? 0.25 : 0) - m.motion.rage) * dt * 4;
    m.motion.mouth = Math.max(m.motion.mouth - dt * 1.2, b.mode === 'hunt' ? 0.7 : 0);
    m.update(dt);
    // The eyes see it only for the moment of a flash.
    m.layers(b.lit > snap.t ? ALL : ONLY_LENS);
    this.#breath.set({
      x: m.x,
      z: m.z,
      gain: b.frozen ? 0 : b.mode === 'hunt' ? 1.1 : 0.6,
      rate: b.mode === 'hunt' ? 1.35 : 0.9,
    });
  }

  #footstep(id: string, a: Actor) {
    const p = this.o.session.snapshot?.players.find((o) => o.id === id);
    if (p?.state !== 'up') return;
    const mine = id === this.o.session.me;
    const g = mine ? this.#gait : p.gait;
    if (!g) return;
    const quiet = p.ability === 'quiet' && p.effect > this.o.session.snapshot!.t;
    const gain = [0, 0.12, 0.34, 0.8][g]! * (quiet ? 0.1 : 1);
    if (mine) this.o.sound.here('step', gain * 0.62, 0.95 + Math.random() * 0.12, true);
    else this.o.sound.at('step', a.x, a.z, { gain, reach: g === 3 ? 16 : 9 });
  }

  #event(e: GameEvent, snap: Snapshot) {
    const { sound, session } = this.o;
    if (e.type === 'note') {
      if (!e.to || e.to === session.me) note(e.text);
      return;
    }
    if (e.type === 'scare') {
      if (e.player === session.me) this.#begin(e.kind);
      else if (snap.players.length > 1)
        note(`${snap.players.find((p) => p.id === e.player)?.name ?? 'Somebody'} was caught`);
      return;
    }
    if (e.type === 'call') {
      const own = this.o.voices?.get(e.voiceOf);
      const take = own?.length ? own[e.line % own.length] : sound.callTake(e.line);
      this.#monster.motion.mouth = 1;
      const v = sound.at('call', e.x, e.z, { gain: 1.5, reach: 22, take });
      const who = snap.players.find((p) => p.id === e.voiceOf);
      if (v && settings.get().subtitles && near(e, { x: this.#x, z: this.#z }) < 18)
        this.#subtitle(
          who?.id === session.me ? 'Your own voice' : (who?.name ?? '?'),
          LINES[e.line]!,
          e.x,
          e.z,
        );
      return;
    }
    const mine = near(e, { x: this.#x, z: this.#z }) < 0.6;
    if (e.name === 'caught') return;
    if (e.name === 'flash') {
      this.#flash = mine
        ? 1
        : Math.max(this.#flash, near(e, { x: this.#x, z: this.#z }) < 9 ? 0.5 : 0);
      if (mine) return sound.here('flash', 0.7, 1, true);
    }
    if (e.name === 'wrong' || e.name === 'bell') sound.here(e.name, 0.16, 1, true);
    sound.at(e.name, e.x, e.z, { gain: e.name === 'hunt' ? 1.7 : 1.05, reach: e.loud * 1.7 });
  }
  #subtitle(name: string, text: string, x: number, z: number) {
    const from = angle(Math.atan2(-(x - this.#x), -(z - this.#z)) - this.yaw);
    hud.set({ subtitle: { name, text, from, at: performance.now() } });
  }

  /** Lamps, fear, heart and small sounds of the house. */
  #atmosphere(snap: Snapshot, dt: number) {
    const { stage, light, sound } = this.o;
    const b = snap.monsters[0];
    const me = this.#self;
    const far = b ? near(b, { x: this.#x, z: this.#z }) : 99;
    const close = Math.max(0, 1 - far / 9);
    const hunted = b?.mode === 'hunt' && far < 16 ? 0.55 : 0;
    const want =
      snap.stage === 'gone' || !me
        ? 0
        : Math.min(1, close * close + hunted + (me.state === 'down' ? 0.4 : 0));
    this.#fear += (want - this.#fear) * Math.min(1, dt * (want > this.#fear ? 2.5 : 0.6));
    const f = this.#fear;

    const dark =
      snap.stage === 'wrong' ? 0.16 + 0.1 * Math.sin(this.#t * 7.8) : snap.power <= 0 ? 0.42 : 1;
    this.#power += (dark - this.#power) * Math.min(1, dt * 5);
    light.power.value = this.#power;

    this.#flash = Math.max(0, this.#flash - dt * 1.7);
    const { look } = stage;
    look.exposure.value = settings.get().brightness * 0.66 * (1 + this.#flash * 2.5);
    look.white.value = this.#flash ** 3 * 0.75;
    look.grain.value = 0.045 + f * 0.05;
    look.shift.value = f * 0.022 + (this.#scare ? 0.06 : 0);
    look.red.value += ((me && me.state !== 'up' ? 0.5 : 0) - look.red.value) * Math.min(1, dt * 3);

    this.#beat -= dt;
    if (f > 0.16 && this.#beat <= 0) {
      this.#beat = 1.05 - f * 0.55;
      sound.here('heart', 0.35 + f * 0.6);
    }
    this.#drip -= dt;
    if (this.#drip <= 0) {
      this.#drip = 2 + Math.random() * 7;
      const a = Math.random() * 7;
      sound.at('drip', this.#x + Math.cos(a) * 5, this.#z + Math.sin(a) * 5, {
        gain: 0.5,
        reach: 14,
      });
    }
    // A far sound now and then. It means nothing, and that is the point.
    this.#sting -= dt;
    if (this.#sting <= 0) {
      this.#sting = 45 + Math.random() * 50;
      sound.here('sting', 0.35, 0.9 + Math.random() * 0.2, true);
    }
  }
  #flicker() {
    const t = this.#t;
    const n = Math.sin(t * 13.1) + Math.sin(t * 7.3 + 2) + Math.sin(t * 31.7) * 0.5;
    const out = Math.sin(t * 0.9) + Math.sin(t * 0.37 + 1) > 1.15;
    return out ? 0.04 : n > 1.25 ? 0.15 : 0.85 + n * 0.06;
  }

  // ---- Eyes and hands ---------------------------------------------------------------------

  #camera(me: Player | undefined, dt: number) {
    const { stage, sound, floor } = this.o;
    const cam = stage.camera;
    const set = settings.get();
    const snap = this.o.session.snapshot!;
    const rig = this.#crew.get(this.o.session.me)?.rig;
    const v = Math.hypot(this.#vx, this.#vz);
    const moving = Math.min(1, v / 1.5) * (set.bob ? 1 : 0.15);
    const p = (rig?.phase ?? 0) * Math.PI * 2;
    const down = me?.state === 'down' && !this.#scare;
    const height = down ? 0.24 : EYE - this.#crouch * 0.66;
    this.#eye += (height - this.#eye) * Math.min(1, dt * (down ? 5 : 12));
    let x = this.#x;
    let z = this.#z;
    let y = this.#eye + Math.cos(p * 2) * 0.02 * moving + Math.sin(this.#t * 1.4) * 0.004;
    x += Math.cos(this.yaw) * Math.sin(p) * 0.014 * moving;
    z -= Math.sin(this.yaw) * Math.sin(p) * 0.014 * moving;
    let yaw = this.yaw;
    let pitch = this.pitch;
    const side = (this.#vx * Math.cos(yaw) - this.#vz * Math.sin(yaw)) * -0.006;
    this.#roll +=
      ((down ? 0.9 : side + Math.sin(p) * 0.0035 * moving) - this.#roll) * Math.min(1, dt * 7);

    if (me && me.hidden >= 0) {
      // From inside of the locker the eyes are at the slits.
      const s = floor.level.spots[me.hidden]!;
      const d = near(s, { x: s.front[0], z: s.front[1] }) || 1;
      x = s.x + ((s.front[0] - s.x) / d) * 0.3;
      z = s.z + ((s.front[1] - s.z) / d) * 0.3;
      const out = Math.atan2(-(s.front[0] - s.x), -(s.front[1] - s.z));
      yaw = this.yaw = out + Math.max(-0.7, Math.min(0.7, angle(this.yaw - out)));
      y = 1.56;
    }
    this.#seat += ((this.#seated ? 1 : 0) - this.#seat) * Math.min(1, dt * 7);
    if (this.#seat > 0.002) {
      const s = this.#seat * this.#seat * (3 - 2 * this.#seat);
      x += (this.#desk.x - x) * s;
      z += (this.#desk.z - z) * s;
      y += (1.36 - y) * s;
    }
    if (me?.state === 'dead') {
      const others = snap.players.filter((o) => o.state !== 'dead');
      const o = others[this.#lookAt % Math.max(1, others.length)];
      const a = o && this.#crew.get(o.id);
      if (a) {
        yaw = this.yaw;
        x = a.x + Math.sin(yaw) * 0.9;
        z = a.z + Math.cos(yaw) * 0.9;
        if (!sees(floor.level, a.x, a.z, x, z, this.#shut)) [x, z] = [a.x, a.z];
        y = 1.75;
      }
    }
    if (this.#scare) {
      const k = this.#scare.t;
      const shake = Math.max(0, 0.05 - k * 0.03);
      yaw += (Math.random() - 0.5) * shake;
      pitch = this.pitch = this.pitch * Math.max(0, 1 - dt * 14) + (Math.random() - 0.5) * shake;
    }
    const fov = set.fov + (this.#gait === 3 ? 4 : 0) - this.#seat * 12 - this.#fear * 3;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 6);
      cam.updateProjectionMatrix();
    }
    cam.position.set(x, Math.min(y, CEILING - 0.1), z);
    cam.rotation.set(pitch, yaw, this.#roll, 'YXZ');
    sound.listen(x, y, z, yaw);

    // The hand follows the eyes a moment later. This gives the torch weight.
    const k = 1 - Math.exp(-dt * 13);
    this.#lagYaw += angle(yaw - this.#lagYaw) * k;
    this.#lagPitch += (pitch - this.#lagPitch) * k;
    const dy = angle(yaw - this.#lagYaw);
    const dp = pitch - this.#lagPitch;
    const up = me?.state === 'up' && me.hidden < 0 && !this.#scare;
    const run = this.#gait === 3 ? 1 : 0;
    const away = Math.max(this.#seat, up ? 0 : 1);
    this.#hand.visible = away < 0.95;
    this.#hand.position.set(
      0.2 + dy * 0.16 + Math.sin(p) * 0.011 * moving,
      -0.215 - dp * 0.16 - Math.abs(Math.cos(p)) * 0.013 * moving - away * 0.4 - run * 0.03,
      -0.36 + run * 0.03,
    );
    this.#hand.rotation.set(0.1 - dp * 0.7 - run * 0.12, 0.085 - dy * 0.7 + run * 0.12, dy * 0.25);
    this.#pocket.position.set(
      -0.13 + dy * 0.1,
      -0.1 + Math.abs(Math.sin(p)) * 0.006 * moving,
      -0.3,
    );
    this.#pocket.rotation.set(-0.1, 0.2, 0.02);

    const b = snap.monsters[0];
    const close = b ? near(b, { x, z }) : 99;
    // Torches fail when it is near.
    const weak =
      close < 5 && Math.sin(this.#t * 47) + Math.sin(this.#t * 29) > 0.4 + close * 0.35 ? 0.25 : 1;
    const flash = this.#flash > 0 && me?.ability === 'flash' ? 1 + this.#flash * 7 : 1;
    const on = this.#torch && up && !this.#seated ? 1 : 0;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    stage.setTorch(
      0,
      x + c * 0.2 - s * 0.2,
      y - 0.17,
      z - s * 0.2 - c * 0.2,
      this.#lagYaw + 0.02,
      this.#lagPitch + 0.015,
      Math.max(on * weak, flash > 1 ? 1 : 0) * flash,
    );
  }

  // ---- The scare --------------------------------------------------------------------------

  #begin(kind: Monster['kind']) {
    const { sound } = this.o;
    const strong = settings.get().scares;
    this.#seated = false;
    this.#hold = 0;
    if (!strong) {
      sound.here('heart', 0.8);
      return;
    }
    this.#scare = { t: 0, kind };
    this.#ghost.object.visible = true;
    this.#ghost.motion.rage = 1;
    this.#ghost.motion.mouth = 1;
    sound.here('caught', strong === 2 ? 0.95 : 0.3, 1, true);
  }
  #scareStep(dt: number) {
    const s = this.#scare;
    const { stage } = this.o;
    if (!s) return;
    s.t += dt;
    const g = this.#ghost;
    const cam = stage.camera;
    // It comes from below into the face, then shakes.
    const lunge = Math.min(1, s.t / 0.16);
    const e = 1 - (1 - lunge) ** 3;
    const far = 1.5 - e * 0.68 + Math.sin(s.t * 60) * 0.012;
    const top = g.body.rest.head[1] + (s.kind === 'follower' ? -0.03 : -0.16);
    g.x = cam.position.x - Math.sin(cam.rotation.y) * far;
    g.z = cam.position.z - Math.cos(cam.rotation.y) * far;
    g.yaw = cam.rotation.y + Math.PI + Math.sin(s.t * 43) * 0.05;
    g.motion.rage = 1;
    g.motion.mouth = 0.7 + Math.sin(s.t * 38) * 0.3;
    g.update(dt);
    const m = g.object;
    m.position.set(g.x, cam.position.y - top + 0.03 - (1 - e) * 0.5, g.z);
    m.rotation.set(0, g.yaw, 0);
    stage.setTorch(
      0,
      cam.position.x + Math.cos(cam.rotation.y) * 0.1,
      cam.position.y - 0.2,
      cam.position.z - Math.sin(cam.rotation.y) * 0.1,
      cam.rotation.y,
      0.32,
      0.8 * (Math.sin(s.t * 50) > -0.5 ? 1 : 0.2),
    );
    stage.look.red.value = 0.12;
    stage.look.black.value = s.t > 1.15 ? 0 : 1;
    if (s.t > 1.5) {
      this.#scare = undefined;
      m.visible = false;
      this.#eye = 0.3;
    }
  }

  // ---- Telling the interface --------------------------------------------------------------

  #tell(snap: Snapshot, me: Player | undefined) {
    const { look } = this.o.stage;
    if (!this.#scare && snap.stage !== 'closing' && snap.stage !== 'gone')
      look.black.value += (1 - look.black.value) * 0.05;
    const sheet = this.o.input.down.has('Tab');
    hud.set({ sheet, seated: this.#seated, scare: Boolean(this.#scare) });
    if (this.#t - this.#told < 0.1) return;
    this.#told = this.#t;
    const a = me && ABILITIES.find((o) => o.id === me.ability);
    const old = hud.get().ability;
    const left = me && me.effect > snap.t ? Math.ceil(me.effect - snap.t) : 0;
    hud.set({
      snap,
      rules: snap.rules,
      stamina: Math.round(this.#stamina * 50) / 50,
      fear: Math.round(this.#fear * 20) / 20,
      cam: this.#cam,
      ability:
        a && (old?.charges !== me.charges || old.left !== left || old.id !== a.id)
          ? { id: a.id, charges: me.charges, left }
          : old,
    });
  }
  #stages(snap: Snapshot) {
    const { sound, stage } = this.o;
    if (snap.stage !== this.#stage) {
      this.#stage = snap.stage;
      if (snap.stage === 'closing') this.#loops.push(sound.loop('motor', 0.8));
    }
    if (snap.stage === 'closing') {
      const age = snap.t - snap.stageAt;
      stage.camera.position.y += Math.sin(this.#t * 71) * 0.003 * Math.min(1, age);
      stage.look.black.value = Math.max(0, Math.min(1, (3.1 - age) / 0.9));
    }
    if ((snap.stage === 'gone' || snap.stage === 'lost') && !this.#ended && !this.#scare) {
      this.#ended = true;
      stage.look.black.value = 0;
      hud.set({ snap });
      this.o.onEnd?.(snap);
    }
  }

  get place() {
    return { x: this.#x, z: this.#z };
  }
  /** Where the head of a friend is, for the voice. */
  placeOf(id: string) {
    const a = this.#crew.get(id);
    return a && { x: a.x, z: a.z };
  }

  dispose() {
    for (const l of this.#loops) l.stop(0.5);
    this.root.remove(this.o.stage.camera);
    this.root.removeFromParent();
    this.o.stage.camera.remove(this.#hand, this.#pocket);
    for (const a of this.#crew.values()) a.dispose();
    this.#monster.dispose();
    this.#ghost.dispose();
    this.cctv.dispose();
    this.#prints.dispose();
    this.#hand.geometry.dispose();
    for (const m of this.#pocket.children) if (m instanceof Mesh) m.geometry.dispose();
    for (let i = 0; i < TORCHES; i++) this.o.stage.setTorch(i, 0, -5, 0, 0, 0, 0);
  }
}

const angle = (a: number) => {
  const d = (a + Math.PI) % (2 * Math.PI);
  return d < 0 ? d + Math.PI : d - Math.PI;
};
const same = (a?: Prompt, b?: Prompt) =>
  a?.text === b?.text && a?.hold === b?.hold && a?.key === b?.key;
