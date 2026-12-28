// SPDX-License-Identifier: GPL-3.0-only
/*
 * Copyright (c) 2026 Troy Mitchell <me@troy-y.org>
 *
 * The page without its browser: flow.js with the library at the made-up watch, each of its screens
 * drawn in both languages as it comes; and somebody who presses what the screen has for them.
 */
import { webcrypto } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { Connector } from '../lib/connect.js';
import { Installer } from '../lib/install.js';
import { Keeper } from '../lib/keep.js';
import { Files } from '../page/files.js';
import { Flow } from '../page/flow.js';
import { texts } from '../page/texts.js';
import { view } from '../page/view.js';
import { makeFirmware } from '../tools/firmware.mjs';
import { Clock } from './clock.mjs';
import { Watch, radio } from './fakewatch.mjs';
import { makeRelease } from './made-release.mjs';
import { heldCrypto, placeOf } from './new-page.mjs';
import { Storage } from './original-page.mjs';

// The files of firmware/ by name, small ones, of releases as made-release.mjs makes them
export async function firmware(releases = [{}]) {
  const dir = mkdtempSync(join(tmpdir(), 'webota-')), files = {};
  try {
    releases.forEach((o, i) => makeRelease(join(dir, 'releases', String(i)), o));
    await makeFirmware(join(dir, 'releases'), join(dir, 'firmware'));
    for (const f of readdirSync(join(dir, 'firmware'), { recursive: true })) if (/\.(json|zip)$/.test(f)) files[f] = new Uint8Array(readFileSync(join(dir, 'firmware', f)));
  } finally {
    rmSync(dir, { recursive: true });
  }
  return files;
}

const SHARED = await firmware();

// The names of the texts shown so far, by all pages
export const shown = new Set();
const LANGS = ['en', 'zh'].map((l) => {
  const t = texts(l), seen = (name, values) => { shown.add(name); return t(name, values); };
  return Object.assign(seen, { plain: (name, values) => { shown.add(name); return t.plain(name, values); }, has: t.has, lang: l });
});

const memories = new WeakMap();

/*
 * The way back to the start, over every screen of every page: on, off, the names of those it could be pressed on
 * and could not; wrong, where it could be while a packet went or a page of the flash came
 */
export const home = { on: new Set(), off: new Set(), wrong: [] };

export class FlowPage {
  /**
   * @param o  watch (fakewatch.mjs's options), or w, one there already; clock, storage, from a page before;
   *           model, the one picked; files, in place of the release's, and
   *           fetchMs, how long each takes; place, for a backup, null: none
   *           picked
   */
  constructor(o = {}) {
    this.clock = o.clock ?? new Clock();
    this.w = o.w ?? new Watch({ session: {}, janusVersion: '0.0.0-1a2b3c4', newVersion: '0.0.1', ...o.watch, clock: this.clock.realm() });
    this.storage = o.storage ?? new Storage();
    this.files = o.files ?? { ...SHARED };
    // The screens in their order, and what the backup came to
    this.seen = [];
    this.backups = [];
    this.fetched = [];
    this.place = o.place === undefined ? async () => ({ open: async () => ({ keep: (parts) => this.backups.push(parts) }) }) : o.place;
    this._load(o.model ?? 'hk10promaxplus', o);
  }

  _load(model, o = {}) {
    this.realm = this.clock.realm();
    this.radio = radio(this.w);
    const crypto = heldCrypto(this.clock);
    this.installer = new Installer({ clock: this.realm, watch: model, onChange: () => this.flow?.tick() });
    const { installer } = this, done = installer._progress.bind(installer);
    installer._progress = (...a) => {
      done(...a);
      const s = this.flow?.screen();
      if (s && (s.home || !s.way)) home.wrong.push(`${s.name}, ${a.join(' of ')}`);
    };
    this.connector = new Connector({ installer: this.installer, bluetooth: this.radio.bluetooth, storage: this.storage, newAbort: () => new AbortController(),
      crypto, keys: new Keeper(placeOf(this.storage), this.realm) });
    const files = new Files({ crypto, inflate: inflateRawSync, get: async (name) => {
      this.fetched.push(name);
      if (o.fetchMs) await new Promise((y) => this.realm.setTimeout(y, o.fetchMs));
      if (!this.files[name]) throw new Error('404');
      return this.files[name];
    } });
    const { storage } = this;
    this.flow = new Flow({ clock: this.realm, installer: this.installer, connector: this.connector, files, place: (m) => this.place(m), onChange: () => this._show(),
      memory: { get: () => memories.get(storage) ?? null, set: (m) => memories.set(storage, m) } });
    this.flow.resume();
    this._show();
  }

