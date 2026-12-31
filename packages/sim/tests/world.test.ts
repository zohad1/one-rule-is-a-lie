import { describe, expect, it } from 'vitest';
import {
  levelOf,
  makeSheet,
  type Nature,
  near,
  needed,
  rng,
  sees,
  share,
  TRAITS,
  World,
  xpFor,
} from '../src/index.ts';
import { play } from './bot.ts';

const crew = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    outfit: 'service',
    ability: 'flash' as const,
  }));
const run = (w: World, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += 0.05) {
    each?.();
    w.step(0.05);
  }
};
describe('somebody leaves', () => {
  it('gives back what they carried and hands on their rules', () => {
    const w = new World(5, crew(3));
    const [a, b] = [...w.players.values()];
    for (const f of w.fuses.slice(0, 2)) {
      const s = w.level.spots[f.spot]!;
      [b!.x, b!.z] = s.front;
      w.act(b!.id, { type: 'use', what: 'spot', id: s.id });
    }
    expect(b!.carries).toBe(2);
    w.remove(b!.id);
    expect(w.fuses.every((f) => !f.taken)).toBe(true);
    const held = [...w.players.values()].flatMap((p) => p.rules);
    expect(held.sort()).toEqual([0, 1, 2, 3]);
    w.remove('p2');
    expect(a!.rules).toEqual([0, 1, 2, 3]);
    expect(a!.lives).toBe(3);
  });
});

/** Puts a player in a corridor and the monster some metres in front of them. */
function meeting(nature: Partial<Nature>, distance = 5) {
  const w = new World(5, crew(1), 0, { kind: 'follower', nature });
  const p = w.players.get('p0')!;
  const m = w.monster;
  const hall = w.level.rooms[0]!;
  w.open = w.open.map(() => true);
  w.shut.fill(0);
  w.calm = 0;
  p.z = m.z = (hall.z + 5) * 0.25;
  p.x = (hall.x + 14) * 0.25;
  m.x = p.x + distance;
  p.yaw = -Math.PI / 2;
  m.yaw = Math.PI / 2;
  return { w, p, m };
}

describe('the sheet of rules', () => {
  it('always has exactly one lie among four rules', () => {
    const r = rng(1);
    for (let i = 0; i < 300; i++) {
      const nature = Object.fromEntries(TRAITS.map((t) => [t, r.chance(0.5)])) as Nature;
      const { rules, lie } = makeSheet(r, nature);
      expect(new Set(rules.map((o) => o.trait)).size).toBe(4);
      expect(
        rules.map((o, k) => (o.claim !== nature[o.trait] ? k : -1)).filter((k) => k >= 0),
      ).toEqual([lie]);
    }
  });
  it('gives every rule to somebody', () => {
    const { rules } = makeSheet(rng(3), new World(1, crew(1)).nature);
    for (const n of [1, 2, 3, 4]) {
      const hands = share(
        rules,
        crew(n).map((c) => c.id),
      );
      expect(Object.values(hands).flat().sort()).toEqual([0, 1, 2, 3]);
      expect(Object.values(hands).every((h) => h.length > 0)).toBe(true);
    }
  });
  it('does not tell the lie before the end', () => {
    const w = new World(4, crew(2));
    expect(w.snapshot().lie).toBe(-1);
    expect(JSON.stringify(w.snapshot())).not.toContain('nature');
  });
});

