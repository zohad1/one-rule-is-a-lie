import { ABILITIES, type AbilityId, levelOf, OUTFITS } from '@lie/sim';
import { read, write } from './settings.ts';
import { store } from './store.ts';

/** What stays between two evenings. It lives in this browser only. */
export interface Profile {
  name: string;
  outfit: string;
  ability: AbilityId;
  xp: number;
  rounds: number;
  escapes: number;
  lies: number;
}
const KEY = 'one-rule-is-a-lie.profile';
const first: Profile = {
  name: '',
  outfit: 'service',
  ability: 'flash',
  xp: 0,
  rounds: 0,
  escapes: 0,
  lies: 0,
};
export const profile = store<Profile>(read(KEY, first));
profile.subscribe(() => write(KEY, profile.get()));

export const myLevel = () => levelOf(profile.get().xp).level;
/** Everything that opens when somebody goes from one level to another. */
export const unlocks = (from: number, to: number) =>
  [...OUTFITS, ...ABILITIES].filter((o) => o.level > from && o.level <= to).map((o) => o.name);
