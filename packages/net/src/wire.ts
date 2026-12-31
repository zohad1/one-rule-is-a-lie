import type { Monster, Player, Snapshot } from '@lie/sim';

/**
 * A snapshot goes to the friends in two halves.
 * Motion changes all the time and a lost packet does not matter, the next one is newer.
 * Facts change rarely and must arrive, so only the changed ones are sent and in order.
 */
export interface Motion {
  /** Counts up. An older one that comes late is thrown away. */
  n: number;
  t: number;
  power: number;
  players: [
    id: string,
    x: number,
    z: number,
    yaw: number,
    pitch: number,
    gait: number,
    torch: number,
    moved: number,
  ][];
  monsters: [x: number, z: number, yaw: number, speed: number, frozen: number][];
}

const PLAYER_MOTION = ['x', 'z', 'yaw', 'pitch', 'gait', 'torch', 'moved'] as const;
const MONSTER_MOTION = ['x', 'z', 'yaw', 'speed', 'frozen'] as const;
type PlayerFacts = Omit<Player, (typeof PLAYER_MOTION)[number]>;
type MonsterFacts = Omit<Monster, (typeof MONSTER_MOTION)[number]>;

export interface Facts extends Omit<Snapshot, 't' | 'power' | 'players' | 'monsters'> {
  players: Record<string, PlayerFacts>;
  monsters: MonsterFacts[];
}
/** Only what changed. A player who left is `null`. */
export type FactsChange = Partial<Omit<Facts, 'players'>> & {
  players?: Record<string, Partial<PlayerFacts> | null>;
};

const cm = (v: number) => Math.round(v * 100) / 100;
const fine = (v: number) => Math.round(v * 1000) / 1000;

export const motionOf = (s: Snapshot, n: number): Motion => ({
  n,
  t: fine(s.t),
  power: cm(s.power),
  players: s.players.map((p) => [
    p.id,
    cm(p.x),
    cm(p.z),
    fine(p.yaw),
    fine(p.pitch),
    p.gait,
    Number(p.torch),
    p.moved,
  ]),
  monsters: s.monsters.map((m) => [cm(m.x), cm(m.z), fine(m.yaw), cm(m.speed), Number(m.frozen)]),
});

const without = <T extends object, K extends keyof T>(o: T, keys: readonly K[]): Omit<T, K> => {
  const out = { ...o };
  for (const k of keys) delete out[k];
  return out;
};

/** Remembers what was sent and finds what is new. */
export class FactsOut {
  #sent = new Map<string, string>();

  /** Forgets everything, so the next change is the whole state. */
  reset() {
    this.#sent.clear();
  }
  change(s: Snapshot): FactsChange | undefined {
    const { t: _t, power: _p, players, monsters, ...rest } = s;
    const out: Record<string, unknown> = {};
    const isNew = (key: string, value: unknown) => {
      const text = JSON.stringify(value);
      if (this.#sent.get(key) === text) return false;
      this.#sent.set(key, text);
      return true;
    };
    for (const [k, v] of Object.entries(rest)) if (isNew(k, v)) out[k] = v;
    const m = monsters.map((o) => without(o, MONSTER_MOTION));
    if (isNew('monsters', m)) out.monsters = m;
    const people: Record<string, Record<string, unknown> | null> = {};
    for (const p of players) {
      const change: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(without(p, PLAYER_MOTION)))
        if (isNew(`p/${p.id}/${k}`, v)) change[k] = v;
      if (Object.keys(change).length) people[p.id] = change;
    }
    for (const key of [...this.#sent.keys()]) {
      const id = key.startsWith('p/') && key.slice(2, key.lastIndexOf('/'));
      if (!id || players.some((p) => p.id === id)) continue;
      this.#sent.delete(key);
      people[id] = null;
    }
    if (Object.keys(people).length) out.players = people;
    return Object.keys(out).length ? (out as FactsChange) : undefined;
  }
}

/** Puts both halves together again. */
export class SnapshotIn {
  #facts?: Facts;
  #motion?: Motion;

  facts(change: FactsChange) {
    const { players, ...rest } = change;
    const old = this.#facts ?? ({ players: {} } as unknown as Facts);
    const people = { ...old.players };
    for (const [id, p] of Object.entries(players ?? {}))
      if (p) people[id] = { ...people[id], ...p } as PlayerFacts;
      else delete people[id];
    this.#facts = { ...old, ...rest, players: people };
  }
  /** Returns false if it came too late. */
  motion(m: Motion) {
    if (this.#motion && m.n <= this.#motion.n) return false;
    this.#motion = m;
    return true;
  }
  get snapshot(): Snapshot | undefined {
    const [f, m] = [this.#facts, this.#motion];
    if (!f?.rules || !m) return undefined;
    const { players, monsters, ...rest } = f;
    return {
      ...rest,
      t: m.t,
      power: m.power,
      players: m.players.flatMap(([id, x, z, yaw, pitch, gait, torch, moved]) => {
        const p = players[id];
        return p
          ? [{ ...p, x, z, yaw, pitch, gait: gait as Player['gait'], torch: Boolean(torch), moved }]
          : [];
      }),
      monsters: monsters.map((o, i) => {
        const [x = 0, z = 0, yaw = 0, speed = 0, frozen = 0] = m.monsters[i] ?? [];
        return { ...o, x, z, yaw, speed, frozen: Boolean(frozen) };
      }),
    };
  }
}
