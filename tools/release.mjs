// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What fetch.mjs, firmware.mjs, site.mjs and look.mjs share: what a release says of itself, the names its files have, as
 * JanusOS's docs/development/release.md says them, how a file is held against its sum, and the page's lists.
 *
 * A release is of one program, JBM or JanusOS, and has an about.json; or of both in one, as 0.0.1, and has a release.json.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { FORMAT, INDEX_FORMAT, PROGRAMS, compareVersions } from '../lib/manifest.js';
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

// What is left out: a line, and at GitHub a warning on the run's own page too. Nobody reads the log of a run that went well
export function warn(line) {
  const said = line.replace(/\s+/g, ' ');
  console.log(said);
  if (process.env.GITHUB_ACTIONS === 'true') console.log(`::warning::${said.replaceAll('%', '%25')}`);
}

// The page's lists (lib/manifest.js): of both programs, and the one from before
export const INDEX = 'index.json';
export const LIST = 'releases.json';

export const SUMS = 'SHA256SUMS';
// Whose work is in the programs, with the licenses that have to go along
export const NOTICE = 'NOTICE';
// What a release of one program says of itself: { format: 2, program, version, date, watches, needs: { jbm }, changes:
// { en, zh } }, needs JanusOS's alone
export const ABOUT = 'about.json';
// And one of both: { format: 1, version, date, watches, changes }
export const JOINT = 'release.json';
const ABOUT_FORMAT = { [ABOUT]: 2, [JOINT]: 1 };
// The newest phone app beside the releases, as index.json has it, if anything is known of it
export const APP_FILE = 'app.json';
// An empty file beside a release's own: it is still to be tried. GitHub knows that of a release, its files do not
export const PRE = 'pre-release';

// The programs a release is of
export const programsOf = ({ program }) => (program ? [program] : Object.keys(PROGRAMS));

// Whether two releases are the same one of a program, or would be
export const sameRelease = (a, b) => programsOf(a).some((p) => programsOf(b).includes(p)) && !compareVersions(a.version, b.version);

const isVersion = (v) => typeof v === 'string' && /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(v);

// { program, null for both, version, date, changes, needs, watches }, of the watches those that are known here. about is the
// name of the file, where is for the message
export function readAbout(text, about, where) {
  const stop = (what) => new Stop(`${where}: ${about}: ${what}`);
  let r;
  try {
    r = JSON.parse(text);
  } catch {
    throw stop('not JSON');
  }
  if (r?.format !== ABOUT_FORMAT[about]) throw stop(`not of format ${ABOUT_FORMAT[about]}`);
  const program = about === ABOUT ? r.program : null;
  if (about === ABOUT && !Object.keys(PROGRAMS).includes(program)) throw stop(`the program is neither ${Object.keys(PROGRAMS).join(' nor ')}`);
  if (!isVersion(r.version)) throw stop('the version is not one like 0.0.1');
  if (program === 'janusos' && !isVersion(r.needs?.jbm)) throw stop('it does not say what it needs of JBM');
  if (program === 'jbm' && r.needs !== undefined) throw stop('JBM needs nothing');
  if (!Array.isArray(r.watches) || !r.watches.length || !r.watches.every((w) => typeof w === 'string')) throw stop('it is for no watch');
  if (!Array.isArray(r.changes?.en) || !r.changes.en.length || r.changes.en.length !== r.changes.zh?.length) throw stop('the changes are not the same in both languages');
  return { program, version: r.version, date: r.date, changes: { en: r.changes.en, zh: r.changes.zh }, needs: program === 'janusos' ? { jbm: r.needs.jbm } : undefined,
    watches: r.watches.filter(watchByKey) };
}

// The packages the page has of a release, for each of its watches: the plain ones. { model, kind, file }
export function packagesOf({ program, version, watches }) {
  const file = { stock: (m) => `jbm-${m}-v${version}-install.zip`, jbm: (m) => `jbm-${m}-v${version}-update.zip`, janus: (m) => `janus-${m}-v${version}.zip` };
  return watches.flatMap((model) => programsOf({ program }).flatMap((p) => PROGRAMS[p]).map((kind) => ({ model, kind, file: file[kind](model) })));
}

