export interface Deeds {
  escaped: boolean;
  fuses: number;
  foundLie: boolean;
  revived: number;
  seconds: number;
}

/** Losing also gives points, because a lost round is often the better story. */
export function xpFor(d: Deeds): [label: string, points: number][] {
  return (
    [
      ['Survived the shift', d.escaped ? 120 : 0],
      ['Named the lie', d.foundLie ? 140 : 0],
      ['Fuses carried', d.fuses * 30],
      ['Friends brought back', d.revived * 45],
      ['Time on the floor', Math.min(60, Math.floor(d.seconds / 60) * 6)],
    ] as [string, number][]
  ).filter(([, p]) => p > 0);
}

/** Points needed to go from this level to the next one. */
export const needed = (level: number) => Math.round((160 * level ** 1.2) / 10) * 10;

export function levelOf(xp: number) {
  let level = 1;
  let rest = xp;
  while (rest >= needed(level) && level < 50) rest -= needed(level++);
  return { level, rest, next: needed(level) };
}

export type AbilityId = 'flash' | 'wedge' | 'pocket' | 'quiet' | 'medic';
export interface Ability {
  id: AbilityId;
  name: string;
  text: string;
  level: number;
  charges: number;
}
export const ABILITIES: Ability[] = [
  {
    id: 'flash',
    name: 'Flash',
    text: 'Everybody sees it for one second. It also stuns.',
    level: 1,
    charges: 3,
  },
  {
    id: 'wedge',
    name: 'Door wedge',
    text: 'Nothing opens this door for 20 seconds.',
    level: 1,
    charges: 2,
  },
  {
    id: 'pocket',
    name: 'Pocket screen',
    text: 'One camera in your hand for 8 seconds.',
    level: 2,
    charges: 3,
  },
  {
    id: 'quiet',
    name: 'Quiet feet',
    text: 'Run without a sound for 8 seconds.',
    level: 3,
    charges: 2,
  },
  {
    id: 'medic',
    name: 'Lifesaver',
    text: 'Bring a friend back three times quicker.',
    level: 4,
    charges: 1,
  },
];

export interface Outfit {
  id: string;
  name: string;
  level: number;
  coat: string;
  trim: string;
  cap: string;
}
export const OUTFITS: Outfit[] = [
  {
    id: 'service',
    name: 'Lift service',
    level: 1,
    coat: '#8a3a1e',
    trim: '#c9b48a',
    cap: '#6d2a14',
  },
  {
    id: 'porter',
    name: 'Night porter',
    level: 1,
    coat: '#2d4a5c',
    trim: '#b9c2c0',
    cap: '#1d2f3b',
  },
  { id: 'surgeon', name: 'Surgeon', level: 2, coat: '#3f6f63', trim: '#a8c4b4', cap: '#3f6f63' },
  { id: 'orderly', name: 'White coat', level: 4, coat: '#b8b4a6', trim: '#6d7f86', cap: '#8d8a7e' },
  { id: 'warden', name: 'Warden', level: 6, coat: '#3c3f2a', trim: '#b38b3c', cap: '#25281a' },
  { id: 'patient', name: 'Patient 0', level: 9, coat: '#8b8f9c', trim: '#4d5a7a', cap: '#5a5f70' },
];
