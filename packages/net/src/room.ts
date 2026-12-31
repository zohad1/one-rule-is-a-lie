import type { Command, GameEvent, PlayerInfo } from '@lie/sim';
import { OrderIn, OrderOut } from './order.ts';
import { type Handshake, type Kind, Peer } from './peer.ts';
import type { Signal } from './signal.ts';
import type { FactsChange, Motion } from './wire.ts';

export const VERSION = 1;
export const MOST = 4;
/** Letters that nobody mixes up when a friend reads them aloud. */
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
export const newCode = (random: () => number = Math.random) =>
  Array.from({ length: 5 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('');
export const cleanCode = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 5);

export interface Member extends PlayerInfo {
  /** Loaded the floor and waits for the doors to open. */
  loaded: boolean;
  /** The microphone is on. */
  mic: boolean;
  /** Lends its recorded voice to the monster. */
  lends: boolean;
}
export interface RoomState {
  host: string;
  crew: Member[];
  hard: number;
  playing: boolean;
}
export interface Start {
  seed: number;
  hard: number;
  crew: PlayerInfo[];
}
export type Way = 'direct' | 'relay';

/** What the friends say to each other on the sure lane. */
export type Sure =
  | { k: 'state'; state: RoomState }
  | { k: 'me'; part: Partial<Omit<Member, 'id'>> }
  | { k: 'start'; start: Start }
  | { k: 'facts'; change: FactsChange }
  | { k: 'events'; events: GameEvent[] }
  | { k: 'command'; command: Command }
  | { k: 'voice'; line: number; type: string; data: string };
type Fast = { k: 'motion'; motion: Motion } | { k: 'pose'; pose: Command };

type Body =
  | { t: 'hello'; info: Member; version: number }
  | { t: 'welcome'; state: RoomState }
  | { t: 'no'; reason: string }
  | { t: 'bye' }
  | { t: 'peer'; h: Handshake }
  | { t: 'data'; kind: Kind; text: string };
type Envelope = { from: string; to: string } & Body;

/** What goes over a lane: a message, or a sign of life that says how much was sent. */
type Packet = { n: number; m: unknown } | { f: Fast } | { alive: number } | { again: number };

interface Friend {
  id: string;
  peer?: Peer;
  out: OrderOut;
  in: OrderIn;
  /** For how many milliseconds nothing came. */
  silent: number;
  relayed: number;
  stream?: MediaStream;
}

export interface RoomOptions {
  signal: Signal;
  me: PlayerInfo;
  hosting: boolean;
  ice?: RTCIceServer[];
  /** Off in tests that run without a browser. */
  direct?: boolean;
  /** How long a friend may be silent, in milliseconds. */
  patience?: number;
}

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];

/**
 * Up to four friends who know the same code. One of them is the host and runs the round.
 * Everybody starts over the meeting point and moves to a direct connection when there is one.
 */
export class Room {
  readonly me: string;
  readonly hosting: boolean;
  state: RoomState;
  onState: (s: RoomState) => void = () => {};
  onStart: (s: Start) => void = () => {};
  onMotion: (m: Motion) => void = () => {};
  onFacts: (c: FactsChange) => void = () => {};
  onEvents: (e: GameEvent[]) => void = () => {};
  onCommand: (id: string, c: Command) => void = () => {};
  onVoice: (id: string, line: number, type: string, data: string) => void = () => {};
  onStream: (id: string, stream: MediaStream | undefined) => void = () => {};
  onLeft: (id: string) => void = () => {};
  /** The room is gone for this player. */
  onGone: (reason: string) => void = () => {};
  readonly #o: RoomOptions;
  readonly #friends = new Map<string, Friend>();
  readonly #clock: ReturnType<typeof setInterval>;
  #track: MediaStreamTrack | null = null;
  #beaten = performance.now();
  #closed = false;
  #joined?: { ok(): void; no(e: Error): void };

  constructor(o: RoomOptions) {
    this.#o = o;
    this.me = o.me.id;
    this.hosting = o.hosting;
    const self: Member = { ...o.me, loaded: false, mic: false, lends: false };
    this.state = { host: o.hosting ? this.me : '', crew: [self], hard: 0, playing: false };
    o.signal.onData = (d) => this.#hear(d as Envelope);
    this.#clock = setInterval(() => this.#beat(), 1000);
  }

