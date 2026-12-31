import { collide, doorCells, RUN } from './body.ts';
import { CELL, COLS, cellAt, inside, type Level, makeLevel, ROWS, WALL } from './level.ts';
import { route, sees, soundWay } from './path.ts';
import { ABILITIES, type AbilityId, type Deeds } from './progress.ts';
import { type Rng, rng } from './rng.ts';
import { makeSheet, type Nature, type Rule, type Sheet, share, TRAITS } from './rules.ts';

export type Gait = 0 | 1 | 2 | 3;
export interface Pose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  /** Still, crouching, walking, running. */
  gait: Gait;
  torch: boolean;
}
export interface PlayerInfo {
  id: string;
  name: string;
  outfit: string;
  ability: AbilityId;
}
export interface Player extends PlayerInfo, Pose {
  state: 'up' | 'down' | 'dead';
  since: number;
  lives: number;
  charges: number;
  /** Until when the ability works. */
  effect: number;
  /** The locker the player hides in, or -1. */
  hidden: number;
  carries: number;
  /** The camera on the big screen, or -1. */
  watch: number;
  vote: number;
  safe: number;
  rules: number[];
  deeds: Deeds;
  /** Counts up when the host moved the player, so the client gives way. */
  moved: number;
}

export type MonsterKind = 'follower' | 'caller';
export type Mode = 'roam' | 'stalk' | 'lure' | 'search' | 'hunt' | 'leave';
export interface Monster {
  kind: MonsterKind;
  x: number;
  z: number;
  yaw: number;
  mode: Mode;
  speed: number;
  frozen: boolean;
  /** Everybody can see it until then, because of a flash. */
  lit: number;
}

export type Command =
  | ({ type: 'pose'; moved: number } & Pose)
  | { type: 'use'; what: 'door' | 'spot' | 'friend' | 'switch'; id: number | string }
  | { type: 'ability'; door?: number }
  | { type: 'watch'; cam: number }
  | { type: 'vote'; rule: number }
  | { type: 'voice'; loud: number };

export type GameEvent =
  | { type: 'sound'; name: string; x: number; z: number; loud: number; by?: string }
  | { type: 'scare'; player: string; kind: MonsterKind }
  | { type: 'call'; x: number; z: number; voiceOf: string; line: number }
  | { type: 'note'; text: string; to?: string };

export type Stage = 'broken' | 'ready' | 'vote' | 'wrong' | 'closing' | 'gone' | 'lost';
export interface Snapshot {
  t: number;
  stage: Stage;
  stageAt: number;
  players: Player[];
  monsters: Monster[];
  open: boolean[];
  jam: number[];
  fuses: { spot: number; taken: boolean }[];
  inserted: number;
  need: number;
  power: number;
  screens: boolean;
  rules: Rule[];
  lie: number;
  kind: MonsterKind;
}

/** How many fuses the lift needs. */
const fusesFor = (players: number) => (players > 2 ? 6 : 4);
const VOTE_TIME = 45;
/** Lives of somebody who plays without friends. */
const ALONE = 3;
const TORCH_REACH = 9;
export const WARNING = 1.4;

interface Mind {
  body: Monster;
  goal?: [number, number];
  path: [number, number][];
  plan: number;
  target?: string;
  last?: [number, number];
  unseen: number;
  timer: number;
  nerve: number;
  glare: number;
  used: number;
  call: number;
  wait: number;
  /** How often in a row it found no way. */
  lost: number;
}

/** The whole round. It runs in the browser of one friend, the others only see snapshots. */
export class World {
  readonly level: Level;
  readonly sheet: Sheet;
  readonly nature: Nature;
  readonly kind: MonsterKind;
  readonly players = new Map<string, Player>();
  readonly shut = new Uint8Array(COLS * ROWS);
  readonly #jammed = new Uint8Array(COLS * ROWS);
  readonly #cells: number[][];
  readonly #r: Rng;
  readonly #mind: Mind;
  #events: GameEvent[] = [];
  t = 0;
  stage: Stage = 'broken';
  stageAt = 0;
  open: boolean[];
  jam: number[];
  fuses: { spot: number; taken: boolean }[];
  inserted = 0;
  readonly need: number;
  power = 70;
  screens = true;
  /** Seconds in which the monster keeps away. */
  calm = 30;

