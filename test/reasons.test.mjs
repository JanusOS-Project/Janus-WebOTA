// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * Each reason the library and the page give is in the one list the texts are written for, and each in
 * the list is given somewhere.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

import { DfuError, REASONS } from '../lib/reasons.js';

const DIRS = ['../lib/', '../page/'].map((d) => new URL(d, import.meta.url));

test('the reasons given are the ones listed', () => {
  const given = new Set();
  for (const [f, dir] of DIRS.flatMap((d) => readdirSync(d).filter((n) => n.endsWith('.js')).map((n) => [n, d]))) {
    const s = readFileSync(new URL(f, dir), 'utf8');
    for (const m of s.matchAll(/(?:DfuError\(|refused\(|reason: )'([a-z][a-z-]*)'/g)) given.add(m[1]);
    // One of two, picked as it is given
    for (const m of s.matchAll(/DfuError\([^;]*\? '([a-z-]+)' : (?:'([a-z-]+)'|\w)/g)) for (const x of m.slice(1)) if (x) given.add(x);
    // Only by its name: a sentence would be a text for somebody. A text nobody wrote is one's own mistake
    if (f !== 'texts.js') assert.equal(/\bError\(|DfuError\([`"]|DfuError\('[^']* /.test(s.replace(/\/\*[\s\S]*?\*\//g, '')), false, `${f} throws a text`);
  }
  assert.deepEqual([...given].sort(), [...REASONS].sort());
  assert.equal(new Set(REASONS).size, REASONS.length);
});

test('an error says what it is, for a developer too', () => {
  const e = new DfuError('packet-refused', { code: 3, packet: 7 });
  assert.deepEqual([e.reason, e.code, e.packet, e.message], ['packet-refused', 3, 7, 'packet-refused: code 3, packet 7']);
  assert.ok(e instanceof Error);
});
