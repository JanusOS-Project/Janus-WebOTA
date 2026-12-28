// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The list of the releases there are, which lies beside their packages (firmware/releases.json, made by
 * tools/firmware.mjs):
 *
 *   { format: 1, releases: [ { version, date ('2026-12-27'), pre, changes: { en: [...], zh: [...] },
 *     models: { <key of watches.js>: { <kind of kind.js>: { file, size, sha256 } } } } ] }
 *
 * The newest is first, by its number and not by its date. pre is one that is still to be tried: taken only
 * by who chose it, or where there is no other. A file lies in the directory of its version (pathOf()). A watch
 * that is not known here is for a newer page or app, and left out.
 *
 * A package from it is open to an install only through openPackage(): of the size and with the SHA-256
 * the list has, for the watch and of the kind it is listed as. That is what sets checked, without
 * which rules.js lets nothing be written.
 */
import { packageKind } from './kind.js';
import { readPackage } from './package.js';
import { DfuError } from './reasons.js';
import { watchByKey } from './watches.js';

export const FORMAT = 1;

// As the keys of watches.js, known here or not
const KEY = /^[0-9a-z]+$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/;
// In the directory of its version, and nowhere else
const FILE = /^[0-9A-Za-z][0-9A-Za-z._+-]*\.zip$/;

const bad = (what) => new DfuError('manifest-bad', { what });
const isObject = (o) => typeof o === 'object' && o !== null && !Array.isArray(o);

function checkRelease(r) {
  if (!isObject(r) || typeof r.version !== 'string' || !VERSION.test(r.version)) throw bad('version');
  const not = (what) => bad(`${r.version} ${what}`);
  if (typeof r.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(r.date)) throw not('date');
  if (typeof r.pre !== 'boolean') throw not('pre');
  for (const lang of ['en', 'zh']) {
    const c = r.changes?.[lang];
    if (!Array.isArray(c) || !c.every((x) => typeof x === 'string')) throw not('changes');
  }
  if (!isObject(r.models)) throw not('models');
  for (const [model, kinds] of Object.entries(r.models)) {
    if (!KEY.test(model) || !isObject(kinds)) throw not(model);
    for (const [kind, e] of Object.entries(kinds)) {
      if (!isObject(e) || typeof e.file !== 'string' || !FILE.test(e.file) || !Number.isSafeInteger(e.size) || e.size <= 0 ||
        typeof e.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(e.sha256)) throw not(`${model} ${kind}`);
    }
  }
}

// The releases of the list in text that are for a watch known here, and of each those watches alone. All of the list is
// looked through: throws manifest-bad, with what, for one that is not to be used
export function readReleases(text) {
  let m;
  try {
    m = JSON.parse(text);
  } catch {
    throw bad('json');
  }
  if (!isObject(m) || m.format !== FORMAT) throw bad('format');
  if (!Array.isArray(m.releases) || !m.releases.length) throw bad('releases');
  m.releases.forEach(checkRelease);
  // Which is the newest is not to be a matter of luck, nor which of two that are called the same
  m.releases.forEach(({ version }, i, all) => {
    const than = i ? compareVersions(version, all[i - 1].version) : -1;
    if (than >= 0) throw bad(`${version} ${than ? 'order' : 'twice'}`);
  });
  return m.releases.map((r) => ({ ...r, models: Object.fromEntries(Object.entries(r.models).filter(([model]) => watchByKey(model))) }))
    .filter((r) => Object.keys(r.models).length);
}

// The releases that have a package of a kind for a watch, the newest first
export function releasesWith(releases, model, kind) {
  return releases.filter((r) => Object.hasOwn(r.models, model) && Object.hasOwn(r.models[model], kind));
}

/*
 * The release that a package of a kind for a watch is taken from; null if none has it. version: the one the user
 * chose, null if they did not.
 *
 * JanusOS is the one chosen, else the newest that is not to be tried still, else the newest. JBM is not a matter of
 * choice: it is what gets a watch out of a JanusOS that does not start, so whichever JanusOS it is to install, it is
 * the newest that is not to be tried still, with all that was mended in it. Only where there is none it is the
 * JBM beside that JanusOS.
 */
export function releaseFor(releases, model, kind, version = null) {
  const final = (all) => all.find((r) => !r.pre);
  const janus = releasesWith(releases, model, 'janus'), chosen = janus.find((r) => r.version === version) ?? final(janus) ?? janus[0] ?? null;
  if (kind === 'janus') return chosen;
  const all = releasesWith(releases, model, kind);
  return final(all) ?? all.find((r) => r === chosen) ?? null;
}

// The release's entry of a package, throws no-package if it has none
export function entryOf(release, model, kind) {
  const kinds = Object.hasOwn(release.models, model) ? release.models[model] : {};
  if (!Object.hasOwn(kinds, kind)) throw new DfuError('no-package', { model, kind });
  return kinds[kind];
}

// Where its file is, from where the list is
export const pathOf = (release, model, kind) => `${release.version}/${entryOf(release, model, kind).file}`;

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
