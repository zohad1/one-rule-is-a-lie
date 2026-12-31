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
