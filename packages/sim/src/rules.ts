import type { Rng } from './rng.ts';

/** What a monster can or cannot do. Each one can be checked on the cameras. */
export type Trait = 'doors' | 'light' | 'hearing' | 'camera' | 'lockers' | 'voice';

const TEXT: Record<Trait, [whenTrue: string, whenFalse: string]> = {
  doors: ['It opens doors.', 'It cannot open doors.'],
  light: ['It backs away from a torch.', 'It follows the light of a torch.'],
  hearing: ['It hears you run.', 'It is deaf. Run if you must.'],
  camera: ['It stands still while CAM ▣ is on it.', 'Cameras do not stop it.'],
  lockers: ['It looks inside lockers.', 'It never looks inside lockers.'],
  voice: ['It calls you with a voice you know.', 'It has no voice. A call is always a friend.'],
};
export const TRAITS = Object.keys(TEXT) as Trait[];

export interface Rule {
  trait: Trait;
  /** What the sheet says. */
  claim: boolean;
  text: string;
}

export interface Sheet {
  rules: Rule[];
  /** The number of the lie. Only the host knows it before the vote. */
  lie: number;
}

export type Nature = Record<Trait, boolean>;

/** Four rules. Three are true, one is a lie. */
export function makeSheet(r: Rng, nature: Nature): Sheet {
  const traits = r.shuffle(TRAITS).slice(0, 4);
  const lie = r.int(0, 3);
  return {
    lie,
    rules: traits.map((trait, i) => {
      const claim = i === lie ? !nature[trait] : nature[trait];
      return { trait, claim, text: TEXT[trait][claim ? 0 : 1].replace('CAM ▣', 'the big screen') };
    }),
  };
}

/** Which rules a player holds. Alone you hold all of them. */
export function share(rules: Rule[], players: string[]): Record<string, number[]> {
  const out: Record<string, number[]> = Object.fromEntries(players.map((p) => [p, []]));
  rules.forEach((_, i) => {
    out[players[i % players.length]!]!.push(i);
  });
  return out;
}
