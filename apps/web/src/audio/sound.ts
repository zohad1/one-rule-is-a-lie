import { CELL, COLS, cellAt, inside, type Level, sees, soundField } from '@lie/sim';
import { RATE } from './synth.ts';

export interface Heard {
  gain: number;
  /** Direction the sound seems to come from, in the world. */
  dx: number;
  dz: number;
  /** Everything above is swallowed by walls and doors. */
  cut: number;
}
/**
 * Sound walks around corners. The field holds the way from the ear to every cell; from the source
 * we follow it back until the ear has a free line. From there the sound seems to come.
 */
export function hear(
  level: Level,
  field: Float32Array,
  shut: Uint8Array,
  ear: { x: number; z: number },
  x: number,
  z: number,
  reach: number,
): Heard {
  if (!inside(x, z)) return { gain: 0, dx: 0, dz: 0, cut: 400 };
  const straight = Math.hypot(x - ear.x, z - ear.z);
  let c = cellAt(x, z);
  const way = Math.max(straight, Math.min(field[c]!, 90));
  let [px, pz] = [x, z];
  if (!sees(level, ear.x, ear.z, x, z, shut))
    for (let k = 0; k < 200; k++) {
      let best = c;
      for (const o of [1, -1, COLS, -COLS, COLS + 1, COLS - 1, 1 - COLS, -COLS - 1])
        if (field[c + o]! < field[best]!) best = c + o;
      if (best === c) break;
      c = best;
      px = ((c % COLS) + 0.5) * CELL;
      pz = (Math.floor(c / COLS) + 0.5) * CELL;
      if (k % 3 === 0 && sees(level, ear.x, ear.z, px, pz, shut)) break;
    }
  const around = Math.max(0, way - straight);
  const d = Math.hypot(px - ear.x, pz - ear.z) || 1;
  const gain =
    way > reach * 1.5 ? 0 : (1 / (1 + (way / 2.2) ** 1.5)) * Math.min(1, 3 - (2 * way) / reach);
  return {
    gain: Math.max(0, gain),
    dx: (px - ear.x) / d,
    dz: (pz - ear.z) / d,
    cut: Math.max(380, 16000 * Math.exp(-around * 0.32 - way * 0.05)),
  };
}

interface Voice {
  x: number;
  z: number;
  reach: number;
  gain: number;
  out: GainNode;
  low: BiquadFilterNode;
  pan: PannerNode;
}
export interface LoopHandle {
  set(o: { x?: number; z?: number; gain?: number; rate?: number }): void;
  stop(fade?: number): void;
}

