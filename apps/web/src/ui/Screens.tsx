import { ABILITIES, levelOf, OUTFITS } from '@lie/sim';
import { useEffect, useState } from 'react';
import { type App, app } from '../game/app.ts';
import { profile, unlocks } from '../game/profile.ts';
import { useStore } from '../game/store.ts';
import { KEYS } from './Settings.tsx';

export function Load() {
  const { share, doing } = useStore(app, (s) => s);
  return (
    <div className="load">
      <div className="corner bl">
        <div className="big">{doing}</div>
      </div>
      <div className="bar" style={{ width: `${share * 100}%` }} />
    </div>
  );
}

export function LevelTag({ xp }: { xp: number }) {
  const { level, rest, next } = levelOf(xp);
  return (
    <div className="level shade">
      <div className="big">Level {level}</div>
      <div className="track">
        <i style={{ width: `${(rest / next) * 100}%` }} />
      </div>
      <div className="tag" style={{ marginTop: 5 }}>
        {rest} of {next} XP
      </div>
    </div>
  );
}

export function Title({ game }: { game: App }) {
  const p = useStore(profile, (s) => s);
  return (
    <div className="title">
      <h1 className="name big" style={{ margin: 0 }}>
        <span>One rule</span>
        <span>
          is a <i>lie</i>
        </span>
      </h1>
      <div className="corner tr">
        <LevelTag xp={p.xp} />
      </div>
      <nav className="corner bl menu shade" aria-label="Main menu">
        <button type="button" onClick={() => game.go('lobby')}>
          Play alone <small>3 lives, you hold all four rules</small>
        </button>
        <button type="button" onClick={() => app.set({ settings: true })}>
          Settings
        </button>
      </nav>
      <div className="corner br tag shade">
        Wear headphones. The game has sudden loud moments,
        <br />
        you can turn them off in the settings.
      </div>
    </div>
  );
}

const HARD = ['First night', 'Regular shift', 'Overtime'];

export function Lobby({ game }: { game: App }) {
  const p = useStore(profile, (s) => s);
  const hard = useStore(app, (s) => s.hard);
  const { level } = levelOf(p.xp);
  return (
    <div className="lobby">
      <div className="corner tl panel">
        <section>
          <h2>Your name</h2>
          <input
            className="field"
            value={p.name}
            maxLength={14}
            placeholder="Night worker"
            aria-label="Your name"
            onChange={(e) => profile.set({ name: e.target.value })}
          />
        </section>
        <section>
          <h2>Ability</h2>
          <div className="pick">
            {ABILITIES.map((a) => (
              <button
                type="button"
                key={a.id}
                disabled={a.level > level}
                aria-pressed={p.ability === a.id}
                onClick={() => game.dress({ ability: a.id })}
              >
                <span className="tag">×{a.charges}</span>
                <span>
                  <strong>{a.name}</strong>
                  <span className="tag">{a.text}</span>
                </span>
                {a.level > level && <span className="tag">Level {a.level}</span>}
              </button>
            ))}
          </div>
        </section>
      </div>
      <div className="corner tr panel">
        <section>
          <LevelTag xp={p.xp} />
        </section>
        <section>
          <h2>Clothes</h2>
          <div className="pick">
            {OUTFITS.map((o) => (
              <button
                type="button"
                key={o.id}
                disabled={o.level > level}
                aria-pressed={p.outfit === o.id}
                onClick={() => game.dress({ outfit: o.id })}
              >
                <span
                  className="swatch"
                  style={{ background: `linear-gradient(135deg, ${o.coat} 55%, ${o.trim} 55%)` }}
                />
                <strong>{o.name}</strong>
                {o.level > level && <span className="tag">Level {o.level}</span>}
              </button>
            ))}
          </div>
        </section>
      </div>
      <div className="corner bl row shade">
        <button type="button" className="plain" onClick={() => game.go('title')}>
          Back
        </button>
        <button type="button" className="plain" onClick={() => app.set({ settings: true })}>
          Settings and keys
        </button>
      </div>
      <div className="corner br row" style={{ justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="plain shade"
          aria-label="Difficulty"
          onClick={() => app.set({ hard: (hard + 1) % 3 })}
        >
          {HARD[hard]}
        </button>
        <button type="button" className="go" onClick={() => game.solo()}>
          Open the doors
        </button>
      </div>
    </div>
  );
}

/** Counts up like an old lift display. */
function useCount(to: number, seconds = 1.6) {
  const [v, set] = useState(0);
  useEffect(() => {
    const from = performance.now();
    let id = 0;
    const step = () => {
      const t = Math.min(1, (performance.now() - from) / 1000 / seconds);
      set(Math.round(to * (1 - (1 - t) ** 3)));
      if (t < 1) id = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(id);
  }, [to, seconds]);
  return v;
}

export function Results({ game }: { game: App }) {
  const r = useStore(app, (s) => s.result);
  const gain = useCount(r ? r.after - r.before : 0);
  if (!r) return null;
  const { snap } = r;
  const got = snap.stage === 'gone';
  const lie = snap.rules[snap.lie];
  const opened = unlocks(levelOf(r.before).level, levelOf(r.after).level);
  return (
    <div className="results">
      <h1 className="name big shade" style={{ margin: 0 }}>
        {got ? 'You got out' : 'It kept you'}
      </h1>
      <div className="corner bl shade">
        {lie && (
          <p className="lie">
            The lie was <b>“{lie.text}”</b>
          </p>
        )}
        <dl className="score">
          {r.points.map(([label, points]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>+{points}</dd>
            </div>
          ))}
        </dl>
        {opened.length > 0 && <p className="goal warn">New: {opened.join(', ')}</p>}
      </div>
      <div className="corner tr">
        <LevelTag xp={r.before + gain} />
      </div>
      <div className="corner br row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="plain shade" onClick={() => game.go('lobby')}>
          Change clothes
        </button>
        <button type="button" className="go" onClick={() => game.solo()}>
          Go again
        </button>
      </div>
    </div>
  );
}
void KEYS;
