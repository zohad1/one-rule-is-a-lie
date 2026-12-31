import '@fontsource/sofia-sans-extra-condensed/latin-700.css';
import '@fontsource/sofia-sans-extra-condensed/latin-800.css';
import '@fontsource/sofia-sans-extra-condensed/latin-900.css';
import '@fontsource/special-elite/latin-400.css';
import '@fontsource/spline-sans-mono/latin-500.css';
import '@fontsource/spline-sans-mono/latin-600.css';
import './ui/style.css';
import { createRoot } from 'react-dom/client';
import { App, app } from './game/app.ts';
import { hud } from './game/store.ts';
import { Interface } from './ui/Interface.tsx';

const game = new App(document.querySelector<HTMLCanvasElement>('#view')!);
createRoot(document.querySelector('#ui')!).render(<Interface game={game} />);
document.fonts.load('600 30px "Spline Sans Mono"').then(() =>
  game.boot().catch((e: unknown) => {
    console.error(e);
    app.set({
      screen: 'sorry',
      sorry: 'This browser could not start the 3D view. A new Chrome, Edge, Firefox or Safari can.',
    });
  }),
);
// For the browser tests and for looking behind the scenes.
if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug'))
  Object.assign(window, { game, app, hud });
