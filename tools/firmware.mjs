#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   firmware.mjs FROM [TO]
 *
 * The page's firmware/ (TO), made from FROM, a directory with the files of one release of JBM, of JanusOS or, as 0.0.1, of
 * both, or with a directory for each release: in a directory for each, jbm-0.0.2, janusos-0.0.2 or 0.0.1, the plain
 * packages of each watch and NOTICE; and their lists (lib/manifest.js), index.json, and releases.json for a page from
 * before, which has the releases of both in one alone. What they say of a release is from its own about.json or
 * release.json; an empty file pre-release beside that has it listed as one that is still to be tried. The newest phone
 * app is from app.json in FROM, if there is one.
 *
 * It stops, and leaves TO as it was, if a file is missing or has another sum, if the page's own
 * code reads one as something else than its name says, its kind, its watch or its version, or if two
 * releases of a program have one version.
 */
import { webcrypto } from 'node:crypto';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { compareVersions, openPackage, readIndex } from '../lib/manifest.js';
import { INDEX, NOTICE, ROOT, Stop, appIn, listsOf, main, openRelease, packagesOf, releasesIn, sha256, warn } from './release.mjs';

// What readIndex() gives of the list that it made. log(line) of a release that is left out
export async function makeFirmware(from, to, log = warn) {
  const all = [];
  for (const source of releasesIn(from, log)) {
    const r = await openRelease(source, log);
    if (r) all.push(r);
  }
  if (!all.length) throw new Stop(`${from}: no release in it is for a watch known here`);
  all.sort((a, b) => compareVersions(b.version, a.version));
  to = resolve(to);
  mkdirSync(dirname(to), { recursive: true });
  const made = mkdtempSync(`${to}.`);
  try {
    for (const r of all) {
      r.models = {};
      mkdirSync(join(made, r.dir), { recursive: true });
      const keep = async (name) => {
        const data = await r.file(name);
        writeFileSync(join(made, r.dir, name), data);
        return data;
      };
      await keep(NOTICE);
      for (const { model, kind, file } of packagesOf(r)) {
        const data = await keep(file);
        (r.models[model] ??= {})[kind] = { file, size: data.length, sha256: sha256(data) };
        const p = await openPackage(r, model, kind, new Uint8Array(data), { crypto: webcrypto, inflate: inflateRawSync })
          .catch((e) => { throw new Stop(`${file}: ${e.message}`); });
        if (p.version !== r.version) throw new Stop(`${file}: the program in it is ${p.version}, not ${r.version}`);
      }
    }
    const lists = listsOf(all, appIn(from));
    let index;
    try {
      // Read back as the page will
      index = readIndex(lists[INDEX]);
    } catch (e) {
      throw new Stop(`the list of these releases is not to be used: ${e.what}`);
    }
    for (const [name, text] of Object.entries(lists)) writeFileSync(join(made, name), text);
    rmSync(to, { recursive: true, force: true });
    renameSync(made, to);
    return index;
  } finally {
    rmSync(made, { recursive: true, force: true });
  }
}

await main(import.meta.url, async ([from, to = join(ROOT, 'firmware')]) => {
  if (!from) throw new Stop('usage: firmware.mjs FROM [TO]');
  const { app, ...programs } = await makeFirmware(from, to);
  for (const [program, releases] of Object.entries(programs)) {
    for (const r of releases) console.log(`${to}: ${program} ${r.version}${r.pre ? ', still to be tried,' : ''} for ${Object.keys(r.models).join(' and ')}`);
  }
  console.log(`${to}: ${app ? `the phone app ${app.version}` : 'nothing of the phone app'}`);
});
