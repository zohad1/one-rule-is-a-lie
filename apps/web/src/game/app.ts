import type { Room } from '@lie/net';
import { type AbilityId, type PlayerInfo, type Snapshot, xpFor } from '@lie/sim';
import { Sound } from '../audio/sound.ts';
import type { Wardrobe } from '../engine/actor.ts';
import { BODIES, type BodyFile, type BodyName, loadBody } from '../engine/body.ts';
import { EYES, Floor } from '../engine/floor.ts';
import { kitMaterial, loadSurfaces } from '../engine/materials.ts';
import { pickQuality, Stage } from '../engine/stage.ts';
import { LightVolume } from '../light/volume.ts';
import { heartbeat } from './heart.ts';
import { Input } from './input.ts';
import { LobbyScene } from './lobby.ts';
import { Play } from './play.ts';
import { myLevel, profile } from './profile.ts';
import { GuestSession, HostSession, type Session, share } from './session.ts';
import { settings } from './settings.ts';
import { hud, store } from './store.ts';
import { company, named, Together } from './together.ts';

export interface Result {
  snap: Snapshot;
  points: [string, number][];
  before: number;
  after: number;
}
export interface AppState {
  screen: 'load' | 'title' | 'lobby' | 'play' | 'results' | 'sorry';
  share: number;
  doing: string;
  settings: boolean;
  hard: number;
  result?: Result;
  sorry?: string;
  retry?: boolean;
  /** Why the player is back at the title. */
  problem?: string;
}
export const app = store<AppState>({
  screen: 'load',
  share: 0,
  doing: 'Waking the lift',
  settings: false,
  hard: 0,
});

const LOBBY_SEED = 3;
export const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]! >>> 1;

/** Holds everything that is loaded once, and changes between lobby and round. */
export class App {
  readonly canvas: HTMLCanvasElement;
  readonly light = new LightVolume();
  readonly sound = new Sound();
  readonly input: Input;
  readonly together: Together;
  stage!: Stage;
  wardrobe!: Wardrobe;
  floor?: Floor;
  lobby?: LobbyScene;
  play?: Play;
  frames = 0;
  #last = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.input = new Input(canvas);
    this.together = new Together(this.sound);
    this.together.onStart = (room, s) => {
      const session = new GuestSession(room);
      this.begin(s.seed, s.crew, async () => {
        room.set({ loaded: true });
        await session.ready;
        return session;
      });
    };
    this.together.onGone = (reason) => {
      app.set({ problem: reason });
      this.toLobby('title');
    };
    company.subscribe(() => this.#gather());
    heartbeat((dt) => {
      if (this.play?.o.session instanceof HostSession) this.play.o.session.tick(dt);
    });
    this.input.onLock = (locked) => hud.set({ locked });
  }

