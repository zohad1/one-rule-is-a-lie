import { type App, app } from '../game/app.ts';
import { useStore } from '../game/store.ts';
import { Hud } from './Hud.tsx';
import { Load, Lobby, Results, Title } from './Screens.tsx';
import { Settings } from './Settings.tsx';

export function Interface({ game }: { game: App }) {
  const { screen, settings, sorry } = useStore(app, (s) => s);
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
          </div>
        </div>
      )}
      {settings && <Settings />}
    </>
  );
}
