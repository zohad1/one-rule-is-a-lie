import type { AbilityId, Rule, Snapshot } from '@lie/sim';
import { useSyncExternalStore } from 'react';

/** A very small store. The game writes, the interface reads. */
export function store<T extends object>(first: T) {
  let state = first;
  const all = new Set<() => void>();
  return {
    get: () => state,
    set(part: Partial<T>) {
      let changed = false;
      for (const k in part)
        if (!Object.is(state[k], part[k])) {
          changed = true;
          break;
        }
      if (!changed) return;
      state = { ...state, ...part };
      for (const f of all) f();
    },
    subscribe(f: () => void) {
      all.add(f);
      return () => {
        all.delete(f);
      };
    },
  };
}
export function useStore<T extends object, R>(
  s: { get(): T; subscribe(f: () => void): () => void },
  pick: (t: T) => R,
): R {
  return useSyncExternalStore(s.subscribe, () => pick(s.get()));
}

export interface Prompt {
  key: string;
  text: string;
  /** Between 0 and 1 while the key is held. */
  hold?: number;
}
export interface Hud {
  snap?: Snapshot;
  me: string;
  rules: Rule[];
  prompt?: Prompt;
  stamina: number;
  /** Close danger, 0 to 1. */
  fear: number;
  seated: boolean;
  /** The face is on the screen, everything else goes away. */
  scare: boolean;
  cam: number;
  sheet: boolean;
  locked: boolean;
  notes: { id: number; text: string }[];
  subtitle?: { name: string; text: string; from: number; at: number };
  ability?: { id: AbilityId; charges: number; left: number };
  speaking: string[];
}
export const hud = store<Hud>({
  me: '',
  rules: [],
  stamina: 1,
  fear: 0,
  seated: false,
  scare: false,
  cam: 0,
  sheet: false,
  locked: false,
  notes: [],
  speaking: [],
});

let noteId = 0;
export function note(text: string) {
  const id = ++noteId;
  hud.set({ notes: [...hud.get().notes.slice(-3), { id, text }] });
  setTimeout(() => hud.set({ notes: hud.get().notes.filter((n) => n.id !== id) }), 5200);
}
