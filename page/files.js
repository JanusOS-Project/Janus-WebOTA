// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The packages the page has: those of the releases, from firmware/ beside it, each fetched when it is
 * first wanted and let in only as what the list says (lib/manifest.js), which says too which release
 * is taken: of the boot manager and of JanusOS, each has its own; and in their place one the user took from a file of
 * their own.
 */
import { needsJbm, openPackage, pathOf, readIndex, releaseFor, releasesWith } from '../lib/manifest.js';
import { leavesFlash, packageKind } from '../lib/kind.js';
import { readPackage } from '../lib/package.js';
import { DfuError } from '../lib/reasons.js';
import { atLeast } from '../lib/rules.js';
import { utf8 } from '../lib/text.js';
import { watchByKey } from '../lib/watches.js';

// What a file of the user's own takes the place of: JanusOS's program alone goes where JanusOS does
const PLACE = { stock: 'stock', jbm: 'jbm', janus: 'janus', code: 'janus' };

export class Files {
  /**
   * @param o  get(name), a promise of the bytes of firmware/<name>; crypto and inflate, as
   *           lib/manifest.js's openPackage() has them
   */
  constructor(o) {
    Object.assign(this, o);
    this.list = null;
    // The list once it is here, and the version of JanusOS the user chose, null if they did not
    this.index = null;
    this.version = null;
    this.got = {};
    this.own = null;
  }

  // The releases there are of each program: the version, the date, what is new of each
  manifest() {
    return (this.list ??= this._once(() => { this.list = null; }, async () => (this.index = readIndex(utf8(await this._fetched('index.json'))))));
  }

  // The list without each JanusOS that needs a newer boot manager than the one the page has for the watch, or without
  // all of them where it has none: nothing here could install it
  _for(model) {
    const { index } = this, helper = releaseFor(index, model, 'jbm')?.version;
    return { ...index, janusos: helper ? index.janusos.filter((r) => !needsJbm(r) || atLeast(helper, needsJbm(r))) : [] };
  }

  // The version of the JanusOS that would be taken if nobody chose, were there a boot manager for it here; else null
  held(model) {
    const r = this.index && releaseFor(this.index, model, 'janus');
    return r && r !== releaseFor(this._for(model), model, 'janus') ? r.version : null;
  }

  // The one that a package of a kind for a watch is taken from; null for none, and as long as the list is not here
  release(model, kind) { return this.index && releaseFor(this._for(model), model, kind, this.version); }

  // The lowest boot manager that the JanusOS for a watch goes through: null for any, as for a file of the user's own
  needs(model) {
    const r = PLACE[this.own?.kind] === 'janus' ? null : this.release(model, 'janus');
    return r && needsJbm(r);
  }

  /*
   * The versions of JanusOS there are for a watch, the newest first, each with its date, its news, and is: 'newest',
   * the one taken if nobody chooses, or 'now', where there is a newer one that cannot be had (held()); 'pre', one that is
   * still to be tried; or null. Null as long as the list is not here
   */
  versions(model) {
    if (!this.index) return null;
    const all = this._for(model), first = releaseFor(all, model, 'janus'), is = this.held(model) ? 'now' : 'newest';
    return releasesWith(all, model, 'janus').map((r) => ({ version: r.version, date: r.date, changes: r.changes, is: r.pre ? 'pre' : r === first ? is : null }));
  }

  // The package of a kind for a watch: the user's own, or a release's
  async file(model, kind) {
    if (this.own && PLACE[this.own.kind] === kind) return this.own;
    await this.manifest();
    const r = this.release(model, kind);
    if (!r) throw new DfuError('no-package', { model, kind });
    const path = pathOf(r, model, kind);
    return (this.got[path] ??= this._once(() => { delete this.got[path]; }, async () => ({ ...await openPackage(r, model, kind, await this._fetched(path), this), needs: needsJbm(r) })));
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

  // A file of the user's: which it is, or why it cannot be used here; only, the one kind that can, and jbm, the boot
  // manager it has to be then (watches.js)
  async take(bytes, only = null, jbm = null) {
    const pkg = await readPackage(bytes, this.inflate, true), is = packageKind(pkg);
    if (!PLACE[is.kind] || (only && is.kind !== only)) throw new DfuError('package-kind', { kind: is.kind, ...(is.kind === 'ram' && { leavesFlash: leavesFlash(is) }) });
    if (!is.model) throw new DfuError('package-model-missing');
    if (!watchByKey(is.model) || (jbm && watchByKey(is.model).jbm !== jbm)) throw new DfuError('package-model', { model: is.model });
    this.own = { pkg, ...is, checked: true, own: true };
    return this.own;
  }

  drop() { this.own = null; }
}
