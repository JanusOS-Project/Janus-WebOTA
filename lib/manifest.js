// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The list of the releases there are, which lies beside their packages (firmware/index.json, made by
 * tools/firmware.mjs): JBM, the boot manager, and JanusOS are released each by itself.
 *
 *   { format: 2, watches: { <key of watches.js>: { name } },
 *     programs: { jbm: [ release ], janusos: [ release ] },
 *     app: { version, date, url } }, the newest phone app, missing where nothing is known of it
 *
 *   release: { version, date ('2026-12-27'), pre, changes: { en: [...], zh: [...] }, needs: { jbm: '0.0.1' }, dir,
 *     models: { <key of watches.js>: { <kind of kind.js>: { file, size, sha256 } } } }
 *
 * The newest is first, by its number and not by its date. pre is one that is still to be tried: taken only
 * by who chose it, or where there is no other. needs is JanusOS's alone, the lowest JBM it may go through. A file
 * lies in dir (pathOf()). 0.0.1 was released with both in one: it is in both lists, in one directory, and has no
 * needs. A watch that is not known here is for a newer page or app, and left out; so is a key that is not known.
 *
 * Format 1, firmware/releases.json, has the releases of both in one alone, for a page from before:
 * { format: 1, releases: [ release ] }, without needs and dir, which is the version there.
 *
 * A package from it is open to an install only through openPackage(): of the size and with the SHA-256
 * the list has, for the watch and of the kind it is listed as. That is what sets checked, without
 * which rules.js lets nothing be written.
 */
import { packageKind } from './kind.js';
import { readPackage } from './package.js';
import { DfuError } from './reasons.js';
import { watchByKey } from './watches.js';

// Of releases.json, and of index.json
export const FORMAT = 1;
export const INDEX_FORMAT = 2;

// The programs that are released, and the kinds of package each has
export const PROGRAMS = { jbm: ['stock', 'jbm'], janusos: ['janus'] };

// As the keys of watches.js, known here or not
const KEY = /^[0-9a-z]+$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/;
const DATE = /^\d{4}-\d\d-\d\d$/;
// In the directory of its release, that beside the list, and nowhere else
const FILE = /^[0-9A-Za-z][0-9A-Za-z._+-]*\.zip$/;
const DIR = /^[0-9A-Za-z][0-9A-Za-z._+-]*$/;

const bad = (what) => new DfuError('manifest-bad', { what });
const isObject = (o) => typeof o === 'object' && o !== null && !Array.isArray(o);
const is = (form, s) => typeof s === 'string' && form.test(s);

// of: whose release it is, for the message, '' in the list of format 1
function checkRelease(r, of) {
  if (!isObject(r) || !is(VERSION, r.version)) throw bad(`${of}version`);
  const not = (what) => bad(`${of}${r.version} ${what}`);
  if (!is(DATE, r.date)) throw not('date');
  if (typeof r.pre !== 'boolean') throw not('pre');
  for (const lang of ['en', 'zh']) {
    const c = r.changes?.[lang];
    if (!Array.isArray(c) || !c.every((x) => typeof x === 'string')) throw not('changes');
  }
  if (!isObject(r.models)) throw not('models');
  for (const [model, kinds] of Object.entries(r.models)) {
    if (!KEY.test(model) || !isObject(kinds)) throw not(model);
    for (const [kind, e] of Object.entries(kinds)) {
      if (!isObject(e) || !is(FILE, e.file) || !Number.isSafeInteger(e.size) || e.size <= 0 || !is(/^[0-9a-f]{64}$/, e.sha256)) throw not(`${model} ${kind}`);
    }
  }
}

function parse(text, format) {
  let m;
  try {
    m = JSON.parse(text);
  } catch {
    throw bad('json');
  }
  if (!isObject(m) || m.format !== format) throw bad('format');
  return m;
}

// All of a list is looked through; what is left of it are the releases for a watch known here, and of each those
// watches alone
function checkReleases(releases, of = '') {
  releases.forEach((r) => checkRelease(r, of));
  // Which is the newest is not to be a matter of luck, nor which of two that are called the same
  releases.forEach(({ version }, i, all) => {
    const than = i ? compareVersions(version, all[i - 1].version) : -1;
    if (than >= 0) throw bad(`${of}${version} ${than ? 'order' : 'twice'}`);
  });
  return releases.map((r) => ({ ...r, models: Object.fromEntries(Object.entries(r.models).filter(([model]) => watchByKey(model))) }))
    .filter((r) => Object.keys(r.models).length);
}

// The list of format 1 in text, as an array. Throws manifest-bad, with what, for one that is not to be used
export function readReleases(text) {
  const { releases } = parse(text, FORMAT);
  if (!Array.isArray(releases) || !releases.length) throw bad('releases');
  return checkReleases(releases);
}

