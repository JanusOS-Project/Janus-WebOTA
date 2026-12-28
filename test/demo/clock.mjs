// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The demo's time, the page's and the watch's: that of the tests (../clock.mjs), whose timers go off in
 * their order whatever the machine is busy with, let on by the browser's as fast as speed() says. Three
 * minutes of an install are then twenty seconds, and the page says "about 3 minutes" and means it.
 */
import { Clock } from '../clock.mjs';

// What the tests' clock lets everything else be done with; a timer would be held back for 4 ms each time
if (!globalThis.setImmediate) {
  const { port1, port2 } = new MessageChannel(), waits = [];
  port1.onmessage = () => waits.shift()();
  globalThis.setImmediate = (fn) => {
    waits.push(fn);
    port2.postMessage(0);
  };
}

const TICK_MS = 10;
// The most of the browser's time made up for at once: what a slow phone does not get done takes longer. Out of
// sight the browser calls once a second
const LAG_MS = 100, HIDDEN_MS = 1100;

export class DemoClock extends Clock {
  /**
   * @param from   what it begins at, in ms
   * @param speed  () => how many times as fast as the browser's it goes now
   */
  constructor(from, speed) {
    super();
    Object.assign(this, { t: from, speed, more: 0, over: null });
  }

  // ms let go by at once, all that is due in them done, but no more once over() says so
  skip(ms, over) { Object.assign(this, { more: ms, over }); }

  async run() {
    for (let last = performance.now(); ;) {
      await new Promise((r) => setTimeout(r, TICK_MS));
      const now = performance.now(), speed = this.speed(), { over } = this;
      const ms = Math.min(now - last, document.hidden ? HIDDEN_MS : LAG_MS) * speed + this.more;
      last = now;
      Object.assign(this, { more: 0, over: null });
      try {
        // Another screen may go at another speed: not past it
        await this.until(() => this.speed() !== speed || over?.(), ms);
      } catch (e) {
        // One timer's error is no reason to stop the others
        reportError(e);
      }
    }
  }
}
