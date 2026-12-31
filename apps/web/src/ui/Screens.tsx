import { ABILITIES, levelOf, OUTFITS } from '@lie/sim';
import { useEffect, useState } from 'react';
import { type App, app } from '../game/app.ts';
import { LINES } from '../game/play.ts';
import { profile, unlocks } from '../game/profile.ts';
import { useStore } from '../game/store.ts';
import { company } from '../game/together.ts';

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

const invited = new URLSearchParams(location.search).get('room') ?? '';

export function Title({ game }: { game: App }) {
  const p = useStore(profile, (s) => s);
  const problem = useStore(app, (s) => s.problem);
  const c = useStore(company, (s) => s);
  const [code, setCode] = useState(invited);
  const [joining, setJoining] = useState(Boolean(invited));
  const enter = async (go: Promise<void>) => {
    app.set({ problem: undefined });
    await go;
    if (company.get().room) game.go('lobby');
  };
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
        <button type="button" onClick={() => enter(game.together.host(game.me()))}>
          Open a room <small>for 2 to 4 friends</small>
        </button>
        {joining ? (
          <form
            className="code"
            onSubmit={(e) => {
              e.preventDefault();
              enter(game.together.join(code, game.me()));
            }}
          >
            <input
              value={code}
              maxLength={5}
              placeholder="CODE"
              aria-label="Code of the room"
              // biome-ignore lint/a11y/noAutofocus: it opens because the player asked to type a code
              autoFocus
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button type="submit">Join</button>
          </form>
        ) : (
          <button type="button" onClick={() => setJoining(true)}>
            Join a room <small>with the code of a friend</small>
          </button>
        )}
        <button type="button" onClick={() => app.set({ settings: true })}>
          Settings
        </button>
        {(c.busy || c.problem || problem) && (
          <p className={c.busy ? 'goal' : 'goal warn'} role="status">
            {c.busy || c.problem || problem}
          </p>
        )}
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

/** Who is in the lift, and how the others get in. */
function Crew() {
  const { room, code, me, relayed } = useStore(company, (s) => s);
  const [copied, setCopied] = useState(false);
  if (!room) return null;
  const link = `${location.origin}/?room=${code}`;
  return (
    <section>
      <h2>
        Room <span className="roomcode">{code}</span>
      </h2>
      <ul className="crew">
        {room.crew.map((m) => (
          <li key={m.id}>
            {m.name || 'Night worker'}
            <span className="tag">
              {[
                m.id === me ? 'you' : '',
                m.id === room.host ? 'host' : '',
                m.mic ? 'mic on' : '',
                m.lends ? 'lends its voice' : '',
                relayed.includes(m.id) ? 'slow line, no voice' : '',
              ]
                .filter(Boolean)
                .join(', ')}
            </span>
          </li>
        ))}
        {room.crew.length < 4 && (
          <li className="empty">
            <button
              type="button"
              className="plain"
              onClick={async () => {
                await navigator.clipboard.writeText(link).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
            >
              {copied ? 'Copied' : 'Copy the link for a friend'}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

/** The microphone, and the lines the monster may steal. */
function Voices({ game }: { game: App }) {
  const { mic, lines, recording, problem, room } = useStore(company, (s) => s);
  const [open, setOpen] = useState(false);
  const count = lines.filter(Boolean).length;
  return (
    <section>
      <h2>Voices</h2>
      <div className="pick">
        {room && (
          <button type="button" aria-pressed={mic} onClick={() => game.together.talk(!mic)}>
            <span className="tag">V</span>
            <span>
              <strong>{mic ? 'Microphone on' : 'Talk to friends'}</strong>
              <span className="tag">Near friends hear you. It does too.</span>
            </span>
          </button>
        )}
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="tag">{count}/6</span>
          <span>
            <strong>Lend it your voice</strong>
            <span className="tag">Say six short lines. One day it will say them back.</span>
          </span>
        </button>
      </div>
      {open && (
        <div className="lines">
          {LINES.map((l, i) => (
            <button
              type="button"
              key={l}
              className={recording === i ? 'now' : lines[i] ? 'has' : ''}
              disabled={recording >= 0}
              onClick={() => game.together.record(i)}
            >
              {recording === i ? 'Say it now' : l}
            </button>
          ))}
          <p className="tag">
            Recordings go only to the browsers of the friends in this room. They delete them after
            the round.{' '}
            {count > 0 && (
              <button type="button" className="plain" onClick={() => game.together.forget()}>
                Delete mine now
              </button>
            )}
          </p>
          {problem && <p className="tag warn">{problem}</p>}
        </div>
      )}
    </section>
  );
}

/** Alone and as a host this starts the round. A guest waits. */
function Go({ game, label }: { game: App; label: string }) {
  const { room, hosting } = useStore(company, (s) => s);
  if (room && !hosting)
    return (
      <button type="button" className="go" disabled>
        {room.playing ? 'They are down there' : 'Host opens the doors'}
      </button>
    );
  return (
    <button
      type="button"
      className="go"
      onClick={() => (game.together.room ? game.start(game.together.room) : game.solo())}
    >
      {label}
    </button>
  );
}

export function Lobby({ game }: { game: App }) {
  const p = useStore(profile, (s) => s);
  const alone = useStore(app, (s) => s.hard);
  const { room, hosting } = useStore(company, (s) => s);
  const hard = room?.hard ?? alone;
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
            onChange={(e) => game.dress({ name: e.target.value })}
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
        <Crew />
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
        <Voices game={game} />
      </div>
      <div className="corner bl row shade">
        <button
          type="button"
          className="plain"
          onClick={() => {
            game.together.leave();
            game.go('title');
          }}
        >
          {room ? 'Leave the room' : 'Back'}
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
          disabled={Boolean(room) && !hosting}
          onClick={() => {
            const next = (hard + 1) % 3;
            if (room) game.together.room?.setRoom({ hard: next });
            else app.set({ hard: next });
          }}
        >
          {HARD[hard]}
        </button>
        <Go game={game} label="Open the doors" />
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
        <Go game={game} label="Go again" />
      </div>
    </div>
  );
}
