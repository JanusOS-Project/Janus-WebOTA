// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The browser's own back, and a phone's gesture for it: the page is one document, which back would leave from
 * the middle of a way. So a way has an entry of its own in the browser's history, one for all of its screens, and
 * back from it is the press of "Start". The entry goes with the way, however that ends: going in and out leaves
 * none behind.
 */
export class Back {
  // history, the browser's; on(), whether there is a way; start(), the press, after which there may still be one
  constructor({ history, on, start }) {
    Object.assign(this, { history, on, start });
    // Asked for here: the popstate that is to come is not the user's
    this.moving = false;
  }

  get there() { return !!this.history.state?.way; }

  // To be called at each change
  sync() {
    if (this.moving || this.on() === this.there) return;
    // Within a press, or Chrome skips the entry below at the next back
    if (!this.there) this.history.pushState({ way: true }, '');
    else this._go('back');
  }

  // At popstate
  popped() {
    const { moving } = this;
    this.moving = false;
    if (!moving && this.on() && !this.there) {
      this.start();
      // Not now: the entry is still ahead. A new one would be one made without a press
      if (this.on()) return this._go('forward');
    }
    return this.sync();
  }

  _go(way) {
    this.moving = true;
    this.history[way]();
  }
}
