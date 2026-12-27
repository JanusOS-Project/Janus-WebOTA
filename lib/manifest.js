// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The list of a release's packages, which lies beside them (firmware/manifest.json, made by
 * tools/firmware.mjs):
 *
 *   { format: 1, version, date ('2026-12-27'), changes: { en: [...], zh: [...] },
 *     models: { <key of watches.js>: { <kind of kind.js>: { file, size, sha256 } } } }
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

const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/;
// Beside the list, and nowhere else
const FILE = /^[0-9A-Za-z][0-9A-Za-z._+-]*\.zip$/;

const bad = (what) => new DfuError('manifest-bad', { what });
const isObject = (o) => typeof o === 'object' && o !== null && !Array.isArray(o);

// The list in text, looked through: throws manifest-bad, with what, for one that is not to be used
export function readManifest(text) {
  let m;
  try {
    m = JSON.parse(text);
  } catch {
    throw bad('json');
  }
  if (!isObject(m) || m.format !== FORMAT) throw bad('format');
  if (typeof m.version !== 'string' || !VERSION.test(m.version)) throw bad('version');
  if (typeof m.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(m.date)) throw bad('date');
  for (const lang of ['en', 'zh']) {
    const c = m.changes?.[lang];
    if (!Array.isArray(c) || !c.every((x) => typeof x === 'string')) throw bad('changes');
  }
  if (!isObject(m.models)) throw bad('models');
  for (const [model, kinds] of Object.entries(m.models)) {
    if (!watchByKey(model) || !isObject(kinds)) throw bad(model);
    for (const [kind, e] of Object.entries(kinds)) {
      if (!isObject(e) || typeof e.file !== 'string' || !FILE.test(e.file) || !Number.isSafeInteger(e.size) || e.size <= 0 ||
        typeof e.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(e.sha256)) throw bad(`${model} ${kind}`);
    }
  }
  return m;
}

// The list's entry of a package, throws no-package if it has none
export function entryOf(manifest, model, kind) {
  const kinds = Object.hasOwn(manifest.models, model) ? manifest.models[model] : {};
  if (!Object.hasOwn(kinds, kind)) throw new DfuError('no-package', { model, kind });
  return kinds[kind];
}

/**
 * A package of the list, from its bytes as they came.
 *
 * @param o  crypto (subtle.digest), inflate (package.js readZip())
 * @return   the file of install.js run(): { pkg, kind, version, program, model, checked }
 */
export async function openPackage(manifest, model, kind, bytes, o) {
  const e = entryOf(manifest, model, kind);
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
