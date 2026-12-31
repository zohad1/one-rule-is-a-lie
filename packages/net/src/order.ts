/** Messages that must arrive, all of them and in order, even if the way changes in between. */
export interface Numbered {
  n: number;
  m: unknown;
}

const KEPT = 400;

export class OrderOut {
  #n = 0;
  #kept: Numbered[] = [];
  wrap(m: unknown): Numbered {
    const out = { n: ++this.#n, m };
    this.#kept.push(out);
    if (this.#kept.length > KEPT) this.#kept.shift();
    return out;
  }
  get last() {
    return this.#n;
  }
  /** Everything from this number on, for somebody who missed something. */
  from(n: number) {
    return this.#kept.filter((o) => o.n >= n);
  }
}

export class OrderIn {
  #next = 1;
  #early = new Map<number, unknown>();

  /** Gives back what can be read now. */
  take({ n, m }: Numbered): unknown[] {
    if (n < this.#next) return [];
    this.#early.set(n, m);
    const out: unknown[] = [];
    while (this.#early.has(this.#next)) {
      out.push(this.#early.get(this.#next));
      this.#early.delete(this.#next++);
    }
    return out;
  }
  /** The number that is missing, if the other side has sent up to `last`. */
  missing(last: number) {
    return last >= this.#next ? this.#next : undefined;
  }
}