  /** The driver of the graphics card stopped. The picture cannot come back without a new start. */
  #lost() {
    this.stage.renderer.setAnimationLoop(null);
    this.input.unlock();
    this.together.leave();
    app.set({
      screen: 'sorry',
      sorry: 'The graphics card stopped. Your level is safe.',
      retry: true,
    });
  }

  async boot() {
    const q = new URLSearchParams(location.search);
    const wanted = (q.get('q') as never) ?? settings.get().quality;
    this.stage = new Stage(
      this.canvas,
      wanted === 'auto' ? await pickQuality() : wanted,
      this.light,
      q.has('gl'),
    );
    this.stage.renderer.onDeviceLost = () => this.#lost();
    this.stage.look.black.value = 0;
    const parts = { maps: 0, sound: 0, bodies: 0 };
    const tell = (k: keyof typeof parts, v: number) => {
      parts[k] = v;
      app.set({ share: parts.maps * 0.6 + parts.sound * 0.15 + parts.bodies * 0.15 });
    };
    const [maps, files] = await Promise.all([
      loadSurfaces((s) => tell('maps', s)),
      Promise.all(BODIES.map(async (n) => [n, await loadBody(n)] as const)).then((all) => {
        tell('bodies', 1);
        return Object.fromEntries(all) as Record<BodyName, BodyFile>;
      }),
      this.stage.start(),
      this.sound.load().then(() => tell('sound', 1)),
    ]);
    this.wardrobe = {
      maps,
      files,
      light: this.light,
      gear: kitMaterial(maps, this.light, { moves: true }),
      held: kitMaterial(maps, this.light, { moves: true, held: true }),
    };
    this.stage.camera.layers.enable(EYES);
    app.set({ doing: 'Baking the lamps', share: 0.92 });
    this.#resize();
    addEventListener('resize', this.#resize);
    settings.subscribe(() => {
      this.sound.volume = settings.get().volume;
    });
    this.sound.volume = settings.get().volume;
    for (const e of ['pointerdown', 'keydown'] as const)
      addEventListener(e, () => this.sound.wake());
    await this.toLobby('title');
    this.stage.renderer.setAnimationLoop((now: number) => this.#frame(now));
  }
  readonly #resize = () => this.stage.resize(innerWidth, innerHeight);

  #frame(now: number) {
    const dt = Math.min(0.1, (now - (this.#last || now)) / 1000);
    this.#last = now;
    this.play?.frame(dt);
    this.lobby?.frame(dt);
    const talking = this.together.frame(this.play, this.play?.o.session.snapshot);
    if (talking.join() !== hud.get().speaking.join()) hud.set({ speaking: talking });
    this.stage.render();
    this.frames++;
  }

  async #open(seed: number) {
    if (this.floor?.level.seed === seed) return this.floor;
    await this.light.load(seed);
    this.floor?.dispose();
    const { maps } = this.wardrobe;
    this.floor = new Floor(seed, maps, this.light, this.stage.tier.mirror);
    this.stage.scene.add(this.floor.group);
    return this.floor;
  }

  me(): PlayerInfo {
    const { name, outfit, ability } = profile.get();
    return { id: company.get().me, name: name || 'Night worker', outfit, ability };
  }

  async toLobby(screen: 'title' | 'lobby' | 'results') {
    this.play?.dispose();
    this.play = undefined;
    this.input.unlock();
    const floor = await this.#open(LOBBY_SEED);
    this.lobby?.dispose();
    this.lobby = new LobbyScene(this.stage, this.light, floor, this.wardrobe, this.sound);
    this.#gather();
    this.lobby.focus = screen === 'title' ? 0 : 0.7;
    app.set({ screen });
  }

  dress(part: { outfit?: string; ability?: AbilityId; name?: string }) {
    profile.set(part);
    this.together.dress(part);
    this.#gather();
  }
  /** Puts the crew into the lift. */
  #gather() {
    this.lobby?.crew(company.get().room?.crew ?? [this.me()]);
  }
  go(screen: 'title' | 'lobby') {
    if (this.lobby) this.lobby.focus = screen === 'title' ? 0 : 0.7;
    this.sound.here('tick', 0.6);
    app.set({ screen });
  }

  /** Starts a round alone. */
  async solo(seed = newSeed(), fixed = {}) {
    const me = this.me();
    const session = new HostSession(seed, [me], me.id, app.get().hard, fixed);
    await this.begin(seed, [me], async () => session);
  }

  /** The host starts a round for the whole room. */
  async start(room: Room, seed = newSeed()) {
    const { hard } = room.state;
    const crew = named(room.state.crew).map(({ id, name, outfit, ability }) => ({
      id,
      name,
      outfit,
      ability,
    }));
    room.start({ seed, hard, crew });
    await this.begin(seed, crew, async () => {
      app.set({ doing: 'Waiting for the others' });
      const late = performance.now() + 25_000;
      while (performance.now() < late && room.state.crew.some((m) => m.id !== room.me && !m.loaded))
        await new Promise((ok) => setTimeout(ok, 60));
      const here = crew.filter((c) => room.member(c.id));
      const session = new HostSession(seed, here, room.me, hard);
      share(session, room);
      return session;
    });
  }

  async begin(seed: number, crew: PlayerInfo[], open: () => Promise<Session>) {
    this.input.lock();
    app.set({ screen: 'load', doing: 'Going down', share: 0.4 });
    this.sound.here('lift-door', 0.6, 1, true);
    this.play?.dispose();
    this.play = undefined;
    this.lobby?.dispose();
    this.lobby = undefined;
    this.stage.look.black.value = 0;
    const floor = await this.#open(seed);
    this.together.lend(company.get().me);
    const session = await open();
    this.play = new Play({
      stage: this.stage,
      light: this.light,
      wardrobe: this.wardrobe,
      sound: this.sound,
      input: this.input,
      session,
      floor,
      crew,
      voices: this.together.voices,
      onMic: () => {
        if (this.together.room) this.together.talk(!company.get().mic);
      },
      onEnd: (snap) => setTimeout(() => this.#over(snap), 900),
    });
    app.set({ share: 0.8 });
    this.play.warm();
    this.sound.here('bell', 0.5, 1, true);
    app.set({ screen: 'play' });
  }

  async #over(snap: Snapshot) {
    const id = this.play?.o.session.me;
    const mine = snap.players.find((p) => p.id === id);
    const points = mine ? xpFor(mine.deeds) : [];
    const before = profile.get().xp;
    const after = before + points.reduce((s, [, p]) => s + p, 0);
    const p = profile.get();
    profile.set({
      xp: after,
      rounds: p.rounds + 1,
      escapes: p.escapes + Number(mine?.deeds.escaped ?? false),
      lies: p.lies + Number(mine?.deeds.foundLie ?? false),
    });
    app.set({ result: { snap, points, before, after } });
    this.together.voices.clear();
    if (this.together.room?.hosting) this.together.room.setRoom({ playing: false });
    await this.toLobby('results');
  }
  async leave() {
    this.together.leave();
    await this.toLobby('title');
  }
  get level() {
    return myLevel();
  }
}
