#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   firmware.mjs FROM [TO]
 *
 * The page's firmware/ (TO), made from FROM, a directory with the files of one release of JanusOS or with a directory
 * for each release: in a directory for each version the plain packages of each watch and NOTICE, and
 * releases.json, their list (lib/manifest.js). What it says of a release is from the release's own release.json; an
 * empty file pre-release beside that has it listed as one that is still to be tried.
 *
 * It stops, and leaves TO as it was, if a file is missing or has another sum, if the page's own
 * code reads one as something else than its name says, its kind, its watch or its version, or if two
 * releases have one version.
 */
import { webcrypto } from 'node:crypto';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { FORMAT, compareVersions, openPackage, readReleases } from '../lib/manifest.js';
import { NOTICE, ROOT, Stop, main, openRelease, packagesOf, releasesIn, sha256 } from './release.mjs';

export const LIST = 'releases.json';

export async function makeFirmware(from, to, log = console.log) {
  const all = [];
  for (const source of releasesIn(from, log)) {
    const r = await openRelease(source);
    if (r.watches.length) all.push(r);
    else log(`${source.where}: left out, it is for no watch known here`);
  }
  if (!all.length) throw new Stop(`${from}: no release in it is for a watch known here`);
  all.sort((a, b) => compareVersions(b.version, a.version));
  to = resolve(to);
  mkdirSync(dirname(to), { recursive: true });
  const made = mkdtempSync(`${to}.`);
  try {
    for (const r of all) {
      r.models = {};
      mkdirSync(join(made, r.version), { recursive: true });
      const keep = async (name) => {
        const data = await r.file(name);
        writeFileSync(join(made, r.version, name), data);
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
    const text = `${JSON.stringify({ format: FORMAT, releases: all.map(({ version, date, pre, changes, models }) => ({ version, date, pre, changes, models })) }, null, 2)}\n`;
    let releases;
    try {
      // Read back as the page will
      releases = readReleases(text);
    } catch (e) {
      throw new Stop(`the list of these releases is not to be used: ${e.what}`);
    }
    writeFileSync(join(made, LIST), text);
    rmSync(to, { recursive: true, force: true });
    renameSync(made, to);
    return releases;
  } finally {
    rmSync(made, { recursive: true, force: true });
  }
}

await main(import.meta.url, async ([from, to = join(ROOT, 'firmware')]) => {
  if (!from) throw new Stop('usage: firmware.mjs FROM [TO]');
  for (const r of await makeFirmware(from, to)) console.log(`${to}: ${r.version}${r.pre ? ', still to be tried,' : ''} for ${Object.keys(r.models).join(' and ')}`);
});
