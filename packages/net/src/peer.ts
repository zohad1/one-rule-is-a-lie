export type Kind = 'fast' | 'sure';
export type Handshake =
  { t: 'sdp'; d: RTCSessionDescriptionInit } | { t: 'ice'; c: RTCIceCandidateInit };

export interface PeerOptions {
  /** Exactly one side makes the offer. */
  offers: boolean;
  ice: RTCIceServer[];
  send(h: Handshake): void;
  onData(kind: Kind, text: string): void;
  onTrack(stream: MediaStream): void;
  onOpen(open: boolean): void;
}

/** One direct connection: a fast lane that may lose packets, a sure lane, and one voice. */
export class Peer {
  readonly #o: PeerOptions;
  readonly #pc: RTCPeerConnection;
  readonly #lanes: Record<Kind, RTCDataChannel>;
  #voice?: RTCRtpSender;
  #track: MediaStreamTrack | null = null;
  #early: RTCIceCandidateInit[] = [];
  #todo: Promise<void> = Promise.resolve();

  constructor(o: PeerOptions) {
    this.#o = o;
    const pc = new RTCPeerConnection({ iceServers: o.ice });
    this.#pc = pc;
    const lane = (label: Kind, id: number, extra = {}) => {
      const c = pc.createDataChannel(label, { negotiated: true, id, ...extra });
      c.onmessage = (e) => o.onData(label, e.data as string);
      c.onopen = c.onclose = () => o.onOpen(this.open);
      return c;
    };
    this.#lanes = {
      fast: lane('fast', 0, { ordered: false, maxRetransmits: 0 }),
      sure: lane('sure', 1),
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) o.send({ t: 'ice', c: e.candidate.toJSON() });
    };
    pc.ontrack = (e) => o.onTrack(e.streams[0] ?? new MediaStream([e.track]));
    pc.onconnectionstatechange = () => {
      o.onOpen(this.open);
      if (pc.connectionState === 'failed' && o.offers) this.#offer(true);
    };
    if (o.offers) {
      // The place for a voice exists from the start, so a microphone needs no second handshake.
      this.#voice = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      this.#offer();
    }
  }

  get open() {
    return (
      this.#pc.connectionState === 'connected' &&
      this.#lanes.fast.readyState === 'open' &&
      this.#lanes.sure.readyState === 'open'
    );
  }
  send(kind: Kind, text: string) {
    const c = this.#lanes[kind];
    // A slow line must not collect old positions.
    if (kind === 'fast' && c.bufferedAmount > 20_000) return;
    c.send(text);
  }
  voice(track: MediaStreamTrack | null) {
    this.#track = track;
    void this.#voice?.replaceTrack(track);
  }

  #offer(iceRestart = false) {
    this.#next(async () => {
      await this.#pc.setLocalDescription(await this.#pc.createOffer({ iceRestart }));
      this.#o.send({ t: 'sdp', d: this.#pc.localDescription!.toJSON() });
    });
  }
  handle(h: Handshake) {
    this.#next(async () => {
      const pc = this.#pc;
      if (h.t === 'ice') {
        if (pc.remoteDescription) await pc.addIceCandidate(h.c);
        else this.#early.push(h.c);
        return;
      }
      await pc.setRemoteDescription(h.d);
      for (const c of this.#early.splice(0)) await pc.addIceCandidate(c);
      if (h.d.type !== 'offer') return;
      const audio = pc.getTransceivers()[0];
      if (audio) {
        audio.direction = 'sendrecv';
        this.#voice = audio.sender;
        await audio.sender.replaceTrack(this.#track);
      }
      await pc.setLocalDescription(await pc.createAnswer());
      this.#o.send({ t: 'sdp', d: pc.localDescription!.toJSON() });
    });
  }
  /** One step of the handshake after the other. */
  #next(job: () => Promise<void>) {
    this.#todo = this.#todo.then(job).catch((e: unknown) => {
      if (this.#pc.connectionState !== 'closed') console.warn('Handshake:', e);
    });
  }
  close() {
    this.#pc.onconnectionstatechange = null;
    for (const c of Object.values(this.#lanes)) c.onclose = null;
    this.#pc.close();
  }
}
