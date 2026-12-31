import { World } from '@lie/sim';
import { expect, test } from 'vitest';
import { OrderIn, OrderOut } from '../src/order.ts';
import { FactsOut, motionOf, SnapshotIn } from '../src/wire.ts';

const crew = [
  { id: 'a', name: 'Ada', outfit: 'service', ability: 'flash' as const },
  { id: 'b', name: 'Bo', outfit: 'porter', ability: 'wedge' as const },
];
const pass = <T>(v: T): T => JSON.parse(JSON.stringify(v));

test('a guest sees the same round as the host', () => {
  const world = new World(5, crew);
  const out = new FactsOut();
  const far = new SnapshotIn();
  let bytes = 0;
  for (let i = 0; i < 900; i++) {
    world.step(1 / 30);
    if (i === 200) world.players.get('b')!.carries = 1;
    const s = world.snapshot();
    const change = out.change(s);
    if (change) {
      far.facts(pass(change));
      bytes += JSON.stringify(change).length;
    }
    const m = motionOf(s, i + 1);
    far.motion(pass(m));
    bytes += JSON.stringify(m).length;
    const seen = far.snapshot!;
    expect(seen.players.map((p) => [p.id, p.carries, p.state, p.lives])).toEqual(
      s.players.map((p) => [p.id, p.carries, p.state, p.lives]),
    );
    expect(seen.monsters[0]!.x).toBeCloseTo(s.monsters[0]!.x, 1);
    expect({ ...seen, t: 0, power: 0, players: 0, monsters: 0 }).toEqual({
      ...pass(s),
      t: 0,
      power: 0,
      players: 0,
      monsters: 0,
    });
  }
  // 30 pictures per second have to fit in a thin line.
  expect(bytes / 30 / 1024).toBeLessThan(12);
});

test('a player who leaves is gone for everybody, and old motion is ignored', () => {
  const world = new World(5, crew);
  const out = new FactsOut();
  const far = new SnapshotIn();
  far.facts(pass(out.change(world.snapshot())!));
  expect(far.motion(motionOf(world.snapshot(), 2))).toBe(true);
  expect(far.motion(motionOf(world.snapshot(), 1))).toBe(false);
  world.remove('b');
  const change = out.change(world.snapshot())!;
  expect(change.players!.b).toBeNull();
  far.facts(pass(change));
  expect(far.snapshot!.players.map((p) => p.id)).toEqual(['a']);
  // The rules of `b` moved to `a`, and `a` can see that.
  expect(far.snapshot!.players[0]!.rules).toEqual([0, 1, 2, 3]);
  expect(out.change(world.snapshot())).toBeUndefined();
});

test('messages come in order even if some are late, doubled or lost', () => {
  const out = new OrderOut();
  const far = new OrderIn();
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((m) => out.wrap(m)) as [never, never, never, never];
  expect(far.take(b)).toEqual([]);
  expect(far.take(a)).toEqual(['a', 'b']);
  expect(far.take(a)).toEqual([]);
  expect(far.take(d)).toEqual([]);
  expect(far.missing(out.last)).toBe(3);
  expect(out.from(3)).toEqual([c, d]);
  expect(far.take(c)).toEqual(['c', 'd']);
  expect(far.missing(out.last)).toBeUndefined();
});
