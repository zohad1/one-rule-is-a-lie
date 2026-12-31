/**
 * Browsers stop drawing in a hidden tab. If that is the tab of the host, the round would stop for
 * all friends. A worker is not stopped, so its clock keeps the round alive.
 */
export function heartbeat(beat: (dt: number) => void) {
  const url = URL.createObjectURL(
    new Blob(['setInterval(() => postMessage(0), 33)'], { type: 'text/javascript' }),
  );
  let worker: Worker | undefined;
  let last = 0;
  const change = () => {
    worker?.terminate();
    worker = undefined;
    if (!document.hidden) return;
    last = performance.now();
    worker = new Worker(url);
    worker.onmessage = () => {
      const now = performance.now();
      beat((now - last) / 1000);
      last = now;
    };
  };
  document.addEventListener('visibilitychange', change);
}
