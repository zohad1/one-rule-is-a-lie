import { meter } from './sound.ts';

/** One spoken line, small enough to send to the friends. */
export interface Line {
  type: string;
  data: string;
}

/** The microphone. It is used only after the player asked for it. */
export class Mic {
  readonly #ctx: AudioContext;
  #stream?: MediaStream;
  #level?: () => number;

  constructor(ctx: AudioContext) {
    this.#ctx = ctx;
  }
  async open() {
    if (this.#stream) return;
    this.#stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.#level = meter(this.#ctx, this.#ctx.createMediaStreamSource(this.#stream));
  }
  get track() {
    return this.#stream?.getAudioTracks()[0] ?? null;
  }
  get on() {
    return this.track?.enabled ?? false;
  }
  set on(v: boolean) {
    if (this.track) this.track.enabled = v;
  }
  get level() {
    return this.on ? (this.#level?.() ?? 0) : 0;
  }

  async record(ms: number): Promise<Line> {
    await this.open();
    const was = this.on;
    this.on = true;
    const r = new MediaRecorder(this.#stream!, { audioBitsPerSecond: 16_000 });
    const parts: Blob[] = [];
    r.ondataavailable = (e) => parts.push(e.data);
    const done = new Promise((ok) => {
      r.onstop = ok;
    });
    r.start();
    setTimeout(() => r.stop(), ms);
    await done;
    this.on = was;
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    let text = '';
    for (const b of bytes) text += String.fromCharCode(b);
    return { type: r.mimeType, data: btoa(text) };
  }
  close() {
    for (const t of this.#stream?.getTracks() ?? []) t.stop();
    this.#stream = undefined;
    this.#level = undefined;
  }
}

/** Cuts the silence around the words and makes every voice equally loud. */
export function tidy(wave: Float32Array, rate: number): Float32Array {
  const peak = wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (peak < 0.01) return new Float32Array(0);
  const floor = peak * 0.08;
  const from = Math.max(0, wave.findIndex((v) => Math.abs(v) > floor) - rate * 0.03);
  const to = Math.min(wave.length, wave.findLastIndex((v) => Math.abs(v) > floor) + rate * 0.12);
  const out = wave.slice(from, to);
  const edge = Math.min(out.length / 2, rate * 0.01);
  for (let i = 0; i < out.length; i++)
    out[i]! *= (0.8 / peak) * Math.min(1, i / edge, (out.length - i) / edge);
  return out;
}

export async function decode(ctx: AudioContext, line: Line): Promise<AudioBuffer | undefined> {
  try {
    const bytes = Uint8Array.from(atob(line.data), (c) => c.charCodeAt(0));
    const raw = await ctx.decodeAudioData(bytes.buffer);
    const wave = tidy(raw.getChannelData(0), raw.sampleRate);
    // Too short to be a word.
    if (wave.length < raw.sampleRate * 0.12) return;
    const b = ctx.createBuffer(1, wave.length, raw.sampleRate);
    b.copyToChannel(wave as never, 0);
    return b;
  } catch {
    return;
  }
}