// The list of format 2 in text: { jbm, janusos }, the releases of each, and app, null where the list has none. Throws as
// readReleases() does. One of the two may have no release
export function readIndex(text) {
  const { programs, app = null } = parse(text, INDEX_FORMAT), index = {};
  if (!isObject(programs)) throw bad('programs');
  for (const program of Object.keys(PROGRAMS)) {
    const all = programs[program];
    if (!Array.isArray(all)) throw bad(program);
    index[program] = checkReleases(all, `${program} `);
    for (const { version, dir, needs } of all) {
      if (!is(DIR, dir)) throw bad(`${program} ${version} dir`);
      if (needs !== undefined && !is(VERSION, needs?.jbm)) throw bad(`${program} ${version} needs`);
    }
  }
  if (!Object.keys(PROGRAMS).some((program) => programs[program].length)) throw bad('releases');
  // The address is for somebody to press
  if (app !== null && !(is(VERSION, app.version) && is(DATE, app.date) && is(/^https:\/\/\S+$/, app.url))) throw bad('app');
  return { ...index, app: app && { version: app.version, date: app.date, url: app.url } };
}

// The releases that have a package of a kind for a watch, the newest first. Of what readIndex() gives, or readReleases()
export function releasesWith(index, model, kind) {
  const all = Array.isArray(index) ? index : index[Object.keys(PROGRAMS).find((program) => PROGRAMS[program].includes(kind))] ?? [];
  return all.filter((r) => Object.hasOwn(r.models, model) && Object.hasOwn(r.models[model], kind));
}

/*
 * The release that a package of a kind for a watch is taken from; null if none has it. version: the JanusOS that the
 * user chose, null if they did not.
 *
 * JanusOS is the one chosen, else the newest that is not to be tried still, else the newest. JBM is not a matter of
 * choice: it is what gets a watch out of a JanusOS that does not start, so whichever JanusOS it is to install, it is
 * the newest that is not to be tried still, with all that was mended in it. Only where there is none it is the
 * newest; of readReleases() the JBM beside that JanusOS.
 */
export function releaseFor(index, model, kind, version = null) {
  const all = releasesWith(index, model, kind), final = all.find((r) => !r.pre);
  if (kind === 'janus') return all.find((r) => r.version === version) ?? final ?? all[0] ?? null;
  if (final || !Array.isArray(index)) return final ?? all[0] ?? null;
  const beside = releaseFor(index, model, 'janus', version);
  return all.find((r) => r === beside) ?? null;
}

// The lowest JBM that a release of JanusOS may go through; null where it says nothing, as 0.0.1 does
export const needsJbm = (release) => release.needs?.jbm ?? null;

// The release's entry of a package, throws no-package if it has none
export function entryOf(release, model, kind) {
  const kinds = Object.hasOwn(release.models, model) ? release.models[model] : {};
  if (!Object.hasOwn(kinds, kind)) throw new DfuError('no-package', { model, kind });
  return kinds[kind];
}

// Where its file is, from where the list is
export const pathOf = (release, model, kind) => `${release.dir ?? release.version}/${entryOf(release, model, kind).file}`;

/**
 * A package of a release, from its bytes as they came.
 *
 * @param o  crypto (subtle.digest), inflate (package.js readZip())
 * @return   the file of install.js run(): { pkg, kind, version, program, model, checked }
 */
export async function openPackage(release, model, kind, bytes, o) {
  const e = entryOf(release, model, kind);
  if (bytes.length !== e.size) throw new DfuError('package-altered', { file: e.file, size: bytes.length });
  const sum = new Uint8Array(await o.crypto.subtle.digest('SHA-256', bytes));
  if ([...sum].map((b) => b.toString(16).padStart(2, '0')).join('') !== e.sha256) throw new DfuError('package-altered', { file: e.file });
  const pkg = await readPackage(bytes, o.inflate);
  const is = packageKind(pkg);
  if (is.kind !== kind) throw new DfuError('package-kind', { kind: is.kind });
  if (is.model !== model) throw new DfuError('package-model', { model: is.model });
  return { pkg, ...is, checked: true };
}

// The version's number alone, of "0.0.1", "0.0.1-1a2b3c4" and "JanusOS 0.0.1+trace"; null without one
export function numberOf(version) {
  const m = /(?:^|\s)(\d+)\.(\d+)(?:\.(\d+))?/.exec(version ?? '');
  return m && [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
}

// How two numbers stand to each other: less than, equal to or more than 0, as sort() has it
export function compareNumbers(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// The same of two versions of the list: a build before a release is older than the release of its number
export function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => /[-+].*$/.exec(v)?.[0] ?? '');
  return compareNumbers(numberOf(a), numberOf(b)) || (!x - !y) || (x > y) - (x < y);
}
