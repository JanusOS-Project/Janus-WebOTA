// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The library's own reading of UTF-8 against the platform's, whole and cut at every byte.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { Utf8, asciiBytes, utf8 } from '../lib/text.js';

test('text as TextDecoder reads it, however it is cut', () => {
  const s = 'plain ä 手表 \u{1f980} end\n';
  const b = new TextEncoder().encode(s);
  assert.equal(utf8(b), s);
  for (let i = 0; i <= b.length; i++) {
    const d = new Utf8();
    assert.equal(d.push(b.subarray(0, i)) + d.push(b.subarray(i)) + d.end(), s, `cut at ${i}`);
  }
});

test('what is no UTF-8 is marked, and what follows it is still read', () => {
  for (const bad of [[0x80], [0xff], [0xc3], [0xc0, 0xaf], [0xed, 0xa0, 0x80], [0xf5, 0x80, 0x80, 0x80]]) {
    const t = utf8(Uint8Array.from([0x41, ...bad, 0x42]));
    assert.ok(t.startsWith('A\ufffd') && t.endsWith('B'), JSON.stringify(t));
  }
});

test('ASCII there', () => assert.deepEqual(asciiBytes('Janus 1'), new TextEncoder().encode('Janus 1')));
