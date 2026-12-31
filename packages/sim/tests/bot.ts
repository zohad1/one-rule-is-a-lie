import { collide, near, RUN, route, sees, WALK, World } from '../src/index.ts';

/** A simple player: gets fuses, runs when it is hunted, votes for one rule. */
export function play(seed: number, crew = 1, seconds = 1200, vote: 'right' | 'wrong' = 'right') {
  const ids = Array.from({ length: crew }, (_, i) => `p${i}`);
  const w = new World(
    seed,
    ids.map((id) => ({ id, name: id, outfit: 'service', ability: 'flash' })),
  );
  const stats = {
    catches: 0,
    hunts: 0,
    calls: 0,
    stuck: 0,
    inWall: 0,
    ready: 0,
    modes: {} as Record<string, number>,
  };
  const plans = new Map<string, { path: [number, number][]; key: string; wait: number }>();
  const dt = 0.05;
  for (let t = 0; t < seconds && w.stage !== 'gone' && w.stage !== 'lost'; t += dt) {
    for (const p of w.players.values()) {
      if (p.state !== 'up') continue;
      const m = w.monster;
      const plan = plans.get(p.id) ?? { path: [], key: '', wait: 0 };
      plans.set(p.id, plan);
      plan.wait -= dt;
      const free = w.fuses.filter((f) => !f.taken).map((f) => w.level.spots[f.spot]!);
      const panel = w.level.spots.find((s) => s.kind === 'panel')!;
      const fallen = [...w.players.values()].find((o) => o.state === 'down');
      const enough =
        [...w.players.values()].reduce((n, o) => n + o.carries, 0) + w.inserted >= w.need;
      const goal: { x: number; z: number; use?: () => void } =
        fallen && near(m, fallen) > 6
          ? { ...fallen, use: () => w.act(p.id, { type: 'use', what: 'friend', id: fallen.id }) }
          : w.stage === 'broken' && p.carries < 1 && free.length && !enough
            ? (() => {
                const s = free.sort((a, b) => near(a, p) - near(b, p))[
                  ids.indexOf(p.id) % free.length
                ]!;
                return {
                  x: s.front[0],
                  z: s.front[1],
                  use: () => w.act(p.id, { type: 'use', what: 'spot', id: s.id }),
                };
              })()
            : {
                x: panel.front[0],
                z: panel.front[1],
                use: () => {
                  if (w.stage === 'vote')
                    w.act(p.id, {
                      type: 'vote',
                      rule: vote === 'right' ? w.sheet.lie : (w.sheet.lie + 1) % 4,
                    });
                  else if (
                    w.stage !== 'ready' ||
                    [...w.players.values()].every((o) => o.state !== 'up' || w.inCabin(o))
                  )
                    w.act(p.id, { type: 'use', what: 'spot', id: panel.id });
                },
              };
      const danger = m.mode === 'hunt' && near(m, p) < 9;
      const key = `${goal.x.toFixed(1)},${goal.z.toFixed(1)}`;
      if (plan.key !== key || (plan.wait <= 0 && !plan.path.length)) {
        plan.path = route(w.level, p.x, p.z, goal.x, goal.z) ?? [];
        plan.key = key;
        plan.wait = 1;
        if (!plan.path.length && near(goal, p) > 1) stats.stuck++;
      }
      const next = plan.path[0];
      if (!next || near(goal, p) < 0.5) {
        goal.use?.();
        continue;
      }
      const d = Math.hypot(next[0] - p.x, next[1] - p.z);
      if (d < 0.12) {
        plan.path.shift();
        continue;
      }
      const speed = danger ? RUN : WALK;
      const step = Math.min(d, speed * dt);
      const [x, z] = collide(
        w.level,
        w.shut,
        p.x + ((next[0] - p.x) / d) * step,
        p.z + ((next[1] - p.z) / d) * step,
      );
      if (Math.hypot(x - p.x, z - p.z) < step * 0.3) {
        const door = w.level.doors.find((o) => !w.open[o.id] && near(o, p) < 2);
        if (door) w.act(p.id, { type: 'use', what: 'door', id: door.id });
      }
      w.act(p.id, {
        type: 'pose',
        moved: p.moved,
        x,
        z,
        pitch: 0,
        gait: danger ? 3 : 2,
        torch: true,
        yaw: Math.atan2(-(next[0] - p.x), -(next[1] - p.z)),
      });
    }
    const before = w.monster.mode;
    w.step(dt);
    const m = w.monster;
    stats.modes[m.mode] = (stats.modes[m.mode] ?? 0) + dt;
    if (before !== 'hunt' && m.mode === 'hunt') stats.hunts++;
    if (!sees(w.level, m.x, m.z, m.x, m.z)) stats.inWall++;
    if (!stats.ready && w.stage === 'ready') stats.ready = w.t;
    for (const e of w.drain()) {
      if (e.type === 'scare') stats.catches++;
      if (e.type === 'call') stats.calls++;
    }
  }
  return { world: w, ...stats };
}
