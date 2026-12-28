// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The packages the page has: those of its release, from firmware/ beside it, each fetched when it is
 * first wanted and let in only as what the list says (lib/manifest.js); and in their place one
 * the user took from a file of their own.
 */
import { openPackage, readManifest } from '../lib/manifest.js';
import { packageKind } from '../lib/kind.js';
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
    this.got = {};
    this.own = null;
  }

  // What there is of this release: the version, the date, what is new
  manifest() {
    return (this.list ??= this._once(() => { this.list = null; }, async () => readManifest(utf8(await this._fetched('manifest.json')))));
  }

  // The package of a kind for a watch: the user's own, or the release's
  async file(model, kind) {
    if (this.own && PLACE[this.own.kind] === kind) return this.own;
    const key = `${model} ${kind}`;
    return (this.got[key] ??= this._once(() => { delete this.got[key]; }, async () => {
      const m = await this.manifest(), name = m.models[model]?.[kind]?.file;
      if (!name) throw new DfuError('no-package', { model, kind });
      return openPackage(m, model, kind, await this._fetched(name), this);
    }));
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
    if (!PLACE[is.kind] || (only && is.kind !== only)) throw new DfuError('package-kind', { kind: is.kind });
    if (!is.model) throw new DfuError('package-model-missing');
    this.own = { pkg, ...is, checked: true };
    return this.own;
  }

  drop() { this.own = null; }
}
