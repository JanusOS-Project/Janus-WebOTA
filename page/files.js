// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The packages the page has: those of the releases, from firmware/ beside it, each fetched when it is
 * first wanted and let in only as what the list says (lib/manifest.js), which says too which release
 * is taken; and in their place one the user took from a file of their own.
 */
import { openPackage, pathOf, readReleases, releaseFor, releasesWith } from '../lib/manifest.js';
import { leavesFlash, packageKind } from '../lib/kind.js';
import { readPackage } from '../lib/package.js';
import { DfuError } from '../lib/reasons.js';
import { utf8 } from '../lib/text.js';

// What a file of the user's own takes the place of: JanusOS's program alone goes where JanusOS does
const PLACE = { stock: 'stock', janus: 'janus', code: 'janus' };

export class Files {
  /**
   * @param o  get(name), a promise of the bytes of firmware/<name>; crypto and inflate, as
   *           lib/manifest.js's openPackage() has them
   */
  constructor(o) {
    Object.assign(this, o);
    this.list = null;
    // The list once it is here, and the version of JanusOS the user chose, null if they did not
    this.releases = null;
    this.version = null;
    this.got = {};
    this.own = null;
  }

  // The releases there are: the version, the date, what is new of each
  manifest() {
    return (this.list ??= this._once(() => { this.list = null; }, async () => (this.releases = readReleases(utf8(await this._fetched('releases.json'))))));
  }

  // The one that a package of a kind for a watch is taken from; null for none, and as long as the list is not here
  release(model, kind) { return this.releases && releaseFor(this.releases, model, kind, this.version); }

  /*
   * The versions of JanusOS there are for a watch, the newest first, each with its date, its news, and is: 'newest',
   * the one taken if nobody chooses; 'pre', one that is still to be tried; or null. Null as long as the list is not here
   */
  versions(model) {
    if (!this.releases) return null;
    const first = releaseFor(this.releases, model, 'janus');
    return releasesWith(this.releases, model, 'janus').map((r) => ({ version: r.version, date: r.date, changes: r.changes, is: r.pre ? 'pre' : r === first ? 'newest' : null }));
  }

  // The package of a kind for a watch: the user's own, or a release's
  async file(model, kind) {
    if (this.own && PLACE[this.own.kind] === kind) return this.own;
    await this.manifest();
    const r = this.release(model, kind);
    if (!r) throw new DfuError('no-package', { model, kind });
    const path = pathOf(r, model, kind);
    return (this.got[path] ??= this._once(() => { delete this.got[path]; }, async () => openPackage(r, model, kind, await this._fetched(path), this)));
  }

  // What failed is fetched anew the next time
  _once(forget, get) {
    const p = get();
    p.catch(forget);
    return p;
  }

  async _fetched(name) {
    try {
      return await this.get(name);
    } catch (e) {
      throw new DfuError('download-failed', { file: name, status: e.status, text: e.message });
    }
  }

  // A file of the user's: which it is, or why it cannot be used here; only, the one kind that can
  async take(bytes, only = null) {
    const pkg = await readPackage(bytes, this.inflate), is = packageKind(pkg);
    if (!PLACE[is.kind] || (only && is.kind !== only)) throw new DfuError('package-kind', { kind: is.kind, ...(is.kind === 'ram' && { leavesFlash: leavesFlash(is) }) });
    if (!is.model) throw new DfuError('package-model-missing');
    this.own = { pkg, ...is, checked: true };
    return this.own;
  }

  drop() { this.own = null; }
}
