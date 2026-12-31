import {
  cleanCode,
  newCode,
  Room,
  type RoomState,
  type Signal,
  type Start,
  supabaseSignal,
  tabSignal,
} from '@lie/net';
import type { AbilityId, PlayerInfo, Snapshot } from '@lie/sim';
import type { Sound } from '../audio/sound.ts';
import { decode, type Line, Mic } from '../audio/voice.ts';
import type { Play } from './play.ts';
import { store } from './store.ts';

/** What the interface knows about the room and the voices. */
export interface Company {
  code: string;
  me: string;
  hosting: boolean;
  room?: RoomState;
  /** Friends who are connected only over the meeting point. They cannot talk. */
  relayed: string[];
  busy: string;
  problem: string;
  mic: boolean;
  /** Which of the lines are recorded, and which one is being recorded. */
  lines: boolean[];
  recording: number;
}
export const company = store<Company>({
  code: '',
  me: 'me',
  hosting: false,
  relayed: [],
  busy: '',
  problem: '',
  mic: false,
  lines: [],
  recording: -1,
});

/** Everybody gets a name of their own, or nobody knows who holds which rule. */
export function named<T extends { name: string }>(crew: T[]): T[] {
  const seen = new Map<string, number>();
  return crew.map((m) => {
    const name = m.name.trim() || 'Night worker';
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return { ...m, name: n > 1 ? `${name} ${n}` : name };
  });
}

const env = import.meta.env as Record<string, string | undefined>;
function signal(code: string): Signal {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_KEY;
  if (new URLSearchParams(location.search).has('tabs') || !url || !key) return tabSignal(code);
  return supabaseSignal(url, key, code);
}

/** Friends, their connection and their voices. */
export class Together {
  room?: Room;
  readonly mic: Mic;
  readonly #sound: Sound;
  readonly #lines: (Line | undefined)[] = [];
  readonly #own: AudioBuffer[] = [];
  /** Voices the monster may use. They live for one round. */
  readonly voices = new Map<string, AudioBuffer[]>();
  readonly #friends = new Map<string, ReturnType<Sound['stream']>>();
  #told = 0;
  onStart: (room: Room, start: Start) => void = () => {};
  onGone: (reason: string) => void = () => {};

  constructor(sound: Sound) {
    this.#sound = sound;
    this.mic = new Mic(sound.ctx);
    addEventListener('pagehide', () => this.room?.close());
  }

  async host(me: PlayerInfo) {
    await this.#enter(newCode(), me, true);
  }
  async join(text: string, me: PlayerInfo) {
    const code = cleanCode(text);
    if (code.length !== 5) return company.set({ problem: 'A code has five letters.' });
    await this.#enter(code, me, false);
  }
  async #enter(code: string, me: PlayerInfo, hosting: boolean) {
    company.set({ busy: hosting ? 'Opening a room' : 'Looking for the lift', problem: '' });
    const id = crypto.randomUUID().slice(0, 8);
    const room = new Room({ signal: signal(code), me: { ...me, id }, hosting });
    try {
      await room.open();
    } catch (e) {
      company.set({ busy: '', problem: (e as Error).message });
      return;
    }
    this.room = room;
    const show = (s: RoomState) =>
      company.set({
        room: { ...s, crew: named(s.crew) },
        relayed: s.crew.filter((m) => m.id !== id && room.way(m.id) === 'relay').map((m) => m.id),
      });
    room.onState = show;
    room.onStart = (s) => this.onStart(room, s);
    room.onGone = (reason) => {
      this.leave(false);
      this.onGone(reason);
    };
    room.onStream = (who, stream) => {
      this.#friends.get(who)?.stop();
      this.#friends.delete(who);
      if (stream) this.#friends.set(who, this.#sound.stream(stream));
    };
    room.onVoice = async (who, line, type, data) => {
      const b = await decode(this.#sound.ctx, { type, data });
      if (b) this.voices.set(who, [...(this.voices.get(who) ?? []), b]);
      void line;
    };
    if (company.get().mic) {
      room.voice(this.mic.track);
      room.set({ mic: true });
    }
    if (this.#lines.some(Boolean)) room.set({ lends: true });
    company.set({ code, me: id, hosting, busy: '' });
    show(room.state);
  }
  leave(close = true) {
    if (close) this.room?.close();
    this.room = undefined;
    for (const f of this.#friends.values()) f.stop();
    this.#friends.clear();
    this.voices.clear();
    company.set({ room: undefined, code: '', me: 'me', hosting: false, relayed: [] });
  }

  dress(part: { name?: string; outfit?: string; ability?: AbilityId }) {
    this.room?.set(part);
  }

  // ---- Voices -----------------------------------------------------------------------------

  async talk(on: boolean) {
    try {
      if (on) await this.mic.open();
      this.mic.on = on;
      company.set({ mic: on, problem: '' });
      this.room?.voice(on ? this.mic.track : null);
      this.room?.set({ mic: on });
      if (!on && !this.#lines.some(Boolean)) this.mic.close();
    } catch {
      company.set({ mic: false, problem: 'The browser gave no microphone.' });
    }
  }
  /** Records one of the lines the monster can use. */
  async record(line: number) {
    if (company.get().recording >= 0) return;
    try {
      await this.mic.open();
      if (!company.get().mic) this.mic.on = false;
      company.set({ recording: line, problem: '' });
      const got = await this.mic.record(1900);
      const b = await decode(this.#sound.ctx, got);
      if (b) {
        this.#lines[line] = got;
        this.#own[line] = b;
      }
      const lines = Array.from({ length: 6 }, (_, i) => Boolean(this.#lines[i]));
      company.set({ lines, problem: b ? '' : 'That was too quiet. Try it again.' });
      this.room?.set({ lends: lines.some(Boolean) });
      if (b) this.#sound.at('call', this.#sound.ear.x, this.#sound.ear.z, { take: b, gain: 1 });
    } catch {
      company.set({ problem: 'The browser gave no microphone.' });
    } finally {
      company.set({ recording: -1 });
    }
  }
  forget() {
    this.#lines.length = this.#own.length = 0;
    company.set({ lines: [] });
    this.room?.set({ lends: false });
    if (!company.get().mic) this.mic.close();
  }
  /** Gives the recorded lines to the round that starts now. */
  lend(me: string) {
    const own = this.#own.filter(Boolean);
    if (own.length) this.voices.set(me, own);
    this.#lines.forEach((l, line) => {
      if (l) this.room?.tellAll({ k: 'voice', line, ...l });
    });
  }

  /** Puts every voice where its friend stands. Returns who speaks. */
  frame(play: Play | undefined, snap: Snapshot | undefined): string[] {
    const ear = this.#sound.ear;
    const me = snap?.players.find((p) => p.id === this.room?.me);
    const talking: string[] = [];
    for (const [id, f] of this.#friends) {
      if (f.level() > 0.012) talking.push(id);
      const p = snap?.players.find((o) => o.id === id);
      const at = play?.placeOf(id);
      // Who sits at the cameras speaks through the loudspeakers and hears the whole floor.
      const wire = !p || !at || p.watch >= 0 || p.state === 'dead' || (me?.watch ?? -1) >= 0;
      if (wire) f.set(ear.x, ear.z, play ? 0.75 : 1.2);
      else f.set(at.x, at.z, 1.7);
    }
    // The monster can hear a voice too.
    const loud = this.mic.level;
    const now = performance.now();
    if (play && me?.state === 'up' && loud > 0.02 && now - this.#told > 400) {
      this.#told = now;
      play.o.session.send({ type: 'voice', loud: Math.min(12, 3 + loud * 60) });
    }
    return talking;
  }
}