export class Sound {
  readonly ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: RATE });
  readonly #master = this.ctx.createGain();
  readonly #hall = this.ctx.createConvolver();
  readonly #dry = this.ctx.createGain();
  #takes = new Map<string, AudioBuffer[]>();
  #last = new Map<string, number>();
  #voices = new Set<Voice>();
  #level?: Level;
  #shut: Uint8Array = new Uint8Array(0);
  #field?: Float32Array;
  #ear = { x: 0, z: 0 };
  #fieldAt = 0;

  constructor() {
    const press = this.ctx.createDynamicsCompressor();
    press.threshold.value = -14;
    press.ratio.value = 5;
    const wet = this.ctx.createGain();
    wet.gain.value = 0.42;
    this.#dry.connect(this.#master);
    this.#hall.connect(wet).connect(this.#master);
    this.#master.connect(press).connect(this.ctx.destination);
  }

  async load() {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const data = await new Promise<{ all: [string, Float32Array[]][]; hall: Float32Array[] }>(
      (done, fail) => {
        worker.onmessage = (e) => done(e.data);
        worker.onerror = fail;
        worker.postMessage(0);
      },
    );
    worker.terminate();
    const buffer = (...sides: Float32Array[]) => {
      const b = this.ctx.createBuffer(sides.length, sides[0]!.length, RATE);
      sides.forEach((s, i) => {
        b.copyToChannel(s as never, i);
      });
      return b;
    };
    for (const [name, takes] of data.all)
      this.#takes.set(
        name,
        takes.map((w) => buffer(w)),
      );
    this.#hall.buffer = buffer(...data.hall);
  }

  /** Browsers allow sound only after a click. */
  wake() {
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }
  set volume(v: number) {
    this.#master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  place(level: Level, shut: Uint8Array) {
    this.#level = level;
    this.#shut = shut;
    this.#field = undefined;
  }

  /** Moves the ears. */
  listen(x: number, y: number, z: number, yaw: number) {
    this.#ear = { x, z };
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    const set = (p: AudioParam | undefined, v: number) => p?.setTargetAtTime(v, t, 0.02);
    set(l.forwardX, -Math.sin(yaw));
    set(l.forwardZ, -Math.cos(yaw));
    set(l.positionX, 0);
    void y;
    if (!this.#level || !inside(x, z)) return;
    if (!this.#field || t - this.#fieldAt > 0.2) {
      this.#field = soundField(this.#level, x, z, this.#shut, 34);
      this.#fieldAt = t;
      for (const v of this.#voices) this.#steer(v, 0.09);
    }
  }

  #steer(v: Voice, soft: number) {
    const t = this.ctx.currentTime;
    const h =
      this.#level && this.#field
        ? hear(this.#level, this.#field, this.#shut, this.#ear, v.x, v.z, v.reach)
        : { gain: 1, dx: 0, dz: 0, cut: 16000 };
    v.out.gain.setTargetAtTime(h.gain * v.gain, t, soft);
    v.low.frequency.setTargetAtTime(h.cut, t, soft);
    v.pan.positionX.setTargetAtTime(h.dx, t, soft);
    v.pan.positionZ.setTargetAtTime(h.dz, t, soft);
  }
  #voice(x: number, z: number, reach: number, gain: number): Voice {
    const out = this.ctx.createGain();
    const low = this.ctx.createBiquadFilter();
    const pan = this.ctx.createPanner();
    pan.panningModel = 'HRTF';
    pan.rolloffFactor = 0;
    out.gain.value = 0;
    low.type = 'lowpass';
    low.connect(out).connect(pan);
    pan.connect(this.#dry);
    pan.connect(this.#hall);
    const v = { x, z, reach, gain, out, low, pan };
    this.#voices.add(v);
    this.#steer(v, 0.001);
    return v;
  }
  #drop(v: Voice) {
    this.#voices.delete(v);
    v.pan.disconnect();
  }
  #take(name: string) {
    const all = this.#takes.get(name);
    if (!all?.length) return;
    let i = Math.floor(Math.random() * all.length);
    if (i === this.#last.get(name)) i = (i + 1) % all.length;
    this.#last.set(name, i);
    return all[i]!;
  }

  /** A sound at a place. */
  at(
    name: string,
    x: number,
    z: number,
    o: { gain?: number; reach?: number; rate?: number; take?: AudioBuffer } = {},
  ) {
    const buffer = o.take ?? this.#take(name);
    if (!buffer) return;
    const v = this.#voice(x, z, o.reach ?? 16, o.gain ?? 1);
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = (o.rate ?? 1) * (0.94 + Math.random() * 0.12);
    s.connect(v.low);
    s.onended = () => this.#drop(v);
    s.start();
    return v;
  }
  callTake(line: number) {
    return this.#takes.get('call')?.[line];
  }

  /** A sound in the head, without a place. */
  here(name: string, gain = 1, rate = 1, echo = false) {
    const buffer = this.#take(name);
    if (!buffer) return;
    const s = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    s.buffer = buffer;
    s.playbackRate.value = rate;
    g.gain.value = gain;
    s.connect(g).connect(this.#dry);
    if (echo) g.connect(this.#hall);
    s.start();
  }

  loop(name: string, gain: number, place?: { x: number; z: number; reach: number }): LoopHandle {
    const s = this.ctx.createBufferSource();
    s.buffer = this.#take(name) ?? null;
    s.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.4);
    s.connect(g);
    const v = place ? this.#voice(place.x, place.z, place.reach, 1) : undefined;
    g.connect(v ? v.low : this.#dry);
    s.start(0, Math.random() * (s.buffer?.duration ?? 0));
    return {
      set: (o) => {
        const t = this.ctx.currentTime;
        if (o.gain !== undefined) g.gain.setTargetAtTime(o.gain, t, 0.12);
        if (o.rate !== undefined) s.playbackRate.setTargetAtTime(o.rate, t, 0.1);
        if (v && o.x !== undefined && o.z !== undefined) {
          v.x = o.x;
          v.z = o.z;
        }
      },
      stop: (fade = 0.3) => {
        g.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3);
        s.stop(this.ctx.currentTime + fade);
        s.onended = () => {
          g.disconnect();
          if (v) this.#drop(v);
        };
      },
    };
  }

  /** Plays a live stream, like the voice of a friend, at a place. */
  stream(stream: MediaStream, reach = 20) {
    // Chrome gives out no sound from a connection until an element plays it, even a silent one.
    const silent = new Audio();
    silent.srcObject = stream;
    silent.muted = true;
    silent.play().catch(() => {});
    const s = this.ctx.createMediaStreamSource(stream);
    const v = this.#voice(0, 0, reach, 1.6);
    const ear = meter(this.ctx, s);
    s.connect(v.low);
    return {
      level: ear,
      set: (x: number, z: number, gain = 1.6) => {
        v.x = x;
        v.z = z;
        v.gain = gain;
      },
      stop: () => {
        silent.srcObject = null;
        s.disconnect();
        this.#drop(v);
      },
    };
  }
  get ear() {
    return this.#ear;
  }
}

/** Says how loud something is right now, from 0 to about 0.5. */
export function meter(ctx: AudioContext, from: AudioNode) {
  const a = ctx.createAnalyser();
  a.fftSize = 512;
  from.connect(a);
  const data = new Float32Array(a.fftSize);
  return () => {
    a.getFloatTimeDomainData(data);
    return Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
  };
}
