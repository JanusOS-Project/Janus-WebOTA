#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 *   firmware.mjs FROM [TO] [--version VERSION]
 *
 * The page's firmware/ (TO), made from FROM, a directory with a release's files and their SHA256SUMS:
 * the plain packages of each watch, NOTICE, and manifest.json, their list (lib/manifest.js). The
 * version, the date, the watches and what is new come from release.json; --version is for the files of a build that is
 * no release, as 0.0.1-1a2b3c4.
 *
 * It stops, and leaves TO as it was, if a file is missing or has another sum, or if the page's own
 * code reads one as something else than its name says: its kind, its watch or its version.
 */
import { webcrypto } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { inflateRawSync } from 'node:zlib';

import { FORMAT, openPackage, readManifest } from '../lib/manifest.js';
import { NOTICE, ROOT, SUMS, Stop, main, packagesOf, readRelease, readSums, sha256 } from './release.mjs';

export async function makeFirmware(from, to, release = readRelease()) {
  const { version, date, changes } = release;
  const read = (name) => {
    try {
      return readFileSync(join(from, name));
    } catch {
      throw new Stop(`${name} is not in ${from}`);
    }
  };
  const sums = readSums(read(SUMS).toString());
  const checked = (name) => {
    const data = read(name);
    if (!sums[name]) throw new Stop(`${SUMS} says nothing of ${name}`);
    if (sha256(data) !== sums[name]) throw new Stop(`${name} is not the file ${SUMS} has the sum of`);
    return data;
  };
  const models = {}, packages = packagesOf(release);
  for (const { model, kind, file } of packages) {
    const data = checked(file);
    (models[model] ??= {})[kind] = { file, size: data.length, sha256: sums[file] };
  }
  checked(NOTICE);
  const text = `${JSON.stringify({ format: FORMAT, version, date, changes, models }, null, 2)}\n`;
  // Read back as the page will
  const manifest = readManifest(text);
  for (const { model, kind, file } of packages) {
    const p = await openPackage(manifest, model, kind, new Uint8Array(read(file)), { crypto: webcrypto, inflate: inflateRawSync })
      .catch((e) => { throw new Stop(`${file}: ${e.message}`); });
    if (p.version !== version) throw new Stop(`${file}: the program in it is ${p.version}, not ${version}`);
  }
  to = resolve(to);
  mkdirSync(dirname(to), { recursive: true });
  const made = mkdtempSync(`${to}.`);
  for (const name of [NOTICE, ...packages.map((p) => p.file)]) cpSync(join(from, name), join(made, name));
  writeFileSync(join(made, 'manifest.json'), text);
  rmSync(to, { recursive: true, force: true });
  renameSync(made, to);
  return manifest;
}

await main(import.meta.url, async (args) => {
  const { values, positionals: [from, to = join(ROOT, 'firmware')] } = parseArgs({ args, allowPositionals: true, options: { version: { type: 'string' } } });
  if (!from) throw new Stop('usage: firmware.mjs FROM [TO] [--version VERSION]');
  const release = readRelease();
  const m = await makeFirmware(from, to, { ...release, ...values });
  console.log(`${to}: ${m.version}, for ${Object.keys(m.models).join(' and ')}`);
});
