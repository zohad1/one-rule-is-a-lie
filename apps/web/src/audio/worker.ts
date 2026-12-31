import { echo, SOUNDS } from './synth.ts';

/** Makes all sounds away from the main thread. */
self.onmessage = () => {
  const all = Object.entries(SOUNDS).map(
    ([name, takes]) => [name, takes.map((f) => f())] as [string, Float32Array[]],
  );
  const hall = echo();
  postMessage({ all, hall }, {
    transfer: [...all.flatMap(([, w]) => w.map((x) => x.buffer)), ...hall.map((x) => x.buffer)],
  } as never);
};
