// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What fetch.mjs, firmware.mjs and site.mjs share: which release the page gives out, for which watches
 * (release.json), and the names its files have, as JanusOS's docs/development/release.md says them.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { WATCHES, watchByKey } from '../lib/watches.js';

export const ROOT = new URL('../', import.meta.url).pathname;

// What stops one of the scripts: said without a stack
export class Stop extends Error {}

export async function main(url, fn) {
  if (url !== `file://${process.argv[1]}`) return;
  try {
    await fn(process.argv.slice(2));
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(e.message);
    process.exit(1);
  }
}

export function readRelease(path = `${ROOT}release.json`) {
  const r = JSON.parse(readFileSync(path, 'utf8'));
  if (!/^\d+\.\d+\.\d+$/.test(r.version ?? '')) throw new Stop(`${path}: the version is not a number like 0.0.1`);
  if (!Array.isArray(r.watches) || !r.watches.length || !r.watches.every(watchByKey)) throw new Stop(`${path}: the watches are not some of ${WATCHES.map((w) => w.key).join(', ')}`);
  if (!r.changes?.en?.length || r.changes.en.length !== r.changes.zh?.length) throw new Stop(`${path}: the changes are not the same in both languages`);
  return r;
}

export const SUMS = 'SHA256SUMS';
// Whose work is in the programs, with the licenses that have to go along
export const NOTICE = 'NOTICE';

// The packages the page has of a release, for each of its watches: the plain ones. { model, kind, file }
export function packagesOf({ version, watches }) {
  const file = { stock: (m) => `jbm-${m}-v${version}-install.zip`, jbm: (m) => `jbm-${m}-v${version}-update.zip`, janus: (m) => `janus-${m}-v${version}.zip` };
  return watches.flatMap((model) => Object.entries(file).map(([kind, name]) => ({ model, kind, file: name(model) })));
}

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// SHA256SUMS as an object, by the file's name
export function readSums(text) {
  const sums = {};
  for (const line of text.split('\n').filter(Boolean)) {
    const m = /^([0-9a-f]{64}) [ *]([^/\\]+)$/.exec(line);
    if (!m) throw new Stop(`${SUMS}: not a line of sha256sum: ${line}`);
    sums[m[2]] = m[1];
  }
  return sums;
}
