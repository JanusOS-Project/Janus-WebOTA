// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The browser's own back (page/back.js), with a history as the browser's is: one line of entries, and where the
 * page is in it; going to another one is told only afterwards.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Back } from '../page/back.js';

class History {
  constructor() { Object.assign(this, { all: [null], i: 0, went: [], left: false, pushed: 0 }); }
  get state() { return this.all[this.i]; }
  pushState(state) { this.pushed++; this.all = [...this.all.slice(0, ++this.i), state]; }
  back() { this.go(-1); }
  forward() { this.go(1); }
  go(n) { this.went.push(n); }
  // What was asked for is done, by the browser: the page hears of it. Before the first entry there is another page
  settle(on) {
    while (this.went.length) {
      const i = this.i + this.went.shift();
      if (i < 0) this.left = true;
      if (i < 0 || i >= this.all.length) continue;
      this.i = i;
      on();
    }
  }
}

// A page with one: way, whether there is one; stays, it cannot be left now
function page(history = new History(), way = false) {
  const p = { history, way, stays: false, starts: 0 };
  p.back = new Back({ history, on: () => p.way, start: () => { p.starts++; if (!p.stays) p.way = false; } });
  // As often as something changes
  p.shown = () => { for (let i = 0; i < 3; i++) p.back.sync(); };
  p.settled = () => { p.shown(); history.settle(() => p.back.popped()); p.shown(); history.settle(() => p.back.popped()); };
  p.user = (n) => { history.go(n); p.settled(); };
  p.goes = (on) => { p.way = on; p.settled(); };
  p.at = () => [history.i, history.all.length, p.way, history.left];
  return p;
}

test('back from a way is its start, and not another page', () => {
  const p = page();
  p.settled();
  assert.deepEqual(p.at(), [0, 1, false, false]);
  p.goes(true);
  assert.deepEqual(p.at(), [1, 2, true, false]);
  p.user(-1);
  assert.deepEqual([...p.at(), p.starts], [0, 2, false, false, 1]);
  // From there it is the page before, as anywhere
  p.user(-1);
  assert.equal(p.history.left, true);
});

test('in and out again, however it ends, leaves no entry behind', () => {
  const p = page();
  for (let i = 0; i < 5; i++) {
    p.goes(true);
    assert.deepEqual(p.at(), [1, 2, true, false]);
    if (i % 2) p.goes(false);
    else p.user(-1);
    assert.deepEqual(p.at(), [0, 2, false, false]);
  }
  // Forward again there is nothing
  p.user(1);
  assert.deepEqual([...p.at(), p.starts], [0, 2, false, false, 3]);
});

test('while it cannot be left: the page stays where it is, and has no new entry', () => {
  const p = page();
  p.goes(true);
  p.stays = true;
  for (let i = 0; i < 4; i++) {
    p.user(-1);
    assert.deepEqual(p.at(), [1, 2, true, false]);
  }
  // Back to the one it had: Chrome skips an entry that was not made at a press
  assert.deepEqual([p.starts, p.history.pushed], [4, 1]);
  p.stays = false;
  p.user(-1);
  assert.deepEqual(p.at(), [0, 2, false, false]);
});

test('a way begun before the browser has gone back from the last one: stays, with its own entry', () => {
  const p = page();
  p.goes(true);
  p.way = false;
  p.shown();
  p.goes(true);
  assert.deepEqual([...p.at(), p.starts], [1, 2, true, false, 0]);
});

test('loaded again within a way: the entry is there already; and gone if the way is', () => {
  const p = page();
  p.goes(true);
  const q = page(p.history, true);
  q.settled();
  assert.deepEqual(q.at(), [1, 2, true, false]);
  q.user(-1);
  assert.deepEqual([...q.at(), q.starts], [0, 2, false, false, 1]);
  q.goes(true);
  const r = page(q.history);
  r.settled();
  assert.deepEqual([...r.at(), r.starts], [0, 2, false, false, 0]);
});