// The two lists as text, of releases with their models as the list has them, the newest first, and of the newest app or null
export function listsOf(releases, app) {
  const text = (o) => `${JSON.stringify(o, null, 2)}\n`;
  const kindsOf = (models, program) => Object.fromEntries(Object.entries(models).map(([model, kinds]) => [model, Object.fromEntries(PROGRAMS[program].map((kind) => [kind, kinds[kind]]))]));
  const programs = Object.fromEntries(Object.keys(PROGRAMS).map((p) => [p, releases.filter((r) => programsOf(r).includes(p))
    .map(({ version, date, pre, changes, needs, dir, models }) => ({ version, date, pre, changes, needs, dir, models: kindsOf(models, p) }))]));
  const watches = Object.fromEntries(WATCHES.filter(({ key }) => releases.some((r) => r.models[key])).map(({ key, name }) => [key, { name }]));
  return { [INDEX]: text({ format: INDEX_FORMAT, watches, programs, app: app ?? undefined }),
    [LIST]: text({ format: FORMAT, releases: releases.filter((r) => !r.program).map(({ version, date, pre, changes, models }) => ({ version, date, pre, changes, models })) }) };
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

// The format that a file says it is of, null for none
function formatOf(text) {
  try {
    return JSON.parse(text)?.format ?? null;
  } catch {
    return null;
  }
}

/**
 * A release as it says it is, its files only as its sums have them.
 *
 * @param source  where, for a message; about, the name of the file that says what it is; pre; read(name), the bytes of a
 *                file or a promise of them; sizeOf(name), if it is known without them
 * @param log     log(line) of one that is left out
 * @return        readAbout()'s, about, pre, dir, the directory it gets, file(name), sumOf(name) and sizeOf(name); null for one that
 *                is left out: it is of a later format, or for no watch known here
 */
export async function openRelease({ where, about, pre, read, sizeOf }, log) {
  // The format before the sums: a later one may have those in another way too
  const said = await read(about), format = formatOf(said);
  if (about === ABOUT && Number.isInteger(format) && format > ABOUT_FORMAT[ABOUT]) {
    log(`${where}: left out, its ${ABOUT} is of format ${format}, which is not known here`);
    return null;
  }
  const list = await read(SUMS), sums = readSums(list.toString());
  const sumOf = (name) => {
    if (!sums[name]) throw new Stop(`${where}: ${SUMS} says nothing of ${name}`);
    return sums[name];
  };
  const file = async (name) => {
    if (name === SUMS) return list;
    const data = name === about ? said : await read(name);
    if (sha256(data) !== sumOf(name)) throw new Stop(`${where}: ${name} is not the file ${SUMS} has the sum of`);
    return data;
  };
  const r = readAbout((await file(about)).toString(), about, where);
  if (!r.watches.length) {
    log(`${where}: left out, it is for no watch known here`);
    return null;
  }
  return { ...r, about, pre, dir: r.program ? `${r.program}-${r.version}` : r.version, file, sumOf, sizeOf };
}

// The sources (openRelease()) in a directory: it has one release's files, or a directory for each release
export function releasesIn(dir, log) {
  const has = (d) => existsSync(join(d, ABOUT)) || existsSync(join(d, JOINT));
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Stop(`there is no directory ${dir}`);
  const dirs = has(dir) ? [dir] : readdirSync(dir).sort().map((d) => join(dir, d)).filter((d) => statSync(d).isDirectory());
  const found = dirs.filter(has);
  for (const d of dirs) if (!has(d)) log(`${d}: left out, it has neither an ${ABOUT} nor a ${JOINT}`);
  for (const d of found) if (existsSync(join(d, ABOUT)) && existsSync(join(d, JOINT))) throw new Stop(`${d}: it has both an ${ABOUT} and a ${JOINT}`);
  if (!found.length) throw new Stop(`${dir}: no release with an ${ABOUT} or a ${JOINT} is in it`);
  return found.map((d) => ({ where: d, about: existsSync(join(d, ABOUT)) ? ABOUT : JOINT, pre: existsSync(join(d, PRE)), read: (name) => {
    try {
      return readFileSync(join(d, name));
    } catch {
      throw new Stop(`${name} is not in ${d}`);
    }
  } }));
}

// The newest app as APP_FILE in a directory has it, null without one
export function appIn(dir) {
  const path = join(dir, APP_FILE);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    throw new Stop(`${path} is not JSON`);
  }
}