  get s() { return this.flow.screen(); }
  get f() { return this.installer.f; }

  _show() {
    if (!this.flow) return;
    const s = this.s;
    for (const t of LANGS) view(s, t);
    if (s.way) home[s.home ? 'on' : 'off'].add(s.name);
    if (this.seen.at(-1) !== s.name) this.seen.push(s.name);
  }

  press(name, ...values) { return this.flow.press(name, ...values); }

  // The page loaded again, ms after it went
  async reload(ms = 0) {
    const model = this.f.watch;
    this.connector.leave();
    this.realm.kill();
    this.radio.dispose(ms);
    this.flow = null;
    await this.clock.pass(ms);
    this._load(model);
  }

  // Until the screen is the one named
  until(name, ms = 600000) { return this.clock.until(() => (typeof name === 'function' ? name(this.s, this.f) : this.s.name === name), ms); }
}

/*
 * Somebody who came for way and presses what each screen has for that, until it is over: true if they got
 * there. o: backup, they take one; keep, they keep the setup helper of another watch; file, their program for the RAM; minutes, their patience, and tries, how often they try again;
 * each(page, screen), called before each press, to do something else, true to press nothing
 */
const ENDS = ['done', 'up-done', 'fix-done', 'other-done', 'other-stays', 'ram-done'];

export async function use(p, way, o = {}) {
  const end = p.clock.t + (o.minutes ?? 40) * 60000;
  let backed = false, tries = o.tries ?? 20;
  while (p.clock.t < end && tries) {
    const s = p.s;
    if (ENDS.includes(s.name)) return true;
    if (!(await o.each?.(p, s))) {
      switch (s.name) {
      case 'start': p.press('way', way === 'fix' ? 'up' : way); break;
      case 'before': p.press('agree', true); p.press('go'); break;
      case 'up-connect':
        if (way === 'fix' && !s.busy) p.press('nostart');
        else if (!s.busy) p.press('choose');
        break;
      case 'fix-nostart': p.press('seen'); break;
      case 'connect1': case 'connect2': case 'fix-connect': case 't-again': case 't-refused': if (!s.busy) p.press('choose'); break;
      case 't-wait': if (s.seconds === 0 && !s.busy) p.press('choose'); break;
      case 'backup':
        if (!s.menu) break;
        if (o.backup && !backed) p.press('backup');
        else p.press('install');
        backed = true;
        break;
      case 'up-info': case 'up-latest': p.press('install'); break;
      case 'other-before': p.press('agree', true); p.press('go'); break;
      case 'other-connect1': case 'other-connect2': if (!s.busy) p.press('choose'); break;
      case 'other-backup':
        if (s.menu) p.press(o.backup === false ? 'putback' : 'backup');
        break;
      case 'other-choose': if (s.menu) p.press(o.keep ? 'keep' : 'putback'); break;
      // They see the watch
      case 'other-look': if (p.w.program === 'stock') p.press('back'); else if (!s.busy) p.press('choose'); break;
      case 'other-stuck': if (s.menu) p.press(s.failed ? 'restart' : 'putback'); break;
      case 'ram-file': p.press(...(s.file ? ['run'] : ['program', o.file, 'mine.zip'])); break;
      case 'ram-connect': if (!s.busy) p.press('choose'); break;
      case 'ram-fit': p.press('agree', true); p.press('go'); break;
      case 't-failed':
        tries--;
        p.press('again');
        break;
      default: break;
      }
    }
    // A moment to read, and at least until something changes
    const { name, busy } = p.s;
    await p.clock.pass(700);
    await p.clock.until(() => p.s.name !== name || p.s.busy !== busy || ENDS.includes(p.s.name), 5000);
  }
  return false;
}