  /** Waits for the meeting point, and as a guest also for the host. */
  async open() {
    await this.#o.signal.ready;
    if (this.hosting) return;
    const info = this.state.crew[0]!;
    const hello = () => this.#post('*', { t: 'hello', info, version: VERSION });
    const again = setInterval(hello, 1500);
    try {
      await new Promise<void>((ok, no) => {
        this.#joined = { ok, no };
        hello();
        setTimeout(() => no(new Error('Nobody waits under this code.')), 9000);
      });
    } catch (e) {
      this.close();
      throw e;
    } finally {
      clearInterval(again);
      this.#joined = undefined;
    }
  }

  way(id: string): Way {
    return this.#friends.get(id)?.peer?.open ? 'direct' : 'relay';
  }
  member(id: string) {
    return this.state.crew.find((m) => m.id === id);
  }

  // ---- What the game calls ----------------------------------------------------------------

  /** Changes something about this player. */
  set(part: Partial<Omit<Member, 'id'>>) {
    if (this.hosting) this.#change(this.me, part);
    else {
      Object.assign(this.member(this.me) ?? {}, part);
      this.onState(this.state);
      this.tell(this.state.host, { k: 'me', part });
    }
  }
  /** Only the host changes the room. */
  setRoom(part: Partial<Pick<RoomState, 'hard' | 'playing'>>) {
    Object.assign(this.state, part);
    this.#shout();
  }
  start(start: Start) {
    for (const m of this.state.crew) m.loaded = false;
    this.setRoom({ playing: true });
    this.tellAll({ k: 'start', start });
  }
  tell(id: string, m: Sure) {
    const f = this.#friends.get(id);
    if (f) this.#push(f, 'sure', f.out.wrap(m));
  }
  tellAll(m: Sure) {
    for (const id of this.#friends.keys()) this.tell(id, m);
  }
  /** Positions. Over the meeting point they go out less often. */
  motion(m: Motion) {
    for (const f of this.#friends.values()) this.#fast(f, { k: 'motion', motion: m });
  }
  pose(pose: Command) {
    const f = this.#friends.get(this.state.host);
    if (f) this.#fast(f, { k: 'pose', pose });
  }
  voice(track: MediaStreamTrack | null) {
    this.#track = track;
    for (const f of this.#friends.values()) f.peer?.voice(track);
  }
  streamOf(id: string) {
    return this.#friends.get(id)?.stream;
  }

  close(reason?: string) {
    if (this.#closed) return;
    this.#closed = true;
    clearInterval(this.#clock);
    this.#post('*', { t: 'bye' });
    for (const f of this.#friends.values()) f.peer?.close();
    this.#friends.clear();
    // The last word needs a moment to leave.
    setTimeout(() => this.#o.signal.close(), 300);
    if (reason) this.onGone(reason);
  }

  // ---- Lanes ------------------------------------------------------------------------------

  #post(to: string, body: Body) {
    this.#o.signal.send({ from: this.me, to, ...body });
  }
  #push(f: Friend, kind: Kind, p: Packet) {
    const text = JSON.stringify(p);
    if (f.peer?.open) {
      try {
        f.peer.send(kind, text);
        return;
      } catch {
        // It closed in this moment. The meeting point still works.
      }
    }
    this.#post(f.id, { t: 'data', kind, text });
  }
  #fast(f: Friend, m: Fast) {
    if (!f.peer?.open) {
      const now = performance.now();
      if (now - f.relayed < 115) return;
      f.relayed = now;
    }
    this.#push(f, 'fast', { f: m });
  }

  #friend(id: string): Friend {
    const old = this.#friends.get(id);
    if (old) return old;
    const f: Friend = {
      id,
      out: new OrderOut(),
      in: new OrderIn(),
      silent: 0,
      relayed: 0,
    };
    this.#friends.set(id, f);
    if (this.#o.direct !== false) this.#connect(f);
    return f;
  }
  #connect(f: Friend) {
    f.peer = new Peer({
      offers: this.me < f.id,
      ice: this.#o.ice ?? ICE,
      send: (h) => this.#post(f.id, { t: 'peer', h } as never),
      onData: (_, text) => this.#read(f, text),
      onTrack: (s) => {
        f.stream = s;
        this.onStream(f.id, s);
      },
      onOpen: () => this.onState(this.state),
    });
    f.peer.voice(this.#track);
  }
  #drop(id: string) {
    const f = this.#friends.get(id);
    if (!f) return;
    f.peer?.close();
    this.#friends.delete(id);
    this.onStream(id, undefined);
    this.onLeft(id);
  }

  // ---- What comes in ----------------------------------------------------------------------

  #hear(e: Envelope) {
    if (this.#closed || e.from === this.me || (e.to !== this.me && e.to !== '*')) return;
    switch (e.t) {
      case 'hello':
        if (this.hosting) this.#welcome(e.from, e.info, e.version);
        return;
      case 'welcome':
        if (this.hosting) return;
        this.#friend(e.from);
        this.#take(e.state);
        this.#joined?.ok();
        return;
      case 'no':
        this.#joined?.no(new Error(e.reason));
        return;
      case 'bye':
        if (e.from === this.state.host) this.close('The host left the building.');
        else this.#leave(e.from);
        return;
    }
    const known = this.#friends.get(e.from);
    // A guest may knock before the host has told us about it.
    if (!known && (this.hosting || !this.state.host)) return;
    const f = known ?? this.#friend(e.from);
    if (e.t === 'peer') f.peer?.handle(e.h);
    else this.#read(f, e.text);
  }
  #welcome(id: string, info: Member, version: number) {
    if (!this.#friends.has(id)) {
      const no = (reason: string) => this.#post(id, { t: 'no', reason });
      if (version !== VERSION) return no('Your page is from another version. Reload it.');
      if (this.state.crew.length >= MOST) return no('This lift is full.');
      const { name, outfit, ability } = info;
      this.state.crew.push({
        id,
        name: String(name).slice(0, 14),
        outfit: String(outfit),
        ability,
        loaded: false,
        mic: false,
        lends: false,
      });
      this.#friend(id);
    }
    this.#post(id, { t: 'welcome', state: this.state });
    this.#shout();
  }
  #leave(id: string) {
    this.#drop(id);
    if (!this.hosting) return;
    this.state.crew = this.state.crew.filter((m) => m.id !== id);
    this.#shout();
  }
  #read(f: Friend, text: string) {
    let p: Packet;
    try {
      p = JSON.parse(text) as Packet;
    } catch {
      return;
    }
    f.silent = 0;
    if ('f' in p) {
      if (p.f.k === 'motion') {
        if (f.id === this.state.host) this.onMotion(p.f.motion);
      } else if (this.hosting) this.onCommand(f.id, p.f.pose);
    } else if ('alive' in p) {
      const n = f.in.missing(p.alive);
      if (n) this.#push(f, 'sure', { again: n });
    } else if ('again' in p) for (const o of f.out.from(p.again)) this.#push(f, 'sure', o);
    else for (const m of f.in.take(p)) this.#sure(f, m as Sure);
  }
  #sure(f: Friend, m: Sure) {
    if (m.k === 'voice') {
      this.onVoice(f.id, m.line, m.type, m.data);
      return;
    }
    if (this.hosting) {
      if (m.k === 'me') this.#change(f.id, m.part);
      else if (m.k === 'command') this.onCommand(f.id, m.command);
      return;
    }
    if (f.id !== this.state.host) return;
    if (m.k === 'state') this.#take(m.state);
    else if (m.k === 'start') this.onStart(m.start);
    else if (m.k === 'facts') this.onFacts(m.change);
    else if (m.k === 'events') this.onEvents(m.events);
  }

  // ---- The state of the room --------------------------------------------------------------

  #change(id: string, part: Partial<Member>) {
    const m = this.member(id);
    if (!m) return;
    const { name, outfit, ability, loaded, mic, lends } = part;
    if (typeof name === 'string') m.name = name.slice(0, 14);
    if (typeof outfit === 'string') m.outfit = outfit;
    if (typeof ability === 'string') m.ability = ability;
    if (typeof loaded === 'boolean') m.loaded = loaded;
    if (typeof mic === 'boolean') m.mic = mic;
    if (typeof lends === 'boolean') m.lends = lends;
    this.#shout();
  }
  #shout() {
    this.tellAll({ k: 'state', state: this.state });
    this.onState(this.state);
  }
  #take(state: RoomState) {
    this.state = state;
    // The guests also connect to each other, for their voices.
    for (const m of state.crew) if (m.id !== this.me) this.#friend(m.id);
    for (const id of [...this.#friends.keys()]) if (!this.member(id)) this.#drop(id);
    this.onState(state);
  }

  #beat() {
    // While this page was frozen it could not hear anybody. That is not the fault of the friends.
    const now = performance.now();
    const awake = Math.min(now - this.#beaten, 1000);
    this.#beaten = now;
    for (const f of [...this.#friends.values()]) {
      this.#push(f, 'sure', { alive: f.out.last });
      f.silent += awake;
      if (f.silent < (this.#o.patience ?? 30_000)) continue;
      if (f.id === this.state.host) return this.close('The connection to the host is lost.');
      if (this.hosting) this.#leave(f.id);
    }
  }
}
