// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What fetch.mjs, firmware.mjs and site.mjs share: what a release of JanusOS says of itself in its release.json,
 * the names its files have, as JanusOS's docs/development/release.md says them, and how a file is held against its sum.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { watchByKey } from '../lib/watches.js';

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

export const SUMS = 'SHA256SUMS';
// Whose work is in the programs, with the licenses that have to go along
export const NOTICE = 'NOTICE';
// What the release says of itself: { format: 1, version, date, watches, changes: { en, zh } }
export const ABOUT = 'release.json';
// An empty file beside a release's own: it is still to be tried. GitHub knows that of a release, its files do not
export const PRE = 'pre-release';

// { version, date, changes, watches }, of the watches those that are known here; where is for the message
export function readAbout(text, where) {
  const stop = (what) => new Stop(`${where}: ${ABOUT}: ${what}`);
  let r;
  try {
    r = JSON.parse(text);
  } catch {
    throw stop('not JSON');
  }
  if (r?.format !== 1) throw stop('not of format 1');
  if (typeof r.version !== 'string' || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(r.version)) throw stop('the version is not one like 0.0.1');
  if (!Array.isArray(r.watches) || !r.watches.length || !r.watches.every((w) => typeof w === 'string')) throw stop('it is for no watch');
  if (!Array.isArray(r.changes?.en) || !r.changes.en.length || r.changes.en.length !== r.changes.zh?.length) throw stop('the changes are not the same in both languages');
  return { version: r.version, date: r.date, changes: { en: r.changes.en, zh: r.changes.zh }, watches: r.watches.filter(watchByKey) };
}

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

/**
 * A release as it says it is, its files only as its sums have them.
 *
 * @param source  where, for a message; pre; read(name), the bytes of a file or a promise of them
 * @return        readAbout()'s, pre, and file(name)
 */
export async function openRelease({ where, pre, read }) {
  const sums = readSums((await read(SUMS)).toString());
  const file = async (name) => {
    const data = await read(name);
    if (name === SUMS) return data;
    if (!sums[name]) throw new Stop(`${where}: ${SUMS} says nothing of ${name}`);
    if (sha256(data) !== sums[name]) throw new Stop(`${where}: ${name} is not the file ${SUMS} has the sum of`);
    return data;
  };
  return { ...readAbout((await file(ABOUT)).toString(), where), pre, file };
}

// The sources (openRelease()) in a directory: it has one release's files, or a directory for each release
export function releasesIn(dir, log) {
  const has = (d) => existsSync(join(d, ABOUT));
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Stop(`there is no directory ${dir}`);
  const dirs = has(dir) ? [dir] : readdirSync(dir).sort().map((d) => join(dir, d)).filter((d) => statSync(d).isDirectory());
  const found = dirs.filter(has);
  for (const d of dirs) if (!has(d)) log(`${d}: left out, it has no ${ABOUT}`);
  if (!found.length) throw new Stop(`${dir}: no release with a ${ABOUT} is in it`);
  return found.map((d) => ({ where: d, pre: existsSync(join(d, PRE)), read: (name) => {
    try {
      return readFileSync(join(d, name));
    } catch {
      throw new Stop(`${name} is not in ${d}`);
    }
  } }));
}
