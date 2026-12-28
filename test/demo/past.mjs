// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The browser's history as the page in the frame has it: the one entry it makes for a way (page/back.js) is the demo's
 * own window's. A frame's would stay when the frame goes, and back would then do nothing for each time the demo
 * started over; the window's is there over a reload too, as the page's own would be.
 */
export const past = {
  get state() { return history.state; },
  // Where each screen begins is the page's to say, which the window around it has nothing to do with
  scrollRestoration: 'manual',
  pushState: (state, title) => history.pushState(state, title),
  back: () => history.back(),
  forward: () => history.forward(),
};