  constructor(
    seed: number,
    crew: PlayerInfo[],
    hard = 0,
    fixed: { kind?: MonsterKind; nature?: Partial<Nature> } = {},
  ) {
    this.level = makeLevel(seed);
    const r = rng(seed ^ 0x51f3);
    this.need = fusesFor(crew.length);
    this.#r = r;
    this.kind = fixed.kind ?? r.pick(['follower', 'caller'] as const);
    this.nature = Object.fromEntries(TRAITS.map((t) => [t, r.chance(0.5)])) as Nature;
    if (this.kind === 'caller') this.nature.voice = true;
    Object.assign(this.nature, fixed.nature);
    this.sheet = makeSheet(r, this.nature);
    this.#cells = this.level.doors.map((d) => doorCells(this.level, d));
    this.open = this.level.doors.map(
      (d) => d.kind === 'lift' || r.chance(d.kind === 'double' ? 0.6 : 0.3),
    );
    this.jam = this.level.doors.map(() => 0);
    this.#doors();
    this.power -= hard * 8;

    // The fuses lie in different rooms and never next to the lift.
    const { start, spots, props } = this.level;
    const rooms = new Set<number>();
    this.fuses = r
      .shuffle(spots.filter((s) => s.kind === 'fuse'))
      .sort((a, b) => Number(near(a, start) < 11) - Number(near(b, start) < 11))
      .filter((s) => {
        const room = props[s.prop]!.room;
        return !rooms.has(room) && rooms.add(room);
      })
      .slice(0, this.need + 2)
      .map((s) => ({ spot: s.id, taken: false }));

    const hands = share(
      this.sheet.rules,
      crew.map((c) => c.id),
    );
    crew.forEach((c, i) => {
      this.players.set(c.id, {
        ...c,
        x: start.x + ((i % 2) - 0.5) * (crew.length > 1 ? 1 : 0),
        z: start.z + (i > 1 ? 0.6 : 0),
        yaw: 0,
        pitch: 0,
        gait: 0,
        torch: true,
        state: 'up',
        since: 0,
        lives: crew.length > 1 ? 99 : ALONE,
        charges: ABILITIES.find((a) => a.id === c.ability)?.charges ?? 0,
        effect: 0,
        hidden: -1,
        carries: 0,
        watch: -1,
        vote: -1,
        safe: 0,
        rules: hands[c.id]!,
        deeds: { escaped: false, fuses: 0, foundLie: false, revived: 0, seconds: 0 },
        moved: 0,
      });
    });
    const [x, z] = this.#place(start.x, start.z, 18, 60) ?? [10, 10];
    this.#mind = {
      body: { kind: this.kind, x, z, yaw: 0, mode: 'roam', speed: 0, frozen: false, lit: 0 },
      path: [],
      plan: 0,
      unseen: 0,
      timer: 0,
      nerve: 0,
      glare: 0,
      used: 0,
      call: 12,
      wait: 0,
      lost: 0,
    };
  }

  get monster() {
    return this.#mind.body;
  }
  /** Grows with the time and with every fuse. */
  get pressure() {
    return Math.min(1, this.t / 540 + (this.inserted / this.need) * 0.5);
  }
  get #up() {
    return [...this.players.values()].filter((p) => p.state === 'up');
  }

  drain() {
    const out = this.#events;
    this.#events = [];
    return out;
  }

  snapshot(): Snapshot {
    const over = this.stage === 'gone' || this.stage === 'lost' || this.stage === 'closing';
    return {
      t: this.t,
      stage: this.stage,
      stageAt: this.stageAt,
      players: [...this.players.values()],
      monsters: [this.#mind.body],
      open: this.open,
      jam: this.jam,
      fuses: this.fuses,
      inserted: this.inserted,
      need: this.need,
      power: this.power,
      screens: this.screens,
      rules: this.sheet.rules,
      lie: over ? this.sheet.lie : -1,
      kind: this.kind,
    };
  }

  /** Somebody left. The others must still be able to win. */
  remove(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    this.#drop(p);
    this.players.delete(id);
    const rest = [...this.players.values()];
    p.rules.forEach((rule, i) => {
      const to = rest[i % rest.length];
      if (to) to.rules = [...to.rules, rule].sort();
    });
    if (rest.length === 1) rest[0]!.lives = Math.min(rest[0]!.lives, ALONE);
    this.#say(`${p.name} is gone`);
  }

  /** What was carried lies in its old places again. */
  #drop(p: Player) {
    for (const f of this.fuses)
      if (f.taken && p.carries) {
        f.taken = false;
        p.carries--;
      }
  }

  act(id: string, c: Command) {
    const p = this.players.get(id);
    if (!p) return;
    if (c.type === 'watch') {
      // Who is out of the game may still help at the cameras.
      p.watch = c.cam;
      return;
    }
    if (p.state !== 'up') return;
    switch (c.type) {
      case 'pose': {
        if (c.moved !== p.moved || p.hidden >= 0) {
          p.yaw = c.yaw;
          p.pitch = c.pitch;
          return;
        }
        const { x, z } = p;
        Object.assign(p, { yaw: c.yaw, pitch: c.pitch, gait: c.gait, torch: c.torch });
        if (Number.isFinite(c.x) && Number.isFinite(c.z) && Math.hypot(c.x - x, c.z - z) < 1.6)
          [p.x, p.z] = collide(this.level, this.shut, c.x, c.z);
        else p.moved++;
        return;
      }
      case 'voice':
        this.#noise(p.x, p.z, Math.min(12, Math.max(0, c.loud || 0)), id);
        return;
      case 'vote':
        if (this.stage === 'vote' && this.inCabin(p)) p.vote = c.rule;
        return;
      case 'ability':
        this.#ability(p, c.door);
        return;
      case 'use':
        this.#use(p, c);
    }
  }

  #use(p: Player, c: Extract<Command, { type: 'use' }>) {
    if (c.what === 'door') {
      const d = this.level.doors[Number(c.id)];
      if (!d || d.kind === 'lift' || near(d, p) > 2.6 || this.jam[d.id]! > this.t) return;
      this.#swing(d.id, !this.open[d.id]);
      this.#noise(d.x, d.z, p.gait === 1 ? 3 : 7, p.id);
    } else if (c.what === 'friend') {
      const f = this.players.get(String(c.id));
      if (f?.state !== 'down' || near(f, p) > 2.2) return;
      f.state = 'up';
      f.safe = this.t + 6;
      f.moved++;
      p.deeds.revived++;
      this.#say(`${p.name} brought ${f.name} back`);
    } else if (c.what === 'switch') {
      const s = this.level.spots.find((o) => o.kind === 'screens')!;
      if (near({ x: s.front[0], z: s.front[1] }, p) > 3) return;
      this.screens = !this.screens;
      this.#sound('switch', s.x, s.z, 3);
    } else {
      const s = this.level.spots[Number(c.id)];
      if (!s || near({ x: s.front[0], z: s.front[1] }, p) > 1.8) return;
      if (s.kind === 'fuse') {
        const f = this.fuses.find((o) => o.spot === s.id && !o.taken);
        if (!f || p.carries >= 2) return;
        f.taken = true;
        p.carries++;
        p.deeds.fuses++;
        this.#sound('fuse', s.x, s.z, 3);
      } else if (s.kind === 'generator') {
        this.power = Math.min(100, this.power + 55);
        this.#sound('generator', s.x, s.z, 13);
        this.#noise(s.x, s.z, 13, p.id);
      } else if (s.kind === 'locker') {
        if (p.hidden === s.id) {
          p.hidden = -1;
          [p.x, p.z] = s.front;
          p.moved++;
        } else if (p.hidden < 0 && ![...this.players.values()].some((o) => o.hidden === s.id)) {
          p.hidden = s.id;
          p.x = s.x;
          p.z = s.z;
          p.gait = 0;
          p.torch = false;
          p.moved++;
        }
        this.#sound('locker', s.x, s.z, 3);
      } else if (s.kind === 'panel') {
        if (this.stage === 'broken' && p.carries) {
          this.inserted = Math.min(this.need, this.inserted + p.carries);
          p.carries = 0;
          this.#sound('insert', s.x, s.z, 14);
          this.#noise(s.x, s.z, 14, p.id);
          if (this.inserted >= this.need) this.#go('ready');
        } else if (this.stage === 'ready') {
          for (const o of this.players.values()) o.vote = -1;
          this.#go('vote');
          this.#sound('bell', s.x, s.z, 26);
          this.#noise(s.x, s.z, 26, p.id);
        }
      }
    }
  }

  #ability(p: Player, door?: number) {
    if (p.charges <= 0 || p.effect > this.t) return;
    const m = this.#mind.body;
    if (p.ability === 'flash') {
      p.effect = this.t + 1.2;
      this.#sound('flash', p.x, p.z, 4);
      const d = near(m, p);
      if (d < 12 && facing(p, m.x, m.z) > 0.55 && sees(this.level, p.x, p.z, m.x, m.z, this.shut)) {
        m.lit = this.t + 1.2;
        this.#mind.wait = Math.max(this.#mind.wait, 1.6);
      }
    } else if (p.ability === 'wedge') {
      const d = this.level.doors[door ?? -1];
      if (!d || d.kind === 'lift' || near(d, p) > 2.6 || this.open[d.id]) return;
      this.jam[d.id] = this.t + 20;
      this.#doors();
      this.#sound('wedge', d.x, d.z, 4);
    } else if (p.ability === 'pocket' || p.ability === 'quiet') p.effect = this.t + 8;
    else return;
    p.charges--;
  }

  inCabin(p: { x: number; z: number }) {
    const room = this.level.rooms[this.level.cells[cellAt(p.x, p.z)]!];
    return room?.kind === 'cabin';
  }

  step(dt: number) {
    if (this.stage === 'gone' || this.stage === 'lost') return;
    this.t += dt;
    this.calm = Math.max(0, this.calm - dt);
    if (this.screens) this.power = Math.max(0, this.power - dt * 0.55);
    if (this.jam.some((j) => j > 0 && j <= this.t)) {
      this.jam = this.jam.map((j) => (j <= this.t ? 0 : j));
      this.#doors();
    }
    for (const p of this.players.values()) this.#player(p, dt);
    this.#think(dt);
    this.#lift();
    const alive = [...this.players.values()].filter((p) => p.state !== 'dead');
    const helpless = this.players.size > 1 && alive.every((p) => p.state === 'down');
    if ((!alive.length || helpless) && this.stage !== 'closing') this.#go('lost');
  }

  #player(p: Player, dt: number) {
    if (p.state === 'dead') return;
    p.deeds.seconds += dt;
    if (p.state === 'down') {
      if (this.players.size === 1 && this.t - p.since > 5) {
        // Alone nobody can help: you wake up in a bed somewhere else.
        const beds = this.level.props.filter((b) => b.kind === 'bed' && near(b, p) > 8);
        const at = this.#place((beds[0] ?? p).x, (beds[0] ?? p).z, 0, 4) ?? [p.x, p.z];
        [p.x, p.z] = at;
        p.state = 'up';
        p.safe = this.t + 8;
        p.moved++;
      } else if (this.players.size > 1 && this.t - p.since > 50) p.state = 'dead';
      return;
    }
    if (p.gait === 3 && !(p.ability === 'quiet' && p.effect > this.t))
      this.#noise(p.x, p.z, 10, p.id);
    else if (p.gait === 2) this.#noise(p.x, p.z, 2.5, p.id);
  }

  #lift() {
    const age = this.t - this.stageAt;
    if (this.stage === 'vote') {
      const here = this.#up.filter((p) => this.inCabin(p));
      const outside = this.#up.length - here.length;
      const voted = here.filter((p) => p.vote >= 0);
      const alone = this.players.size === 1;
      if (
        (voted.length && voted.length === here.length && !outside) ||
        (age > VOTE_TIME && !alone && here.length)
      ) {
        const count = this.sheet.rules.map((_, i) => voted.filter((p) => p.vote === i).length);
        const choice = count.indexOf(Math.max(...count));
        const right = voted.length > 0 && choice === this.sheet.lie;
        for (const p of here) p.deeds.foundLie = right;
        if (right) this.#close();
        else {
          this.#go('wrong');
          this.#sound('wrong', this.level.start.x, this.level.start.z, 30);
          this.calm = 0;
        }
      }
    } else if (this.stage === 'wrong' && age > 16) this.#close();
    else if (this.stage === 'closing' && age > 3.2) {
      for (const p of this.#up) p.deeds.escaped = this.inCabin(p);
      this.#go([...this.players.values()].some((p) => p.deeds.escaped) ? 'gone' : 'lost');
    }
  }

  #close() {
    const d = this.level.doors.find((o) => o.kind === 'lift')!;
    this.#swing(d.id, false);
    this.#go('closing');
  }

  #go(stage: Stage) {
    this.stage = stage;
    this.stageAt = this.t;
  }

  // ---- The monster -------------------------------------------------------------------------

  #think(dt: number) {
    const m = this.#mind;
    const b = m.body;
    m.plan -= dt;
    m.timer -= dt;
    m.wait = Math.max(0, m.wait - dt);
    b.frozen = this.nature.camera && this.#watched();
    this.#voice(dt);
    if (this.stage === 'closing') return;

    const seen = this.#look();
    this.#torches(dt);
    const target = m.target ? this.players.get(m.target) : undefined;
    const speed = {
      roam: 1.1,
      stalk: 2.3,
      lure: 0,
      search: 2.2,
      hunt: 3.45 + this.pressure * 0.35,
      leave: 3,
    }[b.mode];

    if (this.stage === 'wrong' && b.mode !== 'hunt') {
      const prey = this.#up.sort((a, c) => near(a, b) - near(c, b))[0];
      if (prey) this.#hunt(prey);
    }
    switch (b.mode) {
      case 'roam':
        if (seen && !this.calm)
          this.kind === 'caller' ? this.#hunt(seen) : this.#mode('stalk', seen);
        else if (!m.goal || (!m.path.length && m.timer <= 0)) this.#wander();
        break;
      case 'lure':
        if (seen && near(seen, b) < 4.2) this.#hunt(seen);
        else if (m.timer <= 0) this.#wander();
        break;
      case 'stalk':
        if (target?.state !== 'up' || target.hidden >= 0) this.#search(m.last);
        else {
          m.nerve += dt * (0.6 + this.pressure);
          if (seen === target) m.last = [target.x, target.z];
          m.goal = near(target, b) > 2.7 ? [target.x, target.z] : undefined;
          if (m.nerve > 13 || near(target, b) < 1.1) this.#hunt(target);
        }
        break;
      case 'hunt':
        if (target?.state !== 'up') this.#leave(8);
        else if (target.hidden >= 0) {
          // It saw the locker door move.
          if (m.unseen < 1.2 || this.nature.lockers)
            m.goal = [...this.level.spots[target.hidden]!.front];
          else this.#search(m.last);
          if (near(target, b) < 1.25 && (m.unseen < 1.2 || this.nature.lockers))
            this.#catch(target);
          m.unseen += dt * 0.4;
          if (m.unseen > 6) this.#search(m.last);
        } else {
          if (sees(this.level, b.x, b.z, target.x, target.z, this.shut)) {
            m.unseen = 0;
            m.last = [target.x, target.z];
          } else m.unseen += dt;
          m.goal = m.unseen < 1.5 ? [target.x, target.z] : m.last;
          if (near(target, b) < 0.85 && !m.wait) this.#catch(target);
          else if (m.unseen > 5 || (m.timer <= 0 && this.stage !== 'wrong')) this.#search(m.last);
        }
        break;
      case 'search':
        if (seen && !this.calm) this.#hunt(seen);
        else if (!m.path.length && m.plan < 0.1) {
          if (this.nature.lockers)
            for (const p of this.#up) if (p.hidden >= 0 && near(p, b) < 2.4) return this.#catch(p);
          if (m.timer <= 0) this.#wander();
        }
        break;
      case 'leave':
        if (m.timer <= 0) this.#wander();
        else if (!m.path.length && !m.goal) this.#away();
    }
    this.#walk(b.frozen || m.wait > 0 ? 0 : speed, dt);
  }

  #mode(mode: Mode, target?: Player) {
    const m = this.#mind;
    m.body.mode = mode;
    m.target = target?.id;
    m.plan = 0;
    m.nerve = 0;
    m.unseen = 0;
    if (target) m.last = [target.x, target.z];
  }
  #hunt(p: Player) {
    if (this.#mind.body.mode !== 'hunt') {
      // Nobody can see it, so it screams first and gives a moment to run.
      this.#sound('hunt', this.monster.x, this.monster.z, 18);
      this.#mind.wait = this.stage === 'wrong' ? 0.5 : WARNING;
    }
    this.#mode('hunt', p);
    this.#mind.timer = 17;
  }
  #search(at?: [number, number]) {
    if (!at) return this.#wander();
    this.#mode('search');
    this.#mind.goal = [...at];
    this.#mind.timer = 7 + this.#r() * 4;
  }
  #leave(seconds: number) {
    this.#mode('leave');
    this.#mind.timer = seconds;
    this.#mind.goal = undefined;
    this.#mind.path = [];
  }
  #away() {
    const b = this.monster;
    const p = this.#up.sort((a, c) => near(a, b) - near(c, b))[0];
    this.#mind.goal = p ? this.#place(p.x, p.z, 13, 40) : undefined;
  }

  /** Where to next? The longer the round, the closer to somebody. */
  #wander() {
    const m = this.#mind;
    this.#mode('roam');
    const prey = this.#up.length ? this.#r.pick(this.#up) : undefined;
    if (this.kind === 'caller' && prey && !this.calm && this.#r.chance(0.6)) {
      const at = this.#place(prey.x, prey.z, 5, 13);
      if (
        at &&
        !this.#up.some((p) => sees(this.level, p.x, p.z, at[0], at[1], this.shut)) &&
        near(m.body, { x: at[0], z: at[1] }) < 3
      ) {
        m.body.mode = 'lure';
        m.timer = 16;
        return;
      }
      m.goal = at;
    } else if (prey) {
      const far = this.calm ? 14 : 4 + (1 - this.pressure) * 9;
      m.goal = this.#place(prey.x, prey.z, far, far + 9);
    }
    m.timer = 2 + this.#r() * 5;
    m.plan = 0;
  }

  /** The best player it can see now. */
  #look() {
    const b = this.monster;
    let best: Player | undefined;
    let near2 = Number.POSITIVE_INFINITY;
    for (const p of this.#up) {
      if (p.hidden >= 0 || p.safe > this.t) continue;
      const d = near(p, b);
      const reach = p.torch ? (this.nature.light ? 11 : 17) : p.gait === 1 ? 4 : 8;
      if (d > reach || (d > 2 && facing(b, p.x, p.z) < 0.1)) continue;
      if (d < near2 && sees(this.level, b.x, b.z, p.x, p.z, this.shut)) {
        near2 = d;
        best = p;
      }
    }
    return best;
  }

  #torches(dt: number) {
    if (!this.nature.light || this.stage === 'wrong') return;
    const m = this.#mind;
    const b = m.body;
    const hit = this.#up.some(
      (p) =>
        p.torch &&
        p.hidden < 0 &&
        near(p, b) < TORCH_REACH &&
        facing(p, b.x, b.z) > 0.93 &&
        sees(this.level, p.x, p.z, b.x, b.z, this.shut),
    );
    m.glare = hit ? m.glare + dt : Math.max(0, m.glare - dt * 2);
    // It gets used to the light, so this works less and less.
    if (m.glare > 0.35 + m.used * 0.45 && b.mode !== 'leave') {
      m.used++;
      m.glare = 0;
      this.#sound('hiss', b.x, b.z, 9);
      this.#leave(6);
    }
  }

  /** Is it on the big screen of somebody? */
  #watched() {
    if (!this.screens || this.power <= 0) return false;
    const b = this.monster;
    for (const p of this.players.values()) {
      const c = p.watch >= 0 ? this.level.cameras[p.watch] : undefined;
      if (c && inView(c, b.x, b.z) && sees(this.level, c.x, c.z, b.x, b.z, this.shut)) return true;
    }
    return false;
  }

  #voice(dt: number) {
    const m = this.#mind;
    if (!this.nature.voice || this.calm > 5 || !['roam', 'lure', 'search'].includes(m.body.mode))
      return;
    m.call -= dt * (m.body.mode === 'lure' ? 3 : 1);
    if (m.call > 0) return;
    const ears = this.#up.map((p) => near(p, m.body)).filter((d) => d < 18);
    m.call = 14 + this.#r() * 14;
    if (!ears.length) return;
    const all = [...this.players.keys()];
    this.#events.push({
      type: 'call',
      x: m.body.x,
      z: m.body.z,
      voiceOf: this.#r.pick(all),
      line: this.#r.int(0, 5),
    });
  }

  #catch(p: Player) {
    if (p.safe > this.t) return;
    p.state = 'down';
    p.since = this.t;
    p.lives--;
    p.hidden = -1;
    p.watch = -1;
    p.gait = 0;
    p.moved++;
    this.#events.push({ type: 'scare', player: p.id, kind: this.kind });
    this.#sound('caught', p.x, p.z, 22);
    this.#drop(p);
    if (p.lives <= 0) p.state = 'dead';
    this.calm = 22 - this.pressure * 10;
    this.#leave(12);
  }

  #walk(speed: number, dt: number) {
    const m = this.#mind;
    const b = m.body;
    if (m.goal && m.plan <= 0) {
      m.plan = b.mode === 'hunt' ? 0.25 : 0.6;
      const blocked = this.nature.doors ? this.#jammed : this.shut;
      const path = route(this.level, b.x, b.z, m.goal[0], m.goal[1], blocked, this.shut);
      m.path = path ?? [];
      m.lost = path ? 0 : m.lost + 1;
      if (m.lost > 3) this.#slip();
      if (!path) {
        m.goal = undefined;
        if (b.mode === 'hunt' || b.mode === 'stalk') this.#search([b.x, b.z]);
      }
    }
    if (!m.goal && b.mode !== 'leave') m.path = [];
    const next = m.path[0];
    let step = 0;
    if (next && speed) {
      const dx = next[0] - b.x;
      const dz = next[1] - b.z;
      const d = Math.hypot(dx, dz);
      step = Math.min(d, speed * dt);
      if (d < 0.08) m.path.shift();
      else {
        const nx = b.x + (dx / d) * step;
        const nz = b.z + (dz / d) * step;
        const cell = cellAt(b.x + (dx / d) * 0.6, b.z + (dz / d) * 0.6);
        if (this.shut[cell]) {
          const door = this.#cells.findIndex((c) => c.includes(cell));
          if (
            door >= 0 &&
            this.nature.doors &&
            this.jam[door]! <= this.t &&
            this.level.doors[door]!.kind !== 'lift'
          ) {
            this.#swing(door, true);
            m.wait = 0.55;
          } else m.goal = undefined;
          step = 0;
        } else {
          b.x = nx;
          b.z = nz;
          b.yaw = turn(b.yaw, Math.atan2(-dx, -dz), dt * 7);
        }
      }
      if (!m.path.length) {
        m.goal = undefined;
        if (b.mode === 'roam') m.timer = 1.5 + this.#r() * 4;
      }
    } else if ((b.mode === 'stalk' || b.mode === 'lure') && m.last) {
      b.yaw = turn(b.yaw, Math.atan2(-(m.last[0] - b.x), -(m.last[1] - b.z)), dt * 4);
    }
    b.speed = b.speed + (step / dt - b.speed) * Math.min(1, dt * 10);
  }

  /** Shut in a room it slips away, but only where nobody could see it happen. */
  #slip() {
    const m = this.#mind;
    const b = m.body;
    const hidden = (x: number, z: number) =>
      this.#up.every((p) => near(p, { x, z }) > 9 && !sees(this.level, p.x, p.z, x, z, this.shut));
    if (this.#watched() || !hidden(b.x, b.z)) return;
    for (let k = 0; k < 12; k++) {
      const at = this.#place(b.x, b.z, 6, 60);
      if (!at || !hidden(...at) || this.level.cells[cellAt(...at)] !== 0) continue;
      [b.x, b.z] = at;
      m.lost = 0;
      m.path = [];
      m.goal = undefined;
      return;
    }
  }

  // ---- Small helpers -----------------------------------------------------------------------

  /** A noise that the monster may hear. `loud` is how far it reaches in metres. */
  #noise(x: number, z: number, loud: number, _by: string) {
    const m = this.#mind;
    const b = m.body;
    if (!this.nature.hearing || this.calm > 0 || loud < 1) return;
    if (!['roam', 'search', 'lure'].includes(b.mode) || Math.hypot(x - b.x, z - b.z) > loud) return;
    if (m.goal && b.mode === 'search' && Math.hypot(x - m.goal[0], z - m.goal[1]) < 1.5) return;
    if (soundWay(this.level, x, z, b.x, b.z, this.shut) <= loud * 1.35) this.#search([x, z]);
  }
  #sound(name: string, x: number, z: number, loud: number) {
    this.#events.push({ type: 'sound', name, x, z, loud });
  }
  #say(text: string) {
    this.#events.push({ type: 'note', text });
  }
  #swing(id: number, open: boolean) {
    if (this.open[id] === open) return;
    if (!open && this.#standing(id)) return;
    this.open[id] = open;
    this.#doors();
    const d = this.level.doors[id]!;
    this.#sound(d.kind === 'lift' ? 'lift-door' : open ? 'door-open' : 'door-close', d.x, d.z, 9);
  }
  #standing(id: number) {
    const cells = this.#cells[id]!;
    return [...this.players.values(), this.monster].some((p) => cells.includes(cellAt(p.x, p.z)));
  }
  #doors() {
    this.shut.fill(0);
    this.#jammed.fill(0);
    this.#cells.forEach((cells, i) => {
      if (this.open[i]) return;
      for (const c of cells) {
        this.shut[c] = 1;
        if (this.jam[i]! > this.t) this.#jammed[c] = 1;
      }
    });
  }
  /** A free place between two distances from a point. Never inside the lift. */
  #place(x: number, z: number, min: number, max: number): [number, number] | undefined {
    for (let k = 0; k < 300; k++) {
      const c = this.#r.int(0, COLS * ROWS - 1);
      const px = ((c % COLS) + 0.5) * CELL;
      const pz = (Math.floor(c / COLS) + 0.5) * CELL;
      const d = Math.hypot(px - x, pz - z);
      if (d < min || d > max || this.level.blocked[c] || this.level.cells[c] === WALL) continue;
      if (this.level.rooms[this.level.cells[c]!]!.kind !== 'cabin') return [px, pz];
    }
    return undefined;
  }
}

export const near = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);
/** 1 when it looks straight at the point, -1 when it looks away. */
export function facing(a: { x: number; z: number; yaw: number }, x: number, z: number) {
  const d = Math.hypot(x - a.x, z - a.z) || 1;
  return (-Math.sin(a.yaw) * (x - a.x) - Math.cos(a.yaw) * (z - a.z)) / d;
}
export function inView(
  c: { x: number; z: number; yaw: number; fov: number },
  x: number,
  z: number,
) {
  // Vertical field of view of a 4:3 picture, seen from above.
  const half = Math.atan(Math.tan((c.fov * Math.PI) / 360) * (4 / 3));
  return Math.hypot(x - c.x, z - c.z) < 26 && facing(c, x, z) > Math.cos(half);
}
function turn(from: number, to: number, most: number) {
  let d = (to - from) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return from + Math.max(-most, Math.min(most, d));
}

export { inside, RUN };
