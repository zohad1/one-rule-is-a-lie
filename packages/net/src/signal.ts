import { RealtimeClient } from '@supabase/realtime-js';

/** A way to reach everybody who knows the code. It introduces the browsers to each other. */
export interface Signal {
  readonly ready: Promise<void>;
  send(data: unknown): void;
  onData: (data: unknown) => void;
  close(): void;
}

/** Tabs of one browser. Good for tests and for trying the game without the internet. */
export function tabSignal(code: string): Signal {
  const c = new BroadcastChannel(`lie-${code}`);
  const out: Signal = {
    ready: Promise.resolve(),
    send: (d) => c.postMessage(d),
    onData: () => {},
    close: () => c.close(),
  };
  c.onmessage = (e) => out.onData(e.data);
  return out;
}

export function supabaseSignal(url: string, key: string, code: string): Signal {
  const client = new RealtimeClient(`${url.replace(/^http/, 'ws')}/realtime/v1`, {
    params: { apikey: key },
  });
  const channel = client.channel(`lie-${code}`, {
    config: { broadcast: { self: false, ack: false } },
  });
  const out: Signal = {
    ready: new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error('The meeting point did not answer.')), 12_000);
      channel
        .on('broadcast', { event: 'm' }, ({ payload }) => out.onData(payload))
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(late);
            ok();
          } else if (status === 'CHANNEL_ERROR') no(new Error('The meeting point is closed.'));
        });
    }),
    send: (payload) => {
      channel.send({ type: 'broadcast', event: 'm', payload });
    },
    onData: () => {},
    close: () => {
      client.disconnect();
    },
  };
  return out;
}
