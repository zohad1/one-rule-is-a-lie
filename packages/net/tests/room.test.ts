import { afterEach, expect, test, vi } from 'vitest';
import { cleanCode, newCode, Room, type RoomOptions, type Signal } from '../src/index.ts';

/** A meeting point in memory. It loses every tenth data packet if asked. */
function place(loses = false) {
  const all: Signal[] = [];
  let n = 0;
  return (): Signal => {
    const s: Signal = {
      ready: Promise.resolve(),
      onData: () => {},
      close: () => all.splice(all.indexOf(s), 1),
      send: (d) => {
        const text = JSON.stringify(d);
        if (loses && text.includes('"t":"data"') && ++n % 10 === 0) return;
        for (const o of all) if (o !== s) queueMicrotask(() => o.onData(JSON.parse(text)));
      },
    };
    all.push(s);
    return s;
  };
}
const person = (id: string) => ({ id, name: id, outfit: 'service', ability: 'flash' as const });
const rooms: Room[] = [];
const enter = (signal: Signal, id: string, hosting = false, more: Partial<RoomOptions> = {}) => {
  const r = new Room({ signal, me: person(id), hosting, direct: false, ...more });
  rooms.push(r);
  return r;
};
afterEach(() => {
  for (const r of rooms.splice(0)) r.close();
});

test('codes are easy to read aloud', () => {
  expect(newCode()).toMatch(/^[A-Z]{5}$/);
  expect(newCode()).not.toMatch(/[IOQ]/);
  expect(cleanCode(' ab-cd ef')).toBe('ABCDE');
});

test('four friends meet, a fifth does not fit', async () => {
  const at = place();
  const host = enter(at(), 'host', true);
  await host.open();
  const guests = ['b', 'c', 'd'].map((id) => enter(at(), id));
  for (const g of guests) await g.open();
  await vi.waitFor(() => {
    for (const r of [host, ...guests])
      expect(r.state.crew.map((m) => m.id)).toEqual(['host', 'b', 'c', 'd']);
  });
  await expect(enter(at(), 'e').open()).rejects.toThrow('full');

  guests[0]!.set({ outfit: 'surgeon', mic: true });
  await vi.waitFor(() =>
    expect(guests[1]!.member('b')).toMatchObject({ outfit: 'surgeon', mic: true }),
  );

  guests[2]!.close();
  await vi.waitFor(() => expect(guests[0]!.state.crew).toHaveLength(3));
});

test('nobody waits under a wrong code', async () => {
  vi.useFakeTimers();
  const r = expect(enter(place()(), 'b').open()).rejects.toThrow('Nobody');
  await vi.advanceTimersByTimeAsync(9500);
  await r;
  vi.useRealTimers();
});

test('a line that loses packets still delivers every sure message in order', async () => {
  const at = place(true);
  const host = enter(at(), 'host', true);
  await host.open();
  const guest = enter(at(), 'b');
  await guest.open();
  const got: number[] = [];
  host.onCommand = (id, c) => {
    expect(id).toBe('b');
    if (c.type === 'vote') got.push(c.rule);
  };
  for (let i = 0; i < 60; i++)
    guest.tell('host', { k: 'command', command: { type: 'vote', rule: i } });
  await vi.waitFor(() => expect(got).toEqual(Array.from({ length: 60 }, (_, i) => i)), 8000);
}, 10_000);

test('when the host goes, the guests hear it', async () => {
  const at = place();
  const host = enter(at(), 'host', true);
  await host.open();
  const guest = enter(at(), 'b');
  const gone = vi.fn();
  guest.onGone = gone;
  await guest.open();
  host.close();
  await vi.waitFor(() => expect(gone).toHaveBeenCalledWith('The host left the building.'));
});

test('a page that froze for a while does not lose its friends', async () => {
  const at = place();
  const host = enter(at(), 'host', true, { patience: 2500 });
  await host.open();
  const guest = enter(at(), 'b', false, { patience: 2500 });
  await guest.open();
  const [left, gone] = [vi.fn(), vi.fn()];
  host.onLeft = left;
  guest.onGone = gone;
  const until = performance.now() + 3000;
  while (performance.now() < until);
  await new Promise((ok) => setTimeout(ok, 1500));
  expect(left).not.toHaveBeenCalled();
  expect(gone).not.toHaveBeenCalled();
});

test('a friend whose browser died is removed after a while', async () => {
  const at = place();
  const host = enter(at(), 'host', true, { patience: 1500 });
  await host.open();
  const s = at();
  const guest = enter(s, 'b');
  await guest.open();
  s.send = () => {};
  const left = vi.fn();
  host.onLeft = left;
  await vi.waitFor(() => expect(left).toHaveBeenCalledWith('b'), 5000);
  expect(host.state.crew).toHaveLength(1);
});
