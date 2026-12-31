import { type App, app } from '../game/app.ts';
import { useStore } from '../game/store.ts';
import { Hud } from './Hud.tsx';
import { Load, Lobby, Results, Title } from './Screens.tsx';
import { Settings } from './Settings.tsx';

export function Interface({ game }: { game: App }) {
  const { screen, settings, sorry, retry } = useStore(app, (s) => s);
  return (
    <>
      {screen === 'load' && <Load />}
      {screen === 'title' && <Title game={game} />}
      {screen === 'lobby' && <Lobby game={game} />}
      {screen === 'play' && <Hud game={game} />}
      {screen === 'results' && <Results game={game} />}
      {screen === 'sorry' && (
        <div className="load">
          <div className="corner bl">
            <div className="big">No signal</div>
            <p>{sorry}</p>
            {retry && (
              <button
                type="button"
                className="go"
                // WebGL 2 is the older way to the card. It is less likely to stop again.
                onClick={() => location.assign('/?gl')}
              >
                Start again
              </button>
            )}
          </div>
        </div>
      )}
      {settings && <Settings />}
    </>
  );
}
