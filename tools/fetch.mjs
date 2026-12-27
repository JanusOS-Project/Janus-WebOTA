#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   fetch.mjs TO [FROM]
 *
 * The files of the release of release.json that the page needs, into the directory TO: SHA256SUMS,
 * NOTICE and the plain packages. FROM is where they are, an address or a directory, the public release
 * by default. Nothing is sent but the requests for them; what came is held against the sums
 * here, and by firmware.mjs again.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { FIRMWARE } from '../page/links.js';
import { NOTICE, SUMS, Stop, main, packagesOf, readRelease, readSums, sha256 } from './release.mjs';

const TRIES = 3;

async function get(from, name) {
  if (!/^https?:/.test(from)) {
    try {
      return readFileSync(join(from, name));
    } catch (e) {
      throw new Stop(`${name}: ${e.message}`);
    }
  }
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(`${from.replace(/\/$/, '')}/${name}`, { signal: AbortSignal.timeout(120000) });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      // Not there is not there the next time either
      if (r.status < 500) n = TRIES;
      throw new Error(`${r.status} ${r.statusText}`);
    } catch (e) {
      if (n >= TRIES) throw new Stop(`${name} did not come from ${from}: ${e.cause?.message ?? e.message}`);
      await new Promise((y) => setTimeout(y, 2000 * n));
    }
  }
}

export async function fetchRelease(to, from, release = readRelease()) {
  from ??= `${FIRMWARE}/releases/download/v${release.version}`;
  const sums = await get(from, SUMS), of = readSums(sums.toString());
  mkdirSync(to, { recursive: true });
  for (const name of [NOTICE, ...packagesOf(release).map((p) => p.file)]) {
    const data = await get(from, name);
    if (sha256(data) !== of[name]) throw new Stop(`${name} is not the file ${SUMS} has the sum of`);
    writeFileSync(join(to, name), data);
  }
  writeFileSync(join(to, SUMS), sums);
}

await main(import.meta.url, async ([to, from]) => {
  if (!to) throw new Stop('usage: fetch.mjs TO [FROM]');
  await fetchRelease(to, from);
  console.log(`the release is in ${to}`);
});
