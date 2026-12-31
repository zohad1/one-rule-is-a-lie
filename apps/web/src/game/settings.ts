import type { Quality } from '../engine/stage.ts';
import { store } from './store.ts';

export interface Settings {
  quality: Quality | 'auto';
  volume: number;
  look: number;
  invert: boolean;
  fov: number;
  bob: boolean;
  subtitles: boolean;
  /** 0 no jumpscares, 1 quiet, 2 full. */
  scares: 0 | 1 | 2;
  brightness: number;
  mic: boolean;
}
const KEY = 'one-rule-is-a-lie.settings';
const FIRST: Settings = {
  quality: 'auto',
  volume: 0.8,
  look: 1,
  invert: false,
  fov: 74,
  bob: true,
  subtitles: true,
  scares: 2,
  brightness: 1,
  mic: false,
};
export function read<T>(key: string, first: T): T {
  try {
    return { ...first, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return first;
  }
}
export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A private window has no storage. The game works without it.
  }
}
export const settings = store<Settings>(read(KEY, FIRST));
settings.subscribe(() => write(KEY, settings.get()));
