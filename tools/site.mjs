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
import { cpSync, existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { pathOf, readIndex } from '../lib/manifest.js';
import { INDEX, LIST, NOTICE, ROOT, Stop, main, sha256 } from './release.mjs';

export function makeSite(to, root = ROOT) {
  const firmware = join(root, 'firmware'), listed = [INDEX, LIST];
  if (existsSync(to)) throw new Stop(`${to} is there already`);
  for (const name of listed) if (!existsSync(join(firmware, name))) throw new Stop(`there is no firmware/${name}: make it with tools/firmware.mjs`);
  // Only what the list has, whatever else lies there. The one from before has nothing that is not in it
  const { jbm, janusos } = readIndex(readFileSync(join(firmware, INDEX), 'utf8'));
  for (const r of [...jbm, ...janusos]) {
    listed.push(join(r.dir ?? r.version, NOTICE));
    for (const [model, kinds] of Object.entries(r.models)) {
      for (const [kind, { size, sha256: sum }] of Object.entries(kinds)) {
        const file = pathOf(r, model, kind), path = join(firmware, file);
        if (!existsSync(path) || statSync(path).size !== size || sha256(readFileSync(path)) !== sum) throw new Stop(`firmware/${file} is not the file of its list`);
        listed.push(file);
      }
    }
  }
  for (const name of ['index.html', 'LICENSE', 'page', 'lib']) cpSync(join(root, name), join(to, name), { recursive: true });
  for (const name of listed) cpSync(join(firmware, name), join(to, 'firmware', name));
}

await main(import.meta.url, async ([to]) => {
  if (!to) throw new Stop('usage: site.mjs TO');
  makeSite(to);
  console.log(`the site is in ${to}`);
});
