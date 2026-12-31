/** Keyboard and mouse. Codes are places on the keyboard, so WASD also works on other layouts. */
export class Input {
  readonly down = new Set<string>();
  #hit = new Set<string>();
  #dx = 0;
  #dy = 0;
  wheel = 0;
  locked = false;
  onLock?: (locked: boolean) => void;
  readonly #canvas: HTMLElement;
  readonly #off = new AbortController();

  constructor(canvas: HTMLElement) {
    this.#canvas = canvas;
    const o = { signal: this.#off.signal };
    addEventListener(
      'keydown',
      (e) => {
        if (e.target instanceof HTMLInputElement) return;
        if (this.locked && (e.code === 'Tab' || e.code === 'Space' || e.ctrlKey))
          e.preventDefault();
        if (!e.repeat) this.#hit.add(e.code);
        this.down.add(e.code);
      },
      o,
    );
    addEventListener('keyup', (e) => this.down.delete(e.code), o);
    addEventListener('blur', () => this.down.clear(), o);
    addEventListener(
      'mousemove',
      (e) => {
        if (!this.locked) return;
        // Some browsers send one huge jump after the pointer was caught.
        if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
        this.#dx += e.movementX;
        this.#dy += e.movementY;
      },
      o,
    );
    addEventListener(
      'mousedown',
      (e) => {
        if (!this.locked) return;
        this.#hit.add(`Mouse${e.button}`);
        this.down.add(`Mouse${e.button}`);
      },
      o,
    );
    addEventListener('mouseup', (e) => this.down.delete(`Mouse${e.button}`), o);
    addEventListener(
      'wheel',
      (e) => {
        if (this.locked) this.wheel += Math.sign(e.deltaY);
      },
      { ...o, passive: true },
    );
    document.addEventListener(
      'pointerlockchange',
      () => {
        this.locked = document.pointerLockElement === canvas;
        if (!this.locked) this.down.clear();
        this.onLock?.(this.locked);
      },
      o,
    );
  }
  async lock() {
    try {
      await this.#canvas.requestPointerLock();
    } catch {
      // The browser refuses for a second after Escape. The player clicks again.
    }
  }
  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
  /** True once for each press. */
  hit(code: string) {
    return this.#hit.delete(code);
  }
  /** Mouse movement since the last call, in pixels. */
  turn(): [number, number] {
    const out: [number, number] = [this.#dx, this.#dy];
    this.#dx = this.#dy = 0;
    return out;
  }
  end() {
    this.#hit.clear();
    this.wheel = 0;
  }
  dispose() {
    this.#off.abort();
  }
}
