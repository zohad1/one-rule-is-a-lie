import { app } from '../game/app.ts';
import { settings, type Settings as Values } from '../game/settings.ts';
import { useStore } from '../game/store.ts';

export const KEYS: [string, string][] = [
  ['W A S D', 'Walk'],
  ['Shift', 'Run, it can be heard'],
  ['C', 'Crouch, almost silent'],
  ['E', 'Use, open, take, help'],
  ['F', 'Torch on and off'],
  ['Q', 'Your ability'],
  ['Tab', 'Read the rule sheet'],
  ['V', 'Talk, if the microphone is on'],
  ['Esc', 'Free the mouse'],
];

export function Settings() {
  const s = useStore(settings, (v) => v);
  const set = (part: Partial<Values>) => settings.set(part);
  const range = (
    name: string,
    key: 'volume' | 'look' | 'fov' | 'brightness',
    min: number,
    max: number,
    step: number,
  ) => (
    <label>
      {name}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={s[key]}
        onChange={(e) => set({ [key]: Number(e.target.value) })}
      />
    </label>
  );
  const check = (name: string, key: 'invert' | 'bob' | 'subtitles') => (
    <label>
      {name}
      <input type="checkbox" checked={s[key]} onChange={(e) => set({ [key]: e.target.checked })} />
    </label>
  );
  return (
    <div className="set" role="dialog" aria-label="Settings">
      <h2>Settings</h2>
      <label>
        Graphics
        <select
          value={s.quality}
          onChange={(e) => set({ quality: e.target.value as Values['quality'] })}
        >
          <option value="auto">Chosen for you</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </label>
      <p className="tag">
        Low turns off planar reflections, GTAO and motion blur. Changes after a reload.
      </p>
      <label>
        Jumpscares
        <select
          value={s.scares}
          onChange={(e) => set({ scares: Number(e.target.value) as 0 | 1 | 2 })}
        >
          <option value={2}>Full</option>
          <option value={1}>Quiet</option>
          <option value={0}>Off</option>
        </select>
      </label>
      {range('Volume', 'volume', 0, 1, 0.05)}
      {range('Brightness', 'brightness', 0.6, 1.8, 0.05)}
      {range('Mouse speed', 'look', 0.3, 2.5, 0.05)}
      {range('Field of view', 'fov', 60, 95, 1)}
      {check('Head movement', 'bob')}
      {check('Turn mouse up and down', 'invert')}
      {check('Subtitles for voices', 'subtitles')}
      <div className="keys">
        {KEYS.map(([k, text]) => (
          <div key={k} style={{ display: 'contents' }}>
            <span>
              <span className="key">{k}</span>
            </span>
            <span>{text}</span>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="go"
        style={{ fontSize: 40 }}
        onClick={() => app.set({ settings: false })}
      >
        Done
      </button>
    </div>
  );
}