describe('the monster keeps to its rules', () => {
  it('stands still only if the camera rule is true', () => {
    for (const camera of [true, false]) {
      const { w, p, m } = meeting({ camera, light: false });
      const c = w.level.cameras.find((o) => o.name === 'NORTH HALL')!;
      m.x = c.x + 9;
      p.x = m.x + 4;
      m.yaw = -Math.PI / 2;
      p.watch = c.id;
      const from = m.x;
      run(w, 1.5);
      expect(Math.abs(m.x - from) > 0.5).toBe(!camera);
    }
  });
  it('backs away from a torch only if that rule is true', () => {
    for (const light of [true, false]) {
      const { w, m } = meeting({ light, camera: false });
      let left = false;
      run(w, 4, () => {
        left ||= m.mode === 'leave';
      });
      expect(left).toBe(light);
    }
  });
  it('hears running only if that rule is true', () => {
    for (const hearing of [true, false]) {
      const { w, p, m } = meeting({ hearing, light: false, camera: false }, 7);
      m.yaw = -Math.PI / 2;
      p.torch = false;
      p.gait = 3;
      w.step(0.05);
      expect(m.mode === 'search').toBe(hearing);
    }
  });
  it('never opens a door if it cannot', () => {
    for (const seed of [3, 8, 11]) {
      const w = new World(seed, crew(1), 0, { nature: { doors: false } });
      const before = [...w.open];
      run(w, 150);
      expect(w.open).toEqual(before);
    }
  });
  it('finds somebody in a locker only if that rule is true', () => {
    for (const lockers of [true, false]) {
      const w = new World(9, crew(1), 0, {
        kind: 'follower',
        nature: { lockers, doors: true, camera: false, light: false },
      });
      const p = w.players.get('p0')!;
      const s = w.level.spots.find((o) => o.kind === 'locker')!;
      [p.x, p.z] = s.front;
      w.act('p0', { type: 'use', what: 'spot', id: s.id });
      expect(p.hidden).toBe(s.id);
      w.calm = 0;
      [w.monster.x, w.monster.z] = s.front;
      let caught = false;
      // It searches right in front of the locker.
      for (let i = 0; i < 12 && !caught; i++) {
        w.act('p0', {
          type: 'pose',
          moved: p.moved,
          x: p.x,
          z: p.z,
          yaw: 0,
          pitch: 0,
          gait: 0,
          torch: false,
        });
        w.act('p0', { type: 'voice', loud: 5 });
        run(w, 2);
        caught = p.state !== 'up';
      }
      if (!lockers) expect(caught).toBe(false);
    }
  });
  it('screams before it can catch somebody', () => {
    const { w, p } = meeting({ light: false, camera: false }, 1);
    let warned = Number.NaN;
    let caught = Number.NaN;
    run(w, 6, () => {
      for (const e of w.drain()) {
        if (e.type === 'sound' && e.name === 'hunt' && Number.isNaN(warned)) warned = w.t;
        if (e.type === 'scare' && Number.isNaN(caught)) caught = w.t;
      }
    });
    expect(caught - warned).toBeGreaterThan(1.3);
    expect(p.lives).toBe(2);
  });
});

describe('the round', () => {
  it('ends for bots, and nothing walks through walls', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const r = play(seed, seed % 4 || 4);
      expect(['gone', 'lost']).toContain(r.world.stage);
      expect(r.inWall).toBe(0);
      expect(r.stuck).toBeLessThan(5);
      expect(r.hunts).toBeLessThan(40);
    }
  });
  it('pays for the right vote and opens the doors again after a wrong one', () => {
    for (const vote of ['right', 'wrong'] as const) {
      let r = play(1, 4, 1200, vote);
      for (let s = 2; r.world.stage !== 'gone' && s < 12; s++) r = play(s, 4, 1200, vote);
      expect(r.world.stage).toBe('gone');
      const found = [...r.world.players.values()].some((p) => p.deeds.foundLie);
      expect(found).toBe(vote === 'right');
    }
  });
  it('lets a friend bring you back', () => {
    const w = new World(6, crew(2));
    const [a, b] = [...w.players.values()] as [
      ReturnType<typeof w.players.get> & object,
      ReturnType<typeof w.players.get> & object,
    ];
    a.state = 'down';
    w.act(b.id, { type: 'use', what: 'friend', id: a.id });
    expect(a.state).toBe('up');
    expect(b.deeds.revived).toBe(1);
  });
  it('does not believe a player who jumps through the floor plan', () => {
    const w = new World(6, crew(1));
    const p = w.players.get('p0')!;
    const pose = { type: 'pose', moved: p.moved, yaw: 0, pitch: 0, gait: 3, torch: true } as const;
    w.act('p0', { ...pose, x: p.x + 20, z: p.z });
    expect(near(p, w.level.start)).toBeLessThan(1);
    w.act('p0', { ...pose, x: Number.NaN, z: p.z });
    expect(Number.isFinite(p.x)).toBe(true);
    expect(sees(w.level, p.x, p.z, p.x, p.z)).toBe(true);
  });
});

describe('levels', () => {
  it('counts points up to the next level', () => {
    expect(levelOf(0)).toMatchObject({ level: 1, rest: 0 });
    expect(levelOf(needed(1))).toMatchObject({ level: 2, rest: 0 });
    expect(levelOf(needed(1) + needed(2) + 5)).toMatchObject({ level: 3, rest: 5 });
    expect(levelOf(1e9).level).toBe(50);
  });
  it('also pays for a lost round', () => {
    const points = xpFor({ escaped: false, fuses: 2, foundLie: false, revived: 1, seconds: 200 });
    expect(points.reduce((n, [, p]) => n + p, 0)).toBe(60 + 45 + 18);
  });
});
