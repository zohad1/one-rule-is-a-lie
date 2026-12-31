import { ABILITIES, type Snapshot } from '@lie/sim';
import type { App } from '../game/app.ts';
import { app } from '../game/app.ts';
import { hud, useStore } from '../game/store.ts';
import { company } from '../game/together.ts';

const GOAL: Record<Snapshot['stage'], string> = {
  broken: 'Find fuses for the lift',
  ready: 'The lift has power. Go to the panel',
  vote: 'Everybody into the lift. Name the lie',
  wrong: 'That one was true. Stay alive until the doors close',
  closing: 'Going up',
  gone: '',
  lost: '',
};

/** The typed page. Everybody holds only a part of it. */
export function Sheet({ snap, me, vote }: { snap: Snapshot; me: string; vote: boolean }) {
  const mine = snap.players.find((p) => p.id === me);
  const owner = (i: number) => snap.players.find((p) => p.rules.includes(i))?.name ?? 'nobody';
  const votes = (i: number) => snap.players.filter((p) => p.vote === i).length;
  return (
    <div className="sheet">
      <h3>{vote ? 'Which rule is the lie?' : 'Instructions for the night shift'}</h3>
      <p>
        {vote
          ? 'Press its number. The doors close when all of you have chosen.'
          : 'Three of these are true. One was typed by somebody who wants you to stay.'}
      </p>
      <ol>
        {snap.rules.map((r, i) => {
          const own = mine?.rules.includes(i);
          return (
            <li key={r.trait} className={mine?.vote === i ? 'mark' : own || vote ? '' : 'other'}>
              <span>{i + 1}.</span>
              <span>{own || vote ? r.text : `${owner(i)} holds this one. Ask.`}</span>
              <small>{vote && votes(i) ? `${votes(i)} for it` : ''}</small>
            </li>
          );
        })}
      </ol>
      {!vote && <p className="foot">Watch it on the cameras to find out which one is false.</p>}
    </div>
  );
}

export function Hud({ game }: { game: App }) {
  const h = useStore(hud, (v) => v);
  const { mic, room } = useStore(company, (s) => s);
  const { snap, me } = h;
  if (!snap || h.scare) return null;
  const mine = snap.players.find((p) => p.id === me);
  if (!mine) return null;
  const cams = game.floor?.level.cameras ?? [];
  const hidden = mine.hidden >= 0;
  const a = ABILITIES.find((o) => o.id === mine.ability)!;
  const voting = snap.stage === 'vote' && mine.state === 'up' && !h.seated;
  const inLift = voting && game.floor && nearLift(game, mine.x, mine.z);
  const said = h.subtitle && performance.now() - h.subtitle.at < 3200 ? h.subtitle : undefined;
  const crowd = snap.players.length > 1;
  return (
    <div className="hud">
      {hidden && <div className="slits" />}
      {!h.seated && !hidden && !h.sheet && !inLift && <div className="dot" />}

      <div className="corner tl shade">
        <div className="goal">
          {mine.state === 'down'
            ? crowd
              ? 'You are down. Somebody has to help you'
              : `It let you go. ${Math.max(0, mine.lives)} ${mine.lives === 1 ? 'life' : 'lives'} left`
            : mine.state === 'dead'
              ? 'You are gone. Watch the others'
              : GOAL[snap.stage]}
        </div>
        {snap.stage === 'broken' && (
          <div className="fuses" role="img" aria-label={`${snap.inserted} of ${snap.need} fuses`}>
            {Array.from({ length: snap.need }, (_, i) => (
              <i
                key={i}
                className={
                  i < snap.inserted ? 'in' : i < snap.inserted + mine.carries ? 'mine' : ''
                }
              />
            ))}
          </div>
        )}
      </div>

      <div className="corner tr shade">
        {crowd && (
          <div className="mates">
            {snap.players
              .filter((p) => p.id !== me)
              .map((p) => (
                <span
                  key={p.id}
                  className={`${p.state} ${h.speaking.includes(p.id) ? 'talk' : ''}`}
                >
                  {p.name}
                  {p.state === 'down' ? ' is down' : p.watch >= 0 ? ' at the cameras' : ''}
                </span>
              ))}
          </div>
        )}
        {(h.seated || snap.power < 25) && (
          <div className={`power ${snap.power < 25 ? 'warn' : ''}`}>
            <b>{Math.round(snap.power)} %</b> camera power
          </div>
        )}
      </div>

      <div className="corner bl shade notes" aria-live="polite">
        {h.notes.map((n) => (
          <p key={n.id}>{n.text}</p>
        ))}
        {snap.t < 24 && !h.sheet && (
          <p>
            <span className="key">Tab</span> Read your rules
          </p>
        )}
      </div>

      {!h.seated && mine.state === 'up' && !hidden && (
        <div className="corner br shade row">
          <span>
            {a.name} {mine.charges ? `× ${mine.charges}` : 'used up'}
          </span>
          <span className="key">Q</span>
          {room && (
            <>
              <span className={mic ? 'ok' : ''}>{mic ? 'Mic on' : 'Mic off'}</span>
              <span className="key">V</span>
            </>
          )}
        </div>
      )}

      {h.seated && (
        <div className="cams">
          {cams.map((c, i) => (
            <span key={c.id} className={i === h.cam ? 'on' : ''}>
              {i + 1} {c.name}
            </span>
          ))}
        </div>
      )}

      {h.prompt && !h.sheet && !inLift && (
        <div className="prompt shade" style={h.seated ? { bottom: '11%' } : undefined}>
          <span className="key">{h.prompt.key}</span>
          {h.prompt.text}
          {h.prompt.hold ? (
            <span className="ring">
              <i style={{ width: `${h.prompt.hold * 100}%` }} />
            </span>
          ) : null}
          {h.seated && (
            <>
              <span className="key">A D</span> Change camera <span className="key">F</span>
              {snap.screens ? 'Save power' : 'Switch on'}
            </>
          )}
        </div>
      )}
      {said && (
        <div className="say shade">
          <svg viewBox="0 0 24 24" style={{ rotate: `${-said.from}rad` }} aria-hidden="true">
            <path d="M12 2l8 16-8-4-8 4z" fill="currentColor" />
          </svg>
          <em>{said.name}</em> {said.text}
        </div>
      )}
      <div
        className="stamina"
        style={{ width: `${h.stamina * 30}%`, opacity: h.stamina < 0.98 ? 0.8 : 0 }}
      />
      {(h.sheet || inLift) && <Sheet snap={snap} me={me} vote={Boolean(inLift)} />}
      {!h.locked && (
        <div className="pause">
          <button type="button" className="go" onClick={() => game.input.lock()}>
            Click to play
          </button>
          <div className="row">
            <button type="button" className="plain" onClick={() => app.set({ settings: true })}>
              Settings and keys
            </button>
            <button type="button" className="plain" onClick={() => game.leave()}>
              {room ? 'Leave the room' : 'Leave the round'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function nearLift(game: App, x: number, z: number) {
  const { cells, rooms } = game.floor!.level;
  return rooms[cells[Math.floor(z * 4) * 160 + Math.floor(x * 4)]!]?.kind === 'cabin';
}
