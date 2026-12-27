// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * What the browser keeps for the page: the link's key for keep.js, in IndexedDB, the only place that takes a
 * CryptoKey nobody can read out; and small things as text. A browser that keeps nothing, as in a
 * private window, loses them with the page, and that is all.
 */
const DB = 'janus', STORE = 'link', ONE = 'key';

const done = (r) => new Promise((yes, no) => {
  r.onsuccess = () => yes(r.result);
  r.onerror = () => no(r.error);
});

export class KeyStore {
  async _do(mode, fn) {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    const db = await done(open);
    try {
      return await done(fn(db.transaction(STORE, mode).objectStore(STORE)));
    } finally {
      db.close();
    }
  }

  get() { return this._do('readonly', (s) => s.get(ONE)); }
  set(value) { return this._do('readwrite', (s) => s.put(value, ONE)); }
  delete() { return this._do('readwrite', (s) => s.delete(ONE)); }
}

// localStorage or sessionStorage, or a place as long as the page where the browser has none
export function textStore(which) {
  const held = new Map();
  let s = null;
  try {
    s = window[which];
    s.setItem('janus.try', '1');
    s.removeItem('janus.try');
  } catch {
    s = null;
  }
  return s ?? { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => { held.set(k, String(v)); }, removeItem: (k) => { held.delete(k); } };
}
