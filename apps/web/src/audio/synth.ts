/** All sounds of the game are made here from noise, sine waves and filters. */
export const RATE = 44100;
type Wave = Float32Array;

let seed = 7;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
  return (seed >>> 0) / 4294967296;
};
const white = () => rnd() * 2 - 1;
const TAU = Math.PI * 2;

function make(seconds: number, f: (t: number, i: number) => number): Wave {
  const out = new Float32Array(Math.floor(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = f(i / RATE, i);
  return out;
}
/** A resonant filter whose frequency may move. */
function filter(kind: 'low' | 'band' | 'high', q: number) {
  let a = 0;
  let b = 0;
  return (x: number, hz: number) => {
    const g = Math.tan((Math.PI * Math.min(hz, RATE * 0.45)) / RATE);
    const k = 1 / q;
    const h = 1 / (1 + g * (g + k));
    const high = (x - (g + k) * a - b) * h;
    const band = g * high + a;
    const low = g * band + b;
    a = g * high + band;
    b = g * band + low;
    return kind === 'low' ? low : kind === 'band' ? band * k : high;
  };
}
const fall = (t: number, s: number) => Math.exp(-t / s);
const rise = (t: number, s: number) => Math.min(1, t / s);
/** Slow random movement between -1 and 1. */
function drift(hz: number) {
  let from = white();
  let to = white();
  let p = 0;
  return () => {
    p += hz / RATE;
    if (p >= 1) {
      p -= 1;
      from = to;
      to = white();
    }
    const s = p * p * (3 - 2 * p);
    return from + (to - from) * s;
  };
}
function level(w: Wave, peak = 0.9): Wave {
  let m = 0;
  for (const v of w) m = Math.max(m, Math.abs(v));
  if (m) for (let i = 0; i < w.length; i++) w[i] = (w[i]! / m) * peak;
  return w;
}
/** Makes the end run into the start. */
function loop(w: Wave, seconds = 0.4): Wave {
  const n = Math.floor(seconds * RATE);
  const out = w.slice(0, w.length - n);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    out[i] = out[i]! * Math.sqrt(t) + w[w.length - n + i]! * Math.sqrt(1 - t);
  }
  return out;
}
/** Metal and wood ring with several partial tones. */
function ring(tones: [hz: number, gain: number, decay: number][]) {
  const phase = tones.map(() => rnd() * TAU);
  return (t: number) =>
    tones.reduce((s, [hz, g, d], i) => s + Math.sin(TAU * hz * t + phase[i]!) * g * fall(t, d), 0);
}

function step(weight: number, wet: number) {
  const lp = filter('low', 0.8);
  const bp = filter('band', 1.4);
  const slap = filter('band', 3);
  const hz = 620 + rnd() * 380;
  const low = 74 + rnd() * 18;
  const heel = 0.055 + rnd() * 0.025;
  return level(
    make(0.36, (t) => {
      const u = t - heel;
      const a = lp(white(), 300) * fall(t, 0.018) * 2;
      const thump = Math.sin(TAU * low * t * (1 - t)) * fall(t, 0.045) * weight;
      const toe = u > 0 ? bp(white(), hz) * fall(u, 0.03) * 0.8 : 0;
      const water = wet * slap(white(), 1500 + 1800 * t * 4) * fall(Math.max(0, t - 0.02), 0.05);
      return a + thump + toe + water;
    }),
    0.8,
  );
}

/** Wood or metal that sticks and slips: a row of small pulses drives a resonance. */
function creak(seconds: number, from: number, to: number, tone: number) {
  const r1 = filter('band', 18);
  const r2 = filter('band', 12);
  const r3 = filter('band', 9);
  const move = drift(7);
  let p = 0;
  return make(seconds, (t) => {
    const s = t / seconds;
    p += (from + (to - from) * s) * (1 + move() * 0.4);
    let pulse = 0;
    if (p >= RATE) {
      p -= RATE;
      pulse = 1 + rnd() * 0.6;
    }
    const x = pulse * 24 + white() * 0.05;
    const y = r1(x, tone) + r2(x, tone * 2.27) * 0.6 + r3(x, tone * 3.9) * 0.4;
    return y * Math.sin(Math.PI * Math.min(1, s * 1.05)) ** 0.5;
  });
}

const VOWEL = {
  a: [760, 1220, 2500],
  e: [480, 1850, 2550],
  i: [310, 2150, 2900],
  o: [450, 850, 2400],
  u: [330, 720, 2300],
  n: [250, 1050, 2150],
} as const;
type Vowel = keyof typeof VOWEL;
/** A voice from vocal cords and three formants. Rough makes it less human. */
function voice(
  notes: { v: Vowel; s: number; hz: number; gain?: number; air?: number }[],
  rough: number,
) {
  const f = [filter('band', 9), filter('band', 11), filter('band', 12)];
  const breath = filter('band', 1.2);
  const wobble = drift(5);
  const crack = drift(43);
  let p = 0;
  let sub = 0;
  const total = notes.reduce((a, n) => a + n.s, 0);
  const hz = [...VOWEL[notes[0]!.v]] as number[];
  let pitch = notes[0]!.hz;
  let loud = 0;
  let air = 0;
  return level(
    make(total + 0.25, (t) => {
      let at = 0;
      let n = notes[notes.length - 1]!;
      for (const o of notes) {
        if (t < at + o.s) {
          n = o;
          break;
        }
        at += o.s;
      }
      const k = 1 - Math.exp(-1 / (RATE * 0.032));
      VOWEL[n.v].forEach((x, i) => {
        hz[i] = hz[i]! + (x - hz[i]!) * k;
      });
      pitch += (n.hz - pitch) * k * 0.6;
      loud += ((t > total ? 0 : (n.gain ?? 1)) - loud) * k;
      air += ((n.air ?? 0.06) - air) * k;
      const now = pitch * (1 + wobble() * 0.025 + crack() * 0.05 * rough);
      p += now / RATE;
      sub += (now * 0.5) / RATE;
      p %= 1;
      sub %= 1;
      // The glottal pulse opens slowly and shuts quickly.
      const pulse =
        p < 0.62 ? Math.sin((p / 0.62) * Math.PI) ** 2 : -0.35 * (1 - (p - 0.62) / 0.38);
      const low = (sub < 0.5 ? 1 : -1) * 0.5 * rough;
      const x = (pulse - 0.2) * (1 + rough * crack() * 0.8) + low + breath(white(), 1800) * air * 4;
      return (
        (f[0]!(x, hz[0]!) + f[1]!(x, hz[1]!) * 0.65 + f[2]!(x, hz[2]!) * 0.32 + x * 0.03) * loud
      );
    }),
  );
}

export const CALLS = 6;
const calls: (() => Wave)[] = [
  // "Hello?" "Here!" "Come here" "Over here" "Hey" "Help me"
  () =>
    voice(
      [
        { v: 'e', s: 0.16, hz: 150, air: 0.4 },
        { v: 'o', s: 0.5, hz: 205 },
      ],
      0.25,
    ),
  () =>
    voice(
      [
        { v: 'i', s: 0.28, hz: 190, air: 0.3 },
        { v: 'a', s: 0.42, hz: 150 },
      ],
      0.3,
    ),
  () =>
    voice(
      [
        { v: 'a', s: 0.26, hz: 160, air: 0.2 },
        { v: 'n', s: 0.1, hz: 150, gain: 0.5 },
        { v: 'i', s: 0.26, hz: 170, air: 0.2 },
        { v: 'a', s: 0.4, hz: 125 },
      ],
      0.3,
    ),
  () =>
    voice(
      [
        { v: 'o', s: 0.24, hz: 165 },
        { v: 'a', s: 0.16, hz: 155 },
        { v: 'i', s: 0.3, hz: 185, air: 0.25 },
        { v: 'a', s: 0.36, hz: 135 },
      ],
      0.25,
    ),
  () =>
    voice(
      [
        { v: 'e', s: 0.2, hz: 175, air: 0.35 },
        { v: 'i', s: 0.4, hz: 220 },
      ],
      0.3,
    ),
  () =>
    voice(
      [
        { v: 'e', s: 0.36, hz: 215, air: 0.3 },
        { v: 'n', s: 0.12, hz: 190, gain: 0.45 },
        { v: 'i', s: 0.55, hz: 165 },
      ],
      0.45,
    ),
];

function scream(seconds: number, high: number) {
  const f = [filter('band', 5), filter('band', 6), filter('band', 7)];
  const tear = drift(90);
  const move = drift(9);
  let a = 0;
  let b = 0;
  return level(
    make(seconds, (t) => {
      const s = t / seconds;
      const hz =
        high * (0.7 + 0.45 * Math.sin(Math.min(1, s * 1.6) * Math.PI * 0.62)) * (1 + move() * 0.12);
      a = (a + hz / RATE) % 1;
      b = (b + (hz * 1.483) / RATE) % 1;
      const x = (a * 2 - 1 + (b * 2 - 1) * 0.7) * (0.6 + 0.6 * tear()) + white() * 0.5;
      const y = f[0]!(x, 950 + 700 * s) + f[1]!(x, 2300 + move() * 500) + f[2]!(x, 3700) * 0.7;
      return Math.tanh(y * 2.4) * rise(t, 0.03) * Math.min(1, (seconds - t) / 0.35);
    }),
  );
}

/** Every sound by its name. Several takes of one sound never play twice in a row. */
export const SOUNDS: Record<string, (() => Wave)[]> = {
  step: Array.from({ length: 6 }, () => () => step(0.7, 0.1)),
  bare: Array.from({ length: 6 }, () => () => step(1.5, 0.9)),
  'door-open': [0, 1, 2].map((i) => () => {
    const w = creak(0.95 + i * 0.15, 26 + i * 6, 70 + i * 18, 420 + i * 130);
    const latch = ring([
      [1900, 0.7, 0.012],
      [860, 0.8, 0.02],
    ]);
    return level(w.map((v, k) => v * 0.6 + latch(k / RATE) * 14) as Wave, 0.55);
  }),
  'door-close': [0, 1].map(() => () => {
    const lp = filter('low', 1);
    const latch = ring([
      [1500, 0.35, 0.03],
      [640, 0.5, 0.05],
    ]);
    return level(
      make(0.7, (t) => {
        const u = t - 0.07;
        return (
          lp(white(), 260) * fall(t, 0.09) * 3 +
          Math.sin(TAU * 58 * t) * fall(t, 0.13) * 1.5 +
          (u > 0 ? latch(u) : 0)
        );
      }),
    );
  }),
  locker: [0, 1].map(() => () => {
    const r = ring([
      [310, 0.8, 0.12],
      [523, 0.6, 0.16],
      [1240, 0.4, 0.1],
      [2110, 0.25, 0.07],
    ]);
    const lp = filter('low', 1);
    return level(
      make(
        0.8,
        (t) => r(t) + (t > 0.16 ? r(t - 0.16) * 0.6 : 0) + lp(white(), 900) * fall(t, 0.03),
      ),
      0.7,
    );
  }),
  fuse: [
    () => {
      const r = ring([
        [3100, 0.5, 0.09],
        [4720, 0.4, 0.06],
        [1750, 0.4, 0.05],
      ]);
      return level(
        make(0.45, (t) => r(t) + (t > 0.09 ? r(t - 0.09) * 0.5 : 0)),
        0.5,
      );
    },
  ],
  insert: [
    () => {
      const r = ring([
        [420, 0.8, 0.06],
        [980, 0.5, 0.05],
      ]);
      const bp = filter('band', 2);
      return level(
        make(1.6, (t) => {
          const buzz = Math.sign(Math.sin(TAU * 50 * t)) * 0.12 + Math.sin(TAU * 100 * t) * 0.3;
          const zap = t > 0.1 && t < 0.32 ? bp(white(), 3200) * (rnd() > 0.6 ? 1.6 : 0.1) : 0;
          return r(t) + (t > 0.1 ? r(t - 0.1) + buzz * fall(t - 0.1, 0.5) + zap : 0);
        }),
      );
    },
  ],
  switch: [
    () => {
      const r = ring([
        [2300, 0.6, 0.012],
        [1150, 0.6, 0.018],
      ]);
      return level(
        make(0.14, (t) => r(t) + (t > 0.045 ? r(t - 0.045) * 0.6 : 0)),
        0.4,
      );
    },
  ],
  bell: [
    () => {
      const r = ring([
        [1046, 0.6, 1.1],
        [2093, 0.3, 0.6],
        [2794, 0.24, 0.5],
        [4240, 0.12, 0.3],
      ]);
      return level(
        make(2.4, (t) => r(t) + (t > 0.55 ? r(t - 0.55) * 0.8 : 0)),
        0.7,
      );
    },
  ],
  'lift-door': [
    () => {
      const lp = filter('low', 1.2);
      const bp = filter('band', 4);
      const end = ring([
        [92, 1.4, 0.2],
        [240, 0.6, 0.12],
        [610, 0.3, 0.09],
      ]);
      return level(
        make(2, (t) => {
          const roll =
            t < 1.35
              ? lp(white(), 420) * 0.9 + bp(white(), 1300 + 300 * Math.sin(t * 30)) * 0.3
              : 0;
          return roll * rise(t, 0.12) + (t > 1.3 ? end(t - 1.3) : 0);
        }),
      );
    },
  ],
  generator: [
    () => {
      const lp = filter('low', 1);
      let p = 0;
      return level(
        make(4.2, (t) => {
          const speed = 9 + 17 * Math.min(1, t / 1.6);
          p = (p + speed / RATE) % 1;
          const puff = Math.exp(-p * 9) * (0.8 + rnd() * 0.3);
          return (
            (Math.sin(TAU * 52 * t) * puff * 1.6 + lp(white(), 700) * puff) *
            rise(t, 0.2) *
            Math.min(1, (4.2 - t) / 1.2)
          );
        }),
      );
    },
  ],
  wedge: [
    () => {
      const lp = filter('low', 1);
      return level(
        make(0.6, (t) =>
          [0, 0.17, 0.33].reduce((s, a) => {
            const u = t - a;
            return u < 0
              ? s
              : s +
                  Math.sin(TAU * 190 * u) * fall(u, 0.035) +
                  lp(white(), 1500) * fall(u, 0.012) * 0.5;
          }, 0),
        ),
      );
    },
  ],
  flash: [
    () => {
      const hp = filter('high', 1);
      return level(
        make(
          1.3,
          (t) =>
            hp(white(), 2500) * fall(t, 0.02) +
            Math.sin(TAU * (900 + 5200 * t) * t) * 0.09 * Math.min(1, (1.3 - t) * 3),
        ),
        0.6,
      );
    },
  ],
  hiss: [
    () => {
      const bp = filter('band', 1.6);
      const gate = drift(38);
      return level(
        make(
          1.4,
          (t) => bp(white(), 2600 - 900 * t) * (0.65 + 0.5 * gate()) * rise(t, 0.06) * fall(t, 0.5),
        ),
      );
    },
  ],
  hunt: [() => scream(1.5, 330), () => scream(1.7, 285)],
  caught: [
    () => {
      const a = scream(1.9, 610);
      const lp = filter('low', 1);
      return level(
        make(1.9, (t, i) => {
          const hit =
            Math.sin(TAU * (70 - 22 * t) * t) * fall(t, 0.5) * 2 +
            lp(white(), 3000) * fall(t, 0.06) * 2;
          const chord = [233, 247, 349, 370, 523, 554].reduce(
            (s, hz) => s + (((hz * t) % 1) - 0.5) * 0.35,
            0,
          );
          return Math.tanh(a[i]! * 1.2 + hit + chord * fall(t, 0.7));
        }),
        0.98,
      );
    },
  ],
  wrong: [
    () =>
      level(
        make(3.2, (t) => {
          const on = (t * 1.25) % 1 < 0.62 ? 1 : 0;
          const hz = on ? 392 : 311;
          return (
            Math.tanh(3 * (Math.sin(TAU * hz * t) + Math.sin(TAU * hz * 1.5 * t) * 0.4)) *
            Math.min(1, (3.2 - t) * 2)
          );
        }),
        0.45,
      ),
  ],
  heart: [
    () => {
      const lp = filter('low', 1);
      return level(
        make(0.62, (t) => {
          const beat = (u: number, g: number) =>
            u < 0 ? 0 : Math.sin(TAU * 47 * u * (1 - u * 0.8)) * fall(u, 0.06) * g;
          return lp(beat(t, 1) + beat(t - 0.21, 0.7), 160);
        }),
      );
    },
  ],
  sting: [0, 1, 2].map((i) => () => {
    const bp = filter('band', 6);
    const hz = [98, 116, 87][i]!;
    return level(
      make(3.4, (t) => {
        const s = rise(t, 1.5) * Math.min(1, (3.4 - t) / 1.4);
        const x =
          ((hz * t) % 1) -
          0.5 +
          (((hz * 1.06 * t) % 1) - 0.5) +
          (((hz * 1.498 * t) % 1) - 0.5) * 0.5;
        return (bp(x, 260 + 500 * s) + bp(white(), 700) * 0.06) * s;
      }),
      0.6,
    );
  }),
  tick: [
    () => {
      const r = ring([
        [1320, 0.5, 0.02],
        [2640, 0.3, 0.012],
      ]);
      return level(make(0.08, r), 0.25);
    },
  ],
  drip: [0, 1, 2].map(
    (i) => () =>
      level(
        make(0.4, (t) => Math.sin(TAU * (900 + i * 170 + 2600 * t) * t) * fall(t, 0.035)),
        0.35,
      ),
  ),
  call: calls,
  // Loops.
  room: [
    () => {
      const lp = filter('low', 0.7);
      const bp = filter('band', 5);
      const slow = drift(0.4);
      return loop(
        level(
          make(9, (t) => {
            const hum =
              Math.sin(TAU * 50 * t) * 0.22 +
              Math.sin(TAU * 100 * t) * 0.12 +
              Math.sin(TAU * 36.7 * t) * 0.3;
            const wind =
              lp(white(), 150 + 60 * slow()) * 2.2 + bp(white(), 420 + 130 * slow()) * 0.22;
            return hum + wind;
          }),
          0.5,
        ),
        1.5,
      );
    },
  ],
  lamp: [
    () => {
      const bp = filter('band', 3);
      const d = drift(13);
      return loop(
        level(
          make(
            3,
            (t) =>
              bp(Math.sign(Math.sin(TAU * 100 * t)) + white() * 0.12, 2300) * (0.8 + 0.3 * d()),
          ),
          0.3,
        ),
      );
    },
  ],
  breath: [
    () => {
      const bp = filter('band', 2.4);
      const throat = filter('band', 6);
      const gate = drift(31);
      return loop(
        level(
          make(5.6, (t) => {
            const p = (t % 2.8) / 2.8;
            const into = p < 0.42;
            const s = into
              ? Math.sin((p / 0.42) * Math.PI)
              : Math.sin(((p - 0.42) / 0.58) * Math.PI);
            const air = bp(white(), into ? 1500 : 850) * s;
            const rattle = throat(gate() > 0.25 ? white() * 1.6 : 0, into ? 300 : 210) * s;
            return air + rattle * 1.2;
          }),
          0.7,
        ),
        0.05,
      );
    },
  ],
  static: [
    () => {
      const bp = filter('band', 0.8);
      const d = drift(17);
      return loop(
        level(
          make(
            3,
            (t) => bp(white(), 3800) * (0.7 + 0.4 * d()) + Math.sin(TAU * 15625 * 0.5 * t) * 0.03,
          ),
          0.3,
        ),
      );
    },
  ],
  motor: [
    () => {
      const lp = filter('low', 1);
      return loop(
        level(
          make(
            4,
            (t) =>
              Math.sin(TAU * 41 * t) +
              Math.sin(TAU * 82 * t) * 0.5 +
              lp(white(), 240) * 1.4 +
              Math.sin(TAU * 247 * t) * 0.06,
          ),
          0.5,
        ),
      );
    },
  ],
};

/** The echo of long tiled corridors. */
export function echo(seconds = 2.3): [Wave, Wave] {
  const side = () => {
    const lp = filter('low', 0.7);
    return level(
      make(seconds, (t) => {
        const early = t < 0.09 && rnd() > 0.994 ? white() * 5 : 0;
        return lp(
          white() * fall(t, seconds / 5) * rise(t, 0.012) + early,
          5200 * fall(t, 1.1) + 500,
        );
      }),
      0.6,
    );
  };
  return [side(), side()];
}
