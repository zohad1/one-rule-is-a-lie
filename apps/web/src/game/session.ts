import { type FactsChange, FactsOut, type Motion, motionOf, type Room, SnapshotIn } from '@lie/net';
import { type Command, type GameEvent, type PlayerInfo, type Snapshot, World } from '@lie/sim';

/** Where the round comes from: this browser, or the browser of a friend. */
export interface Session {
  readonly me: string;
  readonly snapshot: Snapshot | undefined;
  send(c: Command): void;
  /** Called every frame. */
  tick(dt: number): void;
  drain(): GameEvent[];
}

const STEP = 1 / 30;

/** Runs the rules of the round in this browser. */
export class HostSession implements Session {
  readonly me: string;
  readonly world: World;
  snapshot: Snapshot;
  /** Called after every step, so the network can pass it on. */
  onStep?: (snapshot: Snapshot, events: GameEvent[]) => void;
  #rest = 0;
  #events: GameEvent[] = [];

  constructor(seed: number, crew: PlayerInfo[], me: string, hard = 0, fixed = {}) {
    this.me = me;
    this.world = new World(seed, crew, hard, fixed);
    this.snapshot = this.world.snapshot();
  }
  send(c: Command) {
    this.world.act(this.me, c);
  }
  /** A command from a friend. */
  from(id: string, c: Command) {
    this.world.act(id, c);
  }
  tick(dt: number) {
    this.#rest += Math.min(dt, 0.25);
    if (this.#rest < STEP) return;
    while (this.#rest >= STEP) {
      this.#rest -= STEP;
      this.world.step(STEP);
    }
    this.snapshot = this.world.snapshot();
    const events = this.world.drain();
    this.#events.push(...events);
    this.onStep?.(this.snapshot, events);
  }
  drain() {
    const out = this.#events;
    this.#events = [];
    return out;
  }
}

/** Sends the round of the host to everybody in the room. */
export function share(session: HostSession, room: Room) {
  const facts = new FactsOut();
  let n = 0;
  let due = 0;
  session.onStep = (snap, events) => {
    const change = facts.change(snap);
    if (change) room.tellAll({ k: 'facts', change });
    if (events.length) room.tellAll({ k: 'events', events });
    if (snap.t < due) return;
    due = snap.t + 0.045;
    room.motion(motionOf(snap, ++n));
  };
  room.onCommand = (id, c) => session.from(id, c);
  room.onLeft = (id) => session.world.remove(id);
}

/** The round runs at a friend. This browser sends what the player does and shows what comes back. */
export class GuestSession implements Session {
  readonly me: string;
  readonly #room: Room;
  readonly #in = new SnapshotIn();
  #events: GameEvent[] = [];
  #first?: () => void;
  snapshot: Snapshot | undefined;
  /** Ready when the first picture of the round is here. */
  readonly ready = new Promise<void>((ok) => {
    this.#first = ok;
  });

  constructor(room: Room) {
    this.me = room.me;
    this.#room = room;
    room.onFacts = (c: FactsChange) => {
      this.#in.facts(c);
      this.#show();
    };
    room.onMotion = (m: Motion) => {
      if (this.#in.motion(m)) this.#show();
    };
    room.onEvents = (e) => this.#events.push(...e);
  }
  #show() {
    this.snapshot = this.#in.snapshot;
    if (this.snapshot) this.#first?.();
  }
  send(c: Command) {
    if (c.type === 'pose') this.#room.pose(c);
    else this.#room.tell(this.#room.state.host, { k: 'command', command: c });
  }
  tick(dt: number) {
    // The clock runs on between two pictures.
    if (this.snapshot) this.snapshot.t += dt;
  }
  drain() {
    const out = this.#events;
    this.#events = [];
    return out;
  }
}
