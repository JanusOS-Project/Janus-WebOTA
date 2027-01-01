// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * install.js and connect.js, with original-page.mjs's buttons on them: the same user (user.mjs)
 * goes through both, and what the watch gets is compared.
 */
import { webcrypto } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

import { Connector } from '../lib/connect.js';
import { Installer } from '../lib/install.js';
import { Keeper } from '../lib/keep.js';
import { packageKind } from '../lib/kind.js';
import { readPackage } from '../lib/package.js';
import { ERR, Endpoint, MSG } from '../lib/protocol.js';
import { missing } from '../lib/rules.js';

// JanusOS's own page asks each program whether it has a command line, and waits 2.5 s where none
// answers. This one does not ask: done here so that both have the same time and count of messages
async function asksCommandLine(link) {
  await new Endpoint(link, { timeoutMs: 2500 }).request(MSG.SHELL_RUN, new Uint8Array(0), MSG.SHELL_RESULT).then(
    (r) => r.body[0] === ERR.PARAMETER_INVALID, () => false);
}

// The tests' time stands still while a cipher works
export const heldCrypto = (clock) => ({
  getRandomValues: (b) => webcrypto.getRandomValues(b),
  subtle: new Proxy(webcrypto.subtle, { get: (t, k) => (...a) => clock.hold(t[k](...a)) }),
});

// The browser's place for K, which outlives the page: one a storage
const places = new WeakMap();
export const placeOf = (storage) => {
  if (!places.has(storage)) {
    const p = { value: null, get: async () => p.value, set: async (v) => { p.value = v; }, delete: async () => { p.value = null; } };
    places.set(storage, p);
  }
  return places.get(storage);
};

export class NewPage {
  /**
   * @param o     as OriginalPage.load()'s
   * @param opts  asks: false, no command line is asked for; strict: true, the checks before a write
   *              (rules.js missing()), which the original does not have, but for the one of a JBM from before the
   *              session, as the original's watch has no other; agreed: what the user said;
   *              checked: whether the packages were; secure: the link's session, where the watch has it;
   *              released: the watches there is something for, by the list
   */
  static async load(o, { asks = true, strict = false, agreed = true, checked = true, secure = false, released = null } = {}) {
    const page = new NewPage();
    Object.assign(page, o, { agreed, checked, files: {} });
    page.realm = o.clock.realm();
    page.installer = new Installer({ clock: page.realm, watch: o.model,
      ...(asks ? { besides: asksCommandLine } : {}), check: strict ? (action, f, ...a) => missing(action, { ...f, trust: f.trust === 'plain' && !secure ? 'sealed' : f.trust }, ...a) : () => null });
    page.connector = new Connector({ installer: page.installer, bluetooth: o.bluetooth, storage: o.storage,
      newAbort: () => new AbortController(),
      ...(secure ? { crypto: heldCrypto(o.clock), keys: new Keeper(placeOf(o.storage), page.realm) } : {}) });
    if (released) page.installer.released(released);
    page.connector.afterReload();
    return page;
  }

  facts() { return { ...this.installer.f }; }

  connect() {
    this.connector.connect().catch(() => {});
    return true;
  }

  async pick(action, zip) {
    const pkg = await this.clock.hold(readPackage(zip, inflateRawSync));
    this.files[action] = { pkg, ...packageKind(pkg), checked: this.checked };
  }

  run(action) {
    const file = this.files[action];
    const why = this.installer.why(action, file, this.agreed);
    // A program that did not say which watch it is on is asked again over a new link
    if (why?.reason === 'model-missing') this.installer.disconnect();
    if (why) return false;
    this.installer.run(action, { file, agreed: this.agreed });
    return true;
  }

  stop() { return this.installer.stop(); }

  disconnect() { this.connector.disconnect(); }

  leave() {
    this.connector.leave();
    this.realm.kill();
  }
}
