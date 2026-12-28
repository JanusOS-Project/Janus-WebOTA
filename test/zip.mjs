// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * A zip made, for the tests, with the language alone: a phone's tests make packages too.
 */
import { crc32, put16, put32 } from '../lib/protocol.js';
import { asciiBytes } from '../lib/text.js';

// A zip of the files, stored as they are
export function writeZip(files) {
  const parts = [], dir = [];
  let off = 0;
  for (const [name, data] of Object.entries(files)) {
    const n = asciiBytes(name), crc = crc32(data);
    const h = new Uint8Array(30 + n.length);
    put32(h, 0, 0x04034b50); put16(h, 4, 20); put32(h, 14, crc);
    put32(h, 18, data.length); put32(h, 22, data.length); put16(h, 26, n.length);
    h.set(n, 30);
    const d = new Uint8Array(46 + n.length);
    put32(d, 0, 0x02014b50); put16(d, 4, 20); put16(d, 6, 20); put32(d, 16, crc);
    put32(d, 20, data.length); put32(d, 24, data.length); put16(d, 28, n.length);
    put32(d, 42, off); d.set(n, 46);
    parts.push(h, data);
    dir.push(d);
    off += h.length + data.length;
  }
  const dirLen = dir.reduce((s, d) => s + d.length, 0);
  const e = new Uint8Array(22);
  put32(e, 0, 0x06054b50); put16(e, 8, dir.length); put16(e, 10, dir.length);
  put32(e, 12, dirLen); put32(e, 16, off);
  const all = [...parts, ...dir, e], out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of all) { out.set(a, o); o += a.length; }
  return out;
}
