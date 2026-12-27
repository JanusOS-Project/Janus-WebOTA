#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   site.mjs TO
 *
 * What is given out as the web site, copied into the new directory TO: the page, the library and
 * the firmware as they are here, and the license. Each package is held against the list once more.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { readManifest } from '../lib/manifest.js';
import { NOTICE, ROOT, Stop, main, sha256 } from './release.mjs';

export function makeSite(to, root = ROOT) {
  const firmware = join(root, 'firmware');
  if (existsSync(to)) throw new Stop(`${to} is there already`);
  if (!existsSync(join(firmware, 'manifest.json'))) throw new Stop('there is no firmware/: make it with tools/firmware.mjs');
  const m = readManifest(readFileSync(join(firmware, 'manifest.json'), 'utf8'));
  const files = Object.values(m.models).flatMap((kinds) => Object.values(kinds));
  for (const { file, size, sha256: sum } of files) {
    const path = join(firmware, file);
    if (!existsSync(path) || statSync(path).size !== size || sha256(readFileSync(path)) !== sum) throw new Stop(`firmware/${file} is not the file of its list`);
  }
  mkdirSync(join(to, 'firmware'), { recursive: true });
  for (const name of ['index.html', 'LICENSE', 'page', 'lib']) cpSync(join(root, name), join(to, name), { recursive: true });
  // Only what the list has, whatever else lies there
  for (const name of ['manifest.json', NOTICE, ...files.map((f) => f.file)]) cpSync(join(firmware, name), join(to, 'firmware', name));
}

await main(import.meta.url, async ([to]) => {
  if (!to) throw new Stop('usage: site.mjs TO');
  makeSite(to);
  console.log(`the site is in ${to}`);
});
